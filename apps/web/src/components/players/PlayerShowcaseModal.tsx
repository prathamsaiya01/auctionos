'use client';

import React from 'react';
import { Modal } from '@/components/ui/Modal';
import { Trophy, Award, Sparkles, MapPin, ShieldCheck, Briefcase, Quote } from 'lucide-react';

export interface ShowcaseConfig {
  hideMissingStatsAsZero?: boolean;
  roleStats?: Record<string, string[]>;
  categoryOverrides?: Record<string, string[]>;
}

export interface TournamentCustomFieldDef {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: string;
  isRequired?: boolean;
  displayOrder?: number;
  isVisible?: boolean;
  applicableCategory?: string | null;
  applicableRole?: string | null;
  showInShowcase?: boolean;
  showInLiveAuction?: boolean;
}

const STAT_LABELS: Record<string, string> = {
  matches: 'Matches',
  innings: 'Innings',
  runs: 'Runs',
  highestScore: 'Highest Score',
  battingAverage: 'Batting Avg',
  strikeRate: 'Strike Rate',
  centuries: '100s',
  fifties: '50s',
  fours: 'Fours (4s)',
  sixes: 'Sixes (6s)',
  wickets: 'Wickets',
  overs: 'Overs',
  runsConceded: 'Runs Conceded',
  bowlingAverage: 'Bowling Avg',
  economy: 'Economy',
  bestBowling: 'Best Bowling',
  fiveWicketHauls: '5W Hauls',
  catches: 'Catches',
  stumpings: 'Stumpings',
  dismissals: 'Dismissals',
  wicketkeepingExperience: 'WK Experience',
  fieldingAchievements: 'Fielding Highlights'
};

const DEFAULT_ROLE_STAT_KEYS: Record<string, string[]> = {
  BATSMAN: ['matches', 'innings', 'runs', 'highestScore', 'battingAverage', 'strikeRate', 'centuries', 'fifties', 'fours', 'sixes', 'catches'],
  BOWLER: ['matches', 'innings', 'wickets', 'overs', 'runsConceded', 'bowlingAverage', 'economy', 'bestBowling', 'fiveWicketHauls', 'catches'],
  ALL_ROUNDER: ['matches', 'runs', 'highestScore', 'battingAverage', 'strikeRate', 'wickets', 'bowlingAverage', 'economy', 'catches'],
  WICKET_KEEPER: ['matches', 'runs', 'highestScore', 'battingAverage', 'strikeRate', 'catches', 'stumpings', 'dismissals', 'wicketkeepingExperience']
};

function hasPresentValue(val: any): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string' && val.trim() === '') return false;
  return true;
}

export function getVisiblePlayerStats(
  player: any,
  showcaseConfig?: ShowcaseConfig | null
): Array<{ key: string; label: string; value: string | number }> {
  const stats = player?.stats;
  if (!stats) return [];

  const roleKey = String(player.role || 'ALL_ROUNDER').toUpperCase();
  const catKey = String(player.playerCategory || '').toUpperCase();

  let allowedKeys: string[] =
    showcaseConfig?.categoryOverrides?.[catKey]?.length
      ? showcaseConfig.categoryOverrides[catKey]
      : showcaseConfig?.roleStats?.[roleKey]?.length
        ? showcaseConfig.roleStats[roleKey]
        : DEFAULT_ROLE_STAT_KEYS[roleKey] || DEFAULT_ROLE_STAT_KEYS.ALL_ROUNDER;

  if (!Array.isArray(allowedKeys)) {
    allowedKeys = DEFAULT_ROLE_STAT_KEYS.ALL_ROUNDER;
  }

  return allowedKeys
    .filter((k) => hasPresentValue(stats[k]))
    .map((k) => ({
      key: k,
      label: STAT_LABELS[k] || k,
      value: stats[k]
    }));
}

