'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { REACTION_MAP, ReactionAnimationPreset } from '@auctionos/shared';
import { useAuthStore } from '@/stores/authStore';
import {
  ActiveFloatingReaction,
  useReactionStore
} from '@/stores/reactionStore';

interface FloatingReactionsOverlayProps {
  tournamentId?: string | null;
  className?: string;
}

function buildMinimalMotionSpec(
  preset: ReactionAnimationPreset,
  driftX: number,
  reducedMotion: boolean
) {
  const sway = Math.max(-18, Math.min(18, driftX * 0.45));

  if (reducedMotion) {
    return {
      initial: { opacity: 0, y: 8, scale: 0.92 },
      animate: { opacity: [0, 0.95, 0.9, 0], y: -56, scale: 1 },
      transition: { duration: 1.5, ease: 'easeOut' as const }
    };
  }

  switch (preset) {
    case 'falling-money':
      return {
        initial: { opacity: 0, y: -90, x: 0, scale: 0.8 },
        animate: {
          opacity: [0, 0.95, 0.95, 0],
          y: [-90, -45, 5, 40],
          x: [0, sway * 0.5, -sway * 0.4, sway * 0.3],
          scale: [0.8, 1.04, 1, 0.9],
          rotate: [-4, 4, -3, 0]
        },
        transition: { duration: 2.0, ease: 'easeInOut' as const }
      };

    case 'launch-up':
    case 'fire-trail':
    case 'bat-impact':
      return {
        initial: { opacity: 0, y: 14, x: -6, scale: 0.78 },
        animate: {
          opacity: [0, 0.95, 0.92, 0],
          y: [14, -45, -120, -195],
          x: [-6, sway * 0.35, sway * 0.75, sway],
          scale: [0.78, 1.06, 1, 0.88],
          rotate: [-4, 2, 5, 6]
        },
        transition: { duration: 1.9, ease: 'easeOut' as const }
      };

    case 'heart-burst':
    case 'bounce-sparkle':
    case 'bouncing-face':
    case 'cheering-hands':
      return {
        initial: { opacity: 0, y: 10, scale: 0.78 },
        animate: {
          opacity: [0, 0.95, 0.92, 0],
          y: [10, -42, -108, -175],
          x: [0, sway * 0.45, -sway * 0.3, sway * 0.5],
          scale: [0.78, 1.08, 0.98, 0.88],
          rotate: [-3, 3, -2, 0]
        },
        transition: { duration: 1.95, ease: 'easeOut' as const }
      };

    default:
      return {
        initial: { opacity: 0, y: 12, scale: 0.8 },
        animate: {
          opacity: [0, 0.95, 0.9, 0],
          y: [12, -40, -105, -170],
          x: [0, sway * 0.35, sway * 0.65, sway],
          scale: [0.8, 1.05, 1, 0.88],
          rotate: [-2, 2, 0]
        },
        transition: { duration: 1.9, ease: 'easeOut' as const }
      };
  }
}

function SubtleGlowAccent({ accentColor }: { accentColor: string }) {
  return (
    <motion.span
      initial={{ opacity: 0.55, scale: 0.75 }}
      animate={{ opacity: [0.55, 0.2, 0], scale: [0.75, 1.35, 1.55] }}
      transition={{ duration: 0.9, ease: 'easeOut' }}
      className="absolute inset-0 rounded-full pointer-events-none"
      style={{
        background: `radial-gradient(circle, ${accentColor}38 0%, transparent 70%)`
      }}
    />
  );
}

function FloatingReactionItem({
  item,
  reducedMotion,
  onDone
}: {
  item: ActiveFloatingReaction;
  reducedMotion: boolean;
  onDone: (id: string) => void;
}) {
  const def = REACTION_MAP[item.reactionId];
  useEffect(() => {
    const t = setTimeout(() => onDone(item.id), 2300);
    return () => clearTimeout(t);
  }, [item.id, onDone]);

  if (!def) return null;

  const spec = buildMinimalMotionSpec(def.animation, item.driftX, reducedMotion);

  return (
    <motion.div
      initial={spec.initial}
      animate={spec.animate}
      transition={spec.transition}
      onAnimationComplete={() => onDone(item.id)}
      style={{ left: `${item.startXPercent}%`, bottom: '12%' }}
      className="absolute -translate-x-1/2 flex flex-col items-center pointer-events-none select-none will-change-transform"
    >
      <div className="relative w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center">
        {!reducedMotion && <SubtleGlowAccent accentColor={def.accentColor} />}
        <img
          src={def.assetPath}
          alt={def.name}
          loading="lazy"
          decoding="async"
          className="w-8 h-8 sm:w-9 sm:h-9 object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.4)] relative z-10"
        />
      </div>

      {item.dialoguePhrase && (
        <span className="mt-0.5 px-2 py-0.5 rounded-full bg-[#FFFDF7]/95 text-[#452016] font-bold text-[8px] sm:text-[9px] tracking-wide uppercase shadow-sm border border-[#B77B28]/50 whitespace-nowrap">
          {item.dialoguePhrase}
        </span>
      )}

      <span className="mt-0.5 px-1.5 py-0.5 rounded-full bg-[#3B090D]/75 border border-[#D99A27]/35 text-[8px] font-semibold text-[#FFF7E6]/95 shadow-xs backdrop-blur-xs whitespace-nowrap max-w-[110px] truncate">
        {item.displayName}
      </span>
    </motion.div>
  );
}

export function FloatingReactionsOverlay({
  tournamentId,
  className = ''
}: FloatingReactionsOverlayProps) {
  const token = useAuthStore((s) => s.token);
  const attachSocketListeners = useReactionStore((s) => s.attachSocketListeners);
  const rooms = useReactionStore((s) => s.rooms);
  const floating = useReactionStore((s) => s.floating);
  const removeFloating = useReactionStore((s) => s.removeFloating);
  const [reducedMotion, setReducedMotion] = useState(false);

  const reactionsEnabled = tournamentId ? (rooms[tournamentId]?.isReactionsEnabled ?? true) : true;

  useEffect(() => {
    attachSocketListeners(token || undefined);
  }, [attachSocketListeners, token]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const roomFloating =
    tournamentId && reactionsEnabled
      ? floating.filter((f) => f.roomId === tournamentId)
      : [];

  if (!reactionsEnabled) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-y-0 right-2 w-44 sm:w-64 pointer-events-none z-40 overflow-hidden ${className}`}
    >
      <AnimatePresence>
        {roomFloating.map((item) => (
          <FloatingReactionItem
            key={item.id}
            item={item}
            reducedMotion={reducedMotion}
            onDone={removeFloating}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
