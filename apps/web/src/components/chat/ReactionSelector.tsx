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
import { SmilePlus, Volume2, VolumeX, X, Sparkles } from 'lucide-react';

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
        title="Send Reaction"
        className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 ${
          open
            ? 'bg-[#8D1619] text-[#FFF7E6] border-[#B77B28] shadow-sm'
            : 'bg-[#FFFDF7] hover:bg-[#FFF7E6] text-[#8D1619] border-[#B77B28]/60'
        }`}
      >
        <SmilePlus className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">React</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="absolute bottom-full left-1.5 right-1.5 sm:left-2 sm:right-auto sm:w-[330px] sm:max-w-[calc(100%-1rem)] mb-2 z-50 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/80 shadow-[0_14px_38px_rgba(45,10,12,0.22)] p-2.5 text-[#452016] space-y-2"
          >
            {/* Compact Header + Sound Toggle */}
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#B77B28]/25">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#B77B28]" />
                <span className="text-[11px] font-black uppercase tracking-wider text-[#452016]">
                  Reactions
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSoundEnabled(!soundEnabled)}
                  title={soundEnabled ? 'Mute reaction SFX' : 'Enable reaction SFX'}
                  className={`p-1 rounded-lg border text-[10px] cursor-pointer transition-colors ${
                    soundEnabled
                      ? 'bg-[#075C4C]/12 border-[#075C4C]/35 text-[#075C4C]'
                      : 'bg-[#FFF7E6] border-[#B77B28]/35 text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close reactions panel"
                  className="p-1 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/35 hover:bg-[#F4D79D]/50 text-[#6E3B1F] hover:text-[#452016] cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Minimal Trending Strip */}
            {roomState.trending.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#8F5312] shrink-0 mr-0.5">
                  Top:
                </span>
                {roomState.trending.map((t) => {
                  const def = REACTION_MAP[t.reactionId];
                  if (!def) return null;
                  return (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => handleTrigger(def.id)}
                      className="px-1.5 py-0.5 rounded-full bg-[#FFF7E6] hover:bg-[#F4D79D]/50 border border-[#B77B28]/35 text-[10px] font-semibold text-[#452016] flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                    >
                      <img src={def.assetPath} alt={def.name} className="w-3.5 h-3.5 object-contain" />
                      <span className="text-[#8D1619] font-black tabular-nums text-[9px]">{t.count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Minimal Category Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {REACTION_CATEGORY_META.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setActiveTab(cat.key)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeTab === cat.key
                      ? 'bg-[#8D1619] text-[#FFF7E6] shadow-2xs'
                      : 'bg-[#FFF7E6] text-[#6E3B1F] border border-[#B77B28]/25 hover:bg-[#F4D79D]/40 hover:text-[#452016]'
                  }`}
                >
                  {cat.badgeEmoji} {cat.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setActiveTab('DIALOGUES')}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  activeTab === 'DIALOGUES'
                    ? 'bg-[#8D1619] text-[#FFF7E6] shadow-2xs'
                    : 'bg-[#FFF7E6] text-[#6E3B1F] border border-[#B77B28]/25 hover:bg-[#F4D79D]/40 hover:text-[#452016]'
                }`}
              >
                💬 Phrases
              </button>
            </div>

            {reactionError && (
              <div className="px-2 py-1 rounded-lg bg-[#B51E22]/10 border border-[#B51E22]/35 text-[10px] font-bold text-[#8D1619]">
                {reactionError}
              </div>
            )}

            {/* Compact Icon Grid or Clean Phrases */}
            {activeTab !== 'DIALOGUES' ? (
              <div className="grid grid-cols-6 gap-1 max-h-44 overflow-y-auto p-0.5">
                {categoryReactions.map((r) => {
                  const count = roomState.counts[r.id] || 0;
                  return (
                    <motion.button
                      key={r.id}
                      type="button"
                      whileHover={{ scale: 1.07 }}
                      whileTap={{ scale: 0.9 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      onClick={() => handleTrigger(r.id)}
                      title={r.name}
                      className="group py-1.5 px-1 rounded-xl bg-[#FFF7E6]/75 hover:bg-[#F4D79D]/55 border border-[#B77B28]/20 hover:border-[#B77B28]/70 flex flex-col items-center justify-center gap-0.5 cursor-pointer relative transition-colors"
                    >
                      <img
                        src={r.assetPath}
                        alt={r.name}
                        loading="lazy"
                        className="w-7 h-7 object-contain transition-transform duration-150 group-hover:scale-105"
                      />
                      <span className="text-[8px] font-bold text-[#6E3B1F] leading-none text-center truncate w-full">
                        {r.shortLabel}
                      </span>
                      {count > 0 && (
                        <span className="absolute -top-1 -right-1 px-1 rounded-full bg-[#8D1619] text-[#FFF7E6] text-[8px] font-black tabular-nums leading-tight shadow-2xs">
                          {count}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto p-0.5">
                {DIALOGUE_VARIATIONS.map((dlg) => {
                  const linked = REACTION_MAP[dlg.linkedReactionId];
                  return (
                    <motion.button
                      key={dlg.id}
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => handleTrigger(dlg.linkedReactionId, dlg.id, dlg.phrase)}
                      className="px-2 py-1.5 rounded-xl bg-[#FFF7E6] hover:bg-[#F4D79D]/55 border border-[#B77B28]/35 text-[#452016] font-bold text-[10px] flex items-center gap-1.5 cursor-pointer text-left transition-colors"
                    >
                      {linked && (
                        <img
                          src={linked.assetPath}
                          alt={dlg.phrase}
                          loading="lazy"
                          className="w-4 h-4 object-contain shrink-0"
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
