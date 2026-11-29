'use client';

import React, { useRef, useState } from 'react';
import { Trophy, Download, Check, Sparkles, ExternalLink } from 'lucide-react';
import { TeamShield } from './TeamShield';

export interface SoldPosterData {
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
}

interface SoldPosterProps {
  data: SoldPosterData;
  showDownloadButton?: boolean;
  className?: string;
}

export function SoldPoster({
  data,
  showDownloadButton = true,
  className = ''
}: SoldPosterProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  const handleDownload = () => {
    setIsDownloading(true);

    try {
      // Create off-screen canvas with 1200x1500 resolution for crystal clear print/social quality
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        setIsDownloading(false);
        return;
      }

      // 1. Deep Stadium Navy Gradient Background
      const bgGrad = ctx.createRadialGradient(540, 400, 50, 540, 675, 800);
      bgGrad.addColorStop(0, '#092557');
      bgGrad.addColorStop(0.5, '#051638');
      bgGrad.addColorStop(1, '#020b1f');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1080, 1350);

      // 2. Stadium Floodlight Flares
      const flareLeft = ctx.createRadialGradient(100, 100, 0, 100, 100, 500);
      flareLeft.addColorStop(0, 'rgba(56, 189, 248, 0.4)');
      flareLeft.addColorStop(1, 'transparent');
      ctx.fillStyle = flareLeft;
      ctx.fillRect(0, 0, 1080, 1350);

      const flareRight = ctx.createRadialGradient(980, 100, 0, 980, 100, 500);
      flareRight.addColorStop(0, 'rgba(255, 24, 61, 0.3)');
      flareRight.addColorStop(1, 'transparent');
      ctx.fillStyle = flareRight;
      ctx.fillRect(0, 0, 1080, 1350);

      // 3. Golden Outer Border
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 14;
      ctx.strokeRect(30, 30, 1020, 1290);

      ctx.strokeStyle = '#126BFF';
      ctx.lineWidth = 3;
      ctx.strokeRect(45, 45, 990, 1260);

      // 4. Header Branding
      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('SHREE GOREGAON KVO JAIN PRAGATI MANDAL • GKUG', 540, 95);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 italic 52px sans-serif';
      ctx.fillText(data.tournamentName || 'GOKUL CUP 2027', 540, 155);

      // Red Season 2 Badge
      ctx.fillStyle = '#FF183D';
      ctx.beginPath();
      ctx.roundRect(420, 175, 240, 38, 19);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 italic 20px sans-serif';
      ctx.fillText('SEASON 2 AUCTION', 540, 201);

      // 5. Giant "SOLD" Banner
      const soldGrad = ctx.createLinearGradient(140, 0, 940, 0);
      soldGrad.addColorStop(0, '#B91C1C');
      soldGrad.addColorStop(0.5, '#FF183D');
      soldGrad.addColorStop(1, '#B91C1C');
      ctx.fillStyle = soldGrad;
      ctx.beginPath();
      ctx.roundRect(140, 240, 800, 90, 20);
      ctx.fill();

      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 italic 64px sans-serif';
      ctx.fillText('⚡ OFFICIALLY SOLD ⚡', 540, 308);

      // 6. Player Name & Role
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 56px sans-serif';
      ctx.fillText(data.playerName.toUpperCase(), 540, 780);

      ctx.fillStyle = '#38BDF8';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(
        `${data.playerRole.replace(/_/g, ' ')} • LOT #${data.lotNumber || '07'}`,
        540,
        825
      );

      // 7. Winning Franchise Box
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.beginPath();
      ctx.roundRect(140, 870, 800, 200, 24);
      ctx.fill();
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('ACQUIRED BY FRANCHISE', 540, 915);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 48px sans-serif';
      ctx.fillText(data.winningTeamName.toUpperCase(), 540, 975);

      // 8. Winning Price Box
      ctx.fillStyle = '#FFC928';
      ctx.font = '900 72px sans-serif';
      ctx.fillText(`₹${data.finalPrice.toLocaleString()}`, 540, 1170);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('FINAL WINNING HAMMER PRICE', 540, 1215);

      // 9. Watermark Footer
      ctx.fillStyle = '#64748B';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('OFFICIAL TOURNAMENT LEDGER • VERIFIED BY AUCTIONOS REAL-TIME ENGINE', 540, 1285);

      // Download triggered via data URL
      const link = document.createElement('a');
      link.download = `SOLD_${data.playerName.replace(/\s+/g, '_')}_${data.winningTeamAbbr}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      console.error('Error generating canvas poster:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      ref={cardRef}
      className={`relative rounded-3xl overflow-hidden bg-gradient-to-b from-[#071d47] via-[#04122d] to-[#020b1f] border-2 border-yellow-400/80 shadow-2xl p-6 text-center select-none ${className}`}
    >
      {/* Stadium Ambient Flares */}
      <div className="absolute top-0 left-0 w-48 h-48 bg-sky-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-0 right-0 w-48 h-48 bg-red-500/20 rounded-full blur-3xl pointer-events-none" />

      {/* Header Banner */}
      <div className="relative z-10 pb-3 border-b border-blue-500/30">
        <p className="text-[10px] uppercase font-black tracking-widest text-slate-300">
          SHREE GOREGAON KVO JAIN PRAGATI MANDAL
        </p>
        <h3 className="text-xl sm:text-2xl font-black italic tracking-tight text-white mt-0.5">
          {data.tournamentName || 'GOKUL CUP 2027'}
        </h3>
        <span className="inline-block px-3 py-0.5 bg-[#FF183D] text-white text-[9px] font-black italic tracking-wider rounded-full shadow-[0_0_10px_rgba(255,24,61,0.6)] mt-1">
          SEASON 2 AUCTION
        </span>
      </div>

      {/* SOLD Ribbon Banner */}
      <div className="relative z-10 my-4 py-2.5 bg-gradient-to-r from-[#B91C1C] via-[#FF183D] to-[#B91C1C] rounded-2xl border border-yellow-300/80 shadow-[0_0_25px_rgba(255,24,61,0.7)] flex items-center justify-center gap-2">
        <Trophy className="w-5 h-5 text-yellow-300 fill-yellow-300" />
        <span className="text-xl sm:text-2xl font-black italic tracking-wider text-white drop-shadow-md">
          OFFICIALLY SOLD
        </span>
        <Trophy className="w-5 h-5 text-yellow-300 fill-yellow-300" />
      </div>

      {/* Player Showcase */}
      <div className="relative z-10 my-4 flex flex-col items-center">
        <div className="w-32 h-36 rounded-2xl overflow-hidden bg-gradient-to-tr from-[#020b1f] to-[#0a2352] border-2 border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.4)] flex items-center justify-center mb-3">
          {data.playerPhotoUrl ? (
            <img
              src={data.playerPhotoUrl}
              alt={data.playerName}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-5xl font-black text-sky-400">
              {data.playerName.charAt(0)}
            </div>
          )}
        </div>

        <h4 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tight leading-tight">
          {data.playerName}
        </h4>
        <div className="flex items-center gap-2 mt-1">
          <span className="px-2.5 py-0.5 bg-[#126BFF] text-white text-[10px] font-black uppercase rounded-full">
            {data.playerRole.replace(/_/g, ' ')}
          </span>
          <span className="text-xs font-mono font-bold text-slate-300">
            LOT #{data.lotNumber || '07'}
          </span>
        </div>
      </div>

      {/* Acquiring Team & Hammer Price Strip */}
      <div className="relative z-10 bg-[#06183e]/90 rounded-2xl border border-blue-500/40 p-4 my-4 flex items-center justify-between">
        <div className="flex items-center gap-3 text-left">
          <TeamShield
            abbreviation={data.winningTeamAbbr}
            name={data.winningTeamName}
            color={data.winningTeamColor}
            size="lg"
            className="shrink-0"
          />
          <div>
            <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
              ACQUIRED BY
            </span>
            <span className="text-base sm:text-lg font-black text-white leading-tight uppercase">
              {data.winningTeamName}
            </span>
          </div>
        </div>

        <div className="text-right">
          <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">
            WINNING BID
          </span>
          <span className="text-2xl sm:text-3xl font-black text-emerald-400 tabular-nums drop-shadow-[0_0_10px_rgba(52,211,153,0.5)]">
            ₹{data.finalPrice.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Download Action Button */}
      {showDownloadButton && (
        <div className="relative z-10 pt-2 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="w-full py-2.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_0_20px_rgba(16,185,129,0.5)] transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
          >
            {downloadSuccess ? (
              <>
                <Check className="w-4 h-4 text-white" />
                <span>POSTER DOWNLOADED!</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-white" />
                <span>{isDownloading ? 'GENERATING POSTER...' : 'DOWNLOAD POSTER (PNG)'}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
