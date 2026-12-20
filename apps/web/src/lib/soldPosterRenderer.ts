import type { SoldPosterData } from '@/components/ui/SoldPoster';
import {
  OFFICIAL_CANVA_TEMPLATES,
  resolveFranchiseLogoUrl,
  resolvePosterTemplateMetadata
} from '@auctionos/shared';

function isMarqueePosterData(data: SoldPosterData): boolean {
  return (
    data.acquisitionType === 'MARQUEE_DRAFT' ||
    resolvePosterTemplateMetadata(data.posterTemplateRef).key === 'MARQUEE_PLAYER_CARD'
  );
}
import { getImageSourceCandidates } from './mediaUrl';

function formatInr(val: number): string {
  const num = Math.round(Number(val) || 0);
  try {
    return `₹${num.toLocaleString('en-IN')}`;
  } catch {
    return `₹${num.toLocaleString()}`;
  }
}

function decodeImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Decoded image has zero dimensions.'));
      }
    };
    img.onerror = () => reject(new Error(`Browser failed to decode image from ${src}`));
    img.src = src;
  });
}

/**
 * Fetches an image cleanly via same-origin proxy or CORS-enabled request and returns
 * an HTMLImageElement backed by an untainted object URL (never silently dropping required photos).
 */
async function loadUntaintedImage(
  rawUrl: string,
  imageId: string | undefined,
  options: { required?: boolean; label?: string } = {}
): Promise<{ image: HTMLImageElement; cleanup: () => void } | null> {
  const candidates = getImageSourceCandidates(rawUrl, true, imageId);
  let lastError: unknown = null;

  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'force-cache'
      });
      if (!res.ok) {
        lastError = new Error(`HTTP ${res.status} loading ${candidate}`);
        continue;
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.startsWith('image/')) {
        lastError = new Error(`Non-image response (${contentType}) from ${candidate}`);
        continue;
      }
      const blob = await res.blob();
      if (blob.size === 0) {
        lastError = new Error(`Empty image payload from ${candidate}`);
        continue;
      }
      const objectUrl = URL.createObjectURL(blob);
      try {
        const image = await decodeImageElement(objectUrl);
        return {
          image,
          cleanup: () => URL.revokeObjectURL(objectUrl)
        };
      } catch (decodeErr) {
        URL.revokeObjectURL(objectUrl);
        lastError = decodeErr;
      }
    } catch (fetchErr) {
      lastError = fetchErr;
    }
  }

  if (options.required) {
    const detail = lastError instanceof Error ? lastError.message : 'CORS or network failure';
    throw new Error(
      `Unable to embed ${options.label || 'required image'} into downloaded poster (${detail}).`
    );
  }
  return null;
}

/**
 * Renders the 1199x1312 SOLD poster onto an untainted canvas and returns a PNG Blob.
 * Strictly refuses to silently omit player photographs when `data.playerPhotoUrl` is present.
 */
