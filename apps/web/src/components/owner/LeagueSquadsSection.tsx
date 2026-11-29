'use client';

import React, { useState, useMemo } from 'react';
import { Users, Eye, X, ShieldCheck, Wallet } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import type { LeagueTeamPublic } from './LeagueFinancialsSection';

interface LeagueSquadsSectionProps {
  teams: LeagueTeamPublic[];
  myTeamId?: string;
  selectedTeamModal: LeagueTeamPublic | null;
  onOpenTeamModal: (team: LeagueTeamPublic | null) => void;
}

export function LeagueSquadsSection({
  teams,
  myTeamId,
  selectedTeamModal,
  onOpenTeamModal
}: LeagueSquadsSectionProps) {
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  const filteredPurchases = useMemo(() => {
    const list = selectedTeamModal?.purchases || [];
    if (roleFilter === 'ALL') return list;
    return list.filter((p: any) => p.player?.role === roleFilter);
  }, [selectedTeamModal, roleFilter]);

  return (
    <div className="space-y-5 animate-fade-in my-3">
      {/* Header Banner */}
      <div className="bg-[#061638]/95 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-blue-500/20 mb-5">
          <div>
            <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-[9px] font-black uppercase tracking-wider text-sky-300">
              LEAGUE INTELLIGENCE • ALL PARTICIPATING FRANCHISES
            </span>
            <h3 className="text-lg font-black text-white uppercase tracking-tight mt-1">
              League Franchise Squads ({teams.length})
            </h3>
            <p className="text-xs text-slate-400">
              Inspect every competitor&apos;s public squad composition, acquired players, and purse standing.
            </p>
          </div>
        </div>

        {/* Franchise Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {teams.map((team) => {
            const isMine = team.id === myTeamId;
            return (
              <div
                key={team.id}
                className={`rounded-3xl p-5 border flex flex-col justify-between space-y-4 transition-all ${
                  isMine
                    ? 'bg-[#081f4d] border-emerald-400/50 shadow-xl'
                    : 'bg-[#030d22]/90 border-blue-500/25 hover:border-[#126BFF]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-blue-500/15">
                    <div className="flex items-center gap-3 min-w-0">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        color={team.color}
                        size="lg"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-black text-base text-white truncate uppercase">
                            {team.name}
                          </h4>
                          {isMine && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-black text-emerald-300 shrink-0">
                              MY TEAM
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono font-bold text-sky-400">
                          {team.abbreviation} • {team.squadCount} / {team.maxSquadLimit} Players
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[9px] uppercase font-black text-slate-400 block">
                        Remaining
                      </span>
                      <span className="text-lg font-black text-emerald-400 tabular-nums">
                        ₹{team.remainingPurse.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Role Composition Pills */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-[#061638] border border-blue-500/20">
                      <span className="text-[9px] font-black text-slate-400 block">BAT</span>
                      <span className="text-sm font-black text-white">
                        {team.squadComposition.batsmen}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#061638] border border-blue-500/20">
                      <span className="text-[9px] font-black text-slate-400 block">BWL</span>
                      <span className="text-sm font-black text-white">
                        {team.squadComposition.bowlers}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#061638] border border-blue-500/20">
                      <span className="text-[9px] font-black text-slate-400 block">ALL-R</span>
                      <span className="text-sm font-black text-white">
                        {team.squadComposition.allRounders}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#061638] border border-blue-500/20">
                      <span className="text-[9px] font-black text-slate-400 block">WK</span>
                      <span className="text-sm font-black text-white">
                        {team.squadComposition.wicketKeepers}
                      </span>
                    </div>
                  </div>

                  {/* Top Recent Signings Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase text-slate-400">
                      <span>Acquired Players ({team.squadCount})</span>
                      <span className="text-[#F5C65A]">
                        Spent: ₹{team.spentPurse.toLocaleString()} ({team.spendingPercent}%)
                      </span>
                    </div>
                    {team.purchases.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-2">
                        No acquisitions completed yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {team.purchases.slice(0, 3).map((pur: any) => (
                          <div
                            key={pur.id}
                            className="px-3 py-1.5 rounded-xl bg-[#061638] border border-blue-500/15 flex items-center justify-between text-xs"
                          >
                            <span className="font-bold text-white truncate">
                              {pur.player?.fullName}
                            </span>
                            <span className="font-mono font-black text-emerald-400 shrink-0">
                              ₹{Number(pur.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ))}
                        {team.purchases.length > 3 && (
                          <p className="text-[10px] text-sky-300 font-bold text-center">
                            +{team.purchases.length - 3} more players in full squad view
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('ALL');
                    onOpenTeamModal(team);
                  }}
                  className="w-full py-2.5 bg-[#126BFF] hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Inspect Full Squad &amp; Compare</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Shared Public Franchise Squad Modal (with Cross-Franchise Comparison Switcher) */}
      {selectedTeamModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => onOpenTeamModal(null)}
        >
          <div
            className="bg-[#0B2144] border border-blue-500/35 rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl text-left space-y-5 relative max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => onOpenTeamModal(null)}
              aria-label="Close squad inspector"
              className="absolute right-5 top-5 text-[#AFC4E4] hover:text-white transition-colors p-1.5 rounded-xl bg-[#06152F]/80 border border-blue-500/20 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Quick Franchise Switcher for Squad Comparison */}
            {teams.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 pr-10">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onOpenTeamModal(t);
                      setRoleFilter('ALL');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 transition-all flex items-center gap-1.5 border cursor-pointer ${
                      t.id === selectedTeamModal.id
                        ? 'bg-[#1677FF] text-white border-blue-400 shadow-md'
                        : 'bg-[#06152F]/80 text-[#AFC4E4] hover:text-white border-blue-500/20'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: t.color || '#1677FF' }}
                    />
                    <span>{t.abbreviation}</span>
                    {t.id === myTeamId && <span className="text-[9px] text-emerald-300">(YOU)</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-blue-500/20">
              <div className="flex items-center gap-3.5">
                <TeamShield
                  abbreviation={selectedTeamModal.abbreviation}
                  color={selectedTeamModal.color}
                  size="lg"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-black text-white">{selectedTeamModal.name}</h3>
                    {selectedTeamModal.id === myTeamId && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase">
                        MY FRANCHISE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#AFC4E4] flex items-center gap-1.5 mt-0.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
                    <span>Public Tournament Squad View • No private data exposed</span>
                  </p>
                </div>
              </div>

              <div className="bg-[#06152F] px-4 py-2.5 rounded-2xl border border-blue-500/20 text-right shrink-0">
                <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                  Squad Size
                </span>
                <span className="text-lg font-black text-[#F5C65A]">
                  {selectedTeamModal.squadCount} / {selectedTeamModal.maxSquadLimit} Players
                </span>
              </div>
            </div>

            {/* Purse & Composition Summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#06152F] p-3 rounded-2xl border border-blue-500/15">
                <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                  Initial Purse
                </span>
                <span className="text-sm sm:text-base font-black text-white tabular-nums">
                  ₹{selectedTeamModal.initialPurse.toLocaleString()}
                </span>
              </div>
              <div className="bg-[#06152F] p-3 rounded-2xl border border-blue-500/15">
                <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                  Total Spent ({selectedTeamModal.spendingPercent}%)
                </span>
                <span className="text-sm sm:text-base font-black text-[#F5C65A] tabular-nums">
                  ₹{selectedTeamModal.spentPurse.toLocaleString()}
                </span>
              </div>
              <div className="bg-[#06152F] p-3 rounded-2xl border border-blue-500/15">
                <span className="text-[10px] font-bold uppercase text-[#AFC4E4] block">
                  Remaining Purse
                </span>
                <span className="text-sm sm:text-base font-black text-emerald-400 tabular-nums">
                  ₹{selectedTeamModal.remainingPurse.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Role Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'ALL', label: `All (${selectedTeamModal.purchases.length})` },
                { id: 'BATSMAN', label: `Batsmen (${selectedTeamModal.squadComposition.batsmen})` },
                { id: 'BOWLER', label: `Bowlers (${selectedTeamModal.squadComposition.bowlers})` },
                { id: 'ALL_ROUNDER', label: `All-rounders (${selectedTeamModal.squadComposition.allRounders})` },
                { id: 'WICKET_KEEPER', label: `Wicketkeepers (${selectedTeamModal.squadComposition.wicketKeepers})` }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    roleFilter === tab.id
                      ? 'bg-[#1677FF] text-white'
                      : 'bg-[#06152F] text-[#AFC4E4] hover:text-white border border-blue-500/15'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Acquired Players List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[180px]">
              {filteredPurchases.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredPurchases.map((pur: any) => (
                    <div
                      key={pur.id}
                      className="p-3 bg-[#06152F] rounded-2xl border border-blue-500/15 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-[#0B2144] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-sm">
                          {pur.player?.photoUrl ? (
                            <img
                              src={pur.player.photoUrl}
                              alt={pur.player.fullName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            pur.player?.fullName?.charAt(0) || '🏏'
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="font-black text-white text-xs block truncate">
                            {pur.player?.fullName}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                              {String(pur.player?.role || '').replace(/_/g, ' ')}
                            </span>
                            {pur.player?.playerCategory && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[9px] font-bold">
                                {pur.player.playerCategory}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[9px] text-gray-400 uppercase font-bold block">
                          Paid
                        </span>
                        <span className="font-mono font-black text-emerald-400 text-xs tabular-nums">
                          ₹{Number(pur.purchasePrice).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-slate-400 bg-[#06152F] rounded-2xl border border-blue-500/15 flex flex-col items-center gap-2">
                  <Users className="w-7 h-7 text-blue-400/50" />
                  <span>
                    {selectedTeamModal.purchases.length === 0
                      ? 'This franchise has not acquired any players yet.'
                      : 'No acquired players match the selected role filter.'}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-blue-500/15 flex items-center justify-between gap-3">
              <span className="text-[11px] text-[#AFC4E4] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#F5C65A]" />
                <span>Synced with live auction ledger</span>
              </span>
              <button
                type="button"
                onClick={() => onOpenTeamModal(null)}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
