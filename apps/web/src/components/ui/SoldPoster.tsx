'use client';

import React, { useState } from 'react';
import { Download, Check } from 'lucide-react';
import { TeamShield } from './TeamShield';

export interface SoldPosterData {
  purchaseId?: string;
  playerName: string;
  playerRole: string;
  playerPhotoUrl?: string | null;
  playerCategory?: string | null;
  winningTeamName: string;
  winningTeamAbbr: string;
  winningTeamColor?: string | null;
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
  const [photoError, setPhotoError] = useState(false);

  const apiBase =
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1\/?$/, '') || 'http://localhost:4000';
  const serverPosterUrl = data.posterUrl
    ? `${apiBase}${data.posterUrl.startsWith('/') ? '' : '/'}${data.posterUrl}`
    : data.purchaseId
      ? `${apiBase}/api/v1/posters/${data.purchaseId}.png`
      : null;

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      // 1. Prefer server-generated official 1199x1312 PNG when available for this committed purchaseId
      if (serverPosterUrl) {
        const res = await fetch(serverPosterUrl);
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.download = `${data.playerName.replace(/\s+/g, '_')}_SOLD_${data.winningTeamAbbr}.png`;
          link.href = url;
          link.click();
          URL.revokeObjectURL(url);
          setDownloadSuccess(true);
          setTimeout(() => setDownloadSuccess(false), 3000);
          setIsDownloading(false);
          return;
        }
      }

      // 2. Fallback: render identical 1199x1312 canvas using approved Canva base plate + photo
      const canvas = document.createElement('canvas');
      canvas.width = 1199;
      canvas.height = 1312;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setIsDownloading(false);
        return;
      }

      ctx.fillStyle = '#F4EDDE';
      ctx.fillRect(0, 0, 1199, 1312);

      const loadImg = (src: string, crossOrigin?: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          if (crossOrigin) img.crossOrigin = crossOrigin;
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = src;
        });

      // Draw tilted player portrait behind Polaroid cutout window (preserving original background!)
      if (data.playerPhotoUrl) {
        const portrait = await loadImg(data.playerPhotoUrl, 'anonymous');
        if (portrait) {
          ctx.save();
          ctx.translate(310, 748);
          ctx.rotate((-5.4 * Math.PI) / 180);
          const bw = 435;
          const bh = 550;
          const scale = Math.max(bw / portrait.width, bh / portrait.height);
          const dw = portrait.width * scale;
          const dh = portrait.height * scale;
          ctx.beginPath();
          ctx.rect(-bw / 2, -bh / 2, bw, bh);
          ctx.clip();
          ctx.drawImage(portrait, -dw / 2, -bh / 2, dw, dh);
          ctx.restore();
        }
      }

      const baseImg = await loadImg('/images/posters/canva-sold-master-base.png');
      if (baseImg) {
        ctx.drawImage(baseImg, 0, 0, 1199, 1312);
      }

      // Category on gold brush dab
      if (data.playerCategory) {
        ctx.save();
        ctx.translate(786, 512);
        ctx.rotate((-4.5 * Math.PI) / 180);
        ctx.fillStyle = '#540D0D';
        ctx.font = 'bold 26px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(data.playerCategory.toUpperCase(), 0, 0);
        ctx.restore();
      }

      // Player Name
      ctx.save();
      ctx.translate(820, 656);
      ctx.rotate((-4.92 * Math.PI) / 180);
      ctx.fillStyle = '#F9E9B8';
      ctx.font = 'bold 84px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(40,6,6,0.65)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 4;
      const words = data.playerName.toUpperCase().split(/\s+/).filter(Boolean);
      if (words.length <= 1) {
        ctx.fillText(words[0] || 'PLAYER', 0, 0, 440);
      } else {
        const mid = Math.ceil(words.length / 2);
        ctx.fillText(words.slice(0, mid).join(' '), 0, -46, 440);
        ctx.fillText(words.slice(mid).join(' '), 0, 46, 440);
      }
      ctx.restore();

      // Winning Team Shield Crest
      ctx.save();
      ctx.translate(682, 938);
      ctx.fillStyle = data.winningTeamColor || '#2563EB';
      ctx.strokeStyle = '#F9E9B8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, -64);
      ctx.lineTo(50, -46);
      ctx.lineTo(48, 12);
      ctx.lineTo(22, 50);
      ctx.lineTo(0, 66);
      ctx.lineTo(-22, 50);
      ctx.lineTo(-48, 12);
      ctx.lineTo(-50, -46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((data.winningTeamAbbr || 'WIN').toUpperCase(), 0, 4);
      ctx.restore();

      // Winning Team Name
      ctx.save();
      ctx.translate(900, 936);
      ctx.rotate((-2.29 * Math.PI) / 180);
      ctx.fillStyle = '#F6F2E4';
      ctx.font = 'italic 900 42px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tWords = data.winningTeamName.toUpperCase().split(/\s+/).filter(Boolean);
      if (tWords.length <= 1) {
        ctx.fillText(tWords[0] || 'FRANCHISE', 0, 0, 265);
      } else {
        const tMid = Math.ceil(tWords.length / 2);
        ctx.fillText(tWords.slice(0, tMid).join(' '), 0, -24, 265);
        ctx.fillText(tWords.slice(tMid).join(' '), 0, 24, 265);
      }
      ctx.restore();

      // Final Sale Price
      ctx.fillStyle = '#F9E9B8';
      ctx.font = 'bold 92px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatInr(data.finalPrice), 580, 1182, 500);

      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const link = document.createElement('a');
      link.download = `${data.playerName.replace(/\s+/g, '_')}_SOLD_${data.winningTeamAbbr}.png`;
      link.href = dataUrl;
      link.click();

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      console.error('Poster download failed:', err);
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
          {data.playerPhotoUrl && !photoError ? (
            <img
              src={data.playerPhotoUrl}
              alt={data.playerName}
              onError={() => setPhotoError(true)}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <span className="text-4xl font-serif font-bold text-[#F9E9B8]">
              {data.playerName?.slice(0, 2).toUpperCase() || 'CR'}
            </span>
          )}
        </div>

        {/* 2. Official Canva Reference Artwork Layer (borders, GKUG + AuctionOS, SOLD, frame, wreaths, Gateway) */}
        <img
          src="/images/posters/canva-sold-master-base.png"
          alt="Official Gokul Cup & AuctionOS SOLD Template"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-10"
          draggable={false}
        />

        {/* 3. Auction Category on Gold Dab */}
        {data.playerCategory && (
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
          style={{
            left: '48.2%',
            top: '41.4%',
            width: '40.8%',
            height: '18.0%',
            transform: 'rotate(-4.92deg)'
          }}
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
            left: '51.8%',
            top: '65.8%',
            width: '10.6%',
            height: '11.4%'
          }}
        >
          <TeamShield
            abbreviation={data.winningTeamAbbr}
            name={data.winningTeamName}
            color={data.winningTeamColor}
            size="md"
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
          className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_0_20px_rgba(16,185,129,0.45)] transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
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
    </div>
  );
}
