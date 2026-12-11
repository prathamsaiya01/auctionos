'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  Wallet,
  X
} from 'lucide-react';
import {
  DEFAULT_PURSE_ALERT_THRESHOLDS,
  evaluateTeamPurseAlert,
  type PurseAlertStatus,
  type PurseAlertThresholds
} from '@auctionos/auction-engine';
import type { PurseSummary, TeamPurseSnapshot } from '@auctionos/shared';

const THRESHOLDS_STORAGE_KEY = 'auctionos_purse_alert_thresholds';

export interface BidRejectionNotice {
  teamId?: string;
  teamName?: string;
  amount?: number;
  message: string;
}

interface TeamPurseMonitorProps {
  teams: TeamPurseSnapshot[];
  currentBidderTeamId?: string | null;
  candidateBidAmount?: number;
  isLiveLotActive?: boolean;
  bidRejectionError?: BidRejectionNotice | null;
  onDismissBidRejection?: () => void;
}

function formatInr(amount: number): string {
  const safe = Math.max(0, Math.round(Number(amount) || 0));
  return `₹${safe.toLocaleString('en-IN')}`;
}

function toPurseSummary(team: TeamPurseSnapshot): PurseSummary {
  return {
    totalKitty: team.totalKitty,
    amountSpent: team.amountSpent,
    onHold: team.onHold,
    maximumBid: team.maximumBid,
    availableBalance: team.availableBalance,
    playersPurchased: team.squadCount,
    maxSquadSize: team.maxSquadLimit,
    minSquadSize: team.minSquadLimit,
    remainingSlots: team.remainingSlots,
    minBasePrice: team.minBasePrice,
    utilizationPercent: team.utilizationPercent,
    isSquadFull: team.isSquadFull,
    canBid: team.canBid
  };
}

/**
 * Compact, high-density Live Team Purse & Spare Monitor for the Auctioneer Console.
 * Uses authoritative backend snapshots + @auctionos/auction-engine's evaluateTeamPurseAlert
 * without duplicating or altering purse/maximum-bid formulas.
 */
