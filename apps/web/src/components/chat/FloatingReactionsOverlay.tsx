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

function buildMotionSpec(preset: ReactionAnimationPreset, driftX: number, reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      initial: { opacity: 0, y: 12, scale: 0.9 },
      animate: { opacity: [0, 1, 1, 0], y: -70, scale: 1 },
      transition: { duration: 1.8, ease: 'easeOut' as const }
    };
  }

  switch (preset) {
    case 'launch-up':
      return {
        initial: { opacity: 0, y: 30, x: -16, scale: 0.5, rotate: -10 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          y: [30, -30, -140, -290, -390],
          x: [-16, 0, driftX * 0.4, driftX * 0.9, driftX * 1.4],
          scale: [0.5, 1.2, 1.1, 1.05, 0.78],
          rotate: [-10, -4, 4, 8, 12]
        },
        transition: { duration: 2.5, ease: 'easeOut' as const }
      };

    case 'falling-money':
      return {
        initial: { opacity: 0, y: -220, x: 0, scale: 0.65, rotate: -18 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          y: [-220, -140, -50, 20, 75],
          x: [0, driftX * 0.6, -driftX * 0.5, driftX * 0.7, 0],
          scale: [0.65, 1.15, 1.05, 1.0, 0.82],
          rotate: [-18, 14, -12, 16, -8]
        },
        transition: { duration: 2.8, ease: 'easeInOut' as const }
      };

    case 'dramatic-shake':
    case 'scale-shake':
    case 'facepalm-shake':
      return {
        initial: { opacity: 0, y: 0, scale: 0.4 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          scale: [0.4, 1.32, 1.12, 1.18, 0.8],
          x: [0, -14, 14, -12, 12, -8, driftX * 0.5],
          y: [0, -40, -100, -165, -240],
          rotate: [0, -10, 10, -8, 8, 0]
        },
        transition: { duration: 2.6, ease: 'easeOut' as const }
      };

    case 'bomb-boom':
    case 'flame-explosion':
    case 'confetti-boom':
    case 'trophy-confetti':
      return {
        initial: { opacity: 0, y: 10, scale: 0.35 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          scale: [0.35, 1.45, 1.08, 1.24, 0.85],
          x: [0, driftX * 0.3, driftX * 0.7, driftX],
          y: [10, -55, -135, -230, -320],
          rotate: [0, -8, 6, -4, 0]
        },
        transition: { duration: 2.65, ease: 'easeOut' as const }
      };

    case 'fire-trail':
    case 'bat-impact':
      return {
        initial: { opacity: 0, y: 20, x: -30, scale: 0.5, rotate: -22 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          y: [20, -65, -180, -290, -365],
          x: [-30, 10, 55 + driftX * 0.5, 95 + driftX],
          scale: [0.5, 1.28, 1.14, 1.02, 0.75],
          rotate: [-22, 8, 18, 28, 36]
        },
        transition: { duration: 2.5, ease: 'easeOut' as const }
      };

    case 'coin-spin':
    case 'diamond-sparkle':
    case 'crown-sparkle':
      return {
        initial: { opacity: 0, y: 15, scale: 0.45, rotateY: 0 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          scale: [0.45, 1.22, 1.06, 1.14, 0.84],
          rotateY: [0, 360, 720],
          y: [15, -55, -145, -225, -310],
          x: [0, driftX * 0.4, driftX * 0.8, driftX]
        },
        transition: { duration: 2.7, ease: 'easeOut' as const }
      };

    case 'heart-burst':
    case 'bounce-sparkle':
    case 'bouncing-face':
    case 'cheering-hands':
      return {
        initial: { opacity: 0, y: 12, scale: 0.5 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          scale: [0.5, 1.3, 0.96, 1.2, 0.82],
          y: [12, -52, -110, -210, -315],
          x: [0, driftX * 0.5, -driftX * 0.35, driftX * 0.75, driftX],
          rotate: [-6, 8, -8, 6, 0]
        },
        transition: { duration: 2.6, ease: 'easeOut' as const }
      };

    case 'lightning-strike':
    case 'stop-pop':
    case 'comic-pop':
    case 'eye-pop':
    case 'rising-arrows':
    case 'pop-float':
    default:
      return {
        initial: { opacity: 0, y: 16, scale: 0.4 },
        animate: {
          opacity: [0, 1, 1, 1, 0],
          scale: [0.4, 1.28, 1.04, 1.1, 0.8],
          y: [16, -48, -130, -225, -310],
          x: [0, driftX * 0.4, driftX * 0.8, driftX],
          rotate: [-5, 5, -3, 2, 0]
        },
        transition: { duration: 2.55, ease: 'easeOut' as const }
      };
  }
}

