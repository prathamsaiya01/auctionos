'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Trophy, Sparkles, X, CheckCircle2, Info } from 'lucide-react';
import { TeamShield } from './TeamShield';

export interface SoldCelebrationData {
  purchaseId: string;
  lotId: string;
  lotNumber?: number | null;
  playerName: string;
  playerRole?: string | null;
  playerPhotoUrl?: string | null;
  finalPrice: number;
  winningTeamId: string;
  winningTeamName: string;
  winningTeamAbbr: string;
  winningTeamColor?: string | null;
  soldAt?: string;
}

interface SoldCelebrationOverlayProps {
  sale: SoldCelebrationData | null;
  variant?: 'broadcast' | 'owner-win' | 'owner-info';
  onDismiss?: () => void;
}

class SoldCelebrationErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(err: unknown) {
    console.error('[SoldCelebrationOverlay] UI fallback activated:', err);
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const GOLD_PARTICLES = [
  { x: -135, y: -95, delay: 0.12, size: 7 },
  { x: 140, y: -85, delay: 0.18, size: 6 },
  { x: -165, y: 18, delay: 0.24, size: 5 },
  { x: 170, y: 24, delay: 0.2, size: 7 },
  { x: -105, y: 115, delay: 0.28, size: 5 },
  { x: 110, y: 108, delay: 0.16, size: 6 },
  { x: 0, y: -145, delay: 0.1, size: 8 },
  { x: -65, y: -130, delay: 0.22, size: 4 },
  { x: 75, y: -125, delay: 0.26, size: 4 }
];

function SoldCelebrationContent({
  sale,
  variant = 'broadcast',
  onDismiss
}: SoldCelebrationOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const [emblemError, setEmblemError] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  if (!sale) return null;

  // Compact informative notice for non-winning franchise owners
  if (variant === 'owner-info') {
    return (
      <motion.div
        key={`owner-info-${sale.purchaseId}`}
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.97 }}
        transition={{ duration: prefersReducedMotion ? 0.15 : 0.35, ease: 'easeOut' }}
        role="status"
        aria-live="polite"
        className="fixed top-20 right-4 left-4 sm:left-auto sm:w-[410px] z-50 pointer-events-auto"
      >
        <div className="relative overflow-hidden rounded-2xl bg-[#07193c]/95 backdrop-blur-xl border border-amber-400/40 shadow-[0_18px_45px_rgba(2,8,23,0.75)] p-3.5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 shrink-0 flex items-center justify-center relative">
              {!emblemError ? (
                <img
                  src="/images/auctionos-sold-emblem.png"
                  alt="AuctionOS Official Sold Gavel"
                  onError={() => setEmblemError(true)}
                  className="w-12 h-12 object-contain drop-shadow-[0_0_14px_rgba(251,191,36,0.45)]"
                />
              ) : (
                <Trophy className="w-7 h-7 text-amber-400" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                <Info className="w-3 h-3 shrink-0" />
                <span>Lot Sold Update</span>
                {sale.lotNumber ? <span className="text-slate-400">· #{sale.lotNumber}</span> : null}
              </div>
              <p className="text-sm font-black text-white truncate mt-0.5">{sale.playerName}</p>
              <div className="flex items-center gap-2 mt-1">
                <TeamShield
                  abbreviation={sale.winningTeamAbbr}
                  name={sale.winningTeamName}
                  color={sale.winningTeamColor}
                  size="sm"
                />
                <span className="text-xs font-bold text-slate-200 truncate">
                  {sale.winningTeamName}
                </span>
                <span className="ml-auto text-sm font-black text-emerald-400 tabular-nums shrink-0">
                  ₹{Number(sale.finalPrice).toLocaleString()}
                </span>
              </div>
            </div>

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss sold update"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  const isOwnerWin = variant === 'owner-win';
  const teamAccent = sale.winningTeamColor || '#F59E0B';

  return (
    <motion.div
      key={`celebration-${sale.purchaseId}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.15 : 0.35 }}
      role="dialog"
      aria-modal="true"
      aria-label={`${sale.playerName} sold to ${sale.winningTeamName}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#020817]/88 backdrop-blur-lg overflow-hidden"
    >
      {/* Stadium Radial Glow Backdrop (no hard rectangular emblem box) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isOwnerWin
            ? 'radial-gradient(circle at 50% 38%, rgba(251, 191, 36, 0.22), rgba(16, 185, 129, 0.12) 32%, rgba(2, 8, 23, 0.92) 72%)'
            : 'radial-gradient(circle at 50% 38%, rgba(251, 191, 36, 0.26), rgba(212, 0, 38, 0.14) 34%, rgba(2, 8, 23, 0.94) 74%)'
        }}
      />

      {/* Restrained Gold Broadcast Particles */}
      {!prefersReducedMotion && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {GOLD_PARTICLES.map((p, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
              animate={{
                opacity: [0, 0.95, 0],
                x: p.x * (isOwnerWin ? 0.85 : 1.2),
                y: p.y * (isOwnerWin ? 0.85 : 1.15),
                scale: [0.4, 1.15, 0.6]
              }}
              transition={{ duration: 1.5, delay: p.delay, ease: 'easeOut' }}
              className="absolute rounded-full bg-gradient-to-br from-yellow-200 via-amber-400 to-yellow-500 shadow-[0_0_12px_rgba(251,191,36,0.85)]"
              style={{ width: p.size, height: p.size }}
            />
          ))}
        </div>
      )}

      {/* Main Broadcast Stage Card */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 26, scale: 0.92 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.95 }}
        transition={{ duration: prefersReducedMotion ? 0.15 : 0.45, ease: [0.22, 1, 0.36, 1] }}
        className={`relative w-full ${
          isOwnerWin ? 'max-w-lg' : 'max-w-2xl'
        } rounded-3xl border border-amber-400/45 bg-gradient-to-b from-[#0a1d44]/95 via-[#061433]/98 to-[#040d24]/98 shadow-[0_28px_80px_rgba(0,0,0,0.85),0_0_55px_rgba(245,158,11,0.22)] p-5 sm:p-8 text-center`}
      >
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close SOLD celebration"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/15 border border-white/15 text-slate-300 hover:text-white transition-colors cursor-pointer z-20"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Signature Animated AuctionOS Gavel Emblem (Transparent cutout over radial aura) */}
        <div className="relative flex flex-col items-center justify-center mb-3 sm:mb-4">
          <div
            className={`relative flex items-center justify-center ${
              isOwnerWin ? 'w-32 h-32 sm:w-40 sm:h-40' : 'w-40 h-40 sm:w-52 sm:h-52'
            }`}
          >
            {/* Pulsing Golden Halo */}
            {!prefersReducedMotion && (
              <motion.div
                initial={{ opacity: 0.2, scale: 0.8 }}
                animate={{ opacity: [0.35, 0.72, 0.42], scale: [0.92, 1.08, 0.98] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute inset-2 rounded-full bg-amber-400/25 blur-2xl"
              />
            )}

            {!emblemError ? (
              <motion.img
                src="/images/auctionos-sold-emblem.png"
                alt="AuctionOS Official Gavel Emblem"
                onError={() => setEmblemError(true)}
                initial={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 0, scale: 0.35, rotate: -14 }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: [0.35, 1.08, 1], rotate: [-14, 3, 0] }
                }
                transition={{
                  duration: prefersReducedMotion ? 0.1 : 0.72,
                  ease: [0.22, 1, 0.36, 1]
                }}
                className="relative z-10 w-full h-full object-contain select-none drop-shadow-[0_10px_28px_rgba(251,191,36,0.48)]"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-red-600 via-amber-500 to-yellow-400 flex items-center justify-center shadow-[0_0_32px_rgba(251,191,36,0.5)]">
                <Trophy className="w-12 h-12 text-white" />
              </div>
            )}
          </div>

          {/* Broadcast Stamp Badge */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.25, duration: 0.35 }}
            className="mt-1 inline-flex items-center gap-2 px-5 py-1.5 rounded-full border shadow-[0_0_25px_rgba(245,158,11,0.4)] bg-gradient-to-r from-[#D40026] via-[#b91c1c] to-[#D97706] border-amber-300/60"
          >
            {isOwnerWin ? (
              <CheckCircle2 className="w-4 h-4 text-yellow-200" />
            ) : (
              <Sparkles className="w-4 h-4 text-yellow-200" />
            )}
            <span className="text-xs sm:text-sm font-black uppercase tracking-[0.22em] text-white whitespace-nowrap">
              {isOwnerWin ? 'Player Acquired · Won!' : 'Official Hammer · Sold!'}
            </span>
          </motion.div>
        </div>

        {/* SOLD Hero Title + Lot Number */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReducedMotion ? 0 : 0.32, duration: 0.35 }}
        >
          <div className="flex items-center justify-center gap-2 text-[11px] font-black uppercase tracking-[0.22em] text-amber-300/90 mb-1">
            <span>Gokul Cup 2027 · Season 2</span>
            {sale.lotNumber ? <span>· Lot #{sale.lotNumber}</span> : null}
          </div>

          <h2 className="text-4xl sm:text-6xl font-black uppercase tracking-[0.12em] bg-gradient-to-b from-yellow-200 via-amber-300 to-amber-500 bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(251,191,36,0.35)]">
            SOLD
          </h2>
        </motion.div>

        {/* Player + Winning Franchise Card */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReducedMotion ? 0 : 0.42, duration: 0.4 }}
          className="mt-4 sm:mt-5 rounded-2xl bg-[#040f26]/90 border border-blue-400/30 p-4 sm:p-5 shadow-inner"
        >
          {/* Player Profile Row */}
          <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-blue-500/20">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-amber-400/60 bg-[#071d47] shrink-0 shadow-[0_0_24px_rgba(251,191,36,0.22)] flex items-center justify-center">
              {sale.playerPhotoUrl && !photoError ? (
                <img
                  src={sale.playerPhotoUrl}
                  alt={sale.playerName}
                  onError={() => setPhotoError(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <span className="text-2xl font-black text-amber-300">
                  {sale.playerName?.slice(0, 2).toUpperCase() || 'PL'}
                </span>
              )}
            </div>

            <div className="text-center sm:text-left min-w-0 flex-1">
              {sale.playerRole && (
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-sky-300 text-[10px] font-black uppercase tracking-widest mb-1">
                  {sale.playerRole.replace(/_/g, ' ')}
                </span>
              )}
              <h3 className="text-xl sm:text-3xl font-black text-white tracking-tight leading-tight line-clamp-2">
                {sale.playerName}
              </h3>
            </div>
          </div>

          {/* Winning Team & Final Hammer Price Row */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="p-1.5 rounded-2xl border border-white/15 bg-white/5 shrink-0"
                style={{ boxShadow: `0 0 22px ${teamAccent}33` }}
              >
                <TeamShield
                  abbreviation={sale.winningTeamAbbr}
                  name={sale.winningTeamName}
                  color={sale.winningTeamColor}
                  size="lg"
                />
              </div>
              <div className="text-left min-w-0">
                <span className="block text-[10px] font-black uppercase tracking-widest text-slate-400">
                  {isOwnerWin ? 'Joined Your Franchise' : 'Acquired By'}
                </span>
                <span className="block text-lg sm:text-xl font-black text-white truncate">
                  {sale.winningTeamName}
                </span>
              </div>
            </div>

            <div className="text-center sm:text-right shrink-0">
              <span className="block text-[10px] font-black uppercase tracking-widest text-amber-300/90">
                Final Hammer Price
              </span>
              <span className="block text-3xl sm:text-4xl font-black text-emerald-400 tabular-nums drop-shadow-[0_0_16px_rgba(52,211,153,0.45)]">
                ₹{Number(sale.finalPrice).toLocaleString()}
              </span>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

export function SoldCelebrationOverlay(props: SoldCelebrationOverlayProps) {
  return (
    <SoldCelebrationErrorBoundary>
      <AnimatePresence mode="wait">
        {props.sale ? <SoldCelebrationContent {...props} /> : null}
      </AnimatePresence>
    </SoldCelebrationErrorBoundary>
  );
}
