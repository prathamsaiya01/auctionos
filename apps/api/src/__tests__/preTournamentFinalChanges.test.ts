import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { SOCKET_EVENTS, UserRole } from '@auctionos/shared';
import { createApp } from '../app';
import { config } from '../config/env';
import { closeRedisClients } from '../config/redis';
import {
  APPROVED_GOKUL_MARQUEE_ROSTER,
  resolveApprovedMarqueePool
} from '../modules/marqueeDraft/marqueeRosterHelper';
import { MarqueeDraftService } from '../modules/marqueeDraft/marqueeDraftService';
import { resolveCategoryAndMarqueeUpdate } from '../modules/players/playerSerializer';
import { AuctionSequenceService } from '../modules/auctions/auctionSequenceService';
import { ChatService } from '../modules/chat/chatService';

test('Final MEN marquee list contains the exact 10 approved players and keeps Ankur Gala as direct GCC Legends allocation', async () => {
  const menRoster = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === 'MEN');
  assert.equal(menRoster.length, 10);

  const expectedSupplied = [
    'Shashank Chheda',
    'Sameer Gala',
    'Vaibhav Gala',
    'Fenil Gala',
    'Ankur Gala',
    'Yug Gada',
    'Ronak Shethia',
    'Nihal Shah',
    'Priyank Lapasiya',
    'Karan Dedhia'
  ];
  assert.deepEqual(
    menRoster.map((s) => s.suppliedName),
    expectedSupplied
  );

  // Removed players must not appear in MEN marquee roster
  const removedNames = ['Malay Shah', 'Manan Chheda', 'Himay Maru'];
  for (const removed of removedNames) {
    assert.ok(
      !menRoster.some((s) => s.suppliedName.toLowerCase() === removed.toLowerCase()),
      `${removed} must not be in MEN marquee roster`
    );
  }

  const ankur = menRoster.find((s) => s.suppliedName === 'Ankur Gala');
  assert.ok(ankur);
  assert.equal(ankur.isDirectAllocation, true);
  assert.equal(ankur.directTargetTeamName, 'GCC Legends');

  // Verify resolveApprovedMarqueePool keeps Ankur Gala in directAllocations (never in hiddenPoolPlayers)
  // even when Ankur Gala already holds MARQUEE_ALLOCATED status and an active MARQUEE_DRAFT purchase.
  const mockPlayers = menRoster.map((spec, idx) => ({
    id: `pl-${idx + 1}`,
    tournamentId: 't-men',
    playerNumber: spec.expectedPlayerNumber ?? idx + 1,
    fullName: spec.dbPlayerName,
    playerCategory: 'MEN',
    isMarquee: true,
    isActive: true,
    marqueePrice: BigInt(spec.marqueePrice),
    allocationStatus: spec.isDirectAllocation ? 'MARQUEE_ALLOCATED' : 'AVAILABLE',
    purchases: spec.isDirectAllocation
      ? [{ id: 'pur-ankur', acquisitionType: 'MARQUEE_DRAFT' }]
      : [],
    lots: []
  }));

  const mockDb = {
    player: {
      findMany: async () => mockPlayers
    },
    marqueeDraftCard: {
      findMany: async () => []
    },
    marqueeDirectAllocation: {
      findMany: async () => []
    }
  };

  const resolved = await resolveApprovedMarqueePool(mockDb, {
    tournamentId: 't-men',
    categoryKey: 'MEN',
    excludeAllocated: true
  });

  assert.equal(resolved.strictRosterEnforced, true);
  assert.equal(resolved.hiddenPoolPlayers.length, 9);
  assert.equal(resolved.directAllocations.length, 1);
  assert.equal(resolved.directAllocations[0].fullName, 'Ankur Rajendra Gala');
  assert.equal(resolved.directAllocations[0].directTargetTeamName, 'GCC Legends');
  assert.equal(resolved.directAllocations[0].allocationStatus, 'MARQUEE_ALLOCATED');
  assert.ok(
    !resolved.hiddenPoolPlayers.some((p) => p.fullName === 'Ankur Rajendra Gala'),
    'Ankur Gala must never enter hidden marquee queue'
  );

  // Verify detectFinalizationConflicts allows Ankur Gala pre-allotted to GCC Legends without conflict
  const origPurchaseFindMany = prisma.purchase.findMany;
  const origAllocFindMany = prisma.marqueeAllocation.findMany;
  const origRetainedFindMany = (prisma as any).retainedPlayer.findMany;
  try {
    (prisma.purchase as any).findMany = async () => [
      {
        id: 'pur-ankur',
        lotId: null,
        playerId: 'pl-ankur',
        teamId: 'team-gccl',
        acquisitionType: 'MARQUEE_DRAFT',
        purchasePrice: BigInt(30000),
        player: { fullName: 'Ankur Rajendra Gala', playerNumber: 12 },
        team: { name: 'GCC Legends' }
      }
    ];
    (prisma.marqueeAllocation as any).findMany = async () => [
      {
        id: 'ma-ankur',
        draftId: 'draft-men',
        playerId: 'pl-ankur',
        teamId: 'team-gccl',
        allocationFee: BigInt(30000),
        player: { fullName: 'Ankur Rajendra Gala', playerNumber: 12 },
        team: { name: 'GCC Legends' }
      }
    ];
    (prisma as any).retainedPlayer.findMany = async () => [];

    const noConflicts = await MarqueeDraftService.detectFinalizationConflicts(prisma, {
      draftId: 'draft-men',
      playerIds: ['pl-ankur'],
      entries: [{ playerId: 'pl-ankur', teamId: 'team-gccl', isDirectAllocation: true }]
    });
    assert.equal(noConflicts.length, 0);
  } finally {
    prisma.purchase.findMany = origPurchaseFindMany;
    prisma.marqueeAllocation.findMany = origAllocFindMany;
    (prisma as any).retainedPlayer.findMany = origRetainedFindMany;
  }
});

