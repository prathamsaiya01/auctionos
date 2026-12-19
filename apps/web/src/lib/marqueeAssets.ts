import { OFFICIAL_CANVA_TEMPLATES } from '@auctionos/shared';
import { getRuntimeApiOrigin } from './runtimeUrls';

/**
 * Official ready-made Mystery Marquee Player Draft card-back artwork (768x1024, 3:4 portrait).
 * Stored as a static public asset so all Host, Owner, Spectator, and Projector screens
 * share a single source of truth without external fetches or uploads.
 */
export const OFFICIAL_MYSTERY_CARD_BACK_URL =
  OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.cardBackAssetPath;

/**
 * Official Canva Marquee Player Card Front base plate (1199x1312, DAHdWFCWfXc).
 * Preserves the transparent Polaroid portrait cutout, GKUG | AuctionOS header,
 * SOLD brushstroke, MARQUEE STAMP badge, ACQUIRED BY teal banner & wreaths,
 * batsman silhouette, Gateway of India, and FINAL PRICE crimson medallion.
 */
export const OFFICIAL_MARQUEE_CARD_FRONT_URL =
  OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath;

export interface MarqueeAssetConfig {
  cardBackImageUrl: string;
  isCustomCardBack: boolean;
  cardFrontImageUrl: string;
  isCustomCardFront: boolean;
  ceremonyBgImageUrl: string | null;
}

/**
 * Resolves relative API asset paths (e.g. /api/v1/marquee-draft/assets/...)
 * to the runtime API origin while keeping static/public URLs intact.
 */
export function resolveMarqueeAssetUrl(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/')) {
    return `${getRuntimeApiOrigin()}${trimmed}`;
  }
  return trimmed;
}

export function getMarqueeAssetConfig(draft?: {
  cardBackImageUrl?: string | null;
  cardFrontImageUrl?: string | null;
  ceremonyBgImageUrl?: string | null;
} | null): MarqueeAssetConfig {
  const customBack = resolveMarqueeAssetUrl(draft?.cardBackImageUrl);
  const customFront = resolveMarqueeAssetUrl(draft?.cardFrontImageUrl);
  return {
    cardBackImageUrl: customBack || OFFICIAL_MYSTERY_CARD_BACK_URL,
    isCustomCardBack: Boolean(customBack && customBack !== OFFICIAL_MYSTERY_CARD_BACK_URL),
    cardFrontImageUrl: customFront || OFFICIAL_MARQUEE_CARD_FRONT_URL,
    isCustomCardFront: Boolean(customFront && customFront !== OFFICIAL_MARQUEE_CARD_FRONT_URL),
    ceremonyBgImageUrl: resolveMarqueeAssetUrl(draft?.ceremonyBgImageUrl)
  };
}
