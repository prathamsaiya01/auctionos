import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { PrismaClient } from '@auctionos/database';

export interface FranchiseLogoSpec {
  teamId: string;
  category: 'MEN' | 'WOMEN' | 'LEGENDS';
  franchiseName: string;
  acceptedLegacyNames?: string[];
  abbreviation: string;
  expectedOwnerName?: string;
  sourceFilename: string | null;
  logoUrl: string | null;
  expectedLogoStatus: 'UPLOADED' | 'PENDING';
}

export const GOKUL_S2_FRANCHISE_LOGO_SPECS: FranchiseLogoSpec[] = [
  // MEN — all 10 uploaded (including Tech Ninjas)
  {
    teamId: '317e468b-8275-4de9-878c-17e79c8b22e0',
    category: 'MEN',
    franchiseName: 'GCC Legends',
    abbreviation: 'GCCL',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/GCC_Legends_MEN.jpeg',
    logoUrl: '/images/franchises/317e468b-8275-4de9-878c-17e79c8b22e0.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '448fd573-a055-417b-97ba-50436de53dc2',
    category: 'MEN',
    franchiseName: 'Solar Strikers',
    abbreviation: 'SLR',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Solar_Strikers_MEN.jpeg',
    logoUrl: '/images/franchises/448fd573-a055-417b-97ba-50436de53dc2.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '6f83a44b-f6c2-4d1a-ae8f-6fb60d452808',
    category: 'MEN',
    franchiseName: 'Shivam Royals',
    abbreviation: 'SHR',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Shivam_Royals_MEN.jpeg',
    logoUrl: '/images/franchises/6f83a44b-f6c2-4d1a-ae8f-6fb60d452808.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '60cf585f-c55f-40cb-b041-ce7a78459fa6',
    category: 'MEN',
    franchiseName: 'Shah K Khiladi',
    abbreviation: 'SKK',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Shahi_K_Khiladi_MEN.jpeg',
    logoUrl: '/images/franchises/60cf585f-c55f-40cb-b041-ce7a78459fa6.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'e5df0c3c-1a40-4e6e-8624-093417e02c31',
    category: 'MEN',
    franchiseName: 'Chocovira Chargers',
    abbreviation: 'CHV',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Chocovira_Chargers_MEN.jpeg',
    logoUrl: '/images/franchises/e5df0c3c-1a40-4e6e-8624-093417e02c31.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '9a855c4b-6a49-4ff6-b56f-fdc4a1586245',
    category: 'MEN',
    franchiseName: 'RG Strikers',
    abbreviation: 'RGS',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/RG_Strikers_MEN.jpeg',
    logoUrl: '/images/franchises/9a855c4b-6a49-4ff6-b56f-fdc4a1586245.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '7ac315bc-d0e2-40df-9a70-bfacb473075b',
    category: 'MEN',
    franchiseName: 'Goregaon Titans',
    abbreviation: 'GRT',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Goregaon_Titans_MEN.jpeg',
    logoUrl: '/images/franchises/7ac315bc-d0e2-40df-9a70-bfacb473075b.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '3eef50a2-43dc-464f-949c-22f1699df9a0',
    category: 'MEN',
    franchiseName: 'Goregaon Warriors',
    abbreviation: 'GRW',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Goregaon_Warriors_MEN.jpeg',
    logoUrl: '/images/franchises/3eef50a2-43dc-464f-949c-22f1699df9a0.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '5fb6f810-72d3-4a77-a282-b4e43184d990',
    category: 'MEN',
    franchiseName: 'Mangal Jeevan Warriors',
    abbreviation: 'MJW',
    sourceFilename: 'GC_SEASON2_LOGOS/MEN/Mangal_Jeevan_Warriors_MEN.jpeg',
    logoUrl: '/images/franchises/5fb6f810-72d3-4a77-a282-b4e43184d990.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '60a6703a-0653-4ec2-8992-05570ace7ebe',
    category: 'MEN',
    franchiseName: 'Tech Ninjas',
    acceptedLegacyNames: ['Pending'],
    abbreviation: 'TN',
    expectedOwnerName: 'Bharat Chheda',
    sourceFilename: 'TECH_NINJAS_MEN.webp',
    logoUrl: '/images/franchises/60a6703a-0653-4ec2-8992-05570ace7ebe.webp',
    expectedLogoStatus: 'UPLOADED'
  },

  // WOMEN — 6 uploaded
  {
    teamId: '60bd5f67-90cf-48df-bf01-c26d45dcf16f',
    category: 'WOMEN',
    franchiseName: 'Sapphire Superqueens',
    abbreviation: 'SSQ',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Sapphire_Superqueens_WOMEN.jpeg',
    logoUrl: '/images/franchises/60bd5f67-90cf-48df-bf01-c26d45dcf16f.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'ab65868c-ba06-4d58-84db-6bb1754566b3',
    category: 'WOMEN',
    franchiseName: 'Pushti Vardhanam',
    abbreviation: 'PSV',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Pushti_Vardhanam_WOMEN.jpeg',
    logoUrl: '/images/franchises/ab65868c-ba06-4d58-84db-6bb1754566b3.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '98e365b9-5e61-4ae8-8afd-1f613d24a3e4',
    category: 'WOMEN',
    franchiseName: 'Vora Super Queen',
    abbreviation: 'VSQ',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Vora_Super_Queen_WOMEN.jpeg',
    logoUrl: '/images/franchises/98e365b9-5e61-4ae8-8afd-1f613d24a3e4.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: '5d891ad7-0251-4d6a-81d2-bca8770d2408',
    category: 'WOMEN',
    franchiseName: 'Bhoomi United',
    abbreviation: 'BMU',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Bhoomi_United_WOMEN.jpeg',
    logoUrl: '/images/franchises/5d891ad7-0251-4d6a-81d2-bca8770d2408.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'a4a95d58-4d8f-4d38-a029-a95d1a5593a7',
    category: 'WOMEN',
    franchiseName: 'Fearless Flames',
    abbreviation: 'FLF',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Fearless_Flames_WOMEN.jpeg',
    logoUrl: '/images/franchises/a4a95d58-4d8f-4d38-a029-a95d1a5593a7.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'dabad6a4-f949-4045-9212-c88f245b6ce0',
    category: 'WOMEN',
    franchiseName: 'Rheo Rangers',
    abbreviation: 'RHR',
    sourceFilename: 'GC_SEASON2_LOGOS/WOMEN/Rheo_Rangers_WOMEN.jpeg',
    logoUrl: '/images/franchises/dabad6a4-f949-4045-9212-c88f245b6ce0.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },

  // LEGENDS — 3 uploaded
  {
    teamId: '22e74b42-90ab-472f-bfa4-54fcc7a61a1d',
    category: 'LEGENDS',
    franchiseName: 'Arjun Avengers',
    abbreviation: 'AJA',
    sourceFilename: 'GC_SEASON2_LOGOS/LEGENDS/Arjun_Avengers_LEGENDS.jpeg',
    logoUrl: '/images/franchises/22e74b42-90ab-472f-bfa4-54fcc7a61a1d.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'a1e0cee4-43a3-4990-ac34-581040057593',
    category: 'LEGENDS',
    franchiseName: 'Shahi Legends',
    abbreviation: 'SHL',
    sourceFilename: 'GC_SEASON2_LOGOS/LEGENDS/Shahi_Legends_LEGENDS.jpeg',
    logoUrl: '/images/franchises/a1e0cee4-43a3-4990-ac34-581040057593.jpeg',
    expectedLogoStatus: 'UPLOADED'
  },
  {
    teamId: 'b14af758-2756-472e-bfcd-30469d6cd47e',
    category: 'LEGENDS',
    franchiseName: 'Crown Warriors',
    abbreviation: 'CRW',
    sourceFilename: 'GC_SEASON2_LOGOS/LEGENDS/Crown_Warriors_LEGENDS.jpeg',
    logoUrl: '/images/franchises/b14af758-2756-472e-bfcd-30469d6cd47e.jpeg',
    expectedLogoStatus: 'UPLOADED'
  }
];

function resolveRepoRoot(): string {
  let dir = __dirname;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(dir, 'apps/web/public/images'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function resolveHostnameSafe(rawUrl?: string): string {
  if (!rawUrl) return '(unset)';
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return '(invalid)';
  }
}

export async function syncGokulCupS2FranchiseLogos(options: {
  apply?: boolean;
  prismaClient?: PrismaClient;
  databaseUrl?: string;
} = {}) {
  const apply = Boolean(options.apply);
  const effectiveUrl = options.databaseUrl || process.env.DATABASE_URL;
  const dbHostname = resolveHostnameSafe(effectiveUrl);
  const repoRoot = resolveRepoRoot();
  const franchisesDir = path.join(repoRoot, 'apps/web/public/images/franchises');

  const client =
    options.prismaClient ||
    new PrismaClient(
      effectiveUrl ? { datasources: { db: { url: effectiveUrl } } } : undefined
    );
  const ownsClient = !options.prismaClient;

  try {
    const dbTeams = await client.team.findMany({
      where: {
        id: { in: GOKUL_S2_FRANCHISE_LOGO_SPECS.map((s) => s.teamId) }
      },
      include: {
        tournament: { select: { id: true, name: true, categoryLabel: true } }
      }
    });

    const teamMap = new Map(dbTeams.map((t) => [t.id, t]));
    const plan = GOKUL_S2_FRANCHISE_LOGO_SPECS.map((spec) => {
      const dbTeam = teamMap.get(spec.teamId);
      if (!dbTeam) {
        throw new Error(
          `Expected Neon franchise "${spec.franchiseName}" (${spec.teamId}) was not found.`
        );
      }
      const allowedNames = new Set([spec.franchiseName, ...(spec.acceptedLegacyNames || [])]);
      if (!allowedNames.has(dbTeam.name)) {
        throw new Error(
          `Franchise name mismatch for ${spec.teamId}: DB "${dbTeam.name}" vs "${spec.franchiseName}".`
        );
      }

      const assetDiskPath = spec.logoUrl
        ? path.join(franchisesDir, path.basename(spec.logoUrl))
        : null;
      const assetPresent = assetDiskPath ? fs.existsSync(assetDiskPath) : true;
      if (!assetPresent) {
        throw new Error(`Missing staged logo asset at ${assetDiskPath}`);
      }

      const currentLogoUrl = dbTeam.logoUrl || null;
      const currentLogoStatus = dbTeam.logoStatus || 'PENDING';
      const currentOwnerName = dbTeam.ownerName || null;
      const targetOwnerName = spec.expectedOwnerName ?? currentOwnerName;
      const needsNameUpdate =
        dbTeam.name !== spec.franchiseName || dbTeam.abbreviation !== spec.abbreviation;
      const needsOwnerUpdate =
        Boolean(spec.expectedOwnerName) && currentOwnerName !== spec.expectedOwnerName;
      const needsUpdate =
        needsNameUpdate ||
        needsOwnerUpdate ||
        currentLogoUrl !== spec.logoUrl ||
        currentLogoStatus !== spec.expectedLogoStatus;

      return {
        teamId: spec.teamId,
        category: spec.category,
        franchiseName: spec.franchiseName,
        currentFranchiseName: dbTeam.name,
        abbreviation: spec.abbreviation,
        currentAbbreviation: dbTeam.abbreviation,
        currentOwnerName,
        targetOwnerName,
        sourceFilename: spec.sourceFilename,
        assetPresent,
        currentLogoUrl,
        targetLogoUrl: spec.logoUrl,
        currentLogoStatus,
        targetLogoStatus: spec.expectedLogoStatus,
        matchStatus: spec.logoUrl ? 'MATCHED_READY' : 'MISSING_LOGO_PENDING',
        needsUpdate
      };
    });

    const updates = plan.filter((p) => p.needsUpdate);
    let updatedCount = 0;

    if (apply && updates.length > 0) {
      updatedCount = await client.$transaction(async (tx) => {
        let count = 0;
        for (const item of updates) {
          const res = await tx.team.updateMany({
            where: { id: item.teamId },
            data: {
              name: item.franchiseName,
              abbreviation: item.abbreviation,
              ...(item.targetOwnerName !== item.currentOwnerName
                ? { ownerName: item.targetOwnerName }
                : {}),
              logoUrl: item.targetLogoUrl,
              logoStatus: item.targetLogoStatus
            }
          });
          if (res.count !== 1) {
            throw new Error(`Expected 1 franchise updated for ${item.teamId}, got ${res.count}.`);
          }
          count += res.count;
        }
        return count;
      });
    }

    return {
      mode: apply ? 'APPLY' : 'DRY_RUN',
      dbHostname,
      totalFranchises: plan.length,
      matchedLogosCount: plan.filter((p) => Boolean(p.targetLogoUrl)).length,
      missingLogoCount: plan.filter((p) => !p.targetLogoUrl).length,
      wouldUpdateCount: updates.length,
      updatedCount,
      plan
    };
  } finally {
    if (ownsClient) {
      await client.$disconnect().catch(() => {});
    }
  }
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const idx = argv.findIndex((a) => a === '--env-file');
  const envArg = idx >= 0 && argv[idx + 1] ? path.resolve(process.cwd(), argv[idx + 1]) : null;
  if (envArg) {
    if (!fs.existsSync(envArg)) {
      console.error(`Env file not found: ${envArg}`);
      process.exit(1);
    }
    dotenv.config({ path: envArg, override: true });
  } else {
    dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
  }

  const apply = argv.includes('--apply');
  syncGokulCupS2FranchiseLogos({ apply })
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error('FRANCHISE LOGO SYNC FAILED:', err?.message || err);
      process.exitCode = 1;
    });
}
