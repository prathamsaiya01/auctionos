'use client';

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DIALOGUE_VARIATIONS,
  REACTION_CATALOG,
  REACTION_CATEGORY_META,
  REACTION_MAP,
  ReactionCategory
} from '@auctionos/shared';
import { getRoomReactionState, useReactionStore } from '@/stores/reactionStore';
import { SmilePlus, Flame, Volume2, VolumeX, X, Sparkles } from 'lucide-react';

interface ReactionSelectorProps {
  tournamentId: string;
  onReact: (reactionId: string, dialogueId?: string, dialoguePhrase?: string) => void;
  disabled?: boolean;
}

type SelectorTab = ReactionCategory | 'DIALOGUES';

export function ReactionSelector({
  tournamentId,
  onReact,
  disabled = false
}: ReactionSelectorProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SelectorTab>('CLASSIC');
  const rooms = useReactionStore((s) => s.rooms);
  const soundEnabled = useReactionStore((s) => s.soundEnabled);
  const setSoundEnabled = useReactionStore((s) => s.setSoundEnabled);
  const reactionError = useReactionStore((s) => s.lastError);
  const clearError = useReactionStore((s) => s.clearError);

  const roomState = useMemo(
    () => getRoomReactionState(rooms, tournamentId),
    [rooms, tournamentId]
  );

  const categoryReactions = useMemo(() => {
    if (activeTab === 'DIALOGUES') return [];
    return REACTION_CATALOG.filter((r) => r.category === activeTab);
  }, [activeTab]);

  const handleTrigger = (reactionId: string, dialogueId?: string, dialoguePhrase?: string) => {
    clearError();
    onReact(reactionId, dialogueId, dialoguePhrase);
  };

  return (
    <div className="shrink-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-label="Open live reactions and stickers"
        title="Send Animated Reaction / Sticker"
        className={`px-2.5 py-2 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 ${
          open
            ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.5)]'
            : 'bg-[#081d46] hover:bg-[#0d2a63] text-amber-300 border-blue-500/35'
        }`}
      >
        <SmilePlus className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">React</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="absolute bottom-full left-1.5 right-1.5 sm:left-2 sm:right-auto sm:w-[400px] sm:max-w-[calc(100%-1rem)] mb-2 z-50 rounded-2xl bg-[#071836]/98 border border-blue-400/45 shadow-[0_20px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl p-3 text-white space-y-2.5"
          >
            {/* Header + Sound Toggle */}
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span className="text-[11px] font-black uppercase tracking-wider text-white">
                  Live Stadium Stickers (24)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSoundEnabled(!soundEnabled)}
                  title={soundEnabled ? 'Mute reaction SFX' : 'Enable optional reaction SFX'}
                  className={`p-1 rounded-lg border text-[10px] cursor-pointer ${
                    soundEnabled
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close reactions panel"
                  className="p-1 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Subtle Trending Strip */}
            {roomState.trending.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-orange-400 shrink-0">
                  <Flame className="w-3 h-3" />
                  <span>Trending</span>
                </span>
                {roomState.trending.map((t) => {
                  const def = REACTION_MAP[t.reactionId];
                  if (!def) return null;
                  return (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => handleTrigger(def.id)}
                      className="px-2 py-0.5 rounded-full bg-orange-500/15 hover:bg-orange-500/30 border border-orange-400/35 text-[10px] font-bold text-amber-100 flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <img src={def.assetPath} alt={def.name} className="w-4 h-4 object-contain" />
                      <span>{def.shortLabel}</span>
                      <span className="text-amber-300 font-black tabular-nums">{t.count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Category Tabs (Horizontal scroll on mobile) */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
              {REACTION_CATEGORY_META.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setActiveTab(cat.key)}
                  className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                    activeTab === cat.key
                      ? 'bg-[#1677FF] text-white shadow'
                      : 'bg-[#041024] text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {cat.badgeEmoji} {cat.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setActiveTab('DIALOGUES')}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  activeTab === 'DIALOGUES'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow'
                    : 'bg-[#041024] text-amber-300 hover:bg-white/10'
                }`}
              >
                💬 Dialogues
              </button>
            </div>

            {reactionError && (
              <div className="px-2.5 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-[10px] font-bold text-rose-200">
                {reactionError}
              </div>
            )}

            {/* Reactions Grid or Desi Dialogues */}
            {activeTab !== 'DIALOGUES' ? (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-56 overflow-y-auto p-0.5">
                {categoryReactions.map((r) => {
                  const count = roomState.counts[r.id] || 0;
                  return (
                    <motion.button
                      key={r.id}
                      type="button"
                      whileHover={{ scale: 1.08, y: -2 }}
                      whileTap={{ scale: 0.88 }}
                      onClick={() => handleTrigger(r.id)}
                      title={`${r.name} (${r.emoji})`}
                      className="group p-2 rounded-xl bg-[#041024]/90 hover:bg-[#0d2758] border border-blue-500/20 hover:border-amber-400/60 flex flex-col items-center justify-between gap-1 cursor-pointer relative transition-colors"
                    >
                      <img
                        src={r.assetPath}
                        alt={r.name}
                        loading="lazy"
                        className="w-10 h-10 object-contain drop-shadow group-hover:scale-105 transition-transform"
                      />
                      <span className="text-[9px] font-black text-slate-200 leading-tight text-center line-clamp-1">
                        {r.shortLabel}
                      </span>
                      {count > 0 && (
                        <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[8px] font-black tabular-nums shadow">
                          {count}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto p-0.5">
                {DIALOGUE_VARIATIONS.map((dlg) => {
                  const linked = REACTION_MAP[dlg.linkedReactionId];
                  return (
                    <motion.button
                      key={dlg.id}
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.94 }}
                      onClick={() => handleTrigger(dlg.linkedReactionId, dlg.id, dlg.phrase)}
                      className={`p-2 rounded-xl bg-gradient-to-r ${dlg.badgeGradient} ${dlg.textColor} font-black text-[10px] uppercase tracking-wide flex items-center gap-1.5 shadow cursor-pointer text-left`}
                    >
                      {linked && (
                        <img
                          src={linked.assetPath}
                          alt={dlg.phrase}
                          loading="lazy"
                          className="w-5 h-5 object-contain shrink-0"
                        />
                      )}
                      <span className="truncate">{dlg.phrase}</span>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
