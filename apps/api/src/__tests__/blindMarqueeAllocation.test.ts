import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { io as ioClient, Socket } from 'socket.io-client';
import { prisma } from '@auctionos/database';
import { LotStatus, SOCKET_EVENTS, UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { setupSocketServer } from '../sockets/socketServer';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import { APPROVED_GOKUL_MARQUEE_ROSTER } from '../modules/marqueeDraft/marqueeRosterHelper';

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

function createInMemoryMarqueeDb(state: MockState) {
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
    const t = state.tournaments.get(draft.tournamentId);
    const cards = state.marqueeDraftCards
      .filter((c) => c.draftId === draft.id)
      .sort((a, b) => a.cardNumber - b.cardNumber)
      .map((c) => ({
        ...c,
        selectedByTeam: c.selectedByTeamId ? pickTeamRef(state.teams.get(c.selectedByTeamId)) : null,
        player: c.playerId
          ? {
              ...(state.players.get(c.playerId) || {}),
              purchases: state.players.get(c.playerId)?.purchases || [],
              lots: state.players.get(c.playerId)?.lots || []
            }
          : null
      }));
    const directAllocations = state.marqueeDirectAllocations
      .filter((d) => d.draftId === draft.id)
      .map((d) => ({
        ...d,
        team: d.teamId ? pickTeamRef(state.teams.get(d.teamId)) : null,
        player: {
          ...(state.players.get(d.playerId) || {}),
          purchases: [],
          lots: []
        }
      }));
    const selectionOrders = state.marqueeSelectionOrders
      .filter((o) => o.draftId === draft.id)
      .sort((a, b) => a.position - b.position)
      .map((o) => ({
        ...o,
        team: pickTeamRef(state.teams.get(o.teamId))
      }));
    const allocations = state.marqueeAllocations
      .filter((a) => a.draftId === draft.id)
      .map((a) => ({
        ...a,
        card: cards.find((c) => c.id === a.cardId) || null,
        team: pickTeamRef(state.teams.get(a.teamId)),
        player: state.players.get(a.playerId)
      }));

    return {
      ...draft,
      tournament: {
        id: t.id,
        name: t.name,
        currency: 'INR',
        isPublic: t.isPublic,
        status: t.status,
        auctions: [{ id: `auc-${t.id}`, status: 'READY' }]
      },
      currentTurnTeam: draft.currentTurnTeamId ? pickTeamRef(state.teams.get(draft.currentTurnTeamId)) : null,
      cards,
      directAllocations,
      selectionOrders,
      allocations
    };
  };

  const findTournament = (where: any) => {
    if (where?.id) return state.tournaments.get(where.id) || null;
    if (where?.OR) {
      for (const clause of where.OR) {
        for (const t of state.tournaments.values()) {
          if ((clause.id && t.id === clause.id) || (clause.slug && t.slug === clause.slug)) {
            return t;
          }
        }
      }
    }
    return null;
  };

  const hydrateTournament = (t: any) => {
    if (!t) return null;
    const children = Array.from(state.tournaments.values()).filter(
      (c) => c.parentTournamentId === t.id
    );
    const parent = t.parentTournamentId ? state.tournaments.get(t.parentTournamentId) || null : null;
    return {
      ...t,
      parentTournament: parent
        ? {
            ...parent,
            childAuctions: Array.from(state.tournaments.values())
              .filter((c) => c.parentTournamentId === parent.id)
              .map((c) => ({
                ...c,
                _count: {
                  teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
                  players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
                },
                auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }]
              }))
          }
        : null,
      childAuctions: children.map((c) => ({
        ...c,
        _count: {
          teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === c.id).length,
          players: Array.from(state.players.values()).filter((p) => p.tournamentId === c.id).length
        },
        auctions: [{ id: `auc-${c.id}`, status: 'READY', isPaused: false, mode: 'HYBRID' }]
      })),
      customFields: [],
      auctions: [
        {
          id: `auc-${t.id}`,
          name: `${t.name} Auction`,
          status: 'READY',
          isPaused: false,
          mode: 'HYBRID',
          countdownSeconds: 30,
          rules: {
            minSquadLimit: t.settings.minSquadLimit,
            maxSquadLimit: t.settings.maxSquadLimit,
            minBasePrice: t.settings.minBasePrice
          }
        }
      ],
      _count: {
        teams: Array.from(state.teams.values()).filter((tm) => tm.tournamentId === t.id).length,
        players: Array.from(state.players.values()).filter((p) => p.tournamentId === t.id).length,
        auctions: 1
      }
    };
  };

  const client: any = {
    $queryRaw: async () => [{ ok: 1 }],
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      const run = txQueue.then(() => fn(client));
      txQueue = run.catch(() => {});
      return run;
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.get(where.id);
        return u ? { ...u, orgMemberships: [{ organizationId: u.organizationId, role: u.role }] } : null;
      }
    },
    tournament: {
      findUnique: async ({ where }: any) => hydrateTournament(findTournament(where)),
      findFirst: async ({ where }: any) => hydrateTournament(findTournament(where))
    },
    tournamentMember: {
      findUnique: async () => null
    },
    team: {
      findMany: async ({ where, select }: any) => {
        const rows = Array.from(state.teams.values())
          .filter((tm) => {
            if (where?.tournamentId && tm.tournamentId !== where.tournamentId) return false;
            if (where?.id?.in && !where.id.in.includes(tm.id)) return false;
            return true;
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        return select
          ? rows.map((tm) => pickTeamRef(tm))
          : rows.map((tm) => ({ ...tm, purchases: tm.purchases || [], memberships: [] }));
      },
      count: async ({ where }: any) => {
        return Array.from(state.teams.values()).filter(
          (tm) => !where?.tournamentId || tm.tournamentId === where.tournamentId
        ).length;
      }
    },
    teamMembership: {
      findFirst: async ({ where }: any) => {
        return (
          state.teamMemberships.find(
            (m) =>
              m.userId === where.userId &&
              (!where.status || m.status === where.status) &&
              (!where.team?.tournamentId ||
                state.teams.get(m.teamId)?.tournamentId === where.team.tournamentId)
          ) || null
        );
      },
      findMany: async ({ where }: any) => {
        return state.teamMemberships.filter(
          (m) =>
            m.userId === where.userId &&
            (!where.status || m.status === where.status) &&
            (!where.team?.tournamentId ||
              state.teams.get(m.teamId)?.tournamentId === where.team.tournamentId)
        );
      }
    },
    player: {
      findMany: async ({ where }: any) => {
        return Array.from(state.players.values()).filter((p) => {
          if (where?.tournamentId && p.tournamentId !== where.tournamentId) return false;
          if (where?.isActive !== undefined && p.isActive !== where.isActive) return false;
          if (where?.id?.in && !where.id.in.includes(p.id)) return false;
          if (!matchesFullName(p, where)) return false;
          if (
            where?.OR &&
            where.OR.some((c: any) => c.isMarquee !== undefined || c.playerCategory?.contains)
          ) {
            const catHit = Boolean(p.isMarquee) || String(p.playerCategory || '').toLowerCase().includes('marquee');
            if (!catHit) return false;
          }
          return true;
        });
      },
      findUnique: async ({ where }: any) => {
        const p = state.players.get(where.id);
        return p ? { ...p, purchases: [], lots: [] } : null;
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
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const now = new Date();
        const row = {
          id,
          version: 1,
          allocationFee: BigInt(0),
          isPublicVisible: false,
          participatingTeamIds: [],
          participatingTeamCount: 0,
          currentTurnPosition: null,
          currentTurnTeamId: null,
          configLockedAt: null,
          configLockedById: null,
          orderDrawnAt: null,
          orderDrawnById: null,
          selectionStartedAt: null,
          revealStartedAt: null,
          revealedAt: null,
          revealedById: null,
          finalizedAt: null,
          finalizedById: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data
        };
        state.marqueeDrafts.set(id, row);
        return hydrateDraft(row);
      },
      update: async ({ where, data }: any) => {
        const existing = state.marqueeDrafts.get(where.id);
        if (!existing) throw new Error('Draft not found');
        const next = { ...existing, ...data, updatedAt: new Date() };
        if (data?.version?.increment) next.version = existing.version + data.version.increment;
        state.marqueeDrafts.set(where.id, next);
        return hydrateDraft(next);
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
          if (where?.playerId?.in && !where.playerId.in.includes(c.playerId)) return false;
          if (where?.playerId?.not === null && c.playerId == null) return false;
          return true;
        });
      },
      deleteMany: async ({ where }: any) => {
        const before = state.marqueeDraftCards.length;
        state.marqueeDraftCards = state.marqueeDraftCards.filter((c) => {
          if (where?.draftId && c.draftId !== where.draftId) return true;
          if (where?.id?.notIn && where.id.notIn.includes(c.id)) return true;
          return false;
        });
        return { count: before - state.marqueeDraftCards.length };
      },
      createMany: async ({ data }: any) => {
        for (const item of data) {
          state.marqueeDraftCards.push({
            id: crypto.randomUUID(),
            marqueeFee: null,
            selectedByTeamId: null,
            selectedByUserId: null,
            selectionPosition: null,
            allocationMethod: 'OWNER',
            allocatedByUserId: null,
            allocationReason: null,
            selectedAt: null,
            revealedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...item
          });
        }
        return { count: data.length };
      },
      update: async ({ where, data }: any) => {
        const card = state.marqueeDraftCards.find((c) => c.id === where.id);
        if (!card) throw new Error('Card not found');
        Object.assign(card, data, { updatedAt: new Date() });
        return card;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const c of state.marqueeDraftCards) {
          if (where?.id?.in && !where.id.in.includes(c.id)) continue;
          if (where?.draftId && c.draftId !== where.draftId) continue;
          Object.assign(c, data, { updatedAt: new Date() });
          count++;
        }
        return { count };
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
          if (where?.playerId?.in && !where.playerId.in.includes(da.playerId)) return false;
          return true;
        });
      },
      deleteMany: async ({ where }: any) => {
        const before = state.marqueeDirectAllocations.length;
        state.marqueeDirectAllocations = state.marqueeDirectAllocations.filter(
          (d) => d.draftId !== where.draftId
        );
        return { count: before - state.marqueeDirectAllocations.length };
      },
      createMany: async ({ data }: any) => {
        for (const item of data) {
          state.marqueeDirectAllocations.push({
            id: crypto.randomUUID(),
            createdAt: new Date(),
            updatedAt: new Date(),
            ...item
          });
        }
        return { count: data.length };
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
        for (const item of data) {
          state.marqueeSelectionOrders.push({
            id: crypto.randomUUID(),
            createdAt: new Date(),
            ...item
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

function installPrismaMock(mockDb: any) {
  const originals: Record<string, any> = {};
  for (const key of Object.keys(mockDb)) {
    originals[key] = (prisma as any)[key];
    (prisma as any)[key] = mockDb[key];
  }
  return () => {
    for (const key of Object.keys(originals)) {
      (prisma as any)[key] = originals[key];
    }
  };
}

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  predicate?: (data: T) => boolean,
  timeoutMs = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        clearTimeout(timer);
        socket.off(event, handler);
        resolve(data);
      }
    };
    socket.on(event, handler);
  });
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

