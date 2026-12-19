'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { getSocket } from '@/lib/socket';
import { SOCKET_EVENTS } from '@auctionos/shared';
import {
  ArrowLeft,
  Download,
  Eye,
  Search,
  Users,
  Layers,
  CheckCircle2,
  XCircle,
  Crown
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatPlayerNumber } from '@auctionos/shared';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { PlayerShowcaseModal } from '@/components/players/PlayerShowcaseModal';

type PoolStatusFilter = 'ALL' | 'AVAILABLE' | 'SOLD' | 'UNSOLD' | 'MARQUEE' | 'RETAINED';

export default function PublicCompletePlayerPoolPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<PoolStatusFilter>('ALL');
  const [selectedPlayerProfile, setSelectedPlayerProfile] = useState<any | null>(null);

  const { data: tournament, isLoading: loadingTournament } = useQuery({
    queryKey: ['public-tournament-pool-meta', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  const resolvedId = tournament?.id || tournamentId;

  const { data: players = [], isLoading: loadingPlayers, refetch: refetchPublicPlayers } = useQuery({
    queryKey: ['public-players-pool-page', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/players/tournament/${resolvedId}/public`);
      return res.data || [];
    },
    enabled: !!resolvedId,
    refetchInterval: 15000
  });

  useEffect(() => {
    if (!resolvedId) return;
    const socket = getSocket();
    const handleLiveUpdate = () => {
      refetchPublicPlayers();
    };
    socket.on(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, handleLiveUpdate);
    socket.on(SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, handleLiveUpdate);
    return () => {
      socket.off(SOCKET_EVENTS.AUCTION_STATE_SNAPSHOT, handleLiveUpdate);
      socket.off(SOCKET_EVENTS.MARQUEE_DRAFT_CORRECTED, handleLiveUpdate);
    };
  }, [resolvedId, refetchPublicPlayers]);

  const { data: customFields = [] } = useQuery({
    queryKey: ['public-custom-fields-pool', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${resolvedId}/custom-fields`);
      return res.data || [];
    },
    enabled: !!resolvedId
  });

  const counts = useMemo(() => {
    let available = 0;
    let sold = 0;
    let unsold = 0;
    let retained = 0;
    let marquee = 0;
    for (const p of players) {
      const isRetained =
        p.auctionStatus === 'RETAINED' || p.allocationStatus === 'RETAINED' || Boolean(p.retainedPlayer);
      const isSold =
        !isRetained &&
        (p.auctionStatus === 'SOLD' ||
          p.auctionStatus === 'MARQUEE_ALLOCATED' ||
          (Array.isArray(p.purchases) && p.purchases.length > 0));
      const isUnsold = !isRetained && !isSold && (p.auctionStatus === 'UNSOLD' || p.allocationStatus === 'UNSOLD');
      const isMarquee =
        p.auctionStatus === 'MARQUEE_ALLOCATED' ||
        Boolean(p.isMarquee) ||
        String(p.playerCategory || '').toLowerCase() === 'marquee';

      if (isRetained) retained += 1;
      else if (isSold) sold += 1;
      else if (isUnsold) unsold += 1;
      else available += 1;

      if (isMarquee) marquee += 1;
    }
    return { total: players.length, available, sold, unsold, retained, marquee };
  }, [players]);

  const filteredPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p: any) => {
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;

      const isRetained =
        p.auctionStatus === 'RETAINED' || p.allocationStatus === 'RETAINED' || Boolean(p.retainedPlayer);
      const isSold =
        !isRetained &&
        (p.auctionStatus === 'SOLD' ||
          p.auctionStatus === 'MARQUEE_ALLOCATED' ||
          (Array.isArray(p.purchases) && p.purchases.length > 0));
      const isUnsold = !isRetained && !isSold && (p.auctionStatus === 'UNSOLD' || p.allocationStatus === 'UNSOLD');
      const isMarquee =
        p.auctionStatus === 'MARQUEE_ALLOCATED' ||
        Boolean(p.isMarquee) ||
        String(p.playerCategory || '').toLowerCase() === 'marquee';

      if (statusFilter === 'AVAILABLE' && (isRetained || isSold || isUnsold)) return false;
      if (statusFilter === 'RETAINED' && !isRetained) return false;
      if (statusFilter === 'SOLD' && !isSold) return false;
      if (statusFilter === 'UNSOLD' && !isUnsold) return false;
      if (statusFilter === 'MARQUEE' && !isMarquee) return false;

      if (q) {
        const numLabel = p.playerNumber ? formatPlayerNumber(p.playerNumber).toLowerCase() : '';
        const numDigits = p.playerNumber ? String(p.playerNumber) : '';
        if (
          !String(p.fullName || '').toLowerCase().includes(q) &&
          !String(p.city || '').toLowerCase().includes(q) &&
          !numLabel.includes(q) &&
          !numDigits.includes(q.replace(/^#/, ''))
        ) {
          return false;
        }
      }
      return true;
    });
  }, [players, roleFilter, statusFilter, searchQuery]);

  const showcaseConfig = tournament?.settings?.showcaseConfigJson || null;
  const parentSeries = tournament?.parentTournament;
  const siblingCategories: any[] = parentSeries?.childAuctions || [];
  const isLoading = loadingTournament || loadingPlayers;

  return (
    <div className="min-h-screen royal-stage-bg text-[#FFF7E6] overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-[#B77B28]/45 bg-[#3B090D]/95 backdrop-blur-xl shadow-lg">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 min-h-[3.75rem] py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link href="/" className="shrink-0">
              <AuctionOSLogo variant="color" size="sm" />
            </Link>
            <Link
              href={`/leagues/${tournamentId}`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#560D12] hover:bg-[#650F13] border border-[#B77B28]/60 text-[11px] sm:text-xs font-black text-[#F0C56C] flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Back to Live Auction</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/leagues/${tournamentId}/posters`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-[11px] sm:text-xs font-black text-[#FFF7E6] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Sold Posters</span>
            </Link>
          </div>
        </div>

        {siblingCategories.length > 0 && (
          <div className="border-t border-[#B77B28]/35 bg-[#2A0609]/95">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {siblingCategories.map((sib: any) => (
                <Link
                  key={sib.id}
                  href={`/leagues/${sib.id}/players`}
                  className={`px-3 py-1 rounded-full text-[11px] font-black whitespace-nowrap shrink-0 uppercase ${
                    sib.id === tournament?.id
                      ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#3B090D]'
                      : 'bg-[#560D12] text-[#FFF7E6] border border-[#B77B28]/45'
                  }`}
                >
                  {sib.categoryLabel || sib.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6">
        <section className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-4 sm:p-6 shadow-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="px-2.5 py-0.5 rounded-full bg-[#8D1619] text-[#FFF7E6] text-[10px] font-black uppercase">
                  {tournament?.categoryLabel || 'CATEGORY'} POOL
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase tabular-nums">
                  {filteredPlayers.length} / {counts.total} Cricketers
                </span>
              </div>
              <h1 className="text-xl sm:text-3xl font-black font-display uppercase text-[#452016] truncate">
                {tournament?.name || 'Tournament'} — Complete Player Pool
              </h1>
              <p className="text-xs sm:text-sm text-[#6E3B1F]">
                Tap any player photograph to open the full-resolution zoom viewer, or filter by auction status.
              </p>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-[#B77B28]/30">
            <div className="flex flex-wrap items-center gap-1.5 bg-[#F4D79D]/60 p-1 rounded-xl border border-[#B77B28]/60 text-[11px] font-black">
              {(
                [
                  { key: 'ALL', label: `All (${counts.total})` },
                  { key: 'AVAILABLE', label: `Available (${counts.available})` },
                  { key: 'SOLD', label: `Sold (${counts.sold})` },
                  { key: 'UNSOLD', label: `Unsold (${counts.unsold})` },
                  { key: 'RETAINED', label: `Retained (${counts.retained})` },
                  { key: 'MARQUEE', label: `Marquee (${counts.marquee})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === tab.key
                      ? tab.key === 'SOLD'
                        ? 'bg-[#075C4C] text-[#FFF7E6] shadow-xs'
                        : tab.key === 'UNSOLD'
                          ? 'bg-amber-600 text-[#FFF7E6] shadow-xs'
                          : tab.key === 'MARQUEE'
                            ? 'bg-[#D99A27] text-[#3B090D] shadow-xs'
                            : 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              <div className="relative flex-1 sm:w-60">
                <Search className="w-4 h-4 text-[#8F5312] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search #001, name, city..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-semibold text-[#452016]"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-bold text-[#452016]"
              >
                <option value="ALL">All Roles</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>
            </div>
          </div>
        </section>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-44 rounded-2xl bg-[#3B090D]/70 border border-[#B77B28]/40 animate-pulse"
              />
            ))}
          </div>
        ) : filteredPlayers.length === 0 ? (
          <div className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-10 text-center space-y-2 text-[#452016]">
            <Users className="w-10 h-10 text-[#B77B28] mx-auto" />
            <h2 className="text-lg font-black uppercase">No Matching Players</h2>
            <p className="text-xs text-[#6E3B1F]">
              Adjust your search, role, or status filter to view players in this category.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPlayers.map((p: any) => {
              const isRetained =
                p.auctionStatus === 'RETAINED' ||
                p.allocationStatus === 'RETAINED' ||
                Boolean(p.retainedPlayer);
              const isSold =
                !isRetained &&
                (p.auctionStatus === 'SOLD' ||
                  p.auctionStatus === 'MARQUEE_ALLOCATED' ||
                  (Array.isArray(p.purchases) && p.purchases.length > 0));
              const isUnsold = !isRetained && !isSold && (p.auctionStatus === 'UNSOLD' || p.allocationStatus === 'UNSOLD');
              const isMarquee =
                p.auctionStatus === 'MARQUEE_ALLOCATED' ||
                Boolean(p.isMarquee) ||
                String(p.playerCategory || '').toLowerCase() === 'marquee';

              return (
                <div
                  key={p.id}
                  className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 flex flex-col justify-between gap-3 shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ResponsivePlayerImage
                        imageId={p.id}
                        src={p.photoUrl}
                        alt={p.fullName}
                        fallbackText={p.fullName}
                        subtitle={`${p.playerCategory || 'Player'} • ${String(p.role || '').replace(/_/g, ' ')}`}
                        zoomable={true}
                        className="w-14 h-16 rounded-xl border border-[#B77B28]/60 shrink-0 shadow-xs"
                        objectFit="cover"
                        objectPosition="top"
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                          {p.playerNumber && p.playerNumber > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[9px] font-black uppercase">
                              {formatPlayerNumber(p.playerNumber)}
                            </span>
                          ) : null}
                          <span className="text-[10px] font-black uppercase text-[#8D1619]">
                            {p.playerCategory || 'Regular'}
                          </span>
                          {isMarquee && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-400 text-[9px] font-black uppercase">
                              <Crown className="w-2.5 h-2.5" />
                              Marquee
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-black truncate text-[#452016] uppercase">{p.fullName}</h3>
                        <p className="text-[11px] text-[#6E3B1F] font-semibold">
                          {String(p.role || '').replace(/_/g, ' ')}
                          {p.city ? ` • ${p.city}` : ''}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase inline-flex items-center gap-1 shrink-0 ${
                        isRetained
                          ? 'bg-[#D99A27] text-[#3B090D]'
                          : isSold
                            ? 'bg-[#075C4C] text-[#FFF7E6]'
                            : isUnsold
                              ? 'bg-amber-100 text-amber-950 border border-amber-500'
                              : 'bg-[#FFFDF7] text-[#6E3B1F] border border-[#B77B28]/50'
                      }`}
                    >
                      {isRetained || isSold ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : isUnsold ? (
                        <XCircle className="w-3 h-3" />
                      ) : (
                        <Layers className="w-3 h-3" />
                      )}
                      <span>
                        {isRetained
                          ? 'RETAINED'
                          : p.auctionStatus === 'MARQUEE_ALLOCATED'
                            ? 'ALLOTTED'
                            : isSold
                              ? 'SOLD'
                              : isUnsold
                                ? 'UNSOLD'
                                : 'AVAILABLE'}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#B77B28]/30 text-xs">
                    <div className="min-w-0 flex items-center gap-2 flex-wrap">
                      <div>
                        <span className="text-[#6E3B1F]">
                          {isRetained
                            ? 'Retained: '
                            : p.auctionStatus === 'MARQUEE_ALLOCATED'
                              ? 'Allotted: '
                              : isSold
                                ? 'Sold: '
                                : 'Base: '}
                        </span>
                        <strong className="text-[#8D1619] tabular-nums">
                          ₹{Number(isRetained || isSold ? p.soldPrice ?? p.basePrice : p.basePrice).toLocaleString('en-IN')}
                        </strong>
                      </div>
                      {p.soldToTeam && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#075C4C]/10 border border-[#075C4C]/30 text-[#075C4C] font-black text-[10px] max-w-full">
                          <TeamShield
                            abbreviation={p.soldToTeam.abbreviation || p.soldToTeam.name}
                            name={p.soldToTeam.name}
                            color={p.soldToTeam.color}
                            logoUrl={p.soldToTeam.logoUrl}
                            size="sm"
                            customSize={{ width: 18, height: 18 }}
                          />
                          <span className="truncate">
                            {p.soldToTeam.name}
                            {p.soldToTeam.abbreviation ? ` (${p.soldToTeam.abbreviation})` : ''}
                          </span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedPlayerProfile(p)}
                      className="text-[#8D1619] hover:text-[#452016] font-black flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Showcase</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <PlayerShowcaseModal
        isOpen={!!selectedPlayerProfile}
        onClose={() => setSelectedPlayerProfile(null)}
        player={selectedPlayerProfile}
        showcaseConfig={showcaseConfig}
        customFields={customFields}
      />
    </div>
  );
}
