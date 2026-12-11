'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Crown, Sparkles, CheckCircle2, X, Play, FastForward } from 'lucide-react';
import { MarqueeSelectionOrderDto } from '@auctionos/shared';
import { TeamShield } from '@/components/ui/TeamShield';

interface RandomOrderCeremonyModalProps {
  isOpen: boolean;
  categoryLabel: string;
  tournamentName: string;
  selectionOrder: MarqueeSelectionOrderDto[];
  ceremonyBgImageUrl?: string | null;
  isHost?: boolean;
  canStartSelection?: boolean;
  onStartSelection?: () => void;
  onClose: () => void;
}

export function RandomOrderCeremonyModal({
  isOpen,
  categoryLabel,
  tournamentName,
  selectionOrder,
  ceremonyBgImageUrl,
  isHost = false,
  canStartSelection = false,
  onStartSelection,
  onClose
}: RandomOrderCeremonyModalProps) {
  const [revealedCount, setRevealedCount] = useState(0);
  const [shufflingName, setShufflingName] = useState('');
  const [isAnimating, setIsAnimating] = useState(false);

  const sortedOrder = useMemo(
    () => [...selectionOrder].sort((a, b) => a.position - b.position),
    [selectionOrder]
  );

  useEffect(() => {
    if (!isOpen || sortedOrder.length === 0) {
      setRevealedCount(0);
      setIsAnimating(false);
      return;
    }

    setRevealedCount(0);
    setIsAnimating(true);

    const names = sortedOrder.map((o) => o.team.name);
    let shuffleIdx = 0;
    const shuffleInterval = setInterval(() => {
      setShufflingName(names[shuffleIdx % names.length] || '');
      shuffleIdx++;
    }, 75);

    const stepMs = sortedOrder.length > 6 ? 550 : 750;
    const timers: ReturnType<typeof setTimeout>[] = [];

    sortedOrder.forEach((_, idx) => {
      const t = setTimeout(() => {
        setRevealedCount(idx + 1);
        if (idx === sortedOrder.length - 1) {
          clearInterval(shuffleInterval);
          setIsAnimating(false);
        }
      }, 900 + idx * stepMs);
      timers.push(t);
    });

    return () => {
      clearInterval(shuffleInterval);
      timers.forEach(clearTimeout);
    };
  }, [isOpen, sortedOrder]);

  if (!isOpen) return null;

  const isComplete = revealedCount >= sortedOrder.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#140204]/95 backdrop-blur-md overflow-y-auto">
      {ceremonyBgImageUrl && (
        <img
          src={ceremonyBgImageUrl}
          alt="Ceremony Backdrop"
          className="fixed inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
        />
      )}

      <div className="relative z-10 w-full max-w-4xl rounded-3xl border-2 border-[#D99A27] bg-gradient-to-b from-[#4E0A0E] via-[#34070A] to-[#1E0305] shadow-[0_24px_80px_rgba(0,0,0,0.85)] p-5 sm:p-8 space-y-6 my-auto">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close draw ceremony"
          className="absolute right-4 top-4 p-2 rounded-xl bg-[#240406] border border-[#B77B28]/60 text-[#F4D79D] hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Official Ceremony Header */}
        <div className="text-center space-y-2 pt-1">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/60 text-[11px] font-black uppercase tracking-[0.2em] text-[#FFF7E6]">
            <Crown className="w-3.5 h-3.5 text-[#F0C56C]" />
            <span>{tournamentName} • {categoryLabel}</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black font-display uppercase tracking-wider text-[#FFF7E6]">
            MYSTERY MARQUEE PLAYER DRAFT
          </h2>
          <p className="text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-[#F0C56C]">
            RANDOM SELECTION ORDER
          </p>
        </div>

        {/* Slot-Machine Shuffler Window */}
        <AnimatePresence mode="wait">
          {!isComplete ? (
            <motion.div
              key="shuffling"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="rounded-2xl border-2 border-[#F0C56C] bg-[#1C0406]/90 p-4 sm:p-6 text-center shadow-inner"
            >
              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F4D79D]/80 block mb-1.5">
                Drawing Position #{Math.min(revealedCount + 1, sortedOrder.length)} of {sortedOrder.length}
              </span>
              <div className="text-xl sm:text-3xl font-black font-display uppercase tracking-wide text-[#F0C56C] min-h-[2.5rem] flex items-center justify-center gap-2">
                <Sparkles className="w-5 h-5 text-[#D99A27] animate-spin" />
                <span>{shufflingName || 'Shuffling Franchises...'}</span>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="complete"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-emerald-400/50 bg-[#075C4C]/35 p-3.5 text-center flex items-center justify-center gap-2 text-emerald-200 text-xs sm:text-sm font-black uppercase tracking-wider"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              <span>Official {categoryLabel} Selection Order Locked &amp; Synchronized</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Selection Order Board */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[48vh] overflow-y-auto pr-1">
          {sortedOrder.map((entry, idx) => {
            const isSlotRevealed = idx < revealedCount;
            return (
              <motion.div
                key={entry.id}
                initial={false}
                animate={
                  isSlotRevealed
                    ? { opacity: 1, scale: 1, borderColor: 'rgba(240,197,108,0.8)' }
                    : { opacity: 0.35, scale: 0.98, borderColor: 'rgba(183,123,40,0.3)' }
                }
                transition={{ duration: 0.35 }}
                className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${
                  isSlotRevealed
                    ? 'bg-gradient-to-r from-[#560D12] to-[#3B090D] shadow-md'
                    : 'bg-[#220406]/70'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-black font-mono text-sm shrink-0 border ${
                      isSlotRevealed
                        ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#3B090D] border-[#FFF7E6]'
                        : 'bg-[#2A0609] text-[#B77B28] border-[#B77B28]/40'
                    }`}
                  >
                    #{entry.position}
                  </div>
                  {isSlotRevealed ? (
                    <div className="flex items-center gap-2.5 min-w-0">
                      {entry.team.logoUrl ? (
                        <img
                          src={entry.team.logoUrl}
                          alt={entry.team.name}
                          className="w-8 h-8 object-contain rounded-lg bg-white/10 p-0.5 shrink-0"
                        />
                      ) : (
                        <TeamShield
                          abbreviation={entry.team.abbreviation}
                          color={entry.team.color}
                          size="sm"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-black text-[#FFF7E6] truncate uppercase font-display">
                          {entry.team.name}
                        </p>
                        <span className="text-[10px] font-mono font-bold text-[#F0C56C]">
                          {entry.team.abbreviation}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs font-bold uppercase tracking-wider text-[#F4D79D]/45">
                      Pending Draw...
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#B77B28]/35">
          {isAnimating ? (
            <button
              type="button"
              onClick={() => {
                setRevealedCount(sortedOrder.length);
                setIsAnimating(false);
              }}
              className="px-4 py-2 rounded-xl bg-[#2A0609] border border-[#B77B28]/60 text-xs font-black uppercase text-[#F4D79D] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>Reveal Full Board Now</span>
            </button>
          ) : (
            <span className="text-xs font-semibold text-[#F4D79D]">
              Persisted on server — refreshing keeps this exact official order.
            </span>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {isHost && canStartSelection && onStartSelection && (
              <button
                type="button"
                onClick={() => {
                  onStartSelection();
                  onClose();
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#0A7A65] to-[#075C4C] border border-[#F0C56C] text-xs font-black uppercase tracking-wider text-[#FFF7E6] hover:brightness-110 flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Card Selection</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#D99A27] to-[#B77B28] text-[#3B090D] text-xs font-black uppercase tracking-wider cursor-pointer hover:brightness-110"
            >
              {isComplete ? 'Continue to Draft Board' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
