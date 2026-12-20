import { prisma } from '@auctionos/database';

export interface MarqueeCategoryDefinition {
  key: string;
  label: string;
  enabled: boolean;
  order: number;
}

/**
 * Registered Marquee Draft categories (Men's, Women's, Legends).
 * Legends uses configurable selectionMode (PENDING_CONFIRMATION until admin confirms rules).
 */
export const MARQUEE_CATEGORY_REGISTRY: MarqueeCategoryDefinition[] = [
  { key: 'MEN', label: "Men's", enabled: true, order: 1 },
  { key: 'WOMEN', label: "Women's", enabled: true, order: 2 },
  { key: 'LEGENDS', label: 'Legends', enabled: true, order: 3 }
];

export interface ResolvedMarqueeCategory {
  categoryKey: string;
  categoryLabel: string;
  targetTournamentId: string;
  targetTournamentName: string;
  primaryAuctionId: string | null;
  teamCount: number;
  draftStatus: string;
}

export interface ResolvedMarqueeContext {
  requestedTournamentId: string;
  rootTournamentId: string;
  rootTournamentName: string;
  isEventSeries: boolean;
  activeCategory: ResolvedMarqueeCategory;
  categories: ResolvedMarqueeCategory[];
}

export function normalizeMarqueeCategoryKey(raw?: string | null): string {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'MEN' || s === "MEN'S" || s === 'MENS' || s.includes('MEN') && !s.includes('WOMEN')) {
    return 'MEN';
  }
  if (s === 'WOMEN' || s === "WOMEN'S" || s === 'WOMENS' || s.includes('WOMEN')) {
    return 'WOMEN';
  }
  if (s === 'LEGENDS' || s === 'LEGEND') {
    return 'LEGENDS';
  }
  return s.replace(/[^A-Z0-9_]/g, '_') || 'MEN';
}

export function getCategoryLabel(categoryKey: string): string {
  const found = MARQUEE_CATEGORY_REGISTRY.find((c) => c.key === categoryKey);
  return found?.label || categoryKey;
}

export function isMarqueeCategoryEnabled(categoryKey: string): boolean {
  const found = MARQUEE_CATEGORY_REGISTRY.find((c) => c.key === categoryKey);
  return Boolean(found?.enabled);
}

/**
 * Checks whether a player's `playerCategory` is compatible with a given Marquee Draft categoryKey.
 * Rejects obvious cross-category mismatches (e.g. Women's player in Men's draft or vice versa)
 * while permitting generic marquee/regular labels inside a category-scoped tournament.
 */
