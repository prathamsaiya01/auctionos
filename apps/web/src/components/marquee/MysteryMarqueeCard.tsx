'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, CheckCircle2, UserCheck } from 'lucide-react';
import { MarqueeDraftCardDto } from '@auctionos/shared';
import { TeamShield } from '../ui/TeamShield';
import { ResponsivePlayerImage } from '../ui/ResponsivePlayerImage';
import {
  MarqueeAssetConfig,
  OFFICIAL_MARQUEE_CARD_FRONT_URL,
  OFFICIAL_MYSTERY_CARD_BACK_URL
} from '../../lib/marqueeAssets';

export interface MysteryMarqueeCardProps {
  card: MarqueeDraftCardDto;
  categoryLabel: string;
  assets: MarqueeAssetConfig;
  canSelect: boolean;
  allocationFee?: number;
  isMySelection?: boolean;
  isSelectingBusy?: boolean;
  showManualBadge?: boolean;
  showAssignedPlayer?: boolean;
  onSelectCard?: (card: MarqueeDraftCardDto) => void;
  size?: 'default' | 'compact';
}

function formatInr(val: number): string {
  const num = Math.round(Number(val) || 0);
  try {
    return `₹${num.toLocaleString('en-IN')}`;
  } catch {
    return `₹${num.toLocaleString()}`;
  }
}