export function getVisibleCustomStatements(
  player: any,
  customFields: TournamentCustomFieldDef[] = [],
  context: 'SHOWCASE' | 'LIVE' = 'SHOWCASE'
): Array<{ key: string; label: string; value: string }> {
  const result: Array<{ key: string; label: string; value: string }> = [];
  const stats = player?.stats || {};

  // 1. Built-in optional player narrative statements (only if supplied non-blank)
  const narrativeFields: Array<{ key: string; label: string }> = [
    { key: 'playerIntro', label: 'Player Introduction' },
    { key: 'achievements', label: 'Career Achievements' },
    { key: 'awards', label: 'Awards & Honors' },
    { key: 'strengths', label: 'Key Strengths' },
    { key: 'specialSkills', label: 'Special Skills' },
    { key: 'experience', label: 'Experience Summary' },
    { key: 'tournamentExperience', label: 'Tournament Experience' },
    { key: 'captaincyExperience', label: 'Captaincy Experience' },
    { key: 'fieldingAchievements', label: 'Fielding Highlights' },
    { key: 'wicketkeepingExperience', label: 'Wicketkeeping Experience' },
    { key: 'preferredBattingPosition', label: 'Preferred Batting Position' },
    { key: 'preferredBowlingType', label: 'Preferred Bowling Type' },
    { key: 'auctioneerNotes', label: 'Auctioneer Announcement' },
    { key: 'additionalNotes', label: 'Additional Notes' }
  ];

  narrativeFields.forEach((nf) => {
    if (hasPresentValue(stats[nf.key])) {
      result.push({ key: nf.key, label: nf.label, value: String(stats[nf.key]) });
    }
  });

  if (hasPresentValue(player?.notes)) {
    result.push({ key: 'notes', label: 'Special Remarks', value: String(player.notes) });
  }

  // 2. Tournament-specific configurable Custom Fields
  const customData = player?.customFieldsJson || {};
  const playerCat = String(player?.playerCategory || '').toUpperCase();
  const playerRole = String(player?.role || '').toUpperCase();

  customFields.forEach((cf) => {
    if (cf.isVisible === false) return;
    if (context === 'SHOWCASE' && cf.showInShowcase === false) return;
    if (context === 'LIVE' && !cf.showInLiveAuction) return;
    if (cf.applicableCategory && cf.applicableCategory.toUpperCase() !== playerCat) return;
    if (cf.applicableRole && cf.applicableRole.toUpperCase() !== playerRole) return;

    const val = customData[cf.fieldKey];
    if (!hasPresentValue(val)) return;

    const displayVal =
      typeof val === 'boolean' ? (val ? 'Yes' : 'No') : Array.isArray(val) ? val.join(', ') : String(val);

    result.push({
      key: cf.fieldKey,
      label: cf.label,
      value: displayVal
    });
  });

  return result;
}

interface PlayerShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: any | null;
  showcaseConfig?: ShowcaseConfig | null;
  customFields?: TournamentCustomFieldDef[];
}

