'use client';

import React, { useState } from 'react';
import { Download, Check, AlertTriangle } from 'lucide-react';
import {
  OFFICIAL_CANVA_TEMPLATES,
  resolveFranchiseLogoUrl,
  resolvePosterTemplateMetadata
} from '@auctionos/shared';
import { TeamShield } from './TeamShield';
import { ResponsivePlayerImage } from './ResponsivePlayerImage';
import { buildSoldPosterFilename, renderSoldPosterBlob } from '@/lib/soldPosterRenderer';

export interface SoldPosterData {
  playerId?: string;
  purchaseId?: string;
  playerName: string;
  playerRole: string;
  playerPhotoUrl?: string | null;
  playerCategory?: string | null;
  acquisitionType?: string | null;
  posterTemplateRef?: string | null;
  winningTeamName: string;
  winningTeamId?: string | null;
  winningTeamAbbr: string;
  winningTeamOwnerName?: string | null;
  winningTeamColor?: string | null;
  winningTeamLogoUrl?: string | null;
  finalPrice: number;
  lotNumber?: number | string;
  tournamentName?: string;
  posterUrl?: string | null;
}

interface SoldPosterProps {
  data: SoldPosterData;
  showDownloadButton?: boolean;
  className?: string;
}

function formatInr(val: number): string {
  const num = Math.round(Number(val) || 0);
  try {
    return `₹${num.toLocaleString('en-IN')}`;
  } catch {
    return `₹${num.toLocaleString()}`;
  }
}

