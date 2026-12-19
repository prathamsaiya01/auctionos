'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Trophy, Sparkles, X, CheckCircle2, PauseCircle } from 'lucide-react';
import { resolveFranchiseLogoUrl } from '@auctionos/shared';
import { TeamShield } from './TeamShield';

export interface SoldCelebrationData {
  outcome?: 'SOLD' | 'UNSOLD';
  eventId?: string;
  purchaseId: string;
  lotId: string;
  playerId?: string;
  lotNumber?: number | null;
  playerName: string;
  playerRole?: string | null;
  playerCategory?: string | null;
  playerPhotoUrl?: string | null;
  finalPrice: number;
  basePrice?: number;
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
  showAdminActions?: boolean;
  onNextPlayer?: () => void;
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
  showAdminActions = false,
  onNextPlayer,
  onDismiss
}: SoldCelebrationOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const [emblemError, setEmblemError] = useState(false);

  useEffect(() => {
    if (!sale || !onDismiss) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      } else if (showAdminActions && onNextPlayer && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        onDismiss();
        onNextPlayer();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [sale, onDismiss, onNextPlayer, showAdminActions]);

  if (!sale) return null;

  const isUnsold = sale.outcome === 'UNSOLD';
  const isOwnerWin = !isUnsold && variant === 'owner-win';
  const resolvedTeamLogo = resolveFranchiseLogoUrl(sale.winningTeamLogoUrl, sale.winningTeamId);
  const priceDisplay = isUnsold ? Number(sale.basePrice ?? sale.finalPrice ?? 0) : Number(sale.finalPrice ?? 0);

  return (
    <motion.div
      key={`auction-result-${sale.outcome || 'SOLD'}-${sale.eventId || sale.purchaseId}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.12 : 0.28 }}
      role="dialog"
      aria-modal="true"
      aria-label={
        isUnsold
          ? `${sale.playerName} marked UNSOLD`
          : `${sale.playerName} sold to ${sale.winningTeamName}`
      }
      data-testid={isUnsold ? 'auction-unsold-overlay' : 'auction-sold-overlay'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#170305]/85 backdrop-blur-md overflow-y-auto"
    >
      {/* Radial Broadcast Backdrop */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background: isUnsold
            ? 'radial-gradient(circle at 50% 38%, rgba(183, 123, 40, 0.16), rgba(38, 12, 16, 0.92) 48%, rgba(18, 3, 5, 0.96) 80%)'
            : isOwnerWin
            ? 'radial-gradient(circle at 50% 38%, rgba(240, 197, 108, 0.24), rgba(7, 92, 76, 0.22) 34%, rgba(24, 4, 6, 0.94) 74%)'
            : 'radial-gradient(circle at 50% 38%, rgba(240, 197, 108, 0.25), rgba(141, 22, 25, 0.22) 36%, rgba(24, 4, 6, 0.95) 74%)'
        }}
      />

      {/* Restrained Gold Broadcast Particles (SOLD only) */}
      {!prefersReducedMotion && !isUnsold && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          {GOLD_PARTICLES.map((p, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 0, x: 0, y: 0, scale: 0.4 }}
              animate={{
                opacity: [0, 0.9, 0],
                x: p.x * 1.1,
                y: p.y * 1.05,
                scale: [0.4, 1.1, 0.6]
              }}
              transition={{ duration: 1.4, delay: p.delay, ease: 'easeOut' }}
              className="absolute rounded-full bg-gradient-to-br from-[#FFF7E6] via-[#F0C56C] to-[#D99A27] shadow-[0_0_12px_rgba(240,197,108,0.85)]"
              style={{ width: p.size, height: p.size }}
            />
          ))}
        </div>
      )}

      {/* Royal Auction Broadcast Result Card (Image 4 visual design) */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
        transition={{ duration: prefersReducedMotion ? 0.12 : 0.38, ease: [0.22, 1, 0.36, 1] }}
        className={`relative w-full max-w-[460px] rounded-2xl border-2 ${
          isUnsold
            ? 'border-[#B77B28]/70 bg-gradient-to-b from-[#450B11] via-[#31070B] to-[#1F0407]'
            : 'border-[#B77B28]/85 bg-gradient-to-b from-[#5A0E13] via-[#450A0E] to-[#2B0608]'
        } shadow-[0_28px_80px_rgba(0,0,0,0.88),0_0_48px_rgba(183,123,40,0.22)] p-5 sm:p-6 text-center`}
      >
        {/* Top utility row with subtle gold hairline */}
        <div className="flex items-center justify-end pb-3 mb-3 border-b border-[#B77B28]/35">
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={isUnsold ? 'Close UNSOLD announcement' : 'Close SOLD announcement'}
              className="p-1.5 rounded-full hover:bg-white/10 text-[#E8C58E] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Centered AuctionOS Emblem / Unsold Seal */}
        <div className="relative flex flex-col items-center justify-center mb-3">
          <div className="relative flex items-center justify-center w-24 h-24 sm:w-28 sm:h-28 mb-2.5">
            {!prefersReducedMotion && !isUnsold && (
              <motion.div
                initial={{ opacity: 0.2, scale: 0.85 }}
                animate={{ opacity: [0.3, 0.65, 0.35], scale: [0.94, 1.06, 0.96] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute inset-1 rounded-full bg-[#F0C56C]/25 blur-xl"
              />
            )}

            {isUnsold ? (
              <motion.div
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.78 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: prefersReducedMotion ? 0.1 : 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 w-24 h-24 rounded-full border-2 border-[#B77B28]/75 bg-gradient-to-b from-[#3A1418] to-[#1D0508] flex flex-col items-center justify-center shadow-[0_8px_28px_rgba(0,0,0,0.65)]"
              >
                {!emblemError ? (
                  <img
                    src="/images/auctionos-sold-emblem.png"
                    alt="AuctionOS Official Emblem"
                    onError={() => setEmblemError(true)}
                    className="w-16 h-16 object-contain opacity-65 saturate-50 select-none"
                  />
                ) : (
                  <PauseCircle className="w-10 h-10 text-[#F0C56C]" />
                )}
              </motion.div>
            ) : !emblemError ? (
              <motion.img
                src="/images/auctionos-sold-emblem.png"
                alt="AuctionOS Official Sold Gavel"
                onError={() => setEmblemError(true)}
                initial={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 0, scale: 0.45, rotate: -10 }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: [0.45, 1.06, 1], rotate: [-10, 2, 0] }
                }
                transition={{
                  duration: prefersReducedMotion ? 0.1 : 0.55,
                  ease: [0.22, 1, 0.36, 1]
                }}
                className="relative z-10 w-full h-full object-contain select-none drop-shadow-[0_10px_24px_rgba(240,197,108,0.5)]"
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#B51E22] via-[#D99A27] to-[#F0C56C] flex items-center justify-center shadow-[0_0_24px_rgba(240,197,108,0.5)]">
                <Trophy className="w-10 h-10 text-white" />
              </div>
            )}
          </div>

          {/* Official Outcome Pill */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.16, duration: 0.28 }}
            className={`inline-flex items-center gap-1.5 px-4 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.22em] shadow-md ${
              isUnsold
                ? 'bg-[#290B0E] border-[#B77B28]/80 text-[#F4D79D]'
                : isOwnerWin
                ? 'bg-gradient-to-r from-[#075C4C] to-[#0A7A65] border-[#F0C56C]/75 text-[#FFF7E6]'
                : 'bg-gradient-to-r from-[#B81D22] to-[#8D1619] border-[#F0C56C]/65 text-[#FFF7E6]'
            }`}
          >
            {isUnsold ? (
              <PauseCircle className="w-3.5 h-3.5 text-[#F0C56C]" />
            ) : isOwnerWin ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F0C56C]" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#F0C56C]" />
            )}
            <span>
              {isUnsold
                ? 'PLAYER UNSOLD'
                : isOwnerWin
                ? 'PLAYER ACQUIRED BY YOUR FRANCHISE'
                : 'PLAYER OFFICIALLY SOLD'}
            </span>
          </motion.div>
        </div>

        {/* Large Player Name */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReducedMotion ? 0 : 0.22, duration: 0.3 }}
          className="space-y-1"
        >
          <h2 className="text-2xl sm:text-3xl font-black text-[#FFF7E6] tracking-tight leading-tight uppercase font-display">
            {sale.playerName}
          </h2>
          {(sale.playerRole || sale.lotNumber || sale.playerCategory) && (
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#E8C58E]/85">
              {[
                sale.lotNumber ? `Lot #${sale.lotNumber}` : null,
                sale.playerCategory || null,
                sale.playerRole ? String(sale.playerRole).replace(/_/g, ' ') : null
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </motion.div>

        {/* Details Box (Matches Image 4 layout cleanly for both SOLD and UNSOLD) */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: prefersReducedMotion ? 0 : 0.28, duration: 0.32 }}
          className={`mt-4 p-4 rounded-2xl border-2 flex items-center justify-between gap-3 ${
            isUnsold
              ? 'bg-[#260609]/90 border-[#B77B28]/55'
              : 'bg-[#4E0B10]/90 border-[#B77B28]/80 shadow-inner'
          }`}
        >
          {isUnsold ? (
            <>
              <div className="text-left min-w-0">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Auction Outcome
                </span>
                <span className="text-sm sm:text-base font-black text-[#FFF7E6] block mt-0.5">
                  No Winning Bid
                </span>
                <span className="text-[11px] text-[#E8C58E]/85 block">
                  Moved to Unsold Pool
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Base Price
                </span>
                <span className="text-xl sm:text-2xl font-black text-[#F0C56C] tabular-nums">
                  ₹{priceDisplay.toLocaleString()}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-left flex items-center gap-3 min-w-0">
                <TeamShield
                  teamId={sale.winningTeamId}
                  abbreviation={sale.winningTeamAbbr}
                  name={sale.winningTeamName}
                  color={sale.winningTeamColor}
                  logoUrl={resolvedTeamLogo}
                  size="md"
                  className="shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                    ACQUIRED BY
                  </span>
                  <span className="text-sm sm:text-base font-black text-[#FFF7E6] block truncate">
                    {sale.winningTeamName}
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  FINAL PRICE
                </span>
                <span className="text-2xl sm:text-3xl font-black text-[#F0C56C] tabular-nums">
                  ₹{priceDisplay.toLocaleString()}
                </span>
              </div>
            </>
          )}
        </motion.div>

        {/* Footnote */}
        <p className="mt-4 text-[11px] text-[#E8C58E]/90 leading-relaxed">
          {isUnsold
            ? 'Player status updated to UNSOLD and remains eligible if an unsold round is launched.'
            : 'Automated notifications queued for tournament ledger and franchise records.'}
        </p>

        {/* Role-aware Footer Actions */}
        <div className="mt-4 flex items-center gap-3">
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#2A0609] hover:bg-[#3A090D] text-[#FFF7E6] border border-[#B77B28]/55 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              Close
            </button>
          )}
          {showAdminActions && onNextPlayer && (
            <button
              type="button"
              onClick={() => {
                onDismiss?.();
                onNextPlayer();
              }}
              className="flex-1 py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-[#FFF7E6] bg-gradient-to-b from-[#075C4C] to-[#073D35] border border-[#F0C56C]/65 hover:brightness-110 shadow-lg active:scale-[0.98] transition-all cursor-pointer"
            >
              NEXT PLAYER [N] &gt;&gt;
            </button>
          )}
        </div>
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
