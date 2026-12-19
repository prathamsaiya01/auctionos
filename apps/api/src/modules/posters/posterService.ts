import fs from 'fs';
import path from 'path';
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@auctionos/database';
import { OFFICIAL_CANVA_TEMPLATES, resolveFranchiseLogoUrl } from '@auctionos/shared';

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
const BASE_PLATE_PATH = path.join(
  WEB_PUBLIC_DIR,
  OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath.replace(/^\//, '')
);
const POSTERS_DIR = path.join(REPO_ROOT, 'apps/api/storage/posters');

const inFlight = new Map<string, Promise<string | null>>();

export class PosterService {
  static getPosterFilePath(purchaseId: string): string {
    return path.join(POSTERS_DIR, `${purchaseId}.png`);
  }

  static async invalidateReversedPoster(purchaseId: string): Promise<void> {
    const filePath = PosterService.getPosterFilePath(purchaseId);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.warn('[PosterService] Could not remove reversed poster file:', err);
      }
    }
  }

  /**
   * Idempotently renders the faithful 1199x1312 SOLD poster PNG strictly for a committed,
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

        const outputPath = PosterService.getPosterFilePath(purchaseId);
        if (!forceRegenerate && purchase.posterStatus === 'READY' && fs.existsSync(outputPath)) {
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
          tournamentName: purchase.player.tournament?.name || 'Gokul Cup 2027'
        };

        const pythonBin = resolvePythonExecutable();
        await execFileAsync(
          pythonBin,
          [
            SCRIPT_PATH,
            '--base-plate',
            BASE_PLATE_PATH,
            '--web-public',
            WEB_PUBLIC_DIR,
            '--output',
            outputPath,
            '--input-json',
            JSON.stringify(payload)
          ],
          { timeout: 25000 }
        );

        const posterUrl = `/api/v1/posters/${purchase.id}.png`;
        await prisma.purchase.update({
          where: { id: purchase.id },
          data: {
            posterStatus: 'READY',
            posterUrl,
            posterTemplateRef: OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef,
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
}
