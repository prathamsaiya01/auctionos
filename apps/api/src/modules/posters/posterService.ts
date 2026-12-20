import fs from 'fs';
import path from 'path';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@auctionos/database';
import {
  OFFICIAL_CANVA_TEMPLATES,
  resolveFranchiseLogoUrl,
  resolvePosterTemplateMetadata
} from '@auctionos/shared';

const execFileAsync = promisify(execFile);

let cachedPythonBin: string | null = null;

export function resolvePythonExecutable(): string {
  if (cachedPythonBin) return cachedPythonBin;
  const candidates = [
    process.env.PYTHON_BIN,
    process.platform === 'win32' ? 'py' : 'python3',
    'python3',
    'python',
    'py'
  ].filter((v): v is string => Boolean(v && v.trim()));

  for (const bin of Array.from(new Set(candidates))) {
    try {
      execFileSync(bin, ['-c', 'import PIL.Image'], {
        stdio: 'ignore',
        timeout: 4000
      });
      cachedPythonBin = bin;
      return bin;
    } catch {
      // Try next Python candidate
    }
  }
  return process.env.PYTHON_BIN || (process.platform === 'win32' ? 'py' : 'python3');
}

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

const REPO_ROOT = resolveRepoRoot();
const SCRIPT_PATH = path.join(REPO_ROOT, 'apps/api/scripts/render_sold_poster.py');
const WEB_PUBLIC_DIR = path.join(REPO_ROOT, 'apps/web/public');
const REGULAR_BASE_PLATE_PATH = path.join(
  WEB_PUBLIC_DIR,
  OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath.replace(/^\//, '')
);
const MARQUEE_BASE_PLATE_PATH = path.join(
  WEB_PUBLIC_DIR,
  OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath.replace(/^\//, '')
);
const POSTERS_DIR = path.join(REPO_ROOT, 'apps/api/storage/posters');
const RETAINED_POSTER_PREFIX = 'retained-';

const inFlight = new Map<string, Promise<string | null>>();
const retainedErrors = new Map<string, string>();
const MAX_CONCURRENT_RENDERS = 2;
let activeRenders = 0;
const renderWaitQueue: Array<() => void> = [];

async function runPythonPosterRender(args: string[]): Promise<void> {
  if (activeRenders >= MAX_CONCURRENT_RENDERS) {
    await new Promise<void>((resolve) => renderWaitQueue.push(resolve));
  }
  activeRenders++;
  try {
    const pythonBin = resolvePythonExecutable();
    await execFileAsync(pythonBin, args, { timeout: 45000 });
  } finally {
    activeRenders--;
    const next = renderWaitQueue.shift();
    if (next) next();
  }
}

export class PosterService {
  static getRetainedPosterKey(retainedId: string): string {
    return `${RETAINED_POSTER_PREFIX}${retainedId}`;
  }

  static parseRetainedPosterId(posterId: string): string | null {
    if (!posterId || !posterId.startsWith(RETAINED_POSTER_PREFIX)) return null;
    const id = posterId.slice(RETAINED_POSTER_PREFIX.length).trim();
    return id || null;
  }

  static getRetainedPosterError(retainedId: string): string | null {
    return retainedErrors.get(PosterService.getRetainedPosterKey(retainedId)) ?? null;
  }

  static getPosterFilePath(posterId: string): string {
    return path.join(POSTERS_DIR, `${posterId}.png`);
  }

  static async invalidateReversedPoster(posterId: string): Promise<void> {
    retainedErrors.delete(posterId);
    const filePath = PosterService.getPosterFilePath(posterId);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.warn('[PosterService] Could not remove reversed poster file:', err);
      }
    }
  }

  /**
   * Idempotently renders the faithful 1199x1312 SOLD or MARQUEE poster PNG strictly for a committed,
   * non-reversed Purchase ID. Never throws into caller auction paths.
   */
  static async generatePosterForPurchase(
    purchaseId: string,
    forceRegenerate = false
  ): Promise<string | null> {
    if (!purchaseId) return null;

    const existingPromise = inFlight.get(purchaseId);
    if (existingPromise) return existingPromise;

    const job = (async () => {
      try {
        const purchase = await prisma.purchase.findUnique({
          where: { id: purchaseId },
          include: {
            lot: { select: { sequenceOrder: true } },
            player: {
              include: {
                tournament: { select: { id: true, name: true } }
              }
            },
            team: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                color: true,
                logoUrl: true
              }
            }
          }
        });

        if (!purchase) return null;

        if (purchase.isReversed) {
          await prisma.purchase.update({
            where: { id: purchaseId },
            data: { posterStatus: 'REVERSED' }
          });
          await PosterService.invalidateReversedPoster(purchaseId);
          return null;
        }

        const isMarqueePurchase =
          purchase.acquisitionType === 'MARQUEE_DRAFT' ||
          resolvePosterTemplateMetadata(purchase.posterTemplateRef).key === 'MARQUEE_PLAYER_CARD';
        const expectedTemplateRef = isMarqueePurchase
          ? OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef
          : OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef;
        const basePlatePath = isMarqueePurchase ? MARQUEE_BASE_PLATE_PATH : REGULAR_BASE_PLATE_PATH;

        const outputPath = PosterService.getPosterFilePath(purchaseId);
        if (
          !forceRegenerate &&
          purchase.posterStatus === 'READY' &&
          fs.existsSync(outputPath) &&
          (!isMarqueePurchase || purchase.posterTemplateRef === expectedTemplateRef)
        ) {
          return outputPath;
        }

        fs.mkdirSync(POSTERS_DIR, { recursive: true });

        const resolvedTeamLogoUrl = resolveFranchiseLogoUrl(
          purchase.team.logoUrl,
          purchase.team.id
        );

        const payload = {
          purchaseId: purchase.id,
          lotNumber: purchase.lot?.sequenceOrder ?? null,
          playerName: purchase.player.fullName,
          playerCategory: purchase.player.playerCategory,
          playerPhotoUrl: purchase.player.photoUrl,
          winningTeamName: purchase.team.name,
          winningTeamId: purchase.team.id,
          winningTeamAbbr: purchase.team.abbreviation,
          winningTeamColor: purchase.team.color,
          winningTeamLogoUrl: resolvedTeamLogoUrl,
          finalPrice: Number(purchase.purchasePrice),
          tournamentName: purchase.player.tournament?.name || 'Gokul Cup 2027',
          templateVariant: isMarqueePurchase ? 'MARQUEE' : 'REGULAR'
        };

        await runPythonPosterRender([
          SCRIPT_PATH,
          '--base-plate',
          basePlatePath,
          '--web-public',
          WEB_PUBLIC_DIR,
          '--output',
          outputPath,
          '--input-json',
          JSON.stringify(payload)
        ]);

        const posterUrl = `/api/v1/posters/${purchase.id}.png`;
        await prisma.purchase.update({
          where: { id: purchase.id },
          data: {
            posterStatus: 'READY',
            posterUrl,
            posterTemplateRef: expectedTemplateRef,
            posterGeneratedAt: new Date(),
            posterError: null
          }
        });

        if (typeof (prisma as any).outboxEvent?.updateMany === 'function') {
          await prisma.outboxEvent
            .updateMany({
              where: {
                aggregateType: 'PURCHASE',
                aggregateId: purchase.id,
                eventType: 'PLAYER_SOLD',
                isProcessed: false
              },
              data: {
                isProcessed: true,
                processedAt: new Date()
              }
            })
            .catch(() => {});
        }

        return outputPath;
      } catch (err: any) {
        console.error(`[PosterService] Failed generating poster for ${purchaseId}:`, err?.message || err);
        await prisma.purchase
          .updateMany({
            where: { id: purchaseId, isReversed: false },
            data: {
              posterStatus: 'FAILED',
              posterError: err?.message || 'Poster render failed'
            }
          })
          .catch(() => {});
        return null;
      } finally {
        inFlight.delete(purchaseId);
      }
    })();

    inFlight.set(purchaseId, job);
    return job;
  }

  /**
   * Idempotently renders the 1199x1312 RETAINED player poster using the exact official
   * Regular Sold Canva template (https://canva.link/n3z1yc4aqewaim7) with category label "RETAINED".
   * Generated only once per retained player unless forceRegenerate is explicitly requested.
   */
  static async generatePosterForRetainedPlayer(
    retainedId: string,
    forceRegenerate = false
  ): Promise<string | null> {
    if (!retainedId) return null;

    const posterKey = PosterService.getRetainedPosterKey(retainedId);
    const existingPromise = inFlight.get(posterKey);
    if (existingPromise) return existingPromise;

    const job = (async () => {
      try {
        const outputPath = PosterService.getPosterFilePath(posterKey);
        if (!forceRegenerate && fs.existsSync(outputPath)) {
          retainedErrors.delete(posterKey);
          return outputPath;
        }

        const retained = await prisma.retainedPlayer.findUnique({
          where: { id: retainedId },
          include: {
            player: {
              include: {
                tournament: { select: { id: true, name: true } }
              }
            },
            team: {
              select: {
                id: true,
                name: true,
                abbreviation: true,
                color: true,
                logoUrl: true
              }
            }
          }
        });

        if (!retained || !retained.player || !retained.team) return null;

        fs.mkdirSync(POSTERS_DIR, { recursive: true });

        const resolvedTeamLogoUrl = resolveFranchiseLogoUrl(
          retained.team.logoUrl,
          retained.team.id
        );

        const payload = {
          purchaseId: posterKey,
          lotNumber: null,
          playerName: retained.player.fullName,
          playerCategory: 'RETAINED',
          playerPhotoUrl: retained.player.photoUrl,
          winningTeamName: retained.team.name,
          winningTeamId: retained.team.id,
          winningTeamAbbr: retained.team.abbreviation,
          winningTeamColor: retained.team.color,
          winningTeamLogoUrl: resolvedTeamLogoUrl,
          finalPrice: Number(retained.retentionPrice ?? 0),
          tournamentName: retained.player.tournament?.name || 'Gokul Cup 2027',
          templateVariant: 'REGULAR'
        };

        await runPythonPosterRender([
          SCRIPT_PATH,
          '--base-plate',
          REGULAR_BASE_PLATE_PATH,
          '--web-public',
          WEB_PUBLIC_DIR,
          '--output',
          outputPath,
          '--input-json',
          JSON.stringify(payload)
        ]);

        retainedErrors.delete(posterKey);
        return outputPath;
      } catch (err: any) {
        console.error(`[PosterService] Failed generating retained poster for ${retainedId}:`, err?.message || err);
        retainedErrors.set(posterKey, err?.message || 'Retained poster render failed');
        return null;
      } finally {
        inFlight.delete(posterKey);
      }
    })();

    inFlight.set(posterKey, job);
    return job;
  }
}
