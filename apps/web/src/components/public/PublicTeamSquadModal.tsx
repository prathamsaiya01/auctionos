'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { X, Users, Wallet, Trophy, ShieldCheck } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicTeamSquadModalProps {
  team: any;
  allTeams: any[];
  maxSquadLimit?: number | null;
  onSelectTeam: (team: any) => void;
  onClose: () => void;
}

export function PublicTeamSquadModal({
  team,
  allTeams,
  maxSquadLimit,
  onSelectTeam,
  onClose
}: PublicTeamSquadModalProps) {
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const purchases: any[] = team?.purchases || [];

  const filteredPurchases = useMemo(() => {
    if (roleFilter === 'ALL') return purchases;
    return purchases.filter((p: any) => p.player?.role === roleFilter);
  }, [purchases, roleFilter]);

  if (!team) return null;

  const initialPurse = Number(team.initialPurse || 50000);
  const remainingPurse = Number(team.remainingPurse ?? initialPurse);
  const spentPurse =
    team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
  const spentPercent = initialPurse > 0 ? Math.min(100, Math.round((spentPurse / initialPurse) * 100)) : 0;
  const squadCount = team.squadCount ?? purchases.length;
  const resolvedMaxSquad = team.maxSquadLimit ?? team.maxSquadSize ?? maxSquadLimit ?? null;
  const isLogoPending = !team.logoUrl || team.logoStatus === 'PENDING';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C0407]/85 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#3B090D] border-2 border-[#B77B28] rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl text-left space-y-5 relative max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close squad modal"
          className="absolute right-5 top-5 text-[#E8C58E] hover:text-white transition-colors p-1.5 rounded-xl bg-[#2A0609] border border-[#B77B28]/50 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Franchise Quick Switcher for Easy Comparison */}
        {allTeams.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pr-10">
            {allTeams.map((t) => {
              const isSelected = t.id === team.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    onSelectTeam(t);
                    setRoleFilter('ALL');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 transition-all flex items-center gap-1.5 border cursor-pointer ${
                    isSelected
                      ? 'bg-[#B51E22] text-[#FFF7E6] border-[#F0C56C]/70 shadow-md'
                      : 'bg-[#2A0609] text-[#E8C58E] hover:text-white border-[#B77B28]/40'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: t.color || '#D99A27' }}
                  />
                  <span>{t.abbreviation || t.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Team Branding Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#B77B28]/35">
          <div className="flex items-center gap-3.5">
            {team.logoUrl ? (
              <img
                src={team.logoUrl}
                alt={`${team.name} logo`}
                className="w-12 h-12 rounded-2xl object-contain bg-[#2A0609] p-1 border border-[#B77B28]/60 shrink-0"
              />
            ) : (
              <TeamShield abbreviation={team.abbreviation} color={team.color} size="lg" />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-black text-[#FFF7E6] font-display uppercase">{team.name}</h3>
                <span className="px-2 py-0.5 rounded-md bg-[#075C4C] border border-[#F0C56C]/45 text-[10px] font-black text-[#FFF7E6] uppercase">
                  {team.abbreviation}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase border ${
                    isLogoPending
                      ? 'bg-amber-400/15 text-[#F0C56C] border-[#B77B28]/50'
                      : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                  }`}
                >
                  Logo: {isLogoPending ? 'Pending' : 'Uploaded'}
                </span>
              </div>
              <p className="text-xs text-[#E8C58E] mt-0.5 flex flex-wrap items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                <span>
                  {team.ownerName ? `Owner: ${team.ownerName} • ` : ''}
                  Public Read-Only Squad Roster
                </span>
              </p>
            </div>
          </div>

          <div className="bg-[#2A0609] px-4 py-2.5 rounded-2xl border border-[#B77B28]/45 text-right shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Squad Capacity
            </span>
            <span className="text-lg font-black text-[#F0C56C]">
              {resolvedMaxSquad ? `${squadCount} / ${resolvedMaxSquad}` : squadCount} Players
            </span>
          </div>
        </div>

        {/* Authoritative Purse Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-[#560D12]/90 p-3.5 rounded-2xl border border-[#B77B28]/45">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Initial Purse
            </span>
            <span className="text-sm sm:text-base font-black text-[#FFF7E6] tabular-nums">
              ₹{initialPurse.toLocaleString()}
            </span>
          </div>
          <div className="bg-[#560D12]/90 p-3.5 rounded-2xl border border-[#B77B28]/45">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Total Spent ({spentPercent}%)
            </span>
            <span className="text-sm sm:text-base font-black text-[#F0C56C] tabular-nums">
              ₹{spentPurse.toLocaleString()}
            </span>
          </div>
          <div className="bg-[#560D12]/90 p-3.5 rounded-2xl border border-[#B77B28]/45">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Remaining Purse
            </span>
            <span className="text-sm sm:text-base font-black text-emerald-300 tabular-nums">
              ₹{remainingPurse.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Role Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `All (${purchases.length})` },
            { id: 'BATSMAN', label: 'Batsman' },
            { id: 'BOWLER', label: 'Bowler' },
            { id: 'ALL_ROUNDER', label: 'All Rounder' },
            { id: 'WICKET_KEEPER', label: 'Wicket Keeper' }
          ].map((tab) => (
            <button
              key={tab.id}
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

        {/* Acquired Players List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[180px]">
          {filteredPurchases.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredPurchases.map((purchase: any) => (
                <div
                  key={purchase.id}
                  className="p-3 bg-[#560D12]/90 rounded-2xl border border-[#B77B28]/45 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#2A0609] border border-[#B77B28]/50 overflow-hidden shrink-0 flex items-center justify-center font-bold text-[#F0C56C] text-sm">
                      {purchase.player?.photoUrl ? (
                        <img
                          src={purchase.player.photoUrl}
                          alt={purchase.player.fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        purchase.player?.fullName?.charAt(0) || '🏏'
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="font-black text-[#FFF7E6] text-xs block truncate">
                        {purchase.player?.fullName}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-bold text-[#E8C58E] uppercase">
                          {purchase.player?.role?.replace(/_/g, ' ')}
                        </span>
                        {purchase.player?.playerCategory && (
                          <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-bold">
                            {purchase.player.playerCategory}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[9px] text-[#E8C58E] uppercase font-bold block">Paid</span>
                    <span className="font-mono font-black text-emerald-300 text-xs tabular-nums">
                      ₹{Number(purchase.purchasePrice).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-[#E8C58E] bg-[#560D12]/70 rounded-2xl border border-[#B77B28]/35 flex flex-col items-center gap-2">
              <Users className="w-7 h-7 text-[#F0C56C]/70" />
              <span>
                {purchases.length === 0
                  ? 'No players acquired yet. Winning hammer bids will appear here live.'
                  : 'No acquired players match the selected role filter.'}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#B77B28]/30 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#E8C58E] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#F0C56C]" />
            <span>Authoritative purse balances synced live</span>
          </span>
          <button
            onClick={onClose}
            className="px-6 py-2.5 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 text-[#FFF7E6] font-bold text-xs uppercase rounded-xl transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
