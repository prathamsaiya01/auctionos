'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { REACTION_CATALOG, REACTION_MAP } from '@auctionos/shared';
import { getRoomReactionState, useReactionStore } from '@/stores/reactionStore';
import { Flame, ChevronDown, ChevronUp, Trophy, Users } from 'lucide-react';

interface ReactionLeaderboardBarProps {
  tournamentId?: string | null;
  compact?: boolean;
  className?: string;
}

export function ReactionLeaderboardBar({
  tournamentId,
  compact = false,
  className = ''
}: ReactionLeaderboardBarProps) {
  const rooms = useReactionStore((s) => s.rooms);
  const [expanded, setExpanded] = useState(false);

  const roomState = useMemo(
    () => getRoomReactionState(rooms, tournamentId),
    [rooms, tournamentId]
  );

  const top3 = roomState.leaderboard.slice(0, 3);

  const fullRanked = useMemo(() => {
    const rankMap = new Map(roomState.leaderboard.map((e) => [e.reactionId, e]));
    return REACTION_CATALOG.map((def) => {
      const stats = rankMap.get(def.id);
      return {
        def,
        count: stats?.count || 0,
        recentCount: stats?.recentCount || 0
      };
    }).sort((a, b) => b.count - a.count || b.recentCount - a.recentCount);
  }, [roomState.leaderboard]);

  if (!tournamentId) return null;

  if (roomState.isReactionsEnabled === false) {
    return (
      <div
        className={`rounded-2xl parchment-surface border border-[#B77B28]/60 px-3 py-2 text-[#452016] shadow-sm flex items-center justify-between gap-2 ${className}`}
      >
        <span className="text-[11px] font-bold text-[#6E3B1F]">
          Reactions are currently disabled by the host.
        </span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl parchment-surface border-2 border-[#B77B28]/80 px-3 py-2 text-[#452016] shadow-md ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-b from-[#8D1619] to-[#650F13] border border-[#F0C56C]/50 text-[10px] font-black uppercase tracking-wider text-[#FFF7E6] shrink-0">
            <Flame className="w-3 h-3 text-[#F0C56C]" />
            <span>
              {roomState.activeReactorsCount > 0
                ? `${roomState.activeReactorsCount} ${roomState.activeReactorsCount === 1 ? 'person' : 'people'} reacting`
                : 'Live Reactions'}
            </span>
          </span>

          {top3.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {top3.map((entry, idx) => {
                const def = REACTION_MAP[entry.reactionId];
                if (!def) return null;
                return (
                  <motion.div
                    key={def.id}
                    layout
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-[11px] font-bold shadow-xs"
                    title={`${def.name}: ${entry.count}`}
                  >
                    <span className="text-[9px] font-black text-[#8D1619]">#{idx + 1}</span>
                    <img
                      src={def.assetPath}
                      alt={def.name}
                      className="w-4 h-4 object-contain shrink-0"
                    />
                    {!compact && (
                      <span className="hidden sm:inline text-[10px] text-[#452016] font-bold truncate max-w-[90px]">
                        {def.shortLabel}
                      </span>
                    )}
                    <motion.span
                      key={entry.count}
                      initial={{ scale: 1.25, color: '#B51E22' }}
                      animate={{ scale: 1, color: '#075C4C' }}
                      transition={{ duration: 0.25 }}
                      className="font-black tabular-nums text-[#075C4C] text-[11px]"
                    >
                      {entry.count}
                    </motion.span>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <span className="text-[11px] text-[#6E3B1F] font-medium">
              Tap a sticker in chat to kick off the crowd energy!
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="px-2.5 py-1 rounded-lg bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/50 text-[10px] font-black uppercase tracking-wider text-[#FFF7E6] flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
        >
          <Trophy className="w-3 h-3 text-[#F0C56C]" />
          <span>{expanded ? 'Hide Board' : `All (${roomState.totalReactions})`}</span>
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2.5 pt-2.5 border-t border-[#B77B28]/35 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {fullRanked.map(({ def, count, recentCount }) => (
                <div
                  key={def.id}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-xl border text-[10px] ${
                    count > 0
                      ? 'bg-[#FFFDF7] border-[#B77B28] text-[#452016] shadow-xs'
                      : 'bg-[#FFF7E6]/60 border-[#B77B28]/25 text-[#8F5312]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <img
                      src={def.assetPath}
                      alt={def.name}
                      loading="lazy"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                    <span className="truncate font-bold">{def.shortLabel}</span>
                  </div>
                  <span className="font-black tabular-nums shrink-0 text-[#8D1619]">
                    {count}
                    {recentCount >= 3 ? '🔥' : ''}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
