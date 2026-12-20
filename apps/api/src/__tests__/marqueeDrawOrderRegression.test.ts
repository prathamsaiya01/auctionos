import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { LotStatus, UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';

interface MockState {
  users: Map<string, any>;
  tournaments: Map<string, any>;
  teams: Map<string, any>;
  teamMemberships: any[];
  players: Map<string, any>;
  marqueeDrafts: Map<string, any>;
  marqueeDraftCards: any[];
  marqueeDirectAllocations: any[];
  marqueeSelectionOrders: any[];
  marqueeAllocations: any[];
  marqueeDraftAuditLogs: any[];
}

function createInMemoryDrawDb(state: MockState) {
  let txQueue = Promise.resolve();

  const matchesFullName = (player: any, cond: any): boolean => {
    if (!cond) return true;
    if (cond.OR && Array.isArray(cond.OR)) {
      return cond.OR.some((sub: any) => matchesFullName(player, sub));
    }
    if (cond.fullName) {
      if (typeof cond.fullName === 'string') return player.fullName === cond.fullName;
      if (cond.fullName.equals) {
        return cond.fullName.mode === 'insensitive'
          ? player.fullName.toLowerCase() === cond.fullName.equals.toLowerCase()
          : player.fullName === cond.fullName.equals;
      }
      if (Array.isArray(cond.fullName.in)) {
        return cond.fullName.in.includes(player.fullName);
      }
    }
    return true;
  };

  const pickTeamRef = (tm: any) =>
    tm
      ? {
          id: tm.id,
          name: tm.name,
          abbreviation: tm.abbreviation,
          logoUrl: tm.logoUrl ?? null,
          color: tm.color ?? null
        }
      : null;

  const hydrateDraft = (draft: any) => {
    if (!draft) return null;
    const tournament = state.tournaments.get(draft.tournamentId) || null;
    const cards = state.marqueeDraftCards
      .filter((c) => c.draftId === draft.id)
      .sort((a, b) => a.cardNumber - b.cardNumber)
      .map((c) => ({
        ...c,
        player: c.playerId ? { ...state.players.get(c.playerId), purchases: [], lots: [] } : null,
        selectedByTeam: c.selectedByTeamId ? pickTeamRef(state.teams.get(c.selectedByTeamId)) : null
      }));
    const directAllocations = state.marqueeDirectAllocations
      .filter((d) => d.draftId === draft.id)
      .map((d) => ({
        ...d,
        team: d.teamId ? pickTeamRef(state.teams.get(d.teamId)) : null,
        player: d.playerId
          ? {
              ...state.players.get(d.playerId),
              purchases: d.teamId ? [{ id: `pur-${d.playerId}`, teamId: d.teamId }] : [],
              lots: []
            }
          : null
      }));
    const selectionOrders = state.marqueeSelectionOrders
      .filter((o) => o.draftId === draft.id)
      .sort((a, b) => a.position - b.position)
      .map((o) => ({
        ...o,
        team: pickTeamRef(state.teams.get(o.teamId))
      }));
    const allocations = state.marqueeAllocations.filter((a) => a.draftId === draft.id);
    const auditLogs = state.marqueeDraftAuditLogs
      .filter((l) => l.draftId === draft.id)
      .map((l) => ({
        ...l,
        actor: state.users.get(l.actorId) || null
      }));

    return {
      ...draft,
      tournament,
      cards,
      directAllocations,
      selectionOrders,
      allocations,
      auditLogs
    };
  };

  const client: any = {
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      const next = txQueue.then(() => fn(client));
      txQueue = next.catch(() => undefined);
      return next;
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = where?.id ? state.users.get(where.id) || null : null;
        return u ? { ...u, orgMemberships: [] } : null;
      }
    },
    tournamentMember: {
      findUnique: async () => null
    },
    tournament: {
      findUnique: async ({ where }: any) => {
        const t = state.tournaments.get(where?.id);
        if (!t) return null;
        const buildT = (item: any): any => {
          const children = Array.from(state.tournaments.values()).filter(
            (c) => c.parentTournamentId === item.id
          );
          const parent = item.parentTournamentId
            ? state.tournaments.get(item.parentTournamentId) || null
            : null;
          return {
            ...item,
            settings: item.settings || {
              initialPurse: BigInt(200000),
              minSquadLimit: 5,
              maxSquadLimit: 12,
              minBasePrice: BigInt(2000)
            },
            auctions: [
              {
                id: `auc-${item.id}`,
                status: 'READY',
                isPaused: false,
                mode: 'HYBRID',
                rules: { minSquadLimit: 5, maxSquadLimit: 12, minBasePrice: BigInt(2000) }
              }
            ],
            childAuctions: children.map((c) => ({
              ...c,
              auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }],
              _count: {
                teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
                players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
              }
            })),
            parentTournament: parent
              ? {
                  ...parent,
                  childAuctions: Array.from(state.tournaments.values())
                    .filter((c) => c.parentTournamentId === parent.id)
                    .map((c) => ({
                      ...c,
                      auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }],
                      _count: {
                        teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
                        players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
                      }
                    }))
                }
              : null
          };
        };
        return buildT(t);
      },
      findFirst: async ({ where }: any) => {
        const t = Array.from(state.tournaments.values()).find((item) => {
          if (where?.id && item.id !== where.id) return false;
          if (where?.slug && item.slug !== where.slug) return false;
          return true;
        });
        if (!t) return null;
        const children = Array.from(state.tournaments.values()).filter(
          (c) => c.parentTournamentId === t.id
        );
        const parent = t.parentTournamentId ? state.tournaments.get(t.parentTournamentId) || null : null;
        return {
          ...t,
          settings: t.settings || {
            initialPurse: BigInt(200000),
            minSquadLimit: 5,
            maxSquadLimit: 12,
            minBasePrice: BigInt(2000)
          },
          auctions: [
            {
              id: `auc-${t.id}`,
              status: 'READY',
              isPaused: false,
              mode: 'HYBRID',
              rules: { minSquadLimit: 5, maxSquadLimit: 12, minBasePrice: BigInt(2000) }
            }
          ],
          childAuctions: children.map((c) => ({
            ...c,
            auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }],
            _count: {
              teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
              players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
            }
          })),
          parentTournament: parent
            ? {
                ...parent,
                childAuctions: Array.from(state.tournaments.values())
                  .filter((c) => c.parentTournamentId === parent.id)
                  .map((c) => ({
                    ...c,
                    auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }],
                    _count: {
                      teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
                      players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
                    }
                  }))
              }
            : null
        };
      }
    },
    team: {
      findMany: async ({ where }: any) => {
        return Array.from(state.teams.values())
          .filter((tm) => {
            if (where?.tournamentId && tm.tournamentId !== where.tournamentId) return false;
            if (where?.id?.in && !where.id.in.includes(tm.id)) return false;
            return true;
          })
          .map((tm) => ({
            ...tm,
            initialPurse: tm.initialPurse ?? BigInt(200000),
            purchases: [],
            memberships: []
          }));
      },
      count: async ({ where }: any) => {
        return Array.from(state.teams.values()).filter(
          (tm) => !where?.tournamentId || tm.tournamentId === where.tournamentId
        ).length;
      }
    },
    teamMembership: {
      findFirst: async () => null,
      findMany: async () => []
    },
    player: {
      findMany: async ({ where }: any) => {
        return Array.from(state.players.values()).filter((p) => {
          if (where?.tournamentId && p.tournamentId !== where.tournamentId) return false;
          if (where?.isActive !== undefined && p.isActive !== where.isActive) return false;
          if (where?.id?.in && !where.id.in.includes(p.id)) return false;
          if (where?.OR && where.OR.some((sub: any) => sub.fullName) && !matchesFullName(p, where)) {
            return false;
          }
          return true;
        });
      }
    },
    marqueeDraftCard: {
      findMany: async ({ where }: any) => {
        return state.marqueeDraftCards.filter((c) => {
          const d = state.marqueeDrafts.get(c.draftId);
          if (!d) return false;
          if (where?.draft?.tournamentId && d.tournamentId !== where.draft.tournamentId) return false;
          if (where?.draft?.id?.not && d.id === where.draft.id.not) return false;
          if (where?.draft?.categoryKey?.not && d.categoryKey === where.draft.categoryKey.not) return false;
          if (where?.playerId?.not === null && c.playerId == null) return false;
          return true;
        });
      }
    },
    marqueeDirectAllocation: {
      findMany: async ({ where }: any) => {
        return state.marqueeDirectAllocations.filter((da) => {
          const d = state.marqueeDrafts.get(da.draftId);
          if (!d) return false;
          if (where?.draft?.tournamentId && d.tournamentId !== where.draft.tournamentId) return false;
          if (where?.draft?.id?.not && d.id === where.draft.id.not) return false;
          if (where?.draft?.categoryKey?.not && d.categoryKey === where.draft.categoryKey.not) return false;
          return true;
        });
      }
    },
    marqueeDraft: {
      findUnique: async ({ where }: any) => {
        let found: any = null;
        if (where?.id) found = state.marqueeDrafts.get(where.id) || null;
        else if (where?.tournamentId_categoryKey) {
          for (const d of state.marqueeDrafts.values()) {
            if (
              d.tournamentId === where.tournamentId_categoryKey.tournamentId &&
              d.categoryKey === where.tournamentId_categoryKey.categoryKey
            ) {
              found = d;
              break;
            }
          }
        }
        return hydrateDraft(found);
      },
      findMany: async ({ where }: any) => {
        const ids = where?.tournamentId?.in;
        return Array.from(state.marqueeDrafts.values()).filter(
          (d) => !ids || ids.includes(d.tournamentId)
        );
      },
      update: async ({ where, data }: any) => {
        const existing = state.marqueeDrafts.get(where.id);
        if (!existing) throw new Error('Draft not found');
        const nextVersion =
          typeof data.version === 'object' && data.version?.increment
            ? existing.version + data.version.increment
            : existing.version;
        const updated = { ...existing, ...data, version: nextVersion, updatedAt: new Date() };
        state.marqueeDrafts.set(where.id, updated);
        return hydrateDraft(updated);
      }
    },
    marqueeSelectionOrder: {
      deleteMany: async ({ where }: any) => {
        const before = state.marqueeSelectionOrders.length;
        state.marqueeSelectionOrders = state.marqueeSelectionOrders.filter(
          (o) => o.draftId !== where.draftId
        );
        return { count: before - state.marqueeSelectionOrders.length };
      },
      createMany: async ({ data }: any) => {
        for (const row of data) {
          state.marqueeSelectionOrders.push({
            id: crypto.randomUUID(),
            createdAt: new Date(),
            selectedAt: null,
            ...row
          });
        }
        return { count: data.length };
      }
    },
    marqueeDraftAuditLog: {
      findMany: async ({ where }: any) => {
        return state.marqueeDraftAuditLogs
          .filter((l) => l.draftId === where.draftId)
          .map((l) => ({ ...l, actor: l.actorId ? state.users.get(l.actorId) || null : null }));
      },
      create: async ({ data }: any) => {
        const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
        state.marqueeDraftAuditLogs.push(row);
        return row;
      }
    }
  };

  return client;
}

