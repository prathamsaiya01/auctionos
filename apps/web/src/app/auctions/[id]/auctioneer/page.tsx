'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { api } from '@/lib/api';
import { BidSource, LotStatus, AuctionStatus, formatPlayerNumber } from '@auctionos/shared';
import confetti from 'canvas-confetti';
import { playSoldSound } from '@/lib/audioEffects';
import {
  Gavel,
  Pause,
  Play,
  RotateCcw,
  CheckCircle,
  XCircle,
  Clock,
  ArrowRight,
  Wifi,
  User,
  ShieldCheck,
  ChevronRight,
  Sparkles,
  Trophy,
  AlertTriangle,
  Flame,
  Settings,
  Tv,
  Radio,
  Pencil,
  Crown,
  Users,
  Check,
  ChevronLeft,
  Search,
  Filter,
  DollarSign,
  ArrowUpDown,
  Eye,
  X,
  Layers,
  Wallet,
  Volume2,
  VolumeX,
  Zap,
  ChevronDown,
  BarChart3,
  History,
  Image as ImageIcon,
  Download,
  Shuffle,
  Lock,
  Unlock,
  MessageSquare,
  Plus,
  Edit3,
  Ban,
  Trash2,
  ArrowLeftRight
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TeamShield } from '@/components/ui/TeamShield';
import { SoldPoster } from '@/components/ui/SoldPoster';
import { HostOwnerOnboardingPanel } from '@/components/host/HostOwnerOnboardingPanel';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { FloatingReactionsOverlay } from '@/components/chat/FloatingReactionsOverlay';
import { ReactionLeaderboardBar } from '@/components/chat/ReactionLeaderboardBar';
import { useReactionStore } from '@/stores/reactionStore';

// Default sponsor configuration (can be extended dynamically)
const SPONSORS = [
  {
    id: 'gokul-optics',
    name: 'GOKUL OPTICS',
    tagline: 'A vision ahead >>',
    logoUrl: '/images/gokul/gokul_optics.png',
  },
  {
    id: 'gokul-bags',
    name: 'GOKUL BAGS',
    tagline: 'Miles ahead >>',
    logoUrl: '/images/gokul/gokul_bags.png',
  }
];

type HostTab = 'LIVE' | 'OVERVIEW' | 'PLAYERS' | 'TEAMS' | 'OWNERS' | 'HISTORY' | 'POSTERS' | 'SETTINGS';