export function MysteryMarqueeCard({
  card,
  categoryLabel,
  assets,
  canSelect,
  allocationFee = 0,
  isMySelection = false,
  isSelectingBusy = false,
  showManualBadge = false,
  showAssignedPlayer = false,
  onSelectCard,
  size = 'default'
}: MysteryMarqueeCardProps) {
  const [photoError, setPhotoError] = useState(false);

  const isRevealed = (card.status === 'REVEALED' || Boolean(showAssignedPlayer)) && Boolean(card.player);
  const isUnassignedShowcase = Boolean(showAssignedPlayer) && !card.player;
  const isSelected = card.status === 'SELECTED' || isRevealed;
  const isInteractive = card.status === 'AVAILABLE' && canSelect && !isSelectingBusy;
  const isManuallyAllocated =
    showManualBadge && isSelected && card.allocationMethod === 'MANUAL';
  const cardNumPadded = String(card.cardNumber).padStart(2, '0');
  const cardBackSrc = assets.cardBackImageUrl || OFFICIAL_MYSTERY_CARD_BACK_URL;
  const cardFrontSrc = assets.cardFrontImageUrl || OFFICIAL_MARQUEE_CARD_FRONT_URL;
  const playerName = card.player?.fullName || 'Marquee Player';
  const teamName = card.selectedByTeam?.name || 'Franchise';
  const teamAbbr = card.selectedByTeam?.abbreviation || 'WIN';
  const effectiveFee =
    card.marqueeFee !== null && card.marqueeFee !== undefined
      ? Number(card.marqueeFee)
      : card.player?.marqueePrice !== null && card.player?.marqueePrice !== undefined
        ? Number(card.player.marqueePrice)
        : Number(allocationFee) || 0;
  const priceDisplay =
    effectiveFee > 0 ? formatInr(effectiveFee) : 'MARQUEE PICK';

  return (
    <div className="flex flex-col gap-2 w-full min-w-0 select-none">
      {/* ================================================================ */}
      {/* CARD FRAME — EXACT 3:4 PORTRAIT ASPECT RATIO FOR 3D 180° FLIP    */}
      {/* ================================================================ */}
      <div
        className={`group relative w-full aspect-[3/4] [perspective:1200px] ${
          isInteractive ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <motion.div
          role={isInteractive ? 'button' : undefined}
          tabIndex={isInteractive ? 0 : undefined}
          onClick={() => {
            if (isInteractive && onSelectCard) {
              onSelectCard(card);
            }
          }}
          onKeyDown={(e) => {
            if (isInteractive && onSelectCard && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectCard(card);
            }
          }}
          aria-label={
            isRevealed && card.player
              ? `Card ${cardNumPadded}: ${card.player.fullName} allocated to ${teamName}`
              : isSelected
                ? `Mystery Card ${cardNumPadded}: Selected by ${teamName}`
                : isInteractive
                  ? `Select Mystery Card ${cardNumPadded}`
                  : `Mystery Card ${cardNumPadded}: Available`
          }
          initial={false}
          animate={{ rotateY: isRevealed ? 180 : 0 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          style={{ transformStyle: 'preserve-3d' }}
          className={`block absolute inset-0 w-full h-full rounded-2xl text-left transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F0C56C] ${
            isInteractive
              ? 'cursor-pointer hover:-translate-y-1.5 hover:drop-shadow-[0_0_22px_rgba(240,197,108,0.5)] active:scale-[0.98]'
              : ''
          }`}
        >
          {/* ============================================================ */}
          {/* CARD BACK — UNDISTORTED OFFICIAL ARTWORK (object-contain)    */}
          {/* ============================================================ */}
          <div
            style={{ backfaceVisibility: 'hidden' }}
            className={`absolute inset-0 rounded-2xl overflow-hidden bg-[#260406] border-2 transition-all duration-300 ${
              isMySelection
                ? 'border-[#10B981] ring-2 ring-[#10B981]/60 shadow-[0_12px_30px_rgba(7,92,76,0.45)]'
                : isSelected
                  ? 'border-[#D99A27] shadow-[0_10px_24px_rgba(34,5,7,0.5)]'
                  : isInteractive
                    ? 'border-[#D99A27] group-hover:border-[#FFF0CB] group-hover:shadow-[0_0_24px_rgba(240,197,108,0.45)]'
                    : 'border-[#B77B28]/70 shadow-lg'
            }`}
          >
            <img
              src={cardBackSrc}
              alt={`Mystery Marquee Card ${cardNumPadded}`}
              loading="eager"
              decoding="async"
              className="w-full h-full object-contain block"
            />

            {isInteractive && (
              <div className="absolute inset-0 rounded-2xl border-2 border-transparent group-hover:border-[#F0C56C]/80 group-hover:shadow-[inset_0_0_18px_rgba(240,197,108,0.3)] transition-all pointer-events-none" />
            )}

            {isUnassignedShowcase && card.status !== 'SELECTED' && (
              <>
                <div className="absolute top-2 right-2 z-10">
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#2A0609]/95 text-[#F4D79D] border border-dashed border-[#D99A27] shadow">
                    UNASSIGNED
                  </span>
                </div>
                <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center pointer-events-none">
                  <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/90 border border-dashed border-[#F0C56C]/70 text-[#F4D79D] text-[10px] font-black uppercase tracking-wider text-center">
                    No Player Assigned
                  </div>
                </div>
              </>
            )}

            {/* Selected State Overlay: Lock / Assigned Badge + Optional Franchise Logo */}
            {card.status === 'SELECTED' && (
              <>
                <div className="absolute top-2 right-2 z-10 flex flex-col items-end gap-1">
                  {isMySelection ? (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#075C4C]/95 text-[#FFF7E6] border border-emerald-300 shadow-lg inline-flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      <span>YOUR PICK</span>
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#D99A27]/95 text-[#3B090D] border border-[#FFF7E6]/80 shadow-lg inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      <span>{card.allocationMethod === 'AUTO_FILL' && !card.selectedByTeam ? 'ASSIGNED' : 'ALLOCATED'}</span>
                    </span>
                  )}

                  {isManuallyAllocated && (
                    <span className="px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-[#650F13]/95 text-[#F8E6AE] border border-[#D4AF37] shadow-lg inline-flex items-center gap-1">
                      <UserCheck className="w-2.5 h-2.5 text-[#D4AF37]" />
                      <span>MANUALLY ALLOCATED</span>
                    </span>
                  )}
                </div>

                {/* Franchise Logo Overlay (shown when selectedByTeam is revealed/public) */}
                {card.selectedByTeam ? (
                  <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center pointer-events-none">
                    <div className="px-2.5 py-2 rounded-2xl bg-[#1A0305]/92 border-2 border-[#F0C56C] shadow-[0_8px_24px_rgba(0,0,0,0.75)] backdrop-blur-xs flex items-center gap-2 max-w-full">
                      <TeamShield abbreviation={teamAbbr} name={teamName} color={card.selectedByTeam.color} logoUrl={card.selectedByTeam.logoUrl} size="sm" customSize={{ width: 36, height: 36 }} />
                      <div className="min-w-0 text-left">
                        <p className="text-[10px] sm:text-[11px] font-black text-[#FFF7E6] uppercase tracking-tight truncate leading-tight">
                          {teamName}
                        </p>
                        {card.selectionPosition ? (
                          <span className="text-[9px] font-mono font-black text-[#F0C56C] uppercase block">
                            Pick #{card.selectionPosition}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center pointer-events-none">
                    <div className="px-3 py-1.5 rounded-xl bg-[#1A0305]/90 border border-[#F0C56C]/70 text-[#F0C56C] text-[10px] font-black uppercase tracking-wider">
                      Identity Sealed
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ============================================================ */}
          {/* CARD FRONT (REVEALED ONLY) — OFFICIAL CANVA MARQUEE ARTWORK  */}
          {/* ============================================================ */}
          {isRevealed && (
            <div
              style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
              className={`absolute inset-0 rounded-2xl overflow-hidden border-2 bg-gradient-to-b from-[#410B12] via-[#781B20] to-[#410B12] flex flex-col items-center justify-center shadow-2xl ${
                isMySelection
                  ? 'border-[#10B981] ring-2 ring-[#10B981]/50'
                  : 'border-[#D4AF37]'
              }`}
            >
              {/* Subtle Royal Top & Bottom Header/Footer Accent Strip preserving 1199x1312 Plate without distortion */}
              <div className="w-full px-2.5 py-1 flex items-center justify-between gap-1 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-[#F8E6AE] bg-[#2D0509]/95 border-b border-[#D4AF37]/45 shrink-0">
                <span className="truncate">
                  MARQUEE PLAYER • {card.player?.playerCategory || categoryLabel}
                </span>
                <span className="font-mono text-[#D4AF37] shrink-0">
                  {card.player?.playerNumber ? `#${String(card.player.playerNumber).padStart(3, '0')} • ` : ''}#{cardNumPadded}
                </span>
              </div>

              {/* Faithful 1199x1312 Canva Template Plate (Zero stretch, zero crop) */}
              <div className="relative flex-1 w-full flex items-center justify-center p-1 bg-[#260406]">
                <div
                  className="relative w-full max-h-full aspect-[1199/1312] rounded-xl overflow-hidden bg-[#F4EDDE] shadow-xl border border-[#D4AF37]/65"
                  style={{ containerType: 'inline-size' } as React.CSSProperties}
                >
                  {/* 1. Dynamic Player Photograph inside Tilted Polaroid Cutout */}
                  <div
                    className="absolute overflow-hidden bg-[#1c263a] flex items-center justify-center"
                    style={{
                      left: '9.2%',
                      top: '37.2%',
                      width: '34.2%',
                      height: '40.2%',
                      transform: 'rotate(-5.4deg)'
                    }}
                  >
                    <ResponsivePlayerImage
                      imageId={card.player?.id || card.playerId || card.id}
                      src={card.player?.photoUrl}
                      alt={playerName}
                      fallbackText={playerName}
                      subtitle={`${categoryLabel} Marquee • ${teamName}`}
                      priority={true}
                      zoomable={isRevealed}
                      objectFit="cover"
                      objectPosition="top"
                      className="w-full h-full bg-[#1c263a]"
                    />
                  </div>

                  {/* 2. Official Canva Reference Artwork Base Plate */}
                  <img
                    src={cardFrontSrc}
                    alt="Official AuctionOS Marquee Player Card Front"
                    loading="eager"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none z-10"
                    draggable={false}
                  />

                  {/* 3. Dynamic Player Name on Crimson Brush */}
                  <div
                    className="absolute z-20 flex items-center justify-center text-center pointer-events-none px-1"
                    style={{
                      left: '48.2%',
                      top: '37.5%',
                      width: '41.5%',
                      height: '14.5%',
                      transform: 'rotate(-4.92deg)'
                    }}
                  >
                    <span
                      className="font-serif font-black uppercase text-[#F9E9B8] leading-[0.95] drop-shadow-[0_2px_4px_rgba(40,6,6,0.85)] break-words max-w-full"
                      style={{
                        fontSize:
                          playerName.length > 18
                            ? 'clamp(8px, 4.3cqi, 24px)'
                            : playerName.length > 13
                              ? 'clamp(9px, 5.1cqi, 30px)'
                              : 'clamp(11px, 6.2cqi, 36px)'
                      }}
                    >
                      {playerName}
                    </span>
                  </div>

                  {/* 4. Dynamic Franchise Logo inside Left Laurel Wreath Slot */}
                  {card.selectedByTeam && (
                    <div
                      className="absolute z-20 flex items-center justify-center pointer-events-none"
                      style={{
                        left: '51.8%',
                        top: '65.8%',
                        width: '10.6%',
                        height: '11.4%'
                      }}
                    >
                      <TeamShield abbreviation={teamAbbr} name={teamName} color={card.selectedByTeam.color} logoUrl={card.selectedByTeam.logoUrl} size="sm" fill />
                    </div>
                  )}

                  {/* 5. Dynamic Franchise Name on Teal Banner */}
                  {card.selectedByTeam && (
                    <div
                      className="absolute z-20 flex items-center justify-center text-center pointer-events-none px-1"
                      style={{
                        left: '63.0%',
                        top: '66.2%',
                        width: '24.6%',
                        height: '10.6%',
                        transform: 'rotate(-2.29deg)'
                      }}
                    >
                      <span
                        className="font-black italic uppercase text-[#F6F2E4] leading-[0.98] drop-shadow-[0_2px_3px_rgba(5,20,35,0.85)] break-words max-w-full"
                        style={{
                          fontSize:
                            teamName.length > 13
                              ? 'clamp(7px, 2.55cqi, 16px)'
                              : 'clamp(8px, 3.1cqi, 19px)'
                        }}
                      >
                        {teamName}
                      </span>
                    </div>
                  )}

                  {/* 6. Dynamic Final Price / Marquee Pick inside Bottom Crimson Medallion */}
                  <div
                    className="absolute z-20 flex items-center justify-center text-center pointer-events-none"
                    style={{
                      left: '26%',
                      top: '85.2%',
                      width: '45%',
                      height: '9.8%'
                    }}
                  >
                    <span
                      className="font-serif font-black text-[#F9E9B8] tabular-nums leading-none drop-shadow-[0_2px_4px_rgba(45,6,6,0.85)] whitespace-nowrap"
                      style={{
                        fontSize:
                          effectiveFee > 0
                            ? 'clamp(10px, 6.2cqi, 40px)'
                            : 'clamp(8px, 4.0cqi, 24px)'
                      }}
                    >
                      {priceDisplay}
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Bottom Metadata Strip (Role + Manual Allocation Audit Tag) */}
              <div className="w-full px-2.5 py-1 flex items-center justify-between gap-1 text-[8px] font-black uppercase bg-[#2D0509]/95 border-t border-[#D4AF37]/45 text-[#F4D79D] shrink-0">
                <span className="truncate">
                  {card.player?.role ? String(card.player.role).replace(/_/g, ' ') : 'MARQUEE'}
                </span>
                {isManuallyAllocated ? (
                  <span className="text-[#F8E6AE] shrink-0">MANUALLY ALLOCATED</span>
                ) : card.selectionPosition ? (
                  <span className="text-[#D4AF37] font-mono shrink-0">
                    PICK #{card.selectionPosition}
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* ================================================================ */}
      {/* SEPARATE CARD NUMBER & STATUS BAR (KEEPS ARTWORK 100% INTACT)    */}
      {/* ================================================================ */}
      <div
        className={`rounded-xl border px-2.5 flex items-center justify-between gap-2 ${
          size === 'compact' ? 'py-1.5' : 'py-2'
        } ${
          isMySelection
            ? 'bg-[#075C4C] border-[#10B981] text-[#FFF7E6]'
            : isRevealed
              ? 'bg-[#3B090D] border-[#F0C56C] text-[#FFF7E6]'
              : isSelected
                ? 'bg-[#2A0609] border-[#D99A27] text-[#FFF7E6]'
                : isInteractive
                  ? 'bg-gradient-to-r from-[#D99A27] to-[#F0C56C] border-[#FFF7E6] text-[#3B090D] shadow'
                  : 'bg-[#2A0609]/95 border-[#B77B28]/60 text-[#F4D79D]'
        }`}
      >
        <span className="font-mono text-[11px] font-black tracking-wider">
          CARD {cardNumPadded}
        </span>

        <span className="text-[10px] font-black uppercase tracking-wider truncate">
          {isRevealed
            ? card.selectedByTeam?.abbreviation ||
              (card.player?.playerNumber ? `#${String(card.player.playerNumber).padStart(3, '0')} ASSIGNED` : 'ASSIGNED')
            : isUnassignedShowcase
              ? 'UNASSIGNED'
              : isMySelection
                ? 'YOUR PICK'
                : isSelected
                  ? isManuallyAllocated
                    ? `${teamAbbr} • MANUAL`
                    : teamAbbr || 'SELECTED'
                  : isInteractive
                    ? 'SELECT CARD'
                    : 'AVAILABLE'}
        </span>
      </div>
    </div>
  );
}