export function TeamPurseMonitor({
  teams,
  currentBidderTeamId,
  candidateBidAmount = 0,
  isLiveLotActive = false,
  bidRejectionError,
  onDismissBidRejection
}: TeamPurseMonitorProps) {
  const [thresholds, setThresholds] = useState<PurseAlertThresholds>(DEFAULT_PURSE_ALERT_THRESHOLDS);
  const [showThresholdConfig, setShowThresholdConfig] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THRESHOLDS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (
          typeof parsed?.nearMaxBidRatio === 'number' &&
          typeof parsed?.lowSpareKittyRatio === 'number'
        ) {
          setThresholds({
            nearMaxBidRatio: Math.max(0.5, Math.min(0.99, parsed.nearMaxBidRatio)),
            lowSpareKittyRatio: Math.max(0.02, Math.min(0.5, parsed.lowSpareKittyRatio))
          });
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const updateThresholds = (next: PurseAlertThresholds) => {
    setThresholds(next);
    try {
      window.localStorage.setItem(THRESHOLDS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage access errors
    }
  };

  const rows = useMemo(() => {
    return teams.map((team) => {
      const summary = toPurseSummary(team);
      const isLeadingTeam = Boolean(currentBidderTeamId && team.teamId === currentBidderTeamId);
      const effectiveCandidate = isLiveLotActive && !isLeadingTeam ? candidateBidAmount : 0;
      const alert: PurseAlertStatus = evaluateTeamPurseAlert(
        summary,
        effectiveCandidate,
        thresholds
      );

      const totalKitty = Math.max(1, team.totalKitty);
      const spentPct = Math.min(100, Math.round((team.amountSpent / totalKitty) * 100));
      const reservePct = Math.min(
        Math.max(0, 100 - spentPct),
        Math.round((Math.min(team.availableBalance, team.onHold) / totalKitty) * 100)
      );
      const sparePct = Math.max(0, 100 - spentPct - reservePct);

      return {
        team,
        alert,
        isLeadingTeam,
        spentPct,
        reservePct,
        sparePct
      };
    });
  }, [teams, currentBidderTeamId, candidateBidAmount, isLiveLotActive, thresholds]);

  const alertCounts = useMemo(() => {
    let red = 0;
    let amber = 0;
    let green = 0;
    for (const row of rows) {
      if (row.alert.tone === 'red') red++;
      else if (row.alert.tone === 'amber') amber++;
      else green++;
    }
    return { red, amber, green };
  }, [rows]);

  if (!teams || teams.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Live Team Purse & Spare Monitor"
      className="parchment-surface border-2 border-royal-gold/70 rounded-2xl p-3 sm:p-4 shadow-xl"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-royal-borderGold/60">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#781B20] text-[#F8E6AE] border border-[#D4AF37]/70 shadow-xs">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-serif-royal text-xs sm:text-sm font-black uppercase tracking-[0.14em] text-royal-brown leading-tight">
              Live Team Purse &amp; Spare Monitor
            </h2>
            <p className="text-[10px] font-semibold text-royal-muted">
              Authoritative Remaining Purse • On Hold Reserve • Spare Capacity • Max Permissible Next Bid
              {isLiveLotActive && candidateBidAmount > 0 && (
                <span className="ml-1.5 text-[#781B20] font-black">
                  • Evaluating Next Bid {formatInr(candidateBidAmount)}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-black">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {alertCounts.green} Safe
          </span>
          {alertCounts.amber > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[10px] font-black">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              {alertCounts.amber} Near Limit
            </span>
          )}
          {alertCounts.red > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 border border-red-300 text-red-800 text-[10px] font-black">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              {alertCounts.red} Critical / Blocked
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowThresholdConfig((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-royal-softCream hover:bg-white border border-royal-borderGold text-[10px] font-black uppercase tracking-wider text-royal-brown transition-colors cursor-pointer"
            title="Configure purse alert thresholds"
          >
            <SlidersHorizontal className="w-3 h-3 text-[#781B20]" />
            Thresholds
          </button>
        </div>
      </div>

      {/* Collapsible Threshold Settings */}
      {showThresholdConfig && (
        <div className="mt-2.5 p-2.5 rounded-xl bg-royal-softCream/90 border border-royal-borderGold flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 font-bold text-royal-brown">
              <span className="text-[11px]">Near Max Bid Alert (%):</span>
              <input
                type="number"
                min={50}
                max={99}
                value={Math.round(thresholds.nearMaxBidRatio * 100)}
                onChange={(e) =>
                  updateThresholds({
                    ...thresholds,
                    nearMaxBidRatio: Math.max(0.5, Math.min(0.99, Number(e.target.value || 85) / 100))
                  })
                }
                className="w-14 px-1.5 py-0.5 rounded border border-royal-borderGold bg-white text-center font-black tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 font-bold text-royal-brown">
              <span className="text-[11px]">Low Spare Alert (% of Total Purse):</span>
              <input
                type="number"
                min={2}
                max={50}
                value={Math.round(thresholds.lowSpareKittyRatio * 100)}
                onChange={(e) =>
                  updateThresholds({
                    ...thresholds,
                    lowSpareKittyRatio: Math.max(
                      0.02,
                      Math.min(0.5, Number(e.target.value || 12) / 100)
                    )
                  })
                }
                className="w-14 px-1.5 py-0.5 rounded border border-royal-borderGold bg-white text-center font-black tabular-nums"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => updateThresholds(DEFAULT_PURSE_ALERT_THRESHOLDS)}
            className="text-[10px] font-black uppercase tracking-wider text-[#781B20] hover:underline cursor-pointer"
          >
            Reset Defaults ({Math.round(DEFAULT_PURSE_ALERT_THRESHOLDS.nearMaxBidRatio * 100)}% /{' '}
            {Math.round(DEFAULT_PURSE_ALERT_THRESHOLDS.lowSpareKittyRatio * 100)}%)
          </button>
        </div>
      )}

      {/* Backend Bid Rejection Banner */}
      {bidRejectionError && (
        <div
          role="alert"
          className="mt-2.5 flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-red-50 border-2 border-red-400 text-red-900 shadow-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <div className="text-xs leading-snug">
              <span className="font-black uppercase tracking-wider mr-1.5">Bid Rejected:</span>
              {bidRejectionError.teamName && (
                <span className="font-bold mr-1">[{bidRejectionError.teamName}]</span>
              )}
              <span className="font-semibold">{bidRejectionError.message}</span>
            </div>
          </div>
          {onDismissBidRejection && (
            <button
              type="button"
              onClick={onDismissBidRejection}
              aria-label="Dismiss rejection notice"
              className="p-1 rounded-md hover:bg-red-100 text-red-700 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Dense Franchise Purse Cards Grid */}
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {rows.map(({ team, alert, isLeadingTeam, spentPct, reservePct, sparePct }) => {
          const cardBorder =
            alert.tone === 'red'
              ? 'border-red-300 bg-red-50/45'
              : alert.tone === 'amber'
                ? 'border-amber-300 bg-amber-50/40'
                : 'border-royal-borderGold/70 bg-white/85';

          const badgeClasses =
            alert.tone === 'red'
              ? 'bg-red-100 border-red-300 text-red-800'
              : alert.tone === 'amber'
                ? 'bg-amber-100 border-amber-300 text-amber-900'
                : 'bg-emerald-100 border-emerald-300 text-emerald-800';

          const spareBarColor =
            alert.tone === 'red'
              ? 'bg-red-500'
              : alert.tone === 'amber'
                ? 'bg-amber-500'
                : 'bg-emerald-500';

          return (
            <div
              key={team.teamId}
              className={`rounded-xl border p-2.5 transition-colors shadow-2xs ${cardBorder} ${
                isLeadingTeam ? 'ring-2 ring-[#D4AF37]' : ''
              }`}
            >
              {/* Team Identity + Alert Pill */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {team.logoUrl ? (
                    <img
                      src={team.logoUrl}
                      alt={team.name}
                      className="w-7 h-7 rounded-lg object-cover border border-royal-borderGold bg-white shrink-0"
                    />
                  ) : (
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-black text-white border border-royal-borderGold shrink-0"
                      style={{ backgroundColor: team.color || '#781B20' }}
                    >
                      {team.abbreviation || team.name.slice(0, 3).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-black text-royal-brown truncate">
                        {team.name}
                      </span>
                      {isLeadingTeam && (
                        <span className="px-1.5 py-0.2 rounded bg-[#D4AF37] text-[#410B12] text-[8px] font-black uppercase tracking-wider shrink-0">
                          HIGH BID
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] font-semibold text-royal-muted tabular-nums">
                      <span className="inline-flex items-center gap-0.5">
                        <Users className="w-2.5 h-2.5" />
                        Bought {team.squadCount}/{team.maxSquadLimit}
                      </span>
                      <span>•</span>
                      <span>Need {team.remainingSlots}</span>
                    </div>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-black uppercase tracking-wider shrink-0 ${badgeClasses}`}
                  title={alert.message}
                >
                  {alert.tone === 'red' ? (
                    <ShieldAlert className="w-2.5 h-2.5" />
                  ) : alert.tone === 'amber' ? (
                    <AlertTriangle className="w-2.5 h-2.5" />
                  ) : (
                    <CheckCircle2 className="w-2.5 h-2.5" />
                  )}
                  {alert.label}
                </span>
              </div>

              {/* Financial Figures Grid */}
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10px] tabular-nums">
                <div className="px-2 py-1 rounded-lg bg-royal-softCream/75 border border-royal-borderGold/40">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-royal-muted">
                    Total Purse
                  </span>
                  <span className="font-black text-royal-brown">{formatInr(team.totalKitty)}</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-royal-softCream/75 border border-royal-borderGold/40">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-royal-muted">
                    Spent
                  </span>
                  <span className="font-black text-[#781B20]">{formatInr(team.amountSpent)}</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-royal-softCream/75 border border-royal-borderGold/40">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-royal-muted">
                    Remaining
                  </span>
                  <span className="font-black text-royal-brown">
                    {formatInr(team.availableBalance)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-royal-softCream/75 border border-royal-borderGold/40">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-royal-muted">
                    On Hold ({team.remainingSlots})
                  </span>
                  <span className="font-black text-amber-800">{formatInr(team.onHold)}</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-royal-softCream/75 border border-royal-borderGold/40">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-royal-muted">
                    Spare Purse
                  </span>
                  <span
                    className={`font-black ${
                      alert.tone === 'red'
                        ? 'text-red-700'
                        : alert.tone === 'amber'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {formatInr(alert.sparePurse)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#410B12] text-[#F8E6AE] border border-[#D4AF37]/60">
                  <span className="block text-[8px] font-bold uppercase tracking-wider text-[#D4AF37]">
                    Max Next Bid
                  </span>
                  <span className="font-black">{formatInr(team.maximumBid)}</span>
                </div>
              </div>

              {/* Horizontal Spare Purse & Utilization Progress Bar */}
              <div className="mt-2">
                <div
                  className="h-2.5 w-full rounded-full overflow-hidden bg-slate-200 flex border border-royal-borderGold/40"
                  title={`Spent: ${formatInr(team.amountSpent)} (${spentPct}%) | On Hold Reserve: ${formatInr(
                    team.onHold
                  )} (${reservePct}%) | Spare Balance: ${formatInr(alert.sparePurse)} (${sparePct}%)`}
                >
                  {spentPct > 0 && (
                    <div
                      className="h-full bg-[#781B20] transition-all duration-300"
                      style={{ width: `${spentPct}%` }}
                    />
                  )}
                  {reservePct > 0 && (
                    <div
                      className="h-full bg-amber-300/90 transition-all duration-300"
                      style={{ width: `${reservePct}%` }}
                    />
                  )}
                  {sparePct > 0 && (
                    <div
                      className={`h-full ${spareBarColor} transition-all duration-300`}
                      style={{ width: `${sparePct}%` }}
                    />
                  )}
                </div>

                <div className="mt-1 flex items-center justify-between text-[9px] font-bold tabular-nums text-royal-muted">
                  <span>
                    Used {spentPct}% ({formatInr(team.amountSpent)})
                  </span>
                  <span>
                    Reserve {formatInr(team.onHold)} • Spare {formatInr(alert.sparePurse)}
                  </span>
                </div>
              </div>

              {/* Contextual Alert Message when Warning / Critical */}
              {alert.tone !== 'green' && (
                <p
                  className={`mt-1.5 text-[10px] font-bold leading-snug ${
                    alert.tone === 'red' ? 'text-red-700' : 'text-amber-800'
                  }`}
                >
                  {alert.message}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
