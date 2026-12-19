/**
 * Centralized official Canva design & rendering asset registry for AuctionOS.
 * Keeps player-type template mappings distinct so Sold, Marquee, and Retained
 * representations never collide or duplicate scattered URLs/design IDs.
 */

export const OFFICIAL_SOLD_POSTER_CANVA_URL = 'https://canva.link/n3z1yc4aqewaim7' as const;

export const OFFICIAL_SOLD_POSTER_RESOLVED_URL =
  'https://www.canva.com/design/DAHcZqenrLs/AUg1BMeXCz66qSExZq4o-g/edit' as const;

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
    officialUrl: null as string | null,
    resolvedCanvaUrl: null as string | null,
    templateRef: 'CANVA_DAHdWFCWfXc',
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
