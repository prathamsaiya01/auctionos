'use client';

import React, { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '@/lib/api';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminNavbar } from '@/components/layout/AdminNavbar';
import { TradingCard } from '@/components/ui/TradingCard';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import {
  getVisiblePlayerStats,
  getVisibleCustomStatements
} from '@/components/players/PlayerShowcaseModal';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardLoadingSkeleton } from '@/components/ui/LoadingSkeleton';
import { formatPlayerNumber, validatePlayerBasePrice } from '@auctionos/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  Users,
  Search,
  Filter,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Award,
  Sparkles,
  LayoutGrid,
  List,
  Flame,
  TrendingUp,
  X,
  Phone,
  MapPin,
  Calendar,
  Trophy,
  Activity,
  Layers,
  ChevronRight,
  IndianRupee,
  Edit3,
  Ban,
  RotateCcw,
  Trash2
} from 'lucide-react';

export default function PlayersPage() {
  const params = useParams();
  const tournamentId = params?.id as string;

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [roleFilter, setRoleFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pool' | 'sold' | 'unsold' | 'retained' | 'marquee' | 'inactive'>('all');
  const [search, setSearch] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<any | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Player form state (Add & Edit)
  const [playerNumberInput, setPlayerNumberInput] = useState<string>('');
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState('ALL_ROUNDER');
  const [category, setCategory] = useState('Regular');
  const [basePrice, setBasePrice] = useState(1000);
  const [age, setAge] = useState(24);
  const [city, setCity] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [battingStyle, setBattingStyle] = useState('RIGHT_HAND');
  const [bowlingStyle, setBowlingStyle] = useState('RIGHT_ARM_MEDIUM');
  const [isMarqueeFlag, setIsMarqueeFlag] = useState(false);

  const { data: tournamentInfo } = useQuery({
    queryKey: ['tournament', tournamentId],
    queryFn: async () => {
      const res: any = await api.get(`/tournaments/${tournamentId}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  const { data: playersData, isLoading, refetch } = useQuery({
    queryKey: ['players', tournamentId, roleFilter, categoryFilter, search],
    queryFn: async () => {
      const q = new URLSearchParams();
      if (roleFilter) q.append('role', roleFilter);
      if (categoryFilter) q.append('category', categoryFilter);
      if (search) q.append('search', search);

      const res: any = await api.get(`/players/tournament/${tournamentId}?${q.toString()}`);
      return res.data;
    },
    enabled: !!tournamentId
  });

  const rawPlayers: any[] = playersData || [];

  const categoryOptions = useMemo(() => {
    const rawCfg = tournamentInfo?.settings?.categoriesConfigJson;
    const configured: string[] = Array.isArray(rawCfg)
      ? rawCfg.map((c: any) => (typeof c === 'string' ? c : c?.name || '')).filter(Boolean)
      : ['MEN', 'WOMEN', 'LEGENDS', 'Marquee', 'Regular'];
    const dynamic = rawPlayers.map((p) => p.playerCategory).filter(Boolean);
    const merged = Array.from(new Set([...configured, ...dynamic, 'MEN']));
    return merged.map((name) => ({ value: name, label: name }));
  }, [tournamentInfo, rawPlayers]);

  const effectiveMinBasePrice = useMemo(() => {
    const rawMin =
      tournamentInfo?.settings?.minBasePrice ??
      (tournamentInfo?.settings?.basePriceRulesJson as Record<string, unknown> | undefined)?.minBasePrice;
    const num = Number(rawMin);
    return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
  }, [tournamentInfo]);

  const auctionStarted = useMemo(() => {
    const aucs = tournamentInfo?.auctions || [];
    return aucs.some((a: any) => ['LIVE', 'PAUSED', 'COMPLETED'].includes(a.status));
  }, [tournamentInfo]);

  // Filter by status (in pool vs sold vs retained vs inactive)
  const players = useMemo(() => {
    return rawPlayers.filter((p) => {
      const isRetained = Boolean(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED');
      const isSold = !isRetained && p.purchases && p.purchases.length > 0;
      const isUnsold = !isRetained && !isSold && (p.allocationStatus === 'UNSOLD' || p.lots?.[0]?.status === 'UNSOLD');
      const isMarquee = Boolean(p.isMarquee || String(p.playerCategory || '').toLowerCase() === 'marquee');
      const isActive = p.isActive !== false;
      if (statusFilter === 'inactive') return !isActive;
      if (!isActive) return false;
      if (statusFilter === 'retained') return isRetained;
      if (statusFilter === 'sold') return isSold;
      if (statusFilter === 'unsold') return isUnsold;
      if (statusFilter === 'marquee') return isMarquee;
      if (statusFilter === 'pool') return !isRetained && !isSold && !isUnsold;
      return true;
    });
  }, [rawPlayers, statusFilter]);

  // Aggregate stats
  const metrics = useMemo(() => {
    const activePlayers = rawPlayers.filter((p) => p.isActive !== false);
    const total = activePlayers.length;
    const inactive = rawPlayers.length - total;
    const marquee = activePlayers.filter(
      (p) => Boolean(p.isMarquee) || String(p.playerCategory || '').toLowerCase() === 'marquee'
    ).length;
    const retained = activePlayers.filter(
      (p) => Boolean(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED')
    ).length;
    const sold = activePlayers.filter(
      (p) =>
        !(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED') &&
        p.purchases &&
        p.purchases.length > 0
    ).length;
    const unsold = activePlayers.filter(
      (p) =>
        !(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED') &&
        !(p.purchases && p.purchases.length > 0) &&
        (p.allocationStatus === 'UNSOLD' || p.lots?.[0]?.status === 'UNSOLD')
    ).length;
    const inPool = total - retained - sold - unsold;
    const totalBaseVal = activePlayers.reduce((acc, p) => acc + (Number(p.basePrice) || 0), 0);
    return { total, inactive, marquee, retained, sold, unsold, inPool, totalBaseVal };
  }, [rawPlayers]);

  const openAddModal = () => {
    setEditingPlayer(null);
    resetForm();
    setFormError('');
    setShowAddModal(true);
  };

  const openEditModal = (p: any) => {
    setEditingPlayer(p);
    setPlayerNumberInput(p.playerNumber ? String(p.playerNumber) : '');
    setFullName(p.fullName || '');
    setDisplayName(p.displayName || '');
    setRole(p.role || 'ALL_ROUNDER');
    setCategory(p.playerCategory || categoryOptions[0]?.value || 'MEN');
    setBasePrice(Number(p.basePrice) || 1000);
    setAge(Number(p.age) || 24);
    setCity(p.city || '');
    setMobileNumber(p.mobileNumber || '');
    setBattingStyle(p.battingStyle || 'RIGHT_HAND');
    setBowlingStyle(p.bowlingStyle || 'RIGHT_ARM_MEDIUM');
    setIsMarqueeFlag(
      Boolean(p.isMarquee || String(p.playerCategory || '').toLowerCase().includes('marquee'))
    );
    setFormError('');
    setShowAddModal(true);
  };

  const handleSavePlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setFormError('Full player name is required.');
      return;
    }
    const parsedNum = playerNumberInput.trim() ? Number(playerNumberInput.trim()) : undefined;
    if (parsedNum !== undefined && (!Number.isInteger(parsedNum) || parsedNum < 1)) {
      setFormError('Player Number must be a positive whole integer (e.g. 1, 27).');
      return;
    }
    const basePriceCheck = validatePlayerBasePrice(basePrice, { minBasePrice: effectiveMinBasePrice });
    if (!basePriceCheck.valid || basePriceCheck.value === null) {
      setFormError(basePriceCheck.error || 'Invalid base price.');
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    try {
      if (editingPlayer) {
        const payload: any = {
          fullName: fullName.trim(),
          displayName: displayName.trim() || fullName.trim().split(' ')[0],
          role,
          battingStyle,
          bowlingStyle,
          playerCategory: category,
          isMarquee: isMarqueeFlag,
          basePrice: basePriceCheck.value,
          age: Number(age),
          city: city.trim() || undefined,
          mobileNumber: mobileNumber.trim() || undefined
        };
        if (!auctionStarted && parsedNum !== undefined) {
          payload.playerNumber = parsedNum;
        }
        const res: any = await api.patch(`/players/${editingPlayer.id}`, payload);
        if (selectedPlayer?.id === editingPlayer.id && res?.data) {
          setSelectedPlayer({ ...selectedPlayer, ...res.data });
        }
      } else {
        await api.post('/players', {
          tournamentId,
          playerNumber: parsedNum,
          fullName: fullName.trim(),
          displayName: displayName.trim() || fullName.trim().split(' ')[0],
          role,
          battingStyle,
          bowlingStyle,
          playerCategory: category,
          isMarquee: isMarqueeFlag,
          basePrice: basePriceCheck.value,
          age: Number(age),
          city: city.trim() || undefined,
          mobileNumber: mobileNumber.trim() || undefined
        });
      }
      setShowAddModal(false);
      setEditingPlayer(null);
      resetForm();
      refetch();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err.message || 'Failed to save player');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setPlayerNumberInput('');
    setFullName('');
    setDisplayName('');
    setRole('ALL_ROUNDER');
    setCategory(categoryOptions[0]?.value || 'Regular');
    setBasePrice(1000);
    setAge(24);
    setCity('');
    setMobileNumber('');
    setBattingStyle('RIGHT_HAND');
    setBowlingStyle('RIGHT_ARM_MEDIUM');
  };

  const handleToggleDeactivate = async (player: any) => {
    try {
      const nextActive = player.isActive === false;
      await api.patch(`/players/${player.id}/deactivate`, { isActive: nextActive });
      refetch();
      if (selectedPlayer?.id === player.id) {
        setSelectedPlayer({ ...selectedPlayer, isActive: nextActive });
      }
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Unable to change player status');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await api.delete(`/players/${deleteTarget.id}`);
      if (selectedPlayer?.id === deleteTarget.id) {
        setSelectedPlayer(null);
      }
      setDeleteTarget(null);
      refetch();
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Unable to delete player');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleVerify = async (playerId: string) => {
    try {
      await api.patch(`/players/${playerId}/verify`);
      refetch();
      if (selectedPlayer && selectedPlayer.id === playerId) {
        setSelectedPlayer({ ...selectedPlayer, isVerified: true });
      }
    } catch (err: any) {
      alert(err.message || 'Error verifying player');
    }
  };

  return (
    <div className="flex min-h-screen w-full max-w-full royal-stage-bg text-[#FFF7E6] overflow-x-hidden">
      <AdminSidebar tournamentId={tournamentId} />

      <main className="flex-1 w-full flex flex-col min-w-0 max-w-full overflow-x-hidden">
        <AdminNavbar
          title="Player Directory"
          subtitle="Manage tournament players, verify cricket credentials, and set base prices"
          actions={
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={openAddModal}
            >
              Register Player
            </Button>
          }
        />

        <div className="p-3 sm:p-8 space-y-6 w-full min-w-0">
          {/* Top Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between gap-2 min-w-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Total Registered</span>
                <p className="text-2xl font-black text-[#452016] tracking-tight mt-0.5 tabular-nums">{metrics.total}</p>
              </div>
              <div className="p-2.5 bg-[#B51E22]/10 text-[#8D1619] rounded-xl border border-[#B51E22]/25">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Marquee Stars</span>
                <p className="text-2xl font-black text-[#8D1619] tracking-tight mt-0.5 tabular-nums">{metrics.marquee}</p>
              </div>
              <div className="p-2.5 bg-[#D99A27]/20 text-[#8F5312] rounded-xl border border-[#B77B28]/35">
                <Sparkles className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Sold to Franchises</span>
                <p className="text-2xl font-black text-[#075C4C] tracking-tight mt-0.5 tabular-nums">{metrics.sold}</p>
              </div>
              <div className="p-2.5 bg-[#075C4C]/12 text-[#075C4C] rounded-xl border border-[#075C4C]/25">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Available in Pool</span>
                <p className="text-2xl font-black text-[#452016] tracking-tight mt-0.5 tabular-nums">{metrics.inPool}</p>
              </div>
              <div className="p-2.5 bg-[#B51E22]/10 text-[#8D1619] rounded-xl border border-[#B51E22]/25">
                <Layers className="w-5 h-5" />
              </div>
            </div>

            <div className="parchment-card p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex items-center justify-between gap-2 min-w-0 sm:col-span-2 md:col-span-1">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E3B1F]">Base Valuation</span>
                <p className="text-xl font-black text-[#452016] tracking-tight mt-0.5 tabular-nums">
                  ₹{metrics.totalBaseVal.toLocaleString()}
                </p>
              </div>
              <div className="p-2.5 bg-[#D99A27]/20 text-[#8F5312] rounded-xl border border-[#B77B28]/35">
                <IndianRupee className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Filters & View Mode Toolbar */}
          <div className="parchment-card p-3 sm:p-4 rounded-2xl border-2 border-[#B77B28]/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0 max-w-full">
            <div className="flex items-center gap-3 w-full lg:flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#8F5312] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search #001, player name, city..."
                  className="w-full pl-10 pr-8 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-medium text-[#452016] placeholder-[#8F5312]/60 focus:outline-none focus:ring-2 focus:ring-[#D99A27] transition-all"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-2.5 text-[#8F5312] hover:text-[#452016] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto min-w-0">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-bold text-[#452016] focus:outline-none focus:ring-2 focus:ring-[#D99A27]"
              >
                <option value="">All Roles</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-bold text-[#452016] focus:outline-none focus:ring-2 focus:ring-[#D99A27]"
              >
                <option value="">All Categories</option>
                {categoryOptions.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center flex-wrap bg-[#F4D79D]/60 p-1 rounded-xl border border-[#B77B28]/60 text-xs font-bold">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'all'
                      ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  All ({metrics.total})
                </button>
                <button
                  onClick={() => setStatusFilter('pool')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'pool'
                      ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Pool ({metrics.inPool})
                </button>
                <button
                  onClick={() => setStatusFilter('sold')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'sold'
                      ? 'bg-[#075C4C] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Sold ({metrics.sold})
                </button>
                <button
                  onClick={() => setStatusFilter('unsold')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'unsold'
                      ? 'bg-amber-600 text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Unsold ({metrics.unsold})
                </button>
                <button
                  onClick={() => setStatusFilter('retained')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'retained'
                      ? 'bg-[#D99A27] text-[#3B090D] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Retained ({metrics.retained})
                </button>
                <button
                  onClick={() => setStatusFilter('marquee')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    statusFilter === 'marquee'
                      ? 'bg-[#D99A27] text-[#3B090D] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Marquee ({metrics.marquee})
                </button>
                {metrics.inactive > 0 && (
                  <button
                    onClick={() => setStatusFilter('inactive')}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      statusFilter === 'inactive'
                        ? 'bg-[#B51E22] text-[#FFF7E6] shadow-xs'
                        : 'text-[#6E3B1F] hover:text-[#452016]'
                    }`}
                  >
                    Inactive ({metrics.inactive})
                  </button>
                )}
              </div>

              {/* View Mode Toggle */}
              <div className="flex items-center bg-[#F4D79D]/60 p-1 rounded-xl border border-[#B77B28]/60">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                  title="Grid View"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs'
                      : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                  title="Table View"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Main Content Area */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <CardLoadingSkeleton key={i} />
              ))}
            </div>
          ) : players.length === 0 ? (
            <EmptyState
              title="No Cricketers Found"
              description="No player profiles match your active search, category, or role filters. Clear your filters or register a new player."
              actionLabel="Register Player"
              onAction={() => setShowAddModal(true)}
            />
          ) : viewMode === 'grid' ? (
            /* Grid View */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {players.map((p) => (
                <TradingCard
                  key={p.id}
                  player={p}
                  onViewProfile={() => setSelectedPlayer(p)}
                  onVerify={() => handleVerify(p.id)}
                />
              ))}
            </div>
          ) : (
            /* Table View */
            <div className="parchment-card rounded-3xl border-2 border-[#B77B28]/80 shadow-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#560D12] text-[#FFF7E6] font-bold uppercase tracking-wider border-b border-[#B77B28]/40">
                    <tr>
                      <th className="py-4 px-5">Player Profile</th>
                      <th className="py-4 px-4">Role & Batting</th>
                      <th className="py-4 px-4">Category</th>
                      <th className="py-4 px-4">Cricket Statistics</th>
                      <th className="py-4 px-4">Base Price</th>
                      <th className="py-4 px-4">Auction Status</th>
                      <th className="py-4 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#B77B28]/25">
                    {players.map((p: any) => {
                      const purchase = p.purchases?.[0];

                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-[#FFFDF7] transition-colors group cursor-pointer"
                          onClick={() => setSelectedPlayer(p)}
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <ResponsivePlayerImage
                                imageId={p.id}
                                src={p.photoUrl}
                                alt={p.fullName}
                                fallbackText={p.fullName}
                                subtitle={`${p.playerCategory || 'Player'} • ${String(p.role || '').replace(/_/g, ' ')}`}
                                zoomable={true}
                                className="w-10 h-10 rounded-2xl border border-[#B77B28] shadow-2xs shrink-0"
                                objectFit="cover"
                                objectPosition="top"
                              />
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {p.playerNumber && p.playerNumber > 0 ? (
                                    <span className="px-2 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[10px] font-black">
                                      {formatPlayerNumber(p.playerNumber)}
                                    </span>
                                  ) : null}
                                  <p className="font-black text-[#452016] text-sm group-hover:text-[#8D1619] transition-colors">
                                    {p.fullName}
                                  </p>
                                  {p.isVerified && (
                                    <ShieldCheck className="w-3.5 h-3.5 text-[#075C4C] shrink-0" />
                                  )}
                                  {p.isActive === false && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#B51E22]/15 text-[#8D1619] text-[9px] font-black uppercase">
                                      INACTIVE
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#6E3B1F] font-medium">
                                  {p.city ? `${p.city} • ` : ''}Age {p.age || '—'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="font-bold text-[#452016] block">{p.role.replace('_', ' ')}</span>
                            <span className="text-[11px] text-[#6E3B1F] font-medium">
                              {p.battingStyle?.replace(/_/g, ' ') || 'Right Hand'}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border bg-[#F4D79D]/60 text-[#452016] border-[#B77B28]/50">
                              {p.playerCategory || 'Regular'}
                            </span>
                          </td>

                          <td className="py-3.5 px-4">
                            {p.stats ? (
                              <div className="flex items-center gap-2 text-[11px] font-bold text-[#452016] tabular-nums">
                                <span className="bg-[#FFFDF7] px-2 py-0.5 rounded-lg border border-[#B77B28]/45">
                                  {p.stats.matches ?? 0} M
                                </span>
                                <span className="bg-[#FFFDF7] px-2 py-0.5 rounded-lg border border-[#B77B28]/45">
                                  {p.stats.runs ?? 0} R
                                </span>
                                <span className="bg-[#FFFDF7] px-2 py-0.5 rounded-lg border border-[#B77B28]/45">
                                  {p.stats.wickets ?? 0} W
                                </span>
                              </div>
                            ) : (
                              <span className="text-[#8F5312] text-[11px]">No stats logged</span>
                            )}
                          </td>

                          <td className="py-3.5 px-4 font-black text-[#452016] tabular-nums text-sm">
                            ₹{Number(p.basePrice).toLocaleString()}
                          </td>

                          <td className="py-3.5 px-4">
                            {p.retainedPlayer || p.allocationStatus === 'RETAINED' ? (
                              <span className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[#D99A27] text-[#3B090D] inline-flex items-center gap-1">
                                RETAINED: {p.retainedPlayer?.team?.abbreviation || p.retainedPlayer?.team?.name || 'Franchise'} (₹{Number(p.retainedPlayer?.retentionPrice || 0).toLocaleString()})
                              </span>
                            ) : purchase ? (
                              <span className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[#075C4C] text-[#FFF7E6] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#F0C56C]" />
                                SOLD: {purchase.team?.abbreviation || purchase.team?.name}
                              </span>
                            ) : p.allocationStatus === 'UNSOLD' || p.lots?.[0]?.status === 'UNSOLD' ? (
                              <span className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-400 inline-flex items-center gap-1">
                                UNSOLD
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-[#FFFDF7] text-[#8D1619] border border-[#B77B28]/55 inline-flex items-center gap-1">
                                <Layers className="w-3.5 h-3.5 text-[#B77B28]" />
                                IN POOL
                              </span>
                            )}
                          </td>

                          <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1.5">
                              {!p.isVerified && (
                                <button
                                  onClick={() => handleVerify(p.id)}
                                  className="px-2 py-1 bg-[#D99A27]/25 hover:bg-[#D99A27]/45 text-[#452016] rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  Verify
                                </button>
                              )}
                              <button
                                onClick={() => openEditModal(p)}
                                className="p-1.5 text-[#6E3B1F] hover:text-[#8D1619] hover:bg-[#F4D79D]/50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Player"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleToggleDeactivate(p)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  p.isActive === false
                                    ? 'text-[#075C4C] hover:bg-[#075C4C]/15'
                                    : 'text-[#8F5312] hover:bg-[#D99A27]/20'
                                }`}
                                title={p.isActive === false ? 'Reactivate Player' : 'Deactivate Player'}
                              >
                                {p.isActive === false ? (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                ) : (
                                  <Ban className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {!(p.purchases && p.purchases.length > 0) && (
                                <button
                                  onClick={() => setDeleteTarget(p)}
                                  className="p-1.5 text-[#B51E22] hover:bg-[#B51E22]/15 rounded-lg transition-colors cursor-pointer"
                                  title="Delete Unauctioned Player"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setSelectedPlayer(p)}
                              >
                                View
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Player Profile Detail Modal */}
      {selectedPlayer && (
        <Modal
          isOpen={!!selectedPlayer}
          onClose={() => setSelectedPlayer(null)}
          title="Player Profile"
          subtitle={`${selectedPlayer.fullName} • ${selectedPlayer.role.replace('_', ' ')}`}
          maxWidth="2xl"
        >
          <div className="space-y-6">
            {/* Header Showcase */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 p-5 bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl border border-admin-border">
              <ResponsivePlayerImage
                imageId={selectedPlayer.id}
                src={selectedPlayer.photoUrl}
                alt={selectedPlayer.fullName}
                fallbackText={selectedPlayer.fullName}
                subtitle={`${selectedPlayer.playerCategory || 'Player'} • ${String(selectedPlayer.role || '').replace(/_/g, ' ')}`}
                priority={true}
                zoomable={true}
                objectFit="cover"
                objectPosition="top"
                className="w-24 h-24 rounded-2xl border-2 border-white shadow-md shrink-0"
              />

              <div className="flex-1 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  {selectedPlayer.playerNumber && selectedPlayer.playerNumber > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black tracking-wide">
                      PLAYER {formatPlayerNumber(selectedPlayer.playerNumber)}
                    </span>
                  ) : null}
                  <h3 className="text-xl font-black text-admin-text">{selectedPlayer.fullName}</h3>
                  {selectedPlayer.isVerified ? (
                    <Badge variant="success" size="sm">
                      <ShieldCheck className="w-3 h-3 mr-1 inline" /> Verified
                    </Badge>
                  ) : (
                    <Badge variant="warning" size="sm">Unverified</Badge>
                  )}
                  <Badge variant="purple" size="sm">{selectedPlayer.playerCategory || 'Regular'}</Badge>
                  {selectedPlayer.isActive === false && (
                    <Badge variant="danger" size="sm">Deactivated</Badge>
                  )}
                </div>

                <p className="text-xs text-admin-muted font-medium mt-1">
                  {selectedPlayer.displayName && `Nickname: "${selectedPlayer.displayName}" • `}
                  {selectedPlayer.city ? `${selectedPlayer.city} • ` : ''}
                  Age {selectedPlayer.age || '—'}
                </p>

                <div className="flex flex-wrap gap-2 mt-3 justify-center sm:justify-start">
                  <span className="px-2.5 py-1 bg-white rounded-lg text-xs font-bold text-gray-700 border border-gray-200">
                    🏏 {selectedPlayer.battingStyle ? selectedPlayer.battingStyle.replace(/_/g, ' ') : 'Right Hand Bat'}
                  </span>
                  <span className="px-2.5 py-1 bg-white rounded-lg text-xs font-bold text-gray-700 border border-gray-200">
                    ⚡ {selectedPlayer.bowlingStyle ? selectedPlayer.bowlingStyle.replace(/_/g, ' ') : 'Medium Pace'}
                  </span>
                </div>
              </div>

              <div className="text-center sm:text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-admin-muted block">Base Price</span>
                <span className="text-xl font-black text-brand-600 tabular-nums">
                  ₹{Number(selectedPlayer.basePrice).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Role-Specific Performance Statistics & Custom Fields (Missing stats hidden, never shown as 0) */}
            {(() => {
              const visibleStats = getVisiblePlayerStats(
                selectedPlayer,
                tournamentInfo?.settings?.showcaseConfigJson
              );
              const visibleStatements = getVisibleCustomStatements(
                selectedPlayer,
                tournamentInfo?.customFields || [],
                'SHOWCASE'
              );
              return (
                <>
                  {visibleStats.length > 0 && (
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-admin-muted mb-3 flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-brand-600" />
                        <span>Performance Statistics ({String(selectedPlayer.role).replace('_', ' ')})</span>
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                        {visibleStats.map((st) => (
                          <div key={st.key} className="p-3 bg-slate-50 rounded-xl border border-admin-border/80">
                            <span className="text-[10px] font-bold text-admin-muted uppercase block">{st.label}</span>
                            <span className="text-base font-black text-admin-text tabular-nums">{String(st.value)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {visibleStatements.length > 0 && (
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-admin-muted mb-2.5">
                        Custom Statements &amp; Player Notes
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {visibleStatements.map((stmt) => (
                          <div key={stmt.key} className="p-3 bg-[#FFF3D6]/75 border border-[#B77B28]/40 rounded-xl">
                            <span className="text-[10px] font-black uppercase text-blue-700 block">{stmt.label}</span>
                            <span className="text-xs font-medium text-slate-700">{stmt.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {/* Auction Acquisition Status */}
            <div>
              <h4 className="text-xs font-black uppercase tracking-wider text-admin-muted mb-3 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-500" />
                <span>Auction Status</span>
              </h4>

              {selectedPlayer.purchases && selectedPlayer.purchases.length > 0 ? (
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm shadow-xs"
                      style={{ backgroundColor: selectedPlayer.purchases[0].team?.color || '#16A34A' }}
                    >
                      {selectedPlayer.purchases[0].team?.abbreviation || 'TM'}
                    </div>
                    <div>
                      <p className="font-black text-emerald-950 text-sm">
                        Acquired by {selectedPlayer.purchases[0].team?.name}
                      </p>
                      <p className="text-xs font-semibold text-emerald-700">
                        Final Winning Bid: ₹{Number(selectedPlayer.purchases[0].purchasePrice).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <Badge variant="success">SOLD</Badge>
                </div>
              ) : (
                <div className="p-4 bg-[#FFF3D6]/80 border border-[#B77B28]/45 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-2 text-blue-900 text-xs font-bold">
                    <Layers className="w-4 h-4 text-blue-600" />
                    <span>Currently Available in Tournament Auction Pool</span>
                  </div>
                  <Badge variant="info">IN POOL</Badge>
                </div>
              )}
            </div>

            {/* Actions Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-admin-border">
              <div className="flex flex-wrap items-center gap-2">
                {!selectedPlayer.isVerified && (
                  <Button
                    variant="outline"
                    size="sm"
                    icon={CheckCircle2}
                    onClick={() => handleVerify(selectedPlayer.id)}
                  >
                    Verify
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  icon={Edit3}
                  onClick={() => openEditModal(selectedPlayer)}
                >
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  icon={selectedPlayer.isActive === false ? RotateCcw : Ban}
                  onClick={() => handleToggleDeactivate(selectedPlayer)}
                >
                  {selectedPlayer.isActive === false ? 'Reactivate' : 'Deactivate'}
                </Button>
                {!(selectedPlayer.purchases && selectedPlayer.purchases.length > 0) && (
                  <Button
                    variant="danger"
                    size="sm"
                    icon={Trash2}
                    onClick={() => setDeleteTarget(selectedPlayer)}
                  >
                    Delete
                  </Button>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedPlayer(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Player Modal */}
      {showAddModal && (
        <Modal
          isOpen={showAddModal}
          onClose={() => {
            setShowAddModal(false);
            setEditingPlayer(null);
            setFormError('');
          }}
          title={editingPlayer ? `Edit Player${editingPlayer.playerNumber ? ` (${formatPlayerNumber(editingPlayer.playerNumber)})` : ''}` : 'Register Cricket Player'}
          subtitle={editingPlayer ? 'Update player details, category, and base auction price' : 'Add player credentials, unique number, role, and base price'}
          maxWidth="lg"
        >
          <form onSubmit={handleSavePlayer} className="space-y-4">
            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Full Name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Virat Kohli"
                  />
                </div>
                <div>
                  <Input
                    label={editingPlayer && auctionStarted ? 'Player # (Locked)' : 'Player Number (Auto)'}
                    type="number"
                    min="1"
                    disabled={!!(editingPlayer && auctionStarted)}
                    value={playerNumberInput}
                    onChange={(e) => setPlayerNumberInput(e.target.value)}
                    placeholder="Auto (#001..)"
                  />
                </div>
              </div>

              <div>
                <Input
                  label="Display Name / Nickname"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. King Kohli"
                />
              </div>

              <div>
                <Input
                  label="Mobile Number (WhatsApp)"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="+919876543210"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Playing Role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                options={[
                  { value: 'ALL_ROUNDER', label: 'All-Rounder' },
                  { value: 'BATSMAN', label: 'Batsman' },
                  { value: 'BOWLER', label: 'Bowler' },
                  { value: 'WICKET_KEEPER', label: 'Wicket-Keeper' }
                ]}
              />

              <Select
                label="Player Category"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  const wasMarqueeCat = String(category || '').toUpperCase().includes('MARQUEE');
                  const nextIsMarqueeCat = String(nextCat || '').toUpperCase().includes('MARQUEE');
                  setCategory(nextCat);
                  if (nextIsMarqueeCat) {
                    setIsMarqueeFlag(true);
                  } else if (wasMarqueeCat) {
                    setIsMarqueeFlag(false);
                  }
                }}
                options={categoryOptions}
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isMarqueeFlag}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsMarqueeFlag(checked);
                  if (!checked && String(category || '').toUpperCase().includes('MARQUEE')) {
                    const fallbackCat = String(tournamentInfo?.categoryLabel || 'MEN').trim().toUpperCase();
                    setCategory(fallbackCat.includes('MARQUEE') ? 'MEN' : fallbackCat);
                  }
                }}
                className="accent-amber-600 w-4 h-4 rounded"
              />
              <span>Marquee Player (include in Marquee pool; uncheck to keep strictly in regular category)</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Batting Style"
                value={battingStyle}
                onChange={(e) => setBattingStyle(e.target.value)}
                options={[
                  { value: 'RIGHT_HAND', label: 'Right-Hand Bat' },
                  { value: 'LEFT_HAND', label: 'Left-Hand Bat' }
                ]}
              />

              <Select
                label="Bowling Style"
                value={bowlingStyle}
                onChange={(e) => setBowlingStyle(e.target.value)}
                options={[
                  { value: 'RIGHT_ARM_FAST', label: 'Right-arm Fast' },
                  { value: 'RIGHT_ARM_MEDIUM', label: 'Right-arm Medium' },
                  { value: 'RIGHT_ARM_SPIN', label: 'Right-arm Spin' },
                  { value: 'LEFT_ARM_FAST', label: 'Left-arm Fast' },
                  { value: 'LEFT_ARM_SPIN', label: 'Left-arm Spin' }
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Input
                  label="Base Price (₹)"
                  type="number"
                  required
                  min={effectiveMinBasePrice}
                  step={1}
                  value={basePrice}
                  onChange={(e) => setBasePrice(Number(e.target.value))}
                />
              </div>

              <div>
                <Input
                  label="Age"
                  type="number"
                  min="14"
                  max="65"
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                />
              </div>

              <div>
                <Input
                  label="City / District"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Mumbai"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-admin-border">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setShowAddModal(false);
                  setEditingPlayer(null);
                  setFormError('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isSubmitting}
                icon={editingPlayer ? Edit3 : Plus}
              >
                {editingPlayer ? 'Save Changes' : 'Register Player'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Unauctioned Player Confirm Dialog */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Unauctioned Player?"
        description={
          deleteTarget
            ? `Permanently remove ${deleteTarget.fullName}${deleteTarget.playerNumber ? ` (${formatPlayerNumber(deleteTarget.playerNumber)})` : ''} from this category pool? Sold or actively locked players cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Player"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
