'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Users, Wallet, Trophy, ShieldCheck } from 'lucide-react';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { resolveSquadPlayerDetails } from '@/lib/squadPlayerDisplay';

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
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!team) return;
    const body = document.body;
    const previous = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width
    };
    const scrollY = window.scrollY;
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      window.scrollTo(0, scrollY);
    };
  }, [team?.id]);

  const purchases: any[] = team?.purchases || [];
  const retainedPlayers: any[] = team?.retainedPlayers || [];

  const filteredRetained = useMemo(() => {
    if (roleFilter === 'ALL') return retainedPlayers;
    return retainedPlayers.filter((r: any) => (r.player?.role || r.playerRole) === roleFilter);
  }, [retainedPlayers, roleFilter]);

  const filteredPurchases = useMemo(() => {
    if (roleFilter === 'ALL') return purchases;
    return purchases.filter((p: any) => p.player?.role === roleFilter);
  }, [purchases, roleFilter]);

  if (!team) return null;

  const initialPurse = Number(team.initialPurse || 50000);
  const remainingPurse = Number(team.remainingPurse ?? initialPurse);
  const spentPurse =
    team.spentPurse !== undefined ? Number(team.spentPurse) : initialPurse - remainingPurse;
  const retainedSpent =
    team.retainedSpent !== undefined
      ? Number(team.retainedSpent)
      : retainedPlayers.reduce((sum: number, r: any) => sum + Number(r.retentionPrice || 0), 0);
  const auctionSpent =
    team.auctionSpent !== undefined
      ? Number(team.auctionSpent)
      : Math.max(0, spentPurse - retainedSpent);
  const spentPercent = initialPurse > 0 ? Math.min(100, Math.round((spentPurse / initialPurse) * 100)) : 0;
  const squadCount = team.squadCount ?? retainedPlayers.length + purchases.length;
  const resolvedMaxSquad = team.maxSquadLimit ?? team.maxSquadSize ?? maxSquadLimit ?? null;
  const remainingSlots =
    team.remainingSlots !== undefined && team.remainingSlots !== null
      ? Number(team.remainingSlots)
      : resolvedMaxSquad !== null
        ? Math.max(0, Number(resolvedMaxSquad) - Number(squadCount))
        : null;
  const isSquadFull = Boolean(team.isSquadFull) || (remainingSlots !== null && remainingSlots <= 0);
  const hasOnHold = team.onHold !== undefined && team.onHold !== null;
  const hasMaxBid = team.maximumBid !== undefined && team.maximumBid !== null;
  const isLogoPending = !team.logoUrl || team.logoStatus === 'PENDING';

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] w-screen min-h-0 items-stretch justify-center overflow-hidden bg-[#1C0407]/85 backdrop-blur-sm animate-in fade-in duration-200 sm:items-center"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))'
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-squad-modal-title"
        className="relative flex h-full max-h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-[#B77B28] bg-[#3B090D] text-left shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close squad modal"
          className="absolute right-3 top-3 z-30 flex h-11 w-11 items-center justify-center rounded-xl border border-[#B77B28]/60 bg-[#2A0609] p-1.5 text-[#E8C58E] transition-colors hover:text-white cursor-pointer sm:right-5 sm:top-5"
        >
          <X className="w-5 h-5" />
        </button>

        <header className="sticky top-0 z-20 shrink-0 border-b border-[#B77B28]/35 bg-[#3B090D] px-3 pb-3 pt-3 sm:px-7 sm:pb-4 sm:pt-5">
        {/* Franchise Quick Switcher for Easy Comparison */}
        {allTeams.length > 1 && (
          <div aria-label="Franchise teams" className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain pb-1 pr-14 [scrollbar-width:thin]">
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
                  <TeamShield
                    abbreviation={t.abbreviation || t.name}
                    name={t.name}
                    color={t.color}
                    logoUrl={t.logoUrl}
                    size="sm"
                    customSize={{ width: 18, height: 18 }}
                  />
                  <span>{t.abbreviation || t.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Team Branding Header */}
        <div className="flex min-w-0 items-start gap-3 pt-2 pr-12 sm:items-center sm:gap-4 sm:pr-14">
          <div className="flex items-center gap-3.5">
            <TeamShield
              key={team.id}
              abbreviation={team.abbreviation}
              name={team.name}
              color={team.color}
              logoUrl={team.logoUrl}
              size="md"
              customSize={{ width: 48, height: 48 }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="public-squad-modal-title" className="max-w-full break-words text-base font-black uppercase leading-tight text-[#FFF7E6] font-display sm:text-xl">{team.name}</h3>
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

        </div>
        </header>

        <main className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-3 py-4 sm:space-y-5 sm:px-7 sm:py-5">
        {/* Authoritative Purse Metrics */}
        <div
          className={`grid grid-cols-2 ${
            hasOnHold || hasMaxBid ? 'sm:grid-cols-3 lg:grid-cols-6' : 'sm:grid-cols-4'
          } gap-2 sm:gap-3`}
        >
          <div className="rounded-2xl border border-[#B77B28]/45 bg-[#2A0609] p-3">
            <span className="block text-[9px] font-bold uppercase tracking-wide text-[#E8C58E] sm:text-[10px]">Squad Capacity</span>
            <span className="text-sm font-black text-[#F0C56C] sm:text-base">
              {resolvedMaxSquad ? `${squadCount} / ${resolvedMaxSquad}` : squadCount} Players
            </span>
          </div>
          <div className="rounded-2xl border border-[#B77B28]/45 bg-[#560D12]/90 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Initial Purse
            </span>
            <span className="break-words text-sm font-black text-[#FFF7E6] tabular-nums sm:text-base">
              ₹{initialPurse.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="rounded-2xl border border-[#B77B28]/45 bg-[#560D12]/90 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Total Spent ({spentPercent}%)
            </span>
            <span className="break-words text-sm font-black text-[#F0C56C] tabular-nums sm:text-base">
              ₹{spentPurse.toLocaleString('en-IN')}
            </span>
            {retainedPlayers.length > 0 && (
              <span className="block text-[9px] text-[#E8C58E] mt-0.5 tabular-nums">
                Retained ₹{retainedSpent.toLocaleString('en-IN')} • Auction ₹{auctionSpent.toLocaleString('en-IN')}
              </span>
            )}
          </div>
          <div className="rounded-2xl border border-[#B77B28]/45 bg-[#560D12]/90 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
              Remaining Purse
            </span>
            <span className="break-words text-sm font-black text-emerald-300 tabular-nums sm:text-base">
              ₹{remainingPurse.toLocaleString('en-IN')}
            </span>
          </div>
          {hasOnHold && (
            <div className="rounded-2xl border border-[#B77B28]/45 bg-[#560D12]/90 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#E8C58E] block">
                Hold Bid{remainingSlots !== null ? ` (${remainingSlots})` : ''}
              </span>
              <span className="break-words text-sm font-black text-[#F4D79D] tabular-nums sm:text-base">
                ₹{Number(team.onHold).toLocaleString('en-IN')}
              </span>
            </div>
          )}
          {hasMaxBid && (
            <div className="rounded-2xl border border-[#F0C56C]/60 bg-[#2A0609] p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#F0C56C] block">
                Max Bid
              </span>
              <span className="break-words text-sm font-black text-[#FFF7E6] tabular-nums sm:text-base">
                {isSquadFull ? '₹0 (Full)' : `₹${Number(team.maximumBid).toLocaleString('en-IN')}`}
              </span>
            </div>
          )}
        </div>

        {/* Role Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `All (${retainedPlayers.length + purchases.length})` },
            { id: 'BATSMAN', label: 'Batsman' },
            { id: 'BOWLER', label: 'Bowler' },
            { id: 'ALL_ROUNDER', label: 'All Rounder' },
            { id: 'WICKET_KEEPER', label: 'Wicket Keeper' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setRoleFilter(tab.id)}
              className={`max-w-full whitespace-normal rounded-xl px-2.5 py-1.5 text-[10px] font-bold leading-tight transition-all cursor-pointer sm:px-3 sm:py-1 sm:text-[11px] ${
                roleFilter === tab.id
                  ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60'
                  : 'bg-[#2A0609] text-[#E8C58E] hover:text-white border border-[#B77B28]/40'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Retained Players Section (Permanent Pre-Auction Retentions) */}
        {retainedPlayers.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#F0C56C]">
                Retained Players ({filteredRetained.length}{roleFilter !== 'ALL' ? ` / ${retainedPlayers.length}` : ''})
              </span>
              <span className="text-[11px] font-bold text-[#E8C58E] tabular-nums">
                Retained Spend: ₹{retainedSpent.toLocaleString('en-IN')}
              </span>
            </div>
            {filteredRetained.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredRetained.map((ret: any) => {
                  const playerInfo = resolveSquadPlayerDetails(ret);
                  return (
                    <div
                      key={ret.id || playerInfo.id}
                      className="p-3 bg-[#2A0609] rounded-2xl border border-[#F0C56C]/60 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-xl bg-[#3B090D] border border-[#F0C56C]/50 overflow-hidden shrink-0 flex items-center justify-center font-bold text-[#F0C56C] text-sm">
                          {playerInfo.photoUrl ? (
                            <ResponsivePlayerImage
                              imageId={playerInfo.id}
                              src={playerInfo.photoUrl}
                              alt={playerInfo.name}
                              fallbackText={playerInfo.initials}
                              subtitle={`${playerInfo.roleLabel} • Retained`}
                              className="h-full w-full"
                              objectFit="cover"
                              zoomable={true}
                            />
                          ) : (
                            playerInfo.initials
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-[#FFF7E6] text-xs truncate">
                              {playerInfo.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#D99A27] text-[#3B090D] text-[9px] font-black uppercase">
                              {playerInfo.acquisitionBadgeLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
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
                        <span className="text-[9px] text-[#F0C56C] uppercase font-bold block">Retention</span>
                        <span className="font-mono font-black text-[#F0C56C] text-xs tabular-nums">
                          ₹{Number(ret.retentionPrice || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#E8C58E]">No retained players match the selected role filter.</p>
            )}
          </div>
        )}

        {/* Auction Purchases Section */}
        <div className="space-y-2.5">
          {retainedPlayers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#B77B28]/30">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#FFF7E6]">
                Auction Acquisitions ({filteredPurchases.length}{roleFilter !== 'ALL' ? ` / ${purchases.length}` : ''})
              </span>
              <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
                Auction Spend: ₹{auctionSpent.toLocaleString('en-IN')}
              </span>
            </div>
          )}
          {filteredPurchases.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredPurchases.map((purchase: any) => {
                const playerInfo = resolveSquadPlayerDetails(purchase);
                return (
                  <div
                    key={purchase.id || playerInfo.id}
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
                      <span className="text-[9px] text-[#E8C58E] uppercase font-bold block">Paid</span>
                      <span className="font-mono font-black text-emerald-300 text-xs tabular-nums">
                        ₹{Number(purchase.purchasePrice || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-[#E8C58E] bg-[#560D12]/70 rounded-2xl border border-[#B77B28]/35 flex flex-col items-center gap-2">
              <Users className="w-7 h-7 text-[#F0C56C]/70" />
              <span>
                {purchases.length === 0
                  ? retainedPlayers.length > 0
                    ? 'No additional auction purchases yet. Retained players appear above.'
                    : 'No players acquired yet. Winning hammer bids will appear here live.'
                  : 'No acquired players match the selected role filter.'}
              </span>
            </div>
          )}
        </div>

        </main>

        <footer className="z-20 flex shrink-0 items-center justify-between gap-3 border-t border-[#B77B28]/30 bg-[#3B090D] px-3 py-3 sm:px-7">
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
        </footer>
      </div>
    </div>
  );
}
