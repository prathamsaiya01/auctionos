import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, LotStatus, AuctionStatus, TournamentStatus } from '@auctionos/database';
import { aggregateAuthoritativePurchases, calculatePurseState } from '@auctionos/auction-engine';
import { RetentionService } from '../modules/teams/retentionService';
import { AuctionService } from '../modules/auctions/auctionService';
import { AuctionSequenceService } from '../modules/auctions/auctionSequenceService';
import { TournamentService } from '../modules/tournaments/tournamentService';
import { GokulCupSeason2ResetService } from '../modules/tournaments/gokulCupSeason2ResetService';
import {
  GOKUL_S2_RETAINED_PLAYER_SPECS,
  matchRetentionPlayer,
  syncGokulCupS2RetainedPlayers
} from '../scripts/gokulCupS2SyncRetainedPlayers';
import {
  APPROVED_GOKUL_MARQUEE_ROSTER,
  resolveApprovedMarqueePool
} from '../modules/marqueeDraft/marqueeRosterHelper';
import { MarqueeDraftService } from '../modules/marqueeDraft/marqueeDraftService';

function createStatefulRetentionHarness(opts?: {
  includeWomenMarqueeConflicts?: boolean;
  womenSelectedCardConflict?: boolean;
  seedWomenDraftCards?: boolean;
  activeLotForNiti?: boolean;
  includeLegendsVasantShah?: boolean;
}) {
  const tournaments: any[] = [
    {
      id: 't-parent',
      name: 'GOKUL CUP Season 2',
      categoryLabel: null,
      isEventSeries: true,
      parentTournamentId: null,
      status: TournamentStatus.LIVE
    },
    {
      id: 't-men',
      name: 'GOKUL CUP - MEN',
      categoryLabel: 'MEN',
      isEventSeries: false,
      parentTournamentId: 't-parent',
      status: TournamentStatus.LIVE,
      scheduledAt: new Date('2026-12-20T04:30:00Z'),
      settings: {
        initialPurse: 200000n,
        minSquadLimit: 8,
        maxSquadLimit: 10,
        minBasePrice: 1000n
      }
    },
    {
      id: 't-women',
      name: 'GOKUL CUP - WOMEN',
      categoryLabel: 'WOMEN',
      isEventSeries: false,
      parentTournamentId: 't-parent',
      status: TournamentStatus.LIVE,
      scheduledAt: new Date('2026-12-20T04:30:00Z'),
      settings: {
        initialPurse: 200000n,
        minSquadLimit: 7,
        maxSquadLimit: 9,
        minBasePrice: 1000n
      }
    },
    {
      id: 't-legends',
      name: 'GOKUL CUP - LEGENDS',
      categoryLabel: 'LEGENDS',
      isEventSeries: false,
      parentTournamentId: 't-parent',
      status: TournamentStatus.LIVE,
      scheduledAt: new Date('2026-12-20T04:30:00Z'),
      settings: {
        initialPurse: 200000n,
        minSquadLimit: 8,
        maxSquadLimit: 10,
        minBasePrice: 1000n
      }
    }
  ];

  const teams: any[] = [
    // MEN teams
    { id: 'tm-gcc', tournamentId: 't-men', name: 'GCC Legends', abbreviation: 'GCCL', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#8D1619', logoUrl: null },
    { id: 'tm-solar', tournamentId: 't-men', name: 'Solar Strikers', abbreviation: 'SLR', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#EAB308', logoUrl: null },
    { id: 'tm-titans', tournamentId: 't-men', name: 'Goregaon Titans', abbreviation: 'GRT', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#0284C7', logoUrl: null },
    { id: 'tm-chv', tournamentId: 't-men', name: 'Chocovira Chargers', abbreviation: 'CHV', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#7C3AED', logoUrl: null },
    { id: 'tm-tn', tournamentId: 't-men', name: 'Tech Ninjas', abbreviation: 'TN', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#0F172A', logoUrl: null },
    { id: 'tm-rgs', tournamentId: 't-men', name: 'RG Strikers', abbreviation: 'RGS', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#DC2626', logoUrl: null },
    // WOMEN teams (note DB singular "Vora Super Queen")
    { id: 'tw-vora', tournamentId: 't-women', name: 'Vora Super Queen', abbreviation: 'VSQ', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#7C3AED', logoUrl: null },
    { id: 'tw-bhoomi', tournamentId: 't-women', name: 'Bhoomi United', abbreviation: 'BHU', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#059669', logoUrl: null },
    { id: 'tw-fearless', tournamentId: 't-women', name: 'Fearless Flames', abbreviation: 'FFL', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#DC2626', logoUrl: null },
    { id: 'tw-rheo', tournamentId: 't-women', name: 'Rheo Rangers', abbreviation: 'RHR', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#0284C7', logoUrl: null },
    { id: 'tw-sapphire', tournamentId: 't-women', name: 'Sapphire Superqueens', abbreviation: 'SSQ', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#2563EB', logoUrl: null },
    { id: 'tw-pushti', tournamentId: 't-women', name: 'Pushti Vardhanam', abbreviation: 'PSV', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 7, maxSquadSize: 9, color: '#8D1619', logoUrl: null },
    // LEGENDS teams
    { id: 'tl-crown', tournamentId: 't-legends', name: 'Crown Warriors', abbreviation: 'CRW', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#EAB308', logoUrl: null },
    { id: 'tl-arjun', tournamentId: 't-legends', name: 'Arjun Avengers', abbreviation: 'ARA', initialPurse: 200000n, remainingPurse: 200000n, minSquadSize: 8, maxSquadSize: 10, color: '#059669', logoUrl: null }
  ];

  const players: any[] = [
    // MEN 7 retained candidates + homonyms + ordinary pool players
    { id: 'pm-jinesh', tournamentId: 't-men', playerNumber: 14, fullName: 'Jinesh Ketan Gala', role: 'BATSMAN', playerCategory: 'A-Grade', basePrice: 2000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-varun', tournamentId: 't-men', playerNumber: 23, fullName: 'Varun Jitendra Shah', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-pratham', tournamentId: 't-men', playerNumber: 3, fullName: 'Pratham Vijay Saiya', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-tarachand', tournamentId: 't-men', playerNumber: 75, fullName: 'Tarachand Ratansi Gosar', role: 'BOWLER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-bhavya-gosar', tournamentId: 't-men', playerNumber: 61, fullName: 'Bhavya Tarachand Gosar', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-viveq', tournamentId: 't-men', playerNumber: 62, fullName: 'Viveq Tusharrkant Chheda', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-dhairav', tournamentId: 't-men', playerNumber: 104, fullName: 'Dhairav B Chheda', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-vishal', tournamentId: 't-men', playerNumber: 60, fullName: 'Vishal Girish Gala', role: 'BOWLER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-ord-sold', tournamentId: 't-men', playerNumber: 90, fullName: 'Ordinary Sold Player', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-ord-unsold', tournamentId: 't-men', playerNumber: 91, fullName: 'Ordinary Unsold Player', role: 'BOWLER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pm-ord-queued', tournamentId: 't-men', playerNumber: 92, fullName: 'Ordinary Queued Player', role: 'WICKET_KEEPER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    // WOMEN 6 retained candidates + 4 active WOMEN marquee pool players + homonym
    { id: 'pw-shweta', tournamentId: 't-women', playerNumber: 33, fullName: 'Shweta Dhaval Vora', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-shriya', tournamentId: 't-women', playerNumber: 21, fullName: 'Shriya Ritesh Shah', role: 'BATSMAN', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-jiah', tournamentId: 't-women', playerNumber: 2, fullName: 'Jiah Ajay Shah', role: 'ALL_ROUNDER', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-bhumi', tournamentId: 't-women', playerNumber: 15, fullName: 'Bhumi Malay Shah', role: 'ALL_ROUNDER', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: true, marqueePrice: 30000n, allocationStatus: 'AVAILABLE' },
    { id: 'pw-chinmayi', tournamentId: 't-women', playerNumber: 24, fullName: 'Chinmayi Upen Gada', role: 'BATSMAN', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: true, marqueePrice: 20000n, allocationStatus: 'AVAILABLE' },
    { id: 'pw-charmi', tournamentId: 't-women', playerNumber: 8, fullName: 'Charmi Nikhil Haria', role: 'ALL_ROUNDER', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: true, marqueePrice: 30000n, allocationStatus: 'AVAILABLE' },
    { id: 'pw-rishvi', tournamentId: 't-women', playerNumber: 5, fullName: 'Rishvi Kunal Gala', role: 'BOWLER', playerCategory: 'Marquee', basePrice: 2000n, isActive: true, isMarquee: true, marqueePrice: 20000n, allocationStatus: 'AVAILABLE' },
    { id: 'pw-kinjal-bahua', tournamentId: 't-women', playerNumber: 11, fullName: 'Kinjal Jinesh Bahua', role: 'BOWLER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-kinjal-shah', tournamentId: 't-women', playerNumber: 1, fullName: 'Kinjal Dipesh Shah', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-niti', tournamentId: 't-women', playerNumber: 16, fullName: 'Niti Hitesh Gala', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pw-vibha', tournamentId: 't-women', playerNumber: 14, fullName: 'Vibha Arpit Dedhia', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    // LEGENDS
    { id: 'pl-ashish', tournamentId: 't-legends', playerNumber: 6, fullName: 'Ashish Devchand Gala', role: 'ALL_ROUNDER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pl-vasant-furia', tournamentId: 't-legends', playerNumber: 16, fullName: 'Vasant Khimji Furia', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    { id: 'pl-piyush-shah', tournamentId: 't-legends', playerNumber: 18, fullName: 'Piyush Zaverilal Shah', role: 'BOWLER', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' },
    ...(opts?.includeLegendsVasantShah
      ? [{ id: 'pl-vasant-shah', tournamentId: 't-legends', playerNumber: 31, fullName: 'Vasant Shah', role: 'BATSMAN', playerCategory: 'Regular', basePrice: 1000n, isActive: true, isMarquee: false, marqueePrice: null, allocationStatus: 'AVAILABLE' }]
      : [])
  ];

  const auctions: any[] = [
    { id: 'auc-men', tournamentId: 't-men', name: 'MEN Live Auction', status: AuctionStatus.READY, isPaused: false, currentLotId: null, version: 1, rules: { minSquadLimit: 8, maxSquadLimit: 10, minBasePrice: 1000n, defaultIncrement: 500n } },
    { id: 'auc-women', tournamentId: 't-women', name: 'WOMEN Live Auction', status: AuctionStatus.READY, isPaused: false, currentLotId: null, version: 1, rules: { minSquadLimit: 7, maxSquadLimit: 9, minBasePrice: 1000n, defaultIncrement: 500n } },
    { id: 'auc-legends', tournamentId: 't-legends', name: 'LEGENDS Live Auction', status: AuctionStatus.READY, isPaused: false, currentLotId: null, version: 1, rules: { minSquadLimit: 8, maxSquadLimit: 10, minBasePrice: 1000n, defaultIncrement: 500n } }
  ];

  const lots: any[] = players.map((p, idx) => ({
    id: `lot-${p.id}`,
    auctionId: p.tournamentId === 't-men' ? 'auc-men' : p.tournamentId === 't-women' ? 'auc-women' : 'auc-legends',
    playerId: p.id,
    sequenceOrder: idx + 1,
    lotNumber: idx + 1,
    basePrice: p.basePrice,
    currentBid: 0n,
    winningTeamId: null,
    status: opts?.activeLotForNiti && p.id === 'pw-niti' ? LotStatus.ACTIVE : LotStatus.QUEUED,
    startedAt: null,
    soldAt: null
  }));
  if (opts?.activeLotForNiti) {
    auctions[1].status = AuctionStatus.PAUSED;
    auctions[1].isPaused = true;
    auctions[1].currentLotId = 'lot-pw-niti';
  }

  const marqueeDrafts: any[] = [
    {
      id: 'draft-women',
      tournamentId: 't-women',
      categoryKey: 'WOMEN',
      status: 'CONFIGURED',
      requiredTotalFranchises: 6,
      participatingTeamIds: [],
      participatingTeamCount: 6,
      version: 1,
      revealedAt: null,
      finalizedAt: null,
      completedAt: null
    }
  ];

  const marqueeCards: any[] =
    opts?.includeWomenMarqueeConflicts || opts?.seedWomenDraftCards || opts?.womenSelectedCardConflict
      ? [
          { id: 'mc-1', draftId: 'draft-women', cardNumber: 1, playerId: 'pw-rishvi', marqueeFee: 20000n, status: 'AVAILABLE', selectedByTeamId: null, selectedAt: null, revealedAt: null },
          { id: 'mc-2', draftId: 'draft-women', cardNumber: 2, playerId: 'pw-bhumi', marqueeFee: 30000n, status: 'AVAILABLE', selectedByTeamId: null, selectedAt: null, revealedAt: null },
          { id: 'mc-3', draftId: 'draft-women', cardNumber: 3, playerId: 'pw-charmi', marqueeFee: 30000n, status: 'AVAILABLE', selectedByTeamId: null, selectedAt: null, revealedAt: null },
          { id: 'mc-4', draftId: 'draft-women', cardNumber: 4, playerId: 'pw-jiah', marqueeFee: 30000n, status: opts?.womenSelectedCardConflict ? 'SELECTED' : 'AVAILABLE', selectedByTeamId: opts?.womenSelectedCardConflict ? 'tw-rheo' : null, selectedAt: opts?.womenSelectedCardConflict ? new Date() : null, revealedAt: null },
          { id: 'mc-5', draftId: 'draft-women', cardNumber: 5, playerId: 'pw-chinmayi', marqueeFee: 20000n, status: 'AVAILABLE', selectedByTeamId: null, selectedAt: null, revealedAt: null },
          { id: 'mc-6', draftId: 'draft-women', cardNumber: 6, playerId: 'pw-shriya', marqueeFee: 30000n, status: 'AVAILABLE', selectedByTeamId: null, selectedAt: null, revealedAt: null }
        ]
      : [];

  const marqueeDirectAllocations: any[] = [];
  const marqueeSelectionOrders: any[] = [];
  const marqueeAllocations: any[] = [];
  const retainedPlayers: any[] = [];
  const purchases: any[] = [];
  const bids: any[] = [];
  const purseLedgers: any[] = [];
  const auditLogs: any[] = [];
  let seq = 1;

  const matchesWhere = (row: any, where: any = {}): boolean => {
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((sub) => matchesWhere(row, sub))) return false;
        continue;
      }
      if (k === 'team' && v && typeof v === 'object') {
        const tm = teams.find((t) => t.id === row.teamId);
        if (!tm || !matchesWhere(tm, v)) return false;
        continue;
      }
      if (k === 'lot' && v && typeof v === 'object') {
        const lt = lots.find((l) => l.id === row.lotId);
        if (!lt || !matchesWhere(lt, v)) return false;
        continue;
      }
      if (k === 'auction' && v && typeof v === 'object') {
        const auc = auctions.find((a) => a.id === row.auctionId);
        if (!auc || !matchesWhere(auc, v)) return false;
        continue;
      }
      if (k === 'draft' && v && typeof v === 'object') {
        const dr = marqueeDrafts.find((d) => d.id === row.draftId);
        if (!dr || !matchesWhere(dr, v)) return false;
        continue;
      }
      const val = row[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('equals' in v) {
          const target = String((v as any).equals);
          if ((v as any).mode === 'insensitive') {
            if (String(val ?? '').toLowerCase() !== target.toLowerCase()) return false;
          } else if (val !== (v as any).equals) {
            return false;
          }
        }
        if ('in' in v && !(v as any).in.includes(val)) return false;
        if ('notIn' in v && (v as any).notIn.includes(val)) return false;
        if ('gt' in v && !(Number(val) > Number((v as any).gt))) return false;
        if ('not' in v && val === (v as any).not) return false;
      } else if (val !== v) {
        return false;
      }
    }
    return true;
  };

  const attachRelations = (table: string, row: any, include: any): any => {
    if (!row || !include) return { ...row };
    const out = { ...row };
    if (table === 'tournament') {
      if (include.auctions) out.auctions = auctions.filter((a) => a.tournamentId === row.id);
      if (include.teams) out.teams = teams.filter((t) => t.tournamentId === row.id);
      if (include.players) out.players = players.filter((p) => p.tournamentId === row.id);
      if (include.settings) out.settings = row.settings;
      if (include.marqueeDrafts) {
        out.marqueeDrafts = marqueeDrafts
          .filter((d) => d.tournamentId === row.id)
          .map((d) => attachRelations('marqueeDraft', d, { cards: { include: { player: true } }, directAllocations: { include: { player: true, team: true } }, allocations: true, selectionOrders: true }));
      }
    } else if (table === 'marqueeDraft') {
      if (include.cards) {
        out.cards = marqueeCards
          .filter((c) => c.draftId === row.id)
          .sort((a, b) => a.cardNumber - b.cardNumber)
          .map((c) => ({ ...c, player: players.find((p) => p.id === c.playerId) || null }));
      }
      if (include.directAllocations) {
        out.directAllocations = marqueeDirectAllocations
          .filter((da) => da.draftId === row.id)
          .map((da) => ({
            ...da,
            player: players.find((p) => p.id === da.playerId) || null,
            team: teams.find((t) => t.id === da.teamId) || null
          }));
      }
      if (include.allocations) out.allocations = marqueeAllocations.filter((al) => al.draftId === row.id);
      if (include.selectionOrders) out.selectionOrders = marqueeSelectionOrders.filter((so) => so.draftId === row.id);
    } else if (table === 'team') {
      if (include.tournament) {
        const t = tournaments.find((tr) => tr.id === row.tournamentId);
        out.tournament = t
          ? {
              ...t,
              auctions: auctions.filter((a) => a.tournamentId === t.id)
            }
          : null;
      }
      if (include.purchases) {
        out.purchases = purchases.filter((p) => p.teamId === row.id && !p.isReversed);
      }
      if (include.retainedPlayers) {
        out.retainedPlayers = retainedPlayers
          .filter((r) => r.teamId === row.id)
          .map((r) => ({ ...r, player: players.find((p) => p.id === r.playerId) || null }));
      }
    } else if (table === 'player') {
      if (include.purchases) out.purchases = purchases.filter((p) => p.playerId === row.id && !p.isReversed);
      if (include.retainedPlayer) {
        const rp = retainedPlayers.find((r) => r.playerId === row.id);
        out.retainedPlayer = rp
          ? { ...rp, team: teams.find((t) => t.id === rp.teamId) || null }
          : null;
      }
      if (include.lots) {
        const w = include.lots?.where || {};
        out.lots = lots.filter((l) => l.playerId === row.id && matchesWhere(l, w));
      }
      if (include.marqueeCards) {
        const w = include.marqueeCards?.where || {};
        out.marqueeCards = marqueeCards.filter((c) => c.playerId === row.id && matchesWhere(c, w));
      }
      if (include.marqueeDirectAllocations) {
        out.marqueeDirectAllocations = marqueeDirectAllocations.filter((d) => d.playerId === row.id);
      }
      if (include.retainedPlayer) {
        out.retainedPlayer = retainedPlayers.find((r) => r.playerId === row.id) || null;
      }
    } else if (table === 'retainedPlayer') {
      if (include.player) out.player = players.find((p) => p.id === row.playerId) || null;
      if (include.team) out.team = teams.find((t) => t.id === row.teamId) || null;
    } else if (table === 'auction') {
      if (include.rules) out.rules = row.rules;
      if (include.tournament) out.tournament = tournaments.find((t) => t.id === row.tournamentId);
      if (include.lots) {
        out.lots = lots
          .filter((l) => l.auctionId === row.id)
          .sort((a, b) => a.sequenceOrder - b.sequenceOrder)
          .map((l) => ({
            ...l,
            player: players.find((p) => p.id === l.playerId),
            bids: bids.filter((b) => b.lotId === l.id && !b.isReversed)
          }));
      }
    } else if (table === 'purchase') {
      if (include.team) out.team = teams.find((t) => t.id === row.teamId) || null;
      if (include.player) out.player = players.find((p) => p.id === row.playerId) || null;
    }
    return out;
  };

  const db: any = {
    $queryRawUnsafe: async () => [{ '?column?': 1 }],
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(db),
    tournament: {
      findUnique: async ({ where, include }: any) => {
        const row = tournaments.find((t) => t.id === where.id);
        return attachRelations('tournament', row, include);
      },
      findMany: async ({ where, include }: any = {}) =>
        tournaments.filter((t) => matchesWhere(t, where)).map((t) => attachRelations('tournament', t, include)),
      update: async ({ where, data }: any) => {
        const t = tournaments.find((tr) => tr.id === where.id);
        if (t) Object.assign(t, data);
        return t;
      }
    },
    tournamentSettings: {
      findUnique: async ({ where }: any) => tournaments.find((t) => t.id === where.tournamentId)?.settings || null
    },
    auctionRule: {
      findFirst: async ({ where }: any) => {
        const tid = where?.auction?.tournamentId;
        return auctions.find((a) => !tid || a.tournamentId === tid)?.rules || null;
      }
    },
    team: {
      findUnique: async ({ where, include }: any) => {
        const row = teams.find((t) => t.id === where.id);
        return attachRelations('team', row, include);
      },
      findMany: async ({ where, include }: any = {}) =>
        teams.filter((t) => matchesWhere(t, where)).map((t) => attachRelations('team', t, include)),
      update: async ({ where, data }: any) => {
        const row = teams.find((t) => t.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      }
    },
    player: {
      findUnique: async ({ where, include }: any) => {
        const row = players.find((p) => p.id === where.id);
        return attachRelations('player', row, include);
      },
      findMany: async ({ where, include }: any = {}) =>
        players.filter((p) => matchesWhere(p, where)).map((p) => attachRelations('player', p, include)),
      groupBy: async ({ where }: any) => {
        const matched = players.filter((p) => matchesWhere(p, where));
        const groups = new Map<string, number>();
        for (const p of matched) {
          groups.set(p.allocationStatus, (groups.get(p.allocationStatus) || 0) + 1);
        }
        return Array.from(groups.entries()).map(([allocationStatus, count]) => ({
          allocationStatus,
          _count: { _all: count }
        }));
      },
      update: async ({ where, data }: any) => {
        const row = players.find((p) => p.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const p of players) {
          if (matchesWhere(p, where)) {
            Object.assign(p, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    retainedPlayer: {
      findUnique: async ({ where, include }: any) => {
        const row = retainedPlayers.find((r) => (where.id ? r.id === where.id : r.playerId === where.playerId));
        return attachRelations('retainedPlayer', row, include);
      },
      findMany: async ({ where, include, select }: any = {}) =>
        retainedPlayers.filter((r) => matchesWhere(r, where)).map((r) => attachRelations('retainedPlayer', r, include || select)),
      aggregate: async ({ where }: any = {}) => {
        const matched = retainedPlayers.filter((r) => matchesWhere(r, where));
        const sum = matched.reduce((acc, r) => acc + BigInt(r.retentionPrice ?? 0), 0n);
        return { _sum: { retentionPrice: sum } };
      },
      create: async ({ data, include }: any) => {
        if (retainedPlayers.some((r) => r.playerId === data.playerId)) {
          throw new Error('Unique constraint failed on RetainedPlayer.playerId');
        }
        const row = { id: `ret-${seq++}`, retainedAt: new Date(), updatedAt: new Date(), ...data };
        retainedPlayers.push(row);
        return attachRelations('retainedPlayer', row, include);
      },
      update: async ({ where, data, include }: any) => {
        const row = retainedPlayers.find((r) => r.id === where.id);
        if (row) Object.assign(row, data, { updatedAt: new Date() });
        return attachRelations('retainedPlayer', row, include);
      },
      delete: async ({ where }: any) => {
        const idx = retainedPlayers.findIndex((r) => r.id === where.id);
        const [removed] = idx >= 0 ? retainedPlayers.splice(idx, 1) : [null];
        return removed;
      }
    },
    auction: {
      findUnique: async ({ where, include }: any) => {
        const row = auctions.find((a) => a.id === where.id);
        return attachRelations('auction', row, include);
      },
      update: async ({ where, data }: any) => {
        const row = auctions.find((a) => a.id === where.id);
        if (row) {
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'increment' in (v as any)) {
              row[k] = Number(row[k] || 0) + Number((v as any).increment);
            } else {
              row[k] = v;
            }
          }
        }
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const a of auctions) {
          if (matchesWhere(a, where)) {
            for (const [k, v] of Object.entries(data)) {
              if (v && typeof v === 'object' && 'increment' in (v as any)) {
                a[k] = Number(a[k] || 0) + Number((v as any).increment);
              } else {
                a[k] = v;
              }
            }
            count += 1;
          }
        }
        return { count };
      }
    },
    auctionLot: {
      findMany: async ({ where }: any = {}) => lots.filter((l) => matchesWhere(l, where)),
      count: async ({ where }: any = {}) => lots.filter((l) => matchesWhere(l, where)).length,
      update: async ({ where, data }: any) => {
        const row = lots.find((l) => l.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const l of lots) {
          if (matchesWhere(l, where)) {
            Object.assign(l, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    purchase: {
      findMany: async ({ where, include, select }: any = {}) =>
        purchases.filter((p) => matchesWhere(p, where)).map((p) => attachRelations('purchase', p, include || select)),
      aggregate: async ({ where }: any = {}) => {
        const matched = purchases.filter((p) => matchesWhere(p, where));
        const sum = matched.reduce((acc, p) => acc + BigInt(p.purchasePrice ?? 0), 0n);
        return { _sum: { purchasePrice: sum } };
      },
      update: async ({ where, data }: any) => {
        const row = purchases.find((p) => p.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const p of purchases) {
          if (matchesWhere(p, where)) {
            Object.assign(p, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    bid: {
      findMany: async ({ where }: any = {}) => bids.filter((b) => matchesWhere(b, where)),
      count: async ({ where }: any = {}) => bids.filter((b) => matchesWhere(b, where)).length,
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const b of bids) {
          if (matchesWhere(b, where)) {
            Object.assign(b, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    purseLedger: {
      findMany: async ({ where }: any = {}) =>
        purseLedgers
          .filter((l) => matchesWhere(l, where))
          .map((l) => ({ ...l, createdAt: l.createdAt || new Date() })),
      aggregate: async ({ where }: any = {}) => {
        const matched = purseLedgers.filter((l) => matchesWhere(l, where));
        const sum = matched.reduce((acc, l) => acc + BigInt(l.amount ?? 0), 0n);
        return { _sum: { amount: sum } };
      },
      create: async ({ data }: any) => {
        const row = { id: `led-${seq++}`, createdAt: new Date(), ...data };
        purseLedgers.push(row);
        return row;
      }
    },
    marqueeDraftCard: {
      findMany: async ({ where, include }: any = {}) =>
        marqueeCards
          .filter((c) => matchesWhere(c, where))
          .map((c) => (include?.player ? { ...c, player: players.find((p) => p.id === c.playerId) || null } : c)),
      createMany: async ({ data }: any) => {
        for (const row of data || []) {
          marqueeCards.push({ id: `mc-${seq++}`, selectedByTeamId: null, selectedAt: null, revealedAt: null, ...row });
        }
        return { count: (data || []).length };
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0;
        for (let i = marqueeCards.length - 1; i >= 0; i -= 1) {
          if (matchesWhere(marqueeCards[i], where)) {
            marqueeCards.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const c = marqueeCards.find((x) => x.id === where.id);
        if (c) Object.assign(c, data);
        return c;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const c of marqueeCards) {
          if (matchesWhere(c, where)) {
            Object.assign(c, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    marqueeDirectAllocation: {
      findMany: async ({ where }: any = {}) =>
        marqueeDirectAllocations.filter((d) => matchesWhere(d, where)),
      createMany: async ({ data }: any) => {
        for (const row of data || []) {
          marqueeDirectAllocations.push({ id: `mda-${seq++}`, createdAt: new Date(), ...row });
        }
        return { count: (data || []).length };
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0;
        for (let i = marqueeDirectAllocations.length - 1; i >= 0; i -= 1) {
          if (matchesWhere(marqueeDirectAllocations[i], where)) {
            marqueeDirectAllocations.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const d = marqueeDirectAllocations.find((x) => x.id === where.id);
        if (d) Object.assign(d, data);
        return d;
      }
    },
    marqueeSelectionOrder: {
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const so of marqueeSelectionOrders) {
          if (matchesWhere(so, where)) {
            Object.assign(so, data);
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }: any = {}) => {
        let count = 0;
        for (let i = marqueeSelectionOrders.length - 1; i >= 0; i -= 1) {
          if (matchesWhere(marqueeSelectionOrders[i], where)) {
            marqueeSelectionOrders.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      }
    },
    marqueeAllocation: {
      findMany: async ({ where }: any = {}) =>
        marqueeAllocations.filter((al) => matchesWhere(al, where)),
      create: async ({ data }: any) => {
        const row = { id: `mal-${seq++}`, allocatedAt: new Date(), ...data };
        marqueeAllocations.push(row);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const al of marqueeAllocations) {
          if (matchesWhere(al, where)) {
            Object.assign(al, data);
            count += 1;
          }
        }
        return { count };
      }
    },
    marqueeDraft: {
      findFirst: async ({ where, include }: any) => {
        const row = marqueeDrafts.find((m) => matchesWhere(m, where)) || null;
        return attachRelations('marqueeDraft', row, include);
      },
      findUnique: async ({ where, include }: any) => {
        const row = marqueeDrafts.find((m) => m.id === where.id) || null;
        return attachRelations('marqueeDraft', row, include);
      },
      findMany: async ({ where, include }: any = {}) =>
        marqueeDrafts
          .filter((m) => matchesWhere(m, where))
          .map((m) => attachRelations('marqueeDraft', m, include)),
      count: async ({ where }: any = {}) => marqueeDrafts.filter((m) => matchesWhere(m, where)).length,
      update: async ({ where, data }: any) => {
        const d = marqueeDrafts.find((m) => m.id === where.id);
        if (d) {
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'increment' in (v as any)) {
              d[k] = Number(d[k] || 0) + Number((v as any).increment);
            } else {
              d[k] = v;
            }
          }
        }
        return d;
      }
    },
    marqueeDraftAuditLog: {
      create: async ({ data }: any) => {
        const row = { id: `md-audit-${seq++}`, createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      }
    },
    auctionEvent: {
      create: async ({ data }: any) => ({ id: `ev-${seq++}`, ...data })
    },
    tournamentAuditLog: {
      create: async ({ data }: any) => {
        const row = { id: `audit-${seq++}`, createdAt: new Date(), ...data };
        auditLogs.push(row);
        return row;
      }
    }
  };

  return {
    db,
    state: {
      tournaments,
      teams,
      players,
      auctions,
      lots,
      marqueeCards,
      marqueeDrafts,
      marqueeDirectAllocations,
      marqueeAllocations,
      retainedPlayers,
      purchases,
      bids,
      purseLedgers,
      auditLogs
    }
  };
}

function patchPrismaSingleton(mockDb: any) {
  const keys = Object.keys(mockDb);
  const originals = new Map<string, any>();
  for (const k of keys) {
    originals.set(k, (prisma as any)[k]);
    (prisma as any)[k] = mockDb[k];
  }
  return () => {
    for (const [k, v] of originals.entries()) {
      (prisma as any)[k] = v;
    }
  };
}

test('All 15 Gokul Cup retention specifications match exact categories, franchises, and prices', () => {
  assert.equal(GOKUL_S2_RETAINED_PLAYER_SPECS.length, 15);
  assert.equal(GOKUL_S2_RETAINED_PLAYER_SPECS.filter((s) => s.category === 'MEN').length, 7);
  assert.equal(GOKUL_S2_RETAINED_PLAYER_SPECS.filter((s) => s.category === 'WOMEN').length, 6);
  assert.equal(GOKUL_S2_RETAINED_PLAYER_SPECS.filter((s) => s.category === 'LEGENDS').length, 2);

  const totalByCategory = GOKUL_S2_RETAINED_PLAYER_SPECS.reduce(
    (acc, s) => {
      acc[s.category] += s.retentionPrice;
      return acc;
    },
    { MEN: 0, WOMEN: 0, LEGENDS: 0 }
  );
  assert.deepEqual(totalByCategory, { MEN: 72000, WOMEN: 120000, LEGENDS: 40000 });
});

test('matchRetentionPlayer accurately distinguishes homonyms, middle names, missing names, and ambiguities', () => {
  const candidates = [
    { id: '1', fullName: 'Tarachand Ratansi Gosar', playerNumber: 75 },
    { id: '2', fullName: 'Bhavya Tarachand Gosar', playerNumber: 61 },
    { id: '3', fullName: 'Kinjal Jinesh Bahua', playerNumber: 11 },
    { id: '4', fullName: 'Kinjal Dipesh Shah', playerNumber: 1 },
    { id: '5', fullName: 'Dhairav B Chheda', playerNumber: 104 },
    { id: '6', fullName: 'Vasant Khimji Furia', playerNumber: 16 },
    { id: '7', fullName: 'Ritesh Shah', playerNumber: 24 }
  ];

  const tGosar = matchRetentionPlayer('Tarachand Gosar', candidates);
  assert.equal(tGosar.status, 'MATCHED');
  assert.equal(tGosar.player?.id, '1');

  const kBahua = matchRetentionPlayer('Kinjal Bahua', candidates);
  assert.equal(kBahua.status, 'MATCHED');
  assert.equal(kBahua.player?.id, '3');

  const dhairav = matchRetentionPlayer('Dhairav B Chheda', candidates);
  assert.equal(dhairav.status, 'MATCHED');
  assert.equal(dhairav.matchType, 'EXACT');
  assert.equal(dhairav.player?.id, '5');

  const vasantShah = matchRetentionPlayer('Vasant Shah', candidates);
  assert.equal(vasantShah.status, 'MISSING');
  assert.ok(vasantShah.nearMatches.some((m) => m.id === '6'));
  assert.ok(vasantShah.nearMatches.some((m) => m.id === '7'));

  const ambiguous = matchRetentionPlayer('Arjun Gala', [
    { id: 'a1', fullName: 'Arjun Rohit Gala' },
    { id: 'a2', fullName: 'Arjun Kiran Gala' }
  ]);
  assert.equal(ambiguous.status, 'AMBIGUOUS');
  assert.equal(ambiguous.matches.length, 2);
});

test('syncGokulCupS2RetainedPlayers detects conflicts on dry-run and applies idempotently when clean', async () => {
  const conflictHarness = createStatefulRetentionHarness({
    seedWomenDraftCards: true,
    womenSelectedCardConflict: true,
    activeLotForNiti: true
  });
  const restore1 = patchPrismaSingleton(conflictHarness.db);
  try {
    const dryRun = await syncGokulCupS2RetainedPlayers({
      apply: false,
      prisma: conflictHarness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });
    assert.equal(dryRun.readyCount, 13);
    assert.equal(dryRun.conflictCount, 3);
    assert.equal(dryRun.plan.find((p) => p.playerName === 'Jiah Ajay Shah')?.status, 'CONFLICT_MARQUEE_CARD');
    assert.equal(dryRun.plan.find((p) => p.playerName === 'Niti Gala')?.status, 'CONFLICT_ACTIVE_LOT');
    assert.equal(dryRun.plan.find((p) => p.playerName === 'Vasant Shah')?.dbPlayerName, 'Vasant Khimji Furia');
    assert.equal(dryRun.plan.find((p) => p.playerName === 'Shriya Ritesh Shah')?.status, 'READY_TO_RETAIN_WITH_MARQUEE_TRANSITION');
    assert.equal(dryRun.plan.find((p) => p.playerName === 'Shweta Vora')?.dbTeamName, 'Vora Super Queen');

    await assert.rejects(
      syncGokulCupS2RetainedPlayers({
        apply: true,
        prisma: conflictHarness.db,
        tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
      }),
      /Refusing --apply/
    );
    assert.equal(conflictHarness.state.retainedPlayers.length, 0);
  } finally {
    restore1();
  }

  // Now verify clean 15/15 idempotent sync + WOMEN 4-card direct marquee transition + Vasant Khimji Furia (#16)
  const cleanHarness = createStatefulRetentionHarness({
    seedWomenDraftCards: true
  });
  const restore2 = patchPrismaSingleton(cleanHarness.db);
  try {
    const cleanDryRun = await syncGokulCupS2RetainedPlayers({
      apply: false,
      prisma: cleanHarness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });
    assert.equal(cleanDryRun.readyCount, 15);
    assert.equal(cleanDryRun.conflictCount, 0);
    assert.equal(cleanDryRun.womenMarqueeDraftPlan?.remainingActiveMarqueePlayers.length, 4);
    assert.equal(cleanDryRun.womenMarqueeDraftPlan?.eligibleRemainingFranchises.length, 4);

    const firstApply = await syncGokulCupS2RetainedPlayers({
      apply: true,
      prisma: cleanHarness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });
    assert.equal(firstApply.appliedCount, 15);
    assert.equal(firstApply.conflictCount, 0);
    assert.equal(cleanHarness.state.retainedPlayers.length, 15);
    assert.equal(cleanHarness.state.marqueeCards.length, 4);
    assert.equal(cleanHarness.state.marqueeDirectAllocations.length, 2);
    assert.equal(
      cleanHarness.state.marqueeCards.some((c) => c.playerId === 'pw-shriya' || c.playerId === 'pw-jiah'),
      false,
      'Shriya & Jiah must NOT remain on active Women Marquee Draft cards'
    );
    assert.equal(cleanHarness.state.players.find((p) => p.id === 'pw-shriya')?.isMarquee, true);
    assert.equal(cleanHarness.state.players.find((p) => p.id === 'pw-shriya')?.marqueePrice, 30000n);
    assert.equal(cleanHarness.state.players.find((p) => p.id === 'pw-jiah')?.isMarquee, true);
    assert.equal(cleanHarness.state.players.find((p) => p.id === 'pw-jiah')?.marqueePrice, 30000n);
    assert.equal(cleanHarness.state.teams.find((t) => t.id === 'tw-bhoomi')?.remainingPurse, 170000n);
    assert.equal(cleanHarness.state.teams.find((t) => t.id === 'tw-fearless')?.remainingPurse, 150000n); // Jiah 30k + Kinjal 20k

    const titans = cleanHarness.state.teams.find((t) => t.id === 'tm-titans');
    assert.equal(titans.remainingPurse, 188000n); // Pratham 10k + Tarachand 2k = 12k

    // Re-run idempotency
    const secondApply = await syncGokulCupS2RetainedPlayers({
      apply: true,
      prisma: cleanHarness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });
    assert.equal(secondApply.appliedCount, 0);
    assert.equal(secondApply.alreadyRetainedCount, 15);
    assert.equal(cleanHarness.state.retainedPlayers.length, 15);
    assert.equal(cleanHarness.state.marqueeCards.length, 4);
    assert.equal(cleanHarness.state.marqueeDirectAllocations.length, 2);
    assert.equal(titans.remainingPurse, 188000n);
  } finally {
    restore2();
  }
});

test('aggregateAuthoritativePurchases and calculatePurseState track retained vs auction spend without double-counting', () => {
  const agg = aggregateAuthoritativePurchases(
    [{ playerId: 'auc-1', purchasePrice: 15000 }],
    [{ playerId: 'ret-1', retentionPrice: 20000 }, { playerId: 'ret-2', retentionPrice: 10000 }]
  );
  assert.deepEqual(agg, {
    amountSpent: 45000,
    playersPurchased: 3,
    retainedCount: 2,
    retainedSpent: 30000,
    auctionCount: 1,
    auctionSpent: 15000
  });

  const purse = calculatePurseState({
    totalKitty: 200000,
    ...agg,
    maxSquadSize: 10,
    minBasePrice: 1000,
    minSquadSize: 8
  });
  assert.equal(purse.availableBalance, 155000);
  assert.equal(purse.remainingSlots, 7);
  assert.equal(purse.onHold, 7000);
  assert.equal(purse.maximumBid, 148000);
  assert.equal(purse.retainedCount, 2);
  assert.equal(purse.retainedSpent, 30000);
  assert.equal(purse.auctionCount, 1);
  assert.equal(purse.auctionSpent, 15000);
});

test('RetentionService prevents duplicates, cross-category, marquee conflicts, and handles edit/remove cleanly', async () => {
  const harness = createStatefulRetentionHarness({
    includeWomenMarqueeConflicts: true,
    includeLegendsVasantShah: false
  });
  const restore = patchPrismaSingleton(harness.db);
  try {
    // Assign Jinesh Gala to GCC Legends (MEN)
    const assigned = await RetentionService.assignRetainedPlayer({
      teamId: 'tm-gcc',
      playerId: 'pm-jinesh',
      retentionPrice: 20000
    });
    assert.equal(assigned.retentionPrice, 20000);
    assert.equal(harness.state.teams.find((t) => t.id === 'tm-gcc').remainingPurse, 180000n);
    assert.equal(harness.state.players.find((p) => p.id === 'pm-jinesh').allocationStatus, 'RETAINED');
    assert.equal(harness.state.lots.find((l) => l.playerId === 'pm-jinesh').status, LotStatus.WITHDRAWN);

    // Reject duplicate same-team or other-franchise retention
    await assert.rejects(
      RetentionService.assignRetainedPlayer({
        teamId: 'tm-solar',
        playerId: 'pm-jinesh',
        retentionPrice: 10000
      }),
      /already retained/i
    );

    // Reject cross-category (WOMEN player -> MEN team)
    await assert.rejects(
      RetentionService.assignRetainedPlayer({
        teamId: 'tm-gcc',
        playerId: 'pw-shweta',
        retentionPrice: 10000
      }),
      /Cross-category assignment rejected/i
    );

    // Reject marquee conflict player
    await assert.rejects(
      RetentionService.assignRetainedPlayer({
        teamId: 'tw-bhoomi',
        playerId: 'pw-shriya',
        retentionPrice: 30000
      }),
      /Marquee Draft/i
    );

    // Edit price 20000 -> 25000
    await RetentionService.updateRetainedPlayer({
      teamId: 'tm-gcc',
      retentionId: assigned.id,
      retentionPrice: 25000
    });
    assert.equal(harness.state.teams.find((t) => t.id === 'tm-gcc').remainingPurse, 175000n);

    // Remove retention -> restores pool & refunds 25000
    await RetentionService.removeRetainedPlayer({
      teamId: 'tm-gcc',
      retentionId: assigned.id
    });
    assert.equal(harness.state.retainedPlayers.length, 0);
    assert.equal(harness.state.teams.find((t) => t.id === 'tm-gcc').remainingPurse, 200000n);
    assert.equal(harness.state.players.find((p) => p.id === 'pm-jinesh').allocationStatus, 'AVAILABLE');
    assert.equal(harness.state.lots.find((l) => l.playerId === 'pm-jinesh').status, LotStatus.QUEUED);
  } finally {
    restore();
  }
});

test('E2E: Retained players stay permanently attached and excluded from bidding across repeated category and coordinated auction resets', async () => {
  const harness = createStatefulRetentionHarness({
    seedWomenDraftCards: true
  });
  const restore = patchPrismaSingleton(harness.db);
  const origVerifySecret = TournamentService.verifyResetSecret;
  TournamentService.verifyResetSecret = async () => {};

  try {
    // 1. Apply all 15 official retentions across MEN (7), WOMEN (6), LEGENDS (2)
    await syncGokulCupS2RetainedPlayers({
      apply: true,
      prisma: harness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });
    assert.equal(harness.state.retainedPlayers.length, 15);

    // Verify retained players are excluded from Auction Sequence Preview & Auction Snapshot queue
    const menSequence = await AuctionSequenceService.getCategorySequencePreview('auc-men');
    const sequencedPlayerIds = new Set(menSequence.categories.flatMap((c: any) => c.lots).map((q: any) => q.playerId));
    assert.equal(sequencedPlayerIds.has('pm-jinesh'), false);
    assert.equal(sequencedPlayerIds.has('pm-tarachand'), false);
    assert.equal(sequencedPlayerIds.has('pm-ord-sold'), true);

    const initialMenSnap = await AuctionService.getSnapshot('auc-men');
    assert.ok(initialMenSnap);
    assert.equal(initialMenSnap.nextLots.some((l) => l.playerId === 'pm-jinesh'), false);

    // 2. Simulate live auction: sell Ordinary Sold Player to GCC Legends for ₹15,000 and mark Ordinary Unsold Player UNSOLD
    const gcc = harness.state.teams.find((t) => t.id === 'tm-gcc')!;
    gcc.remainingPurse -= 15000n; // 200k - 20k retained - 15k auction = 165k
    const soldPlayer = harness.state.players.find((p) => p.id === 'pm-ord-sold')!;
    soldPlayer.allocationStatus = 'SOLD';
    const soldLot = harness.state.lots.find((l) => l.playerId === 'pm-ord-sold')!;
    soldLot.status = LotStatus.SOLD;
    soldLot.currentBid = 15000n;
    soldLot.winningTeamId = 'tm-gcc';
    harness.state.purchases.push({
      id: 'pur-ord-1',
      teamId: 'tm-gcc',
      playerId: 'pm-ord-sold',
      lotId: soldLot.id,
      purchasePrice: 15000n,
      acquisitionType: 'AUCTION',
      isReversed: false,
      soldAt: new Date()
    });
    harness.state.bids.push({
      id: 'bid-ord-1',
      lotId: soldLot.id,
      teamId: 'tm-gcc',
      bidAmount: 15000n,
      isReversed: false
    });
    harness.state.purseLedgers.push({
      id: 'led-ord-1',
      teamId: 'tm-gcc',
      entryType: 'DEDUCTION',
      purchaseId: 'pur-ord-1',
      amount: -15000n,
      balanceAfter: gcc.remainingPurse
    });

    const unsoldPlayer = harness.state.players.find((p) => p.id === 'pm-ord-unsold')!;
    unsoldPlayer.allocationStatus = 'UNSOLD';
    const unsoldLot = harness.state.lots.find((l) => l.playerId === 'pm-ord-unsold')!;
    unsoldLot.status = LotStatus.UNSOLD;

    const menSnapWithSales = await AuctionService.getSnapshot('auc-men');
    assert.ok(menSnapWithSales);
    const gccSnap = menSnapWithSales.teams.find((t) => t.teamId === 'tm-gcc')!;
    assert.equal(gccSnap.retainedCount, 1);
    assert.equal(gccSnap.retainedSpent, 20000);
    assert.equal(gccSnap.auctionCount, 1);
    assert.equal(gccSnap.auctionSpent, 15000);
    assert.equal(gccSnap.squadCount, 2);
    assert.equal(gccSnap.availableBalance, 165000);

    // Confirm bidding / selecting a retained player is rejected at engine level
    await assert.rejects(
      AuctionService.nextPlayer('auc-men', 'lot-pm-jinesh'),
      /retained by a franchise/i
    );

    // 3. Execute Category-Specific Auction Reset on MEN
    await TournamentService.executeAuctionReset({
      tournamentId: 't-men',
      actorId: 'admin-1',
      password: 'verified',
      reason: 'Verify retention preservation on MEN reset',
      confirmText: 'RESET AUCTION'
    });

    // Verify MEN retained players remain intact, SOLD & UNSOLD players reset, purses exact
    assert.equal(harness.state.retainedPlayers.length, 15);
    assert.equal(gcc.remainingPurse, 180000n); // 200k initial - 20k retained (15k auction refunded!)
    assert.equal(soldPlayer.allocationStatus, 'AVAILABLE');
    assert.equal(soldLot.status, LotStatus.QUEUED);
    assert.equal(unsoldPlayer.allocationStatus, 'AVAILABLE');
    assert.equal(unsoldLot.status, LotStatus.QUEUED);
    assert.equal(harness.state.players.find((p) => p.id === 'pm-jinesh')!.allocationStatus, 'RETAINED');
    assert.equal(harness.state.lots.find((l) => l.playerId === 'pm-jinesh')!.status, LotStatus.WITHDRAWN);

    // 4. Re-sell ordinary player and execute Category Reset TWICE + coordinated reset preview verification
    gcc.remainingPurse -= 12000n;
    soldPlayer.allocationStatus = 'SOLD';
    soldLot.status = LotStatus.SOLD;
    harness.state.purchases.push({
      id: 'pur-ord-2',
      teamId: 'tm-gcc',
      playerId: 'pm-ord-sold',
      lotId: soldLot.id,
      purchasePrice: 12000n,
      acquisitionType: 'AUCTION',
      isReversed: false,
      soldAt: new Date()
    });
    harness.state.purseLedgers.push({
      id: 'led-ord-2',
      teamId: 'tm-gcc',
      entryType: 'DEDUCTION',
      purchaseId: 'pur-ord-2',
      amount: -12000n,
      balanceAfter: gcc.remainingPurse
    });

    await TournamentService.executeAuctionReset({
      tournamentId: 't-men',
      actorId: 'admin-1',
      password: 'verified',
      reason: 'Second sequential MEN reset verification',
      confirmText: 'RESET AUCTION'
    });
    await TournamentService.executeAuctionReset({
      tournamentId: 't-women',
      actorId: 'admin-1',
      password: 'verified',
      reason: 'WOMEN category reset verification',
      confirmText: 'RESET AUCTION'
    });
    await TournamentService.executeAuctionReset({
      tournamentId: 't-legends',
      actorId: 'admin-1',
      password: 'verified',
      reason: 'LEGENDS category reset verification',
      confirmText: 'RESET AUCTION'
    });

    // After multiple resets across all 3 categories, ALL 15 retained players remain permanently attached with exact prices & purses!
    assert.equal(harness.state.retainedPlayers.length, 15);
    assert.equal(gcc.remainingPurse, 180000n);
    assert.equal(harness.state.teams.find((t) => t.id === 'tm-titans')!.remainingPurse, 188000n);
    assert.equal(harness.state.teams.find((t) => t.id === 'tw-fearless')!.remainingPurse, 150000n); // 30k + 20k
    assert.equal(harness.state.teams.find((t) => t.id === 'tl-crown')!.remainingPurse, 180000n); // 20k
    assert.equal(soldPlayer.allocationStatus, 'AVAILABLE');
    assert.equal(soldLot.status, LotStatus.QUEUED);

    for (const rp of harness.state.retainedPlayers) {
      const pl = harness.state.players.find((p) => p.id === rp.playerId)!;
      const lt = harness.state.lots.find((l) => l.playerId === rp.playerId)!;
      assert.equal(pl.allocationStatus, 'RETAINED');
      assert.equal(lt.status, LotStatus.WITHDRAWN);
    }

    // Verify retained player is still blocked from AuctionService.nextPlayer even after multiple resets
    await assert.rejects(
      AuctionService.nextPlayer('auc-men', 'lot-pm-jinesh'),
      /retained by a franchise/i
    );
  } finally {
    TournamentService.verifyResetSecret = origVerifySecret;
    restore();
  }
});

test('GokulCupSeason2ResetService coordinated reset preserves retained players and calculates exact post-reset purses', async () => {
  const EXPECTED_META = {
    MEN: { players: 104, teams: 10, limit: 10 },
    WOMEN: { players: 58, teams: 6, limit: 9 },
    LEGENDS: { players: 30, teams: 3, limit: 10 }
  } as const;

  const categories: any[] = [];
  const teams: any[] = [];
  const players: any[] = [];
  const auctions: any[] = [];
  const lots: any[] = [];
  const drafts: any[] = [];
  const cards: any[] = [];
  const directs: any[] = [];
  const selectionOrders: any[] = [];
  const allocations: any[] = [];
  const purchases: any[] = [];
  const bids: any[] = [];
  const ledgers: any[] = [];
  const retainedRows: any[] = [];

  for (const categoryKey of ['MEN', 'WOMEN', 'LEGENDS'] as const) {
    const tournamentId = `tc-${categoryKey.toLowerCase()}`;
    const expected = EXPECTED_META[categoryKey];
    const catTeams = Array.from({ length: expected.teams }, (_, i) => ({
      id: `tc-team-${categoryKey}-${i + 1}`,
      tournamentId,
      name:
        categoryKey === 'MEN' && i === 0
          ? 'GCC Legends'
          : categoryKey === 'WOMEN' && i === 0
            ? 'Bhoomi United'
            : categoryKey === 'WOMEN' && i === 1
              ? 'Fearless Flames'
              : `${categoryKey} Team ${i + 1}`,
      initialPurse: 200000n,
      remainingPurse: 200000n
    }));
    teams.push(...catTeams);

    const approved = APPROVED_GOKUL_MARQUEE_ROSTER.filter((e) => e.category === categoryKey);
    const catPlayers: any[] = approved.map((entry, idx) => ({
      id: `tc-pl-${categoryKey}-app-${idx + 1}`,
      tournamentId,
      playerNumber: entry.expectedPlayerNumber ?? idx + 1,
      fullName: entry.dbPlayerName,
      isActive: true,
      isMarquee: true,
      marqueePrice: BigInt(entry.marqueePrice),
      allocationStatus: 'AVAILABLE'
    }));
    for (let i = catPlayers.length; i < expected.players; i += 1) {
      catPlayers.push({
        id: `tc-pl-${categoryKey}-reg-${i + 1}`,
        tournamentId,
        playerNumber: i + 1,
        fullName:
          categoryKey === 'MEN' && i === expected.players - 1
            ? 'Jinesh Ketan Gala'
            : `${categoryKey} Reg Player ${i + 1}`,
        isActive: true,
        isMarquee: false,
        marqueePrice: null,
        allocationStatus: 'AVAILABLE'
      });
    }
    players.push(...catPlayers);

    const auctionId = `tc-auc-${categoryKey.toLowerCase()}`;
    const catLots = catPlayers.map((pl, idx) => ({
      id: `tc-lot-${categoryKey}-${idx + 1}`,
      auctionId,
      playerId: pl.id,
      player: pl,
      status: LotStatus.QUEUED,
      currentBid: 0n,
      winningTeamId: null,
      bids: [] as any[]
    }));
    lots.push(...catLots);
    const auctionObj = {
      id: auctionId,
      tournamentId,
      status: AuctionStatus.LIVE,
      isPaused: false,
      currentLotId: null,
      lots: catLots,
      _count: { events: 0, auditLogs: 0 }
    };
    auctions.push(auctionObj);

    const draftId = `tc-draft-${categoryKey.toLowerCase()}`;
    const hidden = approved.filter((e) => !e.isDirectAllocation);
    const catCards = hidden.map((entry, idx) => ({
      id: `tc-card-${categoryKey}-${idx + 1}`,
      draftId,
      cardNumber: idx + 1,
      playerId: catPlayers.find((p) => p.fullName === entry.dbPlayerName)!.id,
      marqueeFee: BigInt(entry.marqueePrice),
      status: 'AVAILABLE',
      selectedByTeamId: null,
      selectedByUserId: null,
      selectionPosition: null,
      selectedAt: null,
      revealedAt: null
    }));
    cards.push(...catCards);
    const catDirects = approved
      .filter((e) => e.isDirectAllocation)
      .map((entry, idx) => {
        const directTeam = catTeams.find((t) => t.name === entry.directTargetTeamName) || catTeams[0];
        return {
          id: `tc-direct-${categoryKey}-${idx + 1}`,
          draftId,
          playerId: catPlayers.find((p) => p.fullName === entry.dbPlayerName)!.id,
          teamId: directTeam.id,
          targetTeamName: directTeam.name,
          allocationFee: BigInt(entry.marqueePrice)
        };
      });
    directs.push(...catDirects);
    const draftObj = {
      id: draftId,
      tournamentId: tournamentId,
      categoryKey,
      status: 'REVEALED',
      revealedAt: new Date(),
      finalizedAt: null,
      completedAt: null,
      configLockedAt: null,
      orderDrawnAt: null,
      selectionStartedAt: null,
      revealStartedAt: null,
      currentTurnPosition: null,
      currentTurnTeamId: null,
      cards: catCards,
      directAllocations: catDirects,
      allocations: [] as any[],
      selectionOrders: [] as any[]
    };
    drafts.push(draftObj);

    categories.push({
      id: tournamentId,
      parentTournamentId: 'tc-parent',
      name: `GOKUL CUP Season 2 ${categoryKey}`,
      categoryLabel: categoryKey,
      status: TournamentStatus.LIVE,
      scheduledAt: new Date('2026-12-20T04:30:00Z'),
      settings: { initialPurse: 200000n, minSquadLimit: expected.limit, maxSquadLimit: expected.limit },
      teams: catTeams,
      players: catPlayers,
      auctions: [auctionObj],
      marqueeDrafts: [draftObj]
    });
  }

  // Retain Jinesh Ketan Gala for MEN GCC Legends @ ₹20,000 AND record an ordinary ₹15,000 auction purchase on the same team
  const jinesh = players.find((p) => p.fullName === 'Jinesh Ketan Gala')!;
  const gccTeam = teams.find((t) => t.id === 'tc-team-MEN-1')!;
  jinesh.allocationStatus = 'RETAINED';
  const jineshLot = lots.find((l) => l.playerId === jinesh.id)!;
  jineshLot.status = LotStatus.WITHDRAWN;
  retainedRows.push({
    id: 'tc-ret-1',
    tournamentId: 'tc-men',
    teamId: gccTeam.id,
    playerId: jinesh.id,
    retentionPrice: 20000n,
    team: { id: gccTeam.id, tournamentId: 'tc-men', name: gccTeam.name },
    player: jinesh
  });
  ledgers.push({
    id: 'tc-led-ret-1',
    teamId: gccTeam.id,
    entryType: 'RETENTION',
    purchaseId: null,
    amount: -20000n,
    balanceAfter: 180000n,
    createdAt: new Date('2026-12-01T00:00:00Z')
  });

  const ordSoldPlayer = players.find((p) => p.tournamentId === 'tc-men' && !p.isMarquee && p.id !== jinesh.id)!;
  ordSoldPlayer.allocationStatus = 'SOLD';
  const ordSoldLot = lots.find((l) => l.playerId === ordSoldPlayer.id)!;
  ordSoldLot.status = LotStatus.SOLD;
  ordSoldLot.currentBid = 15000n;
  ordSoldLot.winningTeamId = gccTeam.id;
  gccTeam.remainingPurse = 165000n;
  purchases.push({
    id: 'tc-pur-1',
    teamId: gccTeam.id,
    playerId: ordSoldPlayer.id,
    lotId: ordSoldLot.id,
    purchasePrice: 15000n,
    acquisitionType: 'AUCTION',
    isReversed: false,
    soldAt: new Date('2026-12-02T00:00:00Z'),
    team: { id: gccTeam.id, name: gccTeam.name, tournamentId: 'tc-men' },
    player: { id: ordSoldPlayer.id, fullName: ordSoldPlayer.fullName, tournamentId: 'tc-men' }
  });
  ledgers.push({
    id: 'tc-led-pur-1',
    teamId: gccTeam.id,
    entryType: 'DEDUCTION',
    purchaseId: 'tc-pur-1',
    amount: -15000n,
    balanceAfter: 165000n,
    createdAt: new Date('2026-12-02T00:00:00Z')
  });

  const parent: any = { id: 'tc-parent', name: 'GOKUL CUP Season 2', isEventSeries: true, status: TournamentStatus.LIVE, parentTournamentId: null };
  let tcSeq = 1;
  const mockDb: any = {
    $queryRaw: async () => [],
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(mockDb),
    tournament: {
      findUnique: async ({ where }: any) => (where.id === parent.id ? parent : categories.find((c) => c.id === where.id) || null),
      findMany: async () => categories,
      update: async ({ where, data }: any) => {
        if (where.id === parent.id) Object.assign(parent, data);
        const c = categories.find((x) => x.id === where.id);
        if (c) Object.assign(c, data);
      }
    },
    purchase: {
      findMany: async () => purchases.filter((p) => !p.isReversed),
      aggregate: async ({ where }: any = {}) => {
        const matched = purchases.filter(
          (p) => (!where?.teamId || p.teamId === where.teamId) && (where?.isReversed === undefined || p.isReversed === where.isReversed)
        );
        const sum = matched.reduce((acc, p) => acc + BigInt(p.purchasePrice ?? 0), 0n);
        return { _sum: { purchasePrice: sum } };
      },
      update: async ({ where, data }: any) => {
        const p = purchases.find((x) => x.id === where.id);
        if (p) Object.assign(p, data);
        return p;
      }
    },
    retainedPlayer: {
      findMany: async () => retainedRows
    },
    bid: {
      findMany: async () => bids.filter((b) => !b.isReversed),
      updateMany: async () => ({ count: 0 })
    },
    purseLedger: {
      findMany: async ({ where }: any = {}) => {
        const filtered = where?.entryType === 'ADJUSTMENT' ? [] : ledgers.filter((l) => !where?.teamId?.in || where.teamId.in.includes(l.teamId));
        return filtered;
      },
      create: async ({ data }: any) => {
        const row = { id: `tc-led-${tcSeq++}`, ...data };
        ledgers.push(row);
        return row;
      }
    },
    player: {
      updateMany: async ({ where, data }: any) => {
        for (const p of players) {
          if (where?.tournamentId && p.tournamentId !== where.tournamentId) continue;
          if (where?.id?.in && !where.id.in.includes(p.id)) continue;
          if (where?.id?.notIn && where.id.notIn.includes(p.id)) continue;
          if (where?.isMarquee !== undefined && p.isMarquee !== where.isMarquee) continue;
          Object.assign(p, data);
        }
        return { count: 1 };
      },
      update: async ({ where, data }: any) => {
        const p = players.find((x) => x.id === where.id);
        if (p) Object.assign(p, data);
        return p;
      }
    },
    auctionLot: {
      updateMany: async ({ where, data }: any) => {
        for (const l of lots) {
          if (where?.id?.in && !where.id.in.includes(l.id)) continue;
          Object.assign(l, data);
        }
        return { count: 1 };
      }
    },
    marqueeDraftCard: {
      updateMany: async ({ where, data }: any) => {
        for (const c of cards) {
          if (where?.draftId && c.draftId !== where.draftId) continue;
          if (where?.cardNumber?.gt !== undefined && !(c.cardNumber > where.cardNumber.gt)) continue;
          Object.assign(c, data);
        }
        return { count: 1 };
      },
      update: async ({ where, data }: any) => {
        const c = cards.find((x) => x.id === where.id);
        if (c) Object.assign(c, data);
        return c;
      }
    },
    marqueeDirectAllocation: {
      update: async ({ where, data }: any) => {
        const d = directs.find((x) => x.id === where.id);
        if (d) Object.assign(d, data);
        return d;
      }
    },
    marqueeSelectionOrder: { deleteMany: async () => ({ count: 0 }) },
    marqueeAllocation: { updateMany: async () => ({ count: 0 }) },
    marqueeDraft: {
      update: async ({ where, data }: any) => {
        const d = drafts.find((x) => x.id === where.id);
        if (d) Object.assign(d, data);
        return d;
      }
    },
    team: {
      update: async ({ where, data }: any) => {
        const t = teams.find((x) => x.id === where.id);
        if (t) Object.assign(t, data);
        return t;
      }
    },
    auction: {
      updateMany: async ({ where, data }: any) => {
        for (const a of auctions) {
          if (!where?.id?.in || where.id.in.includes(a.id)) Object.assign(a, data);
        }
        return { count: 1 };
      }
    },
    tournamentAuditLog: {
      create: async ({ data }: any) => ({ id: `tc-audit-${tcSeq++}`, ...data })
    },
    marqueeDraftAuditLog: {
      create: async ({ data }: any) => ({ id: `tc-mdaudit-${tcSeq++}`, ...data })
    }
  };

  const restore = patchPrismaSingleton(mockDb);
  try {
    const preview = await GokulCupSeason2ResetService.preview('tc-parent', mockDb);
    assert.equal(preview.safety.safeToExecute, true, preview.safety.blockers.join('\n'));
    const menCat = preview.categories.find((c: any) => c.category === 'MEN')!;
    assert.equal(menCat.franchises.find((f: any) => f.id === gccTeam.id)!.expectedPurseAfterReset, 180000);

    await GokulCupSeason2ResetService.execute({
      parentTournamentId: 'tc-parent',
      actorId: 'admin-1',
      reason: 'Coordinated reset preserves retained player'
    });

    assert.equal(retainedRows.length, 1);
    assert.equal(jinesh.allocationStatus, 'RETAINED');
    assert.equal(jineshLot.status, LotStatus.WITHDRAWN);
    assert.equal(gccTeam.remainingPurse, 180000n);
    assert.equal(ordSoldPlayer.allocationStatus, 'AVAILABLE');
    assert.equal(ordSoldLot.status, LotStatus.QUEUED);
  } finally {
    restore();
  }
});

test('WOMEN Final Four Marquee Pool & Retention conflict guards preserve Shriya/Jiah direct allocations, MEN Ankur precedent, and 4 active cards', async () => {
  const harness = createStatefulRetentionHarness({ seedWomenDraftCards: true });
  const restore = patchPrismaSingleton(harness.db);
  try {
    await syncGokulCupS2RetainedPlayers({
      apply: true,
      prisma: harness.db,
      tournamentIdsByCategory: { MEN: 't-men', WOMEN: 't-women', LEGENDS: 't-legends' }
    });

    const womenResolved = await resolveApprovedMarqueePool(harness.db, {
      tournamentId: 't-women',
      categoryKey: 'WOMEN',
      existingDraftId: 'draft-women',
      excludeAllocated: true
    });
    assert.equal(womenResolved.strictRosterEnforced, true);
    assert.equal(womenResolved.hiddenPoolPlayers.length, 4);
    assert.equal(womenResolved.directAllocations.length, 2);
    assert.deepEqual(
      womenResolved.hiddenPoolPlayers.map((h) => h.fullName).sort(),
      ['Bhumi Malay Shah', 'Charmi Nikhil Haria', 'Chinmayi Upen Gada', 'Rishvi Kunal Gala']
    );
    assert.equal(
      womenResolved.hiddenPoolPlayers.some(
        (h) => h.fullName === 'Shriya Ritesh Shah' || h.fullName === 'Jiah Ajay Shah'
      ),
      false,
      'Shriya and Jiah must NEVER appear in active Women Marquee Draft hidden pool'
    );
    assert.deepEqual(
      womenResolved.directAllocations.map((d) => `${d.fullName}->${d.directTargetTeamName}`).sort(),
      ['Jiah Ajay Shah->Fearless Flames', 'Shriya Ritesh Shah->Bhoomi United']
    );

    // Same-team direct allocations must pass conflict detection without false errors
    const cleanConflicts = await MarqueeDraftService.detectFinalizationConflicts(harness.db, {
      draftId: 'draft-women',
      playerIds: ['pw-shriya', 'pw-jiah', 'pw-bhumi', 'pw-chinmayi', 'pw-charmi', 'pw-rishvi'],
      entries: [
        { playerId: 'pw-shriya', teamId: 'tw-bhoomi', isDirectAllocation: true },
        { playerId: 'pw-jiah', teamId: 'tw-fearless', isDirectAllocation: true },
        { playerId: 'pw-bhumi', teamId: 'tw-pushti', isDirectAllocation: false },
        { playerId: 'pw-chinmayi', teamId: 'tw-rheo', isDirectAllocation: false },
        { playerId: 'pw-charmi', teamId: 'tw-sapphire', isDirectAllocation: false },
        { playerId: 'pw-rishvi', teamId: 'tw-vora', isDirectAllocation: false }
      ]
    });
    assert.equal(cleanConflicts.length, 0);

    // Conflicting card or wrong-franchise retention must be blocked cleanly
    const badConflicts = await MarqueeDraftService.detectFinalizationConflicts(harness.db, {
      draftId: 'draft-women',
      playerIds: ['pw-shriya'],
      entries: [{ playerId: 'pw-shriya', teamId: 'tw-rheo', isDirectAllocation: false }]
    });
    assert.equal(badConflicts.length, 1);
    assert.equal(badConflicts[0].type, 'EXISTING_MARQUEE_ALLOCATION');

    // Verify MEN Ankur/GCC Legends precedent remains intact in roster configuration
    const menSpecs = APPROVED_GOKUL_MARQUEE_ROSTER.filter((s) => s.category === 'MEN');
    assert.equal(menSpecs.filter((s) => !s.isDirectAllocation).length, 9);
    assert.equal(menSpecs.filter((s) => s.isDirectAllocation).length, 1);
    assert.equal(menSpecs.find((s) => s.isDirectAllocation)?.dbPlayerName, 'Ankur Rajendra Gala');
    assert.equal(menSpecs.find((s) => s.isDirectAllocation)?.directTargetTeamName, 'GCC Legends');
  } finally {
    restore();
  }
});
