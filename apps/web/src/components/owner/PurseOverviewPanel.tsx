'use client';

import React from 'react';
import {
  Wallet,
  TrendingDown,
  Lock,
  Sparkles,
  PiggyBank,
  Users,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert
} from 'lucide-react';
import { PurseSummary, formatPurseAmount } from '@auctionos/shared';

interface PurseOverviewPanelProps {
  purse: PurseSummary;
  currency?: string;
  teamColor?: string | null;
  nextBidAmount?: number;
  hasActiveLot?: boolean;
}

export function PurseOverviewPanel({
  purse,
  currency = 'INR',
  teamColor,
  nextBidAmount,
  hasActiveLot = false
}: PurseOverviewPanelProps) {
  const {
    totalKitty,
    amountSpent,
    onHold,
    maximumBid,
    availableBalance,
    playersPurchased,
    maxSquadSize,
    remainingSlots,
    minBasePrice,
    utilizationPercent,
    isSquadFull,
    retainedCount = 0,
    retainedSpent = 0,
    auctionSpent = 0
  } = purse;

  const spentPct = totalKitty > 0 ? Math.min(100, (amountSpent / totalKitty) * 100) : 0;
  const onHoldPct =
    totalKitty > 0 ? Math.min(Math.max(0, 100 - spentPct), (onHold / totalKitty) * 100) : 0;
  const headroomPct = Math.max(0, 100 - spentPct - onHoldPct);
  const squadPct =
    maxSquadSize > 0 ? Math.min(100, Math.round((playersPurchased / maxSquadSize) * 100)) : 0;

  const nextBidExceedsMax =
    hasActiveLot &&
    typeof nextBidAmount === 'number' &&
    nextBidAmount > 0 &&
    nextBidAmount > maximumBid;

  return (
    <section
      aria-label="Automated Purse Overview"
      className="my-3 parchment-surface border-2 border-[#B77B28] rounded-3xl p-4 sm:p-5 shadow-2xl space-y-4"
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[#B77B28]/35">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#560D12] border border-[#F0C56C]/60 flex items-center justify-center text-[#F0C56C] shrink-0 shadow">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-[#452016] font-display leading-tight">
              Automated Purse Tracker
            </h2>
            <p className="text-[11px] text-[#6E3B1F] font-semibold">
              Live financial position • Reserve rule: {formatPurseAmount(minBasePrice, currency)} / remaining slot
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-black text-[#452016] tabular-nums">
            <Users className="w-3.5 h-3.5 text-[#075C4C]" />
            <span>
              Squad: {playersPurchased}/{maxSquadSize}
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border tabular-nums ${
              isSquadFull
                ? 'bg-[#8D1619] text-[#FFF7E6] border-[#F0C56C]/60'
                : 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]/50'
            }`}
          >
            {isSquadFull
              ? 'Squad Full'
              : `${remainingSlots} Slot${remainingSlots === 1 ? '' : 's'} Open`}
          </span>
        </div>
      </div>

      {/* 5 Core Financial Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* 1. Total Kitty */}
        <div className="bg-[#FFFDF7] border border-[#B77B28]/60 rounded-2xl p-3.5 shadow-inner flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] uppercase font-black text-[#6E3B1F] tracking-wider">
              Total Kitty
            </span>
            <PiggyBank className="w-3.5 h-3.5 text-[#B77B28] shrink-0" />
          </div>
          <div
            data-testid="purse-total-kitty"
            className="text-xl sm:text-2xl font-black text-[#452016] tabular-nums mt-1 font-display"
          >
            {formatPurseAmount(totalKitty, currency)}
          </div>
          <span className="text-[10px] text-[#6E3B1F] mt-1 font-semibold">
            Allocated team budget
          </span>
        </div>

        {/* 2. Amount Spent */}
        <div className="bg-[#FFFDF7] border border-[#B77B28]/60 rounded-2xl p-3.5 shadow-inner flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] uppercase font-black text-[#6E3B1F] tracking-wider">
              Amount Spent
            </span>
            <TrendingDown className="w-3.5 h-3.5 text-[#8D1619] shrink-0" />
          </div>
          <div
            data-testid="purse-amount-spent"
            className="text-xl sm:text-2xl font-black text-[#8D1619] tabular-nums mt-1 font-display"
          >
            {formatPurseAmount(amountSpent, currency)}
          </div>
          <span className="text-[10px] text-[#6E3B1F] mt-1 font-semibold">
            Across {playersPurchased} player{playersPurchased === 1 ? '' : 's'}
            {retainedCount > 0 && (
              <span className="block text-[9px] text-[#8F5312] font-bold">
                Retained: {formatPurseAmount(retainedSpent, currency)} ({retainedCount}) • Auction: {formatPurseAmount(auctionSpent, currency)}
              </span>
            )}
          </span>
        </div>

        {/* 3. On Hold */}
        <div className="bg-[#FFFDF7] border border-[#B77B28]/60 rounded-2xl p-3.5 shadow-inner flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] uppercase font-black text-[#6E3B1F] tracking-wider">
              On Hold
            </span>
            <Lock className="w-3.5 h-3.5 text-[#D99A27] shrink-0" />
          </div>
          <div
            data-testid="purse-on-hold"
            className="text-xl sm:text-2xl font-black text-[#8F5312] tabular-nums mt-1 font-display"
          >
            {formatPurseAmount(onHold, currency)}
          </div>
          <span className="text-[10px] text-[#6E3B1F] mt-1 font-semibold tabular-nums">
            {remainingSlots} × {formatPurseAmount(minBasePrice, currency)}
          </span>
        </div>

        {/* 4. Available Balance */}
        <div className="bg-[#FFFDF7] border border-[#B77B28]/60 rounded-2xl p-3.5 shadow-inner flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] uppercase font-black text-[#6E3B1F] tracking-wider">
              Available Balance
            </span>
            <Wallet className="w-3.5 h-3.5 text-[#075C4C] shrink-0" />
          </div>
          <div
            data-testid="purse-available-balance"
            className="text-xl sm:text-2xl font-black text-[#075C4C] tabular-nums mt-1 font-display"
          >
            {formatPurseAmount(availableBalance, currency)}
          </div>
          <span className="text-[10px] text-[#6E3B1F] mt-1 font-semibold">
            Unspent balance
          </span>
        </div>

        {/* 5. Maximum Bid (Distinct Visual Emphasis) */}
        <div
          className={`col-span-2 sm:col-span-1 rounded-2xl p-3.5 shadow-xl border-2 flex flex-col justify-between relative overflow-hidden ${
            isSquadFull
              ? 'bg-gradient-to-br from-[#560D12] to-[#3B090D] border-[#B77B28] text-[#FFF7E6]'
              : nextBidExceedsMax
                ? 'bg-gradient-to-br from-[#8D1619] to-[#560D12] border-[#F0C56C] text-[#FFF7E6] ring-2 ring-[#F0C56C]/35'
                : 'bg-gradient-to-br from-[#075C4C] to-[#053D32] border-[#F0C56C] text-[#FFF7E6] ring-2 ring-[#F0C56C]/35'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] uppercase font-black text-[#F0C56C] tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Maximum Bid</span>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-black/25 text-[8px] font-black uppercase tracking-widest text-[#FFF7E6]">
              NEXT PLAYER
            </span>
          </div>
          <div
            data-testid="purse-maximum-bid"
            className="text-2xl sm:text-3xl font-black text-[#FFF7E6] tabular-nums mt-1 font-display"
          >
            {formatPurseAmount(maximumBid, currency)}
          </div>
          <span className="text-[10px] text-[#FFF0CB] mt-1 font-bold">
            {isSquadFull
              ? 'Max squad reached'
              : 'Max allowed bid right now'}
          </span>
        </div>
      </div>

      {/* Visual Purse Utilization & Squad Progress */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
        {/* Purse Utilization Segmented Bar */}
        <div className="md:col-span-8 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-2xl p-3 space-y-2 shadow-inner">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[#452016]">
            <span className="uppercase tracking-wider text-[10px] font-black text-[#6E3B1F]">
              Purse Utilization ({utilizationPercent}% Spent)
            </span>
            <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 text-[#8D1619]">
                <span className="w-2 h-2 rounded-full bg-[#B51E22]" />
                Spent ({Math.round(spentPct)}%)
              </span>
              <span className="inline-flex items-center gap-1 text-[#8F5312]">
                <span className="w-2 h-2 rounded-full bg-[#D99A27]" />
                On Hold ({Math.round(onHoldPct)}%)
              </span>
              <span className="inline-flex items-center gap-1 text-[#075C4C]">
                <span className="w-2 h-2 rounded-full bg-[#075C4C]" />
                Bid Headroom ({Math.round(headroomPct)}%)
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-label="Purse utilization breakdown"
            aria-valuenow={utilizationPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3 w-full rounded-full bg-[#EBD29D] overflow-hidden flex border border-[#B77B28]/45"
          >
            {spentPct > 0 && (
              <div
                className="h-full bg-gradient-to-r from-[#8D1619] to-[#B51E22] transition-all duration-500"
                style={{ width: `${spentPct}%` }}
                title={`Amount Spent: ${formatPurseAmount(amountSpent, currency)}`}
              />
            )}
            {onHoldPct > 0 && (
              <div
                className="h-full bg-[#D99A27] transition-all duration-500"
                style={{ width: `${onHoldPct}%` }}
                title={`On Hold: ${formatPurseAmount(onHold, currency)}`}
              />
            )}
            {headroomPct > 0 && (
              <div
                className="h-full bg-[#075C4C] transition-all duration-500"
                style={{ width: `${headroomPct}%` }}
                title={`Maximum Bid Headroom: ${formatPurseAmount(maximumBid, currency)}`}
              />
            )}
          </div>
        </div>

        {/* Squad Slots Progress */}
        <div className="md:col-span-4 bg-[#FFFDF7] border border-[#B77B28]/50 rounded-2xl p-3 space-y-2 shadow-inner">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#6E3B1F]">
            <span>Squad Slots</span>
            <span className="text-[#452016] tabular-nums">
              {playersPurchased}/{maxSquadSize} Filled • {remainingSlots} Left
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-[#EBD29D] overflow-hidden border border-[#B77B28]/45">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${squadPct}%`,
                backgroundColor: teamColor || '#075C4C'
              }}
            />
          </div>
        </div>
      </div>

      {/* Live Bid Eligibility Strip */}
      {hasActiveLot && (
        <div
          className={`rounded-xl px-3.5 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 border ${
            isSquadFull
              ? 'bg-[#B51E22]/15 border-[#B51E22]/50 text-[#8D1619]'
              : nextBidExceedsMax
                ? 'bg-[#D99A27]/20 border-[#B77B28] text-[#6E3B1F]'
                : 'bg-[#075C4C]/12 border-[#075C4C]/40 text-[#075C4C]'
          }`}
        >
          <div className="flex items-center gap-2">
            {isSquadFull ? (
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#8D1619]" />
            ) : nextBidExceedsMax ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#8D1619]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#075C4C]" />
            )}
            <span>
              {isSquadFull
                ? `Maximum squad size (${playersPurchased}/${maxSquadSize}) reached. Bidding is locked for your franchise.`
                : nextBidExceedsMax
                  ? `Next bid tier (${formatPurseAmount(nextBidAmount, currency)}) exceeds your Maximum Bid (${formatPurseAmount(maximumBid, currency)}).`
                  : `Bidding eligible: you can bid up to ${formatPurseAmount(maximumBid, currency)} while keeping ${formatPurseAmount(onHold, currency)} on hold.`}
            </span>
          </div>
          {typeof nextBidAmount === 'number' && nextBidAmount > 0 && !isSquadFull && (
            <span className="font-mono text-[11px] font-black tabular-nums">
              Next Tier: {formatPurseAmount(nextBidAmount, currency)}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
