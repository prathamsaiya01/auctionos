'use client';

import React from 'react';
import { Crown, Trophy, User, Zap } from 'lucide-react';
import { formatPlayerNumber } from '@auctionos/shared';
import { ZoomablePlayerPortrait } from '@/components/ui/ZoomablePlayerPortrait';

export interface PlayerSpotlightPlayer {
  id: string;
  playerNumber?: number | null;
  fullName: string;
  photoUrl?: string | null;
  category?: string | null;
  playerCategory?: string | null;
  role: string;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  city?: string | null;
  age?: number | null;
}

export interface PlayerSpotlightLot {
  sequenceOrder?: number | null;
  basePrice: number;
}

export interface PlayerSpotlightHostNotes {
  auctioneerNotes?: string | null;
  additionalNotes?: string | null;
  internalAdminNotes?: string | null;
  awards?: string | null;
  achievements?: string | null;
}

export interface PlayerSpotlightProps {
  variant: 'auctioneer' | 'owner' | 'display';
  player: PlayerSpotlightPlayer | null | undefined;
  lot?: PlayerSpotlightLot | null;
  hostNotes?: PlayerSpotlightHostNotes | null;
  className?: string;
}

function formatStyleLabel(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  return String(value).replace(/_/g, ' ');
}

/**
 * Shared Player Spotlight component used across MEN, WOMEN, and LEGENDS auctions.
 * Displays an enlarged, uncropped, interactively zoomable portrait alongside core
 * player identity details and base price without any match statistics grid.
 */
