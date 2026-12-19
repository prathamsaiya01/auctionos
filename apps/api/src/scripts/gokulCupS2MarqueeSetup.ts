import path from 'path';
import dotenv from 'dotenv';
import { prisma } from '@auctionos/database';
import { closeRedisClients } from '../config/redis';
import { MarqueeDraftService } from '../modules/marqueeDraft/marqueeDraftService';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export interface GokulMarqueePlayerSpec {
  category: 'MEN' | 'WOMEN' | 'LEGENDS';
  suppliedName: string;
  dbPlayerName: string;
  preferredPlayerId: string;
  marqueePrice: number;
  directTargetTeamName?: string;
}

export const GOKUL_S2_MARQUEE_PLAYERS: GokulMarqueePlayerSpec[] = [
  // MEN — 10 Marquee Players (9 Hidden Cards + 1 Direct Allocation to GCC Legends)
  {
    category: 'MEN',
    suppliedName: 'SHASHANK CHHEDA',
    dbPlayerName: 'Shashank Harish Chheda',
    preferredPlayerId: '21fc79d9-169b-4a89-9b49-196d6e3a6baf',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'SAMEER GALA',
    dbPlayerName: 'Sameer Bhailal Shah',
    preferredPlayerId: '11c7e89b-7889-44df-9313-568c49b666d0',
    marqueePrice: 20000
  },
  {
    category: 'MEN',
    suppliedName: 'VAIBHAV GALA',
    dbPlayerName: 'Vaibhav Dhiraj Gala',
    preferredPlayerId: 'e1c93450-169a-4c67-a548-07d88cccf9c7',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'FENIL GALA',
    dbPlayerName: 'Fenil Bharat Gala',
    preferredPlayerId: '0a4fabac-9c47-437b-8774-bb514ceee53f',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'ANKUR GALA',
    dbPlayerName: 'Ankur Rajendra Gala',
    preferredPlayerId: '337d1504-c450-4ada-989c-4c607cb6a74c',
    marqueePrice: 30000,
    directTargetTeamName: 'GCC Legends'
  },
  {
    category: 'MEN',
    suppliedName: 'YUG GADA',
    dbPlayerName: 'Yug Mithoon Gada',
    preferredPlayerId: '94f8012f-b09b-40f4-b000-7015768a275e',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'RONAK SHETHIA',
    dbPlayerName: 'Ronak Paresh Shethia',
    preferredPlayerId: 'bf9a19d5-556c-4a1f-b58b-9447e6a029a9',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'NIHAL SHAH',
    dbPlayerName: 'Nihal Bhupesh Shah',
    preferredPlayerId: '26fdf356-1fca-4339-b896-ec7419d4209f',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'PRIYANK LAPASIYA',
    dbPlayerName: 'Priyank Dilip Lapisya',
    preferredPlayerId: 'f07cb308-2a4a-4b20-ad5f-0bfa2bd65a96',
    marqueePrice: 30000
  },
  {
    category: 'MEN',
    suppliedName: 'KARAN DEDHIA',
    dbPlayerName: 'Karan Jayesh Dedhia',
    preferredPlayerId: '886ec26e-dfcd-4c8f-a6ab-cc1ee06d7712',
    marqueePrice: 20000
  },

  // WOMEN — 6 Marquee Players (4 Hidden Cards + 2 Direct Retained Allocations)
  {
    category: 'WOMEN',
    suppliedName: 'BHUMI SHAH',
    dbPlayerName: 'Bhumi Malay Shah',
    preferredPlayerId: 'f77e653a-5e90-4421-97d2-a1afd3b2f672',
    marqueePrice: 30000
  },
  {
    category: 'WOMEN',
    suppliedName: 'CHINMAYI GADA',
    dbPlayerName: 'Chinmayi Upen Gada',
    preferredPlayerId: 'fc8e8650-5265-43f2-8a48-d794231c5688',
    marqueePrice: 20000
  },
  {
    category: 'WOMEN',
    suppliedName: 'CHARMI HARIA',
    dbPlayerName: 'Charmi Nikhil Haria',
    preferredPlayerId: 'c015d522-a813-4d7e-94fa-b0d0883204f1',
    marqueePrice: 30000
  },
  {
    category: 'WOMEN',
    suppliedName: 'RISHVI GALA',
    dbPlayerName: 'Rishvi Kunal Gala',
    preferredPlayerId: '9b705474-76ee-4223-857c-792a4d569af3',
    marqueePrice: 20000
  },
  {
    category: 'WOMEN',
    suppliedName: 'SHRIYA SHAH',
    dbPlayerName: 'Shriya Ritesh Shah',
    preferredPlayerId: 'ab6f06cd-8523-4703-b051-eee6257b3134',
    marqueePrice: 30000,
    directTargetTeamName: 'Bhoomi United'
  },
  {
    category: 'WOMEN',
    suppliedName: 'JIAH AJAY SHAH',
    dbPlayerName: 'Jiah Ajay Shah',
    preferredPlayerId: '65287c31-d4c0-4854-8efc-615d11ad95e9',
    marqueePrice: 30000,
    directTargetTeamName: 'Fearless Flames'
  },

  // LEGENDS — 3 Marquee Players
  {
    category: 'LEGENDS',
    suppliedName: 'BHARAT CHHEDA',
    dbPlayerName: 'Bharat Amrutlal Chheda',
    preferredPlayerId: 'caaadf07-6336-4709-b598-9df9fddeaa8b',
    marqueePrice: 30000
  },
  {
    category: 'LEGENDS',
    suppliedName: 'RITESH SHAH',
    dbPlayerName: 'Ritesh Shah',
    preferredPlayerId: '87f4e83d-5810-4c65-96c1-8ea417d9e7f0',
    marqueePrice: 30000
  },
  {
    category: 'LEGENDS',
    suppliedName: 'RAJESH DEDHIA',
    dbPlayerName: 'Rajesh Hirji Dedhia',
    preferredPlayerId: '7fc40ec9-908c-4389-9a9f-827ae3c7c518',
    marqueePrice: 30000
  }
];

