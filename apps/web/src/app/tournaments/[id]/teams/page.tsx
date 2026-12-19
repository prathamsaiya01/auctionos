'use client';

import React, { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardLoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { HostOwnerOnboardingPanel } from '@/components/host/HostOwnerOnboardingPanel';
import { resolveSquadPlayerDetails } from '@/lib/squadPlayerDisplay';
import {
  Users,
  Plus,
  Mail,
  Phone,
  Share2,
  Copy,
  Check,
  ShieldCheck,
  Wallet,
  UserPlus,
  Trophy,
  IndianRupee,
  Layers,
  Sparkles,
  ExternalLink,
  ChevronRight,
  TrendingDown,
  UserCheck,
  Edit3,
  Trash2,
  X,
  Search,
  Shield
} from 'lucide-react';

const PRESET_COLORS = [
  { name: 'Royal Blue', hex: '#2563EB' },
  { name: 'Gold / Yellow', hex: '#EAB308' },
  { name: 'Crimson Red', hex: '#DC2626' },
  { name: 'Electric Purple', hex: '#7C3AED' },
  { name: 'Cyan Sky', hex: '#0284C7' },
  { name: 'Emerald Green', hex: '#059669' },
  { name: 'Dark Navy', hex: '#1E293B' },
  { name: 'Hot Orange', hex: '#EA580C' }
];

export default function TeamsPage() {
  const params = useParams();
  const tournamentId = params?.id as string;
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canEditOwner = ['SUPER_ADMIN', 'ORG_ADMIN', 'TOURNAMENT_ADMIN'].includes(
    String(user?.role || '').trim().toUpperCase()
  );

  const [showAddTeamModal, setShowAddTeamModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [selectedTeamForSquad, setSelectedTeamForSquad] = useState<any | null>(null);
  const [selectedTeamForInvite, setSelectedTeamForInvite] = useState<any | null>(null);

  // Filter & target category state
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [createTournamentId, setCreateTournamentId] = useState<string>('');

  // New team form state
  const [teamName, setTeamName] = useState('');
  const [teamAbbr, setTeamAbbr] = useState('');
  const [teamOwnerName, setTeamOwnerName] = useState('');
  const [teamLogoUrl, setTeamLogoUrl] = useState('');
  const [teamColor, setTeamColor] = useState('#2563EB');
  const [isSubmittingTeam, setIsSubmittingTeam] = useState(false);

  // Edit team modal state (supports finalizing temporary "Pending" franchise in place)
  const [editingTeam, setEditingTeam] = useState<any | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamAbbr, setEditTeamAbbr] = useState('');
  const [editTeamOwnerName, setEditTeamOwnerName] = useState('');
  const [editTeamLogoUrl, setEditTeamLogoUrl] = useState('');
  const [editTeamColor, setEditTeamColor] = useState('#2563EB');
  const [isUpdatingTeam, setIsUpdatingTeam] = useState(false);

  // Dedicated Edit Franchise Owner modal state
  const [editOwnerTeam, setEditOwnerTeam] = useState<any | null>(null);
  const [editOwnerCurrentName, setEditOwnerCurrentName] = useState('');
  const [newOwnerNameInput, setNewOwnerNameInput] = useState('');
  const [editOwnerError, setEditOwnerError] = useState<string | null>(null);
  const [isSavingOwnerName, setIsSavingOwnerName] = useState(false);
  const [ownerEditToast, setOwnerEditToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Owner invite form state
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerRole, setOwnerRole] = useState('PRIMARY_OWNER');
  const [generatedInvite, setGeneratedInvite] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [isSubmittingInvite, setIsSubmittingInvite] = useState(false);

  // Retained players management modal state
  const [selectedTeamIdForRetention, setSelectedTeamIdForRetention] = useState<string | null>(null);
  const [retPlayerSearch, setRetPlayerSearch] = useState('');
  const [retSelectedPlayerId, setRetSelectedPlayerId] = useState('');
  const [retPriceInput, setRetPriceInput] = useState('');
  const [isSubmittingRetention, setIsSubmittingRetention] = useState(false);
  const [editingRetentionId, setEditingRetentionId] = useState<string | null>(null);
  const [editingRetentionPrice, setEditingRetentionPrice] = useState('');
  const [confirmRemoveRetentionId, setConfirmRemoveRetentionId] = useState<string | null>(null);
  const [retentionFeedback, setRetentionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const { data: teamsResponse, isLoading, isError: isTeamsError, error: teamsError, refetch } = useQuery({
    queryKey: ['teams', tournamentId, 'series'],
    queryFn: async () => {
      const res: any = await api.get(`/teams/tournament/${tournamentId}?includeSeries=true`);
      return {
        teams: res.data || [],
        categories: res.categories || []
      };
    },
    enabled: !!tournamentId
  });

  const teams: any[] = teamsResponse?.teams || [];
  const categories: Array<{
    tournamentId: string;
    tournamentName: string;
    categoryKey: string;
    categoryLabel: string;
  }> = teamsResponse?.categories || [];

  const filteredTeams = useMemo(() => {
    if (selectedCategory === 'ALL' || categories.length <= 1) return teams;
    return teams.filter((t) => t.categoryKey === selectedCategory);
  }, [teams, selectedCategory, categories.length]);

  const groupedTeamSections = useMemo(() => {
    if (selectedCategory !== 'ALL' || categories.length <= 1) {
      return [{ key: selectedCategory, label: null, teams: filteredTeams }];
    }
    return categories
      .map((cat) => ({
        key: cat.categoryKey,
        label: `${cat.categoryKey} — ${cat.tournamentName}`,
        teams: teams.filter((t) => t.categoryKey === cat.categoryKey)
      }))
      .filter((section) => section.teams.length > 0);
  }, [selectedCategory, categories, teams, filteredTeams]);

  // Metrics summary
  const metrics = useMemo(() => {
    const totalTeams = filteredTeams.length;
    const totalAllocated = filteredTeams.reduce((acc, t) => acc + (Number(t.initialPurse) || 0), 0);
    const totalSpent = filteredTeams.reduce((acc, t) => acc + (Number(t.spentPurse) || 0), 0);
    const totalRemaining = filteredTeams.reduce((acc, t) => acc + (Number(t.remainingPurse) || 0), 0);
    const totalPlayersAcquired = filteredTeams.reduce(
      (acc, t) => acc + (Number(t.squadCount ?? ((t.retainedPlayers?.length || 0) + (t.purchases?.length || 0)))),
      0
    );
    return { totalTeams, totalAllocated, totalSpent, totalRemaining, totalPlayersAcquired };
  }, [filteredTeams]);

  const retentionTeam = useMemo(
    () => teams.find((t: any) => t.id === selectedTeamIdForRetention) || null,
    [teams, selectedTeamIdForRetention]
  );

  const activeSquadTeam = useMemo(
    () => (selectedTeamForSquad ? teams.find((t: any) => t.id === selectedTeamForSquad.id) || selectedTeamForSquad : null),
    [teams, selectedTeamForSquad]
  );

  const {
    data: retentionEligiblePlayers = [],
    isLoading: isLoadingEligiblePlayers,
    refetch: refetchEligiblePlayers
  } = useQuery({
    queryKey: ['retention-eligible-players', retentionTeam?.tournamentId],
    queryFn: async () => {
      if (!retentionTeam?.tournamentId) return [];
      const res: any = await api.get(
        `/players/admin/manage?tournamentId=${retentionTeam.tournamentId}&poolStatus=AVAILABLE&limit=500`
      );
      return res?.data?.players || [];
    },
    enabled: !!retentionTeam?.tournamentId
  });

  const filteredEligiblePlayers = useMemo(() => {
    const q = retPlayerSearch.trim().toLowerCase();
    return retentionEligiblePlayers.filter((p: any) => {
      if (!q) return true;
      return `${p.fullName} #${p.playerNumber || ''} ${p.role || ''} ${p.playerCategory || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [retentionEligiblePlayers, retPlayerSearch]);

  const openRetentionModal = (team: any) => {
    setSelectedTeamIdForRetention(team.id);
    setRetPlayerSearch('');
    setRetSelectedPlayerId('');
    setRetPriceInput('');
    setEditingRetentionId(null);
    setEditingRetentionPrice('');
    setConfirmRemoveRetentionId(null);
    setRetentionFeedback(null);
  };

  const handleAssignRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retentionTeam || !retSelectedPlayerId) return;
    const price = Number(retPriceInput);
    if (!Number.isFinite(price) || price <= 0) {
      setRetentionFeedback({ type: 'error', message: 'Enter a valid retention price greater than ₹0.' });
      return;
    }
    setIsSubmittingRetention(true);
    setRetentionFeedback(null);
    try {
      const res: any = await api.post(`/teams/${retentionTeam.id}/retentions`, {
        playerId: retSelectedPlayerId,
        retentionPrice: Math.round(price)
      });
      setRetSelectedPlayerId('');
      setRetPriceInput('');
      setRetentionFeedback({
        type: 'success',
        message: res?.message || 'Player retained and permanently locked to this franchise.'
      });
      await Promise.all([refetch(), refetchEligiblePlayers()]);
    } catch (err: any) {
      setRetentionFeedback({ type: 'error', message: err.message || 'Failed to retain player.' });
    } finally {
      setIsSubmittingRetention(false);
    }
  };

  const handleSaveRetentionPrice = async (retentionId: string) => {
    if (!retentionTeam) return;
    const price = Number(editingRetentionPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setRetentionFeedback({ type: 'error', message: 'Retention price must be greater than ₹0.' });
      return;
    }
    setIsSubmittingRetention(true);
    setRetentionFeedback(null);
    try {
      await api.patch(`/teams/${retentionTeam.id}/retentions/${retentionId}`, {
        retentionPrice: Math.round(price)
      });
      setEditingRetentionId(null);
      setRetentionFeedback({ type: 'success', message: 'Retention price updated.' });
      await refetch();
    } catch (err: any) {
      setRetentionFeedback({ type: 'error', message: err.message || 'Failed to update retention price.' });
    } finally {
      setIsSubmittingRetention(false);
    }
  };

  const handleRemoveRetention = async (retentionId: string) => {
    if (!retentionTeam) return;
    setIsSubmittingRetention(true);
    setRetentionFeedback(null);
    try {
      await api.delete(`/teams/${retentionTeam.id}/retentions/${retentionId}`);
      setConfirmRemoveRetentionId(null);
      setRetentionFeedback({
        type: 'success',
        message: 'Retention removed. Player returned to the available pool.'
      });
      await Promise.all([refetch(), refetchEligiblePlayers()]);
    } catch (err: any) {
      setRetentionFeedback({ type: 'error', message: err.message || 'Failed to remove retention.' });
    } finally {
      setIsSubmittingRetention(false);
    }
  };

  const openAddTeamModal = () => {
    const defaultCatTournament =
      selectedCategory !== 'ALL'
        ? categories.find((c) => c.categoryKey === selectedCategory)?.tournamentId || tournamentId
        : categories[0]?.tournamentId || tournamentId;
    setCreateTournamentId(defaultCatTournament);
    setTeamName('');
    setTeamAbbr('');
    setTeamOwnerName('');
    setTeamLogoUrl('');
    setTeamColor('#2563EB');
    setShowAddTeamModal(true);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName || !teamAbbr) return;
    setIsSubmittingTeam(true);
    try {
      await api.post('/teams', {
        tournamentId: createTournamentId || tournamentId,
        name: teamName,
        abbreviation: teamAbbr.toUpperCase(),
        ownerName: teamOwnerName.trim() || null,
        logoUrl: teamLogoUrl.trim() || '',
        color: teamColor
      });
      setShowAddTeamModal(false);
      setTeamName('');
      setTeamAbbr('');
      setTeamOwnerName('');
      setTeamLogoUrl('');
      setTeamColor('#2563EB');
      refetch();
    } catch (err: any) {
      alert(err.message || 'Error creating team');
    } finally {
      setIsSubmittingTeam(false);
    }
  };

  const openEditTeamModal = (team: any) => {
    setEditingTeam(team);
    setEditTeamName(team.name || '');
    setEditTeamAbbr(team.abbreviation || '');
    setEditTeamOwnerName(team.ownerName || '');
    setEditTeamLogoUrl(team.logoUrl || '');
    setEditTeamColor(team.color || '#2563EB');
  };

  const handleUpdateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTeam || !editTeamName.trim() || !editTeamAbbr.trim()) return;
    setIsUpdatingTeam(true);
    try {
      await api.patch(`/teams/${editingTeam.id}`, {
        name: editTeamName.trim(),
        abbreviation: editTeamAbbr.trim().toUpperCase(),
        ownerName: editTeamOwnerName.trim() || null,
        logoUrl: editTeamLogoUrl.trim() || null,
        color: editTeamColor
      });
      setEditingTeam(null);
      refetch();
    } catch (err: any) {
      alert(err.message || 'Error updating franchise');
    } finally {
      setIsUpdatingTeam(false);
    }
  };

  const openEditOwnerModal = (team: any) => {
    const primaryOwner = team.memberships?.find((m: any) => m.role === 'PRIMARY_OWNER')?.user;
    const current = primaryOwner?.fullName || team.ownerName || '';
    setEditOwnerTeam(team);
    setEditOwnerCurrentName(current);
    setNewOwnerNameInput(current);
    setEditOwnerError(null);
  };

  const handleSaveOwnerName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOwnerTeam || isSavingOwnerName) return;
    const trimmed = newOwnerNameInput.trim();
    if (!trimmed) {
      setEditOwnerError('New owner name cannot be empty.');
      return;
    }
    if (trimmed.length > 120) {
      setEditOwnerError('Owner name must not exceed 120 characters.');
      return;
    }
    setIsSavingOwnerName(true);
    setEditOwnerError(null);
    setOwnerEditToast(null);
    try {
      await api.patch(`/teams/${editOwnerTeam.id}/owner`, { ownerName: trimmed });
      const updatedFranchiseName = editOwnerTeam.name;
      setEditOwnerTeam(null);
      setOwnerEditToast({
        type: 'success',
        message: `Updated owner for ${updatedFranchiseName} to "${trimmed}".`
      });
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ['host-owner-onboarding'] }),
        queryClient.invalidateQueries({ queryKey: ['tournament-teams'] })
      ]);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message || err?.message || 'Unable to update franchise owner name.';
      setEditOwnerError(msg);
    } finally {
      setIsSavingOwnerName(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeamForInvite) return;
    setIsSubmittingInvite(true);
    try {
      const res: any = await api.post(`/teams/${selectedTeamForInvite.id}/invite`, {
        fullName: ownerName,
        email: ownerEmail,
        phone: ownerPhone,
        role: ownerRole
      });

      setGeneratedInvite(res.data);
    } catch (err: any) {
      alert(err.message || 'Error sending invitation');
    } finally {
      setIsSubmittingInvite(false);
    }
  };

  const copyInviteLink = () => {
    if (generatedInvite?.inviteUrl) {
      navigator.clipboard.writeText(generatedInvite.inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="flex min-h-screen royal-stage-bg text-[#FFF7E6]">
      <AdminSidebar tournamentId={tournamentId} />

      <main className="flex-1 flex flex-col min-w-0">
        <AdminNavbar
          title="Franchise Teams & Owners"
          subtitle="Manage franchise squads, monitor purse deductions, and onboard authorized team owners"
          actions={
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={openAddTeamModal}
            >
              Add Franchise
            </Button>
          }
        />

        <div className="p-4 sm:p-8 space-y-6">
          {ownerEditToast && (
            <div
              role="status"
              data-testid="edit-owner-toast"
              className={`px-4 py-3 rounded-2xl border-2 text-xs font-bold flex items-center justify-between gap-3 ${
                ownerEditToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                  : 'bg-red-50 border-red-400 text-red-950'
              }`}
            >
              <span>{ownerEditToast.message}</span>
              <button
                type="button"
                onClick={() => setOwnerEditToast(null)}
                className="underline text-[11px] font-black cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Category Filter Tabs across MEN / WOMEN / LEGENDS */}
          {categories.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 parchment-card px-4 py-3 rounded-2xl border-2 border-[#B77B28]/75">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-widest text-[#6E3B1F] mr-1">
                  Category:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer ${
                    selectedCategory === 'ALL'
                      ? 'bg-[#8D1619] text-[#FFFDF7] border-[#F0C56C] shadow-sm'
                      : 'bg-[#FFFDF7] text-[#452016] border-[#B77B28]/45 hover:border-[#8D1619]'
                  }`}
                >
                  All Categories ({teams.length})
                </button>
                {categories.map((cat) => {
                  const catCount = teams.filter((t) => t.categoryKey === cat.categoryKey).length;
                  return (
                    <button
                      key={cat.tournamentId}
                      type="button"
                      onClick={() => setSelectedCategory(cat.categoryKey)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer ${
                        selectedCategory === cat.categoryKey
                          ? 'bg-[#8D1619] text-[#FFFDF7] border-[#F0C56C] shadow-sm'
                          : 'bg-[#FFFDF7] text-[#452016] border-[#B77B28]/45 hover:border-[#8D1619]'
                      }`}
                    >
                      {cat.categoryKey} ({catCount})
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-bold text-[#6E3B1F]">
                Teams & owner policies isolated per category
              </span>
            </div>
          )}
          {/* Top Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Franchise Teams</span>
                <p className="text-2xl font-black text-[#452016] tracking-tight mt-0.5 tabular-nums">{metrics.totalTeams}</p>
              </div>
              <div className="p-2.5 bg-[#B51E22]/10 text-[#8D1619] rounded-xl border border-[#B51E22]/25">
                <Trophy className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Total Purse Budget</span>
                <p className="text-xl font-black text-[#452016] tracking-tight mt-0.5 tabular-nums">
                  ₹{metrics.totalAllocated.toLocaleString()}
                </p>
              </div>
              <div className="p-2.5 bg-[#D99A27]/20 text-[#8F5312] rounded-xl border border-[#B77B28]/35">
                <Wallet className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Total Spent</span>
                <p className="text-xl font-black text-[#8D1619] tracking-tight mt-0.5 tabular-nums">
                  ₹{metrics.totalSpent.toLocaleString()}
                </p>
              </div>
              <div className="p-2.5 bg-[#B51E22]/10 text-[#8D1619] rounded-xl border border-[#B51E22]/25">
                <TrendingDown className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Players Acquired</span>
                <p className="text-2xl font-black text-[#075C4C] tracking-tight mt-0.5 tabular-nums">{metrics.totalPlayersAcquired}</p>
              </div>
              <div className="p-2.5 bg-[#075C4C]/12 text-[#075C4C] rounded-xl border border-[#075C4C]/25">
                <UserCheck className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Teams Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <CardLoadingSkeleton key={i} />
              ))}
            </div>
          ) : isTeamsError ? (
            <div className="parchment-card rounded-3xl border-2 border-red-400 p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="font-display font-black text-base text-[#8D1619] uppercase">
                  Unable to Load Franchise Teams
                </h3>
                <p className="text-xs font-semibold text-[#6E3B1F] mt-1">
                  {(teamsError as any)?.message || 'The server returned an unexpected error while loading franchises.'}
                </p>
              </div>
              <Button variant="primary" size="sm" onClick={() => refetch()}>
                Retry Load
              </Button>
            </div>
          ) : filteredTeams.length === 0 ? (
            <EmptyState
              title="No Franchise Teams Created"
              description="Create franchise teams to participate in this cricket tournament auction, allocate team purses, and assign owners."
              actionLabel="Add First Team"
              onAction={openAddTeamModal}
            />
          ) : (
            <div className="space-y-8">
              {groupedTeamSections.map((section) => (
                <div key={section.key} className="space-y-3">
                  {section.label && (
                    <div className="flex items-center justify-between border-b border-[#B77B28]/40 pb-2">
                      <h2 className="font-display font-black text-base sm:text-lg uppercase tracking-wider text-[#F0C56C]">
                        {section.label}
                      </h2>
                      <span className="text-xs font-bold text-[#FFF0CB]/80">
                        {section.teams.length} Franchise{section.teams.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {section.teams.map((team) => {
                      const owner = team.memberships?.find((m: any) => m.role === 'PRIMARY_OWNER')?.user;
                      const isLogoPending = !team.logoUrl || team.logoStatus === 'PENDING';
                      const isIdentityPending = String(team.name || '').trim().toLowerCase() === 'pending';
                      const retainedPlayers: any[] = Array.isArray(team.retainedPlayers) ? team.retainedPlayers : [];
                      const retainedCount = Number(team.retainedCount ?? retainedPlayers.length);
                      const retainedSpent = Number(
                        team.retainedSpent ??
                          retainedPlayers.reduce((sum: number, r: any) => sum + (Number(r.retentionPrice) || 0), 0)
                      );
                      const auctionCount = Number(team.auctionCount ?? team.purchases?.length ?? 0);
                      const auctionSpent = Number(team.auctionSpent ?? Math.max(0, (Number(team.spentPurse) || 0) - retainedSpent));
                      const squadSize = Number(team.squadCount ?? retainedCount + auctionCount);
                      const spentPct = team.initialPurse > 0
                        ? Math.min(100, Math.round(((team.spentPurse || 0) / team.initialPurse) * 100))
                        : 0;

                      return (
                        <div
                          key={team.id}
                          className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 shadow-md hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden"
                        >
                          <div>
                            {/* Color Header Banner */}
                            <div
                              className="p-5 text-white flex items-center justify-between gap-2 relative overflow-hidden"
                              style={{ backgroundColor: team.color || '#8D1619' }}
                            >
                              <div className="flex items-center gap-3.5 z-10 min-w-0">
                                <TeamShield
                                  teamId={team.id}
                                  abbreviation={team.abbreviation}
                                  name={team.name}
                                  color={team.color}
                                  logoUrl={team.logoUrl}
                                  size="md"
                                  customSize={{ width: 44, height: 44 }}
                                />
                                <div className="min-w-0">
                                  <h3 className="font-black text-white text-lg tracking-tight leading-tight font-display uppercase truncate">
                                    {team.name}
                                  </h3>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="text-[11px] font-bold text-white/85 uppercase tracking-widest">
                                      {team.abbreviation} Franchise
                                    </span>
                                    {team.categoryKey && (
                                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-black/25 text-[#FFF0CB] border border-white/30">
                                        {team.categoryKey}
                                      </span>
                                    )}
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                                        isLogoPending
                                          ? 'bg-amber-400/20 text-[#FFF0CB] border-[#F0C56C]/60'
                                          : 'bg-emerald-500/25 text-emerald-100 border-emerald-300/50'
                                      }`}
                                    >
                                      Logo: {isLogoPending ? 'Pending' : 'Uploaded'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="z-10 shrink-0 flex items-center gap-1.5">
                                <button
                                  onClick={() => openEditTeamModal(team)}
                                  className="p-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold transition-colors border border-white/25 shadow-2xs backdrop-blur-xs cursor-pointer"
                                  title="Edit Franchise Details"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedTeamForInvite(team);
                                    setGeneratedInvite(null);
                                    setOwnerName(team.ownerName || '');
                                    setOwnerEmail('');
                                    setOwnerPhone('');
                                    setShowInviteModal(true);
                                  }}
                                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 border border-white/25 shadow-2xs backdrop-blur-xs cursor-pointer"
                                  title="Invite Team Owner"
                                >
                                  <UserPlus className="w-3.5 h-3.5" />
                                  <span>Invite</span>
                                </button>
                              </div>

                              {/* Subtle background glow */}
                              <div className="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-white/10 blur-xl pointer-events-none" />
                            </div>

                            {/* Content Body */}
                            <div className="p-5 space-y-4">
                              {isIdentityPending && (
                                <div className="p-2.5 rounded-xl bg-amber-100/90 border border-amber-400 text-amber-950 text-[11px] flex items-center justify-between gap-2">
                                  <span className="font-bold">
                                    Temporary Pending entry — franchise details awaiting confirmation.
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openEditTeamModal(team)}
                                    className="font-black underline text-[#8D1619] shrink-0 cursor-pointer"
                                  >
                                    Update
                                  </button>
                                </div>
                              )}
                              {team.tournament?.name && (
                                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/40 text-[11px]">
                                  <span className="font-bold uppercase tracking-wider text-[#6E3B1F]">
                                    Tournament
                                  </span>
                                  <span className="font-black text-[#8D1619] truncate">
                                    {team.tournament.name}
                                  </span>
                                </div>
                              )}
                              {/* Purse Gauge Bar */}
                              <div>
                                <div className="flex items-center justify-between text-xs mb-1.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Purse Utilization</span>
                                  <span className="font-black text-[#452016] tabular-nums">{spentPct}% Spent</span>
                                </div>
                                <div className="w-full h-2.5 bg-[#EBD29D] rounded-full overflow-hidden border border-[#B77B28]/40">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                      width: `${spentPct}%`,
                                      backgroundColor: team.color || '#8D1619'
                                    }}
                                  />
                                </div>
                              </div>

                              {/* Purse Metrics Cards */}
                              <div className="grid grid-cols-3 gap-2">
                                <div className="bg-[#FFFDF7] p-2.5 rounded-2xl border border-[#B77B28]/45 shadow-inner">
                                  <span className="text-[9px] font-bold text-[#6E3B1F] uppercase tracking-wider block">
                                    Initial Purse
                                  </span>
                                  <span className="text-sm font-black text-[#452016] tabular-nums">
                                    ₹{Number(team.initialPurse).toLocaleString()}
                                  </span>
                                </div>
                                <div className="bg-[#FFFDF7] p-2.5 rounded-2xl border border-[#B77B28]/45 shadow-inner">
                                  <span className="text-[9px] font-bold text-[#6E3B1F] uppercase tracking-wider block">
                                    Remaining
                                  </span>
                                  <span className="text-sm font-black text-[#075C4C] tabular-nums">
                                    ₹{Number(team.remainingPurse).toLocaleString()}
                                  </span>
                                </div>
                                <div className="bg-[#FFFDF7] p-2.5 rounded-2xl border border-[#B77B28]/45 shadow-inner">
                                  <span className="text-[9px] font-bold text-[#6E3B1F] uppercase tracking-wider block">
                                    Spent
                                  </span>
                                  <span className="text-sm font-black text-[#8D1619] tabular-nums">
                                    ₹{Number(team.spentPurse || 0).toLocaleString()}
                                  </span>
                                </div>
                              </div>

                              {/* Retained Players Summary & Action */}
                              <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/55">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded bg-[#B77B28]/20 text-[#6E3B1F] border border-[#B77B28]/40 text-[9px] font-black uppercase tracking-wider">
                                      Retained
                                    </span>
                                    <span className="text-xs font-black text-[#452016] tabular-nums">
                                      {retainedCount} Player{retainedCount === 1 ? '' : 's'}
                                    </span>
                                    <span className="text-[11px] font-bold text-[#8D1619] tabular-nums">
                                      (₹{retainedSpent.toLocaleString()})
                                    </span>
                                  </div>
                                  <p className="text-[10px] font-semibold text-[#6E3B1F] mt-0.5 tabular-nums">
                                    Auction: {auctionCount} • ₹{auctionSpent.toLocaleString()}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openRetentionModal(team)}
                                  className="px-2.5 py-1.5 rounded-xl bg-[#8D1619] hover:bg-[#6E1012] text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0"
                                >
                                  Manage
                                </button>
                              </div>

                              {/* Owner Section */}
                              <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                  <span className="text-[10px] font-bold text-[#6E3B1F] uppercase tracking-wider block">
                                    Franchise Owner
                                  </span>
                                  {canEditOwner && (
                                    <button
                                      type="button"
                                      data-testid={`edit-owner-btn-${team.id}`}
                                      onClick={() => openEditOwnerModal(team)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFDF7] hover:bg-[#F4D79D]/60 border border-[#B77B28]/60 text-[10px] font-black text-[#8D1619] uppercase tracking-wider transition-colors cursor-pointer"
                                      title="Edit Franchise Owner Name"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                      <span>Edit Owner</span>
                                    </button>
                                  )}
                                </div>
                                {owner ? (
                                  <div className="flex items-center justify-between p-3 bg-[#075C4C]/10 rounded-2xl border border-[#075C4C]/35">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-8 h-8 rounded-xl bg-[#075C4C] text-[#FFF7E6] font-bold flex items-center justify-center text-xs">
                                        {owner.fullName.charAt(0)}
                                      </div>
                                      <div>
                                        <p className="font-bold text-[#073D35] text-xs">{owner.fullName}</p>
                                        <p className="text-[10px] text-[#075C4C] truncate max-w-[170px]">{owner.email}</p>
                                      </div>
                                    </div>
                                    <ShieldCheck className="w-4 h-4 text-[#075C4C] shrink-0" />
                                  </div>
                                ) : team.ownerName ? (
                                  <div className="flex items-center justify-between gap-2 p-3 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/55">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div className="w-8 h-8 rounded-xl bg-[#8D1619] text-[#FFF7E6] font-bold flex items-center justify-center text-xs shrink-0">
                                        {team.ownerName.charAt(0).toUpperCase()}
                                      </div>
                                      <div className="min-w-0">
                                        <p className="font-black text-[#452016] text-xs break-words leading-snug">
                                          {team.ownerName}
                                        </p>
                                        <p className="text-[10px] font-bold text-[#8F5312] mt-0.5">
                                          Account Setup Pending
                                        </p>
                                      </div>
                                    </div>
                                    <button
                                      onClick={() => {
                                        setSelectedTeamForInvite(team);
                                        setGeneratedInvite(null);
                                        setOwnerName(team.ownerName || '');
                                        setShowInviteModal(true);
                                      }}
                                      className="text-[11px] font-black text-[#8D1619] underline hover:text-[#452016] cursor-pointer shrink-0"
                                    >
                                      Invite Later
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between p-3 bg-[#D99A27]/15 rounded-2xl border border-[#B77B28]/45">
                                    <div className="text-[11px] text-[#452016] font-semibold">
                                      No owner onboarded yet.
                                    </div>
                                    <button
                                      onClick={() => {
                                        setSelectedTeamForInvite(team);
                                        setGeneratedInvite(null);
                                        setShowInviteModal(true);
                                      }}
                                      className="text-[11px] font-black text-[#8D1619] underline hover:text-[#452016] cursor-pointer"
                                    >
                                      Send Link
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Squad Footer with Roster Drawer Trigger */}
                          <div className="p-4 bg-[#F4D79D]/35 border-t border-[#B77B28]/35 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Users className="w-4 h-4 text-[#8D1619] shrink-0" />
                              <span className="text-xs font-bold text-[#452016] tabular-nums truncate">
                                {team.maxSquadLimit ? `${squadSize} / ${team.maxSquadLimit}` : squadSize} Squad ({retainedCount} Ret)
                              </span>
                            </div>

                            <button
                              onClick={() => setSelectedTeamForSquad(team)}
                              className="text-xs font-black text-[#8D1619] hover:text-[#452016] flex items-center gap-1 group cursor-pointer shrink-0"
                            >
                              <span>View Squad</span>
                              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Host Owner Provisioning & Franchise Approvals */}
          <div className="pt-4">
            <HostOwnerOnboardingPanel
              tournamentId={tournamentId}
              activeCategory={categories.length > 1 ? selectedCategory : undefined}
              onCategoryChange={categories.length > 1 ? setSelectedCategory : undefined}
              canEditOwner={canEditOwner}
              onEditOwner={openEditOwnerModal}
            />
          </div>
        </div>
      </main>

      {/* Team Squad Roster Modal */}
      {activeSquadTeam && (
        <Modal
          isOpen={!!activeSquadTeam}
          onClose={() => setSelectedTeamForSquad(null)}
          title={`${activeSquadTeam.name} Squad Roster`}
          subtitle={`${activeSquadTeam.retainedCount ?? activeSquadTeam.retainedPlayers?.length ?? 0} retained + ${activeSquadTeam.auctionCount ?? activeSquadTeam.purchases?.length ?? 0} auction • ₹${Number(activeSquadTeam.spentPurse || 0).toLocaleString()} spent`}
          maxWidth="2xl"
        >
          <div className="space-y-4">
            <div className="max-h-[60vh] overflow-y-auto space-y-5 pr-1">
              {activeSquadTeam.retainedPlayers && activeSquadTeam.retainedPlayers.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-amber-200">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                      Retained Players ({activeSquadTeam.retainedPlayers.length})
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 tabular-nums">
                      ₹{Number(activeSquadTeam.retainedSpent || 0).toLocaleString()} Retained
                    </span>
                  </div>
                  <div className="divide-y divide-amber-100/80">
                    {activeSquadTeam.retainedPlayers.map((ret: any) => {
                      const playerInfo = resolveSquadPlayerDetails(
                        ret,
                        activeSquadTeam.categoryKey || activeSquadTeam.tournament?.categoryLabel
                      );
                      return (
                        <div key={ret.id || playerInfo.id} className="py-2.5 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {playerInfo.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={playerInfo.id}
                                src={playerInfo.photoUrl}
                                alt={playerInfo.name}
                                fallbackText={playerInfo.initials}
                                className="h-10 w-10 shrink-0 rounded-2xl border border-amber-300"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-800 border border-amber-300 font-bold flex items-center justify-center text-xs shrink-0">
                                {playerInfo.initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-bold text-admin-text text-sm truncate">{playerInfo.name}</p>
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                                  {playerInfo.acquisitionBadgeLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-admin-muted">
                                {playerInfo.playerNumber ? <span>#{playerInfo.playerNumber}</span> : null}
                                <span className="font-semibold text-brand-600 uppercase">
                                  {playerInfo.roleLabel}
                                </span>
                                {playerInfo.category ? (
                                  <>
                                    <span>•</span>
                                    <span>{playerInfo.category}</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[10px] font-bold text-amber-700 uppercase block">Retention</span>
                            <span className="text-sm font-black text-amber-800 tabular-nums">
                              ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-gray-200">
                  <span className="text-[11px] font-black uppercase tracking-wider text-admin-muted">
                    Auction Acquisitions ({activeSquadTeam.purchases?.length || 0})
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                    ₹{Number(activeSquadTeam.auctionSpent || 0).toLocaleString()} Auction
                  </span>
                </div>
                {activeSquadTeam.purchases && activeSquadTeam.purchases.length > 0 ? (
                  <div className="divide-y divide-gray-100">
                    {activeSquadTeam.purchases.map((pur: any) => {
                      const playerInfo = resolveSquadPlayerDetails(
                        pur,
                        activeSquadTeam.categoryKey || activeSquadTeam.tournament?.categoryLabel
                      );
                      return (
                        <div key={pur.id || playerInfo.id} className="py-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {playerInfo.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={playerInfo.id}
                                src={playerInfo.photoUrl}
                                alt={playerInfo.name}
                                fallbackText={playerInfo.initials}
                                className="h-10 w-10 shrink-0 rounded-2xl border border-slate-200"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-2xl bg-brand-50 text-brand-600 font-bold flex items-center justify-center text-xs shrink-0">
                                {playerInfo.initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-bold text-admin-text text-sm truncate">{playerInfo.name}</p>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                                  {playerInfo.acquisitionBadgeLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-admin-muted">
                                <span className="font-semibold text-brand-600 uppercase">
                                  {playerInfo.roleLabel}
                                </span>
                                {playerInfo.category ? (
                                  <>
                                    <span>•</span>
                                    <span>{playerInfo.category}</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[10px] font-bold text-admin-muted uppercase block">Winning Bid</span>
                            <span className="text-sm font-black text-emerald-600 tabular-nums">
                              ₹{Number(pur.purchasePrice || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-6 text-center text-admin-muted text-xs font-medium">
                    No auction acquisitions yet. Live auction purchases will appear here automatically.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-admin-border flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const t = activeSquadTeam;
                  setSelectedTeamForSquad(null);
                  openRetentionModal(t);
                }}
              >
                Manage Retained Players
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedTeamForSquad(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add Team Modal */}
      {showAddTeamModal && (
        <Modal
          isOpen={showAddTeamModal}
          onClose={() => setShowAddTeamModal(false)}
          title="Add Franchise Team"
          subtitle="Register a new team for this tournament and assign theme color"
          maxWidth="md"
        >
          <form onSubmit={handleCreateTeam} className="space-y-4">
            {categories.length > 1 && (
              <Select
                label="Tournament Category"
                value={createTournamentId || tournamentId}
                onChange={(e) => setCreateTournamentId(e.target.value)}
                options={categories.map((cat) => ({
                  value: cat.tournamentId,
                  label: `${cat.categoryKey} — ${cat.tournamentName}`
                }))}
              />
            )}

            <Input
              label="Franchise Team Name"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="e.g. Tech Ninjas"
            />

            <Input
              label="Abbreviation (2-5 uppercase characters)"
              required
              maxLength={5}
              value={teamAbbr}
              onChange={(e) => setTeamAbbr(e.target.value.toUpperCase())}
              placeholder="e.g. TN"
            />

            <Input
              label="Franchise Owner Name (Optional / Informational)"
              value={teamOwnerName}
              onChange={(e) => setTeamOwnerName(e.target.value)}
              placeholder="e.g. Ashish (credentials can be configured later)"
            />

            <Input
              label="Franchise Logo URL or Asset Path (Optional)"
              value={teamLogoUrl}
              onChange={(e) => setTeamLogoUrl(e.target.value)}
              placeholder="e.g. /images/franchises/... or https://..."
            />

            <div>
              <label className="block text-xs font-bold text-admin-text mb-2">Team Brand Color</label>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {PRESET_COLORS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setTeamColor(preset.hex)}
                    className={`h-9 rounded-xl flex items-center justify-center border transition-all ${
                      teamColor === preset.hex ? 'border-brand-600 ring-2 ring-brand-500/30' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {teamColor === preset.hex && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-admin-border">
                <input
                  type="color"
                  value={teamColor}
                  onChange={(e) => setTeamColor(e.target.value)}
                  className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                />
                <span className="text-xs font-mono font-bold text-admin-text">{teamColor}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-admin-border">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowAddTeamModal(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isSubmittingTeam}
                icon={Plus}
              >
                Create Franchise
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Franchise Modal (also allows finalizing Pending franchise details cleanly without duplicates) */}
      {editingTeam && (
        <Modal
          isOpen={!!editingTeam}
          onClose={() => setEditingTeam(null)}
          title="Edit Franchise Details"
          subtitle={`Update team details for ${editingTeam.name} without creating a duplicate record`}
          maxWidth="md"
        >
          <form onSubmit={handleUpdateTeam} className="space-y-4">
            <Input
              label="Franchise Team Name"
              required
              value={editTeamName}
              onChange={(e) => setEditTeamName(e.target.value)}
              placeholder="Enter finalized franchise name"
            />

            <Input
              label="Abbreviation (2-5 uppercase characters)"
              required
              maxLength={5}
              value={editTeamAbbr}
              onChange={(e) => setEditTeamAbbr(e.target.value.toUpperCase())}
              placeholder="e.g. GCCL"
            />

            <Input
              label="Franchise Owner Name (Informational)"
              value={editTeamOwnerName}
              onChange={(e) => setEditTeamOwnerName(e.target.value)}
              placeholder="Enter owner display name"
            />

            <div className="space-y-2">
              <Input
                label="Franchise Logo URL or Asset Path"
                value={editTeamLogoUrl}
                onChange={(e) => setEditTeamLogoUrl(e.target.value)}
                placeholder="/images/franchises/... or https://..."
              />
              <div className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl border border-admin-border">
                <TeamShield
                  teamId={editingTeam.id}
                  abbreviation={editTeamAbbr || editingTeam.abbreviation}
                  name={editTeamName || editingTeam.name}
                  color={editTeamColor}
                  logoUrl={editTeamLogoUrl || null}
                  size="sm"
                  customSize={{ width: 38, height: 38 }}
                />
                <span className="text-[11px] font-semibold text-admin-muted">
                  Live shield/logo preview
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-admin-text mb-2">Team Brand Color</label>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {PRESET_COLORS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setEditTeamColor(preset.hex)}
                    className={`h-9 rounded-xl flex items-center justify-center border transition-all ${
                      editTeamColor === preset.hex ? 'border-brand-600 ring-2 ring-brand-500/30' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    {editTeamColor === preset.hex && <Check className="w-4 h-4 text-white" />}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-admin-border">
                <input
                  type="color"
                  value={editTeamColor}
                  onChange={(e) => setEditTeamColor(e.target.value)}
                  className="w-8 h-8 rounded-lg cursor-pointer border-0 bg-transparent"
                />
                <span className="text-xs font-mono font-bold text-admin-text">{editTeamColor}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-admin-border">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEditingTeam(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isUpdatingTeam}
                icon={Check}
              >
                Save Franchise
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Franchise Owner Modal */}
      {editOwnerTeam && (
        <Modal
          isOpen={!!editOwnerTeam}
          onClose={() => {
            if (!isSavingOwnerName) setEditOwnerTeam(null);
          }}
          title="Edit Franchise Owner"
          subtitle="Updates the display name on the franchise and any linked Primary Owner account without altering login credentials or purse."
          maxWidth="md"
        >
          <form
            data-testid="edit-owner-modal-form"
            onSubmit={handleSaveOwnerName}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-admin-text mb-1">
                Franchise Name
              </label>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-black text-slate-900">
                {editOwnerTeam.name} ({editOwnerTeam.abbreviation})
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-admin-text mb-1">
                Current Owner Name
              </label>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
                {editOwnerCurrentName || 'Unassigned'}
              </div>
            </div>

            <Input
              label="New Owner Name"
              required
              maxLength={120}
              value={newOwnerNameInput}
              disabled={isSavingOwnerName}
              onChange={(e) => {
                setNewOwnerNameInput(e.target.value);
                if (editOwnerError) setEditOwnerError(null);
              }}
              placeholder="Enter updated owner full name"
            />

            {editOwnerError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-900">
                {editOwnerError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-admin-border">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSavingOwnerName}
                onClick={() => setEditOwnerTeam(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isSavingOwnerName}
                disabled={isSavingOwnerName || !newOwnerNameInput.trim()}
                icon={Check}
              >
                Save Changes
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Invite Owner Modal */}
      {showInviteModal && selectedTeamForInvite && (
        <Modal
          isOpen={showInviteModal}
          onClose={() => setShowInviteModal(false)}
          title="Invite Franchise Owner"
          subtitle={`Authorize an owner or bidder for ${selectedTeamForInvite.name}`}
          maxWidth="md"
        >
          {!generatedInvite ? (
            <form onSubmit={handleSendInvite} className="space-y-4">
              <Input
                label="Owner Full Name"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="e.g. Rajesh Mehra"
              />

              <Input
                label="Email Address"
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@company.com"
              />

              <Input
                label="WhatsApp / Phone Number"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="+919876543210"
              />

              <Select
                label="Owner Role"
                value={ownerRole}
                onChange={(e) => setOwnerRole(e.target.value)}
                options={[
                  { value: 'PRIMARY_OWNER', label: 'Primary Franchise Owner (Full Control)' },
                  { value: 'CO_OWNER', label: 'Co-Owner (Authorized Bidder)' },
                  { value: 'ANALYST', label: 'Team Analyst (Read-Only)' }
                ]}
              />

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-admin-border">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowInviteModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={isSubmittingInvite}
                  icon={UserPlus}
                >
                  Generate Invitation
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-950 text-xs">
                <p className="font-bold flex items-center gap-1.5 mb-1 text-emerald-900">
                  <Check className="w-4 h-4 text-emerald-600" />
                  Invitation Created Successfully!
                </p>
                <p className="text-[11px] text-emerald-700">
                  Share this secure single-use link with {generatedInvite.fullName}. They can join without complex passwords.
                </p>
              </div>

              <div className="p-3 bg-slate-50 rounded-2xl border border-admin-border flex items-center justify-between gap-2">
                <span className="text-xs text-admin-text truncate font-mono select-all">
                  {generatedInvite.inviteUrl}
                </span>
                <button
                  onClick={copyInviteLink}
                  className="p-2 bg-white hover:bg-slate-100 rounded-xl border border-admin-border text-admin-text text-xs font-bold shrink-0 transition-colors shadow-2xs"
                  title="Copy link to clipboard"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <a
                href={`https://wa.me/${ownerPhone ? ownerPhone.replace(/[\+\s\-]/g, '') : ''}?text=${encodeURIComponent(
                  `Hi ${ownerName}, you have been invited to manage ${selectedTeamForInvite.name} on AuctionOS! Join here: ${generatedInvite.inviteUrl}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Directly on WhatsApp</span>
              </a>

              <Button
                variant="secondary"
                size="md"
                className="w-full"
                onClick={() => {
                  setShowInviteModal(false);
                  refetch();
                }}
              >
                Done
              </Button>
            </div>
          )}
        </Modal>
      )}

      {/* Manage Retained Players Modal */}
      {retentionTeam && (
        <Modal
          isOpen={!!retentionTeam}
          onClose={() => {
            setSelectedTeamIdForRetention(null);
            setConfirmRemoveRetentionId(null);
            setEditingRetentionId(null);
            setRetentionFeedback(null);
          }}
          title={`${retentionTeam.name} — Retained Players`}
          subtitle={`${retentionTeam.categoryKey || 'Tournament'} • Permanent retention locks players out of auction resets`}
          maxWidth="2xl"
        >
          <div className="space-y-5">
            {/* Summary Metrics */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                  Retained Count
                </span>
                <span className="text-lg font-black text-amber-950 tabular-nums">
                  {retentionTeam.retainedCount ?? retentionTeam.retainedPlayers?.length ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">
                  Retained Spent
                </span>
                <span className="text-lg font-black text-amber-950 tabular-nums">
                  ₹{Number(retentionTeam.retainedSpent || 0).toLocaleString()}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">
                  Remaining Purse
                </span>
                <span className="text-lg font-black text-emerald-950 tabular-nums">
                  ₹{Number(retentionTeam.remainingPurse || 0).toLocaleString()}
                </span>
              </div>
            </div>

            {retentionFeedback && (
              <div
                className={`p-3 rounded-2xl border text-xs font-bold ${
                  retentionFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {retentionFeedback.message}
              </div>
            )}

            {/* Existing Retained Players List */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-admin-muted">
                  Assigned Retained Players
                </h4>
              </div>
              {retentionTeam.retainedPlayers && retentionTeam.retainedPlayers.length > 0 ? (
                <div className="divide-y divide-gray-100 max-h-60 overflow-y-auto border border-gray-200 rounded-2xl px-3">
                  {retentionTeam.retainedPlayers.map((ret: any) => {
                    const isEditingThis = editingRetentionId === ret.id;
                    const isConfirmingRemove = confirmRemoveRetentionId === ret.id;
                    const playerInfo = resolveSquadPlayerDetails(
                      ret,
                      retentionTeam.categoryKey || retentionTeam.tournament?.categoryLabel
                    );
                    return (
                      <div key={ret.id || playerInfo.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {playerInfo.photoUrl ? (
                            <ResponsivePlayerImage
                              imageId={playerInfo.id}
                              src={playerInfo.photoUrl}
                              alt={playerInfo.name}
                              fallbackText={playerInfo.initials}
                              className="h-10 w-10 shrink-0 rounded-2xl border border-amber-300"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-xs shrink-0">
                              {playerInfo.initials}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-admin-text text-sm truncate">{playerInfo.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase">
                                {playerInfo.acquisitionBadgeLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-admin-muted">
                              {playerInfo.playerNumber ? `#${playerInfo.playerNumber} • ` : ''}
                              {playerInfo.roleLabel}
                              {playerInfo.category ? ` • ${playerInfo.category}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isEditingThis ? (
                            <>
                              <input
                                type="number"
                                min={1}
                                value={editingRetentionPrice}
                                onChange={(e) => setEditingRetentionPrice(e.target.value)}
                                className="w-28 px-2.5 py-1.5 rounded-xl border border-amber-400 text-xs font-bold text-admin-text tabular-nums"
                                disabled={isSubmittingRetention}
                              />
                              <Button
                                size="xs"
                                variant="primary"
                                onClick={() => handleSaveRetentionPrice(ret.id)}
                                disabled={isSubmittingRetention}
                              >
                                Save
                              </Button>
                              <button
                                type="button"
                                onClick={() => setEditingRetentionId(null)}
                                className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 cursor-pointer"
                                title="Cancel"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : isConfirmingRemove ? (
                            <>
                              <span className="text-[11px] font-bold text-rose-700">Remove?</span>
                              <Button
                                size="xs"
                                variant="danger"
                                onClick={() => handleRemoveRetention(ret.id)}
                                disabled={isSubmittingRetention}
                              >
                                Confirm Remove
                              </Button>
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => setConfirmRemoveRetentionId(null)}
                                disabled={isSubmittingRetention}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <>
                              <span className="text-sm font-black text-amber-800 tabular-nums mr-1">
                                ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRetentionId(ret.id);
                                  setEditingRetentionPrice(String(ret.retentionPrice || ''));
                                  setConfirmRemoveRetentionId(null);
                                }}
                                className="p-1.5 rounded-lg border border-gray-200 text-admin-text hover:bg-gray-50 cursor-pointer"
                                title="Edit retention price"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmRemoveRetentionId(ret.id);
                                  setEditingRetentionId(null);
                                }}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Remove retained player"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-2xl border border-dashed border-gray-300 text-center text-xs font-medium text-admin-muted">
                  No players retained for {retentionTeam.name} yet.
                </div>
              )}
            </div>

            {/* Add Retained Player Form */}
            <form onSubmit={handleAssignRetention} className="pt-4 border-t border-gray-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-admin-text">
                  Retain Eligible Player ({retentionTeam.categoryKey || 'Same Category Only'})
                </h4>
                <span className="text-[11px] font-semibold text-admin-muted">
                  {isLoadingEligiblePlayers ? 'Loading pool...' : `${filteredEligiblePlayers.length} available`}
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-admin-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter players by name, #number or role..."
                  value={retPlayerSearch}
                  onChange={(e) => setRetPlayerSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 text-xs text-admin-text bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-admin-muted block mb-1">
                    Player
                  </label>
                  <select
                    value={retSelectedPlayerId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setRetSelectedPlayerId(pid);
                      const chosen = retentionEligiblePlayers.find((p: any) => p.id === pid);
                      if (chosen && !retPriceInput) {
                        setRetPriceInput(String(chosen.basePrice || 10000));
                      }
                    }}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-admin-text bg-white"
                  >
                    <option value="">Select eligible player from {retentionTeam.categoryKey || 'pool'}...</option>
                    {filteredEligiblePlayers.map((p: any) => (
                      <option key={p.id} value={p.id}>
                        #{p.playerNumber || '—'} {p.fullName} ({p.role?.replace(/_/g, ' ')}) — Base ₹{Number(p.basePrice || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-admin-muted block mb-1">
                    Retention Price (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={100}
                    required
                    placeholder="e.g. 10000"
                    value={retPriceInput}
                    onChange={(e) => setRetPriceInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-admin-text bg-white tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedTeamIdForRetention(null)}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={isSubmittingRetention}
                  disabled={!retSelectedPlayerId || !retPriceInput}
                >
                  Assign Retained Player
                </Button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
