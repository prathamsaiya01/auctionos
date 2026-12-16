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
  winningTeamLogoUrl?: string | null;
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
        <div className="relative overflow-hidden rounded-2xl bg-[#3B090D]/95 backdrop-blur-xl border border-[#D99A27]/60 shadow-[0_18px_45px_rgba(0,0,0,0.75)] p-3.5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 shrink-0 flex items-center justify-center relative">
              {!emblemError ? (
                <img
                  src="/images/auctionos-sold-emblem.png"
                  alt="AuctionOS Official Sold Gavel"
                  onError={() => setEmblemError(true)}
                  className="w-12 h-12 object-contain drop-shadow-[0_0_14px_rgba(240,197,108,0.55)]"
                />
              ) : (
                <Trophy className="w-7 h-7 text-[#F0C56C]" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-[#F0C56C]">
                <Info className="w-3 h-3 shrink-0" />
                <span>Lot Sold Update</span>
                {sale.lotNumber ? <span className="text-[#E8C58E]">· #{sale.lotNumber}</span> : null}
              </div>
              <p className="text-sm font-black text-[#FFF7E6] truncate mt-0.5">{sale.playerName}</p>
              <div className="flex items-center gap-2 mt-1">
                <TeamShield
                  abbreviation={sale.winningTeamAbbr}
                  name={sale.winningTeamName}
                  color={sale.winningTeamColor}
                  logoUrl={sale.winningTeamLogoUrl}
                  size="sm"
                />
                <span className="text-xs font-bold text-[#F4D79D] truncate">
                  {sale.winningTeamName}
                </span>
                <span className="ml-auto text-sm font-black text-emerald-300 tabular-nums shrink-0">
                  ₹{Number(sale.finalPrice).toLocaleString()}
                </span>
              </div>
            </div>

            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss sold update"
                className="p-1.5 rounded-lg text-[#E8C58E] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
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
  const teamAccent = sale.winningTeamColor || '#D99A27';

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#1C0407]/88 backdrop-blur-lg overflow-hidden"
    >
      {/* Stadium Radial Glow Backdrop (no hard rectangular emblem box) */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: isOwnerWin
            ? 'radial-gradient(circle at 50% 38%, rgba(240, 197, 108, 0.25), rgba(7, 92, 76, 0.22) 34%, rgba(28, 4, 7, 0.94) 72%)'
            : 'radial-gradient(circle at 50% 38%, rgba(240, 197, 108, 0.28), rgba(181, 30, 34, 0.22) 36%, rgba(28, 4, 7, 0.95) 74%)'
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
              className="absolute rounded-full bg-gradient-to-br from-[#FFF7E6] via-[#F0C56C] to-[#D99A27] shadow-[0_0_12px_rgba(240,197,108,0.85)]"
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
        } rounded-3xl border-2 border-[#D99A27]/75 bg-gradient-to-b from-[#650F13]/96 via-[#4D0B10]/98 to-[#2A0609]/98 shadow-[0_28px_80px_rgba(0,0,0,0.85),0_0_55px_rgba(217,154,39,0.28)] p-5 sm:p-8 text-center`}
      >
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close SOLD celebration"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/15 border border-[#F0C56C]/30 text-[#F4D79D] hover:text-white transition-colors cursor-pointer z-20"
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
                className="pointer-events-none absolute inset-2 rounded-full bg-[#F0C56C]/25 blur-2xl"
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
                className="relative z-10 w-full h-full object-contain select-none drop-shadow-[0_10px_28px_rgba(240,197,108,0.5)]"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#B51E22] via-[#D99A27] to-[#F0C56C] flex items-center justify-center shadow-[0_0_32px_rgba(240,197,108,0.5)]">
                <Trophy className="w-12 h-12 text-white" />
              </div>
            )}
          </div>

          {/* Broadcast Stamp Badge */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.82 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.25, duration: 0.35 }}
            className="mt-1 inline-flex items-center gap-2 px-5 py-1.5 rounded-full border shadow-[0_0_25px_rgba(217,154,39,0.4)] bg-gradient-to-r from-[#C92328] via-[#8D1619] to-[#B77B28] border-[#F0C56C]/70"
          >
            {isOwnerWin ? (
              <CheckCircle2 className="w-4 h-4 text-[#FFF7E6]" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#FFF7E6]" />
            )}
            <span className="text-xs sm:text-sm font-black uppercase tracking-[0.22em] text-[#FFF7E6] whitespace-nowrap">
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
          <div className="flex items-center justify-center gap-2 text-[11px] font-black uppercase tracking-[0.22em] text-[#F0C56C] mb-1">
            <span>AuctionOS Official Broadcast</span>
            {sale.lotNumber ? <span>· Lot #{sale.lotNumber}</span> : null}
          </div>

          <h2 className="text-4xl sm:text-6xl font-black uppercase tracking-[0.12em] bg-gradient-to-b from-[#FFF7E6] via-[#F0C56C] to-[#D99A27] bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(240,197,108,0.35)] font-display">
            SOLD
          </h2>
        </motion.div>

        {/* Player + Winning Franchise Card */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReducedMotion ? 0 : 0.42, duration: 0.4 }}
          className="mt-4 sm:mt-5 rounded-2xl bg-[#2A0609]/90 border border-[#B77B28]/55 p-4 sm:p-5 shadow-inner"
        >
          {/* Player Profile Row */}
          <div className="flex flex-col sm:flex-row items-center gap-4 pb-4 border-b border-[#B77B28]/30">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-[#D99A27]/80 bg-[#560D12] shrink-0 shadow-[0_0_24px_rgba(240,197,108,0.22)] flex items-center justify-center">
              {sale.playerPhotoUrl && !photoError ? (
                <img
                  src={sale.playerPhotoUrl}
                  alt={sale.playerName}
                  onError={() => setPhotoError(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <span className="text-2xl font-black text-[#F0C56C]">
                  {sale.playerName?.slice(0, 2).toUpperCase() || 'PL'}
                </span>
              )}
            </div>

            <div className="text-center sm:text-left min-w-0 flex-1">
              {sale.playerRole && (
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#075C4C] border border-[#F0C56C]/45 text-[#FFF7E6] text-[10px] font-black uppercase tracking-widest mb-1">
                  {sale.playerRole.replace(/_/g, ' ')}
                </span>
              )}
              <h3 className="text-xl sm:text-3xl font-black text-[#FFF7E6] tracking-tight leading-tight line-clamp-2 font-display uppercase">
                {sale.playerName}
              </h3>
            </div>
          </div>

          {/* Winning Team & Final Hammer Price Row */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="p-1.5 rounded-2xl border border-[#F0C56C]/25 bg-white/5 shrink-0"
                style={{ boxShadow: `0 0 22px ${teamAccent}33` }}
              >
                <TeamShield
                  abbreviation={sale.winningTeamAbbr}
                  name={sale.winningTeamName}
                  color={sale.winningTeamColor}
                  logoUrl={sale.winningTeamLogoUrl}
                  size="lg"
                />
              </div>
              <div className="text-left min-w-0">
                <span className="block text-[10px] font-black uppercase tracking-widest text-[#E8C58E]">
                  {isOwnerWin ? 'Joined Your Franchise' : 'Acquired By'}
                </span>
                <span className="block text-lg sm:text-xl font-black text-[#FFF7E6] truncate">
                  {sale.winningTeamName}
                </span>
              </div>
            </div>

            <div className="text-center sm:text-right shrink-0">
              <span className="block text-[10px] font-black uppercase tracking-widest text-[#F0C56C]">
                Final Hammer Price
              </span>
              <span className="block text-3xl sm:text-4xl font-black text-emerald-300 tabular-nums drop-shadow-[0_0_16px_rgba(52,211,153,0.45)]">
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