async function apiJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string | null,
  body?: any
) {
  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('Draw Random Order regression: restores MEN, WOMEN, and LEGENDS across independent categories without mutating cards/direct allocations', async () => {
  const state: MockState = {
    users: new Map(),
    tournaments: new Map(),
    teams: new Map(),
    teamMemberships: [],
    players: new Map(),
    marqueeDrafts: new Map(),
    marqueeDraftCards: [],
    marqueeDirectAllocations: [],
    marqueeSelectionOrders: [],
    marqueeAllocations: [],
    marqueeDraftAuditLogs: []
  };

  const hostId = 'host-1';
  const ownerId = 'owner-1';
  state.users.set(hostId, {
    id: hostId,
    email: 'host@test.local',
    fullName: 'Tournament Host',
    role: UserRole.TOURNAMENT_ADMIN,
    isActive: true
  });
  state.users.set(ownerId, {
    id: ownerId,
    email: 'owner@test.local',
    fullName: 'Team Owner',
    role: UserRole.TEAM_OWNER,
    isActive: true
  });

  const parentId = 't-parent';
  const menId = 't-men';
  const womenId = 't-women';
  const legendsId = 't-legends';

  state.tournaments.set(parentId, { id: parentId, createdById: hostId, name: 'Gokul Cup', isEventSeries: true, isPublic: true });
  state.tournaments.set(menId, {
    id: menId,
    createdById: hostId,
    parentTournamentId: parentId,
    categoryLabel: 'MEN',
    name: 'Gokul Cup - MEN',
    isPublic: true
  });
  state.tournaments.set(womenId, {
    id: womenId,
    createdById: hostId,
    parentTournamentId: parentId,
    categoryLabel: 'WOMEN',
    name: 'Gokul Cup - WOMEN',
    isPublic: true
  });
  state.tournaments.set(legendsId, {
    id: legendsId,
    createdById: hostId,
    parentTournamentId: parentId,
    categoryLabel: 'LEGENDS',
    name: 'Gokul Cup - LEGENDS',
    isPublic: true
  });

  // Provision MEN (9 participating + 1 direct GCC Legends -> SELECTION_IN_PROGRESS with 0 selectionOrders)
  const menParticipatingIds: string[] = [];
  for (let i = 1; i <= 9; i++) {
    const tid = `men-team-${i}`;
    menParticipatingIds.push(tid);
    state.teams.set(tid, { id: tid, tournamentId: menId, name: `Men Team ${i}`, abbreviation: `M${i}` });
    const pid = `men-p-${i}`;
    state.players.set(pid, {
      id: pid,
      tournamentId: menId,
      playerNumber: i,
      fullName: `Men Marquee ${i}`,
      playerCategory: 'MARQUEE',
      isMarquee: true,
      isActive: true,
      allocationStatus: 'AVAILABLE',
      marqueePrice: BigInt(20000),
      basePrice: BigInt(2000)
    });
    state.marqueeDraftCards.push({
      id: `men-card-${i}`,
      draftId: 'draft-men',
      cardNumber: i,
      playerId: pid,
      marqueeFee: BigInt(20000),
      status: 'AVAILABLE',
      allocationMethod: 'MANUAL',
      selectedByTeamId: null
    });
  }
  state.teams.set('men-gcc', { id: 'men-gcc', tournamentId: menId, name: 'GCC Legends', abbreviation: 'GCC' });
  state.players.set('men-ankur', {
    id: 'men-ankur',
    tournamentId: menId,
    playerNumber: 10,
    fullName: 'Ankur Rajendra Gala',
    playerCategory: 'MARQUEE',
    isMarquee: true,
    isActive: true,
    allocationStatus: 'MARQUEE_ALLOCATED',
    marqueePrice: BigInt(30000),
    basePrice: BigInt(2000)
  });
  state.marqueeDirectAllocations.push({
    id: 'direct-ankur',
    draftId: 'draft-men',
    teamId: 'men-gcc',
    targetTeamName: 'GCC Legends',
    playerId: 'men-ankur',
    allocationFee: BigInt(30000)
  });
  state.marqueeDrafts.set('draft-men', {
    id: 'draft-men',
    tournamentId: menId,
    categoryKey: 'MEN',
    categoryLabel: 'MEN',
    status: 'SELECTION_IN_PROGRESS',
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 10,
    allocationFee: BigInt(0),
    isPublicVisible: true,
    participatingTeamIds: menParticipatingIds,
    participatingTeamCount: 9,
    currentTurnPosition: null,
    currentTurnTeamId: null,
    configLockedAt: null,
    orderDrawnAt: null,
    version: 1
  });

  // Provision WOMEN (4 participating + 2 direct -> CONFIGURATION_IN_PROGRESS with 4 pre-draw placeholder rows)
  const womenParticipatingIds: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const tid = `women-team-${i}`;
    womenParticipatingIds.push(tid);
    state.teams.set(tid, { id: tid, tournamentId: womenId, name: `Women Team ${i}`, abbreviation: `W${i}` });
    const pid = `women-p-${i}`;
    state.players.set(pid, {
      id: pid,
      tournamentId: womenId,
      playerNumber: 100 + i,
      fullName: `Women Marquee ${i}`,
      playerCategory: 'WOMEN',
      isMarquee: true,
      isActive: true,
      allocationStatus: 'AVAILABLE',
      marqueePrice: BigInt(20000),
      basePrice: BigInt(2000)
    });
    state.marqueeDraftCards.push({
      id: `women-card-${i}`,
      draftId: 'draft-women',
      cardNumber: i,
      playerId: pid,
      marqueeFee: BigInt(20000),
      status: 'AVAILABLE',
      allocationMethod: 'MANUAL',
      selectedByTeamId: null
    });
    state.marqueeSelectionOrders.push({
      id: `women-pre-${i}`,
      draftId: 'draft-women',
      teamId: tid,
      position: i,
      hasSelected: false,
      isSkipped: false
    });
  }
  for (let d = 1; d <= 2; d++) {
    const tid = `women-direct-team-${d}`;
    const pid = `women-direct-p-${d}`;
    state.teams.set(tid, { id: tid, tournamentId: womenId, name: `Women Direct Team ${d}`, abbreviation: `WD${d}` });
    state.players.set(pid, {
      id: pid,
      tournamentId: womenId,
      playerNumber: 110 + d,
      fullName: `Women Direct ${d}`,
      playerCategory: 'WOMEN',
      isMarquee: true,
      isActive: true,
      allocationStatus: 'MARQUEE_ALLOCATED',
      marqueePrice: BigInt(30000),
      basePrice: BigInt(2000)
    });
    state.marqueeDirectAllocations.push({
      id: `direct-women-${d}`,
      draftId: 'draft-women',
      teamId: tid,
      targetTeamName: `Women Direct Team ${d}`,
      playerId: pid,
      allocationFee: BigInt(30000)
    });
  }
  state.marqueeDrafts.set('draft-women', {
    id: 'draft-women',
    tournamentId: womenId,
    categoryKey: 'WOMEN',
    categoryLabel: 'WOMEN',
    status: 'CONFIGURATION_IN_PROGRESS',
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 6,
    allocationFee: BigInt(0),
    isPublicVisible: true,
    participatingTeamIds: womenParticipatingIds,
    participatingTeamCount: 4,
    currentTurnPosition: null,
    currentTurnTeamId: null,
    configLockedAt: null,
    orderDrawnAt: null,
    version: 1
  });

  // Provision LEGENDS (3 participating + 0 direct -> CONFIGURATION_IN_PROGRESS with 3 pre-draw placeholder rows)
  const legendsParticipatingIds: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const tid = `legends-team-${i}`;
    legendsParticipatingIds.push(tid);
    state.teams.set(tid, { id: tid, tournamentId: legendsId, name: `Legends Team ${i}`, abbreviation: `L${i}` });
    const pid = `legends-p-${i}`;
    state.players.set(pid, {
      id: pid,
      tournamentId: legendsId,
      playerNumber: 200 + i,
      fullName: `Legends Marquee ${i}`,
      playerCategory: 'LEGENDS',
      isMarquee: true,
      isActive: true,
      allocationStatus: 'AVAILABLE',
      marqueePrice: BigInt(20000),
      basePrice: BigInt(2000)
    });
    state.marqueeDraftCards.push({
      id: `legends-card-${i}`,
      draftId: 'draft-legends',
      cardNumber: i,
      playerId: pid,
      marqueeFee: BigInt(20000),
      status: 'AVAILABLE',
      allocationMethod: 'MANUAL',
      selectedByTeamId: null
    });
    state.marqueeSelectionOrders.push({
      id: `legends-pre-${i}`,
      draftId: 'draft-legends',
      teamId: tid,
      position: i,
      hasSelected: false,
      isSkipped: false
    });
  }
  state.marqueeDrafts.set('draft-legends', {
    id: 'draft-legends',
    tournamentId: legendsId,
    categoryKey: 'LEGENDS',
    categoryLabel: 'LEGENDS',
    status: 'CONFIGURATION_IN_PROGRESS',
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 3,
    allocationFee: BigInt(0),
    isPublicVisible: true,
    participatingTeamIds: legendsParticipatingIds,
    participatingTeamCount: 3,
    currentTurnPosition: null,
    currentTurnTeamId: null,
    configLockedAt: null,
    orderDrawnAt: null,
    version: 1
  });

  const mockDb = createInMemoryDrawDb(state);
  const origQueryRaw = (prisma as any).$queryRaw;
  const origTx = (prisma as any).$transaction;
  const origUser = (prisma as any).user;
  const origTournamentMember = (prisma as any).tournamentMember;
  const origTournament = (prisma as any).tournament;
  const origTeam = (prisma as any).team;
  const origTeamMembership = (prisma as any).teamMembership;
  const origPlayer = (prisma as any).player;
  const origDraft = (prisma as any).marqueeDraft;
  const origCard = (prisma as any).marqueeDraftCard;
  const origDirect = (prisma as any).marqueeDirectAllocation;
  const origOrder = (prisma as any).marqueeSelectionOrder;
  const origAudit = (prisma as any).marqueeDraftAuditLog;

  (prisma as any).$queryRaw = mockDb.$queryRaw;
  (prisma as any).$transaction = mockDb.$transaction;
  (prisma as any).user = mockDb.user;
  (prisma as any).tournamentMember = mockDb.tournamentMember;
  (prisma as any).tournament = mockDb.tournament;
  (prisma as any).team = mockDb.team;
  (prisma as any).teamMembership = mockDb.teamMembership;
  (prisma as any).player = mockDb.player;
  (prisma as any).marqueeDraft = mockDb.marqueeDraft;
  (prisma as any).marqueeDraftCard = mockDb.marqueeDraftCard;
  (prisma as any).marqueeDirectAllocation = mockDb.marqueeDirectAllocation;
  (prisma as any).marqueeSelectionOrder = mockDb.marqueeSelectionOrder;
  (prisma as any).marqueeDraftAuditLog = mockDb.marqueeDraftAuditLog;

  const hostToken = jwt.sign({ id: hostId, role: UserRole.TOURNAMENT_ADMIN }, config.jwtSecret, {
    expiresIn: '1h'
  });
  const ownerToken = jwt.sign({ id: ownerId, role: UserRole.TEAM_OWNER }, config.jwtSecret, {
    expiresIn: '1h'
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Unauthorized owner cannot draw random order
    const forbiddenDraw = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-men/draw-order',
      ownerToken,
      {}
    );
    assert.equal(forbiddenDraw.status, 403);

    // 2. MEN prepared into SELECTION_IN_PROGRESS with 0 selectionOrders CAN now draw once,
    // while simultaneous duplicate draw fails with 409!
    const [menDrawA, menDrawB] = await Promise.all([
      apiJson(baseUrl, 'POST', '/marquee-draft/host/drafts/draft-men/draw-order', hostToken, {}),
      apiJson(baseUrl, 'POST', '/marquee-draft/host/drafts/draft-men/draw-order', hostToken, {})
    ]);
    assert.deepEqual([menDrawA.status, menDrawB.status].sort(), [200, 409]);
    const menOk = menDrawA.status === 200 ? menDrawA.json.data : menDrawB.json.data;
    assert.equal(menOk.status, 'ORDER_DRAWN');
    assert.equal(menOk.selectionOrder.length, 9);
    assert.ok(menOk.orderDrawnAt);
    assert.equal(menOk.cards.length, 9);
    assert.equal(menOk.directAllocations.length, 1);

    // Repeating draw after persisted order is rejected (409)
    const menRepeat = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-men/draw-order',
      hostToken,
      {}
    );
    assert.equal(menRepeat.status, 409);

    // 3. WOMEN cannot draw while CONFIGURATION_IN_PROGRESS -> must lock first -> then draws cleanly (4 hidden + 2 direct preserved)
    const womenPreLockDraw = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-women/draw-order',
      hostToken,
      {}
    );
    assert.equal(womenPreLockDraw.status, 400);

    const womenLock = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-women/lock',
      hostToken,
      {}
    );
    assert.equal(womenLock.status, 200, womenLock.json?.message || 'womenLock failed');
    assert.equal(womenLock.json.data.status, 'CONFIGURATION_LOCKED');
    assert.equal(womenLock.json.data.selectionOrder.length, 0);

    const womenDraw = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-women/draw-order',
      hostToken,
      {}
    );
    assert.equal(womenDraw.status, 200, womenDraw.json?.message || 'womenDraw failed');
    assert.equal(womenDraw.json.data.status, 'ORDER_DRAWN');
    assert.equal(womenDraw.json.data.selectionOrder.length, 4);
    assert.equal(womenDraw.json.data.directAllocations.length, 2);

    // 4. LEGENDS remains isolated and untouched until locked & drawn independently
    const legendsWorkspaceBefore = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/host/tournaments/${parentId}?category=LEGENDS`,
      hostToken
    );
    assert.equal(legendsWorkspaceBefore.status, 200);
    assert.equal(legendsWorkspaceBefore.json.data.draft.status, 'CONFIGURATION_IN_PROGRESS');
    assert.equal(legendsWorkspaceBefore.json.data.draft.orderDrawnAt, null);

    const legendsLock = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-legends/lock',
      hostToken,
      {}
    );
    assert.equal(legendsLock.status, 200);
    assert.equal(legendsLock.json.data.status, 'CONFIGURATION_LOCKED');

    const legendsDraw = await apiJson(
      baseUrl,
      'POST',
      '/marquee-draft/host/drafts/draft-legends/draw-order',
      hostToken,
      {}
    );
    assert.equal(legendsDraw.status, 200);
    assert.equal(legendsDraw.json.data.selectionOrder.length, 3);
    assert.ok(legendsDraw.json.data.orderDrawnAt);

    // Verify category isolation: MEN still has 9 orders & 1 direct; WOMEN still 4 & 2; LEGENDS 3 & 0
    const [menReload, womenReload, legendsReload] = await Promise.all([
      apiJson(baseUrl, 'GET', `/marquee-draft/host/tournaments/${parentId}?category=MEN`, hostToken),
      apiJson(baseUrl, 'GET', `/marquee-draft/host/tournaments/${parentId}?category=WOMEN`, hostToken),
      apiJson(baseUrl, 'GET', `/marquee-draft/host/tournaments/${parentId}?category=LEGENDS`, hostToken)
    ]);
    assert.equal(menReload.json.data.draft.selectionOrder.length, 9);
    assert.equal(womenReload.json.data.draft.selectionOrder.length, 4);
    assert.equal(legendsReload.json.data.draft.selectionOrder.length, 3);

    // Locked orders for WOMEN and LEGENDS also strictly reject regeneration (409)
    const [womenRepeat, legendsRepeat] = await Promise.all([
      apiJson(baseUrl, 'POST', '/marquee-draft/host/drafts/draft-women/draw-order', hostToken, {}),
      apiJson(baseUrl, 'POST', '/marquee-draft/host/drafts/draft-legends/draw-order', hostToken, {})
    ]);
    assert.equal(womenRepeat.status, 409);
    assert.equal(legendsRepeat.status, 409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeRedisClients().catch(() => {});
    (prisma as any).$queryRaw = origQueryRaw;
    (prisma as any).$transaction = origTx;
    (prisma as any).user = origUser;
    (prisma as any).tournamentMember = origTournamentMember;
    (prisma as any).tournament = origTournament;
    (prisma as any).team = origTeam;
    (prisma as any).teamMembership = origTeamMembership;
    (prisma as any).player = origPlayer;
    (prisma as any).marqueeDraft = origDraft;
    (prisma as any).marqueeDraftCard = origCard;
    (prisma as any).marqueeDirectAllocation = origDirect;
    (prisma as any).marqueeSelectionOrder = origOrder;
    (prisma as any).marqueeDraftAuditLog = origAudit;
  }
});
