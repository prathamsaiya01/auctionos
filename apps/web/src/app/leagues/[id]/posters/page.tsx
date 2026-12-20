'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SOCKET_EVENTS } from '@auctionos/shared';
import { getSocket } from '@/lib/socket';
import {
  ArrowLeft,
  Download,
  FileArchive,
  Search,
  Users,
  AlertTriangle,
  CheckCircle2,
  Award
} from 'lucide-react';
import { api } from '@/lib/api';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { SoldPoster, SoldPosterData } from '@/components/ui/SoldPoster';
import { buildSoldPosterFilename, renderSoldPosterBlob } from '@/lib/soldPosterRenderer';
import { createZipBlob } from '@/lib/zipExport';

export default function PublicSoldPostersPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const [batchErrors, setBatchErrors] = useState<string[]>([]);
  const [batchSuccessMsg, setBatchSuccessMsg] = useState<string | null>(null);

  const { data: tournament, isLoading: loadingTournament } = useQuery({
    queryKey: ['public-tournament-posters-meta', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/public/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  const resolvedId = tournament?.id || tournamentId;

  const { data: teams = [], isLoading: loadingTeams, refetch: refetchPostersTeams } = useQuery({
    queryKey: ['public-teams-posters', resolvedId],
    queryFn: async () => {
      const res: any = await api.get(`/teams/tournament/${resolvedId}/public`);
      return res.data || [];
    },
    enabled: !!resolvedId,
    refetchInterval: 15000
  });

  useEffect(() => {
    if (!resolvedId) return;
    const socket = getSocket();
    const onOwnerUpdated = (payload: any) => {
      if (payload?.tournamentId && payload.tournamentId !== resolvedId) return;
      refetchPostersTeams();
    };
    socket.on(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    return () => {
      socket.off(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    };
  }, [resolvedId, refetchPostersTeams]);

  const soldRecords: SoldPosterData[] = useMemo(() => {
    const items: SoldPosterData[] = [];
    teams.forEach((team: any) => {
      (team.purchases || []).forEach((pur: any) => {
        if (!pur.player) return;
        items.push({
          playerId: pur.player.id,
          purchaseId: pur.id,
          playerName: pur.player.fullName,
          playerRole: pur.player.role,
          playerPhotoUrl: pur.player.photoUrl,
          playerCategory: pur.player.playerCategory,
          acquisitionType: pur.acquisitionType || 'AUCTION',
          posterTemplateRef: pur.posterTemplateRef || null,
          winningTeamId: team.id,
          winningTeamName: team.name,
          winningTeamAbbr: team.abbreviation,
          winningTeamOwnerName: team.ownerName ?? null,
          winningTeamColor: team.color,
          winningTeamLogoUrl: team.logoUrl,
          finalPrice: Number(pur.purchasePrice),
          lotNumber: pur.lotId?.slice(-4) || '',
          tournamentName: tournament?.name || 'AuctionOS'
        });
      });
    });
    return items.sort((a, b) => b.finalPrice - a.finalPrice || a.playerName.localeCompare(b.playerName));
  }, [teams, tournament]);

  const filteredPosters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return soldRecords.filter((rec) => {
      if (teamFilter !== 'ALL' && rec.winningTeamName !== teamFilter) return false;
      if (
        q &&
        !rec.playerName.toLowerCase().includes(q) &&
        !rec.winningTeamName.toLowerCase().includes(q) &&
        !rec.winningTeamAbbr.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [soldRecords, searchQuery, teamFilter]);

  const handleDownloadAllZip = async () => {
    if (filteredPosters.length === 0 || batchBusy) return;
    setBatchBusy(true);
    setBatchProgress({ done: 0, total: filteredPosters.length });
    setBatchErrors([]);
    setBatchSuccessMsg(null);

    const zipEntries: Array<{ name: string; data: Uint8Array }> = [];
    const errors: string[] = [];

    for (let i = 0; i < filteredPosters.length; i++) {
      const rec = filteredPosters[i];
      try {
        const pngBlob = await renderSoldPosterBlob(rec);
        const buf = new Uint8Array(await pngBlob.arrayBuffer());
        zipEntries.push({
          name: buildSoldPosterFilename(rec),
          data: buf
        });
      } catch (err: any) {
        errors.push(`${rec.playerName}: ${err?.message || 'Poster generation failed'}`);
      }
      setBatchProgress({ done: i + 1, total: filteredPosters.length });
    }

    if (zipEntries.length > 0) {
      const zipBlob = createZipBlob(zipEntries);
      const url = URL.createObjectURL(zipBlob);
      try {
        const safeSlug = String(tournament?.name || 'AuctionOS')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .replace(/^_+|_+$/g, '');
        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeSlug}_SOLD_Posters.zip`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      setBatchSuccessMsg(
        `Downloaded ZIP containing ${zipEntries.length} high-resolution SOLD poster(s).`
      );
    }

    setBatchErrors(errors);
    setBatchBusy(false);
  };

  const isLoading = loadingTournament || loadingTeams;
  const parentSeries = tournament?.parentTournament;
  const siblingCategories: any[] = parentSeries?.childAuctions || [];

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
              href={`/leagues/${tournamentId}/players`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/45 text-[11px] sm:text-xs font-black text-[#FFF7E6] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Complete Player Pool</span>
            </Link>
          </div>
        </div>

        {siblingCategories.length > 0 && (
          <div className="border-t border-[#B77B28]/35 bg-[#2A0609]/95">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {siblingCategories.map((sib: any) => (
                <Link
                  key={sib.id}
                  href={`/leagues/${sib.id}/posters`}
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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="px-2.5 py-0.5 rounded-full bg-[#8D1619] text-[#FFF7E6] text-[10px] font-black uppercase">
                  OFFICIAL ACQUISITION ARTWORK
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase tabular-nums">
                  {soldRecords.length} Posters
                </span>
              </div>
              <h1 className="text-xl sm:text-3xl font-black font-display uppercase text-[#452016] truncate">
                {tournament?.name || 'Tournament'} — SOLD Posters
              </h1>
              <p className="text-xs sm:text-sm text-[#6E3B1F]">
                Download individual commemorative 1199x1312 PNG posters or export the full batch as a ZIP archive.
              </p>
            </div>

            <button
              type="button"
              disabled={batchBusy || filteredPosters.length === 0}
              onClick={handleDownloadAllZip}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#075C4C] to-[#073D35] hover:brightness-110 disabled:opacity-45 text-[#FFF7E6] border border-[#F0C56C]/60 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer shrink-0"
            >
              <FileArchive className="w-4 h-4 text-[#F0C56C]" />
              <span>
                {batchBusy
                  ? `Packaging ZIP (${batchProgress.done}/${batchProgress.total})...`
                  : `Download All (${filteredPosters.length}) as ZIP`}
              </span>
            </button>
          </div>

          {batchBusy && batchProgress.total > 0 && (
            <div className="space-y-1.5">
              <div className="w-full h-2.5 rounded-full bg-[#3B090D]/15 overflow-hidden border border-[#B77B28]/40">
                <div
                  className="h-full bg-[#075C4C] transition-all duration-200"
                  style={{
                    width: `${Math.min(100, Math.round((batchProgress.done / batchProgress.total) * 100))}%`
                  }}
                />
              </div>
              <p className="text-[11px] font-bold text-[#6E3B1F] tabular-nums">
                Rendering high-resolution PNG with verified player photograph ({batchProgress.done}/{batchProgress.total})...
              </p>
            </div>
          )}

          {batchSuccessMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-950 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{batchSuccessMsg}</span>
            </div>
          )}

          {batchErrors.length > 0 && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-950 space-y-1">
              <div className="flex items-center gap-1.5 text-red-800 uppercase">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Some posters could not be exported ({batchErrors.length})</span>
              </div>
              {batchErrors.map((err, idx) => (
                <p key={idx} className="text-[11px] text-red-900">
                  • {err}
                </p>
              ))}
            </div>
          )}

          {/* Search + Franchise Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#B77B28]/30">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8F5312] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player or franchise..."
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-semibold text-[#452016]"
              />
            </div>

            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-bold text-[#452016]"
            >
              <option value="ALL">All Franchises ({teams.length})</option>
              {teams.map((t: any) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="aspect-[1199/1312] rounded-2xl bg-[#3B090D]/70 border border-[#B77B28]/40 animate-pulse"
              />
            ))}
          </div>
        ) : filteredPosters.length === 0 ? (
          <div className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-10 text-center space-y-2 text-[#452016]">
            <Award className="w-10 h-10 text-[#B77B28] mx-auto" />
            <h2 className="text-lg font-black uppercase">No SOLD Posters Yet</h2>
            <p className="text-xs text-[#6E3B1F] max-w-md mx-auto">
              Commemorative posters appear automatically as soon as players are sold during the auction or marquee finalization.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPosters.map((rec, idx) => (
              <div
                key={rec.purchaseId || `${rec.playerName}-${idx}`}
                className="parchment-surface rounded-3xl border-2 border-[#B77B28] p-4 space-y-3 shadow-xl flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#B77B28]/30 text-xs">
                  <div className="min-w-0">
                    <h3 className="font-black text-[#452016] uppercase truncate">{rec.playerName}</h3>
                    <p className="text-[11px] font-bold text-[#6E3B1F] truncate">
                      {rec.winningTeamName}
                      {rec.winningTeamOwnerName ? ` • ${rec.winningTeamOwnerName}` : ''}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[#075C4C] text-[#FFF7E6] font-black tabular-nums shrink-0">
                    ₹{rec.finalPrice.toLocaleString('en-IN')}
                  </span>
                </div>

                <SoldPoster data={rec} showDownloadButton={true} />
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
