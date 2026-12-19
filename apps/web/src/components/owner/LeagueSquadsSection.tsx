'use client';

import React, { useState, useMemo } from 'react';
import { Users, Eye, X, ShieldCheck, Wallet } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { resolveSquadPlayerDetails } from '@/lib/squadPlayerDisplay';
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

  const filteredRetained = useMemo(() => {
    const list = selectedTeamModal?.retainedPlayers || [];
    if (roleFilter === 'ALL') return list;
    return list.filter((r: any) => (r.playerRole || r.player?.role) === roleFilter);
  }, [selectedTeamModal, roleFilter]);

  const filteredPurchases = useMemo(() => {
    const list = selectedTeamModal?.purchases || [];
    if (roleFilter === 'ALL') return list;
    return list.filter((p: any) => p.player?.role === roleFilter);
  }, [selectedTeamModal, roleFilter]);

  return (
    <div className="space-y-5 animate-fade-in my-3">
      {/* Header Banner */}
      <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#B77B28]/35 mb-5">
          <div>
            <span className="px-2 py-0.5 rounded-md bg-[#560D12] border border-[#B77B28]/50 text-[9px] font-black uppercase tracking-wider text-[#F0C56C]">
              LEAGUE INTELLIGENCE • ALL PARTICIPATING FRANCHISES
            </span>
            <h3 className="text-lg font-black text-[#452016] uppercase tracking-tight mt-1 font-display">
              League Franchise Squads ({teams.length})
            </h3>
            <p className="text-xs text-[#6E3B1F]">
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
                className={`rounded-3xl p-5 border-2 flex flex-col justify-between space-y-4 transition-all bg-[#FFFDF7] shadow-md ${
                  isMine
                    ? 'border-[#075C4C]'
                    : 'border-[#B77B28]/65 hover:border-[#8D1619]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#B77B28]/30">
                    <div className="flex items-center gap-3 min-w-0">
                      <TeamShield
                        abbreviation={team.abbreviation}
                        name={team.name}
                        color={team.color}
                        logoUrl={team.logoUrl}
                        size="lg"
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-black text-base text-[#452016] truncate uppercase font-display">
                            {team.name}
                          </h4>
                          {isMine && (
                            <span className="px-2 py-0.5 rounded-full bg-[#075C4C] border border-[#F0C56C]/45 text-[9px] font-black text-[#FFF7E6] shrink-0">
                              MY TEAM
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono font-bold text-[#8D1619]">
                          {team.abbreviation} • {team.squadCount} / {team.maxSquadLimit} Players
                          {(team.retainedCount || team.retainedPlayers?.length || 0) > 0
                            ? ` (${team.retainedCount ?? team.retainedPlayers?.length} Retained)`
                            : ''}
                        </span>
                        {team.ownerName && (
                          <span className="block text-[11px] font-bold text-[#6E3B1F] truncate">
                            Owner: {team.ownerName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[9px] uppercase font-black text-[#6E3B1F] block">
                        Remaining
                      </span>
                      <span className="text-lg font-black text-[#075C4C] tabular-nums">
                        ₹{team.remainingPurse.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {/* Role Composition Pills */}
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div className="p-2 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45">
                      <span className="text-[9px] font-black text-[#6E3B1F] block">BAT</span>
                      <span className="text-sm font-black text-[#452016]">
                        {team.squadComposition.batsmen}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45">
                      <span className="text-[9px] font-black text-[#6E3B1F] block">BWL</span>
                      <span className="text-sm font-black text-[#452016]">
                        {team.squadComposition.bowlers}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45">
                      <span className="text-[9px] font-black text-[#6E3B1F] block">ALL-R</span>
                      <span className="text-sm font-black text-[#452016]">
                        {team.squadComposition.allRounders}
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45">
                      <span className="text-[9px] font-black text-[#6E3B1F] block">WK</span>
                      <span className="text-sm font-black text-[#452016]">
                        {team.squadComposition.wicketKeepers}
                      </span>
                    </div>
                  </div>

                  {/* Top Recent Signings Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-black uppercase text-[#6E3B1F]">
                      <span>Acquired Players ({team.squadCount})</span>
                      <span className="text-[#8D1619]">
                        Spent: ₹{team.spentPurse.toLocaleString()} ({team.spendingPercent}%)
                      </span>
                    </div>
                    {team.purchases.length === 0 ? (
                      <p className="text-xs text-[#8F5312] italic py-2">
                        No acquisitions completed yet.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {team.purchases.slice(0, 3).map((pur: any) => (
                          <div
                            key={pur.id}
                            className="px-3 py-1.5 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/40 flex items-center justify-between text-xs"
                          >
                            <span className="font-bold text-[#452016] truncate">
                              {pur.player?.fullName}
                            </span>
                            <span className="font-mono font-black text-[#075C4C] shrink-0">
                              ₹{Number(pur.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ))}
                        {team.purchases.length > 3 && (
                          <p className="text-[10px] text-[#8D1619] font-bold text-center">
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
                  className="w-full py-2.5 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 text-[#FFF7E6] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C0407]/85 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => onOpenTeamModal(null)}
        >
          <div
            className="bg-[#3B090D] border-2 border-[#B77B28] rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl text-left space-y-5 relative max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => onOpenTeamModal(null)}
              aria-label="Close squad inspector"
              className="absolute right-5 top-5 text-[#E8C58E] hover:text-white transition-colors p-1.5 rounded-xl bg-[#2A0609] border border-[#B77B28]/50 cursor-pointer"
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
                        ? 'bg-[#B51E22] text-[#FFF7E6] border-[#F0C56C]/70 shadow-md'
                        : 'bg-[#2A0609] text-[#E8C58E] hover:text-white border-[#B77B28]/40'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: t.color || '#D99A27' }}
                    />
                    <span>{t.abbreviation}</span>
                    {t.id === myTeamId && <span className="text-[9px] text-emerald-300">(YOU)</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#B77B28]/35">
              <div className="flex items-center gap-3.5">
                <TeamShield
                  abbreviation={selectedTeamModal.abbreviation}
                  name={selectedTeamModal.name}
                  color={selectedTeamModal.color}
                  logoUrl={selectedTeamModal.logoUrl}
                  size="lg"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-black text-[#FFF7E6] font-display uppercase">{selectedTeamModal.name}</h3>
                    {selectedTeamModal.id === myTeamId && (
                      <span className="px-2 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase">
                        MY FRANCHISE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#E8C58E] flex items-center gap-1.5 mt-0.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#F0C56C]" />
                    <span>Public Tournament Squad View • No private data exposed</span>
                  </p>
                </div>
              </div>

              <div className="bg-[#2A0609] px-4 py-2.5 rounded-2xl border border-[#B77B28]/45 text-right shrink-0">
                <span className="text-[10px] font-bold uppercase text-[#E8C58E] block">
                  Squad Size
                </span>
                <span className="text-lg font-black text-[#F0C56C]">
                  {selectedTeamModal.squadCount} / {selectedTeamModal.maxSquadLimit} Players
                </span>
              </div>
            </div>

            {/* Purse & Composition Summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] font-bold uppercase text-[#E8C58E] block">
                  Initial Purse
                </span>
                <span className="text-sm sm:text-base font-black text-[#FFF7E6] tabular-nums">
                  ₹{selectedTeamModal.initialPurse.toLocaleString()}
                </span>
              </div>
              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] font-bold uppercase text-[#E8C58E] block">
                  Total Spent ({selectedTeamModal.spendingPercent}%)
                </span>
                <span className="text-sm sm:text-base font-black text-[#F0C56C] tabular-nums">
                  ₹{selectedTeamModal.spentPurse.toLocaleString()}
                </span>
              </div>
              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] font-bold uppercase text-[#E8C58E] block">
                  Remaining Purse
                </span>
                <span className="text-sm sm:text-base font-black text-emerald-300 tabular-nums">
                  ₹{selectedTeamModal.remainingPurse.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Role Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'ALL', label: `All (${(selectedTeamModal.retainedPlayers?.length || 0) + selectedTeamModal.purchases.length})` },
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
                      ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60'
                      : 'bg-[#2A0609] text-[#E8C58E] hover:text-white border border-[#B77B28]/40'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Retained + Acquired Players List */}
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 min-h-[180px]">
              {filteredRetained.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-[#F0C56C]">
                    <span>Retained Players ({filteredRetained.length})</span>
                    <span>₹{Number(selectedTeamModal.retainedSpent || 0).toLocaleString()}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredRetained.map((ret: any) => {
                      const playerInfo = resolveSquadPlayerDetails(ret);
                      return (
                        <div
                          key={ret.id || playerInfo.id}
                          className="p-3 bg-[#560D12]/90 rounded-2xl border border-[#D99A27] flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-11 h-11 rounded-xl bg-[#2A0609] border border-[#D99A27]/60 overflow-hidden shrink-0 flex items-center justify-center font-bold text-[#F0C56C] text-sm">
                              {playerInfo.photoUrl ? (
                                <ResponsivePlayerImage
                                  imageId={playerInfo.id}
                                  src={playerInfo.photoUrl}
                                  alt={playerInfo.name}
                                  fallbackText={playerInfo.initials}
                                  subtitle={`${playerInfo.roleLabel}${playerInfo.category ? ` • ${playerInfo.category}` : ''}`}
                                  className="h-full w-full"
                                  objectFit="cover"
                                  zoomable={true}
                                />
                              ) : (
                                playerInfo.initials
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="font-black text-[#FFF7E6] text-xs block truncate">
                                {playerInfo.name}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className="px-1.5 py-0.5 rounded bg-[#D99A27] text-[#3B090D] text-[9px] font-black uppercase">
                                  {playerInfo.acquisitionBadgeLabel}
                                </span>
                                <span className="text-[10px] font-bold text-[#E8C58E] uppercase">
                                  {playerInfo.roleLabel}
                                </span>
                                {playerInfo.category && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-bold">
                                    {playerInfo.category}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[9px] text-[#F0C56C] uppercase font-bold block">
                              Retained
                            </span>
                            <span className="font-mono font-black text-[#F0C56C] text-xs tabular-nums">
                              ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredPurchases.length > 0 ? (
                <div className="space-y-2">
                  {filteredRetained.length > 0 && (
                    <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-emerald-300">
                      <span>Auction Acquisitions ({filteredPurchases.length})</span>
                      <span>₹{Number(selectedTeamModal.auctionSpent || 0).toLocaleString()}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredPurchases.map((pur: any) => {
                    const playerInfo = resolveSquadPlayerDetails(pur);
                    return (
                      <div
                        key={pur.id || playerInfo.id}
                        className="p-3 bg-[#560D12]/90 rounded-2xl border border-[#B77B28]/45 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-11 h-11 rounded-xl bg-[#2A0609] border border-[#B77B28]/50 overflow-hidden shrink-0 flex items-center justify-center font-bold text-[#F0C56C] text-sm">
                            {playerInfo.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={playerInfo.id}
                                src={playerInfo.photoUrl}
                                alt={playerInfo.name}
                                fallbackText={playerInfo.initials}
                                subtitle={playerInfo.roleLabel}
                                className="h-full w-full"
                                objectFit="cover"
                                zoomable={true}
                              />
                            ) : (
                              playerInfo.initials
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="font-black text-[#FFF7E6] text-xs block truncate">
                              {playerInfo.name}
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                  playerInfo.acquisitionType === 'MARQUEE_DRAFT'
                                    ? 'bg-[#D99A27] text-[#3B090D]'
                                    : playerInfo.acquisitionType === 'DIRECT_ALLOCATION'
                                      ? 'bg-[#075C4C] text-[#FFF7E6]'
                                      : 'bg-[#2A0609] text-[#E8C58E] border border-[#B77B28]/40'
                                }`}
                              >
                                {playerInfo.acquisitionBadgeLabel}
                              </span>
                              <span className="text-[10px] font-bold text-[#E8C58E] uppercase">
                                {playerInfo.roleLabel}
                              </span>
                              {playerInfo.category && (
                                <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-bold">
                                  {playerInfo.category}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[9px] text-[#E8C58E] uppercase font-bold block">
                            Paid
                          </span>
                          <span className="font-mono font-black text-emerald-300 text-xs tabular-nums">
                            ₹{Number(pur.purchasePrice || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                </div>
              ) : filteredRetained.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#E8C58E] bg-[#560D12]/70 rounded-2xl border border-[#B77B28]/35 flex flex-col items-center gap-2">
                  <Users className="w-7 h-7 text-[#F0C56C]/70" />
                  <span>
                    {selectedTeamModal.purchases.length === 0 && (selectedTeamModal.retainedPlayers?.length || 0) === 0
                      ? 'This franchise has not acquired any players yet.'
                      : 'No squad players match the selected role filter.'}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="pt-2 border-t border-[#B77B28]/30 flex items-center justify-between gap-3">
              <span className="text-[11px] text-[#E8C58E] flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#F0C56C]" />
                <span>Synced with live auction ledger</span>
              </span>
              <button
                type="button"
                onClick={() => onOpenTeamModal(null)}
                className="px-6 py-2.5 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 text-[#FFF7E6] font-bold text-xs uppercase rounded-xl transition-all cursor-pointer"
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
