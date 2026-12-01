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

export function formatPlayerStatistics(stats: any) {
  if (!stats) return null;
  return {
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
    captaincyExperience: stats.captaincyExperience || null,
    auctioneerNotes: stats.auctioneerNotes || null
  };
}
