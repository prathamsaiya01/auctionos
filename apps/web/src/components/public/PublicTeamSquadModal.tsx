'use client';

import React, { useState, useMemo } from 'react';
import { X, Users, Wallet, Trophy, ShieldCheck } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';

interface PublicTeamSquadModalProps {
  team: any;
  allTeams: any[];
  onSelectTeam: (team: any) => void;
  onClose: () => void;
}

export function PublicTeamSquadModal({
  team,
  allTeams,
  onSelectTeam,
  onClose
}: PublicTeamSquadModalProps) {
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[#0B2144] border border-blue-500/30 rounded-3xl max-w-3xl w-full p-5 sm:p-7 shadow-2xl text-left space-y-5 relative max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close squad modal"
          className="absolute right-5 top-5 text-[#AFC4E4] hover:text-white transition-colors p-1.5 rounded-xl bg-[#06152F]/70 border border-blue-500/20"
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
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 transition-all flex items-center gap-1.5 border ${
                    isSelected
                      ? 'bg-[#1677FF] text-white border-blue-400 shadow-md shadow-[#1677FF]/30'
                      : 'bg-[#06152F]/80 text-[#AFC4E4] hover:text-white border-blue-500/20'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: t.color || '#1677FF' }}
                  />
                  <span>{t.abbreviation || t.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Team Branding Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-blue-500/20">
          <div className="flex items-center gap-3.5">
            <TeamShield abbreviation={team.abbreviation} color={team.color} size="lg" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-black text-white">{team.name}</h3>
                <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-[10px] font-black text-blue-300 uppercase">
                  {team.abbreviation}
                </span>
              </div>
              <p className="text-xs text-[#AFC4E4] mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Public Read-Only Squad Roster • Gokul Cup 2027</span>
              </p>
            </div>
          </div>

          <div className="bg-[#06152F] px-4 py-2.5 rounded-2xl border border-blue-500/20 text-right shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Squad Capacity
            </span>
            <span className="text-lg font-black text-[#F5C65A]">{squadCount} / 15 Players</span>
          </div>
        </div>

        {/* Authoritative Purse Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-[#06152F] p-3.5 rounded-2xl border border-blue-500/15">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Initial Purse
            </span>
            <span className="text-sm sm:text-base font-black text-white tabular-nums">
              ₹{initialPurse.toLocaleString()}
            </span>
          </div>
          <div className="bg-[#06152F] p-3.5 rounded-2xl border border-blue-500/15">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Total Spent ({spentPercent}%)
            </span>
            <span className="text-sm sm:text-base font-black text-[#F5C65A] tabular-nums">
              ₹{spentPurse.toLocaleString()}
            </span>
          </div>
          <div className="bg-[#06152F] p-3.5 rounded-2xl border border-blue-500/15">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#AFC4E4] block">
              Remaining Purse
            </span>
            <span className="text-sm sm:text-base font-black text-emerald-400 tabular-nums">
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
              className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all ${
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
              {filteredPurchases.map((purchase: any) => (
                <div
                  key={purchase.id}
                  className="p-3 bg-[#06152F] rounded-2xl border border-blue-500/15 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#0B2144] border border-blue-500/30 overflow-hidden shrink-0 flex items-center justify-center font-bold text-white text-sm">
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
                      <span className="font-black text-white text-xs block truncate">
                        {purchase.player?.fullName}
                      </span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] font-bold text-[#AFC4E4] uppercase">
                          {purchase.player?.role?.replace(/_/g, ' ')}
                        </span>
                        {purchase.player?.playerCategory && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[9px] font-bold">
                            {purchase.player.playerCategory}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[9px] text-gray-400 uppercase font-bold block">Paid</span>
                    <span className="font-mono font-black text-emerald-400 text-xs tabular-nums">
                      ₹{Number(purchase.purchasePrice).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-gray-400 bg-[#06152F] rounded-2xl border border-blue-500/15 flex flex-col items-center gap-2">
              <Users className="w-7 h-7 text-blue-400/50" />
              <span>
                {purchases.length === 0
                  ? 'No players acquired yet. Winning hammer bids will appear here live.'
                  : 'No acquired players match the selected role filter.'}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-blue-500/15 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#AFC4E4] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#F5C65A]" />
            <span>Authoritative purse balances synced live</span>
          </span>
          <button
            onClick={onClose}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase rounded-xl transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
