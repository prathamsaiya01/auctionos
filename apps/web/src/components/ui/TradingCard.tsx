'use client';

import React from 'react';
import { Badge } from './Badge';
import { ShieldCheck, UserCheck, Eye, Trophy } from 'lucide-react';
import { CricketRole, formatPlayerNumber } from '@auctionos/shared';
import { ResponsivePlayerImage } from './ResponsivePlayerImage';

import { getVisiblePlayerStats } from '@/components/players/PlayerShowcaseModal';

export interface TradingCardProps {
  player: {
    id: string;
    playerNumber?: number | null;
    fullName: string;
    displayName?: string | null;
    photoUrl?: string | null;
    role: CricketRole | string;
    playerCategory?: string | null;
    city?: string | null;
    age?: number | null;
    basePrice: number | bigint;
    isVerified?: boolean;
    stats?: {
      matches?: number;
      runs?: number;
      wickets?: number;
      battingAverage?: number | string;
      economy?: number | string;
    } | null;
    retainedPlayer?: {
      id: string;
      retentionPrice: number | bigint;
      team?: {
        name: string;
        color?: string | null;
        abbreviation?: string | null;
      };
    } | null;
    allocationStatus?: string | null;
    purchases?: Array<{
      team?: {
        name: string;
        color?: string | null;
        abbreviation?: string | null;
      };
      purchasePrice: number | bigint;
    }>;
  };
  onViewProfile?: () => void;
  onVerify?: () => void;
}

export function TradingCard({ player, onViewProfile, onVerify }: TradingCardProps) {
  const retained = player.retainedPlayer;
  const purchase = !retained ? player.purchases?.[0] : undefined;
  const roleName = String(player.role).replace('_', ' ');

  return (
    <div className="group relative parchment-card rounded-3xl hover:shadow-premium hover:border-royal-gold hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between overflow-hidden">
      {/* Top Banner Ribbon */}
      <div className="relative aspect-[4/3] bg-gradient-to-b from-royal-cream to-royal-parchment overflow-hidden border-b border-royal-borderGold/50">
        <ResponsivePlayerImage
          imageId={player.id}
          src={player.photoUrl}
          alt={player.fullName}
          fallbackText={player.fullName}
          subtitle={`${player.playerCategory || 'Player'} • ${roleName}`}
          zoomable={true}
          className="w-full h-full"
          imgClassName="group-hover:scale-105 transition-transform duration-500"
          objectFit="cover"
          objectPosition="top"
        />

        {/* Category & Player Number Pill Ribbon */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            {player.playerNumber && player.playerNumber > 0 ? (
              <span className="px-2.5 py-1 bg-royal-antique text-royal-brown border border-royal-borderGold rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm">
                PLAYER {formatPlayerNumber(player.playerNumber)}
              </span>
            ) : null}
            <span className="px-2.5 py-1 bg-royal-maroon/90 backdrop-blur-md rounded-full text-[10px] font-black uppercase tracking-wider text-royal-cream border border-royal-gold/60">
              {player.playerCategory || 'Regular'}
            </span>
          </div>
          {player.isVerified && (
            <span className="p-1 bg-royal-emerald text-royal-cream rounded-full shadow-xs border border-royal-gold/70 shrink-0" title="Verified Profile">
              <ShieldCheck className="w-3 h-3" />
            </span>
          )}
        </div>

        {/* Retained / Sold Overlay Ribbon */}
        {retained ? (
          <div className="absolute bottom-2 right-2 px-3 py-1 bg-[#D99A27] text-[#3B090D] rounded-xl text-xs font-black shadow-md flex items-center gap-1.5 border border-[#FFF7E6]/70">
            <span>RETAINED: {retained.team?.abbreviation || retained.team?.name}</span>
          </div>
        ) : purchase ? (
          <div className="absolute bottom-2 right-2 px-3 py-1 bg-royal-emerald/95 backdrop-blur-md text-royal-softCream rounded-xl text-xs font-black shadow-md flex items-center gap-1.5 border border-royal-gold/70">
            <span>SOLD: {purchase.team?.name}</span>
          </div>
        ) : null}
      </div>

      {/* Body details */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-royal-red font-mono">
              {roleName}
            </span>
            <span className="text-xs text-admin-muted font-semibold">
              {player.city ? `${player.city}` : ''} {player.age ? `• Age ${player.age}` : ''}
            </span>
          </div>

          <h3 className="text-lg font-black text-royal-brown tracking-tight mt-1 line-clamp-1 group-hover:text-royal-red transition-colors">
            {player.fullName}
          </h3>

          {/* Role-Specific Available Cricket Stats */}
          {(() => {
            const availStats = getVisiblePlayerStats(player).slice(0, 3);
            if (availStats.length === 0) {
              return (
                <div className="mt-3 p-2.5 bg-royal-softCream/90 rounded-2xl border border-royal-borderGold/40 text-center text-[11px] text-admin-muted font-semibold">
                  Core Auction Profile • {roleName}
                </div>
              );
            }
            return (
              <div
                className="grid gap-2 mt-3 p-2.5 bg-royal-softCream/90 rounded-2xl border border-royal-borderGold/40 text-center"
                style={{ gridTemplateColumns: `repeat(${availStats.length}, minmax(0, 1fr))` }}
              >
                {availStats.map((st) => (
                  <div key={st.key}>
                    <span className="text-[9px] uppercase font-bold text-admin-muted block truncate">{st.label}</span>
                    <span className="text-xs font-black text-royal-brown">{String(st.value)}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>

        {/* Base Price & Action Footer */}
        <div className="mt-4 pt-3 border-t border-royal-borderGold/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-admin-muted block">Base Price</span>
            <span className="text-base font-black text-royal-emerald tabular-nums">
              ₹{Number(player.basePrice).toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {onViewProfile && (
              <button
                onClick={onViewProfile}
                className="p-2 text-royal-brown hover:text-royal-red hover:bg-royal-cream rounded-xl transition-colors border border-transparent hover:border-royal-borderGold/60"
                title="View Full Profile"
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            {!player.isVerified && onVerify && (
              <button
                onClick={onVerify}
                className="px-2.5 py-1.5 bg-royal-gold/25 hover:bg-royal-gold/40 text-royal-brown border border-royal-borderGold/60 rounded-xl text-xs font-bold transition-colors"
              >
                Verify
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