export function isPlayerCategoryCompatible(playerCategory: string | null | undefined, categoryKey: string): boolean {
  const cat = String(playerCategory || '').trim().toLowerCase();
  if (!cat) return true;

  const isExplicitWomen = /\b(women|woman|womens|women's|female|girls?)\b/i.test(cat);
  const isExplicitMen = /\b(men|man|mens|men's|male|boys?)\b/i.test(cat) && !isExplicitWomen;
  const isExplicitLegends = /\blegends?\b/i.test(cat);

  if (categoryKey === 'MEN') {
    if (isExplicitWomen || isExplicitLegends) return false;
    return true;
  }

  if (categoryKey === 'WOMEN') {
    if (isExplicitMen || isExplicitLegends) return false;
    return true;
  }

  if (categoryKey === 'LEGENDS') {
    if (isExplicitWomen || isExplicitMen) return false;
    return true;
  }

  return true;
}

function matchChildForCategory(
  children: Array<{
    id: string;
    name: string;
    categoryLabel: string | null;
    _count: { teams: number };
    auctions: Array<{ id: string }>;
  }>,
  categoryKey: string
) {
  return children.find((c) => {
    const label = String(c.categoryLabel || c.name || '').trim();
    return normalizeMarqueeCategoryKey(label) === categoryKey;
  });
}

/**
 * Resolves the authoritative tournamentId & category list for Marquee Draft.
 * - Supports Event Series parent tournaments with independent Men's / Women's child tournaments.
 * - Supports standalone single tournaments where Men's & Women's drafts share the tournament container cleanly.
 */
export async function resolveMarqueeContext(
  tournamentIdOrSlug: string,
  requestedCategory?: string | null
): Promise<ResolvedMarqueeContext> {
  const tournament = await prisma.tournament.findFirst({
    where: { OR: [{ id: tournamentIdOrSlug }, { slug: tournamentIdOrSlug }] },
    select: {
      id: true,
      name: true,
      isEventSeries: true,
      parentTournamentId: true,
      categoryLabel: true,
      parentTournament: {
        select: {
          id: true,
          name: true,
          isEventSeries: true,
          childAuctions: {
            select: {
              id: true,
              name: true,
              categoryLabel: true,
              _count: { select: { teams: true } },
              auctions: { select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 }
            },
            orderBy: { createdAt: 'asc' }
          }
        }
      },
      childAuctions: {
        select: {
          id: true,
          name: true,
          categoryLabel: true,
          _count: { select: { teams: true } },
          auctions: { select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 }
        },
        orderBy: { createdAt: 'asc' }
      },
      auctions: { select: { id: true }, orderBy: { createdAt: 'asc' }, take: 1 },
      _count: { select: { teams: true } }
    }
  });

  if (!tournament) {
    const err: any = new Error('Tournament not found.');
    err.statusCode = 404;
    throw err;
  }

  const parent = tournament.parentTournament;
  const rootTournamentId = parent?.id || tournament.id;
  const rootTournamentName = parent?.name || tournament.name;
  const children = parent ? parent.childAuctions : tournament.childAuctions;
  const isEventSeries = Boolean(parent || tournament.isEventSeries || children.length > 0);

  // Infer default category if caller omitted categoryKey on a category-specific child tournament
  let effectiveKey = requestedCategory
    ? normalizeMarqueeCategoryKey(requestedCategory)
    : tournament.categoryLabel
      ? normalizeMarqueeCategoryKey(tournament.categoryLabel)
      : 'MEN';

  if (!isMarqueeCategoryEnabled(effectiveKey)) {
    const err: any = new Error(`Marquee draft category '${effectiveKey}' is not enabled.`);
    err.statusCode = 400;
    throw err;
  }

  const enabledDefs = MARQUEE_CATEGORY_REGISTRY.filter((c) => c.enabled).sort((a, b) => a.order - b.order);

  // Collect all candidate tournament IDs to fetch existing draft statuses in one query
  const candidateTournamentIds = Array.from(
    new Set([tournament.id, rootTournamentId, ...children.map((c) => c.id)])
  );

  const existingDrafts = await prisma.marqueeDraft.findMany({
    where: { tournamentId: { in: candidateTournamentIds } },
    select: { tournamentId: true, categoryKey: true, status: true }
  });

  const categories: ResolvedMarqueeCategory[] = enabledDefs.map((def) => {
    const child = children.length > 0 ? matchChildForCategory(children, def.key) : undefined;
    const targetTournamentId = child
      ? child.id
      : tournament.parentTournamentId &&
          normalizeMarqueeCategoryKey(tournament.categoryLabel) === def.key
        ? tournament.id
        : rootTournamentId;
    const targetTournamentName = child ? child.name : rootTournamentName;
    const primaryAuctionId = child
      ? child.auctions[0]?.id || null
      : tournament.id === targetTournamentId
        ? tournament.auctions[0]?.id || null
        : null;
    const teamCount = child ? child._count.teams : tournament.id === targetTournamentId ? tournament._count.teams : 0;
    const existing = existingDrafts.find(
      (d) => d.tournamentId === targetTournamentId && d.categoryKey === def.key
    );

    return {
      categoryKey: def.key,
      categoryLabel: child?.categoryLabel || def.label,
      targetTournamentId,
      targetTournamentName,
      primaryAuctionId,
      teamCount,
      draftStatus: existing?.status || 'NOT_CONFIGURED'
    };
  });

  const activeCategory =
    categories.find((c) => c.categoryKey === effectiveKey) || categories[0];

  return {
    requestedTournamentId: tournament.id,
    rootTournamentId,
    rootTournamentName,
    isEventSeries,
    activeCategory,
    categories
  };
}