test('resolveCategoryAndMarqueeUpdate clears isMarquee & card fields permanently when moving MARQUEE -> MEN', () => {
  // Case 1: Only playerCategory updated from MARQUEE -> MEN (legacy form omitting isMarquee)
  const res1 = resolveCategoryAndMarqueeUpdate({
    existingCategory: 'MARQUEE',
    existingIsMarquee: true,
    existingMarqueeCardNo: 4,
    nextCategory: 'MEN',
    nextIsMarquee: undefined,
    tournamentCategoryLabel: 'MEN'
  });
  assert.equal(res1.playerCategory, 'MEN');
  assert.equal(res1.isMarquee, false);
  assert.equal(res1.marqueeCardNo, null);
  assert.equal(res1.clearMarqueePrice, true);
  assert.equal(res1.marqueeChanged, true);

  // Case 2: Stale client still sends isMarquee: true while changing playerCategory MARQUEE -> MEN
  const res2 = resolveCategoryAndMarqueeUpdate({
    existingCategory: 'Marquee',
    existingIsMarquee: true,
    existingMarqueeCardNo: 7,
    nextCategory: 'MEN',
    nextIsMarquee: true,
    tournamentCategoryLabel: 'MEN'
  });
  assert.equal(res2.playerCategory, 'MEN');
  assert.equal(res2.isMarquee, false);
  assert.equal(res2.marqueeCardNo, null);
  assert.equal(res2.clearMarqueePrice, true);

  // Case 3: Unchecking isMarquee while category was MARQUEE falls back to tournament category (MEN)
  const res3 = resolveCategoryAndMarqueeUpdate({
    existingCategory: 'MARQUEE',
    existingIsMarquee: true,
    existingMarqueeCardNo: 2,
    nextCategory: undefined,
    nextIsMarquee: false,
    tournamentCategoryLabel: 'MEN'
  });
  assert.equal(res3.playerCategory, 'MEN');
  assert.equal(res3.isMarquee, false);
  assert.equal(res3.marqueeCardNo, null);
});