function ReactionParticleBurst({
  preset,
  accentColor
}: {
  preset: ReactionAnimationPreset;
  accentColor: string;
}) {
  const particleSymbol =
    preset === 'falling-money' || preset === 'coin-spin'
      ? '₹'
      : preset === 'heart-burst'
        ? '♥'
        : preset === 'lightning-strike'
          ? '⚡'
          : '✦';

  const count =
    preset === 'confetti-boom' || preset === 'trophy-confetti' || preset === 'falling-money'
      ? 5
      : 3;

  return (
    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
      {Array.from({ length: count }).map((_, idx) => {
        const angle = ((idx * 360) / count) * (Math.PI / 180);
        const radius = 34 + (idx % 2) * 14;
        const tx = Math.cos(angle) * radius;
        const ty = Math.sin(angle) * radius;

        return (
          <motion.span
            key={idx}
            initial={{ opacity: 0.95, scale: 0.4, x: 0, y: 0 }}
            animate={{
              opacity: [0.95, 1, 0],
              scale: [0.4, 1.15, 0.6],
              x: tx,
              y: preset === 'falling-money' ? Math.abs(ty) + 18 : ty
            }}
            transition={{ duration: 1.4, delay: idx * 0.06, ease: 'easeOut' }}
            className="absolute text-xs font-black drop-shadow"
            style={{
              color:
                idx % 2 === 0
                  ? accentColor
                  : idx % 3 === 0
                    ? '#38BDF8'
                    : '#FACC15'
            }}
          >
            {particleSymbol}
          </motion.span>
        );
      })}
    </div>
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
    const t = setTimeout(() => onDone(item.id), 3100);
    return () => clearTimeout(t);
  }, [item.id, onDone]);

  if (!def) return null;

  const spec = buildMotionSpec(def.animation, item.driftX, reducedMotion);

  return (
    <motion.div
      initial={spec.initial}
      animate={spec.animate}
      transition={spec.transition}
      onAnimationComplete={() => onDone(item.id)}
      style={{ left: `${item.startXPercent}%`, bottom: '18%' }}
      className="absolute -translate-x-1/2 flex flex-col items-center pointer-events-none select-none will-change-transform"
    >
      <div className="relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
        {!reducedMotion && (
          <ReactionParticleBurst preset={def.animation} accentColor={def.accentColor} />
        )}
        <img
          src={def.assetPath}
          alt={def.name}
          loading="lazy"
          decoding="async"
          className="w-12 h-12 sm:w-14 sm:h-14 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] relative z-10"
        />
      </div>

      {item.dialoguePhrase && (
        <span className="mt-0.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#F0C56C] to-[#D99A27] text-[#452016] font-black text-[9px] sm:text-[10px] tracking-wider uppercase shadow-lg border border-[#FFF7E6]/70 whitespace-nowrap">
          {item.dialoguePhrase}
        </span>
      )}

      <span className="mt-0.5 px-2 py-0.5 rounded-full bg-[#3B090D]/90 border border-[#D99A27]/50 text-[9px] font-black text-[#FFF7E6] shadow backdrop-blur-xs whitespace-nowrap max-w-[130px] truncate">
        {item.displayName}
        {item.senderRole === 'HOST'
          ? ' · Host'
          : item.senderRole === 'OWNER'
            ? ' · Owner'
            : ''}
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
      className={`fixed inset-y-0 right-0 w-full sm:w-[440px] lg:w-[500px] pointer-events-none z-40 overflow-hidden ${className}`}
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