export function PlayerSpotlight({
  variant,
  player,
  lot,
  hostNotes,
  className = ''
}: PlayerSpotlightProps) {
  const categoryLabel = player?.category || player?.playerCategory || 'MARQUEE';
  const roleLabel = player?.role ? formatStyleLabel(player.role, 'PLAYER') : 'PLAYER';
  const battingLabel = formatStyleLabel(
    player?.battingStyle,
    variant === 'auctioneer' ? 'Right Handed' : 'Right Hand'
  );
  const bowlingLabel = formatStyleLabel(player?.bowlingStyle, 'Right Arm Medium');

  const hasHostNotes = Boolean(
    variant === 'auctioneer' &&
      hostNotes &&
      (hostNotes.auctioneerNotes ||
        hostNotes.additionalNotes ||
        hostNotes.internalAdminNotes ||
        hostNotes.awards ||
        hostNotes.achievements)
  );

  if (variant === 'auctioneer') {
    return (
      <div
        className={`min-w-0 parchment-surface rounded-2xl p-3 flex flex-col gap-2.5 relative overflow-hidden ${className}`}
      >
        {player && lot ? (
          <>
            {/* Top Header */}
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-royal-borderGold/50">
              <div className="flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-royal-red" />
                <span className="text-[11px] font-black uppercase tracking-wider text-royal-brown">
                  PLAYER SPOTLIGHT
                </span>
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                {player.playerNumber && player.playerNumber > 0 ? (
                  <div className="bg-royal-antique text-royal-brown border border-royal-borderGold px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-xs">
                    PLAYER {formatPlayerNumber(player.playerNumber)}
                  </div>
                ) : null}
                <div className="bg-royal-maroon text-royal-cream border border-royal-gold px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider">
                  LOT #{String(lot.sequenceOrder || 1).padStart(2, '0')}
                </div>
              </div>
            </div>

            {/* Large Zoomable Portrait + Rebalanced Player Info */}
            <div className="grid min-w-0 grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:grid-cols-1">
              <div className="relative mx-auto h-[clamp(300px,56vw,430px)] w-full overflow-hidden rounded-xl border-2 border-royal-gold shadow-inner lg:h-[360px] xl:h-[400px]">
                <ZoomablePlayerPortrait
                  imageId={player.id}
                  src={player.photoUrl}
                  alt={player.fullName}
                  fallbackText={player.fullName}
                  subtitle={`${categoryLabel} • ${roleLabel}`}
                  className="h-full w-full"
                  priority={true}
                  showControls={true}
                  allowFullscreenModal={true}
                />
              </div>

              <div className="flex min-w-0 flex-col justify-center space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 bg-gradient-to-r from-royal-red to-royal-maroon text-royal-softCream px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-royal-gold/70">
                    <Crown className="w-2.5 h-2.5 text-royal-antique fill-current" />
                    <span>{categoryLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 bg-royal-emerald text-royal-softCream px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border border-royal-gold/60">
                    <Zap className="w-2.5 h-2.5 text-royal-antique fill-current" />
                    <span>{roleLabel}</span>
                  </span>
                </div>

                <h2 className="break-words text-lg sm:text-xl font-black text-royal-brown leading-tight uppercase tracking-tight">
                  {player.fullName}
                </h2>

                <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-1 xl:grid-cols-2 gap-1 pt-0.5 text-[11px] text-admin-muted leading-snug">
                  <div>
                    Batting: <strong className="text-royal-brown font-bold">{battingLabel}</strong>
                  </div>
                  <div>
                    Bowling: <strong className="text-royal-brown font-bold">{bowlingLabel}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Host-Only Live Auctioneer Cues & Notes */}
            {hasHostNotes && hostNotes && (
              <div className="bg-amber-50/90 border border-amber-300/80 rounded-xl p-2 text-left space-y-0.5">
                <div className="text-[9px] font-black uppercase tracking-wider text-amber-900">
                  Host Cues &amp; Private Notes
                </div>
                {hostNotes.auctioneerNotes && (
                  <p className="text-[11px] font-semibold text-royal-brown leading-snug">
                    Cue: {hostNotes.auctioneerNotes}
                  </p>
                )}
                {hostNotes.additionalNotes && (
                  <p className="text-[11px] text-[#5C3016] leading-snug">
                    Notes: {hostNotes.additionalNotes}
                  </p>
                )}
                {hostNotes.internalAdminNotes && (
                  <p className="text-[11px] text-rose-800 leading-snug">
                    Internal: {hostNotes.internalAdminNotes}
                  </p>
                )}
                {(hostNotes.awards || hostNotes.achievements) && (
                  <p className="text-[11px] text-emerald-900 leading-snug">
                    Honors: {hostNotes.awards || hostNotes.achievements}
                  </p>
                )}
              </div>
            )}

            {/* Base Price Box */}
            <div className="gold-base-price-box px-3.5 py-2 rounded-xl flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-royal-antique">
                BASE PRICE
              </span>
              <span className="text-xl font-black text-royal-antique tabular-nums">
                ₹{lot.basePrice.toLocaleString()}
              </span>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center text-center p-6 min-h-[260px]">
            <div className="w-16 h-16 rounded-full border-2 border-royal-emerald/50 flex items-center justify-center text-royal-emerald mb-3 bg-royal-softCream">
              <User className="w-9 h-9" />
            </div>
            <div className="px-4 py-1 bg-royal-maroon text-royal-softCream border border-royal-gold rounded-lg text-xs font-black uppercase tracking-wide shadow-sm mb-2">
              No Active Player Lot
            </div>
            <p className="text-xs font-semibold text-admin-muted max-w-[240px]">
              Click &ldquo;Next Player&rdquo; or &ldquo;Live Auction&rdquo; to call the next cricketer to the podium.
            </p>
          </div>
        )}
      </div>
    );
  }

  if (variant === 'owner') {
    if (!player || !lot) return null;
    return (
      <div
        className={`min-w-0 w-full parchment-surface border-2 border-[#B77B28] rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col justify-between gap-4 ${className}`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-[#B77B28]/30">
          <div className="flex items-center gap-1.5 flex-wrap">
            {player.playerNumber && player.playerNumber > 0 ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#D99A27] text-[#452016] shadow-sm">
                PLAYER {formatPlayerNumber(player.playerNumber)}
              </span>
            ) : null}
            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#B51E22] text-[#FFF7E6]">
              {categoryLabel} • LOT #{lot.sequenceOrder}
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-[#8D1619]">
            Base: ₹{lot.basePrice.toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] items-center gap-4">
          <div className="w-full h-[300px] sm:h-[360px] lg:h-[390px] rounded-2xl overflow-hidden border-2 border-[#B77B28] shadow-md">
            <ZoomablePlayerPortrait
              imageId={player.id}
              src={player.photoUrl}
              alt={player.fullName}
              fallbackText={player.fullName}
              subtitle={`${categoryLabel} • ${roleLabel}`}
              className="h-full w-full"
              priority={true}
              showControls={true}
              allowFullscreenModal={true}
            />
          </div>

          <div className="flex flex-col justify-center text-center sm:text-left space-y-2 min-w-0">
            <h2 className="text-2xl sm:text-3xl font-black text-[#452016] uppercase tracking-tight leading-tight font-display break-words">
              {player.fullName}
            </h2>
            <span className="inline-block self-center sm:self-start px-3 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#075C4C] text-[#FFF7E6]">
              {roleLabel}
            </span>
            {(player.city || player.age) && (
              <p className="text-xs text-[#6E3B1F] font-medium">
                {player.city ? `${player.city} • ` : ''}Age {player.age || 28}
              </p>
            )}
            <div className="pt-2.5 border-t border-[#B77B28]/30 space-y-1 text-xs text-[#6E3B1F]">
              <div>
                Batting: <strong className="text-[#452016]">{battingLabel}</strong>
              </div>
              <div>
                Bowling: <strong className="text-[#452016]">{bowlingLabel}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="gold-base-price-box px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span className="text-xs font-black uppercase tracking-wider text-[#FFF7E6]">BASE PRICE</span>
          <span className="text-xl font-black text-[#F0C56C] tabular-nums">
            ₹{lot.basePrice.toLocaleString()}
          </span>
        </div>
      </div>
    );
  }

  // variant === 'display'
  return (
    <div
      className={`min-w-0 w-full parchment-surface border-2 border-[#B77B28] rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4 shadow-2xl relative overflow-hidden ${className}`}
    >
      {player && lot ? (
        <>
          <div className="space-y-3.5">
            <div className="relative h-[320px] sm:h-[400px] lg:h-[460px] xl:h-[500px] rounded-2xl overflow-hidden border-2 border-[#B77B28] shadow-inner">
              <ZoomablePlayerPortrait
                imageId={player.id}
                src={player.photoUrl}
                alt={player.fullName}
                fallbackText={player.fullName}
                subtitle={`${categoryLabel} • ${roleLabel}`}
                className="h-full w-full"
                priority={true}
                showControls={true}
                allowFullscreenModal={false}
                topOverlay={
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-[#C92328] to-[#8D1619] text-[#FFF7E6] rounded-full text-xs font-black uppercase tracking-wider shadow-lg border border-[#F0C56C]/60">
                      <Crown className="w-3.5 h-3.5 text-[#F0C56C] fill-current" />
                      <span>LOT #{lot.sequenceOrder} • {categoryLabel}</span>
                    </div>
                    {player.playerNumber && player.playerNumber > 0 ? (
                      <span className="px-3 py-1 bg-[#D99A27] text-[#452016] rounded-full text-xs font-black uppercase tracking-wider shadow-lg border border-[#FFF7E6]/50">
                        PLAYER {formatPlayerNumber(player.playerNumber)}
                      </span>
                    ) : null}
                  </div>
                }
              />
            </div>

            {/* Player Identity */}
            <div className="pt-0.5">
              <h2 className="text-3xl sm:text-4xl font-black text-[#452016] leading-tight uppercase tracking-tight font-display break-words">
                {player.fullName}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span className="px-3 py-0.5 rounded-full text-xs font-black uppercase bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40">
                  {roleLabel}
                </span>
                <span className="text-xs sm:text-sm text-[#6E3B1F] font-medium">
                  • Bats: <strong className="text-[#452016]">{battingLabel}</strong> • Bowl: <strong className="text-[#452016]">{bowlingLabel}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="gold-base-price-box px-4 py-2.5 rounded-xl flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-[#FFF7E6]">BASE PRICE</span>
            <span className="text-2xl font-black text-[#F0C56C] tabular-nums">
              ₹{lot.basePrice.toLocaleString()}
            </span>
          </div>
        </>
      ) : (
        <div className="h-full flex flex-col items-center justify-center text-center p-8 text-[#6E3B1F]">
          <Trophy className="w-20 h-20 mb-3 text-[#B77B28] animate-pulse" />
          <h3 className="text-2xl font-black text-[#452016] uppercase font-display">Live Bidding Stage</h3>
          <p className="text-xs text-[#6E3B1F] mt-2 max-w-sm">
            Next cricketer lot will appear on this broadcast display automatically when called by the auctioneer.
          </p>
        </div>
      )}
    </div>
  );
}