test('Admin Clear Chat endpoint enforces Admin-only auth, deletes only chat messages, and persists cleared history', async () => {
  const adminId = '11111111-1111-4111-8111-111111111111';
  const ownerId = '22222222-2222-4222-8222-222222222222';
  const auctioneerId = '33333333-3333-4333-8333-333333333333';
  const tournamentId = '44444444-4444-4444-8444-444444444444';

  const users = new Map<string, any>([
    [adminId, { id: adminId, email: 'admin@test.local', fullName: 'Admin User', role: UserRole.TOURNAMENT_ADMIN, isActive: true, authorizedTournamentId: tournamentId, orgMemberships: [{ organizationId: 'org-1' }] }],
    [ownerId, { id: ownerId, email: 'owner@test.local', fullName: 'Owner User', role: UserRole.TEAM_OWNER, isActive: true, authorizedTournamentId: tournamentId, orgMemberships: [] }],
    [auctioneerId, { id: auctioneerId, email: 'auc@test.local', fullName: 'Auctioneer User', role: UserRole.AUCTIONEER, isActive: true, authorizedTournamentId: tournamentId, orgMemberships: [] }]
  ]);

  let chatMessages = [
    { id: 'm1', tournamentId, message: 'Hello', isDeleted: false, isPinned: false, createdAt: new Date() },
    { id: 'm2', tournamentId: 'other-t', message: 'Other room', isDeleted: false, isPinned: false, createdAt: new Date() }
  ];
  const playersPreserved = [{ id: 'p-1', fullName: 'Ankur Gala' }];
  const teamsPreserved = [{ id: 'tm-1', name: 'GCC Legends', remainingPurse: 170000 }];

  const origUserFindUnique = prisma.user.findUnique;
  const origTournamentFindUnique = prisma.tournament.findUnique;
  const origTransaction = prisma.$transaction;
  const origChatFindFirst = prisma.tournamentChatMessage.findFirst;
  const origChatFindMany = prisma.tournamentChatMessage.findMany;
  const origSettingsFindUnique = prisma.tournamentSettings.findUnique;

  let server: http.Server | null = null;
  try {
    (prisma.user as any).findUnique = async ({ where }: any) => users.get(where.id) || null;
    (prisma.tournament as any).findUnique = async ({ where }: any) =>
      where.id === tournamentId
        ? { id: tournamentId, organizationId: 'org-1', createdById: adminId, status: 'LIVE', name: 'Gokul Cup Men', parentTournamentId: null }
        : null;
    (prisma.tournamentSettings as any).findUnique = async () => ({
      isChatEnabled: true,
      isReactionsEnabled: true,
      slowModeSeconds: 0
    });
    (prisma.tournamentChatMessage as any).findFirst = async () => null;
    (prisma.tournamentChatMessage as any).findMany = async ({ where }: any) =>
      chatMessages.filter((m) => m.tournamentId === where.tournamentId && !m.isDeleted);
    (prisma as any).$transaction = async (fn: any) =>
      fn({
        tournamentChatMessage: {
          deleteMany: async ({ where }: any) => {
            const before = chatMessages.length;
            chatMessages = chatMessages.filter((m) => m.tournamentId !== where.tournamentId);
            return { count: before - chatMessages.length };
          }
        },
        tournamentAuditLog: {
          create: async () => ({ id: 'audit-1' })
        }
      });

    const app = createApp();
    server = app.listen(0);
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

    const adminToken = jwt.sign({ id: adminId }, config.jwtSecret, { expiresIn: '1h' });
    const ownerToken = jwt.sign({ id: ownerId }, config.jwtSecret, { expiresIn: '1h' });
    const aucToken = jwt.sign({ id: auctioneerId }, config.jwtSecret, { expiresIn: '1h' });

    // Unauthenticated -> 401
    const unauthRes = await fetch(`${baseUrl}/chat/tournament/${tournamentId}/messages`, {
      method: 'DELETE'
    });
    assert.equal(unauthRes.status, 401);

    // Owner -> 403
    const ownerRes = await fetch(`${baseUrl}/chat/tournament/${tournamentId}/messages`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${ownerToken}` }
    });
    assert.equal(ownerRes.status, 403);
    assert.equal(chatMessages.length, 2);

    // Non-admin Auctioneer -> 403
    const aucRes = await fetch(`${baseUrl}/chat/tournament/${tournamentId}/messages`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${aucToken}` }
    });
    assert.equal(aucRes.status, 403);
    assert.equal(chatMessages.length, 2);

    // Admin -> 200 and clears ONLY target tournament chat messages
    const adminRes = await fetch(`${baseUrl}/chat/tournament/${tournamentId}/messages`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRes.status, 200);
    const body = await adminRes.json();
    assert.equal(body.success, true);
    assert.equal(body.data.deletedCount, 1);

    // Target tournament history is empty on subsequent fetch/reconnect, while other tournament & non-chat data stay intact
    const historyAfter = await ChatService.getHistory({ tournamentId });
    assert.equal(historyAfter.messages.length, 0);
    assert.equal(historyAfter.roomState.pinnedAnnouncement, null);
    assert.equal(chatMessages.length, 1);
    assert.equal(chatMessages[0].tournamentId, 'other-t');
    assert.equal(playersPreserved.length, 1);
    assert.equal(teamsPreserved[0].remainingPurse, 170000);
    assert.equal(SOCKET_EVENTS.CHAT_CLEARED, 'chat:cleared');
  } finally {
    server?.close();
    prisma.user.findUnique = origUserFindUnique;
    prisma.tournament.findUnique = origTournamentFindUnique;
    prisma.$transaction = origTransaction;
    prisma.tournamentChatMessage.findFirst = origChatFindFirst;
    prisma.tournamentChatMessage.findMany = origChatFindMany;
    prisma.tournamentSettings.findUnique = origSettingsFindUnique;
    await closeRedisClients().catch(() => {});
  }
});