function normalizeName(s: string): string {
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function applyGokulCupS2MarqueeSetup(options: {
  organizationId?: string;
  actorId?: string;
  dryRun?: boolean;
} = {}) {
  const dryRun = Boolean(options.dryRun);

  const tournaments = await prisma.tournament.findMany({
    where: {
      name: { contains: 'GOKUL CUP', mode: 'insensitive' },
      ...(options.organizationId ? { organizationId: options.organizationId } : {})
    },
    include: {
      settings: true,
      auctions: { include: { rules: true } }
    }
  });

  const parent = tournaments.find((t) => t.isEventSeries);
  const byCategory = {
    MEN: tournaments.find((t) => !t.isEventSeries && t.categoryLabel?.toUpperCase() === 'MEN'),
    WOMEN: tournaments.find((t) => !t.isEventSeries && t.categoryLabel?.toUpperCase() === 'WOMEN'),
    LEGENDS: tournaments.find((t) => !t.isEventSeries && t.categoryLabel?.toUpperCase() === 'LEGENDS')
  };

  if (!byCategory.MEN || !byCategory.WOMEN || !byCategory.LEGENDS) {
    throw new Error('Could not resolve all three Gokul Cup category tournaments (MEN, WOMEN, LEGENDS).');
  }

  const targetTournaments = [
    byCategory.MEN,
    byCategory.WOMEN,
    byCategory.LEGENDS,
    ...(parent ? [parent] : [])
  ];

  // Resolve exact 19 players (using preferred ID when present in target tournament, otherwise exact normalized dbPlayerName)
  const categoryPlayers = {
    MEN: await prisma.player.findMany({ where: { tournamentId: byCategory.MEN.id } }),
    WOMEN: await prisma.player.findMany({ where: { tournamentId: byCategory.WOMEN.id } }),
    LEGENDS: await prisma.player.findMany({ where: { tournamentId: byCategory.LEGENDS.id } })
  };

  const resolvedMappings = GOKUL_S2_MARQUEE_PLAYERS.map((spec) => {
    const pool = categoryPlayers[spec.category];
    const match =
      pool.find((p) => p.id === spec.preferredPlayerId) ||
      pool.find((p) => normalizeName(p.fullName) === normalizeName(spec.dbPlayerName));
    if (!match) {
      throw new Error(
        `Missing expected Gokul Cup player "${spec.dbPlayerName}" in ${spec.category}. Aborting without changes.`
      );
    }
    return { ...spec, player: match };
  });

  if (dryRun) {
    return {
      mode: 'DRY_RUN' as const,
      teamCountCreated: 0,
      tournamentsUpdated: targetTournaments.map((t) => ({ id: t.id, name: t.name })),
      resolvedMappings: resolvedMappings.map((m) => ({
        category: m.category,
        suppliedName: m.suppliedName,
        dbPlayerName: m.player.fullName,
        playerId: m.player.id,
        marqueePrice: m.marqueePrice,
        basePricePreserved: Number(m.player.basePrice),
        directTargetTeamName: m.directTargetTeamName || null
      }))
    };
  }

  // 1. Atomic transaction: update initialPurse = ₹2,00,000 (keep minBasePrice = ₹2,000) & classify the 19 marquee players
  await prisma.$transaction(async (tx) => {
    for (const t of targetTournaments) {
      if (t.settings) {
        await tx.tournamentSettings.update({
          where: { id: t.settings.id },
          data: {
            initialPurse: BigInt(200000),
            minBasePrice: BigInt(2000)
          }
        });
      }
      for (const a of t.auctions || []) {
        if (a.rules) {
          await tx.auctionRule.update({
            where: { id: a.rules.id },
            data: { minBasePrice: BigInt(2000) }
          });
        }
      }
    }

    for (const item of resolvedMappings) {
      await tx.player.update({
        where: { id: item.player.id },
        data: {
          isMarquee: true,
          marqueePrice: BigInt(item.marqueePrice)
        }
      });
    }
  });

  // 2. Initialize / sync the reusable MarqueeDraft configurations (strictly WITHOUT creating Team records)
  const actorId = options.actorId || byCategory.MEN.createdById;
  const menHidden = resolvedMappings.filter((m) => m.category === 'MEN' && !m.directTargetTeamName);
  const menDirect = resolvedMappings.filter((m) => m.category === 'MEN' && Boolean(m.directTargetTeamName));
  const womenHidden = resolvedMappings.filter((m) => m.category === 'WOMEN' && !m.directTargetTeamName);
  const womenDirect = resolvedMappings.filter((m) => m.category === 'WOMEN' && Boolean(m.directTargetTeamName));
  const legendsHidden = resolvedMappings.filter((m) => m.category === 'LEGENDS');

  await MarqueeDraftService.saveConfiguration({
    tournamentId: byCategory.MEN.id,
    categoryKey: 'MEN',
    actorId,
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 10,
    participatingTeamIds: [],
    assignments: menHidden.map((m, idx) => ({
      cardNumber: idx + 1,
      playerId: m.player.id,
      marqueeFee: m.marqueePrice
    })),
    directAllocations: menDirect.map((d) => ({
      targetTeamName: d.directTargetTeamName!,
      playerId: d.player.id,
      allocationFee: d.marqueePrice,
      reason: 'Confirmed GCC Legends direct marquee allocation'
    })),
    allocationFee: 0,
    isPublicVisible: true
  });

  await MarqueeDraftService.saveConfiguration({
    tournamentId: byCategory.WOMEN.id,
    categoryKey: 'WOMEN',
    actorId,
    selectionMode: 'HIDDEN_CARDS',
    requiredTotalFranchises: 6,
    participatingTeamIds: [],
    assignments: womenHidden.map((m, idx) => ({
      cardNumber: idx + 1,
      playerId: m.player.id,
      marqueeFee: m.marqueePrice
    })),
    directAllocations: womenDirect.map((d) => ({
      targetTeamName: d.directTargetTeamName!,
      playerId: d.player.id,
      allocationFee: d.marqueePrice,
      reason: `Direct marquee allocation (Retained Player — ${d.directTargetTeamName})`
    })),
    allocationFee: 0,
    isPublicVisible: true
  });

  await MarqueeDraftService.saveConfiguration({
    tournamentId: byCategory.LEGENDS.id,
    categoryKey: 'LEGENDS',
    actorId,
    selectionMode: 'PENDING_CONFIRMATION',
    requiredTotalFranchises: 3,
    participatingTeamIds: [],
    assignments: legendsHidden.map((m, idx) => ({
      cardNumber: idx + 1,
      playerId: m.player.id,
      marqueeFee: m.marqueePrice
    })),
    directAllocations: [],
    allocationFee: 30000,
    isPublicVisible: false
  });

  return {
    mode: 'APPLY' as const,
    tournamentsUpdated: targetTournaments.map((t) => ({ id: t.id, name: t.name })),
    teamCountCreated: 0,
    resolvedMappings: resolvedMappings.map((m) => ({
      category: m.category,
      suppliedName: m.suppliedName,
      dbPlayerName: m.player.fullName,
      playerId: m.player.id,
      marqueePrice: m.marqueePrice,
      basePricePreserved: Number(m.player.basePrice),
      directTargetTeamName: m.directTargetTeamName || null
    }))
  };
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  (async () => {
    try {
      const res = await applyGokulCupS2MarqueeSetup({ dryRun: !apply });
      console.log(JSON.stringify(res, null, 2));
    } catch (err: any) {
      console.error('GOKUL MARQUEE SETUP FAILED:', err?.message || err);
      process.exitCode = 1;
    } finally {
      await closeRedisClients().catch(() => {});
      await prisma.$disconnect();
    }
  })();
}