export function SoldPoster({
  data,
  showDownloadButton = true,
  className = ''
}: SoldPosterProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const effectiveTeamLogoUrl = resolveFranchiseLogoUrl(data.winningTeamLogoUrl, data.winningTeamId);
  const isMarqueePoster =
    data.acquisitionType === 'MARQUEE_DRAFT' ||
    resolvePosterTemplateMetadata(data.posterTemplateRef).key === 'MARQUEE_PLAYER_CARD';
  const basePlateSrc = isMarqueePoster
    ? OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.baseAssetPath
    : OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.baseAssetPath;

  const handleDownload = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const pngBlob = await renderSoldPosterBlob({
        ...data,
        winningTeamLogoUrl: effectiveTeamLogoUrl
      });
      const url = URL.createObjectURL(pngBlob);
      try {
        const link = document.createElement('a');
        link.download = buildSoldPosterFilename(data);
        link.href = url;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err: any) {
      setDownloadError(err?.message || 'Poster download failed. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className={`space-y-3 select-none ${className}`}>
      {/* Faithful 1199x1312 Canva Template Card */}
      <div
        className="relative w-full aspect-[1199/1312] rounded-2xl overflow-hidden bg-[#F4EDDE] shadow-2xl border border-amber-400/50"
        style={{ containerType: 'inline-size' } as React.CSSProperties}
      >
        {/* 1. Player Original Photo (background preserved intact inside tilted Polaroid window) */}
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
            imageId={data.playerId}
            src={data.playerPhotoUrl}
            alt={data.playerName}
            fallbackText={data.playerName}
            className="w-full h-full bg-[#1c263a]"
            objectFit="cover"
            objectPosition="top"
          />
        </div>

        {/* 2. Official Canva Reference Artwork Layer (borders, GKUG + AuctionOS, SOLD, frame, wreaths, Gateway) */}
        <img
          src={basePlateSrc}
          alt={
            isMarqueePoster
              ? 'Official Gokul Cup & AuctionOS MARQUEE Template'
              : 'Official Gokul Cup & AuctionOS SOLD Template'
          }
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-10"
          draggable={false}
        />

        {/* 3. Auction Category on Gold Dab (Regular SOLD & RETAINED posters; Marquee uses MARQUEE STAMP) */}
        {data.playerCategory && !isMarqueePoster && (
          <div
            className="absolute z-20 flex items-center justify-center pointer-events-none"
            style={{
              left: '55.2%',
              top: '37.2%',
              width: '21.5%',
              height: '4.2%',
              transform: 'rotate(-4.5deg)'
            }}
          >
            <span className="font-black uppercase tracking-wider text-[#540D0D] text-[clamp(8px,2.2cqi,15px)] leading-none truncate">
              {data.playerCategory}
            </span>
          </div>
        )}

        {/* 4. Player Name on Crimson Brush */}
        <div
          className="absolute z-20 flex items-center justify-center text-center pointer-events-none px-1"
          style={
            isMarqueePoster
              ? {
                  left: '48.2%',
                  top: '37.5%',
                  width: '41.5%',
                  height: '14.5%',
                  transform: 'rotate(-4.92deg)'
                }
              : {
                  left: '48.2%',
                  top: '41.4%',
                  width: '40.8%',
                  height: '18.0%',
                  transform: 'rotate(-4.92deg)'
                }
          }
        >
          <span
            className="font-serif font-black uppercase text-[#F9E9B8] leading-[0.95] drop-shadow-[0_3px_4px_rgba(40,6,6,0.75)] break-words max-w-full"
            style={{
              fontSize:
                (data.playerName?.length || 0) > 18
                  ? 'clamp(10px, 4.3cqi, 28px)'
                  : (data.playerName?.length || 0) > 13
                    ? 'clamp(12px, 5.1cqi, 34px)'
                    : 'clamp(14px, 6.2cqi, 42px)'
            }}
          >
            {data.playerName}
          </span>
        </div>

        {/* 5. Winning Team Shield Logo inside Laurel Wreaths */}
        <div
          className="absolute z-20 flex items-center justify-center pointer-events-none"
          style={{
            left: '51.3%',
            top: '65.2%',
            width: '11.4%',
            height: '12.2%'
          }}
        >
          <TeamShield
            abbreviation={data.winningTeamAbbr}
            name={data.winningTeamName}
            teamId={data.winningTeamId}
            color={data.winningTeamColor}
            logoUrl={effectiveTeamLogoUrl}
            size="md"
            fill={true}
            variant="crest"
            className="w-full h-full"
          />
        </div>

        {/* 6. Winning Team Name on Teal Banner */}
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
            className="font-black italic uppercase text-[#F6F2E4] leading-[0.98] drop-shadow-[0_2px_3px_rgba(5,20,35,0.8)] break-words max-w-full"
            style={{
              fontSize:
                (data.winningTeamName?.length || 0) > 13
                  ? 'clamp(8px, 2.55cqi, 17px)'
                  : 'clamp(10px, 3.2cqi, 21px)'
            }}
          >
            {data.winningTeamName}
          </span>
        </div>

        {/* 7. Final Hammer Price in Bottom Crimson Medallion */}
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
            className="font-serif font-black text-[#F9E9B8] tabular-nums leading-none drop-shadow-[0_3px_5px_rgba(45,6,6,0.8)]"
            style={{ fontSize: 'clamp(16px, 6.8cqi, 48px)' }}
          >
            {formatInr(data.finalPrice)}
          </span>
        </div>
      </div>

      {/* Manual Download Action Button ONLY (never auto-downloads) */}
      {showDownloadButton && (
        <button
          type="button"
          onClick={handleDownload}
          disabled={isDownloading}
          className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider text-[#FFF7E6] bg-gradient-to-b from-[#075C4C] to-[#073D35] border border-[#F0C56C]/60 hover:brightness-110 shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
        >
          {downloadSuccess ? (
            <>
              <Check className="w-4 h-4 text-white" />
              <span>OFFICIAL POSTER DOWNLOADED!</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4 text-white" />
              <span>{isDownloading ? 'PREPARING POSTER...' : 'DOWNLOAD OFFICIAL POSTER (PNG)'}</span>
            </>
          )}
        </button>
      )}
      {downloadError && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-[11px] font-bold text-red-900 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" />
          <span>{downloadError}</span>
        </div>
      )}
    </div>
  );
}