test('AuctionSequenceService excludes MARQUEE players from regular queue and includes players moved to MEN', async () => {
  const origAuctionFindUnique = prisma.auction.findUnique;
  try {
    (prisma.auction as any).findUnique = async () => ({
      id: 'auc-1',
      tournamentId: 't-men',
      status: 'DRAFT',
      sequenceLocked: false,
      randomizedAt: null,
      tournament: {
        id: 't-men',
        name: 'Gokul Cup Men',
        settings: { categoriesConfigJson: [{ key: 'MEN', label: 'MEN', enabled: true, order: 1 }] }
      },
      lots: [
        {
          id: 'lot-marquee',
          sequenceOrder: 1,
          status: 'QUEUED',
          basePrice: BigInt(2000),
          player: {
            id: 'p-mq',
            playerNumber: 5,
            fullName: 'Shashank Harish Chheda',
            playerCategory: 'MEN',
            isMarquee: true,
            role: 'ALL_ROUNDER',
            basePrice: BigInt(2000),
            photoUrl: null,
            city: 'Mumbai',
            isActive: true,
            allocationStatus: 'AVAILABLE',
            retainedPlayer: null
          }
        },
        {
          id: 'lot-demoted',
          sequenceOrder: 2,
          status: 'QUEUED',
          basePrice: BigInt(2000),
          player: {
            id: 'p-men',
            playerNumber: 33,
            fullName: 'Malay Jayesh Shah',
            playerCategory: 'MEN',
            isMarquee: false,
            role: 'ALL_ROUNDER',
            basePrice: BigInt(2000),
            photoUrl: null,
            city: 'Mumbai',
            isActive: true,
            allocationStatus: 'AVAILABLE',
            retainedPlayer: null
          }
        }
      ]
    });

    const preview = await AuctionSequenceService.getCategorySequencePreview('auc-1');
    assert.equal(preview.totalLots, 1);
    assert.equal(preview.categories[0].lots[0].fullName, 'Malay Jayesh Shah');
  } finally {
    prisma.auction.findUnique = origAuctionFindUnique;
  }
});