test('GOKUL CUP S2 Blind Mystery Marquee Allocation: Strict Roster, Privacy, Auto-Fill, Concurrency, Socket.IO & Reveal', async () => {
  const orgId = crypto.randomUUID();
  const hostId = crypto.randomUUID();
  const menOwnerId = crypto.randomUUID();
  const gccOwnerId = crypto.randomUUID();
  const parentId = crypto.randomUUID();
  const menId = crypto.randomUUID();
  const womenId = crypto.randomUUID();
  const legendsId = crypto.randomUUID();

  const state: MockState = {
    users: new Map([
      [
        hostId,
        {
          id: hostId,
          email: 'host@gokul.test',
          fullName: 'Gokul Host',
          role: UserRole.TOURNAMENT_ADMIN,
          isActive: true,
          organizationId: orgId,
          authorizedTournamentId: null
        }
      ],
      [
        menOwnerId,
        {
          id: menOwnerId,
          email: 'owner.men@gokul.test',
          fullName: 'Solar Strikers Owner',
          role: UserRole.TEAM_OWNER,
          isActive: true,
          organizationId: orgId,
          authorizedTournamentId: menId
        }
      ],
      [
        gccOwnerId,
        {
          id: gccOwnerId,
          email: 'owner.gcc@gokul.test',
          fullName: 'GCC Owner',
          role: UserRole.TEAM_OWNER,
          isActive: true,
          organizationId: orgId,
          authorizedTournamentId: menId
        }
      ]
    ]),
    tournaments: new Map([
      [
        parentId,
        {
          id: parentId,
          organizationId: orgId,
          createdById: hostId,
          name: 'GOKUL CUP — SEASON 2',
          slug: 'gokul-cup-s2',
          isEventSeries: true,
          parentTournamentId: null,
          categoryLabel: null,
          isPublic: true,
          status: 'UPCOMING',
          settings: { minSquadLimit: 9, maxSquadLimit: 10, minBasePrice: BigInt(2000) }
        }
      ],
      [
        menId,
        {
          id: menId,
          organizationId: orgId,
          createdById: hostId,
          name: 'GOKUL CUP – MEN',
          slug: 'gokul-cup-men',
          isEventSeries: false,
          parentTournamentId: parentId,
          categoryLabel: 'MEN',
          isPublic: true,
          status: 'UPCOMING',
          settings: { minSquadLimit: 10, maxSquadLimit: 10, minBasePrice: BigInt(2000) }
        }
      ],
      [
        womenId,
        {
          id: womenId,
          organizationId: orgId,
          createdById: hostId,
          name: 'GOKUL CUP – WOMEN',
          slug: 'gokul-cup-women',
          isEventSeries: false,
          parentTournamentId: parentId,
          categoryLabel: 'WOMEN',
          isPublic: true,
          status: 'UPCOMING',
          settings: { minSquadLimit: 9, maxSquadLimit: 9, minBasePrice: BigInt(2000) }
        }
      ],
      [
        legendsId,
        {
          id: legendsId,
          organizationId: orgId,
          createdById: hostId,
          name: 'GOKUL CUP – LEGENDS',
          slug: 'gokul-cup-legends',
          isEventSeries: false,
          parentTournamentId: parentId,
          categoryLabel: 'LEGENDS',
          isPublic: true,
          status: 'UPCOMING',
          settings: { minSquadLimit: 10, maxSquadLimit: 10, minBasePrice: BigInt(2000) }
        }
      ]
    ]),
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

  // Seed 19 finalized Gokul S2 franchises (10 Men including GCC Legends, 6 Women, 3 Legends)
  const menTeamNames = [
    'GCC Legends',
    'Solar Strikers',
    'Shivam Royals',
    'Shah K Khiladi',
    'Chocovira Chargers',
    'RG Strikers',
    'Goregaon Titans',
    'Goregaon Warriors',
    'Mangal Jeevan Warriors',
    'Pending'
  ];
  const womenTeamNames = [
    'Sapphire Superqueens',
    'Pushti Vardhanam',
    'Vora Super Queen',
    'Bhoomi United',
    'Fearless Flames',
    'Rheo Rangers'
  ];
  const legendsTeamNames = ['Arjun Avengers', 'Shahi Legends', 'Crown Warriors'];

  const addTeams = (tid: string, names: string[]) => {
    const ids: Record<string, string> = {};
    for (const nm of names) {
      const id = crypto.randomUUID();
      state.teams.set(id, {
        id,
        tournamentId: tid,
        name: nm,
        abbreviation: nm.slice(0, 4).toUpperCase(),
        ownerName: 'Owner',
        logoUrl: null,
        logoStatus: 'PENDING',
        color: '#8D1619',
        initialPurse: BigInt(200000),
        remainingPurse: BigInt(200000),
        minSquadSize: tid === menId ? 11 : 10,
        maxSquadSize: tid === menId ? 11 : 10
      });
      ids[nm] = id;
    }
    return ids;
  };
  const menTeamIds = addTeams(menId, menTeamNames);
  addTeams(womenId, womenTeamNames);
  addTeams(legendsId, legendsTeamNames);

  state.teamMemberships.push(
    { id: crypto.randomUUID(), teamId: menTeamIds['Solar Strikers'], userId: menOwnerId, status: 'APPROVED' },
    { id: crypto.randomUUID(), teamId: menTeamIds['GCC Legends'], userId: gccOwnerId, status: 'APPROVED' }
  );

  // Seed the 19 approved marquee players + Dhairya Chheda (#103 Regular) + unapproved distractor names
  const tidByCat: Record<'MEN' | 'WOMEN' | 'LEGENDS', string> = {
    MEN: menId,
    WOMEN: womenId,
    LEGENDS: legendsId
  };
  for (const spec of APPROVED_GOKUL_MARQUEE_ROSTER) {
    const pid = crypto.randomUUID();
    state.players.set(pid, {
      id: pid,
      tournamentId: tidByCat[spec.category],
      playerNumber: spec.expectedPlayerNumber ?? 1,
      fullName: spec.dbPlayerName,
      displayName: null,
      photoUrl: null,
      role: 'ALL_ROUNDER',
      playerCategory: spec.category,
      isMarquee: false, // Even if isMarquee wasn't pre-flipped in DB, strict roster handles it cleanly!
      marqueePrice: null,
      basePrice: BigInt(2000),
      isActive: true,
      allocationStatus: 'AVAILABLE'
    });
  }

  const dhairyaId = crypto.randomUUID();
  state.players.set(dhairyaId, {
    id: dhairyaId,
    tournamentId: menId,
    playerNumber: 103,
    fullName: 'Dhairya Chheda',
    playerCategory: 'Regular',
    isMarquee: false,
    marqueePrice: null,
    basePrice: BigInt(2000),
    isActive: true,
    allocationStatus: 'AVAILABLE'
  });

  // Distractor non-approved players (even if someone wrongly flagged isMarquee=true in DB!)
  const fakeMenId = crypto.randomUUID();
  state.players.set(fakeMenId, {
    id: fakeMenId,
    tournamentId: menId,
    playerNumber: 4,
    fullName: 'Karan Rajesh Shah',
    playerCategory: 'MEN',
    isMarquee: true,
    marqueePrice: BigInt(30000),
    basePrice: BigInt(2000),
    isActive: true,
    allocationStatus: 'AVAILABLE'
  });

  const restorePrisma = installPrismaMock(createInMemoryMarqueeDb(state));
  let httpServer: http.Server | null = null;
  let ioServer: ReturnType<typeof setupSocketServer> | null = null;
  const sockets: Socket[] = [];

  try {
    const app = createApp();
    httpServer = http.createServer(app);
    ioServer = setupSocketServer(httpServer);
    await new Promise<void>((resolve) => httpServer!.listen(0, '127.0.0.1', resolve));
    const port = (httpServer.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const hostToken = jwt.sign({ id: hostId }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: menOwnerId }, config.jwtSecret, { expiresIn: '1h' });

    const allHiddenNames = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => !s.isDirectAllocation).map(
      (s) => s.dbPlayerName
    );
    const regularAndDistractorNames = ['Dhairya Chheda', 'Karan Rajesh Shah'];

    // Connect Host, Owner, and Spectator Socket.IO clients
    const hostSocket = ioClient(baseUrl, { auth: { token: hostToken }, transports: ['websocket'] });
    const ownerSocket = ioClient(baseUrl, {
      auth: { token: ownerToken, teamId: menTeamIds['Solar Strikers'] },
      transports: ['websocket']
    });
    const specSocket = ioClient(baseUrl, { transports: ['websocket'] });
    sockets.push(hostSocket, ownerSocket, specSocket);

    await Promise.all(
      sockets.map((s) => new Promise<void>((res) => (s.connected ? res() : s.once('connect', () => res()))))
    );

    const emittedEvents: any[] = [];
    for (const evt of [
      SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT,
      SOCKET_EVENTS.MARQUEE_AUTO_FILLED,
      SOCKET_EVENTS.MARQUEE_ALL_SELECTIONS_COMPLETED
    ]) {
      ownerSocket.on(evt, (p) => emittedEvents.push({ client: 'owner', evt, payload: p }));
      specSocket.on(evt, (p) => emittedEvents.push({ client: 'spec', evt, payload: p }));
      hostSocket.on(evt, (p) => emittedEvents.push({ client: 'host', evt, payload: p }));
    }

    // Pre-AutoFill: Host, Owner & Spectator join cleanly (unconfigured waiting preview is visible publicly with sealed zero-player cards)
    await Promise.all(
      [hostSocket, ownerSocket, specSocket].map(
        (s) =>
          new Promise<void>((res, rej) => {
            s.once(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, () => res());
            s.emit(SOCKET_EVENTS.MARQUEE_JOIN, { tournamentId: menId, categoryKey: 'MEN' }, (ack: any) => {
              if (ack && ack.ok === false) rej(new Error(ack.error || 'MARQUEE_JOIN failed'));
            });
          })
      )
    );
    const preSpecState = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${menId}?category=MEN`
    );
    assert.equal(preSpecState.status, 200);
    assert.equal(preSpecState.json.data.draft.cards.length, 9);
    assert.ok(preSpecState.json.data.draft.cards.every((c: any) => c.player === null && c.playerId === null));

    // -------------------------------------------------------------------------
    // TEST 1 & 2: Strict Approved Roster Enforcement (reject Regular & unapproved players)
    // -------------------------------------------------------------------------
    const nonGccMenTeams = Object.entries(menTeamIds)
      .filter(([nm]) => nm !== 'GCC Legends')
      .map(([, id]) => id);

    const regularRejectRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${menId}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: nonGccMenTeams,
        assignments: nonGccMenTeams.map((_, idx) => ({
          cardNumber: idx + 1,
          playerId: idx === 0 ? dhairyaId : undefined
        })).filter((a) => a.playerId)
      }
    );
    assert.equal(regularRejectRes.status, 400);

    const distractorRejectRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${menId}/configure`,
      hostToken,
      {
        categoryKey: 'MEN',
        participatingTeamIds: nonGccMenTeams,
        assignments: [{ cardNumber: 1, playerId: fakeMenId }]
      }
    );
    assert.equal(distractorRejectRes.status, 400);

    // Host workspace before Auto-Fill exposes ZERO regular or hidden marquee players
    const preHostWs = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/host/tournaments/${menId}?category=MEN`,
      hostToken
    );
    assert.equal(preHostWs.status, 200);
    assert.deepEqual(preHostWs.json.data.players, []);
    assert.equal(preHostWs.json.data.draft.blindPool.allocationStageLabel, 'Waiting for Allocation');
    assert.equal(preHostWs.json.data.draft.blindPool.requiredHiddenCount, 9);
    assert.equal(preHostWs.json.data.draft.directAllocations.length, 1);
    assert.equal(preHostWs.json.data.draft.directAllocations[0].player.fullName, 'Ankur Rajendra Gala');

    // -------------------------------------------------------------------------
    // TEST 3, 6, 7, 9, 10, 11, 12, 15: Concurrent MEN Auto-Fill + Privacy + Direct Allocation
    // -------------------------------------------------------------------------
    emittedEvents.length = 0;
    const [autoMenA, autoMenB] = await Promise.all([
      apiJson(baseUrl, 'POST', `/marquee-draft/host/tournaments/${menId}/auto-fill`, hostToken, {
        categoryKey: 'MEN',
        isPublicVisible: true
      }),
      apiJson(baseUrl, 'POST', `/marquee-draft/host/tournaments/${menId}/auto-fill`, hostToken, {
        categoryKey: 'MEN',
        isPublicVisible: true
      })
    ]);

    assert.equal(autoMenA.status, 200);
    assert.equal(autoMenB.status, 200);
    const reshuffleFlags = [autoMenA.json.reshuffled, autoMenB.json.reshuffled].sort();
    assert.deepEqual(reshuffleFlags, [false, true], 'Concurrent Auto-Fill must serialize cleanly');

    const menDraftId = autoMenA.json.data.draft.id;
    assert.equal(autoMenA.json.data.draft.totalCards, 9);
    assert.equal(autoMenA.json.data.draft.allocatedCount, 9);
    assert.equal(autoMenA.json.data.draft.status, 'READY_FOR_REVEAL');
    assert.equal(autoMenA.json.data.draft.blindPool.allocationStageLabel, 'Ready for Grand Reveal');

    // Check persisted DB records: 9 unique approved hidden cards + 1 direct Ankur Gala -> GCC Legends
    const dbMenCards = state.marqueeDraftCards.filter((c) => c.draftId === menDraftId);
    assert.equal(dbMenCards.length, 9);
    const dbCardPlayerIds = new Set(dbMenCards.map((c) => c.playerId));
    const dbCardTeamIds = new Set(dbMenCards.map((c) => c.selectedByTeamId));
    assert.equal(dbCardPlayerIds.size, 9, 'No player allocated twice');
    assert.equal(dbCardTeamIds.size, 9, 'All 9 participating franchises received 1 card');
    assert.ok(!dbCardTeamIds.has(menTeamIds['GCC Legends']), 'GCC Legends excluded from random cards');

    const ankurEntry = Array.from(state.players.values()).find((p) => p.fullName === 'Ankur Rajendra Gala')!;
    assert.ok(!dbCardPlayerIds.has(ankurEntry.id), 'Ankur Gala never enters random mystery pool');
    const dbMenDirects = state.marqueeDirectAllocations.filter((d) => d.draftId === menDraftId);
    assert.equal(dbMenDirects.length, 1);
    assert.equal(dbMenDirects[0].playerId, ankurEntry.id);
    assert.equal(dbMenDirects[0].teamId, menTeamIds['GCC Legends']);

    // Zero hidden names/IDs anywhere in Host, Owner, Spectator HTTP responses or Socket.IO events pre-reveal
    const hostGetPostAuto = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/host/tournaments/${menId}?category=MEN`,
      hostToken
    );
    const ownerGetPostAuto = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/owner/tournaments/${menId}?category=MEN`,
      ownerToken
    );
    const spectatorGetPostAuto = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${menId}?category=MEN`
    );

    assert.equal(hostGetPostAuto.status, 200);
    assert.equal(ownerGetPostAuto.status, 200);
    assert.equal(spectatorGetPostAuto.status, 200);

    const blindResponses: Array<{ name: string; resp: any; maskTeam: boolean }> = [
      { name: 'autoMenA', resp: autoMenA.json, maskTeam: false },
      { name: 'hostGetPostAuto', resp: hostGetPostAuto.json, maskTeam: false },
      { name: 'ownerGetPostAuto', resp: ownerGetPostAuto.json, maskTeam: true },
      { name: 'spectatorGetPostAuto', resp: spectatorGetPostAuto.json, maskTeam: true }
    ];
    for (const { resp, maskTeam } of blindResponses) {
      const serialized = JSON.stringify(resp);
      for (const hiddenName of allHiddenNames) {
        assert.ok(!serialized.includes(hiddenName), `Leaked hidden player name pre-reveal: ${hiddenName}`);
      }
      for (const distractor of regularAndDistractorNames) {
        assert.ok(!serialized.includes(distractor), `Leaked regular/unapproved name: ${distractor}`);
      }
      for (const pid of dbCardPlayerIds) {
        assert.ok(!serialized.includes(pid), `Leaked hidden playerId pre-reveal: ${pid}`);
      }
      assert.ok(
        resp.data.draft.cards.every(
          (c: any) =>
            c.player === null &&
            c.playerId === null &&
            c.marqueeFee === null &&
            (!maskTeam || (c.selectedByTeamId === null && c.selectedByTeam === null))
        )
      );
    }

    // Verify Socket.IO emitted payloads contain ZERO hidden player names or IDs
    const socketSerialized = JSON.stringify(emittedEvents);
    for (const hiddenName of allHiddenNames) {
      assert.ok(!socketSerialized.includes(hiddenName), `Socket leaked pre-reveal name: ${hiddenName}`);
    }
    for (const pid of dbCardPlayerIds) {
      assert.ok(!socketSerialized.includes(pid), `Socket leaked pre-reveal playerId: ${pid}`);
    }

    // Now that MEN draft is public & blind-allocated, Spectator joins room cleanly and receives sanitized masked snapshot
    const specJoinSnap = await new Promise<any>((res, rej) => {
      specSocket.once(SOCKET_EVENTS.MARQUEE_STATE_SNAPSHOT, (snap) => res(snap));
      specSocket.emit(SOCKET_EVENTS.MARQUEE_JOIN, { tournamentId: menId, categoryKey: 'MEN' }, (ack: any) => {
        if (ack && ack.ok === false) rej(new Error(ack.error || 'Spectator join failed'));
      });
    });
    assert.equal(specJoinSnap.cards.length, 9);
    assert.ok(specJoinSnap.cards.every((c: any) => c.player === null && c.playerId === null && c.marqueeFee === null));

    // -------------------------------------------------------------------------
    // TEST 8: Repeated Auto-Fill does NOT silently reshuffle completed allocations
    // -------------------------------------------------------------------------
    const snapshotBeforeRepeat = dbMenCards.map((c) => ({
      cardNumber: c.cardNumber,
      playerId: c.playerId,
      teamId: c.selectedByTeamId
    }));
    const repeatRes = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${menId}/auto-fill`,
      hostToken,
      { categoryKey: 'MEN' }
    );
    assert.equal(repeatRes.status, 200);
    assert.equal(repeatRes.json.alreadyCompleted, true);
    assert.equal(repeatRes.json.reshuffled, false);
    const snapshotAfterRepeat = state.marqueeDraftCards
      .filter((c) => c.draftId === menDraftId)
      .map((c) => ({ cardNumber: c.cardNumber, playerId: c.playerId, teamId: c.selectedByTeamId }));
    assert.deepEqual(snapshotAfterRepeat, snapshotBeforeRepeat);

    // -------------------------------------------------------------------------
    // TEST 4 & 5: WOMEN (4 random + 2 direct: Shriya -> Bhoomi United, Jiah -> Fearless Flames) & LEGENDS (3 random) Auto-Fill
    // -------------------------------------------------------------------------
    const autoWomen = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${womenId}/auto-fill`,
      hostToken,
      { categoryKey: 'WOMEN', isPublicVisible: true }
    );
    assert.equal(autoWomen.status, 200);
    assert.equal(autoWomen.json.data.draft.allocatedCount, 4);
    assert.equal(autoWomen.json.data.draft.directAllocations.length, 2);
    const womenCards = state.marqueeDraftCards.filter((c) => c.draftId === autoWomen.json.data.draft.id);
    assert.equal(womenCards.length, 4);
    assert.equal(new Set(womenCards.map((c) => c.playerId)).size, 4);

    const autoLegends = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${legendsId}/auto-fill`,
      hostToken,
      { categoryKey: 'LEGENDS', isPublicVisible: true }
    );
    assert.equal(autoLegends.status, 200);
    assert.equal(autoLegends.json.data.draft.allocatedCount, 3);
    const legendsCards = state.marqueeDraftCards.filter((c) => c.draftId === autoLegends.json.data.draft.id);
    assert.equal(legendsCards.length, 3);
    assert.equal(new Set(legendsCards.map((c) => c.playerId)).size, 3);

    // -------------------------------------------------------------------------
    // TEST 13 & 14 & 15: Reset Confirmation, Unauthorized/Premature Reveal Rejection, Authorized Grand Reveal
    // -------------------------------------------------------------------------
    // Test Reset Confirmation: missing confirmOverride or reason fails (400), confirmed reset clears cards while preserving direct allocation
    const resetMissingConfirm = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reset`,
      hostToken,
      { reason: 'Reset without confirmation flag', confirmOverride: false }
    );
    assert.equal(resetMissingConfirm.status, 400);

    const resetConfirmed = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reset`,
      hostToken,
      { reason: 'Re-running blind allocation after check', confirmOverride: true }
    );
    assert.equal(resetConfirmed.status, 200);
    assert.equal(resetConfirmed.json.data.draft.allocatedCount, 0);
    assert.equal(resetConfirmed.json.data.draft.directAllocations.length, 1);

    // Premature Host Grand Reveal after reset MUST be rejected (400)
    const prematureReveal = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(prematureReveal.status, 400);

    // Re-run Auto-Fill cleanly so MEN is ready again
    const reAutoMen = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${menId}/auto-fill`,
      hostToken,
      { categoryKey: 'MEN', isPublicVisible: true }
    );
    assert.equal(reAutoMen.status, 200);
    assert.equal(reAutoMen.json.data.draft.allocatedCount, 9);

    // Unauthorized reveal (Owner -> 403, Spectator -> 401) rejected
    const ownerRevealBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reveal`,
      ownerToken,
      {}
    );
    assert.equal(ownerRevealBlocked.status, 403);

    const anonRevealBlocked = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reveal`,
      undefined,
      {}
    );
    assert.equal(anonRevealBlocked.status, 401);

    // Authorized Host Grand Reveal publishes synchronized mappings across Host, Owner & Spectator sockets
    const ownerRevealP = waitForEvent(ownerSocket, SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED);
    const specRevealP = waitForEvent(specSocket, SOCKET_EVENTS.MARQUEE_REVEAL_COMPLETED);

    const authReveal = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${menDraftId}/reveal`,
      hostToken,
      {}
    );
    assert.equal(authReveal.status, 200);
    assert.equal(authReveal.json.data.status, 'REVEALED');
    assert.equal(authReveal.json.data.isRevealed, true);
    assert.ok(authReveal.json.data.revealedAt);
    assert.equal(authReveal.json.data.revealedById, hostId);
    assert.equal(authReveal.json.data.cards.length, 9);
    assert.ok(authReveal.json.data.cards.every((c: any) => Boolean(c.player?.fullName) && Boolean(c.selectedByTeam?.name)));

    const [ownerRevealPayload, specRevealPayload] = await Promise.all([ownerRevealP, specRevealP]);
    assert.equal(ownerRevealPayload.isRevealed, true);
    assert.equal(specRevealPayload.isRevealed, true);
    assert.equal(ownerRevealPayload.cards.length, 9);
    assert.equal(specRevealPayload.cards.length, 9);
    assert.equal(ownerRevealPayload.directAllocations[0].player.fullName, 'Ankur Rajendra Gala');

    // Purse balances remain untouched until explicit Finalize
    for (const tm of state.teams.values()) {
      assert.equal(Number(tm.remainingPurse), 200000);
    }

    // -------------------------------------------------------------------------
    // REGRESSION BUG 1 & 2: Host Manual Franchise Assignment + Spectator Visibility Pre/Post Reveal
    // -------------------------------------------------------------------------
    // Reset WOMEN draft first, prepare sealed cards for Host manual franchise assignment
    const womenDraftId = autoWomen.json.data.draft.id;
    const resetWomen = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womenDraftId}/reset`,
      hostToken,
      { reason: 'Preparing manual franchise card assignment flow', confirmOverride: true }
    );
    assert.equal(resetWomen.status, 200);

    // Clear reset cards cleanly and prepare sealed cards
    state.marqueeDraftCards = state.marqueeDraftCards.filter((c) => c.draftId !== womenDraftId);
    const prepWomen = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${womenId}/prepare-cards`,
      hostToken,
      { categoryKey: 'WOMEN', isPublicVisible: true }
    );
    assert.equal(prepWomen.status, 200);
    const prepWomenCards = prepWomen.json.data.draft.cards;
    assert.equal(prepWomenCards.length, 4);
    assert.equal(prepWomen.json.data.draft.directAllocations.length, 2);
    assert.equal(prepWomen.json.data.draft.allocatedCount, 0);
    assert.ok(prepWomenCards.every((c: any) => c.player === null && c.playerId === null && c.selectedByTeamId === null));

    const womenTeams = Array.from(state.teams.values())
      .filter((t) => t.tournamentId === womenId && t.name !== 'Bhoomi United' && t.name !== 'Fearless Flames')
      .sort((a, b) => a.name.localeCompare(b.name));

    // Host assigns card #01 -> Team 0
    const assign1 = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womenDraftId}/assign-franchise`,
      hostToken,
      { cardId: prepWomenCards[0].id, teamId: womenTeams[0].id }
    );
    assert.equal(assign1.status, 200);
    assert.equal(assign1.json.data.draft.allocatedCount, 1);
    assert.equal(assign1.json.data.draft.cards[0].selectedByTeam.id, womenTeams[0].id);
    assert.equal(assign1.json.data.draft.cards[0].player, null, 'Assigning franchise MUST NOT reveal player');

    // Duplicate franchise assignment (Team 0 onto card #02) MUST be rejected (409)
    const dupFranchise = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womenDraftId}/assign-franchise`,
      hostToken,
      { cardId: prepWomenCards[1].id, teamId: womenTeams[0].id }
    );
    assert.equal(dupFranchise.status, 409);

    // Silent overwrite of card #01 without confirmReassign MUST be rejected (409)
    const silentOverwrite = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womenDraftId}/assign-franchise`,
      hostToken,
      { cardId: prepWomenCards[0].id, teamId: womenTeams[1].id }
    );
    assert.equal(silentOverwrite.status, 409);

    // Confirmed reassignment succeeds cleanly & writes audit log without player names
    const confirmedReassign = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/drafts/${womenDraftId}/assign-franchise`,
      hostToken,
      { cardId: prepWomenCards[0].id, teamId: womenTeams[1].id, confirmReassign: true, reason: 'Swap franchise cleanly' }
    );
    assert.equal(confirmedReassign.status, 200);
    assert.equal(confirmedReassign.json.data.draft.cards[0].selectedByTeam.id, womenTeams[1].id);

    // Assign remaining franchises (#02 gets Team 0, #03..#04 get Team 2..3)
    const assignRestTargets = [womenTeams[0].id, womenTeams[2].id, womenTeams[3].id];
    for (let idx = 0; idx < assignRestTargets.length; idx++) {
      const r = await apiJson(
        baseUrl,
        'POST',
        `/marquee-draft/host/drafts/${womenDraftId}/assign-franchise`,
        hostToken,
        { cardId: prepWomenCards[idx + 1].id, teamId: assignRestTargets[idx] }
      );
      assert.equal(r.status, 200);
    }

    // Spectator sees all 4 sealed WOMEN cards with assigned franchises + 2 direct allocations BEFORE reveal
    const specWomen = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${parentId}?category=WOMEN`
    );
    assert.equal(specWomen.status, 200);
    assert.equal(specWomen.json.data.draft.status, 'READY_FOR_REVEAL');
    assert.equal(specWomen.json.data.draft.cards.length, 4);
    assert.equal(specWomen.json.data.draft.directAllocations.length, 2);
    assert.ok(specWomen.json.data.draft.cards.every((c: any) => c.selectedByTeam?.name && c.player === null && c.playerId === null));

    // When host explicitly disables visibility, spectator HTTP + socket are blocked cleanly
    await apiJson(
      baseUrl,
      'PATCH',
      `/marquee-draft/host/drafts/${womenDraftId}/visibility`,
      hostToken,
      { isPublicVisible: false }
    );
    const blockedSpec = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${womenId}?category=WOMEN`
    );
    assert.equal(blockedSpec.status, 403);
    await apiJson(
      baseUrl,
      'PATCH',
      `/marquee-draft/host/drafts/${womenDraftId}/visibility`,
      hostToken,
      { isPublicVisible: true }
    );

    // -------------------------------------------------------------------------
    // REGRESSION BUG 3: Legends must resolve EXACT 3/3 cards even with AUCTION test purchase on Rajesh Hirji Dedhia
    // -------------------------------------------------------------------------
    const legendsDraftId = autoLegends.json.data.draft.id;
    state.marqueeDraftCards = state.marqueeDraftCards.filter((c) => c.draftId !== legendsDraftId);
    state.marqueeDrafts.delete(legendsDraftId);
    for (const p of state.players.values()) {
      if (p.tournamentId === legendsId && p.fullName === 'Rajesh Hirji Dedhia') {
        p.purchases = [{ id: crypto.randomUUID(), acquisitionType: 'AUCTION', isReversed: false }];
      }
    }

    const legendsAutoWithAuctionTest = await apiJson(
      baseUrl,
      'POST',
      `/marquee-draft/host/tournaments/${legendsId}/prepare-cards`,
      hostToken,
      { categoryKey: 'LEGENDS', isPublicVisible: true }
    );
    assert.equal(legendsAutoWithAuctionTest.status, 200);
    assert.equal(
      legendsAutoWithAuctionTest.json.data.draft.cards.length,
      3,
      'Legends must prepare 3/3 cards including Rajesh Hirji Dedhia despite prior AUCTION test lot'
    );

    const specLegends = await apiJson(
      baseUrl,
      'GET',
      `/marquee-draft/public/tournaments/${parentId}?category=LEGENDS`
    );
    assert.equal(specLegends.status, 200);
    assert.equal(specLegends.json.data.draft.cards.length, 3);
    assert.ok(specLegends.json.data.draft.cards.every((c: any) => c.player === null && c.playerId === null));

    const preAuditDump = JSON.stringify(state.marqueeDraftAuditLogs);
    assert.ok(!preAuditDump.includes('Bhumi Malay Shah'), 'Audit logs must never leak player names pre-reveal');
  } finally {
    for (const s of sockets) s.disconnect();
    if (ioServer) {
      await new Promise<void>((resolve) => ioServer!.close(() => resolve()));
    } else if (httpServer) {
      await new Promise<void>((resolve) => httpServer!.close(() => resolve()));
    }
    await closeRedisClients().catch(() => {});
    restorePrisma();
  }
});