export async function renderSoldPosterBlob(data: SoldPosterData): Promise<Blob> {
  const cleanups: Array<() => void> = [];

  try {
    const canvas = document.createElement('canvas');
    canvas.width = OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.dimensions.width;
    canvas.height = OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.dimensions.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas context is unavailable.');
    }

    ctx.fillStyle = '#F4EDDE';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1. Load Player Photograph (strictly required if playerPhotoUrl is provided)
    let loadedPortrait: HTMLImageElement | null = null;
    if (data.playerPhotoUrl) {
      const portraitRes = await loadUntaintedImage(data.playerPhotoUrl, data.playerId, {
        required: true,
        label: `player photograph for ${data.playerName}`
      });
      if (portraitRes) {
        loadedPortrait = portraitRes.image;
        cleanups.push(portraitRes.cleanup);
      }
    }

    // 2. Load Base Plate & Optional Team Logo in parallel
    const isMarqueePoster = isMarqueePosterData(data);
    const baseAssetPath = isMarqueePoster
      ? OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath
      : OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath;
    const effectiveLogoUrl = resolveFranchiseLogoUrl(data.winningTeamLogoUrl, data.winningTeamId);
    const [baseRes, teamLogoRes] = await Promise.all([
      loadUntaintedImage(baseAssetPath, undefined, {
        required: true,
        label: isMarqueePoster
          ? 'official MARQUEE poster template plate'
          : 'official SOLD poster template plate'
      }),
      effectiveLogoUrl
        ? loadUntaintedImage(effectiveLogoUrl, data.winningTeamId || undefined, { required: false })
        : Promise.resolve(null)
    ]);
    if (baseRes) cleanups.push(baseRes.cleanup);
    if (teamLogoRes) cleanups.push(teamLogoRes.cleanup);

    // 3. Draw tilted player portrait behind Polaroid cutout window (object-cover top-aligned)
    if (loadedPortrait) {
      ctx.save();
      ctx.translate(310, 748);
      ctx.rotate((-5.4 * Math.PI) / 180);
      const bw = 435;
      const bh = 550;
      const scale = Math.max(bw / loadedPortrait.width, bh / loadedPortrait.height);
      const dw = loadedPortrait.width * scale;
      const dh = loadedPortrait.height * scale;
      ctx.beginPath();
      ctx.rect(-bw / 2, -bh / 2, bw, bh);
      ctx.clip();
      ctx.drawImage(loadedPortrait, -dw / 2, -bh / 2, dw, dh);
      ctx.restore();
    } else {
      // Genuine missing photo -> draw crisp monogram frame instead of blank gap
      ctx.save();
      ctx.translate(310, 748);
      ctx.rotate((-5.4 * Math.PI) / 180);
      ctx.fillStyle = '#1c263a';
      ctx.fillRect(-218, -275, 436, 550);
      ctx.fillStyle = '#F9E9B8';
      ctx.font = 'bold 120px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((data.playerName || 'CR').slice(0, 2).toUpperCase(), 0, 0);
      ctx.restore();
    }

    // 4. Overlay Base Artwork Plate
    if (baseRes?.image) {
      ctx.drawImage(baseRes.image, 0, 0, 1199, 1312);
    }

    // 5. Category on gold brush dab (Regular SOLD & RETAINED posters; Marquee uses MARQUEE STAMP)
    if (data.playerCategory && !isMarqueePoster) {
      ctx.save();
      ctx.translate(786, 512);
      ctx.rotate((-4.5 * Math.PI) / 180);
      ctx.fillStyle = '#540D0D';
      ctx.font = 'bold 26px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(data.playerCategory.toUpperCase(), 0, 0);
      ctx.restore();
    }

    // 6. Player Name
    ctx.save();
    ctx.translate(820, isMarqueePoster ? 568 : 656);
    ctx.rotate((-4.92 * Math.PI) / 180);
    ctx.fillStyle = '#F9E9B8';
    ctx.font = isMarqueePoster ? 'bold 74px Georgia, serif' : 'bold 84px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(40,6,6,0.65)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 4;
    const words = data.playerName.toUpperCase().split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      ctx.fillText(words[0] || 'PLAYER', 0, 0, 440);
    } else {
      const mid = Math.ceil(words.length / 2);
      const lineOffset = isMarqueePoster ? 38 : 46;
      ctx.fillText(words.slice(0, mid).join(' '), 0, -lineOffset, 440);
      ctx.fillText(words.slice(mid).join(' '), 0, lineOffset, 440);
    }
    ctx.restore();

    // 7. Winning Franchise Crest (Logo if uploaded, else crisp Shield Emblem)
    ctx.save();
    ctx.translate(682, 938);
    if (teamLogoRes?.image) {
      const s = Math.min(130 / teamLogoRes.image.width, 142 / teamLogoRes.image.height);
      const w = teamLogoRes.image.width * s;
      const h = teamLogoRes.image.height * s;
      const radius = Math.min(18, w * 0.14, h * 0.14);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(-w / 2, -h / 2, w, h, radius);
      } else {
        ctx.rect(-w / 2, -h / 2, w, h);
      }
      ctx.clip();
      ctx.drawImage(teamLogoRes.image, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else {
      ctx.fillStyle = data.winningTeamColor || '#2563EB';
      ctx.strokeStyle = '#F9E9B8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(50, -46);
      ctx.lineTo(48, 12);
      ctx.lineTo(22, 50);
      ctx.lineTo(0, 66);
      ctx.lineTo(-22, 50);
      ctx.lineTo(-48, 12);
      ctx.lineTo(-50, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((data.winningTeamAbbr || 'WIN').toUpperCase(), 0, 4);
    }
    ctx.restore();

    // 8. Winning Franchise Name
    ctx.save();
    ctx.translate(900, 936);
    ctx.rotate((-2.29 * Math.PI) / 180);
    ctx.fillStyle = '#F6F2E4';
    ctx.font = 'italic 900 42px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tWords = data.winningTeamName.toUpperCase().split(/\s+/).filter(Boolean);
    if (tWords.length <= 1) {
      ctx.fillText(tWords[0] || 'FRANCHISE', 0, 0, 265);
    } else {
      const tMid = Math.ceil(tWords.length / 2);
      ctx.fillText(tWords.slice(0, tMid).join(' '), 0, -24, 265);
      ctx.fillText(tWords.slice(tMid).join(' '), 0, 24, 265);
    }
    ctx.restore();

    // 9. Final Hammer Price
    ctx.fillStyle = '#F9E9B8';
    ctx.font = 'bold 92px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatInr(data.finalPrice), 580, 1182, 500);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob && blob.size > 0) resolve(blob);
          else reject(new Error('Failed to encode SOLD poster PNG blob.'));
        },
        'image/png',
        1.0
      );
    });
    return pngBlob;
  } finally {
    cleanups.forEach((fn) => fn());
  }
}

export function buildSoldPosterFilename(data: SoldPosterData): string {
  const safePlayer = (data.playerName || 'Player').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const safeTeam = (data.winningTeamAbbr || 'TEAM').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const tag =
    data.acquisitionType === 'RETAINED' || String(data.playerCategory || '').toUpperCase() === 'RETAINED'
      ? 'RETAINED'
      : isMarqueePosterData(data)
        ? 'MARQUEE'
        : 'SOLD';
  return `${safePlayer}_${tag}_${safeTeam}.png`;
}