export default function AuctioneerConsolePage() {
  const params = useParams();
  const auctionId = params?.id as string;

  const { snapshot, connectionState, initSocket } = useAuctionStore();
  const { user, token } = useAuthStore();

  const [activeTab, setActiveTab] = useState<HostTab>('LIVE');

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [customBidAmount, setCustomBidAmount] = useState<number | ''>('');
  const [showCustomInput, setShowCustomInput] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingSold, setIsSubmittingSold] = useState(false);
  const [showSoldConfirmModal, setShowSoldConfirmModal] = useState(false);
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [countdown, setCountdown] = useState<number>(15);
  const [isTimeExpired, setIsTimeExpired] = useState<boolean>(false);
  const [showSoldModal, setShowSoldModal] = useState(false);
  const [showUndoModal, setShowUndoModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [undoReason, setUndoReason] = useState('Auctioneer correction');
  const [lastSoldData, setLastSoldData] = useState<any>(null);

  // VIEW SQUAD Modal State
  const [viewSquadTeam, setViewSquadTeam] = useState<any | null>(null);
  const [squadRoleFilter, setSquadRoleFilter] = useState<string>('ALL');

  // VIEW PLAYERS Modal State
  const [showPlayersModal, setShowPlayersModal] = useState<boolean>(false);
  const [playerSearch, setPlayerSearch] = useState<string>('');
  const [playerRoleFilter, setPlayerRoleFilter] = useState<string>('ALL');
  const [playerCategoryFilter, setPlayerCategoryFilter] = useState<string>('ALL');
  const [playerStatusFilter, setPlayerStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'SOLD' | 'INACTIVE'>('ALL');
  const [playerSortBy, setPlayerSortBy] = useState<'NUMBER' | 'NAME' | 'PRICE_HIGH' | 'PRICE_LOW'>('NUMBER');
  const [showPlayerCrudModal, setShowPlayerCrudModal] = useState(false);
  const [editingConsolePlayer, setEditingConsolePlayer] = useState<any | null>(null);
  const [playerCrudError, setPlayerCrudError] = useState('');
  const [playerCrudSaving, setPlayerCrudSaving] = useState(false);
  const [crudPlayerNumber, setCrudPlayerNumber] = useState('');
  const [crudFullName, setCrudFullName] = useState('');
  const [crudRole, setCrudRole] = useState('ALL_ROUNDER');
  const [crudCategory, setCrudCategory] = useState('Regular');
  const [crudBasePrice, setCrudBasePrice] = useState(1000);
  const [crudAge, setCrudAge] = useState(24);
  const [crudCity, setCrudCity] = useState('');
  const [showSequenceDrawer, setShowSequenceDrawer] = useState(false);
  const [sequenceBusy, setSequenceBusy] = useState(false);
  const [sequenceMsg, setSequenceMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [controlsBusy, setControlsBusy] = useState<'chat' | 'reactions' | null>(null);
  const [roomChatEnabled, setRoomChatEnabled] = useState<boolean>(true);
  const [roomReactionsEnabled, setRoomReactionsEnabled] = useState<boolean>(true);

  const reactionRoomState = useReactionStore((s) =>
    snapshot?.tournamentId ? s.rooms[snapshot.tournamentId] : undefined
  );

  // Query authoritative category-wise auction sequence preview
  const { data: sequencePreview, refetch: refetchSequence } = useQuery({
    queryKey: ['auction-sequence-preview', auctionId, snapshot?.version],
    queryFn: async () => {
      if (!auctionId) return null;
      const res: any = await api.get(`/auctions/${auctionId}/sequence`);
      return res.data || null;
    },
    enabled: !!auctionId && (activeTab === 'PLAYERS' || showSequenceDrawer)
  });

  // Keep local control toggle indicators synchronized with snapshot / live chat settings
  useEffect(() => {
    if (snapshot?.roomControls) {
      setRoomChatEnabled(snapshot.roomControls.isChatEnabled);
      setRoomReactionsEnabled(snapshot.roomControls.isReactionsEnabled);
    }
  }, [snapshot?.roomControls?.isChatEnabled, snapshot?.roomControls?.isReactionsEnabled]);

  useEffect(() => {
    if (typeof reactionRoomState?.isReactionsEnabled === 'boolean') {
      setRoomReactionsEnabled(reactionRoomState.isReactionsEnabled);
    }
  }, [reactionRoomState?.isReactionsEnabled]);

  useEffect(() => {
    if (!snapshot?.tournamentId) return;
    api
      .get(`/chat/tournament/${snapshot.tournamentId}/messages?limit=1`)
      .then((res: any) => {
        const rs = res?.data?.roomState;
        if (rs) {
          setRoomChatEnabled(Boolean(rs.isChatEnabled));
          setRoomReactionsEnabled(rs.isReactionsEnabled !== false);
        }
      })
      .catch(() => {});
  }, [snapshot?.tournamentId]);

  const handleToggleRoomControl = async (field: 'isChatEnabled' | 'isReactionsEnabled') => {
    if (!snapshot?.tournamentId || controlsBusy) return;
    setControlsBusy(field === 'isChatEnabled' ? 'chat' : 'reactions');
    try {
      const nextValue = field === 'isChatEnabled' ? !roomChatEnabled : !roomReactionsEnabled;
      const res: any = await api.patch(`/chat/tournament/${snapshot.tournamentId}/settings`, {
        [field]: nextValue
      });
      if (res?.data) {
        setRoomChatEnabled(Boolean(res.data.isChatEnabled));
        setRoomReactionsEnabled(res.data.isReactionsEnabled !== false);
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update room controls.');
    } finally {
      setControlsBusy(null);
    }
  };

  const handleRandomizeSequence = async (confirmAndLock = false) => {
    if (!auctionId || sequenceBusy) return;
    setSequenceBusy(true);
    setSequenceMsg(null);
    try {
      const res: any = await api.post(`/auctions/${auctionId}/randomize-sequence`, {
        confirmAndLock
      });
      await refetchSequence();
      setShowSequenceDrawer(true);
      setSequenceMsg({
        type: 'ok',
        text: res?.message || 'Players randomized strictly within categories.'
      });
    } catch (err: any) {
      setSequenceMsg({
        type: 'err',
        text: err.message || 'Unable to randomize sequence.'
      });
    } finally {
      setSequenceBusy(false);
    }
  };

  const handleLockSequence = async () => {
    if (!auctionId || sequenceBusy) return;
    setSequenceBusy(true);
    setSequenceMsg(null);
    try {
      const res: any = await api.post(`/auctions/${auctionId}/lock-sequence`, {});
      await refetchSequence();
      setSequenceMsg({
        type: 'ok',
        text: res?.message || 'Auction sequence locked for live bidding.'
      });
    } catch (err: any) {
      setSequenceMsg({
        type: 'err',
        text: err.message || 'Unable to lock sequence.'
      });
    } finally {
      setSequenceBusy(false);
    }
  };

  // Initialize Socket connection
  useEffect(() => {
    if (auctionId) {
      initSocket(auctionId, token || undefined);
    }
  }, [auctionId, token, initSocket]);

  // Query all active sales & official SOLD poster generation statuses for POSTERS tab
  const { data: auctionPosters = [], refetch: refetchPosters } = useQuery({
    queryKey: ['auction-posters', auctionId, snapshot?.version],
    queryFn: async () => {
      if (!auctionId) return [];
      const res: any = await api.get(`/posters/auction/${auctionId}`);
      return res.data || [];
    },
    enabled: !!auctionId && activeTab === 'POSTERS'
  });

  const [retryingPosterId, setRetryingPosterId] = useState<string | null>(null);
  const handleRetryPoster = async (purchaseId: string) => {
    setRetryingPosterId(purchaseId);
    try {
      await api.post(`/posters/${purchaseId}/retry`);
      await refetchPosters();
    } catch (err: any) {
      alert(err.message || 'Poster regeneration failed');
    } finally {
      setRetryingPosterId(null);
    }
  };

  // Query tournament teams with purchases for accurate, instant squad inspection
  const { data: tournamentTeamsData, refetch: refetchTeams } = useQuery({
    queryKey: ['tournament-teams', snapshot?.tournamentId],
    queryFn: async () => {
      if (!snapshot?.tournamentId) return [];
      const res: any = await api.get(`/teams/tournament/${snapshot.tournamentId}`);
      return res.data || [];
    },
    enabled: !!snapshot?.tournamentId,
    refetchInterval: 3000
  });

  // Query all tournament players for the Player Directory modal
  const { data: tournamentPlayersData, refetch: refetchPlayers } = useQuery({
    queryKey: ['tournament-players', snapshot?.tournamentId],
    queryFn: async () => {
      if (!snapshot?.tournamentId) return [];
      const res: any = await api.get(`/players/tournament/${snapshot.tournamentId}`);
      return res.data || [];
    },
    enabled: !!snapshot?.tournamentId,
    refetchInterval: 3000
  });

  // Set default selected team if none is selected
  useEffect(() => {
    if (snapshot?.teams && snapshot.teams.length > 0 && !selectedTeamId) {
      const rblTeam = snapshot.teams.find((t) => t.abbreviation === 'RBL');
      setSelectedTeamId(rblTeam ? rblTeam.teamId : snapshot.teams[0].teamId);
    }
  }, [snapshot?.teams, selectedTeamId]);

  // Authoritative countdown timer derived from server deadline (zero drift, handles pause, tab switches & expiry)
  useEffect(() => {
    if (!snapshot || snapshot.status !== AuctionStatus.LIVE || !snapshot.currentLot) {
      setCountdown(15);
      setIsTimeExpired(false);
      return;
    }

    if (snapshot.isPaused) {
      const remaining = typeof snapshot.countdownRemainingSeconds === 'number' ? snapshot.countdownRemainingSeconds : 0;
      setCountdown(Math.max(0, remaining));
      setIsTimeExpired(remaining <= 0);
      return;
    }

    const updateTimer = () => {
      if (!snapshot.countdownEndsAt) {
        const remaining = typeof snapshot.countdownRemainingSeconds === 'number' ? snapshot.countdownRemainingSeconds : 15;
        setCountdown(Math.max(0, remaining));
        setIsTimeExpired(remaining <= 0);
        return;
      }

      const deadline = new Date(snapshot.countdownEndsAt).getTime();
      const now = Date.now();
      const diffMs = deadline - now;
      const diffSec = Math.max(0, Math.ceil(diffMs / 1000));

      setCountdown(diffSec);
      setIsTimeExpired(diffSec <= 0);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 200);

    const handleVisibility = () => {
      if (!document.hidden) updateTimer();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    snapshot?.countdownEndsAt,
    snapshot?.countdownRemainingSeconds,
    snapshot?.isPaused,
    snapshot?.status,
    snapshot?.currentLot?.lotId
  ]);

  // Auto-dismiss broadcast sold overlay after 4.5s
  useEffect(() => {
    if (showSoldModal) {
      const timer = setTimeout(() => {
        setShowSoldModal(false);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [showSoldModal]);

  // Trigger celebratory confetti on SOLD
  const triggerConfetti = () => {
    confetti({
      particleCount: 160,
      spread: 90,
      origin: { y: 0.6 },
      colors: ['#FF183D', '#126BFF', '#22C55E', '#FFFFFF', '#F59E0B']
    });
  };

  // Actions
  const handleStart = async () => {
    try {
      await api.post(`/auctions/${auctionId}/start`);
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err.message || 'Error starting auction');
    }
  };

  const handleTogglePause = async () => {
    if (!snapshot) return;
    try {
      if (snapshot.isPaused) {
        await api.post(`/auctions/${auctionId}/resume`);
      } else {
        await api.post(`/auctions/${auctionId}/pause`);
      }
    } catch (err: any) {
      alert(err.message || 'Error pausing/resuming auction');
    }
  };

  const handleNextPlayer = async () => {
    try {
      await api.post(`/auctions/${auctionId}/next-player`);
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err.message || 'Error moving to next player');
    }
  };

  const handleRegisterPaddleBid = async (teamId: string, amount?: number) => {
    if (!snapshot?.currentLot) return;
    setIsSubmitting(true);
    try {
      const bidAmount = amount || (customBidAmount ? Number(customBidAmount) : snapshot.nextBidAmount);
      await api.post(`/auctions/${auctionId}/bids`, {
        lotId: snapshot.currentLot.lotId,
        teamId,
        bidAmount,
        bidSource: BidSource.HOST_MANUAL
      });
      setCustomBidAmount('');
      setShowCustomInput(false);
    } catch (err: any) {
      alert(err.message || 'Bid rejected by server');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInitiateSold = () => {
    if (!snapshot?.currentLot) return;
    const buyerTeamId = selectedTeamId || snapshot.currentLot.highestBidderTeamId;
    if (!buyerTeamId && snapshot.currentLot.bidsCount === 0) {
      alert('Please select a franchise paddle team to award the opening base price sale.');
      return;
    }
    setShowSoldConfirmModal(true);
  };

  const handleExecuteSold = async () => {
    if (isSubmittingSold || !snapshot?.currentLot) return;
    const buyerTeamId = selectedTeamId || snapshot.currentLot.highestBidderTeamId;
    if (!buyerTeamId) {
      alert('Please select a franchise team to award the sale.');
      return;
    }

    setIsSubmittingSold(true);
    try {
      const winningTeam = snapshot.teams.find((t) => t.teamId === buyerTeamId);
      const customFinal = customBidAmount ? Number(customBidAmount) : 0;
      const salePrice =
        customFinal > 0
          ? customFinal
          : snapshot.currentLot.currentBid > 0
            ? snapshot.currentLot.currentBid
            : snapshot.currentLot.basePrice;

      await api.post(`/auctions/${auctionId}/sold`, {
        lotId: snapshot.currentLot.lotId,
        teamId: buyerTeamId,
        finalPrice: salePrice
      });

      setCustomBidAmount('');
      setShowCustomInput(false);

      setLastSoldData({
        playerName: snapshot.currentLot.player.fullName,
        playerPhoto: snapshot.currentLot.player.photoUrl,
        playerRole: snapshot.currentLot.player.role,
        price: salePrice,
        teamName: winningTeam?.name || 'Selected Franchise',
        teamColor: winningTeam?.color || '#2563EB',
        teamAbbr: winningTeam?.abbreviation || 'WIN'
      });

      setShowSoldConfirmModal(false);
      setShowSoldModal(true);

      // Play authentic auction gavel strikes and stadium crowd roar
      playSoldSound(isSoundMuted);

      // Fire celebratory broadcast confetti
      triggerConfetti();

      // Refresh squad and player state immediately
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err.message || 'Failed to record SOLD transaction');
    } finally {
      setIsSubmittingSold(false);
    }
  };

  const handleUnsold = async () => {
    if (!snapshot?.currentLot) return;
    try {
      await api.post(`/auctions/${auctionId}/unsold`, {
        lotId: snapshot.currentLot.lotId
      });
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err.message || 'Failed to mark UNSOLD');
    }
  };

  const handleConfirmUndo = async () => {
    if (!snapshot?.currentLot) return;
    try {
      await api.post(`/auctions/${auctionId}/reverse-action`, {
        lotId: snapshot.currentLot.lotId,
        reason: undoReason
      });
      setShowUndoModal(false);
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err.message || 'Failed to reverse action');
    }
  };

  // Keyboard Shortcuts listener (1-4 teams, Space pause, S sold, U undo, N next)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        if (showSoldConfirmModal) {
          handleExecuteSold();
        } else if (snapshot?.currentLot) {
          handleInitiateSold();
        }
      } else if (e.key === 'Enter') {
        if (showSoldConfirmModal) {
          e.preventDefault();
          handleExecuteSold();
        }
      } else if (e.key === 'Escape') {
        if (showSoldConfirmModal) {
          setShowSoldConfirmModal(false);
        }
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        setShowUndoModal(true);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleNextPlayer();
      } else if (['1', '2', '3', '4', '5', '6', '7', '8'].includes(e.key)) {
        const index = parseInt(e.key, 10) - 1;
        if (snapshot?.teams[index]) {
          setSelectedTeamId(snapshot.teams[index].teamId);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [snapshot, selectedTeamId, showSoldConfirmModal, isSubmittingSold]);

  const currentLot = snapshot?.currentLot;
  const player = currentLot?.player;
  const teams = snapshot?.teams || [];
  const selectedTeam = teams.find((t) => t.teamId === selectedTeamId) || teams[0];
  const highestBidderTeam = teams.find((t) => t.teamId === currentLot?.highestBidderTeamId);

  const targetBuyerTeamId = selectedTeamId || currentLot?.highestBidderTeamId;
  const targetBuyerTeam = teams.find((t) => t.teamId === targetBuyerTeamId) || selectedTeam;
  const targetSalePrice = currentLot?.currentBid && currentLot.currentBid > 0
    ? currentLot.currentBid
    : currentLot?.basePrice || 5000;

  // Effective bid amount
  const effectiveRaiseAmount = customBidAmount ? Number(customBidAmount) : snapshot?.nextBidAmount || 5000;

  // Countdown timer circle math (15s basis)
  const timerRadius = 34;
  const timerCircumference = 2 * Math.PI * timerRadius;
  const timerRatio = Math.min(15, Math.max(0, countdown)) / 15;
  const timerOffset = timerCircumference - timerRatio * timerCircumference;

  // -------------------------------------------------------------
  // Data resolution for VIEW SQUAD modal
  // -------------------------------------------------------------
  const detailedSquadTeam = useMemo(() => {
    if (!viewSquadTeam) return null;
    const fullTeam = (tournamentTeamsData || []).find((t: any) => t.id === viewSquadTeam.teamId || t.name === viewSquadTeam.name);
    return fullTeam || viewSquadTeam;
  }, [viewSquadTeam, tournamentTeamsData]);

  const squadPurchases = useMemo(() => {
    if (!detailedSquadTeam?.purchases) return [];
    if (squadRoleFilter === 'ALL') return detailedSquadTeam.purchases;
    return detailedSquadTeam.purchases.filter((p: any) => p.player?.role === squadRoleFilter);
  }, [detailedSquadTeam, squadRoleFilter]);

  const squadRoleCounts = useMemo(() => {
    const list = detailedSquadTeam?.purchases || [];
    return {
      all: list.length,
      batsman: list.filter((p: any) => p.player?.role === 'BATSMAN').length,
      bowler: list.filter((p: any) => p.player?.role === 'BOWLER').length,
      allRounder: list.filter((p: any) => p.player?.role === 'ALL_ROUNDER').length,
      wicketKeeper: list.filter((p: any) => p.player?.role === 'WICKET_KEEPER').length,
    };
  }, [detailedSquadTeam]);

  // -------------------------------------------------------------
  // Data resolution for VIEW PLAYERS directory modal & CRUD
  // -------------------------------------------------------------
  const allPlayersList: any[] = tournamentPlayersData || [];
  const consoleCategoryOptions = useMemo(() => {
    const dyn = allPlayersList.map((p) => p.playerCategory).filter(Boolean);
    return Array.from(new Set(['Marquee', 'A-Grade', 'B-Grade', 'Regular', ...dyn]));
  }, [allPlayersList]);
  const consoleInactiveCount = useMemo(
    () => allPlayersList.filter((p) => p.isActive === false).length,
    [allPlayersList]
  );
  const consoleAuctionStarted = ['LIVE', 'PAUSED', 'COMPLETED'].includes(String(snapshot?.status || ''));

  const openConsoleAddPlayer = () => {
    setEditingConsolePlayer(null);
    setCrudPlayerNumber('');
    setCrudFullName('');
    setCrudRole('ALL_ROUNDER');
    setCrudCategory(consoleCategoryOptions[0] || 'Regular');
    setCrudBasePrice(1000);
    setCrudAge(24);
    setCrudCity('');
    setPlayerCrudError('');
    setShowPlayerCrudModal(true);
  };

  const openConsoleEditPlayer = (p: any) => {
    setEditingConsolePlayer(p);
    setCrudPlayerNumber(p.playerNumber ? String(p.playerNumber) : '');
    setCrudFullName(p.fullName || '');
    setCrudRole(p.role || 'ALL_ROUNDER');
    setCrudCategory(p.playerCategory || 'Regular');
    setCrudBasePrice(Number(p.basePrice) || 1000);
    setCrudAge(Number(p.age) || 24);
    setCrudCity(p.city || '');
    setPlayerCrudError('');
    setShowPlayerCrudModal(true);
  };

  const handleSaveConsolePlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crudFullName.trim()) {
      setPlayerCrudError('Player name is required.');
      return;
    }
    const parsedNum = crudPlayerNumber.trim() ? Number(crudPlayerNumber.trim()) : undefined;
    if (parsedNum !== undefined && (!Number.isInteger(parsedNum) || parsedNum < 1)) {
      setPlayerCrudError('Player Number must be a positive whole integer.');
      return;
    }
    setPlayerCrudSaving(true);
    setPlayerCrudError('');
    try {
      if (editingConsolePlayer) {
        const payload: any = {
          fullName: crudFullName.trim(),
          role: crudRole,
          playerCategory: crudCategory,
          basePrice: Number(crudBasePrice),
          age: Number(crudAge),
          city: crudCity.trim() || undefined
        };
        if (!consoleAuctionStarted && parsedNum !== undefined) {
          payload.playerNumber = parsedNum;
        }
        await api.patch(`/players/${editingConsolePlayer.id}`, payload);
      } else if (snapshot?.tournamentId) {
        await api.post('/players', {
          tournamentId: snapshot.tournamentId,
          playerNumber: parsedNum,
          fullName: crudFullName.trim(),
          role: crudRole,
          playerCategory: crudCategory,
          basePrice: Number(crudBasePrice),
          age: Number(crudAge),
          city: crudCity.trim() || undefined
        });
      }
      setShowPlayerCrudModal(false);
      setEditingConsolePlayer(null);
      refetchPlayers();
      refetchSequence();
    } catch (err: any) {
      setPlayerCrudError(err?.response?.data?.message || err.message || 'Unable to save player');
    } finally {
      setPlayerCrudSaving(false);
    }
  };

  const handleConsoleDeactivateToggle = async (p: any) => {
    try {
      await api.patch(`/players/${p.id}/deactivate`, { isActive: p.isActive === false });
      refetchPlayers();
      refetchSequence();
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Unable to toggle status');
    }
  };

  const handleConsoleDeletePlayer = async (p: any) => {
    if (!confirm(`Permanently delete unauctioned player "${p.fullName}"?`)) return;
    try {
      await api.delete(`/players/${p.id}`);
      refetchPlayers();
      refetchSequence();
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Unable to delete player');
    }
  };

  const filteredPlayers = useMemo(() => {
    return allPlayersList
      .filter((p) => {
        // Search filter (supports name, city, #001, 1)
        if (playerSearch) {
          const q = playerSearch.toLowerCase().trim();
          const numText = p.playerNumber ? formatPlayerNumber(p.playerNumber).toLowerCase() : '';
          const matchName = p.fullName?.toLowerCase().includes(q);
          const matchCity = p.city?.toLowerCase().includes(q);
          const matchNum =
            numText.includes(q) ||
            (p.playerNumber ? String(p.playerNumber).includes(q.replace(/^#/, '')) : false);
          if (!matchName && !matchCity && !matchNum) return false;
        }
        // Role filter
        if (playerRoleFilter !== 'ALL' && p.role !== playerRoleFilter) return false;
        // Category filter
        if (playerCategoryFilter !== 'ALL' && p.playerCategory !== playerCategoryFilter) return false;
        // Status filter
        const isSold = p.purchases && p.purchases.length > 0;
        const isActive = p.isActive !== false;
        if (playerStatusFilter === 'INACTIVE') return !isActive;
        if (!isActive) return false;
        if (playerStatusFilter === 'AVAILABLE' && isSold) return false;
        if (playerStatusFilter === 'SOLD' && !isSold) return false;
        return true;
      })
      .sort((a, b) => {
        if (playerSortBy === 'NUMBER') return (a.playerNumber || 999999) - (b.playerNumber || 999999);
        if (playerSortBy === 'NAME') return a.fullName.localeCompare(b.fullName);
        if (playerSortBy === 'PRICE_HIGH') return Number(b.basePrice) - Number(a.basePrice);
        if (playerSortBy === 'PRICE_LOW') return Number(a.basePrice) - Number(b.basePrice);
        return 0;
      });
  }, [allPlayersList, playerSearch, playerRoleFilter, playerCategoryFilter, playerStatusFilter, playerSortBy]);

  const totalSpending = useMemo(() => {
    return (snapshot?.recentSoldLots || []).reduce((acc, l) => acc + (l.soldPrice || 0), 0);
  }, [snapshot?.recentSoldLots]);

  const totalPurseRemaining = useMemo(() => {
    return (snapshot?.teams || []).reduce((acc, t) => acc + (t.remainingPurse || 0), 0);
  }, [snapshot?.teams]);

  const soldCount = snapshot?.recentSoldLots?.length || 0;
  const remainingLotsCount = snapshot?.nextLots?.length || 0;

  return (
    <div className="min-h-screen bg-[#020D25] text-white flex flex-col justify-between select-none overflow-x-hidden relative font-sans stadium-bg pb-6">
      {/* Stadium Ambient Floodlights */}
      <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-[600px] floodlight-left opacity-90" />
        <div className="absolute top-0 right-0 w-full h-[600px] floodlight-right opacity-90" />
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[900px] h-[500px] stadium-center-flare opacity-80" />
        <div className="absolute bottom-0 left-0 right-0 h-28 bg-gradient-to-t from-emerald-950/40 via-emerald-900/10 to-transparent" />
      </div>

      <div className="relative z-10 flex flex-col min-h-screen justify-between px-4 sm:px-6 lg:px-8 max-w-[1700px] mx-auto w-full">
        {/* ======================================================== */}
        {/* 1. TOP HEADER — TOURNAMENT BRANDING                     */}
        {/* ======================================================== */}
        <header className="pt-4 pb-3 flex flex-col md:flex-row items-center justify-between gap-4 border-b border-blue-500/20">
          {!snapshot?.tournamentId || snapshot.tournamentId === '91a2b2c4-681a-40fe-8baf-253405f502f8' ? (
            <>
              {/* LEFT: Organization Logo & Identity (Gokul Cup) */}
              <div className="flex items-center gap-3.5">
                <img
                  src="/images/gokul/kvo_mandal_logo.png"
                  alt="Shree Goregaon KVO Jain Pragati Mandal"
                  className="w-12 h-12 object-contain drop-shadow-[0_0_12px_rgba(255,255,255,0.4)]"
                />
                <div className="text-left">
                  <h2 className="text-xs sm:text-sm font-black tracking-wider uppercase text-white leading-tight">
                    SHREE GOREGAON KVO
                  </h2>
                  <h2 className="text-xs sm:text-sm font-black tracking-wider uppercase text-white leading-tight">
                    JAIN PRAGATI MANDAL
                  </h2>
                  <p className="text-[10px] text-sky-200/90 italic font-semibold tracking-wide">
                    GKUG – Goregaon Kutchi United Group
                  </p>
                  <div className="inline-block mt-0.5">
                    <span className="bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white text-[9px] font-black uppercase tracking-[0.2em] px-2.5 py-0.5 rounded-full shadow-[0_0_10px_rgba(255,24,61,0.6)] border border-red-300/30">
                      PRESENTS
                    </span>
                  </div>
                </div>
              </div>

              {/* CENTER: GOKUL CUP SEASON 2 TOURNAMENT LOGO */}
              <div className="flex items-center justify-center gap-3 text-center my-1">
                <div className="hidden sm:block relative w-12 h-14">
                  <svg viewBox="0 0 100 120" className="w-full h-full text-sky-400 drop-shadow-[0_0_15px_rgba(56,189,248,0.8)] fill-current">
                    <path d="M50 5 C55 5, 58 8, 58 13 C58 18, 55 22, 50 22 C45 22, 42 18, 42 13 C42 8, 45 5, 50 5 Z M35 30 L60 25 L85 10 L89 16 L65 34 L62 48 L80 85 L70 90 L52 55 L42 95 L30 95 L40 45 L32 40 Z" />
                    <path d="M60 25 L92 8 L96 14 L68 32 Z" fill="#FFFFFF" />
                  </svg>
                </div>

                <div className="flex flex-col items-center">
                  <div className="flex items-center gap-2">
                    <h1 className="text-3xl sm:text-4xl md:text-5xl font-black italic tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-100 to-slate-300 drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
                      GOKUL CUP
                    </h1>
                    <div className="relative text-yellow-300 drop-shadow-[0_0_10px_rgba(234,179,8,0.6)]">
                      <Trophy className="w-7 h-7 sm:w-9 sm:h-9" />
                    </div>
                  </div>

                  <div className="relative -mt-1 px-6 py-0.5 bg-gradient-to-r from-transparent via-[#FF183D] to-transparent text-white font-black italic tracking-wider text-xs sm:text-sm uppercase drop-shadow-md">
                    <span className="drop-shadow-[0_0_8px_rgba(255,255,255,0.6)]">SEASON 2</span>
                  </div>

                  <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.25em] text-white/90 mt-1">
                    CRICKET TOURNAMENT AUCTION
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center shrink-0 overflow-hidden">
                  {snapshot.tournamentBranding?.logoUrl ? (
                    <img src={snapshot.tournamentBranding.logoUrl} alt={snapshot.tournamentName} className="w-full h-full object-cover" />
                  ) : (
                    <Trophy className="w-6 h-6 text-amber-300" />
                  )}
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-300 block truncate">
                    {snapshot.tournamentBranding?.organizerName || 'AuctionOS Live Tournament'}
                  </span>
                  <h2 className="text-xs sm:text-sm font-black uppercase text-white truncate">
                    {snapshot.tournamentName}
                  </h2>
                </div>
              </div>

              <div className="flex flex-col items-center text-center min-w-0">
                <h1 className="text-xl sm:text-3xl font-black italic tracking-tight text-white uppercase break-words max-w-full">
                  {snapshot.tournamentName}
                </h1>
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300 mt-0.5">
                  OFFICIAL LIVE AUCTION ROOM
                </span>
              </div>
            </>
          )}

          {/* RIGHT: AUCTIONEER CONSOLE & LIVE BADGE */}
          <div className="text-right flex flex-col items-end">
            <div className="flex items-center gap-2.5 flex-wrap justify-end">
              <Link
                href="/auctioneer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#071d47] hover:bg-[#0d2d6b] border border-blue-400/40 text-[11px] font-black uppercase tracking-wider text-sky-300 transition-colors"
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>Switch Auction</span>
              </Link>
              <AuctionOSLogo variant="color" size="xs" className="hidden lg:block" />
              <span className="text-base sm:text-lg font-black italic uppercase tracking-wider text-white">
                AUCTIONEER CONSOLE
              </span>
              {snapshot?.isPaused ? (
                <div className="bg-gradient-to-r from-amber-600 to-amber-700 text-white text-[11px] font-black tracking-widest px-3 py-1 rounded-full flex items-center gap-1.5 shadow-[0_0_15px_rgba(245,158,11,0.8)] border border-amber-300/50 animate-pulse">
                  <Pause className="w-3 h-3 fill-current" />
                  <span>PAUSED</span>
                </div>
              ) : (
                <div className="bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white text-[11px] font-black tracking-widest px-3 py-1 rounded-full flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,24,61,0.7)] border border-red-300/40">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>LIVE</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-300 font-semibold mt-0.5">
              {snapshot?.parentTournamentName ? `${snapshot.parentTournamentName} • ` : ''}
              {snapshot?.categoryLabel ? `${snapshot.categoryLabel} — ` : ''}
              {snapshot?.tournamentName || 'AuctionOS Live'}
            </p>
          </div>
        </header>

        {/* ======================================================== */}
        {/* HOST CONTROL CENTRE MAIN NAVIGATION BAR                  */}
        {/* ======================================================== */}
        <nav className="my-2 bg-[#061638]/95 border border-[#126BFF]/40 rounded-2xl p-1.5 shadow-xl backdrop-blur-md flex items-center justify-between gap-1 overflow-x-auto no-scrollbar select-none">
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setActiveTab('LIVE')}
              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'LIVE'
                  ? 'bg-gradient-to-r from-[#D40026] to-[#FF183D] text-white shadow-[0_0_15px_rgba(255,24,61,0.7)] border border-red-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-white animate-pulse" />
              <span>LIVE AUCTION</span>
            </button>

            <button
              onClick={() => setActiveTab('OVERVIEW')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'OVERVIEW'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-sky-400" />
              <span>OVERVIEW</span>
            </button>

            <button
              onClick={() => setActiveTab('PLAYERS')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'PLAYERS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <User className="w-3.5 h-3.5 text-sky-400" />
              <span>PLAYERS ({allPlayersList.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('TEAMS')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'TEAMS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-sky-400" />
              <span>TEAMS ({teams.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('OWNERS')}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'OWNERS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>OWNERS</span>
            </button>

            <button
              onClick={() => setActiveTab('HISTORY')}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'HISTORY'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <History className="w-3.5 h-3.5 text-sky-400" />
              <span>HISTORY ({snapshot?.recentSoldLots?.length || 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('POSTERS')}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'POSTERS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-yellow-400" />
              <span>POSTERS</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setActiveTab('SETTINGS')}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'SETTINGS'
                  ? 'bg-[#126BFF] text-white shadow-[0_0_15px_rgba(18,107,255,0.7)] border border-sky-300/50'
                  : 'text-slate-300 hover:text-white hover:bg-[#0a2352]'
              }`}
            >
              <Settings className="w-3.5 h-3.5 text-slate-300" />
              <span>SETTINGS</span>
            </button>
          </div>
        </nav>

        {/* ======================================================== */}
        {/* TAB 1: LIVE AUCTION STADIUM CONSOLE                     */}
        {/* ======================================================== */}
        {activeTab === 'LIVE' && (
          <>
            {/* 2. CONTROL BAR */}
            <section className="my-2.5 bg-[#061533]/90 border border-[#126BFF]/40 rounded-2xl px-3 sm:px-4 py-2 shadow-lg backdrop-blur-md flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Mode Buttons & Team Quick Select Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowSettingsModal(true)}
              className="px-3 py-1.5 bg-[#0a1e45] hover:bg-[#0e2759] text-slate-200 border border-blue-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5 text-sky-400" />
              <span>AUCTION MODE</span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            <div className="bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white text-xs font-black tracking-wider uppercase px-3 py-1.5 rounded-xl flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,24,61,0.7)] border border-red-300/40">
              <Radio className="w-3.5 h-3.5 text-white animate-pulse" />
              <span>LIVE AUCTION</span>
            </div>

            <button
              onClick={() => {}}
              className="px-3 py-1.5 bg-[#0a1e45] hover:bg-[#0e2759] text-slate-300 hover:text-white border border-blue-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5 text-sky-400" />
              <span>HYBRID MODE</span>
            </button>

            {/* Team Quick Selection: TEAM : [1] [2] [3] [4] */}
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-blue-500/30">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                TEAM :
              </span>
              {teams.slice(0, 4).map((t, idx) => {
                const isSelected = selectedTeamId === t.teamId;
                return (
                  <button
                    key={t.teamId}
                    onClick={() => setSelectedTeamId(t.teamId)}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-xs font-black transition-all flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-[#FF183D] text-white shadow-[0_0_12px_rgba(255,24,61,0.8)] border border-red-300/60 scale-105'
                        : 'bg-[#0a1e45] text-slate-300 border border-blue-500/30 hover:border-sky-400 hover:text-white'
                    }`}
                    title={`Select ${t.name} (Key: ${idx + 1})`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Pause/Resume, Direct Sold, Undo, Next, Audio, Settings */}
          <div className="flex items-center gap-2">
            {/* PAUSE / RESUME [SPACE] */}
            <button
              onClick={handleTogglePause}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                snapshot?.isPaused
                  ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-[0_0_15px_rgba(245,158,11,0.8)] border border-amber-300/60 animate-pulse'
                  : 'bg-[#0a1e45] hover:bg-[#0e2759] text-amber-300 hover:text-white border border-amber-500/40'
              }`}
              title="Spacebar to toggle Pause / Resume"
            >
              {snapshot?.isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>RESUME [Space]</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>PAUSE [Space]</span>
                </>
              )}
            </button>

            {/* SOLD [S] */}
            <button
              onClick={handleInitiateSold}
              disabled={!currentLot}
              className="px-3.5 py-1.5 bg-gradient-to-r from-[#D40026] via-[#FF183D] to-[#D40026] hover:brightness-110 active:scale-95 text-white border border-red-300/50 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(255,24,61,0.7)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Mark Current Cricketer as SOLD [S]"
            >
              <Trophy className="w-3.5 h-3.5 text-yellow-300 fill-yellow-300" />
              <span>SOLD [S]</span>
            </button>

            {/* UNDO [U] */}
            <button
              onClick={() => setShowUndoModal(true)}
              className="px-2.5 py-1.5 bg-[#0a1e45] hover:bg-[#0e2759] text-slate-300 hover:text-white border border-blue-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              title="Undo Last Action [U]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
              <span>UNDO [U]</span>
            </button>

            {/* NEXT [N] */}
            <button
              onClick={handleNextPlayer}
              className="px-2.5 py-1.5 bg-[#0a1e45] hover:bg-[#0e2759] text-slate-300 hover:text-white border border-blue-500/30 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              title="Move to Next Cricketer [N]"
            >
              <Play className="w-3.5 h-3.5 text-sky-400 fill-sky-400" />
              <span>NEXT [N]</span>
            </button>

            {/* Audio Toggle */}
            <button
              onClick={() => setIsSoundMuted(!isSoundMuted)}
              className={`p-1.5 border rounded-xl transition-all shadow-xs cursor-pointer ${
                isSoundMuted
                  ? 'bg-red-950/70 border-red-500/50 text-red-400 hover:text-red-300'
                  : 'bg-[#0a1e45] hover:bg-[#0e2759] border-blue-500/30 text-slate-300 hover:text-white'
              }`}
              title={isSoundMuted ? 'Unmute Auction Sounds' : 'Mute Auction Sounds'}
            >
              {isSoundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>

            {/* Settings */}
            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-1.5 bg-[#0a1e45] hover:bg-[#0e2759] border border-blue-500/30 rounded-xl text-slate-300 hover:text-white transition-all shadow-xs cursor-pointer"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* ======================================================== */}
        {/* 3. MAIN 3-COLUMN AUCTION DASHBOARD CONTAINER             */}
        {/* ======================================================== */}
        <main className="dashboard-glow-border bg-[#040f26]/95 rounded-3xl p-4 sm:p-5 shadow-2xl relative">
          <div className="grid grid-cols-1 lg:grid-cols-10 gap-4.5 items-stretch">
            {/* ---------------------------------------------------- */}
            {/* LEFT COLUMN: PLAYER SPOTLIGHT (3 cols / 30%)         */}
            {/* ---------------------------------------------------- */}
            <div className="lg:col-span-3 bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 flex flex-col justify-between shadow-xl relative overflow-hidden">
              {player ? (
                <div className="space-y-3.5">
                  {/* Top Header: PLAYER SPOTLIGHT (left) & LOT #XX (right) */}
                  <div className="flex items-center justify-between pb-1.5 border-b border-blue-500/20">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-sky-400" />
                      <span className="text-xs font-black uppercase tracking-wider text-white">
                        PLAYER SPOTLIGHT
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {player.playerNumber && player.playerNumber > 0 ? (
                        <div className="bg-amber-400 text-slate-950 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shadow-sm">
                          PLAYER {formatPlayerNumber(player.playerNumber)}
                        </div>
                      ) : null}
                      <div className="bg-[#0b2454] border border-[#126BFF]/50 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-sky-300">
                        LOT #{String(currentLot.sequenceOrder || 7).padStart(2, '0')}
                      </div>
                    </div>
                  </div>

                  {/* Split Upper Section: Photo on Left (~42%) + Info on Right (~58%) */}
                  <div className="flex gap-3.5 items-stretch min-h-[165px]">
                    {/* Left: Player Portrait Container */}
                    <div className="w-[42%] relative rounded-xl overflow-hidden bg-gradient-to-tr from-[#020b1f] to-[#0a2352] border border-[#126BFF]/50 shadow-inner flex items-center justify-center">
                      <div className="absolute inset-0 pointer-events-none opacity-40">
                        <div className="w-full h-full bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-red-600/30 via-blue-600/10 to-transparent" />
                        <div className="absolute top-0 -left-6 w-16 h-full bg-gradient-to-r from-red-600/40 to-transparent transform -skew-x-25" />
                      </div>

                      {player.photoUrl ? (
                        <img
                          src={player.photoUrl}
                          alt={player.fullName}
                          className="w-full h-full object-cover relative z-10"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center font-black text-4xl text-sky-400 bg-gradient-to-tr from-[#020b1e] via-[#092250] to-[#0e3170] relative z-10">
                          {player.fullName.charAt(0)}
                        </div>
                      )}
                    </div>

                    {/* Right: Marquee Pill, Player Name, Role Pill, Batting, Bowling */}
                    <div className="w-[58%] flex flex-col justify-center space-y-1.5">
                      <div className="inline-flex items-center gap-1 self-start bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-[0_0_10px_rgba(255,24,61,0.5)] border border-red-300/40">
                        <Crown className="w-2.5 h-2.5 text-yellow-300 fill-current" />
                        <span>{player.category || 'MARQUEE'}</span>
                      </div>

                      <h2 className="text-xl sm:text-2xl font-black text-white leading-tight uppercase tracking-tight drop-shadow-sm">
                        {player.fullName}
                      </h2>

                      <div className="inline-flex items-center gap-1 self-start bg-[#126BFF] text-white px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-[0_0_10px_rgba(18,107,255,0.5)]">
                        <Zap className="w-2.5 h-2.5 text-yellow-300 fill-current" />
                        <span>{player.role.replace(/_/g, ' ')}</span>
                      </div>

                      <div className="space-y-0.5 pt-0.5 text-[11px] text-slate-300 leading-tight">
                        <div>
                          Batting: <strong className="text-white font-bold">{player.battingStyle ? player.battingStyle.replace(/_/g, ' ') : 'Right Handed'}</strong>
                        </div>
                        <div>
                          Bowling: <strong className="text-white font-bold">{player.bowlingStyle ? player.bowlingStyle.replace(/_/g, ' ') : 'Right Arm Medium'}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3 × 2 Cricket Performance Statistics Grid */}
                  <div className="grid grid-cols-3 gap-2 text-center pt-1">
                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Matches
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {player.stats?.matches ?? 42}
                      </span>
                    </div>

                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Runs
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {(player.stats?.runs ?? 1286).toLocaleString()}
                      </span>
                    </div>

                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Wickets
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {player.stats?.wickets ?? 38}
                      </span>
                    </div>

                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Average
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {player.stats?.battingAverage ?? '34.76'}
                      </span>
                    </div>

                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Strike Rate
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {player.stats?.strikeRate ?? '142.3'}
                      </span>
                    </div>

                    <div className="bg-[#07193b] border border-[#126BFF]/30 rounded-xl p-2 shadow-inner">
                      <span className="text-[9px] uppercase font-black tracking-widest text-slate-400 block">
                        Economy
                      </span>
                      <span className="text-base font-black text-white tabular-nums">
                        {player.stats?.economy ?? '7.98'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <User className="w-12 h-12 text-sky-400 mb-2" />
                  <p className="text-sm font-black text-white">No Active Player Lot</p>
                  <p className="text-xs mt-1 text-slate-400">
                    Click "Next Player" or "Live Auction" to call the next cricketer to the podium.
                  </p>
                </div>
              )}

              {/* Bottom Base Price Gold Glow Box */}
              {currentLot && (
                <div className="mt-3 gold-base-price-box px-4 py-2.5 rounded-xl flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-[#FFC928]">
                    BASE PRICE
                  </span>
                  <span className="text-2xl font-black text-[#FFC928] tabular-nums drop-shadow-[0_0_8px_rgba(255,201,40,0.6)]">
                    ₹{currentLot.basePrice.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {/* ---------------------------------------------------- */}
            {/* MIDDLE COLUMN: LIVE BIDDING ARENA (4 cols / 40%)     */}
            {/* ---------------------------------------------------- */}
            <div className="lg:col-span-4 bg-[#06183e]/90 border border-[#126BFF]/50 rounded-2xl p-4 flex flex-col justify-between shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-80 h-48 bg-gradient-to-b from-[#126BFF]/20 to-transparent blur-2xl pointer-events-none" />

              {currentLot ? (
                <div className="space-y-3 flex-1 flex flex-col justify-between relative z-10">
                  {/* 1. TOP MARQUEE SCOREBOARD WITH BULBS */}
                  <div className="relative pt-2.5 flex flex-col items-center">
                    {/* Curved Blue Tab on top */}
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 px-5 py-0.5 bg-gradient-to-r from-[#0369a1] via-[#126BFF] to-[#0369a1] border border-sky-300/40 rounded-full text-[10px] font-black uppercase tracking-[0.2em] text-white shadow-lg">
                      CURRENT HIGHEST BID
                    </div>

                    {/* Marquee Red Box with Light Bulbs */}
                    <div className="scoreboard-marquee w-full rounded-2xl px-3 py-3.5 flex items-center justify-between relative shadow-2xl">
                      {/* Left Vertical Light Bulbs (5 bulbs) */}
                      <div className="flex flex-col justify-between h-20 py-1 shrink-0">
                        <div className="scoreboard-bulb" />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.3s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.6s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.9s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.2s' }} />
                      </div>

                      {/* Center Digits & Laurel Wreaths */}
                      <div className="flex-1 flex flex-col items-center justify-center px-2">
                        <div className="flex items-center justify-center gap-2">
                          <svg viewBox="0 0 40 80" className="w-5 sm:w-7 h-10 sm:h-14 text-slate-300 drop-shadow-[0_0_8px_rgba(255,255,255,0.4)] fill-current shrink-0 opacity-80">
                            <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                            <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                            <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                            <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                            <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                          </svg>

                          <div className="text-3xl sm:text-5xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
                            ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                          </div>

                          <svg viewBox="0 0 40 80" className="w-5 sm:w-7 h-10 sm:h-14 text-slate-300 drop-shadow-[0_0_8px_rgba(255,255,255,0.4)] fill-current transform scale-x-[-1] shrink-0 opacity-80">
                            <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                            <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                            <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                            <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                            <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                          </svg>
                        </div>
                      </div>

                      {/* Right Vertical Light Bulbs (5 bulbs) */}
                      <div className="flex flex-col justify-between h-20 py-1 shrink-0">
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.15s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.45s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.75s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.05s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.35s' }} />
                      </div>
                    </div>

                    {/* Floating pill below the scoreboard: Winning Team or Opening Base Price */}
                    <div className="mt-2">
                      {currentLot.highestBidderTeamName ? (
                        <div className="inline-flex items-center gap-2 px-3 py-0.5 bg-[#092250] rounded-full border border-blue-400/50 shadow-md">
                          <Crown className="w-3.5 h-3.5 text-yellow-400 fill-current" />
                          <TeamShield
                            abbreviation={highestBidderTeam?.abbreviation || 'WIN'}
                            color={highestBidderTeam?.color || currentLot.highestBidderTeamColor}
                            size="sm"
                            className="w-4 h-5"
                          />
                          <span className="text-xs font-bold text-white">
                            {currentLot.highestBidderTeamName}
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2 px-3 py-0.5 bg-[#092250]/80 rounded-full border border-blue-400/30">
                          <span className="text-[11px] text-slate-300 font-semibold">
                            Opening Base Price • Awaiting First Bid
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. 3-COLUMN ROW: NEXT MINIMUM BID | CIRCULAR TIMER | INCREMENT */}
                  <div className="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-3 sm:gap-2 items-center bg-[#051330]/80 p-3 rounded-2xl border border-blue-500/20 text-center">
                    {/* Left: NEXT MINIMUM BID */}
                    <div className="flex flex-col items-center justify-center min-w-0">
                      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                        NEXT MINIMUM BID
                      </span>
                      <div className="text-base sm:text-xl font-black text-white tabular-nums tracking-tight mt-0.5">
                        ₹{snapshot.nextBidAmount.toLocaleString()}
                      </div>
                      <span className="text-[9px] text-slate-400 italic">
                        (or higher valid)
                      </span>
                    </div>

                    {/* Center: Circular Countdown Timer */}
                    <div className="flex flex-col items-center justify-center shrink-0">
                      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                        <svg viewBox="0 0 60 60" className="w-16 h-16 transform -rotate-90 block">
                          <circle
                            cx="30"
                            cy="30"
                            r="24"
                            stroke="#0c285d"
                            strokeWidth="3.5"
                            fill="transparent"
                          />
                          <circle
                            cx="30"
                            cy="30"
                            r="24"
                            stroke="currentColor"
                            strokeWidth="3.5"
                            fill="transparent"
                            strokeDasharray={2 * Math.PI * 24}
                            strokeDashoffset={(2 * Math.PI * 24) - (Math.min(15, Math.max(0, countdown)) / 15) * (2 * Math.PI * 24)}
                            strokeLinecap="round"
                            className={`transition-all duration-300 ${
                              snapshot.isPaused
                                ? 'text-amber-400'
                                : isTimeExpired || countdown <= 5
                                ? 'text-[#FF183D] drop-shadow-[0_0_8px_rgba(255,24,61,0.8)]'
                                : 'text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                            }`}
                          />
                        </svg>
                        <div className="absolute flex flex-col items-center leading-none">
                          <span className={`text-base font-black tabular-nums ${countdown <= 5 && !snapshot.isPaused ? 'text-[#FF183D] animate-pulse' : 'text-white'}`}>
                            {snapshot.isPaused ? 'PAUSE' : `${countdown}s`}
                          </span>
                          <span className="text-[7px] font-black uppercase tracking-widest text-slate-400 mt-0.5">
                            REMAINING
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: INCREMENT */}
                    <div className="flex flex-col items-center justify-center">
                      <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                        INCREMENT
                      </span>
                      <div className="text-lg sm:text-xl font-black text-white tabular-nums tracking-tight mt-0.5">
                        + ₹{Math.max(1000, snapshot.nextBidAmount - (currentLot.currentBid || currentLot.basePrice)).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* 3. BIDDING CONTROLS ROW: BIDDING TEAM & CUSTOM BID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                    {/* Left: Bidding Team Dropdown with TeamShield */}
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                        BIDDING TEAM
                      </label>
                      <div className="flex items-center gap-2 bg-[#051330] border border-blue-500/40 rounded-xl px-2.5 py-1.5">
                        {selectedTeam && (
                          <TeamShield
                            abbreviation={selectedTeam.abbreviation}
                            name={selectedTeam.name}
                            color={selectedTeam.color}
                            size="sm"
                            className="w-4 h-5 shrink-0"
                          />
                        )}
                        <select
                          value={selectedTeamId || ''}
                          onChange={(e) => setSelectedTeamId(e.target.value)}
                          className="w-full bg-transparent text-xs font-bold text-white appearance-none cursor-pointer focus:outline-none pr-3 truncate"
                        >
                          {teams.map((t) => (
                            <option key={t.teamId} value={t.teamId} className="bg-[#061638] text-white">
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0 pointer-events-none" />
                      </div>
                    </div>

                    {/* Right: Custom Bid (₹) */}
                    <div className="space-y-1">
                      <label className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">
                        CUSTOM BID (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          value={customBidAmount}
                          onChange={(e) => setCustomBidAmount(e.target.value ? Number(e.target.value) : '')}
                          placeholder="Enter amount"
                          className="w-full bg-[#051330] border border-blue-500/40 rounded-xl pl-6 pr-2.5 py-1.5 text-xs font-bold text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 4. FULL-WIDTH RAISE BID BUTTON */}
                  <button
                    onClick={() => {
                      if (selectedTeamId) handleRegisterPaddleBid(selectedTeamId, effectiveRaiseAmount);
                    }}
                    disabled={!selectedTeamId || isSubmitting || snapshot.isPaused}
                    className="w-full btn-neon-red py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 text-white active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-lg"
                  >
                    <Gavel className="w-4 h-4 shrink-0" />
                    <span>RAISE BID</span>
                  </button>

                  {/* 5. LIVE BID HISTORY TABLE */}
                  <div className="bg-[#051330]/80 rounded-2xl border border-blue-500/20 p-2.5 overflow-hidden">
                    <div className="flex items-center gap-1.5 mb-1.5 pb-1 border-b border-blue-500/20">
                      <Radio className="w-3 h-3 text-red-500 animate-pulse" />
                      <span className="text-[9px] font-black uppercase tracking-wider text-white">
                        LIVE BID HISTORY
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-[8px] font-black uppercase tracking-wider text-slate-400 border-b border-blue-500/20">
                            <th className="text-left py-1 px-1.5 font-black">#</th>
                            <th className="text-left py-1 px-1.5 font-black">TEAM</th>
                            <th className="text-left py-1 px-1.5 font-black">BID AMOUNT</th>
                            <th className="text-right py-1 px-1.5 font-black">TIME</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-500/10">
                          {currentLot.bidHistory.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-3 text-center text-slate-400 italic text-[11px]">
                                No bids placed for this lot yet.
                              </td>
                            </tr>
                          ) : (
                            currentLot.bidHistory.slice(0, 3).map((b, idx) => {
                              const isTopBid = idx === 0;
                              const bTeam = teams.find((t) => t.teamId === b.teamId || t.name === b.teamName);
                              const bAbbr = bTeam?.abbreviation || (b as any).teamAbbr || (b.teamName ? b.teamName.slice(0, 3).toUpperCase() : 'WIN');
                              const bColor = bTeam?.color || b.teamColor;
                              const bidTime = b.createdAt
                                ? new Date(b.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
                                : '05:42:18 PM';
                              return (
                                <tr
                                  key={b.id || idx}
                                  className={`transition-colors ${
                                    isTopBid
                                      ? 'bg-red-950/60 text-white font-bold'
                                      : 'text-slate-300 hover:bg-[#07193b]/60'
                                  }`}
                                >
                                  <td className="py-1 px-1.5 font-mono text-[10px] text-slate-400">
                                    {currentLot.bidHistory.length - idx}
                                  </td>
                                  <td className="py-1 px-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <TeamShield
                                        abbreviation={bAbbr}
                                        color={bColor}
                                        size="sm"
                                        className="w-3.5 h-4 shrink-0"
                                      />
                                      <span className="truncate max-w-[120px] font-bold text-white text-[11px]">
                                        {b.teamName}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-1 px-1.5 font-black text-white tabular-nums text-[11px]">
                                    ₹{b.bidAmount.toLocaleString()}
                                  </td>
                                  <td className="py-1 px-1.5 text-right font-mono text-[9px] text-slate-400">
                                    {bidTime}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                  <div className="w-20 h-20 rounded-3xl bg-[#092250] flex items-center justify-center text-sky-400 mb-4 shadow-inner">
                    <Gavel className="w-10 h-10" />
                  </div>
                  <h3 className="text-xl font-black text-white">Live Bidding Stage</h3>
                  <p className="text-xs mt-1.5 max-w-sm text-slate-400">
                    Connect multiple devices simultaneously. Spectators, team owners, and projectors update in real-time.
                  </p>
                  <button
                    onClick={handleStart}
                    className="mt-5 btn-neon-red px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider text-white flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>START LIVE AUCTION</span>
                  </button>
                </div>
              )}
            </div>

            {/* ---------------------------------------------------- */}
            {/* RIGHT COLUMN: FRANCHISE TEAMS (4) (3 cols / 30%)     */}
            {/* ---------------------------------------------------- */}
            <div className="lg:col-span-3 bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 flex flex-col justify-between shadow-xl">
              <div>
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-blue-500/20">
                  <h3 className="font-black text-xs uppercase tracking-wider text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-400" />
                    <span>FRANCHISE TEAMS ({teams.length || 4})</span>
                  </h3>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Press 1-4 to select
                  </span>
                </div>

                {/* 4 Team Cards Stacked with TeamShield, Progress Bar & Actions */}
                <div className="space-y-2.5">
                  {teams.map((t, idx) => {
                    const isSelected = selectedTeamId === t.teamId;
                    const maxSquad = t.maxSquadLimit || 15;
                    const squadPct = Math.min(100, Math.round(((t.squadCount || 0) / maxSquad) * 100));

                    return (
                      <div
                        key={t.teamId}
                        onClick={() => setSelectedTeamId(t.teamId)}
                        className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                          isSelected
                            ? 'team-card-selected-red'
                            : 'bg-[#081d45]/80 border-blue-500/25 hover:border-blue-400/50 hover:bg-[#0b275c]'
                        }`}
                      >
                        {/* Red left accent bar if selected */}
                        {isSelected && (
                          <div className="absolute left-0 top-0 bottom-0 w-1 bg-[#FF183D] shadow-[0_0_10px_#FF183D]" />
                        )}

                        {/* Upper row: [idx], TeamShield, Team Name, Squad + Bar, Purse */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-mono font-bold text-slate-400 w-4 shrink-0">
                              [{idx + 1}]
                            </span>

                            <TeamShield
                              abbreviation={t.abbreviation}
                              name={t.name}
                              color={t.color}
                              size="md"
                              className="shrink-0"
                            />

                            <div className="truncate min-w-0">
                              <h4 className="font-black text-xs sm:text-sm text-white leading-tight uppercase truncate">
                                {t.name}
                              </h4>
                              <p className="text-[10px] text-slate-400 font-medium">
                                Squad: <strong className="text-white">{t.squadCount || 0}</strong>/{maxSquad}
                              </p>
                              {/* Colored horizontal progress bar */}
                              <div className="w-24 h-1.5 bg-[#030d22] rounded-full overflow-hidden mt-1 border border-white/10">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${squadPct}%`,
                                    backgroundColor: t.color || '#126BFF'
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[8px] uppercase font-black text-slate-400 block tracking-wider">
                              PURSE
                            </span>
                            <span className="text-xs sm:text-sm font-black text-white tabular-nums">
                              ₹{Number(t.remainingPurse).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        {/* Lower action row: VIEW SQUAD & VIEW PLAYERS */}
                        <div className="mt-2 pt-1.5 border-t border-blue-500/20 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewSquadTeam(t);
                              setSquadRoleFilter('ALL');
                            }}
                            className="flex-1 py-1 px-2 rounded-lg bg-[#071d47]/90 hover:bg-[#126BFF]/30 text-sky-300 hover:text-white border border-[#126BFF]/40 hover:border-sky-400 text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all shadow-xs cursor-pointer"
                            title={`View ${t.name} purchased squad`}
                          >
                            <Users className="w-3 h-3 text-sky-400" />
                            <span>VIEW SQUAD</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowPlayersModal(true);
                            }}
                            className="flex-1 py-1 px-2 rounded-lg bg-[#071d47]/90 hover:bg-[#FF183D]/25 text-slate-300 hover:text-white border border-blue-500/30 hover:border-red-400 text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all shadow-xs cursor-pointer"
                            title="Browse all tournament players directory"
                          >
                            <User className="w-3 h-3 text-red-400" />
                            <span>VIEW PLAYERS</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Summary Bar: Remaining Lots & Sold Count */}
              <div className="mt-3 pt-2.5 border-t border-blue-500/20 flex items-center justify-between text-xs font-bold text-slate-300">
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-sky-400" />
                  <span>Remaining Lots: <strong className="text-white">{snapshot?.nextLots?.length ?? 7}</strong></span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Gavel className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Sold: <strong className="text-white">{snapshot?.recentSoldLots?.length ?? 0}</strong></span>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* ======================================================== */}
        {/* SHARED LIVE TOURNAMENT CHAT DRAWER + REACTIONS           */}
        {/* ======================================================== */}
        {snapshot?.tournamentId && (
          <section className="mt-4 space-y-2.5">
            <ReactionLeaderboardBar tournamentId={snapshot.tournamentId} />
            <SharedLiveChat
              tournamentId={snapshot.tournamentId}
              tournamentName={snapshot.tournamentName}
              auctionId={auctionId}
              mode="HOST"
              collapsible={true}
              defaultExpanded={false}
            />
            <FloatingReactionsOverlay tournamentId={snapshot.tournamentId} />
          </section>
        )}

        {/* ======================================================== */}
        {/* 4. DEDICATED SPONSORS SECTION — BELOW DASHBOARD         */}
        {/* ======================================================== */}
        <section className="mt-5 mb-2 flex flex-col items-center">
          <div className="flex items-center justify-center gap-3 mb-2">
            <span className="text-red-500 font-black tracking-widest text-sm">///</span>
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.4)]">
              OUR SPONSORS
            </h3>
            <span className="text-red-500 font-black tracking-widest text-sm">///</span>
          </div>

          <div className="sponsor-bar-glow w-full bg-gradient-to-r from-slate-100 via-white to-slate-100 rounded-2xl relative overflow-hidden flex items-center justify-between px-6 sm:px-12 py-3 shadow-2xl">
            <div className="absolute left-0 top-0 bottom-0 w-24 sm:w-32 bg-gradient-to-r from-[#FF183D] via-[#126BFF] to-transparent transform -skew-x-25 -ml-8 pointer-events-none opacity-90" />

            {/* Sponsor 1: GOKUL OPTICS */}
            <div className="flex-1 flex items-center justify-center relative z-10 py-1">
              <img
                src="/images/gokul/gokul_optics.png"
                alt="GOKUL OPTICS - A vision ahead"
                className="h-12 sm:h-16 w-auto object-contain max-w-[260px] drop-shadow-sm hover:scale-105 transition-transform"
              />
            </div>

            <div className="h-12 w-px bg-slate-300 relative z-10 mx-4" />

            {/* Sponsor 2: GOKUL BAGS */}
            <div className="flex-1 flex items-center justify-center relative z-10 py-1">
              <img
                src="/images/gokul/gokul_bags.png"
                alt="GOKUL BAGS - Miles ahead"
                className="h-12 sm:h-16 w-auto object-contain max-w-[260px] drop-shadow-sm hover:scale-105 transition-transform"
              />
            </div>

            <div className="absolute right-0 top-0 bottom-0 w-24 sm:w-32 bg-gradient-to-l from-[#FF183D] via-[#126BFF] to-transparent transform skew-x-25 -mr-8 pointer-events-none opacity-90" />
          </div>
        </section>
        </>
        )}

        {/* ======================================================== */}
        {/* TAB 2: OVERVIEW DASHBOARD                               */}
        {/* ======================================================== */}
        {activeTab === 'OVERVIEW' && (
          <div className="space-y-5 animate-fade-in my-3">
            {/* 4 Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">AUCTION STATUS</span>
                  <div className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${snapshot?.isPaused ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'}`}>
                    {snapshot?.isPaused ? 'PAUSED' : 'LIVE'}
                  </div>
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1">
                  {snapshot?.status || 'LIVE'}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Mode: <strong className="text-sky-300">{snapshot?.mode || 'HYBRID'}</strong> • {snapshot?.currency || 'INR (₹)'}
                </p>
              </div>

              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">CRICKETERS IN POOL</span>
                  <User className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1 tabular-nums">
                  {allPlayersList.length}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-300 mt-1">
                  <span>Sold: <strong className="text-emerald-400">{soldCount}</strong></span>
                  <span>•</span>
                  <span>In Queue: <strong className="text-sky-400">{remainingLotsCount}</strong></span>
                </div>
              </div>

              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">TOTAL AUCTION EXPENDITURE</span>
                  <Trophy className="w-4 h-4 text-yellow-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1 tabular-nums">
                  ₹{totalSpending.toLocaleString()}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Across {soldCount} completed hammer drop transactions
                </p>
              </div>

              <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">FRANCHISE PURSE REMAINING</span>
                  <Wallet className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1 tabular-nums">
                  ₹{totalPurseRemaining.toLocaleString()}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Total available across {teams.length} franchise squads
                </p>
              </div>
            </div>

            {/* Split Row: Current Podium Lot + Recent Purchases */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left (5 cols): Active Live Lot */}
              <div className="lg:col-span-5 bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span>CRICKETER ON THE PODIUM</span>
                    </span>
                    <button
                      onClick={() => setActiveTab('LIVE')}
                      className="px-3 py-1 bg-[#126BFF] hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
                    >
                      Open Live Arena &gt;&gt;
                    </button>
                  </div>

                  {currentLot && player ? (
                    <div className="my-4 space-y-4">
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-24 rounded-2xl overflow-hidden bg-gradient-to-tr from-[#020b1f] to-[#0a2352] border border-[#126BFF]/50 shrink-0">
                          {player.photoUrl ? (
                            <img src={player.photoUrl} alt={player.fullName} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-3xl font-black text-sky-400">
                              {player.fullName.charAt(0)}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="inline-block px-2.5 py-0.5 bg-[#FF183D] text-white text-[9px] font-black uppercase rounded-full">
                            {player.category || 'MARQUEE'} • LOT #{currentLot.sequenceOrder}
                          </div>
                          <h3 className="text-xl sm:text-2xl font-black text-white mt-1 leading-tight uppercase">
                            {player.fullName}
                          </h3>
                          <p className="text-xs text-sky-300 font-bold uppercase mt-0.5">
                            {player.role.replace(/_/g, ' ')}
                          </p>
                        </div>
                      </div>

                      <div className="p-3.5 bg-[#07193b] rounded-2xl border border-blue-500/30 flex items-center justify-between">
                        <div>
                          <span className="text-[9px] uppercase font-black text-slate-400 block">CURRENT BID</span>
                          <span className="text-2xl font-black text-white tabular-nums">
                            ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                          </span>
                        </div>
                        {currentLot.highestBidderTeamName ? (
                          <div className="text-right">
                            <span className="text-[9px] uppercase font-black text-slate-400 block">HELD BY</span>
                            <span className="text-sm font-black text-white">
                              {currentLot.highestBidderTeamName}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Awaiting Opening Bid</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-12 text-center text-slate-400">
                      <Gavel className="w-12 h-12 mx-auto text-sky-400 mb-2 opacity-50" />
                      <p className="font-bold text-sm text-white">No active cricketer on stage</p>
                      <button
                        onClick={handleNextPlayer}
                        className="mt-3 px-4 py-1.5 bg-[#126BFF] text-white text-xs font-black uppercase rounded-xl"
                      >
                        Call Next Player
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-blue-500/20 flex items-center justify-between text-xs font-bold text-slate-300">
                  <span>Tournament: {snapshot?.tournamentName || 'Mumbai Premier League 2027'}</span>
                  <span className="font-mono text-sky-400">v5.2</span>
                </div>
              </div>

              {/* Right (7 cols): Recent Purchases Stream */}
              <div className="lg:col-span-7 bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
                    <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-yellow-400" />
                      <span>RECENT ACQUISITION FEED ({soldCount})</span>
                    </span>
                    <button
                      onClick={() => setActiveTab('POSTERS')}
                      className="text-[10px] text-sky-300 hover:text-white font-black uppercase tracking-wider"
                    >
                      View All Posters &gt;&gt;
                    </button>
                  </div>

                  <div className="space-y-2.5 my-3 max-h-[380px] overflow-y-auto pr-1">
                    {snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
                      snapshot.recentSoldLots.map((s, idx) => {
                        const tMatch = teams.find((t) => t.teamId === s.teamId || t.name === s.teamName);
                        return (
                          <div
                            key={s.lotId || idx}
                            className="p-3 bg-[#07193b]/80 border border-blue-500/30 rounded-2xl flex items-center justify-between gap-3 hover:border-sky-400 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <TeamShield
                                abbreviation={tMatch?.abbreviation || 'WIN'}
                                name={s.teamName}
                                color={tMatch?.color}
                                size="sm"
                                className="shrink-0"
                              />
                              <div>
                                <h4 className="font-black text-sm text-white uppercase">{s.playerName}</h4>
                                <p className="text-[10px] text-slate-400 font-medium">
                                  {String(s.playerRole).replace(/_/g, ' ')} • Acquired by <strong className="text-white">{s.teamName}</strong>
                                </p>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <span className="text-[9px] uppercase font-bold text-slate-400 block">HAMMER PRICE</span>
                              <span className="text-base font-black text-emerald-400 tabular-nums">
                                ₹{Number(s.soldPrice).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-12 text-center text-slate-400 italic text-xs">
                        No players sold yet in this session.
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-blue-500/20 flex items-center justify-between text-xs text-slate-400">
                  <span>Transactions recorded in immutable audit ledger</span>
                  <button onClick={() => setActiveTab('HISTORY')} className="text-sky-300 hover:text-white font-bold">
                    View Full Audit Trail
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: PLAYERS DIRECTORY                                */}
        {/* ======================================================== */}
        {activeTab === 'PLAYERS' && (
          <div className="space-y-4 animate-fade-in my-3">
            {/* Category-Wise Sequence Randomizer & Order Lock */}
            {(() => {
              const isLocked = Boolean(
                sequencePreview?.sequenceLocked ||
                  snapshot?.sequenceLocked ||
                  snapshot?.status === AuctionStatus.LIVE ||
                  snapshot?.status === AuctionStatus.COMPLETED ||
                  snapshot?.status === AuctionStatus.CANCELLED ||
                  snapshot?.isPaused
              );
              const isAlreadyRandomized = Boolean(
                sequencePreview?.randomizedAt || snapshot?.randomizedAt
              );
              return (
                <div className="bg-[#061638]/95 border border-[#126BFF]/45 rounded-2xl p-4 shadow-xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Shuffle className="w-4 h-4 text-amber-300" />
                        <h3 className="text-sm font-black uppercase tracking-wider text-white">
                          Category Player Randomization
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            isLocked
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                              : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                          }`}
                        >
                          {isLocked ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Sequence Locked</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>Pre-Auction Unlocked</span>
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Fisher-Yates unbiased shuffle strictly within each category. Category boundaries never mix and lock once the auction starts.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSequenceDrawer((v) => !v)}
                        className="px-3 py-2 rounded-xl bg-[#040f26] hover:bg-[#0a2352] border border-blue-500/35 text-xs font-black text-sky-300 uppercase cursor-pointer"
                      >
                        {showSequenceDrawer ? 'Hide Sequence' : 'Preview Sequence'}
                      </button>
                      <button
                        type="button"
                        disabled={isLocked || sequenceBusy}
                        onClick={() => handleRandomizeSequence(false)}
                        className="px-3.5 py-2 rounded-xl bg-[#126BFF] hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-black text-white uppercase flex items-center gap-1.5 cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>
                          {sequenceBusy
                            ? 'Shuffling...'
                            : isAlreadyRandomized
                              ? 'Regenerate Order'
                              : 'Randomize Within Categories'}
                        </span>
                      </button>
                      {!isLocked && (
                        <button
                          type="button"
                          disabled={sequenceBusy}
                          onClick={handleLockSequence}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-black text-white uppercase flex items-center gap-1.5 cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Confirm &amp; Lock</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {sequenceMsg && (
                    <div
                      className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                        sequenceMsg.type === 'ok'
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                          : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                      }`}
                    >
                      {sequenceMsg.text}
                    </div>
                  )}

                  {showSequenceDrawer && sequencePreview?.categories && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                      {sequencePreview.categories.map((cat: any) => (
                        <div
                          key={cat.category}
                          className="p-3 rounded-xl bg-[#040f26]/90 border border-blue-500/25 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black uppercase text-amber-300 truncate">
                              {cat.category}
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 tabular-nums shrink-0">
                              {(cat.lots || []).filter((l: any) => l.status === 'QUEUED').length} queued · {cat.count ?? (cat.lots || []).length} total
                            </span>
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                            {(cat.lots || []).map((lp: any) => (
                              <div
                                key={lp.lotId}
                                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-[#07193b]/70"
                              >
                                <span className="text-slate-200 font-semibold truncate">
                                  <strong className="text-sky-400 tabular-nums mr-1.5">
                                    #{lp.sequenceOrder}
                                  </strong>
                                  {lp.fullName}
                                </span>
                                <span className="text-[9px] font-black uppercase text-slate-400 shrink-0">
                                  {lp.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Filter Bar */}
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search #001, player name or city..."
                  className="w-full pl-9 pr-8 py-2 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
                {playerSearch && (
                  <button onClick={() => setPlayerSearch('')} className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={playerRoleFilter}
                onChange={(e) => setPlayerRoleFilter(e.target.value)}
                className="px-3 py-2 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="ALL">All Roles</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All Rounder</option>
                <option value="WICKET_KEEPER">Wicket Keeper</option>
              </select>

              <select
                value={playerCategoryFilter}
                onChange={(e) => setPlayerCategoryFilter(e.target.value)}
                className="px-3 py-2 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="ALL">All Categories</option>
                {consoleCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex items-center flex-wrap bg-[#040f26] p-0.5 rounded-xl border border-blue-500/30 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'ALL' ? 'bg-[#126BFF] text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({allPlayersList.length - consoleInactiveCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('AVAILABLE')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'AVAILABLE' ? 'bg-[#126BFF] text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  In Pool
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('SOLD')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'SOLD' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sold ({soldCount})
                </button>
                {consoleInactiveCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setPlayerStatusFilter('INACTIVE')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      playerStatusFilter === 'INACTIVE' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Inactive ({consoleInactiveCount})
                  </button>
                )}
              </div>

              <select
                value={playerSortBy}
                onChange={(e) => setPlayerSortBy(e.target.value as any)}
                className="px-3 py-2 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="NUMBER">Sort: Number (#001)</option>
                <option value="NAME">Sort: Name (A-Z)</option>
                <option value="PRICE_HIGH">Base Price: High to Low</option>
                <option value="PRICE_LOW">Base Price: Low to High</option>
              </select>

              <button
                type="button"
                onClick={openConsoleAddPlayer}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider shadow-md cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Player</span>
              </button>
            </div>

            {/* Players Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPlayers.map((p) => {
                const purchase = p.purchases?.[0];
                const isSold = !!purchase;
                const isInactive = p.isActive === false;

                return (
                  <div
                    key={p.id}
                    className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 shadow-lg ${
                      isInactive
                        ? 'bg-[#07193b]/50 border-rose-500/30 opacity-80'
                        : isSold
                        ? 'bg-[#07193b]/70 border-emerald-500/40'
                        : 'bg-[#061638]/90 border-blue-500/30 hover:border-sky-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {p.photoUrl ? (
                          <img
                            src={p.photoUrl}
                            alt={p.fullName}
                            className="w-14 h-14 rounded-2xl object-cover border border-[#126BFF]/40 shadow-xs shrink-0"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-900 to-indigo-900 text-sky-300 font-black text-xl flex items-center justify-center shrink-0 border border-blue-500/30">
                            {p.fullName?.charAt(0) || 'P'}
                          </div>
                        )}

                        <div className="truncate">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            {p.playerNumber && p.playerNumber > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                                PLAYER {formatPlayerNumber(p.playerNumber)}
                              </span>
                            ) : null}
                            {isInactive && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-black uppercase">
                                INACTIVE
                              </span>
                            )}
                          </div>
                          <h4 className="font-black text-sm text-white tracking-tight leading-tight uppercase truncate">
                            {p.fullName}
                          </h4>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="bg-[#FF183D] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                              {String(p.role).replace(/_/g, ' ')}
                            </span>
                            <span className="text-[9px] text-purple-300 font-bold px-2 py-0.5 rounded-full bg-purple-950/60 border border-purple-500/30">
                              {p.playerCategory || 'Regular'}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 mt-1 block">
                            Base: <strong className="text-white">₹{Number(p.basePrice).toLocaleString()}</strong>
                            {p.city && ` • ${p.city}`}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {isSold ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                              <CheckCircle className="w-3 h-3 text-emerald-400" />
                              <span>SOLD</span>
                            </span>
                            <span className="text-xs font-black text-white block uppercase">
                              {purchase.team?.name || 'Franchise'}
                            </span>
                            <span className="text-xs font-bold text-emerald-400 block tabular-nums">
                              ₹{Number(purchase.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-blue-500/20 text-sky-300 border border-blue-500/40">
                            <Layers className="w-3 h-3 text-sky-400" />
                            <span>IN POOL</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-blue-500/15">
                      <button
                        type="button"
                        onClick={() => openConsoleEditPlayer(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#040f26] hover:bg-blue-900/60 border border-blue-500/30 text-[10px] font-bold text-sky-300 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConsoleDeactivateToggle(p)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                          isInactive
                            ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                            : 'bg-amber-950/40 border-amber-500/30 text-amber-300'
                        }`}
                      >
                        {isInactive ? <RotateCcw className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                        <span>{isInactive ? 'Reactivate' : 'Deactivate'}</span>
                      </button>
                      {!isSold && (
                        <button
                          type="button"
                          onClick={() => handleConsoleDeletePlayer(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/30 text-[10px] font-bold text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: TEAMS & SQUADS                                   */}
        {/* ======================================================== */}
        {activeTab === 'TEAMS' && (
          <div className="space-y-5 animate-fade-in my-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {teams.map((t, idx) => {
                const maxSquad = t.maxSquadLimit || 15;
                const squadPct = Math.min(100, Math.round(((t.squadCount || 0) / maxSquad) * 100));
                const fullTeam = (tournamentTeamsData || []).find((tm: any) => tm.id === t.teamId || tm.name === t.name);
                const purchases = fullTeam?.purchases || [];

                return (
                  <div
                    key={t.teamId}
                    className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl flex flex-col justify-between"
                  >
                    <div>
                      {/* Team Header */}
                      <div className="flex items-center justify-between pb-3 border-b border-blue-500/20">
                        <div className="flex items-center gap-3">
                          <TeamShield
                            abbreviation={t.abbreviation}
                            name={t.name}
                            color={t.color}
                            size="lg"
                            className="shrink-0"
                          />
                          <div>
                            <h3 className="font-black text-lg text-white uppercase leading-tight">
                              {t.name}
                            </h3>
                            <span className="text-xs font-mono font-bold text-sky-400">
                              {t.abbreviation} • Franchise #{idx + 1}
                            </span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-[9px] uppercase font-black text-slate-400 block tracking-wider">REMAINING PURSE</span>
                          <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">
                            ₹{Number(t.remainingPurse).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Squad Progress Bar */}
                      <div className="my-4">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-300 mb-1.5">
                          <span>Squad Slots: <strong className="text-white">{t.squadCount || purchases.length}</strong> / {maxSquad}</span>
                          <span className="text-sky-300">{squadPct}% Filled</span>
                        </div>
                        <div className="w-full h-2.5 bg-[#030d22] rounded-full overflow-hidden border border-white/10">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${squadPct}%`,
                              backgroundColor: t.color || '#126BFF'
                            }}
                          />
                        </div>
                      </div>

                      {/* Acquired Players Summary */}
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider block">
                          ACQUIRED ROSTER ({purchases.length})
                        </span>
                        {purchases.length === 0 ? (
                          <p className="text-xs text-slate-400 italic py-2">No players acquired yet.</p>
                        ) : (
                          purchases.map((purchase: any) => {
                            const p = purchase.player || purchase;
                            return (
                              <div
                                key={purchase.id || p.id}
                                className="p-2 bg-[#07193b] rounded-xl border border-blue-500/20 flex items-center justify-between text-xs"
                              >
                                <span className="font-bold text-white uppercase">{p.fullName}</span>
                                <span className="font-black text-emerald-400 tabular-nums">
                                  ₹{Number(purchase.purchasePrice || p.purchasePrice).toLocaleString()}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-blue-500/20 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setViewSquadTeam(t);
                          setSquadRoleFilter('ALL');
                        }}
                        className="px-4 py-1.5 bg-[#126BFF] hover:bg-blue-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Inspect Full Squad Roster
                      </button>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Initial: ₹50,000
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4B: HOST OWNER PROVISIONING & FRANCHISE APPROVALS    */}
        {/* ======================================================== */}
        {activeTab === 'OWNERS' && (
          <div className="animate-fade-in my-3">
            <HostOwnerOnboardingPanel
              tournamentId={
                (snapshot as any)?.tournamentId || '91a2b2c4-681a-40fe-8baf-253405f502f8'
              }
            />
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 5: AUCTION HISTORY LEDGER                           */}
        {/* ======================================================== */}
        {activeTab === 'HISTORY' && (
          <div className="space-y-4 animate-fade-in my-3">
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-blue-500/20">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-sky-400" />
                  <h3 className="font-black text-base text-white tracking-wide uppercase">
                    CHRONOLOGICAL AUCTION LEDGER ({soldCount} TRANSACTIONS)
                  </h3>
                </div>
                <span className="text-xs text-slate-400 font-mono">
                  All transactions audited and synchronized via PostgreSQL ledger
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-blue-500/30">
                      <th className="text-left py-2 px-3">#</th>
                      <th className="text-left py-2 px-3">PLAYER</th>
                      <th className="text-left py-2 px-3">ROLE</th>
                      <th className="text-left py-2 px-3">WINNING FRANCHISE</th>
                      <th className="text-left py-2 px-3">HAMMER PRICE</th>
                      <th className="text-right py-2 px-3">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blue-500/15">
                    {snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
                      snapshot.recentSoldLots.map((s, idx) => {
                        const tMatch = teams.find((t) => t.teamId === s.teamId || t.name === s.teamName);
                        return (
                          <tr key={s.lotId || idx} className="hover:bg-[#07193b]/70 transition-colors">
                            <td className="py-3 px-3 font-mono text-slate-400">#{idx + 1}</td>
                            <td className="py-3 px-3 font-black text-white uppercase text-sm">{s.playerName}</td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#126BFF] text-white">
                                {String(s.playerRole).replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <TeamShield
                                  abbreviation={tMatch?.abbreviation || 'WIN'}
                                  name={s.teamName}
                                  color={tMatch?.color}
                                  size="sm"
                                  className="shrink-0"
                                />
                                <span className="font-bold text-white">{s.teamName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-black text-emerald-400 tabular-nums text-sm">
                              ₹{Number(s.soldPrice).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => setShowUndoModal(true)}
                                className="px-3 py-1 bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                              >
                                Undo Sale
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400 italic text-xs">
                          No auction transactions completed yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 6: SOLD POSTERS MANAGEMENT                          */}
        {/* ======================================================== */}
        {activeTab === 'POSTERS' && (
          <div className="space-y-5 animate-fade-in my-3">
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-2xl p-4 shadow-xl flex items-center justify-between">
              <div>
                <h3 className="font-black text-base text-white uppercase flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-yellow-400" />
                  <span>OFFICIAL SOLD POSTERS MANAGEMENT &amp; EXPORT</span>
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  High-resolution social media graphics generated automatically upon hammer drop. Ready for 1-click PNG download.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                {auctionPosters.filter((p: any) => p.posterStatus === 'READY').length} / {auctionPosters.length} Posters Ready
              </span>
            </div>

            {auctionPosters.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {auctionPosters.map((p: any) => (
                  <div key={p.purchaseId} className="space-y-2">
                    <div className="flex items-center justify-between px-2 py-1 rounded-xl bg-[#061638] border border-blue-500/30 text-[11px]">
                      <span className="font-bold text-slate-300">
                        {p.posterStatus === 'READY'
                          ? 'Official PNG Ready'
                          : p.posterStatus === 'FAILED'
                            ? 'Generation Failed'
                            : 'Queued in Outbox'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                            p.posterStatus === 'READY'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : p.posterStatus === 'FAILED'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}
                        >
                          {p.posterStatus}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRetryPoster(p.purchaseId)}
                          disabled={retryingPosterId === p.purchaseId}
                          className="px-2 py-0.5 rounded-lg bg-blue-500/20 hover:bg-blue-500/40 text-sky-300 font-bold text-[10px] cursor-pointer disabled:opacity-50"
                        >
                          {retryingPosterId === p.purchaseId ? 'Rendering...' : 'Render / Retry'}
                        </button>
                      </div>
                    </div>
                    <SoldPoster
                      data={{
                        purchaseId: p.purchaseId,
                        playerName: p.playerName,
                        playerRole: p.playerRole,
                        playerCategory: p.playerCategory,
                        playerPhotoUrl: p.playerPhotoUrl,
                        winningTeamName: p.winningTeamName,
                        winningTeamAbbr: p.winningTeamAbbr,
                        winningTeamColor: p.winningTeamColor,
                        finalPrice: p.finalPrice,
                        lotNumber: p.lotNumber,
                        posterUrl: p.posterUrl,
                        tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {snapshot.recentSoldLots.map((s, idx) => {
                  const tMatch = teams.find((t) => t.teamId === s.teamId || t.name === s.teamName);
                  return (
                    <SoldPoster
                      key={s.purchaseId || s.lotId || idx}
                      data={{
                        purchaseId: s.purchaseId,
                        playerName: s.playerName,
                        playerRole: s.playerRole,
                        playerPhotoUrl: s.playerPhoto,
                        winningTeamName: s.teamName,
                        winningTeamAbbr: s.teamAbbr || tMatch?.abbreviation || 'WIN',
                        winningTeamColor: s.teamColor || tMatch?.color,
                        finalPrice: s.soldPrice,
                        lotNumber: s.lotNumber || idx + 1,
                        tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="py-16 text-center bg-[#061638]/60 rounded-3xl border border-dashed border-blue-500/30">
                <ImageIcon className="w-14 h-14 mx-auto text-slate-500 mb-3" />
                <h4 className="text-base font-black text-white">No Sold Posters Yet</h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                  Once a cricketer is marked SOLD in the live arena, high-resolution broadcast posters are instantly generated here for download.
                </p>
                <button
                  onClick={() => setActiveTab('LIVE')}
                  className="mt-4 px-5 py-2 bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer shadow-lg"
                >
                  Go to Live Auction
                </button>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 7: SETTINGS                                         */}
        {/* ======================================================== */}
        {activeTab === 'SETTINGS' && (
          <div className="space-y-4 animate-fade-in my-3 max-w-3xl mx-auto">
            <div className="bg-[#061638]/90 border border-[#126BFF]/40 rounded-3xl p-6 shadow-2xl space-y-5">
              <div className="pb-3 border-b border-blue-500/20">
                <h3 className="font-black text-lg text-white uppercase flex items-center gap-2">
                  <Settings className="w-5 h-5 text-sky-400" />
                  <span>AUCTION CONTROL CONFIGURATION</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Fine-tune auction countdown intervals, sound alerts, and bidding modes.
                </p>
              </div>

              <div className="space-y-4">
                {/* Independent Chat & Reactions Controls */}
                <div className="p-4 bg-[#07193b] rounded-2xl border border-blue-500/30 space-y-3">
                  <div>
                    <span className="text-xs font-black uppercase text-white flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                      <span>Chat &amp; Reactions Controls</span>
                    </span>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Independently enable or disable shared live chat and animated stadium reactions for Owners &amp; Audience in real time.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[#040f26] border border-blue-500/25 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-black uppercase text-white block">
                          Shared Live Chat
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {roomChatEnabled ? 'Messages enabled for all participants' : 'Chat disabled (Host announcements remain active)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={controlsBusy === 'chat'}
                        onClick={() => handleToggleRoomControl('isChatEnabled')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                          roomChatEnabled
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-rose-600 hover:bg-rose-500 text-white'
                        }`}
                      >
                        {controlsBusy === 'chat' ? 'Saving...' : roomChatEnabled ? 'Chat Enabled' : 'Chat Disabled'}
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-[#040f26] border border-blue-500/25 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-black uppercase text-white block">
                          Animated Reactions
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {roomReactionsEnabled ? '24 Stickers & floating reactions active' : 'Reactions disabled across room'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={controlsBusy === 'reactions'}
                        onClick={() => handleToggleRoomControl('isReactionsEnabled')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                          roomReactionsEnabled
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                            : 'bg-rose-600 hover:bg-rose-500 text-white'
                        }`}
                      >
                        {controlsBusy === 'reactions'
                          ? 'Saving...'
                          : roomReactionsEnabled
                            ? 'Reactions Enabled'
                            : 'Reactions Disabled'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-[#07193b] rounded-2xl border border-blue-500/30">
                  <span className="text-xs font-black uppercase text-white block mb-1">AUCTION MODE</span>
                  <p className="text-xs text-slate-400 mb-3">Controls paddle mechanics and online synchronized bidding.</p>
                  <div className="flex flex-wrap gap-2">
                    <button className="px-4 py-2 bg-[#126BFF] text-white rounded-xl text-xs font-black uppercase">
                      HYBRID MODE (RECOMMENDED)
                    </button>
                    <button className="px-4 py-2 bg-[#040f26] text-slate-300 rounded-xl text-xs font-black uppercase hover:text-white">
                      ONLINE ONLY
                    </button>
                    <button className="px-4 py-2 bg-[#040f26] text-slate-300 rounded-xl text-xs font-black uppercase hover:text-white">
                      OFFLINE PADDLE
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-[#07193b] rounded-2xl border border-blue-500/30 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black uppercase text-white block">AUDIO SOUND EFFECTS</span>
                    <p className="text-xs text-slate-400">Play gavel strikes, countdown warnings, and crowd celebrations.</p>
                  </div>
                  <button
                    onClick={() => setIsSoundMuted(!isSoundMuted)}
                    className={`px-4 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                      isSoundMuted ? 'bg-red-950 text-red-300 border border-red-500' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {isSoundMuted ? 'MUTED' : 'ENABLED'}
                  </button>
                </div>

                <div className="p-4 bg-[#07193b] rounded-2xl border border-blue-500/30">
                  <span className="text-xs font-black uppercase text-white block mb-1">DEFAULT COUNTDOWN DURATION</span>
                  <p className="text-xs text-slate-400 mb-3">Seconds per bidding cycle before expiry warning.</p>
                  <div className="flex flex-wrap gap-2">
                    <button className="px-4 py-1.5 bg-[#126BFF] text-white rounded-xl text-xs font-black">15 SECONDS</button>
                    <button className="px-4 py-1.5 bg-[#040f26] text-slate-300 rounded-xl text-xs font-black hover:text-white">30 SECONDS</button>
                    <button className="px-4 py-1.5 bg-[#040f26] text-slate-300 rounded-xl text-xs font-black hover:text-white">45 SECONDS</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 5. FOREGROUND CRICKET DECORATIONS                        */}
      {/* ======================================================== */}
      <div className="fixed bottom-0 left-3 pointer-events-none z-30 opacity-90 hidden sm:block">
        <svg width="90" height="120" viewBox="0 0 100 130" className="drop-shadow-[0_10px_20px_rgba(0,0,0,0.8)]">
          <rect x="20" y="25" width="8" height="100" rx="3" fill="#EAB308" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="22" y="28" width="3" height="92" fill="#FDE047" opacity="0.6" />
          <rect x="46" y="25" width="8" height="100" rx="3" fill="#EAB308" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="48" y="28" width="3" height="92" fill="#FDE047" opacity="0.6" />
          <rect x="72" y="25" width="8" height="100" rx="3" fill="#EAB308" stroke="#CA8A04" strokeWidth="1.5" />
          <rect x="74" y="28" width="3" height="92" fill="#FDE047" opacity="0.6" />
          <rect x="16" y="19" width="36" height="5" rx="2" fill="#FDE047" stroke="#CA8A04" strokeWidth="1" />
          <rect x="48" y="19" width="36" height="5" rx="2" fill="#FDE047" stroke="#CA8A04" strokeWidth="1" />
        </svg>
      </div>

      <div className="fixed bottom-1 right-4 pointer-events-none z-30 opacity-95 hidden sm:block">
        <svg width="100" height="100" viewBox="0 0 100 100" className="drop-shadow-[0_12px_24px_rgba(0,0,0,0.9)]">
          <circle cx="50" cy="50" r="44" fill="url(#ballGradient)" stroke="#88081a" strokeWidth="2" />
          <path
            d="M 22 25 Q 50 50 78 75"
            stroke="#FFFFFF"
            strokeWidth="3.5"
            strokeDasharray="2,3"
            fill="none"
          />
          <path
            d="M 20 23 Q 48 48 76 73"
            stroke="#55000d"
            strokeWidth="1"
            fill="none"
          />
          <ellipse cx="40" cy="30" rx="14" ry="7" fill="#FFFFFF" opacity="0.35" transform="rotate(-30 40 30)" />
          <defs>
            <radialGradient id="ballGradient" cx="35%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#FF3855" />
              <stop offset="50%" stopColor="#C70020" />
              <stop offset="100%" stopColor="#55000e" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      {/* ======================================================== */}
      {/* 6. MODAL: VIEW SQUAD FOR FRANCHISE TEAM                  */}
      {/* ======================================================== */}
      {viewSquadTeam && detailedSquadTeam && (
        <Modal
          isOpen={!!viewSquadTeam}
          onClose={() => setViewSquadTeam(null)}
          theme="dark"
          maxWidth="2xl"
          title={
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm shadow-md border border-white/20 shrink-0"
                style={{ backgroundColor: detailedSquadTeam.color || '#2563EB' }}
              >
                {detailedSquadTeam.abbreviation}
              </div>
              <div>
                <span className="text-xl font-black text-white tracking-tight">{detailedSquadTeam.name}</span>
                <span className="text-xs text-sky-400 font-bold ml-2 uppercase">Squad Roster</span>
              </div>
            </div>
          }
          subtitle="Real-time acquired player breakdown and purse expenditure"
        >
          <div className="space-y-5">
            {/* Franchise Purse & Squad Financial Overview Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#071d47] p-3 rounded-2xl border border-blue-500/30">
                <span className="text-[10px] uppercase font-black text-slate-400 block tracking-wider">
                  Squad Size
                </span>
                <span className="text-lg font-black text-white tabular-nums">
                  {detailedSquadTeam.purchases?.length || detailedSquadTeam.squadCount || 0} / {detailedSquadTeam.maxSquadLimit || 15}
                </span>
              </div>

              <div className="bg-[#071d47] p-3 rounded-2xl border border-blue-500/30">
                <span className="text-[10px] uppercase font-black text-slate-400 block tracking-wider">
                  Remaining Purse
                </span>
                <span className="text-lg font-black text-emerald-400 tabular-nums">
                  ₹{Number(detailedSquadTeam.remainingPurse).toLocaleString()}
                </span>
              </div>

              <div className="bg-[#071d47] p-3 rounded-2xl border border-blue-500/30">
                <span className="text-[10px] uppercase font-black text-slate-400 block tracking-wider">
                  Spent Purse
                </span>
                <span className="text-lg font-black text-rose-400 tabular-nums">
                  ₹{Number(detailedSquadTeam.spentPurse || (Number(detailedSquadTeam.initialPurse || 50000) - Number(detailedSquadTeam.remainingPurse))).toLocaleString()}
                </span>
              </div>

              <div className="bg-[#071d47] p-3 rounded-2xl border border-blue-500/30">
                <span className="text-[10px] uppercase font-black text-slate-400 block tracking-wider">
                  Initial Budget
                </span>
                <span className="text-lg font-black text-sky-300 tabular-nums">
                  ₹{Number(detailedSquadTeam.initialPurse || 50000).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Role Filter Chips Bar */}
            <div className="flex items-center gap-1.5 flex-wrap pb-1 border-b border-blue-500/20">
              <button
                type="button"
                onClick={() => setSquadRoleFilter('ALL')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'ALL'
                    ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)]'
                    : 'bg-[#081d45] text-slate-300 hover:text-white border border-blue-500/30'
                }`}
              >
                All ({squadRoleCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('BATSMAN')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'BATSMAN'
                    ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)]'
                    : 'bg-[#081d45] text-slate-300 hover:text-white border border-blue-500/30'
                }`}
              >
                Batsmen ({squadRoleCounts.batsman})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('BOWLER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'BOWLER'
                    ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)]'
                    : 'bg-[#081d45] text-slate-300 hover:text-white border border-blue-500/30'
                }`}
              >
                Bowlers ({squadRoleCounts.bowler})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('ALL_ROUNDER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'ALL_ROUNDER'
                    ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)]'
                    : 'bg-[#081d45] text-slate-300 hover:text-white border border-blue-500/30'
                }`}
              >
                All Rounders ({squadRoleCounts.allRounder})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('WICKET_KEEPER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'WICKET_KEEPER'
                    ? 'bg-[#126BFF] text-white shadow-[0_0_12px_rgba(18,107,255,0.6)]'
                    : 'bg-[#081d45] text-slate-300 hover:text-white border border-blue-500/30'
                }`}
              >
                Wicket Keepers ({squadRoleCounts.wicketKeeper})
              </button>
            </div>

            {/* Squad Players List / Empty State */}
            {squadPurchases.length > 0 ? (
              <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
                {squadPurchases.map((purchase: any) => {
                  const p = purchase.player || purchase;
                  return (
                    <div
                      key={purchase.id || p.id}
                      className="p-3 bg-[#081d45]/90 rounded-2xl border border-blue-500/30 flex items-center justify-between gap-4 hover:border-sky-400/60 transition-all shadow-xs"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {p.photoUrl ? (
                          <img
                            src={p.photoUrl}
                            alt={p.fullName}
                            className="w-12 h-12 rounded-xl object-cover border border-[#126BFF]/40 shadow-xs shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-900 to-indigo-900 text-sky-300 font-black text-lg flex items-center justify-center shrink-0 border border-blue-500/30">
                            {p.fullName?.charAt(0) || 'P'}
                          </div>
                        )}

                        <div className="truncate">
                          <h4 className="font-black text-sm text-white tracking-tight leading-tight truncate">
                            {p.fullName}
                          </h4>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="bg-[#FF183D] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                              {String(p.role).replace(/_/g, ' ')}
                            </span>
                            <span className="text-[10px] text-purple-300 font-bold px-2 py-0.5 rounded-full bg-purple-950/60 border border-purple-500/30">
                              {p.playerCategory || 'Regular'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[9px] uppercase font-bold text-slate-400 block tracking-wider">
                          PURCHASE PRICE
                        </span>
                        <span className="text-base font-black text-emerald-400 tabular-nums">
                          ₹{Number(purchase.purchasePrice || p.purchasePrice || p.basePrice).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 px-6 text-center bg-[#07193b]/60 rounded-3xl border border-dashed border-blue-500/30 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-[#0a2352] text-sky-400 flex items-center justify-center mb-3">
                  <Users className="w-8 h-8" />
                </div>
                <h4 className="text-base font-black text-white">No Players Acquired Yet</h4>
                <p className="text-xs text-slate-400 max-w-sm mt-1">
                  {squadRoleFilter === 'ALL'
                    ? `${detailedSquadTeam.name} has not acquired any players in the auction so far.`
                    : `No ${squadRoleFilter.replace(/_/g, ' ')} players have been acquired by ${detailedSquadTeam.name}.`}
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setViewSquadTeam(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Close Squad Roster
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================================================== */}
      {/* 7. MODAL: VIEW PLAYERS DIRECTORY (ALL PLAYERS)          */}
      {/* ======================================================== */}
      {showPlayersModal && (
        <Modal
          isOpen={showPlayersModal}
          onClose={() => setShowPlayersModal(false)}
          theme="dark"
          maxWidth="4xl"
          title={
            <div className="flex items-center gap-2.5">
              <Users className="w-6 h-6 text-sky-400" />
              <span className="text-xl font-black text-white tracking-tight uppercase">Tournament Player Directory</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-600/30 text-sky-300 border border-blue-500/40">
                {filteredPlayers.length} / {allPlayersList.length} Players
              </span>
            </div>
          }
          subtitle="Explore all registered cricket players, base prices, categories, and real-time live auction allocation"
        >
          <div className="space-y-4">
            {/* Search and Filters Toolbar */}
            <div className="bg-[#071d47] p-3.5 rounded-2xl border border-blue-500/30 flex flex-wrap items-center justify-between gap-3">
              {/* Search input */}
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search player name or city..."
                  className="w-full pl-9 pr-8 py-1.5 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
                {playerSearch && (
                  <button
                    onClick={() => setPlayerSearch('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Role Filter */}
              <select
                value={playerRoleFilter}
                onChange={(e) => setPlayerRoleFilter(e.target.value)}
                className="px-3 py-1.5 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="ALL">All Roles</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="ALL_ROUNDER">All Rounder</option>
                <option value="WICKET_KEEPER">Wicket Keeper</option>
              </select>

              {/* Category Filter */}
              <select
                value={playerCategoryFilter}
                onChange={(e) => setPlayerCategoryFilter(e.target.value)}
                className="px-3 py-1.5 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="ALL">All Categories</option>
                <option value="Marquee">Marquee</option>
                <option value="A-Grade">A-Grade</option>
                <option value="B-Grade">B-Grade</option>
                <option value="Regular">Regular</option>
              </select>

              {/* Status Filter */}
              <div className="flex items-center bg-[#040f26] p-0.5 rounded-xl border border-blue-500/30 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'ALL' ? 'bg-[#126BFF] text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('AVAILABLE')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'AVAILABLE' ? 'bg-[#126BFF] text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  In Pool
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('SOLD')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'SOLD' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sold
                </button>
              </div>

              {/* Sort selector */}
              <select
                value={playerSortBy}
                onChange={(e) => setPlayerSortBy(e.target.value as any)}
                className="px-3 py-1.5 bg-[#040f26] border border-blue-500/30 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer"
              >
                <option value="NAME">Sort: Name (A-Z)</option>
                <option value="PRICE_HIGH">Sort: Base Price (High-Low)</option>
                <option value="PRICE_LOW">Sort: Base Price (Low-High)</option>
              </select>
            </div>

            {/* Players Table / Directory Grid */}
            {filteredPlayers.length > 0 ? (
              <div className="max-h-[55vh] overflow-y-auto pr-1 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredPlayers.map((p) => {
                    const purchase = p.purchases?.[0];
                    const isSold = !!purchase;

                    return (
                      <div
                        key={p.id}
                        className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                          isSold
                            ? 'bg-[#07193b]/70 border-emerald-500/40'
                            : 'bg-[#081d45]/90 border-blue-500/30 hover:border-sky-400'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {p.photoUrl ? (
                            <img
                              src={p.photoUrl}
                              alt={p.fullName}
                              className="w-12 h-12 rounded-xl object-cover border border-[#126BFF]/40 shadow-xs shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-900 to-indigo-900 text-sky-300 font-black text-lg flex items-center justify-center shrink-0 border border-blue-500/30">
                              {p.fullName?.charAt(0) || 'P'}
                            </div>
                          )}

                          <div className="truncate">
                            <h4 className="font-black text-sm text-white tracking-tight leading-tight truncate">
                              {p.fullName}
                            </h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="bg-[#FF183D] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                {String(p.role).replace(/_/g, ' ')}
                              </span>
                              <span className="text-[10px] text-purple-300 font-bold px-2 py-0.5 rounded-full bg-purple-950/60 border border-purple-500/30">
                                {p.playerCategory || 'Regular'}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-1 block">
                              Base: <strong className="text-white">₹{Number(p.basePrice).toLocaleString()}</strong>
                              {p.city && ` • ${p.city}`}
                            </span>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="text-right shrink-0">
                          {isSold ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-xs">
                                <CheckCircle className="w-3 h-3 text-emerald-400" />
                                <span>SOLD</span>
                              </span>
                              <span className="text-xs font-black text-white block">
                                {purchase.team?.name || 'Franchise'}
                              </span>
                              <span className="text-[11px] font-bold text-emerald-400 block tabular-nums">
                                ₹{Number(purchase.purchasePrice).toLocaleString()}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-blue-500/20 text-sky-300 border border-blue-500/40">
                              <Layers className="w-3 h-3 text-sky-400" />
                              <span>IN POOL</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center bg-[#07193b]/60 rounded-3xl border border-dashed border-blue-500/30 flex flex-col items-center justify-center">
                <Search className="w-10 h-10 text-slate-400 mb-2" />
                <h4 className="text-base font-black text-white">No Players Found</h4>
                <p className="text-xs text-slate-400 mt-1">
                  No cricket players match your search filter criteria. Try clearing search or category filters.
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPlayersModal(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Close Directory
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================================================== */}
      {/* 8. MODAL: SOLD CONFIRMATION (Prevents Accidental Sales)  */}
      {/* ======================================================== */}
      <Modal
        isOpen={showSoldConfirmModal}
        onClose={() => setShowSoldConfirmModal(false)}
        maxWidth="md"
        theme="dark"
        title={
          <div className="flex items-center gap-2.5 text-white">
            <div className="w-8 h-8 rounded-xl bg-red-600/30 border border-red-500 flex items-center justify-center text-red-400">
              <Gavel className="w-4 h-4" />
            </div>
            <span className="text-lg font-black tracking-tight">CONFIRM PLAYER SALE</span>
          </div>
        }
        subtitle="Verify winning franchise and sale amount before recording the permanent hammer drop"
      >
        {currentLot && (
          <div className="space-y-4 pt-1">
            {/* Cricketer & Franchise Summary Box */}
            <div className="bg-[#071d47] p-4 rounded-2xl border border-blue-500/40 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-blue-500/20">
                <div className="flex items-center gap-3">
                  {player?.photoUrl ? (
                    <img
                      src={player.photoUrl}
                      alt={player.fullName}
                      className="w-12 h-12 rounded-xl object-cover border border-[#126BFF]/50"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#092250] text-sky-400 font-black text-lg flex items-center justify-center border border-blue-500/30">
                      {player?.fullName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h4 className="font-black text-base text-white">{player?.fullName}</h4>
                    <span className="text-xs text-sky-300 font-bold uppercase">
                      {player?.role.replace(/_/g, ' ')} • {player?.category || 'Marquee'}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] uppercase font-black text-slate-400 block">HAMMER PRICE</span>
                  <span className="text-2xl font-black text-emerald-400 tabular-nums">
                    ₹{(customBidAmount && Number(customBidAmount) > 0
                      ? Number(customBidAmount)
                      : (currentLot.currentBid || currentLot.basePrice)).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-300 font-medium">Acquiring Franchise:</span>
                {targetBuyerTeam ? (
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: targetBuyerTeam.color || '#2563EB' }}
                    />
                    <span className="font-black text-white text-sm">{targetBuyerTeam.name}</span>
                  </div>
                ) : (
                  <span className="text-amber-400 font-bold">No franchise selected</span>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Purse After Deduction:</span>
                <span className="font-mono font-bold text-white">
                  ₹{Math.max(
                    0,
                    (targetBuyerTeam?.remainingPurse || 0) -
                      (customBidAmount && Number(customBidAmount) > 0
                        ? Number(customBidAmount)
                        : (currentLot.currentBid || currentLot.basePrice))
                  ).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#030d22] border border-blue-500/20 text-xs text-slate-300 flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {customBidAmount && Number(customBidAmount) > 0
                  ? `Recording confirmed floor sale to ${targetBuyerTeam?.name} at ₹${Number(customBidAmount).toLocaleString()}.`
                  : currentLot.bidsCount > 0
                    ? `Selling to highest competitive bidder at ₹${(currentLot.currentBid || currentLot.basePrice).toLocaleString()}.`
                    : `No competitive bids placed. Selling to selected team ${targetBuyerTeam?.name} at opening base price of ₹${currentLot.basePrice.toLocaleString()}.`}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <Button
                variant="outline"
                size="md"
                className="flex-1 bg-slate-800 text-white border-slate-700 hover:bg-slate-700"
                onClick={() => setShowSoldConfirmModal(false)}
                disabled={isSubmittingSold}
              >
                Cancel [Esc]
              </Button>

              <button
                onClick={handleExecuteSold}
                disabled={isSubmittingSold || !targetBuyerTeam}
                className="flex-1 py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-white bg-gradient-to-r from-[#D40026] via-[#FF183D] to-[#D40026] shadow-[0_0_20px_rgba(255,24,61,0.6)] hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingSold ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>RECORDING SALE...</span>
                  </>
                ) : (
                  <>
                    <Gavel className="w-4 h-4" />
                    <span>CONFIRM SOLD [S]</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* 9. CELEBRATORY BROADCAST SOLD OVERLAY                    */}
      {/* ======================================================== */}
      <Modal
        isOpen={showSoldModal}
        onClose={() => setShowSoldModal(false)}
        maxWidth="md"
        showCloseButton={true}
        theme="dark"
      >
        {lastSoldData && (
          <div className="text-center p-2 relative overflow-hidden">
            {/* Signature Official AuctionOS Gavel Emblem */}
            <div className="w-28 h-28 mx-auto flex items-center justify-center mb-2 relative">
              <img
                src="/images/auctionos-sold-emblem.png"
                alt="AuctionOS Official Sold Gavel"
                className="w-28 h-28 object-contain drop-shadow-[0_0_24px_rgba(251,191,36,0.55)] animate-scale-up"
              />
            </div>

            <div className="inline-block px-4 py-1 rounded-full bg-gradient-to-r from-[#FF183D] to-[#D40026] text-white text-[11px] font-black uppercase tracking-[0.25em] shadow-[0_0_20px_rgba(255,24,61,0.7)] border border-red-300/40 mb-2">
              🎉 PLAYER OFFICIALLY SOLD!
            </div>

            <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight drop-shadow-md">
              {lastSoldData.playerName}
            </h3>

            <div className="my-4 p-4 bg-[#071d47] rounded-2xl border-2 border-[#126BFF]/50 shadow-[0_0_30px_rgba(18,107,255,0.25)] flex items-center justify-between">
              <div className="text-left flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-xs shadow-md border border-white/20 shrink-0"
                  style={{ backgroundColor: lastSoldData.teamColor || '#2563EB' }}
                >
                  {lastSoldData.teamAbbr}
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                    ACQUIRED BY
                  </span>
                  <span className="text-sm sm:text-base font-black text-white">{lastSoldData.teamName}</span>
                </div>
              </div>

              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                  FINAL PRICE
                </span>
                <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums drop-shadow-[0_0_10px_rgba(52,211,153,0.5)]">
                  ₹{Number(lastSoldData.price).toLocaleString()}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 mb-4">
              Automated notifications queued for tournament ledger and franchise records.
            </p>

            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="md"
                className="flex-1 bg-slate-800 text-white border-slate-700 hover:bg-slate-700"
                onClick={() => setShowSoldModal(false)}
              >
                Close
              </Button>
              <button
                type="button"
                onClick={() => {
                  setShowSoldModal(false);
                  handleNextPlayer();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_0_20px_rgba(16,185,129,0.5)] active:scale-[0.98] transition-all cursor-pointer"
              >
                Next Player [N] &gt;&gt;
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Undo Action Confirmation Modal */}
      <Modal
        isOpen={showUndoModal}
        onClose={() => setShowUndoModal(false)}
        title="Audited Action Reversal"
        subtitle="Reverse the last accepted bid or purchase. This operation will be logged in the audit trail."
        maxWidth="sm"
        theme="dark"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">Reason for Reversal</label>
            <input
              type="text"
              value={undoReason}
              onChange={(e) => setUndoReason(e.target.value)}
              placeholder="e.g. Host accidental paddle tap"
              className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 bg-slate-800 text-white border-slate-700"
              onClick={() => setShowUndoModal(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              className="flex-1"
              onClick={handleConfirmUndo}
            >
              Confirm Undo
            </Button>
          </div>
        </div>
      </Modal>

      {/* Console Player Add / Edit Modal */}
      <Modal
        isOpen={showPlayerCrudModal}
        onClose={() => {
          setShowPlayerCrudModal(false);
          setEditingConsolePlayer(null);
          setPlayerCrudError('');
        }}
        title={
          editingConsolePlayer
            ? `Edit Player${editingConsolePlayer.playerNumber ? ` (${formatPlayerNumber(editingConsolePlayer.playerNumber)})` : ''}`
            : 'Add Player to Pool'
        }
        subtitle="Manage player number, category, role, and base price"
        maxWidth="md"
        theme="dark"
      >
        <form onSubmit={handleSaveConsolePlayer} className="space-y-3.5">
          {playerCrudError && (
            <div className="p-2.5 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs font-bold text-rose-300">
              {playerCrudError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={crudFullName}
                onChange={(e) => setCrudFullName(e.target.value)}
                placeholder="Player full name"
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                {editingConsolePlayer && consoleAuctionStarted ? '# (Locked)' : 'Player # (Auto)'}
              </label>
              <input
                type="number"
                min="1"
                disabled={!!(editingConsolePlayer && consoleAuctionStarted)}
                value={crudPlayerNumber}
                onChange={(e) => setCrudPlayerNumber(e.target.value)}
                placeholder="Auto"
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Role</label>
              <select
                value={crudRole}
                onChange={(e) => setCrudRole(e.target.value)}
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none"
              >
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Category</label>
              <select
                value={crudCategory}
                onChange={(e) => setCrudCategory(e.target.value)}
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none"
              >
                {consoleCategoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Base Price (₹)</label>
              <input
                type="number"
                required
                min="100"
                step="500"
                value={crudBasePrice}
                onChange={(e) => setCrudBasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">Age</label>
              <input
                type="number"
                min="14"
                max="65"
                value={crudAge}
                onChange={(e) => setCrudAge(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">City</label>
              <input
                type="text"
                value={crudCity}
                onChange={(e) => setCrudCity(e.target.value)}
                placeholder="City"
                className="w-full px-3 py-2 bg-[#040f26] border border-blue-500/40 rounded-xl text-xs font-semibold text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-slate-800 text-white border-slate-700"
              onClick={() => setShowPlayerCrudModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={playerCrudSaving}>
              {editingConsolePlayer ? 'Save Player' : 'Add Player'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Settings Modal */}
      <Modal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title="Auctioneer Console Settings"
        subtitle="Configure auction modes, timer durations, and keyboard controls"
        maxWidth="md"
        theme="dark"
      >
        <div className="space-y-4">
          <div className="p-3 bg-[#071d47] rounded-xl border border-blue-500/30">
            <span className="text-xs font-bold text-white block mb-1">Active Auction Mode</span>
            <p className="text-xs text-slate-400 mb-2">Toggle between Online, Offline/Paddle, and Hybrid modes.</p>
            <div className="flex gap-2">
              <button className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold">Hybrid Mode</button>
              <button className="px-3 py-1.5 bg-[#040f26] text-slate-300 rounded-lg text-xs font-bold">Online Only</button>
              <button className="px-3 py-1.5 bg-[#040f26] text-slate-300 rounded-lg text-xs font-bold">Offline Paddle</button>
            </div>
          </div>

          <div className="p-3 bg-[#071d47] rounded-xl border border-blue-500/30 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-white block">Automated Sound Alerts</span>
              <p className="text-[11px] text-slate-400">Play chime when new bid arrives or hammer drops</p>
            </div>
            <input type="checkbox" defaultChecked className="w-4 h-4 text-blue-600 rounded" />
          </div>

          <div className="flex justify-end pt-2">
            <Button variant="primary" size="sm" onClick={() => setShowSettingsModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
