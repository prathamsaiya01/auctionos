/**
 * Centralized official Canva design & rendering asset registry for AuctionOS.
 * Keeps player-type template mappings distinct so Sold, Marquee, and Retained
 * representations never collide or duplicate scattered URLs/design IDs.
 */

export const OFFICIAL_SOLD_POSTER_CANVA_URL = 'https://canva.link/n3z1yc4aqewaim7' as const;

export const OFFICIAL_SOLD_POSTER_RESOLVED_URL =
  'https://www.canva.com/design/DAHcZqenrLs/AUg1BMeXCz66qSExZq4o-g/edit' as const;

export const OFFICIAL_MARQUEE_CARD_CANVA_URL = 'https://canva.link/pmvdnlxqglir1ft' as const;

export const OFFICIAL_CANVA_TEMPLATES = {
  REGULAR_SOLD_POSTER: {
    key: 'REGULAR_SOLD_POSTER',
    label: 'Regular Sold Player Poster',
    canvaDesignId: 'DAHcZqenrLs',
    officialUrl: OFFICIAL_SOLD_POSTER_CANVA_URL,
    resolvedCanvaUrl: OFFICIAL_SOLD_POSTER_RESOLVED_URL,
    templateRef: OFFICIAL_SOLD_POSTER_CANVA_URL,
    baseAssetPath: '/images/posters/canva-sold-master-base.png',
    dimensions: { width: 1199, height: 1312 },
    sharedWithSoldPoster: true
  },
  MARQUEE_PLAYER_CARD: {
    key: 'MARQUEE_PLAYER_CARD',
    label: 'Marquee Player Draft Card',
    canvaDesignId: 'DAHdWFCWfXc',
    officialUrl: OFFICIAL_MARQUEE_CARD_CANVA_URL,
    resolvedCanvaUrl: null as string | null,
    templateRef: OFFICIAL_MARQUEE_CARD_CANVA_URL,
    baseAssetPath: '/images/marquee/marquee-player-card-front-base.png',
    cardBackAssetPath: '/images/marquee/mystery-marquee-card-back.jpg',
    dimensions: { width: 1199, height: 1312 },
    sharedWithSoldPoster: false
  },
  RETAINED_PLAYER: {
    key: 'RETAINED_PLAYER',
    label: 'Retained Player Card / Roster Entry',
    canvaDesignId: null as string | null,
    officialUrl: null as string | null,
    resolvedCanvaUrl: null as string | null,
    templateRef: null as string | null,
    baseAssetPath: null as string | null,
    dimensions: null as { width: number; height: number } | null,
    sharedWithSoldPoster: false
  }
} as const;

export type OfficialTemplateKey = keyof typeof OFFICIAL_CANVA_TEMPLATES;

export const LEGACY_SOLD_POSTER_TEMPLATE_REFS = [
  'CANVA_DAHcZqenrLs',
  'CANVA_DAHcZqenrLs_REF_V1',
  'DAHcZqenrLs'
] as const;

export const LEGACY_MARQUEE_CARD_TEMPLATE_REFS = [
  'CANVA_DAHdWFCWfXc',
  'DAHdWFCWfXc'
] as const;

/**
 * Resolves a persisted posterTemplateRef (including legacy CANVA_DAHcZqenrLs* and CANVA_DAHdWFCWfXc refs)
 * to its centralized template descriptor without breaking historical renders.
 */
export function resolvePosterTemplateMetadata(templateRef?: string | null) {
  if (!templateRef) {
    return OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER;
  }
  const normalized = templateRef.trim();
  if (
    normalized === OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.templateRef ||
    normalized === OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.officialUrl ||
    (LEGACY_MARQUEE_CARD_TEMPLATE_REFS as readonly string[]).includes(normalized)
  ) {
    return OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD;
  }
  if (
    normalized === OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.templateRef ||
    normalized === OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.resolvedCanvaUrl ||
    (LEGACY_SOLD_POSTER_TEMPLATE_REFS as readonly string[]).includes(normalized)
  ) {
    return OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER;
  }
  return OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER;
}
