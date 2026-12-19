export function toNullableInt(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function toNullableNumber(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function toNullableString(val: any): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

const NUMERIC_STAT_KEYS = [
  'matches',
  'innings',
  'runs',
  'highestScore',
  'battingAverage',
  'strikeRate',
  'centuries',
  'fifties',
  'fours',
  'sixes',
  'wickets',
  'overs',
  'runsConceded',
  'bowlingAverage',
  'economy',
  'fiveWicketHauls',
  'catches',
  'stumpings',
  'dismissals'
] as const;

export function formatPlayerStatistics(stats: any, includePrivate = false) {
  if (!stats) return null;
  const formatted: Record<string, any> = {
    id: stats.id,
    playerId: stats.playerId,
    matches: toNullableInt(stats.matches),
    innings: toNullableInt(stats.innings),
    runs: toNullableInt(stats.runs),
    highestScore: toNullableInt(stats.highestScore),
    battingAverage: toNullableNumber(stats.battingAverage),
    strikeRate: toNullableNumber(stats.strikeRate),
    centuries: toNullableInt(stats.centuries),
    fifties: toNullableInt(stats.fifties),
    fours: toNullableInt(stats.fours),
    sixes: toNullableInt(stats.sixes),
    wickets: toNullableInt(stats.wickets),
    overs: toNullableNumber(stats.overs),
    runsConceded: toNullableInt(stats.runsConceded),
    bowlingAverage: toNullableNumber(stats.bowlingAverage),
    economy: toNullableNumber(stats.economy),
    bestBowling: stats.bestBowling || null,
    fiveWicketHauls: toNullableInt(stats.fiveWicketHauls),
    catches: toNullableInt(stats.catches),
    stumpings: toNullableInt(stats.stumpings),
    dismissals: toNullableInt(stats.dismissals),
    wicketkeepingExperience: stats.wicketkeepingExperience || null,
    fieldingAchievements: stats.fieldingAchievements || null,
    achievements: stats.achievements || null,
    playerIntro: stats.playerIntro || null,
    strengths: stats.strengths || null,
    experience: stats.experience || null,
    tournamentExperience: stats.tournamentExperience || null,
    awards: stats.awards || null,
    captaincyExperience: stats.captaincyExperience || null,
    specialSkills: stats.specialSkills || null,
    preferredBattingPosition: stats.preferredBattingPosition || null,
    preferredBowlingType: stats.preferredBowlingType || null,
    statsSource: stats.statsSource || null
  };

  // Private host-only notes must NEVER be returned to public or owner responses
  if (includePrivate) {
    formatted.additionalNotes = stats.additionalNotes || null;
    formatted.auctioneerNotes = stats.auctioneerNotes || null;
  }

  return formatted;
}

export interface PlayerCompletionSummary {
  status: 'NOT_STARTED' | 'INCOMPLETE' | 'READY_FOR_AUCTION';
  percent: number;
  missingCoreFields: string[];
  hasStats: boolean;
  missingStatsWarning: boolean;
  notesPending: boolean;
}

/**
 * Evaluates profile readiness without penalizing missing optional cricket statistics.
 */
export function computePlayerProfileCompletion(player: any): PlayerCompletionSummary {
  const stats = player?.stats || {};
  const missingCoreFields: string[] = [];

  if (!toNullableString(player?.fullName)) missingCoreFields.push('Full Name');
  if (!toNullableString(player?.playerCategory)) missingCoreFields.push('Category');
  if (!toNullableString(player?.role)) missingCoreFields.push('Playing Role');
  if (player?.basePrice === null || player?.basePrice === undefined || Number(player.basePrice) < 0) {
    missingCoreFields.push('Base Price');
  }
  if (!toNullableString(player?.photoUrl)) missingCoreFields.push('Photograph');
  if (!toNullableString(player?.city)) missingCoreFields.push('City');
  if (!player?.age && !player?.dateOfBirth) missingCoreFields.push('Age / DOB');
  if (!toNullableString(player?.battingStyle)) missingCoreFields.push('Batting Style');

  const hasBioOrNotes = Boolean(
    toNullableString(stats?.playerIntro) ||
      toNullableString(stats?.experience) ||
      toNullableString(stats?.tournamentExperience) ||
      toNullableString(stats?.achievements) ||
      toNullableString(stats?.strengths) ||
      toNullableString(stats?.additionalNotes) ||
      toNullableString(stats?.auctioneerNotes)
  );
  if (!hasBioOrNotes) missingCoreFields.push('Profile / Notes');

  const hasStats = NUMERIC_STAT_KEYS.some(
    (k) => stats[k] !== null && stats[k] !== undefined && stats[k] !== ''
  ) || Boolean(toNullableString(stats?.bestBowling));

  const notesPending = !toNullableString(stats?.additionalNotes) && !toNullableString(stats?.auctioneerNotes);

  const totalCoreChecks = 9;
  const completedChecks = totalCoreChecks - missingCoreFields.length;
  const percent = Math.max(0, Math.min(100, Math.round((completedChecks / totalCoreChecks) * 100)));

  const explicitStatus = String(player?.profileStatus || '').toUpperCase();
  const hasBasicMinimum =
    Boolean(toNullableString(player?.fullName)) &&
    Boolean(toNullableString(player?.playerCategory)) &&
    Boolean(toNullableString(player?.role)) &&
    Number(player?.basePrice ?? -1) >= 0;

  let status: 'NOT_STARTED' | 'INCOMPLETE' | 'READY_FOR_AUCTION' = 'NOT_STARTED';
  if (explicitStatus === 'READY_FOR_AUCTION' && hasBasicMinimum) {
    status = 'READY_FOR_AUCTION';
  } else if (missingCoreFields.length === 0) {
    status = 'READY_FOR_AUCTION';
  } else if (completedChecks > 4 || Boolean(player?.updatedById) || explicitStatus === 'INCOMPLETE') {
    status = 'INCOMPLETE';
  } else {
    status = 'NOT_STARTED';
  }

  return {
    status,
    percent,
    missingCoreFields,
    hasStats,
    missingStatsWarning: !hasStats,
    notesPending
  };
}

/**
 * Safely converts all BigInt monetary columns on a Prisma Player record (plus optional purchases/lots)
 * to JSON-serializable JavaScript numbers, preventing Express JSON serialization crashes on marqueePrice.
 */
export function serializePlayerMonetaryFields<T extends Record<string, any>>(player: T): T {
  const out: Record<string, any> = {
    ...player,
    basePrice: Number(player.basePrice ?? 0),
    marqueePrice:
      player.marqueePrice !== null && player.marqueePrice !== undefined
        ? Number(player.marqueePrice)
        : null
  };

  if (Array.isArray(player.purchases)) {
    out.purchases = player.purchases.map((pur: any) => ({
      ...pur,
      purchasePrice:
        pur.purchasePrice !== null && pur.purchasePrice !== undefined
          ? Number(pur.purchasePrice)
          : 0
    }));
  }

  if (player?.retainedPlayer) {
    out.retainedPlayer = {
      ...player.retainedPlayer,
      retentionPrice:
        player.retainedPlayer.retentionPrice !== null &&
        player.retainedPlayer.retentionPrice !== undefined
          ? Number(player.retainedPlayer.retentionPrice)
          : 0
    };
  }

  if (Array.isArray(player.lots)) {
    out.lots = player.lots.map((l: any) => ({
      ...l,
      basePrice: l.basePrice !== null && l.basePrice !== undefined ? Number(l.basePrice) : 0,
      currentBid: l.currentBid !== null && l.currentBid !== undefined ? Number(l.currentBid) : 0,
      ...(Array.isArray(l.bids)
        ? {
            bids: l.bids.map((b: any) => ({
              ...b,
              bidAmount: b.bidAmount !== null && b.bidAmount !== undefined ? Number(b.bidAmount) : 0
            }))
          }
        : {})
    }));
  }

  return out as T;
}

export function isMarqueeCategoryLabel(category?: string | null): boolean {
  return String(category || '').trim().toUpperCase().includes('MARQUEE');
}

export interface CategoryAndMarqueeTransitionInput {
  existingCategory: string;
  existingIsMarquee: boolean;
  existingMarqueeCardNo?: number | null;
  existingMarqueePrice?: bigint | number | null;
  nextCategory?: string;
  nextIsMarquee?: boolean;
  nextMarqueeCardNo?: number | null;
  tournamentCategoryLabel?: string | null;
}

export interface CategoryAndMarqueeTransitionResult {
  playerCategory: string;
  isMarquee: boolean;
  marqueeCardNo: number | null;
  clearMarqueePrice: boolean;
  marqueeChanged: boolean;
}

/**
 * Resolves authoritative (playerCategory, isMarquee) state transitions so moving a player
 * from MARQUEE -> MEN permanently clears marquee flags & card assignments in the DB.
 */
export function resolveCategoryAndMarqueeUpdate(
  input: CategoryAndMarqueeTransitionInput
): CategoryAndMarqueeTransitionResult {
  const wasMarqueeCat = isMarqueeCategoryLabel(input.existingCategory);
  const hasExplicitCat = input.nextCategory !== undefined;
  const trimmedNextCat = hasExplicitCat ? String(input.nextCategory || '').trim() : input.existingCategory;
  const nextIsMarqueeCat = isMarqueeCategoryLabel(trimmedNextCat);

  const fallbackRegularCategory =
    input.tournamentCategoryLabel && !isMarqueeCategoryLabel(input.tournamentCategoryLabel)
      ? input.tournamentCategoryLabel.trim().toUpperCase()
      : 'MEN';

  let resolvedCategory = trimmedNextCat || input.existingCategory;
  let resolvedIsMarquee = input.existingIsMarquee;

  if (hasExplicitCat) {
    if (nextIsMarqueeCat) {
      if (input.nextIsMarquee === false) {
        resolvedCategory = fallbackRegularCategory;
        resolvedIsMarquee = false;
      } else {
        resolvedIsMarquee = true;
      }
    } else {
      // Moving into a non-marquee category (e.g. MARQUEE -> MEN)
      if (wasMarqueeCat || input.nextIsMarquee === false) {
        resolvedIsMarquee = false;
      } else if (input.nextIsMarquee !== undefined) {
        resolvedIsMarquee = Boolean(input.nextIsMarquee);
      }
    }
  } else if (input.nextIsMarquee !== undefined) {
    resolvedIsMarquee = Boolean(input.nextIsMarquee);
    if (!resolvedIsMarquee && wasMarqueeCat) {
      resolvedCategory = fallbackRegularCategory;
    }
  }

  const resolvedCardNo = resolvedIsMarquee
    ? input.nextMarqueeCardNo !== undefined
      ? input.nextMarqueeCardNo
      : input.existingMarqueeCardNo ?? null
    : null;

  return {
    playerCategory: resolvedCategory,
    isMarquee: resolvedIsMarquee,
    marqueeCardNo: resolvedCardNo,
    clearMarqueePrice: !resolvedIsMarquee && (input.existingIsMarquee || wasMarqueeCat),
    marqueeChanged: resolvedIsMarquee !== input.existingIsMarquee || wasMarqueeCat !== isMarqueeCategoryLabel(resolvedCategory)
  };
}

export type AdminPlayerPoolStatus = 'AVAILABLE' | 'SOLD' | 'UNSOLD' | 'MARQUEE' | 'RETAINED' | 'INACTIVE';

export function resolveAdminPlayerPoolStatus(player: any): AdminPlayerPoolStatus {
  if (player?.isActive === false) return 'INACTIVE';
  if (player?.retainedPlayer || player?.allocationStatus === 'RETAINED') return 'RETAINED';
  const hasActivePurchase = Array.isArray(player?.purchases) && player.purchases.length > 0;
  const isMarquee = Boolean(
    player?.isMarquee ||
      isMarqueeCategoryLabel(player?.playerCategory) ||
      player?.allocationStatus === 'MARQUEE_ALLOCATED' ||
      (Array.isArray(player?.purchases) &&
        player.purchases.some((pur: any) => pur.acquisitionType === 'MARQUEE_DRAFT'))
  );
  if (hasActivePurchase && !isMarquee) return 'SOLD';
  const latestLot = Array.isArray(player?.lots) ? player.lots[0] : null;
  if (!hasActivePurchase && (latestLot?.status === 'UNSOLD' || player?.allocationStatus === 'UNSOLD')) {
    return 'UNSOLD';
  }
  if (isMarquee) return 'MARQUEE';
  if (hasActivePurchase) return 'SOLD';
  return 'AVAILABLE';
}