export function PlayerShowcaseModal({
  isOpen,
  onClose,
  player,
  showcaseConfig,
  customFields = []
}: PlayerShowcaseModalProps) {
  if (!player) return null;

  const visibleStats = getVisiblePlayerStats(player, showcaseConfig);
  const visibleStatements = getVisibleCustomStatements(player, customFields, 'SHOWCASE');
  const activePurchase = player.purchases?.[0];
  const lotNumber = player.lots?.[0]?.sequenceOrder;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={player.fullName} maxWidth="2xl">
      <div className="space-y-5">
        {/* Top Profile Identity Row */}
        <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center p-4 rounded-2xl bg-gradient-to-br from-[#650F13] via-[#4A0B0F] to-[#2D0609] text-[#FFFDF7] border-2 border-[#B77B28]/70 shadow-lg">
          <div className="w-24 h-24 rounded-2xl overflow-hidden bg-[#3B090D] border-2 border-[#F0C56C]/70 shrink-0 flex items-center justify-center">
            {player.photoUrl ? (
              <img src={player.photoUrl} alt={player.fullName} className="w-full h-full object-cover" />
            ) : (
              <span className="font-display text-3xl font-black text-[#F0C56C]">
                {player.fullName?.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27]/20 text-[#F0C56C] border border-[#F0C56C]/45 text-[10px] font-black uppercase tracking-wider">
                {player.playerCategory || 'Regular'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C]/80 text-[#FFFDF7] border border-[#F0C56C]/35 text-[10px] font-black uppercase tracking-wider">
                {String(player.role || '').replace('_', ' ')}
              </span>
              {lotNumber && (
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#FFF7E6] text-[10px] font-bold">
                  Lot #{lotNumber}
                </span>
              )}
              {player.isVerified && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#6EE7B7]">
                  <ShieldCheck className="w-3.5 h-3.5" /> Verified
                </span>
              )}
            </div>

            <h3 className="font-display text-2xl font-black tracking-wide uppercase text-[#FFFDF7]">{player.fullName}</h3>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#F4D79D]">
              {player.city && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#F0C56C]" /> {player.city}
                </span>
              )}
              {player.age && <span>Age: {player.age}</span>}
              {player.battingStyle && (
                <span>Bat: {String(player.battingStyle).replace(/_/g, ' ')}</span>
              )}
              {player.bowlingStyle && player.bowlingStyle !== 'NONE' && (
                <span>Bowl: {String(player.bowlingStyle).replace(/_/g, ' ')}</span>
              )}
              {player.previousTeam && (
                <span className="flex items-center gap-1 text-[#F0C56C]">
                  <Briefcase className="w-3.5 h-3.5 text-[#F0C56C]" /> Prev: {player.previousTeam}
                </span>
              )}
            </div>
          </div>

          <div className="text-left sm:text-right shrink-0">
            <span className="text-[10px] uppercase tracking-wider text-[#F4D79D]/80 font-bold block">
              {activePurchase ? 'Sold Price' : 'Base Price'}
            </span>
            <span className="font-display text-2xl font-black text-[#F0C56C] tabular-nums">
              ₹{Number(activePurchase ? activePurchase.purchasePrice : player.basePrice || 0).toLocaleString()}
            </span>
            {activePurchase?.team && (
              <span className="block text-[11px] font-bold text-[#6EE7B7] mt-0.5">
                {activePurchase.team.name}
              </span>
            )}
          </div>
        </div>

        {/* Role-Specific Available Statistics (Blank/Null stats hidden automatically — NEVER shown as 0) */}
        {visibleStats.length > 0 && (
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-[#6E3B1F] mb-2.5 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-[#B77B28]" />
              <span>Performance Statistics ({String(player.role || '').replace('_', ' ')})</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {visibleStats.map((s) => (
                <div
                  key={s.key}
                  className="p-3 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/45 text-center"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F] block">
                    {s.label}
                  </span>
                  <span className="font-display text-lg font-black text-[#452016] tabular-nums mt-0.5 block">
                    {String(s.value)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Statements & Tournament Showcase Fields */}
        {visibleStatements.length > 0 && (
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-[#6E3B1F] mb-2.5 flex items-center gap-1.5">
              <Quote className="w-3.5 h-3.5 text-[#8D1619]" />
              <span>Scouting Report &amp; Custom Fields</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleStatements.map((item) => (
                <div
                  key={item.key}
                  className="p-3.5 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/50"
                >
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#8D1619] block mb-1">
                    {item.label}
                  </span>
                  <p className="text-xs text-[#452016] leading-relaxed font-medium">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {visibleStats.length === 0 && visibleStatements.length === 0 && (
          <div className="p-4 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/40 text-center text-xs text-[#6E3B1F]">
            Core player profile loaded cleanly. Detailed match statistics were marked optional and omitted for this lot.
          </div>
        )}
      </div>
    </Modal>
  );
}
