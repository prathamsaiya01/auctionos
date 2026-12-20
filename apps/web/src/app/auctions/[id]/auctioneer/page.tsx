'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuctionStore } from '@/stores/auctionStore';
import { useAuthStore } from '@/stores/authStore';
import { getSocket } from '@/lib/socket';
import { AuctionOSLogo } from '@/components/ui/AuctionOSLogo';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';
import { PlayerSpotlight } from '@/components/players/PlayerSpotlight';
import { api } from '@/lib/api';
import {
  BidSource,
  LotStatus,
  AuctionStatus,
  SOCKET_EVENTS,
  DEFAULT_FIXED_BID_INCREMENT,
  OFFICIAL_CANVA_TEMPLATES,
  formatPlayerNumber,
  validatePlayerBasePrice,
  resolveFranchiseLogoUrl
} from '@auctionos/shared';
import { SoldCelebrationOverlay } from '@/components/ui/SoldCelebrationOverlay';
import { useAuctionResultAnnouncement } from '@/lib/useAuctionResultAnnouncement';
import {
  playSoldSound,
  playBidChime,
  playCountdownWarning,
  playSoundEnabledCue
} from '@/lib/audioEffects';
import {
  getSoldAudioController,
  releaseSoldAudioController,
  retainSoldAudioController
} from '@/lib/soldAudioController';
import { SoldAudioControls } from '@/components/host/SoldAudioControls';
import {
  TeamPurseMonitor,
  type BidRejectionNotice
} from '@/components/host/TeamPurseMonitor';
import { GokulCupBanner } from '@/components/ui/GokulCupBanner';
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
  ArrowLeftRight,
  Smartphone,
  ExternalLink
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TeamShield } from '@/components/ui/TeamShield';
import { SoldPoster, type SoldPosterData } from '@/components/ui/SoldPoster';
import { renderSoldPosterBlob, buildSoldPosterFilename } from '@/lib/soldPosterRenderer';
import { createZipBlob } from '@/lib/zipExport';
import { RoyalStageBackdrop } from '@/components/ui/RoyalPrimitives';
import { HostOwnerOnboardingPanel } from '@/components/host/HostOwnerOnboardingPanel';
import { MobileRemoteModal } from '@/components/host/MobileRemoteModal';
import { MarqueeHostStudio } from '@/components/marquee/MarqueeHostStudio';
import { SharedLiveChat } from '@/components/chat/SharedLiveChat';
import { resolveSquadPlayerDetails } from '@/lib/squadPlayerDisplay';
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

type HostTab = 'LIVE' | 'PLAYERS' | 'TEAMS' | 'OWNERS' | 'MARQUEE' | 'HISTORY' | 'POSTERS' | 'SETTINGS';

export default function AuctioneerConsolePage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const auctionId = params?.id as string;

  const { snapshot, connectionState, initSocket } = useAuctionStore();
  const { user, token } = useAuthStore();

  const [activeTab, setActiveTab] = useState<HostTab>('LIVE');

  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [customBidAmount, setCustomBidAmount] = useState<number | ''>('');
  const [activeBidIncrement, setActiveBidIncrement] = useState(DEFAULT_FIXED_BID_INCREMENT);
  const [showCustomInput, setShowCustomInput] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittingSold, setIsSubmittingSold] = useState(false);
  const [showSoldConfirmModal, setShowSoldConfirmModal] = useState(false);
  const [showUnsoldConfirmModal, setShowUnsoldConfirmModal] = useState(false);
  const [isSubmittingUnsold, setIsSubmittingUnsold] = useState(false);
  const [showMobileRemote, setShowMobileRemote] = useState(false);
  const [callingLotId, setCallingLotId] = useState<string | null>(null);
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [countdown, setCountdown] = useState<number>(15);
  const [bidRejectionError, setBidRejectionError] = useState<BidRejectionNotice | null>(null);
  const [isTimeExpired, setIsTimeExpired] = useState<boolean>(false);
  const [showUndoModal, setShowUndoModal] = useState(false);
  const [undoTargetLot, setUndoTargetLot] = useState<{ lotId: string; summary: string } | null>(null);
  const [isReversingUndo, setIsReversingUndo] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [savingAuctionSettings, setSavingAuctionSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [ruleMaxSquadInput, setRuleMaxSquadInput] = useState<number>(15);
  const [ruleMinBaseInput, setRuleMinBaseInput] = useState<number>(1000);
  const [undoReason, setUndoReason] = useState('Auctioneer correction');

  const {
    announcement: resultAnnouncement,
    dismiss: dismissResultAnnouncement,
    triggerLocalAnnouncement
  } = useAuctionResultAnnouncement({
    auctionId,
    snapshot,
    token,
    autoDismissMs: 6500,
    triggerConfettiOnSold: true
  });

  const prevBidTrackRef = useRef<{ lotId: string | null; bidsCount: number }>({ lotId: null, bidsCount: 0 });
  const lastWarningTickRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('auctionos_sound_muted');
      if (saved === 'true') setIsSoundMuted(true);
      else if (saved === 'false') setIsSoundMuted(false);
    } catch {
      // Ignore storage access restriction
    }
  }, []);

  // VIEW SQUAD Modal State
  const [viewSquadTeam, setViewSquadTeam] = useState<any | null>(null);
  const [squadRoleFilter, setSquadRoleFilter] = useState<string>('ALL');

  // VIEW PLAYERS Modal State
  const [showPlayersModal, setShowPlayersModal] = useState<boolean>(false);
  const [playerSearch, setPlayerSearch] = useState<string>('');
  const [playerRoleFilter, setPlayerRoleFilter] = useState<string>('ALL');
  const [playerCategoryFilter, setPlayerCategoryFilter] = useState<string>('ALL');
  const [playerStatusFilter, setPlayerStatusFilter] = useState<
    'ALL' | 'AVAILABLE' | 'SOLD' | 'UNSOLD' | 'MARQUEE' | 'RETAINED' | 'INACTIVE'
  >('ALL');
  const [playerSortBy, setPlayerSortBy] = useState<'NUMBER' | 'NAME' | 'PRICE_HIGH' | 'PRICE_LOW'>('NUMBER');
  const [startingUnsoldRound, setStartingUnsoldRound] = useState(false);
  const [resetPreviewData, setResetPreviewData] = useState<any | null>(null);
  const [resetPreviewBusy, setResetPreviewBusy] = useState(false);
  const [resetExecuteBusy, setResetExecuteBusy] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetReason, setResetReason] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetNotice, setResetNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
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
  const [crudIsMarquee, setCrudIsMarquee] = useState(false);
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
    if (typeof snapshot?.maxSquadLimit === 'number') {
      setRuleMaxSquadInput(snapshot.maxSquadLimit);
    }
    if (typeof snapshot?.minBasePrice === 'number') {
      setRuleMinBaseInput(snapshot.minBasePrice);
    }
  }, [snapshot?.roomControls?.isChatEnabled, snapshot?.roomControls?.isReactionsEnabled, snapshot?.maxSquadLimit, snapshot?.minBasePrice]);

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

  // Initialize Socket connection and retain preloaded SOLD audio across console tab switches
  useEffect(() => {
    if (auctionId) {
      initSocket(auctionId, token || undefined);
      const controller = retainSoldAudioController(auctionId);
      controller.preload();
      return () => {
        releaseSoldAudioController(auctionId);
      };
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
    enabled: !!auctionId && activeTab === 'POSTERS',
    refetchInterval: (query) => {
      const list = Array.isArray(query.state.data) ? query.state.data : [];
      return activeTab === 'POSTERS' && list.some((p: any) => p.posterStatus === 'PENDING')
        ? 2500
        : false;
    }
  });

  const [retryingPosterId, setRetryingPosterId] = useState<string | null>(null);
  const [posterRetryFeedback, setPosterRetryFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [hostZipBusy, setHostZipBusy] = useState(false);
  const [hostZipProgress, setHostZipProgress] = useState<{ done: number; total: number } | null>(null);
  const [hostZipError, setHostZipError] = useState<string | null>(null);

  const hostPosterEntries: SoldPosterData[] = useMemo(() => {
    if (auctionPosters.length > 0) {
      return auctionPosters.map((p: any, idx: number) => {
        const tMatch = (snapshot?.teams || []).find(
          (t) => t.teamId === p.winningTeamId || t.name === p.winningTeamName
        );
        return {
          playerId: p.playerId,
          purchaseId: p.purchaseId,
          playerName: p.playerName,
          playerRole: p.playerRole,
          playerCategory: p.playerCategory,
          acquisitionType: p.acquisitionType || 'AUCTION',
          posterTemplateRef: p.posterTemplateRef || null,
          playerPhotoUrl: p.playerPhotoUrl,
          winningTeamId: p.winningTeamId,
          winningTeamName: p.winningTeamName,
          winningTeamAbbr: p.winningTeamAbbr,
          winningTeamOwnerName: p.winningTeamOwnerName ?? tMatch?.ownerName ?? null,
          winningTeamColor: p.winningTeamColor,
          winningTeamLogoUrl:
            resolveFranchiseLogoUrl(p.winningTeamLogoUrl, p.winningTeamId) ||
            tMatch?.logoUrl ||
            null,
          finalPrice: p.finalPrice,
          lotNumber: p.lotNumber || idx + 1,
          posterUrl: p.posterUrl,
          tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
        };
      });
    }
    return (snapshot?.recentSoldLots || []).map((s: any, idx: number) => {
      const tMatch = (snapshot?.teams || []).find((t) => t.teamId === s.teamId || t.name === s.teamName);
      return {
        playerId: s.playerId,
        purchaseId: s.purchaseId,
        playerName: s.playerName,
        playerRole: s.playerRole,
        playerPhotoUrl: s.playerPhoto,
        winningTeamId: s.teamId,
        winningTeamName: s.teamName,
        winningTeamAbbr: s.teamAbbr || tMatch?.abbreviation || 'WIN',
        winningTeamColor: s.teamColor || tMatch?.color,
        winningTeamLogoUrl: s.teamLogo || tMatch?.logoUrl || null,
        finalPrice: s.soldPrice,
        lotNumber: s.lotNumber || idx + 1,
        tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
      };
    });
  }, [auctionPosters, snapshot]);

  const handleDownloadHostPostersZip = async () => {
    if (hostZipBusy || hostPosterEntries.length === 0) return;
    setHostZipBusy(true);
    setHostZipError(null);
    setHostZipProgress({ done: 0, total: hostPosterEntries.length });
    try {
      const files: Array<{ name: string; data: Uint8Array }> = [];
      const usedNames = new Set<string>();
      const failedNames: string[] = [];
      for (let i = 0; i < hostPosterEntries.length; i++) {
        const entry = hostPosterEntries[i];
        try {
          const blob = await renderSoldPosterBlob(entry);
          const buf = new Uint8Array(await blob.arrayBuffer());
          let fileName = buildSoldPosterFilename(entry);
          if (usedNames.has(fileName)) {
            const dotIdx = fileName.lastIndexOf('.');
            const base = dotIdx >= 0 ? fileName.slice(0, dotIdx) : fileName;
            const ext = dotIdx >= 0 ? fileName.slice(dotIdx) : '.png';
            let counter = 2;
            while (usedNames.has(`${base}_${counter}${ext}`)) counter++;
            fileName = `${base}_${counter}${ext}`;
          }
          usedNames.add(fileName);
          files.push({ name: fileName, data: buf });
        } catch (err: any) {
          failedNames.push(`${entry.playerName}: ${err?.message || 'failed'}`);
        }
        setHostZipProgress({ done: i + 1, total: hostPosterEntries.length });
      }
      if (files.length === 0) {
        throw new Error(failedNames[0] || 'Unable to generate poster images.');
      }
      const zipBlob = createZipBlob(files);
      const url = URL.createObjectURL(zipBlob);
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${String(snapshot?.tournamentName || 'AuctionOS').replace(/[^a-zA-Z0-9]+/g, '_')}_SOLD_Posters.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      if (failedNames.length > 0) {
        setHostZipError(`Exported ${files.length}/${hostPosterEntries.length} posters. Failed: ${failedNames.join('; ')}`);
      }
    } catch (err: any) {
      setHostZipError(err?.message || 'Batch ZIP poster download failed.');
    } finally {
      setHostZipBusy(false);
    }
  };

  const handleRetryPoster = async (purchaseId: string) => {
    setRetryingPosterId(purchaseId);
    setPosterRetryFeedback(null);
    try {
      const res: any = await api.post(`/posters/${purchaseId}/retry`);
      await refetchPosters();
      setPosterRetryFeedback({
        type: 'ok',
        text: res?.message || 'SOLD poster generated cleanly and ready for PNG/ZIP download.'
      });
    } catch (err: any) {
      setPosterRetryFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Poster regeneration failed.'
      });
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

  useEffect(() => {
    if (!auctionId) return;
    const socket = getSocket(token || undefined);
    const onOwnerUpdated = () => {
      refetchTeams();
      queryClient.invalidateQueries({ queryKey: ['host-owner-onboarding'] });
    };
    socket.on(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    return () => {
      socket.off(SOCKET_EVENTS.TEAM_OWNER_UPDATED, onOwnerUpdated);
    };
  }, [auctionId, token, refetchTeams, queryClient]);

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

  // Host-only full player record for private auctioneer/additional notes during live lot
  const { data: hostCurrentPlayer } = useQuery({
    queryKey: ['host-current-player', snapshot?.currentLot?.player?.id],
    queryFn: async () => {
      const pid = snapshot?.currentLot?.player?.id;
      if (!pid) return null;
      const res: any = await api.get(`/players/${pid}`);
      return res.data || null;
    },
    enabled: !!snapshot?.currentLot?.player?.id
  });

  // Load accessible tournaments for instant Host switching (e.g. Legends / Men / Women)
  const { data: hubAuctions = [] } = useQuery<any[]>({
    queryKey: ['host-console-hub-switch'],
    queryFn: async () => {
      const res: any = await api.get('/tournaments/auctioneer-hub');
      return res.data || [];
    },
    enabled: Boolean(token)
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
    const defaultDuration = snapshot?.countdownSeconds || 15;
    if (!snapshot || snapshot.status !== AuctionStatus.LIVE || !snapshot.currentLot) {
      setCountdown(defaultDuration);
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
        const remaining = typeof snapshot.countdownRemainingSeconds === 'number' ? snapshot.countdownRemainingSeconds : defaultDuration;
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
    snapshot?.countdownSeconds,
    snapshot?.countdownEndsAt,
    snapshot?.countdownRemainingSeconds,
    snapshot?.isPaused,
    snapshot?.status,
    snapshot?.currentLot?.lotId
  ]);

  // Play live bid chime when incoming bids increment on active lot
  useEffect(() => {
    const lotId = snapshot?.currentLot?.lotId || null;
    const bidsCount = snapshot?.currentLot?.bidsCount ?? 0;
    const prev = prevBidTrackRef.current;

    if (prev.lotId === lotId && bidsCount > prev.bidsCount && snapshot?.status === AuctionStatus.LIVE) {
      playBidChime(isSoundMuted);
    }
    prevBidTrackRef.current = { lotId, bidsCount };
  }, [snapshot?.currentLot?.lotId, snapshot?.currentLot?.bidsCount, snapshot?.status, isSoundMuted]);

  // Play countdown warning ticks at 5..1s and expiry buzzer at 0s during live unpaused lot
  useEffect(() => {
    const lotId = snapshot?.currentLot?.lotId;
    if (!lotId || snapshot?.status !== AuctionStatus.LIVE || snapshot?.isPaused) {
      lastWarningTickRef.current = null;
      return;
    }

    if (countdown <= 5 && countdown >= 0) {
      const tickKey = `${lotId}:${countdown}`;
      if (lastWarningTickRef.current !== tickKey) {
        lastWarningTickRef.current = tickKey;
        playCountdownWarning(isSoundMuted, countdown);
      }
    } else {
      lastWarningTickRef.current = null;
    }
  }, [countdown, snapshot?.currentLot?.lotId, snapshot?.status, snapshot?.isPaused, isSoundMuted]);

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

  const handleStartUnsoldRound = async () => {
    if (!auctionId || startingUnsoldRound) return;
    setStartingUnsoldRound(true);
    try {
      const res: any = await api.post(`/auctions/${auctionId}/start-unsold-round`, {});
      if (res?.data && useAuctionStore.getState().setSnapshot) {
        useAuctionStore.getState().setSnapshot(res.data);
      }
      await Promise.all([refetchTeams(), refetchPlayers(), refetchSequence()]);
      setActiveTab('LIVE');
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Unable to start Unsold Round');
    } finally {
      setStartingUnsoldRound(false);
    }
  };

  const handlePreviewAuctionReset = async () => {
    const tid = snapshot?.tournamentId;
    if (!tid || resetPreviewBusy) return;
    setResetPreviewBusy(true);
    setResetNotice(null);
    try {
      const res: any = await api.post(`/tournaments/${tid}/reset-auction/preview`, {});
      setResetPreviewData(res?.data || null);
    } catch (err: any) {
      setResetNotice({
        type: 'error',
        text: err?.response?.data?.message || err.message || 'Unable to generate reset preview'
      });
    } finally {
      setResetPreviewBusy(false);
    }
  };

  const handleExecuteAuctionReset = async () => {
    const tid = snapshot?.tournamentId;
    if (!tid || resetExecuteBusy) return;
    setResetExecuteBusy(true);
    setResetNotice(null);
    try {
      await api.post(`/tournaments/${tid}/reset-auction`, {
        password: resetPassword,
        reason: resetReason.trim(),
        confirmText: resetConfirmText.trim(),
        dryRun: false
      });
      setResetPassword('');
      setResetReason('');
      setResetConfirmText('');
      setResetPreviewData(null);
      setResetNotice({
        type: 'success',
        text: 'Entire auction reset completed safely with ledger reconciliation.'
      });
      await Promise.all([refetchTeams(), refetchPlayers(), refetchSequence()]);
    } catch (err: any) {
      setResetNotice({
        type: 'error',
        text: err?.response?.data?.message || err.message || 'Auction reset failed'
      });
    } finally {
      setResetExecuteBusy(false);
    }
  };

  const handleToggleSound = (explicitMuted?: boolean) => {
    const nextMuted = typeof explicitMuted === 'boolean' ? explicitMuted : !isSoundMuted;
    setIsSoundMuted(nextMuted);
    if (auctionId) {
      getSoldAudioController(auctionId).setEnabled(!nextMuted);
    }
    try {
      window.localStorage.setItem('auctionos_sound_muted', String(nextMuted));
    } catch {
      // Ignore storage restriction
    }
    if (!nextMuted) {
      playSoundEnabledCue(false);
    }
  };

  const handleUpdateAuctionSettings = async (updates: {
    mode?: 'HYBRID' | 'ONLINE' | 'OFFLINE';
    countdownSeconds?: number;
    maxSquadLimit?: number;
    minBasePrice?: number;
  }) => {
    if (!auctionId || savingAuctionSettings) return;
    setSavingAuctionSettings(true);
    setSettingsNotice(null);
    try {
      const res: any = await api.patch(`/auctions/${auctionId}/settings`, updates);
      if (res?.data && useAuctionStore.getState().setSnapshot) {
        useAuctionStore.getState().setSnapshot(res.data);
      }
      if (typeof updates.countdownSeconds === 'number') {
        setSettingsNotice({
          type: 'success',
          text: `Countdown duration updated to ${updates.countdownSeconds} seconds.`
        });
      } else if (updates.mode) {
        setSettingsNotice({
          type: 'success',
          text: `Auction mode switched to ${updates.mode}.`
        });
      } else {
        setSettingsNotice({
          type: 'success',
          text: 'Purse & squad rules updated and synced to all connected dashboards.'
        });
      }
      setTimeout(() => setSettingsNotice(null), 3500);
    } catch (err: any) {
      setSettingsNotice({
        type: 'error',
        text: err?.response?.data?.message || err.message || 'Failed to update settings'
      });
    } finally {
      setSavingAuctionSettings(false);
    }
  };

  const handleRegisterPaddleBid = async (teamId: string, amount?: number) => {
    if (!snapshot?.currentLot) return;
    setIsSubmitting(true);
    setBidRejectionError(null);
    const bidAmount = amount || (customBidAmount ? Number(customBidAmount) : snapshot.nextBidAmount);
    try {
      await api.post(`/auctions/${auctionId}/bids`, {
        lotId: snapshot.currentLot.lotId,
        teamId,
        bidAmount,
        bidSource: BidSource.HOST_MANUAL
      });
      setCustomBidAmount('');
      setActiveBidIncrement(snapshot?.bidIncrement ?? DEFAULT_FIXED_BID_INCREMENT);
      setShowCustomInput(false);
    } catch (err: any) {
      const targetTeam = snapshot?.teams?.find((t) => t.teamId === teamId);
      setBidRejectionError({
        teamId,
        teamName: targetTeam?.name,
        amount: bidAmount,
        message: err.message || 'Bid rejected by server'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInitiateSold = () => {
    if (!snapshot?.currentLot) return;
    if (auctionId) {
      getSoldAudioController(auctionId).unlockAudio();
    }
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

    if (auctionId) {
      // Unlock HTMLAudioElement synchronously inside the click/keypress gesture before async POST
      getSoldAudioController(auctionId).unlockAudio();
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

      const soldRes: any = await api.post(`/auctions/${auctionId}/sold`, {
        lotId: snapshot.currentLot.lotId,
        teamId: buyerTeamId,
        finalPrice: salePrice
      });

      setCustomBidAmount('');
      setActiveBidIncrement(snapshot?.bidIncrement ?? DEFAULT_FIXED_BID_INCREMENT);
      setShowCustomInput(false);

      const confirmedPurchaseId = soldRes?.data?.purchaseId || snapshot.currentLot.lotId;
      triggerLocalAnnouncement({
        outcome: 'SOLD',
        eventId: confirmedPurchaseId,
        purchaseId: confirmedPurchaseId,
        lotId: snapshot.currentLot.lotId,
        playerId: snapshot.currentLot.player.id,
        lotNumber: snapshot.currentLot.sequenceOrder ?? null,
        playerName: snapshot.currentLot.player.fullName,
        playerRole: snapshot.currentLot.player.role,
        playerCategory: (snapshot.currentLot.player as any)?.playerCategory || null,
        playerPhotoUrl: snapshot.currentLot.player.photoUrl,
        finalPrice: salePrice,
        winningTeamId: buyerTeamId,
        winningTeamName: winningTeam?.name || 'Selected Franchise',
        winningTeamAbbr: winningTeam?.abbreviation || 'WIN',
        winningTeamColor: winningTeam?.color || '#8D1619',
        winningTeamLogoUrl: winningTeam?.logoUrl || null
      });

      setShowSoldConfirmModal(false);

      // Enqueue authoritative 4-second sequential SOLD audio clip (deduped against Socket.IO PLAYER_SOLD)
      if (soldRes?.data?.audioSegment) {
        getSoldAudioController(auctionId).enqueue(soldRes.data.audioSegment, { force: true });
      }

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
    if (!snapshot?.currentLot || isSubmittingUnsold) return;
    const lotSnap = snapshot.currentLot;
    setIsSubmittingUnsold(true);
    try {
      const unsoldRes: any = await api.post(`/auctions/${auctionId}/unsold`, {
        lotId: lotSnap.lotId
      });
      setShowUnsoldConfirmModal(false);

      const serverUnsold = unsoldRes?.data?.unsoldEvent;
      const unsoldEventId = serverUnsold?.eventId || `unsold_${lotSnap.lotId}_local`;
      triggerLocalAnnouncement({
        outcome: 'UNSOLD',
        eventId: unsoldEventId,
        purchaseId: unsoldEventId,
        lotId: lotSnap.lotId,
        playerId: serverUnsold?.playerId || lotSnap.player?.id,
        lotNumber: serverUnsold?.lotNumber ?? lotSnap.sequenceOrder ?? null,
        playerName: serverUnsold?.playerName || lotSnap.player?.fullName || 'Player',
        playerRole: serverUnsold?.playerRole ?? lotSnap.player?.role ?? null,
        playerCategory:
          serverUnsold?.playerCategory ?? (lotSnap.player as any)?.playerCategory ?? null,
        playerPhotoUrl: serverUnsold?.playerPhotoUrl ?? lotSnap.player?.photoUrl ?? null,
        finalPrice: Number(serverUnsold?.basePrice ?? lotSnap.basePrice ?? 0),
        basePrice: Number(serverUnsold?.basePrice ?? lotSnap.basePrice ?? 0),
        winningTeamId: '',
        winningTeamName: 'UNSOLD',
        winningTeamAbbr: 'UNSOLD'
      });

      refetchTeams();
      refetchPlayers();
      refetchSequence();
    } catch (err: any) {
      alert(err.message || 'Failed to mark UNSOLD');
    } finally {
      setIsSubmittingUnsold(false);
    }
  };

  const handleCallSpecificLot = async (lotId: string) => {
    if (!auctionId || callingLotId) return;
    setCallingLotId(lotId);
    try {
      await api.post(`/auctions/${auctionId}/next-player`, { specificLotId: lotId });
      refetchTeams();
      refetchPlayers();
      refetchSequence();
      setActiveTab('LIVE');
    } catch (err: any) {
      alert(err.message || 'Failed to bring player to stage');
    } finally {
      setCallingLotId(null);
    }
  };

  const openUndoModal = (explicitLot?: { lotId: string; summary: string }) => {
    if (explicitLot?.lotId) {
      setUndoTargetLot(explicitLot);
      setShowUndoModal(true);
      return;
    }

    if (snapshot?.currentLot && (snapshot.currentLot.bidsCount || 0) > 0) {
      setUndoTargetLot({
        lotId: snapshot.currentLot.lotId,
        summary: `Last active bid on ${snapshot.currentLot.player?.fullName || 'current player'} (₹${Number(snapshot.currentLot.currentBid || 0).toLocaleString()})`
      });
      setShowUndoModal(true);
      return;
    }

    const latestSold = snapshot?.recentSoldLots?.[0];
    if (latestSold?.lotId) {
      setUndoTargetLot({
        lotId: latestSold.lotId,
        summary: `Sale of ${latestSold.playerName} to ${latestSold.teamName} (₹${Number(latestSold.soldPrice || 0).toLocaleString()})`
      });
      setShowUndoModal(true);
      return;
    }

    if (snapshot?.currentLot?.lotId) {
      setUndoTargetLot({
        lotId: snapshot.currentLot.lotId,
        summary: `Lot #${snapshot.currentLot.sequenceOrder} (${snapshot.currentLot.player?.fullName || 'Player'})`
      });
      setShowUndoModal(true);
      return;
    }

    alert('No recent bid or sold transaction is available to reverse.');
  };

  const handleConfirmUndo = async () => {
    const targetLotId =
      undoTargetLot?.lotId ||
      (snapshot?.currentLot && (snapshot.currentLot.bidsCount || 0) > 0 ? snapshot.currentLot.lotId : undefined) ||
      snapshot?.recentSoldLots?.[0]?.lotId ||
      snapshot?.currentLot?.lotId;

    if (!targetLotId) {
      setShowUndoModal(false);
      setUndoTargetLot(null);
      return;
    }

    setIsReversingUndo(true);
    try {
      await api.post(`/auctions/${auctionId}/reverse-action`, {
        lotId: targetLotId,
        reason: undoReason || 'Auctioneer correction'
      });
      setShowUndoModal(false);
      setUndoTargetLot(null);
      refetchTeams();
      refetchPlayers();
    } catch (err: any) {
      alert(err?.response?.data?.message || err.message || 'Failed to reverse action');
    } finally {
      setIsReversingUndo(false);
    }
  };

  // Men team selection: 1-9 map to the first nine eligible teams and 0 to team ten.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)) return;
      if (showUndoModal || showSettingsModal || viewSquadTeam || showPlayersModal || showMobileRemote) return;
      if (e.repeat) return;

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
        if (showUnsoldConfirmModal) {
          setShowUnsoldConfirmModal(false);
        }
      } else if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        if (showUnsoldConfirmModal) {
          handleUnsold();
        } else if (snapshot?.currentLot) {
          setShowUnsoldConfirmModal(true);
        }
      } else if (e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        openUndoModal();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleNextPlayer();
      } else if ((e.key === 'p' || e.key === 'P') && snapshot?.categoryLabel?.toLowerCase() === 'men') {
        const lot = snapshot?.currentLot;
        const bidOpen = snapshot?.status === AuctionStatus.LIVE && !snapshot?.isPaused && !!lot && !isSubmitting;
        if (bidOpen && selectedTeamId) {
          e.preventDefault();
          void handleRegisterPaddleBid(selectedTeamId, Math.max(Number(snapshot?.nextBidAmount || 0), Number(lot?.currentBid || lot?.basePrice || 0) + activeBidIncrement));
        }
      } else if (/^[0-9]$/.test(e.key) && snapshot?.categoryLabel?.toLowerCase() === 'men') {
        const index = e.key === '0' ? 9 : Number(e.key) - 1;
        const team = snapshot?.teams[index];
        if (team) setSelectedTeamId(team.teamId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [snapshot, selectedTeamId, showSoldConfirmModal, showUnsoldConfirmModal, isSubmittingSold, isSubmittingUnsold, isSubmitting, showUndoModal, showSettingsModal, viewSquadTeam, showPlayersModal, showMobileRemote, activeBidIncrement]);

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
  const effectiveRaiseAmount = customBidAmount
    ? Number(customBidAmount)
    : snapshot?.nextBidAmount || DEFAULT_FIXED_BID_INCREMENT;

  // Countdown timer circle math
  const configuredCountdown = snapshot?.countdownSeconds || 15;
  const timerRadius = 34;
  const timerCircumference = 2 * Math.PI * timerRadius;
  const timerRatio = Math.min(configuredCountdown, Math.max(0, countdown)) / configuredCountdown;
  const timerOffset = timerCircumference - timerRatio * timerCircumference;

  // -------------------------------------------------------------
  // Data resolution for VIEW SQUAD modal
  // -------------------------------------------------------------
  const detailedSquadTeam = useMemo(() => {
    if (!viewSquadTeam) return null;
    const fullTeam = (tournamentTeamsData || []).find((t: any) => t.id === viewSquadTeam.teamId || t.name === viewSquadTeam.name);
    return fullTeam || viewSquadTeam;
  }, [viewSquadTeam, tournamentTeamsData]);

  const squadRetained = useMemo(() => {
    const list = detailedSquadTeam?.retainedPlayers || [];
    if (squadRoleFilter === 'ALL') return list;
    return list.filter((r: any) => (r.playerRole || r.player?.role) === squadRoleFilter);
  }, [detailedSquadTeam, squadRoleFilter]);

  const squadPurchases = useMemo(() => {
    if (!detailedSquadTeam?.purchases) return [];
    if (squadRoleFilter === 'ALL') return detailedSquadTeam.purchases;
    return detailedSquadTeam.purchases.filter((p: any) => p.player?.role === squadRoleFilter);
  }, [detailedSquadTeam, squadRoleFilter]);

  const squadRoleCounts = useMemo(() => {
    const retained = detailedSquadTeam?.retainedPlayers || [];
    const purchases = detailedSquadTeam?.purchases || [];
    const allRoles = [
      ...retained.map((r: any) => r.playerRole || r.player?.role),
      ...purchases.map((p: any) => p.player?.role)
    ];
    return {
      all: allRoles.length,
      batsman: allRoles.filter((r) => r === 'BATSMAN').length,
      bowler: allRoles.filter((r) => r === 'BOWLER').length,
      allRounder: allRoles.filter((r) => r === 'ALL_ROUNDER').length,
      wicketKeeper: allRoles.filter((r) => r === 'WICKET_KEEPER').length,
    };
  }, [detailedSquadTeam]);

  // -------------------------------------------------------------
  // Data resolution for VIEW PLAYERS directory modal & CRUD
  // -------------------------------------------------------------
  const allPlayersList: any[] = tournamentPlayersData || [];
  const consoleCategoryOptions = useMemo(() => {
    const dyn = allPlayersList.map((p) => p.playerCategory).filter(Boolean);
    return Array.from(new Set(['MEN', 'WOMEN', 'LEGENDS', 'Marquee', 'Regular', ...dyn]));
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
    setCrudCategory(snapshot?.categoryLabel || consoleCategoryOptions[0] || 'MEN');
    setCrudBasePrice(1000);
    setCrudAge(24);
    setCrudCity('');
    setCrudIsMarquee(false);
    setPlayerCrudError('');
    setShowPlayerCrudModal(true);
  };

  const openConsoleEditPlayer = (p: any) => {
    setEditingConsolePlayer(p);
    setCrudPlayerNumber(p.playerNumber ? String(p.playerNumber) : '');
    setCrudFullName(p.fullName || '');
    setCrudRole(p.role || 'ALL_ROUNDER');
    setCrudCategory(p.playerCategory || 'MEN');
    setCrudBasePrice(Number(p.basePrice) || 1000);
    setCrudAge(Number(p.age) || 24);
    setCrudCity(p.city || '');
    setCrudIsMarquee(
      Boolean(p.isMarquee || String(p.playerCategory || '').toLowerCase().includes('marquee'))
    );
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
    const basePriceCheck = validatePlayerBasePrice(crudBasePrice);
    if (!basePriceCheck.valid || basePriceCheck.value === null) {
      setPlayerCrudError(basePriceCheck.error || 'Invalid base price.');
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
          isMarquee: crudIsMarquee,
          basePrice: basePriceCheck.value,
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
          isMarquee: crudIsMarquee,
          basePrice: basePriceCheck.value,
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
        const isRetained = Boolean(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED');
        const isSold = !isRetained && p.purchases && p.purchases.length > 0;
        const lotStatus = p.lots?.[0]?.status;
        const isUnsold = !isRetained && !isSold && (lotStatus === 'UNSOLD' || p.allocationStatus === 'UNSOLD');
        const isMarquee = Boolean(p.isMarquee || String(p.playerCategory || '').toLowerCase() === 'marquee');
        const isActive = p.isActive !== false;
        if (playerStatusFilter === 'INACTIVE') return !isActive;
        if (!isActive) return false;
        if (playerStatusFilter === 'RETAINED' && !isRetained) return false;
        if (playerStatusFilter === 'AVAILABLE' && (isRetained || isSold || isUnsold)) return false;
        if (playerStatusFilter === 'SOLD' && !isSold) return false;
        if (playerStatusFilter === 'UNSOLD' && !isUnsold) return false;
        if (playerStatusFilter === 'MARQUEE' && !isMarquee) return false;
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
  const retainedCount = useMemo(
    () =>
      allPlayersList.filter(
        (p) =>
          p.isActive !== false &&
          Boolean(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED')
      ).length,
    [allPlayersList]
  );
  const unsoldCount = useMemo(
    () =>
      allPlayersList.filter(
        (p) =>
          p.isActive !== false &&
          !(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED') &&
          !(p.purchases && p.purchases.length > 0) &&
          (p.lots?.[0]?.status === 'UNSOLD' || p.allocationStatus === 'UNSOLD')
      ).length,
    [allPlayersList]
  );
  const marqueeCount = useMemo(
    () =>
      allPlayersList.filter(
        (p) =>
          p.isActive !== false &&
          (Boolean(p.isMarquee) || String(p.playerCategory || '').toLowerCase() === 'marquee')
      ).length,
    [allPlayersList]
  );

  return (
    <div className={`min-h-screen royal-stage-bg text-royal-softCream flex flex-col select-none overflow-x-hidden relative font-sans ${activeTab === 'LIVE' ? 'pb-40 lg:pb-6' : 'pb-6'}`}>
      <RoyalStageBackdrop />

      <div className="relative z-10 flex flex-col px-3 sm:px-6 lg:px-8 max-w-[1700px] mx-auto w-full">
        {/* ======================================================== */}
        {/* 1. TOP HEADER — ROYAL TOURNAMENT BRANDING               */}
        {/* ======================================================== */}
        <header className="pt-2 sm:pt-2.5 pb-2 flex flex-col xl:flex-row items-center justify-between gap-2 sm:gap-3 border-b border-royal-gold/45">
          {!snapshot?.tournamentId || snapshot.tournamentName?.toLowerCase().includes('gokul') ? (
            <>
              {/* LEFT: Organization Stamp Card (Gokul Cup) */}
              <div className="hidden sm:flex items-center">
                <div className="text-left space-y-0.5">
                  <h2 className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider uppercase text-royal-cream leading-tight">
                    SHREE GOREGAON KVO
                  </h2>
                  <h2 className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider uppercase text-royal-cream leading-tight">
                    JAIN PRAGATI MANDAL
                  </h2>
                  <p className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider text-royal-cream leading-tight">
                    GKUG – Goregaon Kutchi United Group
                  </p>
                  <div className="inline-flex items-center gap-1.5 pt-1 flex-wrap">
                    <span className="bg-gradient-to-r from-royal-antique via-royal-gold to-royal-borderGold text-royal-brown text-[9px] font-black uppercase tracking-[0.22em] px-3 py-0.5 rounded-full shadow-sm border border-royal-cream/70">
                      PRESENTS
                    </span>
                    {snapshot?.tournamentName && (
                      <span className="bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-[#F0C56C]/50">
                        {snapshot.tournamentName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* CENTER: ROYAL GOKUL CUP HEADER */}
              <div className="flex flex-col items-center justify-center my-0.5 px-2">
                <GokulCupBanner size="compact" />
                {snapshot?.tournamentName && (
                  <span className="sm:hidden mt-1 px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase border border-[#F0C56C]/50">
                    {snapshot.tournamentName}
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-royal-softCream border-2 border-royal-gold flex items-center justify-center shrink-0 overflow-hidden shadow-md">
                  {snapshot.tournamentBranding?.logoUrl ? (
                    <img src={snapshot.tournamentBranding.logoUrl} alt={snapshot.tournamentName} className="w-full h-full object-cover" />
                  ) : (
                    <Trophy className="w-6 h-6 text-royal-maroon" />
                  )}
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-black uppercase tracking-wider text-royal-antique block truncate">
                    {snapshot.tournamentBranding?.organizerName || 'AuctionOS Live Tournament'}
                  </span>
                  <h2 className="text-xs sm:text-sm font-black uppercase text-royal-softCream truncate">
                    {snapshot.tournamentName}
                  </h2>
                </div>
              </div>

              <div className="flex flex-col items-center text-center min-w-0">
                <h1 className="text-xl sm:text-3xl font-display font-bold tracking-tight text-royal-cream uppercase break-words max-w-full">
                  {snapshot.tournamentName}
                </h1>
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-royal-antique mt-0.5">
                  OFFICIAL LIVE AUCTION ROOM
                </span>
              </div>
            </>
          )}

          {/* RIGHT: AUCTIONEER CONSOLE CARD & LIVE BADGE */}
          <div className="parchment-surface rounded-2xl px-3 sm:px-4 py-2 sm:py-2.5 flex flex-col items-stretch sm:items-end gap-1 w-full xl:w-auto shrink-0">
            <div className="flex items-center gap-2 flex-wrap justify-between sm:justify-end">
              <div className="flex items-center gap-1.5 flex-wrap">
                {hubAuctions.filter((h: any) => h.auctionId).length > 1 && (
                  <select
                    value={auctionId}
                    onChange={(e) => {
                      const nextAuctionId = e.target.value;
                      if (nextAuctionId && nextAuctionId !== auctionId) {
                        router.push(`/auctions/${nextAuctionId}/auctioneer`);
                      }
                    }}
                    aria-label="Switch tournament auction"
                    className="px-2.5 py-1 rounded-full bg-royal-cream hover:bg-white border border-royal-borderGold text-[10px] font-black uppercase tracking-wider text-royal-brown cursor-pointer min-h-[30px]"
                  >
                    {hubAuctions
                      .filter((h: any) => h.auctionId)
                      .map((h: any) => (
                        <option key={h.tournamentId} value={h.auctionId}>
                          {h.categoryLabel ? `${h.categoryLabel} (${h.playersCount})` : h.name}
                        </option>
                      ))}
                  </select>
                )}
                <Link
                  href="/auctioneer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-royal-cream hover:bg-white border border-royal-borderGold text-[10px] font-black uppercase tracking-wider text-royal-brown transition-colors min-h-[30px]"
                >
                  <ArrowLeftRight className="w-3 h-3 text-royal-red" />
                  <span>Hub</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setShowMobileRemote(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/60 text-[10px] font-black uppercase tracking-wider text-[#FFF7E6] transition-colors cursor-pointer min-h-[30px]"
                  title="Open QR Code & Link to control this auction from your phone"
                >
                  <Smartphone className="w-3 h-3 text-[#F0C56C]" />
                  <span>Phone Remote</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <AuctionOSLogo variant="color" size="xs" className="hidden lg:block" />
                <span className="text-xs sm:text-base font-display font-black uppercase tracking-wider text-royal-brown">
                  HOST CONSOLE
                </span>
                {snapshot?.isPaused ? (
                  <div className="bg-amber-600 text-white text-[10px] font-black tracking-widest px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-royal-antique animate-pulse">
                    <Pause className="w-3 h-3 fill-current" />
                    <span>PAUSED</span>
                  </div>
                ) : (
                  <div className="bg-gradient-to-r from-royal-red to-royal-maroon text-royal-softCream text-[10px] font-black tracking-widest px-2.5 py-0.5 rounded-full flex items-center gap-1 border border-royal-gold">
                    <span className="w-2 h-2 rounded-full bg-royal-antique animate-pulse" />
                    <span>LIVE</span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-2 text-[10px] sm:text-[11px] text-admin-muted font-bold">
              <span className="truncate">
                {snapshot?.parentTournamentName ? `${snapshot.parentTournamentName} • ` : ''}
                {snapshot?.categoryLabel ? `${snapshot.categoryLabel} — ` : ''}
                {snapshot?.tournamentName || 'AuctionOS Live'}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase shrink-0 ${
                  connectionState === 'CONNECTED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                <Wifi className="w-2.5 h-2.5" />
                {connectionState === 'CONNECTED' ? 'SYNCED' : connectionState}
              </span>
            </div>
          </div>
        </header>

        {/* ======================================================== */}
        {/* HOST CONTROL CENTRE MAIN PARCHMENT NAVIGATION BAR        */}
        {/* ======================================================== */}
        <nav className="my-1.5 parchment-surface rounded-2xl p-1 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar select-none">
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setActiveTab('LIVE')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'LIVE'
                  ? 'btn-royal-crimson shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${activeTab === 'LIVE' ? 'text-royal-antique animate-pulse' : 'text-royal-red'}`} />
              <span>LIVE AUCTION</span>
            </button>

            <button
              onClick={() => setActiveTab('PLAYERS')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'PLAYERS'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <User className={`w-3.5 h-3.5 ${activeTab === 'PLAYERS' ? 'text-royal-antique' : 'text-royal-brown'}`} />
              <span>PLAYERS ({allPlayersList.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('TEAMS')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'TEAMS'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <Users className={`w-3.5 h-3.5 ${activeTab === 'TEAMS' ? 'text-royal-antique' : 'text-royal-brown'}`} />
              <span>TEAMS ({teams.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('OWNERS')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'OWNERS'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <ShieldCheck className={`w-3.5 h-3.5 ${activeTab === 'OWNERS' ? 'text-royal-antique' : 'text-royal-emerald'}`} />
              <span>OWNERS &amp; APPROVALS</span>
            </button>

            <button
              onClick={() => setActiveTab('MARQUEE')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'MARQUEE'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <Crown className={`w-3.5 h-3.5 ${activeTab === 'MARQUEE' ? 'text-royal-antique' : 'text-royal-gold'}`} />
              <span>MARQUEE DRAFT</span>
            </button>

            <button
              onClick={() => setActiveTab('HISTORY')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'HISTORY'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <History className={`w-3.5 h-3.5 ${activeTab === 'HISTORY' ? 'text-royal-antique' : 'text-royal-brown'}`} />
              <span>AUCTION HISTORY ({snapshot?.recentSoldLots?.length || 0})</span>
            </button>

            <button
              onClick={() => setActiveTab('POSTERS')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'POSTERS'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <ImageIcon className={`w-3.5 h-3.5 ${activeTab === 'POSTERS' ? 'text-royal-antique' : 'text-royal-gold'}`} />
              <span>SOLD POSTERS</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-royal-borderGold/40">
            <button
              onClick={() => setActiveTab('SETTINGS')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'SETTINGS'
                  ? 'bg-gradient-to-b from-royal-emerald to-royal-forest text-royal-softCream border border-royal-gold shadow-sm'
                  : 'text-royal-brown hover:text-royal-maroon hover:bg-white/60'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>SETTINGS</span>
            </button>
          </div>
        </nav>

        {/* ======================================================== */}
        {/* TAB 1: LIVE AUCTION STADIUM CONSOLE                     */}
        {/* ======================================================== */}
        {activeTab === 'LIVE' && (
          <>
            {/* 2. PARCHMENT CONTROL STRIP */}
            <section className="my-1.5 parchment-surface rounded-2xl px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
          {/* Left: Mode Buttons & Team Quick Select Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowSettingsModal(true)}
              className="px-3 py-1.5 bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream border border-royal-gold rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            >
              <Gavel className="w-3.5 h-3.5 text-royal-antique" />
              <span>AUCTION MODE</span>
              <ChevronDown className="w-3 h-3 text-royal-antique" />
            </button>

            <div className="btn-royal-crimson text-xs font-black tracking-wider uppercase px-3 py-1.5 rounded-xl flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-royal-antique animate-pulse" />
              <span>LIVE AUCTION</span>
            </div>

            <button
              onClick={() => setShowSettingsModal(true)}
              className="px-3 py-1.5 bg-royal-softCream hover:bg-white text-royal-brown border border-royal-borderGold rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              title="Change Auction Mode"
            >
              <Tv className="w-3.5 h-3.5 text-royal-maroon" />
              <span>{snapshot?.mode || 'HYBRID'} MODE</span>
            </button>

            {/* Team Quick Selection */}
            <div className="flex items-center gap-1.5 pl-2 ml-1 border-l border-royal-borderGold/60">
              <span className="text-[11px] font-black uppercase tracking-wider text-admin-muted">
                TEAM :
              </span>
              {(snapshot?.categoryLabel?.toLowerCase() === 'men' ? teams.slice(0, 10) : teams.slice(0, 4)).map((t, idx) => {
                const keyLabel = snapshot?.categoryLabel?.toLowerCase() === 'men' && idx === 9 ? '0' : String(idx + 1);
                const isSelected = selectedTeamId === t.teamId;
                return (
                  <button
                    key={t.teamId}
                    onClick={() => setSelectedTeamId(t.teamId)}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-xs font-black transition-all flex items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'btn-royal-crimson scale-105'
                        : 'bg-royal-softCream text-royal-brown border border-royal-borderGold/70 hover:border-royal-red hover:bg-white'
                    }`}
                    title={`Select ${t.name}${snapshot?.categoryLabel?.toLowerCase() === 'men' ? ` (Key: ${keyLabel})` : ''}`}
                  >
                    {keyLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Pause/Resume, Direct Sold, Undo, Next, Audio, Settings */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* PAUSE / RESUME [SPACE] */}
            <button
              onClick={handleTogglePause}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                snapshot?.isPaused
                  ? 'bg-amber-600 hover:bg-amber-500 text-white border border-royal-antique animate-pulse'
                  : 'bg-gradient-to-b from-royal-emerald to-royal-forest hover:brightness-110 text-royal-softCream border border-royal-gold'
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
              className="px-3.5 py-1.5 btn-royal-crimson hover:brightness-110 active:scale-95 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[36px]"
              title="Mark Current Cricketer as SOLD [S]"
            >
              <Trophy className="w-3.5 h-3.5 text-royal-antique fill-royal-antique" />
              <span>SOLD [S]</span>
            </button>

            {/* UNSOLD [X] */}
            <button
              onClick={() => setShowUnsoldConfirmModal(true)}
              disabled={!currentLot || isSubmittingUnsold}
              className="px-3 py-1.5 bg-[#FFFDF7] hover:bg-rose-50 text-[#8D1619] border border-[#B51E22]/60 active:scale-95 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[36px]"
              title="Mark Current Cricketer as UNSOLD [X]"
            >
              <XCircle className="w-3.5 h-3.5 text-[#B51E22]" />
              <span>UNSOLD [X]</span>
            </button>

            {/* UNDO [U] */}
            <button
              onClick={() => openUndoModal()}
              className="px-2.5 py-1.5 bg-royal-softCream hover:bg-white text-royal-brown border border-royal-borderGold rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              title="Undo Last Action [U]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-royal-red" />
              <span>UNDO [U]</span>
            </button>

            {/* NEXT [N] */}
            <button
              onClick={handleNextPlayer}
              className="px-2.5 py-1.5 bg-royal-softCream hover:bg-white text-royal-brown border border-royal-borderGold rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              title="Move to Next Cricketer [N]"
            >
              <Play className="w-3.5 h-3.5 text-royal-emerald fill-royal-emerald" />
              <span>NEXT [N]</span>
            </button>

            {/* Sequential SOLD Audio Controls */}
            <SoldAudioControls
              auctionId={auctionId}
              cursorSeconds={snapshot?.soldAudioCursorSeconds}
              durationSeconds={snapshot?.soldAudioDurationSeconds}
              playCount={snapshot?.soldAudioPlayCount}
              onMutedChange={(muted) => setIsSoundMuted(muted)}
            />

            {/* Settings */}
            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-1.5 bg-royal-softCream hover:bg-white border border-royal-borderGold rounded-xl text-royal-brown transition-all shadow-xs cursor-pointer"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* ======================================================== */}
        {/* 3. MAIN 3-COLUMN PARCHMENT AUCTION DASHBOARD             */}
        {/* ======================================================== */}
        <main className="rounded-3xl p-2 sm:p-2.5 border-2 border-royal-gold/75 bg-royal-burgundy/45 shadow-2xl relative">
          <div className="grid grid-cols-1 lg:grid-cols-10 gap-2.5 xl:gap-3 items-start">
            {/* ---------------------------------------------------- */}
            {/* LEFT COLUMN: PLAYER SPOTLIGHT (3 cols / 30%)         */}
            {/* ---------------------------------------------------- */}
            <PlayerSpotlight
              variant="auctioneer"
              player={player}
              lot={currentLot}
              hostNotes={
                hostCurrentPlayer
                  ? {
                      auctioneerNotes: hostCurrentPlayer.stats?.auctioneerNotes,
                      additionalNotes: hostCurrentPlayer.stats?.additionalNotes,
                      internalAdminNotes: hostCurrentPlayer.internalAdminNotes,
                      awards: hostCurrentPlayer.stats?.awards,
                      achievements: hostCurrentPlayer.stats?.achievements
                    }
                  : null
              }
              className="lg:col-span-3"
            />

            {/* ---------------------------------------------------- */}
            {/* MIDDLE COLUMN: LIVE BIDDING STAGE (4 cols / 40%)     */}
            {/* ---------------------------------------------------- */}
            <div className="lg:col-span-4 parchment-surface rounded-2xl p-3 flex flex-col relative overflow-hidden">
              {currentLot ? (
                <div className="space-y-2 flex flex-col relative z-10">
                  {/* 1. TOP MARQUEE SCOREBOARD WITH BULBS */}
                  <div className="relative pt-1.5 flex flex-col items-center">
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 px-4 py-0.5 royal-emerald-banner rounded-full text-[9px] font-black uppercase tracking-[0.2em] shadow-md">
                      CURRENT HIGHEST BID
                    </div>

                    {/* Marquee Red-Maroon Box with Warm Gold Bulbs */}
                    <div className="scoreboard-marquee w-full rounded-xl px-2.5 py-2 flex items-center justify-between relative shadow-xl">
                      <div className="flex flex-col justify-between h-14 py-0.5 shrink-0">
                        <div className="scoreboard-bulb" />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.3s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.6s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.9s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.2s' }} />
                      </div>

                      <div className="flex-1 flex flex-col items-center justify-center px-2">
                        <div className="flex items-center justify-center gap-2">
                          <svg viewBox="0 0 40 80" className="w-5 sm:w-6 h-9 sm:h-11 text-royal-antique fill-current shrink-0 opacity-90">
                            <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                            <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                            <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                            <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                            <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                          </svg>

                          <div className="text-3xl sm:text-4xl xl:text-[44px] font-black tracking-tight text-royal-softCream tabular-nums drop-shadow-[0_3px_10px_rgba(0,0,0,0.8)] leading-none">
                            ₹{(currentLot.currentBid || currentLot.basePrice).toLocaleString()}
                          </div>

                          <svg viewBox="0 0 40 80" className="w-5 sm:w-6 h-9 sm:h-11 text-royal-antique fill-current transform scale-x-[-1] shrink-0 opacity-90">
                            <path d="M35,75 C25,60 15,40 20,10 C22,7 26,9 24,12 C18,30 22,50 30,65 Z" />
                            <path d="M22,20 C10,22 5,15 10,8 C15,10 18,15 22,20 Z" />
                            <path d="M18,34 C6,34 2,27 8,20 C13,22 15,28 18,34 Z" />
                            <path d="M18,48 C6,46 3,39 9,33 C14,35 15,42 18,48 Z" />
                            <path d="M22,62 C11,58 9,51 15,46 C19,48 20,55 22,62 Z" />
                          </svg>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between h-14 py-0.5 shrink-0">
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.15s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.45s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '0.75s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.05s' }} />
                        <div className="scoreboard-bulb" style={{ animationDelay: '1.35s' }} />
                      </div>
                    </div>

                    {/* Winning Team Pill */}
                    <div className="mt-1.5">
                      {currentLot.highestBidderTeamName ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 bg-royal-emerald rounded-full border border-royal-gold shadow-md">
                          <Crown className="w-3 h-3 text-royal-antique fill-current" />
                          <TeamShield
                            abbreviation={highestBidderTeam?.abbreviation || 'WIN'}
                            name={highestBidderTeam?.name || currentLot.highestBidderTeamName || undefined}
                            color={highestBidderTeam?.color || currentLot.highestBidderTeamColor}
                            logoUrl={highestBidderTeam?.logoUrl || currentLot.highestBidderTeamLogo}
                            size="sm"
                            customSize={{ width: 18, height: 18 }}
                          />
                          <span className="text-xs font-bold text-royal-softCream">
                            {currentLot.highestBidderTeamName}
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2 px-3 py-0.5 bg-royal-softCream rounded-full border border-royal-borderGold">
                          <span className="text-[10px] text-admin-muted font-bold">
                            Opening Base Price • Awaiting First Bid
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. NEXT MIN BID | TIMER | INCREMENT */}
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 items-center bg-royal-softCream px-2 sm:px-3 py-1.5 rounded-xl border border-royal-borderGold/70 text-center">
                    <div className="flex flex-col items-center justify-center min-w-0">
                      <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-admin-muted block truncate max-w-full">
                        NEXT MINIMUM BID
                      </span>
                      <div className="text-sm sm:text-lg font-black text-royal-brown tabular-nums tracking-tight leading-tight mt-0.5">
                        ₹{snapshot.nextBidAmount.toLocaleString()}
                      </div>
                      <span className="text-[8px] text-admin-muted italic leading-none">
                        (or higher valid)
                      </span>
                    </div>

                    <div className="flex flex-col items-center justify-center shrink-0">
                      <div className="relative w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center">
                        <svg viewBox="0 0 60 60" className="w-full h-full transform -rotate-90 block">
                          <circle
                            cx="30"
                            cy="30"
                            r="24"
                            stroke="#E8D2A3"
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
                            strokeDashoffset={(2 * Math.PI * 24) - (Math.min(configuredCountdown, Math.max(0, countdown)) / configuredCountdown) * (2 * Math.PI * 24)}
                            strokeLinecap="round"
                            className={`transition-all duration-300 ${
                              snapshot.isPaused
                                ? 'text-amber-600'
                                : isTimeExpired || countdown <= 5
                                ? 'text-royal-red'
                                : 'text-royal-emerald'
                            }`}
                          />
                        </svg>
                        <div className="absolute flex flex-col items-center leading-none">
                          <span className={`text-sm sm:text-base font-black tabular-nums ${countdown <= 5 && !snapshot.isPaused ? 'text-royal-red animate-pulse' : 'text-royal-brown'}`}>
                            {snapshot.isPaused ? 'PAUSE' : `${countdown}s`}
                          </span>
                          <span className="text-[6.5px] font-black uppercase tracking-widest text-admin-muted mt-0.5">
                            REMAINING
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-center justify-center min-w-0">
                      <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-admin-muted block">
                        INCREMENT
                      </span>
                      <div className="text-sm sm:text-lg font-black text-royal-emerald tabular-nums tracking-tight leading-tight mt-0.5">
                        + ₹{(currentLot.currentBid > 0
                          ? Math.max(0, snapshot.nextBidAmount - currentLot.currentBid)
                          : snapshot.bidIncrement ?? DEFAULT_FIXED_BID_INCREMENT
                        ).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* 3. QUICK-TAP FRANCHISE PADDLES (Compact Responsive Grid) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] font-black uppercase tracking-wider text-royal-brown">
                        TAP FRANCHISE PADDLE ({teams.length})
                      </span>
                      {snapshot.nextLots?.[0] && (
                        <span className="text-[9px] font-bold text-admin-muted truncate max-w-[200px]">
                          Up Next: #{snapshot.nextLots[0].sequenceOrder} {snapshot.nextLots[0].playerName}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-5 gap-1.5">
                      {teams.map((t) => {
                        const isSelected = selectedTeamId === t.teamId;
                        const isLeading = currentLot?.highestBidderTeamId === t.teamId;
                        return (
                          <button
                            key={t.teamId}
                            type="button"
                            onClick={() => setSelectedTeamId(t.teamId)}
                            className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer active:scale-95 flex items-center justify-between gap-1 min-h-[36px] ${
                              isSelected
                                ? 'bg-gradient-to-b from-[#650F13] to-[#3B090D] text-[#FFF7E6] border-[#D99A27] shadow-md'
                                : 'bg-royal-softCream hover:bg-white text-royal-brown border-royal-borderGold/70'
                            }`}
                          >
                            <div className="flex items-center gap-1 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0 border border-white/50"
                                style={{ backgroundColor: t.color || '#8D1619' }}
                              />
                              <span className="text-[10px] font-black uppercase truncate">
                                {t.abbreviation}
                              </span>
                            </div>
                            <span className={`text-[9px] font-bold tabular-nums shrink-0 ${
                              isSelected ? 'text-[#F0C56C]' : isLeading ? 'text-[#075C4C]' : 'text-admin-muted'
                            }`}>
                              ₹{Math.round(Number(t.remainingPurse) / 1000)}k
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. BIDDING CONTROLS ROW */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                    <div className="space-y-0.5">
                      <label className="text-[9px] font-black uppercase tracking-wider text-royal-brown block">
                        BIDDING TEAM
                      </label>
                      <div className="flex items-center gap-2 bg-royal-softCream border border-royal-borderGold rounded-xl px-2.5 h-[38px]">
                        {selectedTeam && (
                          <TeamShield
                            abbreviation={selectedTeam.abbreviation}
                            name={selectedTeam.name}
                            color={selectedTeam.color}
                            logoUrl={selectedTeam.logoUrl}
                            size="sm"
                            customSize={{ width: 20, height: 20 }}
                          />
                        )}
                        <select
                          value={selectedTeamId || ''}
                          onChange={(e) => setSelectedTeamId(e.target.value)}
                          className="w-full bg-transparent text-xs font-bold text-royal-brown appearance-none cursor-pointer focus:outline-none pr-2 truncate"
                        >
                          {teams.map((t) => (
                            <option key={t.teamId} value={t.teamId} className="bg-royal-softCream text-royal-brown">
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-admin-muted shrink-0 pointer-events-none" />
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <label className="text-[9px] font-black uppercase tracking-wider text-royal-brown block">
                        CUSTOM BID (₹)
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-admin-muted">
                          ₹
                        </span>
                        <input
                          type="number"
                          value={customBidAmount}
                          onChange={(e) => setCustomBidAmount(e.target.value ? Number(e.target.value) : '')}
                          placeholder={`Next min: ₹${snapshot.nextBidAmount.toLocaleString()}`}
                          className="w-full bg-royal-softCream border border-royal-borderGold rounded-xl pl-6 pr-2.5 h-[38px] text-xs font-bold text-royal-brown placeholder-admin-muted/70 focus:outline-none focus:ring-2 focus:ring-royal-gold focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick Jump Increment Chips (Single Compact Row on Desktop/Tablet) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomBidAmount('');
                        setActiveBidIncrement(snapshot.bidIncrement ?? DEFAULT_FIXED_BID_INCREMENT);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all min-h-[32px] whitespace-nowrap truncate ${
                        !customBidAmount
                          ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]/60'
                          : 'bg-royal-softCream text-royal-brown border-royal-borderGold/70 hover:bg-white'
                      }`}
                    >
                      Min (₹{snapshot.nextBidAmount.toLocaleString()})
                    </button>
                    {[2000, 4000, 5000].map((jump) => {
                      const isActiveJump = Boolean(customBidAmount) && activeBidIncrement === jump;
                      return (
                        <button
                          key={jump}
                          type="button"
                          onClick={() => {
                            setActiveBidIncrement(jump);
                            const base = currentLot.currentBid > 0 ? currentLot.currentBid : currentLot.basePrice;
                            setCustomBidAmount(Math.max(snapshot.nextBidAmount, base + jump));
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all min-h-[32px] whitespace-nowrap ${
                            isActiveJump
                              ? 'bg-[#8D1619] text-[#FFF7E6] border-[#F0C56C]/60'
                              : 'bg-royal-softCream text-royal-brown border-royal-borderGold/70 hover:bg-white'
                          }`}
                        >
                          +₹{jump.toLocaleString()}
                        </button>
                      );
                    })}
                  </div>

                  {/* 5. FULL-WIDTH RAISE BID BUTTON */}
                  <button
                    onClick={() => {
                      if (selectedTeamId) handleRegisterPaddleBid(selectedTeamId, effectiveRaiseAmount);
                    }}
                    disabled={!selectedTeamId || isSubmitting || snapshot.isPaused}
                    className="w-full btn-royal-crimson py-2 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-lg min-h-[42px]"
                  >
                    <Gavel className="w-4 h-4 shrink-0 text-royal-antique" />
                    <span>
                      RAISE BID {selectedTeam ? `(${selectedTeam.abbreviation})` : ''} • ₹{effectiveRaiseAmount.toLocaleString()}
                    </span>
                  </button>

                  {/* 6. LIVE BID HISTORY TABLE */}
                  <div className="bg-royal-softCream rounded-xl border border-royal-borderGold/70 p-2 overflow-hidden">
                    <div className="flex items-center gap-1.5 mb-1 pb-1 border-b border-royal-borderGold/40">
                      <Radio className="w-3 h-3 text-royal-red animate-pulse" />
                      <span className="text-[9px] font-black uppercase tracking-wider text-royal-brown">
                        LIVE BID HISTORY
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-[8px] font-black uppercase tracking-wider text-admin-muted border-b border-royal-borderGold/40">
                            <th className="text-left py-0.5 px-1.5 font-black">#</th>
                            <th className="text-left py-0.5 px-1.5 font-black">TEAM</th>
                            <th className="text-left py-0.5 px-1.5 font-black">BID AMOUNT</th>
                            <th className="text-right py-0.5 px-1.5 font-black">TIME</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-royal-borderGold/25">
                          {currentLot.bidHistory.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-1.5 text-center text-admin-muted italic text-[11px]">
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
                                      ? 'bg-royal-gold/25 text-royal-brown font-bold'
                                      : 'text-royal-brown/85 hover:bg-royal-cream/60'
                                  }`}
                                >
                                  <td className="py-0.5 px-1.5 font-mono text-[10px] text-admin-muted">
                                    {currentLot.bidHistory.length - idx}
                                  </td>
                                  <td className="py-0.5 px-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <TeamShield
                                        abbreviation={bAbbr}
                                        name={b.teamName}
                                        color={bColor}
                                        logoUrl={
                                          teams.find((tm) => tm.teamId === b.teamId)?.logoUrl ||
                                          b.teamLogo ||
                                          null
                                        }
                                        size="sm"
                                        customSize={{ width: 18, height: 18 }}
                                      />
                                      <span className="truncate max-w-[120px] font-bold text-royal-brown text-[11px]">
                                        {b.teamName}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="py-0.5 px-1.5 font-black text-royal-emerald tabular-nums text-[11px]">
                                    ₹{b.bidAmount.toLocaleString()}
                                  </td>
                                  <td className="py-0.5 px-1.5 text-right font-mono text-[9px] text-admin-muted">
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
                <div className="flex flex-col items-center justify-center text-center p-5 min-h-[240px]">
                  <img
                    src="/images/auctionos-sold-emblem.png"
                    alt="AuctionOS Gavel"
                    className="w-20 h-20 object-contain mb-2 drop-shadow-md"
                  />
                  <div className="royal-emerald-banner px-6 py-2 rounded-2xl mb-3 shadow-md">
                    <h3 className="text-xl sm:text-2xl font-serif-royal italic font-bold text-royal-softCream tracking-wide">
                      Live Bidding Stage
                    </h3>
                  </div>
                  <p className="text-xs font-semibold text-admin-muted max-w-sm">
                    Connect multiple devices simultaneously. Spectators, team owners, and projectors update in real-time.
                  </p>
                  <button
                    onClick={handleStart}
                    className="mt-4 btn-royal-crimson px-7 py-2.5 rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current text-royal-antique" />
                    <span>START LIVE AUCTION</span>
                  </button>
                </div>
              )}
            </div>

            {/* ---------------------------------------------------- */}
            {/* RIGHT COLUMN: FRANCHISE TEAMS (3 cols / 30%)         */}
            {/* ---------------------------------------------------- */}
            <div className="lg:col-span-3 parchment-surface rounded-2xl p-3 flex flex-col">
              <div>
                <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-royal-borderGold/50">
                  <div className="px-2.5 py-0.5 bg-royal-maroon text-royal-softCream border border-royal-gold rounded-xl flex items-center gap-1.5 shadow-xs">
                    <Users className="w-3.5 h-3.5 text-royal-antique" />
                    <span className="font-black text-[10px] uppercase tracking-wider">
                      FRANCHISE TEAMS ({teams.length || 4})
                    </span>
                  </div>
                  <span className="text-[10px] text-admin-muted font-bold">
                    {snapshot?.categoryLabel?.toLowerCase() === 'men' ? 'Keys 1-9, 0 select · P +₹2k' : 'Select a franchise'}
                  </span>
                </div>

                {/* Team Cards Stacked */}
                <div className="space-y-1.5">
                  {teams.map((t, idx) => {
                    const isSelected = selectedTeamId === t.teamId;
                    const maxSquad = t.maxSquadLimit ?? snapshot?.maxSquadLimit ?? 0;
                    const squadPct = maxSquad > 0 ? Math.min(100, Math.round(((t.squadCount || 0) / maxSquad) * 100)) : 0;

                    return (
                      <div
                        key={t.teamId}
                        onClick={() => setSelectedTeamId(t.teamId)}
                        className={`p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                          isSelected
                            ? 'team-card-selected-red'
                            : 'bg-royal-softCream border-royal-borderGold/70 hover:border-royal-gold hover:bg-white'
                        }`}
                      >
                        {isSelected && (
                          <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-royal-red" />
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] font-mono font-bold text-admin-muted w-4 shrink-0">
                              [{snapshot?.categoryLabel?.toLowerCase() === 'men' && idx === 9 ? '0' : idx + 1}]
                            </span>

                            <TeamShield
                              abbreviation={t.abbreviation}
                              name={t.name}
                              color={t.color}
                              logoUrl={t.logoUrl}
                              size="sm"
                              className="shrink-0"
                            />

                            <div className="truncate min-w-0">
                              <h4 className="font-black text-xs text-royal-brown leading-tight uppercase truncate">
                                {t.name}
                              </h4>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-admin-muted font-semibold shrink-0">
                                  Squad: <strong className="text-royal-brown">{t.squadCount || 0}</strong>/{maxSquad}
                                </span>
                                <div className="w-16 h-1.5 bg-royal-parchment rounded-full overflow-hidden border border-royal-borderGold/40">
                                  <div
                                    className="h-full rounded-full transition-all duration-300"
                                    style={{
                                      width: `${squadPct}%`,
                                      backgroundColor: t.color || '#075C4C'
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[8px] uppercase font-black text-admin-muted block tracking-wider leading-none">
                              PURSE
                            </span>
                            <span className="text-xs font-black text-royal-emerald tabular-nums">
                              ₹{Number(t.remainingPurse).toLocaleString()}
                            </span>
                          </div>
                        </div>

                        <div className="mt-1.5 pt-1 border-t border-royal-borderGold/35 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewSquadTeam(t);
                              setSquadRoleFilter('ALL');
                            }}
                            className="flex-1 py-0.5 px-2 rounded-lg bg-royal-emerald hover:bg-royal-forest text-royal-softCream border border-royal-gold/70 text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer"
                            title={`View ${t.name} purchased squad`}
                          >
                            <Users className="w-2.5 h-2.5 text-royal-antique" />
                            <span>VIEW SQUAD</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowPlayersModal(true);
                            }}
                            className="flex-1 py-0.5 px-2 rounded-lg bg-royal-cream hover:bg-white text-royal-brown border border-royal-borderGold hover:border-royal-red text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-all cursor-pointer"
                            title="Browse all tournament players directory"
                          >
                            <User className="w-2.5 h-2.5 text-royal-red" />
                            <span>VIEW PLAYERS</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Summary Bar */}
              <div className="mt-2 pt-2 border-t border-royal-borderGold/50 flex items-center justify-between text-xs font-bold text-admin-muted">
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-royal-brown" />
                  <span>Remaining Lots: <strong className="text-royal-brown">{snapshot?.nextLots?.length ?? 7}</strong></span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Gavel className="w-3.5 h-3.5 text-royal-red" />
                  <span>Sold: <strong className="text-royal-brown">{snapshot?.recentSoldLots?.length ?? 0}</strong></span>
                </div>
              </div>
            </div>
          </div>
        </main>

        {/* ======================================================== */}
        {/* LIVE TEAM PURSE & SPARE MONITOR                          */}
        {/* ======================================================== */}
        {activeTab === 'LIVE' && snapshot?.teams && snapshot.teams.length > 0 && (
          <div className="mt-2.5">
            <TeamPurseMonitor
              teams={snapshot.teams}
              currentBidderTeamId={snapshot.currentLot?.highestBidderTeamId}
              candidateBidAmount={
                customBidAmount && Number(customBidAmount) > 0
                  ? Number(customBidAmount)
                  : snapshot.nextBidAmount || 0
              }
              isLiveLotActive={Boolean(snapshot.currentLot)}
              bidRejectionError={bidRejectionError}
              onDismissBidRejection={() => setBidRejectionError(null)}
            />
          </div>
        )}

        {/* ======================================================== */}
        {/* SHARED LIVE TOURNAMENT CHAT DRAWER + REACTIONS           */}
        {/* ======================================================== */}
        {snapshot?.tournamentId && (
          <section className="mt-2.5 space-y-2">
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
        <section className="mt-3.5 mb-2 flex flex-col items-center">
          <div className="flex items-center justify-center gap-3 mb-2">
            <span className="text-royal-antique font-black tracking-widest text-sm">◆</span>
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-[0.25em] text-royal-cream">
              OUR SPONSORS
            </h3>
            <span className="text-royal-antique font-black tracking-widest text-sm">◆</span>
          </div>

          <div className="parchment-surface w-full rounded-2xl relative overflow-hidden flex items-center justify-between px-6 sm:px-12 py-3 shadow-xl">
            {/* Sponsor 1 */}
            <div className="flex-1 flex items-center justify-center relative z-10 py-1">
              <img
                src="/images/gokul/gokul_optics.png"
                alt="GOKUL OPTICS - A vision ahead"
                className="h-12 sm:h-16 w-auto object-contain max-w-[260px] drop-shadow-sm hover:scale-105 transition-transform"
              />
            </div>

            <div className="h-12 w-px bg-royal-borderGold/40 relative z-10 mx-4" />

            {/* Sponsor 2 */}
            <div className="flex-1 flex items-center justify-center relative z-10 py-1">
              <img
                src="/images/gokul/gokul_bags.png"
                alt="GOKUL BAGS - Miles ahead"
                className="h-12 sm:h-16 w-auto object-contain max-w-[260px] drop-shadow-sm hover:scale-105 transition-transform"
              />
            </div>
          </div>
        </section>
        </>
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
                <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-4 shadow-xl space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Shuffle className="w-4 h-4 text-[#B51E22]" />
                        <h3 className="text-sm font-black uppercase tracking-wider text-[#452016] font-display">
                          Category Player Randomization
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            isLocked
                              ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]/50'
                              : 'bg-[#D99A27]/25 text-[#6E3B1F] border-[#B77B28]'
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
                      <p className="text-[11px] text-[#6E3B1F] mt-1">
                        Fisher-Yates unbiased shuffle strictly within each category. Category boundaries never mix and lock once the auction starts.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowSequenceDrawer((v) => !v)}
                        className="px-3 py-2 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/60 border border-[#B77B28] text-xs font-black text-[#452016] uppercase cursor-pointer"
                      >
                        {showSequenceDrawer ? 'Hide Sequence' : 'Preview Sequence'}
                      </button>
                      <button
                        type="button"
                        disabled={isLocked || sequenceBusy}
                        onClick={() => handleRandomizeSequence(false)}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-black text-[#FFF7E6] uppercase flex items-center gap-1.5 cursor-pointer shadow"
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
                          className="px-3.5 py-2 rounded-xl bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/40 disabled:opacity-40 text-xs font-black text-[#FFF7E6] uppercase flex items-center gap-1.5 cursor-pointer shadow"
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
                          ? 'bg-[#075C4C]/15 border-[#075C4C]/40 text-[#075C4C]'
                          : 'bg-[#B51E22]/15 border-[#B51E22]/40 text-[#8D1619]'
                      }`}
                    >
                      {sequenceMsg.text}
                    </div>
                  )}

                  {showSequenceDrawer && sequencePreview?.categories && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-[#B77B28]/30">
                      {sequencePreview.categories.map((cat: any) => (
                        <div
                          key={cat.category}
                          className="p-3 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/45 space-y-2 shadow-inner"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black uppercase text-[#8D1619] truncate">
                              {cat.category}
                            </span>
                            <span className="text-[10px] font-bold text-[#6E3B1F] tabular-nums shrink-0">
                              {(cat.lots || []).filter((l: any) => l.status === 'QUEUED').length} queued · {cat.count ?? (cat.lots || []).length} total
                            </span>
                          </div>
                          <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                            {(cat.lots || []).map((lp: any) => (
                              <div
                                key={lp.lotId}
                                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/25"
                              >
                                <span className="text-[#452016] font-semibold truncate">
                                  <strong className="text-[#8D1619] tabular-nums mr-1.5">
                                    #{lp.sequenceOrder}
                                  </strong>
                                  {lp.fullName}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[9px] font-black uppercase text-[#075C4C]">
                                    {lp.status}
                                  </span>
                                  {(lp.status === 'QUEUED' || lp.status === 'UNSOLD') && (
                                    <button
                                      type="button"
                                      disabled={callingLotId === lp.lotId}
                                      onClick={() => handleCallSpecificLot(lp.lotId)}
                                      className="px-2 py-0.5 rounded bg-[#8D1619] hover:bg-[#B51E22] text-[#FFF7E6] text-[9px] font-black uppercase cursor-pointer disabled:opacity-50"
                                    >
                                      {callingLotId === lp.lotId ? '...' : lp.status === 'UNSOLD' ? 'Re-Auction' : 'Call'}
                                    </button>
                                  )}
                                </div>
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
            <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#8F5312] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search #001, player name or city..."
                  className="w-full pl-9 pr-8 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-semibold text-[#452016] placeholder-[#8F5312]/60 focus:outline-none focus:ring-2 focus:ring-[#D99A27]"
                />
                {playerSearch && (
                  <button onClick={() => setPlayerSearch('')} className="absolute right-2.5 top-2.5 text-[#8F5312] hover:text-[#452016] cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={playerRoleFilter}
                onChange={(e) => setPlayerRoleFilter(e.target.value)}
                className="px-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-bold text-[#452016] focus:outline-none focus:ring-2 focus:ring-[#D99A27] cursor-pointer"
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
                className="px-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-bold text-[#452016] focus:outline-none focus:ring-2 focus:ring-[#D99A27] cursor-pointer"
              >
                <option value="ALL">All Categories</option>
                {consoleCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex items-center flex-wrap bg-[#F4D79D]/60 p-0.5 rounded-xl border border-[#B77B28]/60 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('ALL')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'ALL' ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  All ({allPlayersList.length - consoleInactiveCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('AVAILABLE')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'AVAILABLE' ? 'bg-[#8D1619] text-[#FFF7E6] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  In Pool
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('SOLD')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'SOLD' ? 'bg-[#075C4C] text-[#FFF7E6] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Sold ({soldCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('UNSOLD')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'UNSOLD' ? 'bg-amber-600 text-[#FFF7E6] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Unsold ({unsoldCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('MARQUEE')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'MARQUEE' ? 'bg-[#D99A27] text-[#3B090D] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                  }`}
                >
                  Marquee ({marqueeCount})
                </button>
                {consoleInactiveCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setPlayerStatusFilter('INACTIVE')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      playerStatusFilter === 'INACTIVE' ? 'bg-[#B51E22] text-[#FFF7E6] shadow-xs' : 'text-[#6E3B1F] hover:text-[#452016]'
                    }`}
                  >
                    Inactive ({consoleInactiveCount})
                  </button>
                )}
              </div>

              {unsoldCount > 0 && (
                <button
                  type="button"
                  disabled={!snapshot?.canStartUnsoldRound || startingUnsoldRound}
                  onClick={handleStartUnsoldRound}
                  title={
                    snapshot?.canStartUnsoldRound
                      ? 'Re-queue all unsold players for the controlled Unsold Round'
                      : `Complete remaining ${snapshot?.queuedCount || 0} queued players first before starting Unsold Round`
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-45 disabled:cursor-not-allowed text-[#FFF7E6] border border-[#F0C56C]/60 font-black text-xs uppercase tracking-wider shadow-md cursor-pointer transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {startingUnsoldRound
                      ? 'Starting Unsold Round...'
                      : snapshot?.canStartUnsoldRound
                      ? `Start Unsold Round (${snapshot?.unsoldCount ?? unsoldCount})`
                      : `Unsold Waiting (${snapshot?.queuedCount ?? 0} Left)`}
                  </span>
                </button>
              )}

              <select
                value={playerSortBy}
                onChange={(e) => setPlayerSortBy(e.target.value as any)}
                className="px-3 py-2 bg-[#FFFDF7] border border-[#B77B28]/60 rounded-xl text-xs font-bold text-[#452016] focus:outline-none focus:ring-2 focus:ring-[#D99A27] cursor-pointer"
              >
                <option value="NUMBER">Sort: Number (#001)</option>
                <option value="NAME">Sort: Name (A-Z)</option>
                <option value="PRICE_HIGH">Base Price: High to Low</option>
                <option value="PRICE_LOW">Base Price: Low to High</option>
              </select>

              <button
                type="button"
                onClick={openConsoleAddPlayer}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#F0C56C] to-[#D99A27] hover:brightness-105 text-[#452016] border border-[#8F5312] font-black text-xs uppercase tracking-wider shadow-md cursor-pointer transition-all"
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
                    className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3 shadow-lg parchment-surface ${
                      isInactive
                        ? 'border-[#B51E22]/50 opacity-80'
                        : isSold
                        ? 'border-[#075C4C]/70'
                        : 'border-[#B77B28] hover:border-[#8D1619]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        {p.photoUrl ? (
                          <ResponsivePlayerImage imageId={p.id} src={p.photoUrl} alt={p.fullName} fallbackText={p.fullName} className="h-14 w-14 shrink-0 rounded-2xl border-2 border-[#B77B28] shadow-xs" />
                        ) : (
                          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#650F13] to-[#8D1619] text-[#F0C56C] font-black text-xl flex items-center justify-center shrink-0 border-2 border-[#B77B28]">
                            {p.fullName?.charAt(0) || 'P'}
                          </div>
                        )}

                        <div className="truncate">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            {p.playerNumber && p.playerNumber > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-[#D99A27] text-[#452016] text-[9px] font-black uppercase border border-[#8F5312]/40">
                                PLAYER {formatPlayerNumber(p.playerNumber)}
                              </span>
                            ) : null}
                            {isInactive && (
                              <span className="px-1.5 py-0.5 rounded bg-[#B51E22]/15 text-[#8D1619] text-[9px] font-black uppercase border border-[#B51E22]/30">
                                INACTIVE
                              </span>
                            )}
                          </div>
                          <h4 className="font-black text-sm text-[#452016] tracking-tight leading-tight uppercase truncate">
                            {p.fullName}
                          </h4>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="bg-[#B51E22] text-[#FFF7E6] text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                              {String(p.role).replace(/_/g, ' ')}
                            </span>
                            <span className="text-[9px] text-[#6E3B1F] font-bold px-2 py-0.5 rounded-full bg-[#F4D79D]/70 border border-[#B77B28]/50">
                              {p.playerCategory || 'Regular'}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#6E3B1F] mt-1 block">
                            Base: <strong className="text-[#452016]">₹{Number(p.basePrice).toLocaleString()}</strong>
                            {p.city && ` • ${p.city}`}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {isSold ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40">
                              <CheckCircle className="w-3 h-3 text-[#F0C56C]" />
                              <span>SOLD</span>
                            </span>
                            <span className="text-xs font-black text-[#452016] block uppercase">
                              {purchase.team?.name || 'Franchise'}
                            </span>
                            <span className="text-xs font-bold text-[#075C4C] block tabular-nums">
                              ₹{Number(purchase.purchasePrice).toLocaleString()}
                            </span>
                          </div>
                        ) : p.lots?.[0]?.status === 'UNSOLD' || p.allocationStatus === 'UNSOLD' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-amber-100 text-amber-950 border border-amber-500">
                            <XCircle className="w-3 h-3 text-amber-700" />
                            <span>UNSOLD</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-[#FFFDF7] text-[#8D1619] border border-[#B77B28]">
                            <Layers className="w-3 h-3 text-[#B77B28]" />
                            <span>IN POOL</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#B77B28]/25 flex-wrap">
                      {(() => {
                        const lot = p.lots?.[0];
                        if (!isSold && !isInactive && lot && lot.auctionId === auctionId && (lot.status === 'QUEUED' || lot.status === 'UNSOLD')) {
                          return (
                            <button
                              type="button"
                              disabled={callingLotId === lot.id}
                              onClick={() => handleCallSpecificLot(lot.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#075C4C] hover:bg-[#096E5B] border border-[#F0C56C]/40 text-[10px] font-black text-[#FFF7E6] cursor-pointer mr-auto disabled:opacity-50"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{callingLotId === lot.id ? 'Calling...' : lot.status === 'UNSOLD' ? 'Re-Auction' : 'Call to Stage'}</span>
                            </button>
                          );
                        }
                        return null;
                      })()}
                      <button
                        type="button"
                        onClick={() => openConsoleEditPlayer(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFDF7] hover:bg-[#F4D79D]/60 border border-[#B77B28] text-[10px] font-bold text-[#452016] cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3 text-[#8D1619]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConsoleDeactivateToggle(p)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                          isInactive
                            ? 'bg-[#075C4C]/15 border-[#075C4C]/50 text-[#075C4C]'
                            : 'bg-[#D99A27]/20 border-[#B77B28] text-[#6E3B1F]'
                        }`}
                      >
                        {isInactive ? <RotateCcw className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                        <span>{isInactive ? 'Reactivate' : 'Deactivate'}</span>
                      </button>
                      {!isSold && (
                        <button
                          type="button"
                          onClick={() => handleConsoleDeletePlayer(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B51E22]/10 hover:bg-[#B51E22]/20 border border-[#B51E22]/40 text-[10px] font-bold text-[#8D1619] cursor-pointer"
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
                const maxSquad = t.maxSquadLimit ?? snapshot?.maxSquadLimit ?? 0;
                const squadPct = maxSquad > 0 ? Math.min(100, Math.round(((t.squadCount || 0) / maxSquad) * 100)) : 0;
                const fullTeam = (tournamentTeamsData || []).find((tm: any) => tm.id === t.teamId || tm.name === t.name);
                const purchases = fullTeam?.purchases || [];

                return (
                  <div
                    key={t.teamId}
                    className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl flex flex-col justify-between"
                  >
                    <div>
                      {/* Team Header */}
                      <div className="flex items-center justify-between pb-3 border-b border-[#B77B28]/30">
                        <div className="flex items-center gap-3">
                          <TeamShield
                            abbreviation={t.abbreviation}
                            name={t.name}
                            color={t.color}
                            logoUrl={t.logoUrl}
                            size="lg"
                            className="shrink-0"
                          />
                          <div>
                            <h3 className="font-black text-lg text-[#452016] uppercase leading-tight font-display">
                              {t.name}
                            </h3>
                            <span className="text-xs font-mono font-bold text-[#8D1619]">
                              {t.abbreviation} • Franchise #{idx + 1}
                              {(t.ownerName || fullTeam?.ownerName)
                                ? ` • Owner: ${t.ownerName || fullTeam?.ownerName}`
                                : ''}
                            </span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-[9px] uppercase font-black text-[#6E3B1F] block tracking-wider">REMAINING PURSE</span>
                          <span className="text-xl sm:text-2xl font-black text-[#075C4C] tabular-nums">
                            ₹{Number(t.remainingPurse).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Squad Progress Bar */}
                      <div className="my-4">
                        <div className="flex items-center justify-between text-xs font-bold text-[#6E3B1F] mb-1.5">
                          <span>
                            Squad Slots: <strong className="text-[#452016]">{t.squadCount ?? ((fullTeam?.retainedPlayers?.length || 0) + purchases.length)}</strong> / {maxSquad}
                            {(fullTeam?.retainedPlayers?.length || t.retainedCount || 0) > 0 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#D99A27] text-[#3B090D] text-[9px] font-black uppercase">
                                {fullTeam?.retainedPlayers?.length ?? t.retainedCount} Retained
                              </span>
                            )}
                          </span>
                          <span className="text-[#8D1619]">{squadPct}% Filled</span>
                        </div>
                        <div className="w-full h-2.5 bg-[#EBD29D] rounded-full overflow-hidden border border-[#B77B28]/50">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${squadPct}%`,
                              backgroundColor: t.color || '#075C4C'
                            }}
                          />
                        </div>
                      </div>

                      {/* Retained + Acquired Players Summary */}
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {Array.isArray(fullTeam?.retainedPlayers) && fullTeam.retainedPlayers.length > 0 && (
                          <div className="space-y-1.5 pb-1.5 border-b border-[#B77B28]/30">
                            <span className="text-[10px] uppercase font-black text-[#8D1619] tracking-wider block">
                              RETAINED ({fullTeam.retainedPlayers.length})
                            </span>
                            {fullTeam.retainedPlayers.map((ret: any) => {
                              const playerInfo = resolveSquadPlayerDetails(
                                ret,
                                fullTeam.categoryLabel || snapshot?.categoryLabel
                              );
                              return (
                                <div
                                  key={ret.id || playerInfo.id}
                                  className="p-2 bg-[#F4D79D]/35 rounded-xl border border-[#D99A27] flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <span className="px-1.5 py-0.5 rounded bg-[#D99A27] text-[#3B090D] text-[8px] font-black uppercase shrink-0">
                                      {playerInfo.acquisitionBadgeLabel}
                                    </span>
                                    <span className="font-bold text-[#452016] uppercase truncate">
                                      {playerInfo.name}
                                    </span>
                                  </div>
                                  <span className="font-black text-[#8D1619] tabular-nums shrink-0">
                                    ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <span className="text-[10px] uppercase font-black text-[#6E3B1F] tracking-wider block">
                          ACQUIRED ROSTER ({purchases.length})
                        </span>
                        {purchases.length === 0 ? (
                          <p className="text-xs text-[#8F5312] italic py-2">No auction acquisitions yet.</p>
                        ) : (
                          purchases.map((purchase: any) => {
                            const p = purchase.player || purchase;
                            return (
                              <div
                                key={purchase.id || p.id}
                                className="p-2 bg-[#FFFDF7] rounded-xl border border-[#B77B28]/40 flex items-center justify-between text-xs"
                              >
                                <span className="font-bold text-[#452016] uppercase">{p.fullName}</span>
                                <span className="font-black text-[#075C4C] tabular-nums">
                                  ₹{Number(purchase.purchasePrice || p.purchasePrice).toLocaleString()}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#B77B28]/30 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setViewSquadTeam(t);
                          setSquadRoleFilter('ALL');
                        }}
                        className="px-4 py-1.5 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 text-[#FFF7E6] rounded-xl text-xs font-black uppercase tracking-wider hover:brightness-110 transition-all cursor-pointer shadow"
                      >
                        Inspect Full Squad Roster
                      </button>
                      <span className="text-[11px] text-[#6E3B1F] font-mono">
                        Initial: ₹{Number(fullTeam?.initialPurse || 50000).toLocaleString()}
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
            {(snapshot as any)?.tournamentId ? (
              <HostOwnerOnboardingPanel tournamentId={(snapshot as any).tournamentId} />
            ) : (
              <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-8 text-center text-xs font-bold text-[#6E3B1F]">
                Loading tournament owner workspace...
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 5: AUCTION HISTORY LEDGER                           */}
        {/* ======================================================== */}
        {activeTab === 'HISTORY' && (
          <div className="space-y-4 animate-fade-in my-3">
            <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-5 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#B77B28]/30">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-[#B51E22]" />
                  <h3 className="font-black text-base text-[#452016] tracking-wide uppercase font-display">
                    CHRONOLOGICAL AUCTION LEDGER ({soldCount} TRANSACTIONS)
                  </h3>
                </div>
                <span className="text-xs text-[#6E3B1F] font-mono">
                  All transactions audited and synchronized via PostgreSQL ledger
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-[10px] font-black uppercase tracking-wider text-[#FFF7E6] bg-[#560D12]">
                      <th className="text-left py-2.5 px-3 rounded-tl-lg">#</th>
                      <th className="text-left py-2.5 px-3">PLAYER</th>
                      <th className="text-left py-2.5 px-3">ROLE</th>
                      <th className="text-left py-2.5 px-3">WINNING FRANCHISE</th>
                      <th className="text-left py-2.5 px-3">HAMMER PRICE</th>
                      <th className="text-right py-2.5 px-3 rounded-tr-lg">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#B77B28]/25">
                    {snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
                      snapshot.recentSoldLots.map((s, idx) => {
                        const tMatch = teams.find((t) => t.teamId === s.teamId || t.name === s.teamName);
                        return (
                          <tr key={s.lotId || idx} className="hover:bg-[#FFFDF7] transition-colors">
                            <td className="py-3 px-3 font-mono text-[#6E3B1F]">#{idx + 1}</td>
                            <td className="py-3 px-3 font-black text-[#452016] uppercase text-sm">{s.playerName}</td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-[#B51E22] text-[#FFF7E6]">
                                {String(s.playerRole).replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <TeamShield
                                  abbreviation={tMatch?.abbreviation || 'WIN'}
                                  name={s.teamName}
                                  color={tMatch?.color}
                                  logoUrl={s.teamLogo || tMatch?.logoUrl || null}
                                  size="sm"
                                  className="shrink-0"
                                />
                                <span className="font-bold text-[#452016]">{s.teamName}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 font-black text-[#075C4C] tabular-nums text-sm">
                              ₹{Number(s.soldPrice).toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openUndoModal({
                                    lotId: s.lotId,
                                    summary: `Sale of ${s.playerName} to ${s.teamName} (₹${Number(s.soldPrice).toLocaleString()})`
                                  })
                                }
                                className="px-3 py-1 bg-[#B51E22]/15 hover:bg-[#B51E22] text-[#8D1619] hover:text-[#FFF7E6] border border-[#B51E22]/40 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                              >
                                Undo Sale
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-[#6E3B1F] italic text-xs">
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
        {/* TAB 5B: MYSTERY MARQUEE PLAYER DRAFT                     */}
        {/* ======================================================== */}
        {activeTab === 'MARQUEE' && snapshot?.tournamentId && (
          <div className="my-3">
            <MarqueeHostStudio tournamentId={snapshot.tournamentId} />
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 6: SOLD POSTERS MANAGEMENT                          */}
        {/* ======================================================== */}
        {activeTab === 'POSTERS' && (
          <div className="space-y-5 animate-fade-in my-3">
            <div className="parchment-surface border-2 border-[#B77B28] rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-black text-base text-[#452016] uppercase flex items-center gap-2 font-display">
                  <ImageIcon className="w-5 h-5 text-[#B51E22]" />
                  <span>OFFICIAL SOLD POSTERS MANAGEMENT &amp; EXPORT</span>
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-0.5">
                  High-resolution social media graphics generated automatically upon hammer drop. Ready for 1-click PNG or Batch ZIP download.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/60 text-[#8D1619] border border-[#B77B28]/60 text-xs font-black uppercase tracking-wider transition-colors"
                  title="Open Official Sold Poster Canva Design"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Canva Template ({OFFICIAL_CANVA_TEMPLATES.REGULAR_SOLD_POSTER.canvaDesignId})</span>
                </a>
                <a
                  href={OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="edit-marquee-canva-link"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFDF7] hover:bg-[#F4D79D]/60 text-[#6E3B1F] border border-[#B77B28]/60 text-xs font-black uppercase tracking-wider transition-colors"
                  title={`Open Official Marquee Player Card Canva Design (${OFFICIAL_CANVA_TEMPLATES.MARQUEE_PLAYER_CARD.canvaDesignId})`}
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#D99A27]" />
                  <span>Edit Marquee Player Card in Canva</span>
                </a>
                <span className="px-3 py-1 rounded-full text-xs font-black bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/50">
                  {auctionPosters.filter((p: any) => p.posterStatus === 'READY').length} / {hostPosterEntries.length} Posters Ready
                </span>
                {hostPosterEntries.length > 0 && (
                  <button
                    type="button"
                    disabled={hostZipBusy}
                    onClick={handleDownloadHostPostersZip}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#C92328] to-[#8D1619] hover:brightness-110 disabled:opacity-50 text-[#FFF7E6] border border-[#F0C56C]/60 text-xs font-black uppercase tracking-wider cursor-pointer shadow-md"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {hostZipBusy && hostZipProgress
                        ? `Zipping ${hostZipProgress.done}/${hostZipProgress.total}...`
                        : `Download All (${hostPosterEntries.length}) as ZIP`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {hostZipError && (
              <div className="rounded-xl bg-rose-950/90 border border-rose-500/70 px-4 py-2.5 text-xs font-semibold text-rose-100">
                {hostZipError}
              </div>
            )}

            {posterRetryFeedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
                  posterRetryFeedback.type === 'ok'
                    ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-100'
                    : 'bg-rose-950/90 border-rose-500/70 text-rose-100'
                }`}
              >
                {posterRetryFeedback.text}
              </div>
            )}

            {auctionPosters.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {auctionPosters.map((p: any) => {
                  const tMatch = teams.find(
                    (t) => t.teamId === p.winningTeamId || t.name === p.winningTeamName
                  );
                  const resolvedTeamLogoUrl =
                    resolveFranchiseLogoUrl(p.winningTeamLogoUrl, p.winningTeamId) ||
                    tMatch?.logoUrl ||
                    null;

                  return (
                    <div key={p.purchaseId} className="space-y-2">
                      <div className="flex items-center justify-between px-3 py-1.5 rounded-xl parchment-surface border border-[#B77B28] text-[11px]">
                        <span className="font-bold text-[#452016]">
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
                                ? 'bg-[#075C4C] text-[#FFF7E6]'
                                : p.posterStatus === 'FAILED'
                                  ? 'bg-[#B51E22] text-[#FFF7E6]'
                                  : 'bg-[#D99A27] text-[#452016]'
                            }`}
                          >
                            {p.posterStatus}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRetryPoster(p.purchaseId)}
                            disabled={retryingPosterId === p.purchaseId}
                            className="px-2.5 py-0.5 rounded-lg bg-[#8D1619] hover:bg-[#B51E22] text-[#FFF7E6] font-bold text-[10px] cursor-pointer disabled:opacity-50"
                          >
                            {retryingPosterId === p.purchaseId ? 'Rendering...' : 'Render / Retry'}
                          </button>
                        </div>
                      </div>
                      {p.posterError && p.posterStatus === 'FAILED' && (
                        <div className="px-3 py-1.5 rounded-xl bg-rose-950/90 border border-rose-500/60 text-[11px] text-rose-100">
                          {p.posterError}
                        </div>
                      )}
                      <SoldPoster
                        data={{
                          playerId: p.playerId,
                          purchaseId: p.purchaseId,
                          playerName: p.playerName,
                          playerRole: p.playerRole,
                          playerCategory: p.playerCategory,
                          acquisitionType: p.acquisitionType || 'AUCTION',
                          posterTemplateRef: p.posterTemplateRef || null,
                          playerPhotoUrl: p.playerPhotoUrl,
                          winningTeamId: p.winningTeamId,
                          winningTeamName: p.winningTeamName,
                          winningTeamAbbr: p.winningTeamAbbr,
                          winningTeamColor: p.winningTeamColor,
                          winningTeamLogoUrl: resolvedTeamLogoUrl,
                          finalPrice: p.finalPrice,
                          lotNumber: p.lotNumber,
                          posterUrl: p.posterUrl,
                          tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ) : snapshot?.recentSoldLots && snapshot.recentSoldLots.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {snapshot.recentSoldLots.map((s, idx) => {
                  const tMatch = teams.find((t) => t.teamId === s.teamId || t.name === s.teamName);
                  return (
                    <SoldPoster
                      key={s.purchaseId || s.lotId || s.playerId}
                      data={{
                        playerId: s.playerId,
                        purchaseId: s.purchaseId,
                        playerName: s.playerName,
                        playerRole: s.playerRole,
                        playerPhotoUrl: s.playerPhoto,
                        winningTeamId: s.teamId,
                        winningTeamName: s.teamName,
                        winningTeamAbbr: s.teamAbbr || tMatch?.abbreviation || 'WIN',
                        winningTeamColor: s.teamColor || tMatch?.color,
                        winningTeamLogoUrl: s.teamLogo || tMatch?.logoUrl || null,
                        finalPrice: s.soldPrice,
                        lotNumber: s.lotNumber || idx + 1,
                        tournamentName: snapshot?.tournamentName || 'GOKUL CUP 2027'
                      }}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="py-16 text-center parchment-surface rounded-3xl border-2 border-dashed border-[#B77B28]">
                <ImageIcon className="w-14 h-14 mx-auto text-[#B77B28] mb-3" />
                <h4 className="text-base font-black text-[#452016] font-display uppercase">No Sold Posters Yet</h4>
                <p className="text-xs text-[#6E3B1F] max-w-sm mx-auto mt-1">
                  Once a cricketer is marked SOLD in the live arena, high-resolution broadcast posters are instantly generated here for download.
                </p>
                <button
                  onClick={() => setActiveTab('LIVE')}
                  className="mt-4 px-5 py-2 bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/60 text-[#FFF7E6] rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer shadow-lg"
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
            <div className="parchment-surface border-2 border-[#B77B28] rounded-3xl p-6 shadow-2xl space-y-5">
              <div className="pb-3 border-b border-[#B77B28]/30">
                <h3 className="font-black text-lg text-[#452016] uppercase flex items-center gap-2 font-display">
                  <Settings className="w-5 h-5 text-[#B51E22]" />
                  <span>AUCTION CONTROL CONFIGURATION</span>
                </h3>
                <p className="text-xs text-[#6E3B1F] mt-0.5">
                  Fine-tune auction countdown intervals, sound alerts, and bidding modes.
                </p>
              </div>

              <div className="space-y-4">
                {/* Independent Chat & Reactions Controls */}
                <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 space-y-3 shadow-inner">
                  <div>
                    <span className="text-xs font-black uppercase text-[#452016] flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#075C4C]" />
                      <span>Chat &amp; Reactions Controls</span>
                    </span>
                    <p className="text-xs text-[#6E3B1F] mt-0.5">
                      Independently enable or disable shared live chat and animated stadium reactions for Owners &amp; Audience in real time.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-black uppercase text-[#452016] block">
                          Shared Live Chat
                        </span>
                        <span className="text-[11px] text-[#6E3B1F]">
                          {roomChatEnabled ? 'Messages enabled for all participants' : 'Chat disabled (Host announcements remain active)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={controlsBusy === 'chat'}
                        onClick={() => handleToggleRoomControl('isChatEnabled')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                          roomChatEnabled
                            ? 'bg-[#075C4C] hover:bg-[#096E5B] text-[#FFF7E6]'
                            : 'bg-[#B51E22] hover:bg-[#8D1619] text-[#FFF7E6]'
                        }`}
                      >
                        {controlsBusy === 'chat' ? 'Saving...' : roomChatEnabled ? 'Chat Enabled' : 'Chat Disabled'}
                      </button>
                    </div>

                    <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/45 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-black uppercase text-[#452016] block">
                          Animated Reactions
                        </span>
                        <span className="text-[11px] text-[#6E3B1F]">
                          {roomReactionsEnabled ? '24 Stickers & floating reactions active' : 'Reactions disabled across room'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={controlsBusy === 'reactions'}
                        onClick={() => handleToggleRoomControl('isReactionsEnabled')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shrink-0 ${
                          roomReactionsEnabled
                            ? 'bg-[#D99A27] hover:brightness-105 text-[#452016]'
                            : 'bg-[#B51E22] hover:bg-[#8D1619] text-[#FFF7E6]'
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

                {settingsNotice && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
                      settingsNotice.type === 'success'
                        ? 'bg-[#075C4C]/12 border-[#075C4C]/40 text-[#075C4C]'
                        : 'bg-[#B51E22]/12 border-[#B51E22]/40 text-[#8D1619]'
                    }`}
                  >
                    <span>{settingsNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setSettingsNotice(null)}
                      className="text-[10px] font-black uppercase opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 space-y-3">
                  <div>
                    <span className="text-xs font-black uppercase text-[#452016] block">
                      PURSE RESERVE &amp; SQUAD LIMITS
                    </span>
                    <p className="text-xs text-[#6E3B1F] mt-0.5">
                      Configure Maximum Squad Size and Minimum Base Price per slot used to calculate On Hold and Maximum Bid in real time.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F] block mb-1">
                        Maximum Squad Size
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={ruleMaxSquadInput}
                        onChange={(e) => setRuleMaxSquadInput(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 rounded-xl border border-[#B77B28]/60 bg-white text-xs font-bold text-[#452016]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F] block mb-1">
                        Minimum Base Price (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={ruleMinBaseInput}
                        onChange={(e) => setRuleMinBaseInput(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2 rounded-xl border border-[#B77B28]/60 bg-white text-xs font-bold text-[#452016]"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingAuctionSettings}
                      onClick={() =>
                        handleUpdateAuctionSettings({
                          maxSquadLimit: ruleMaxSquadInput,
                          minBasePrice: ruleMinBaseInput
                        })
                      }
                      className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#075C4C] hover:bg-[#096E5B] text-[#FFF7E6] border border-[#F0C56C]/50 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {savingAuctionSettings ? 'Saving...' : 'Save Purse Rules'}
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50">
                  <span className="text-xs font-black uppercase text-[#452016] block mb-1">AUCTION MODE</span>
                  <p className="text-xs text-[#6E3B1F] mb-3">Controls paddle mechanics and online synchronized bidding.</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { value: 'HYBRID' as const, label: 'HYBRID MODE (RECOMMENDED)' },
                      { value: 'ONLINE' as const, label: 'ONLINE ONLY' },
                      { value: 'OFFLINE' as const, label: 'OFFLINE PADDLE' }
                    ].map((opt) => {
                      const active = (snapshot?.mode || 'HYBRID') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={savingAuctionSettings}
                          onClick={() => handleUpdateAuctionSettings({ mode: opt.value })}
                          className={`px-4 py-2 rounded-xl text-xs font-black uppercase transition-colors cursor-pointer disabled:opacity-60 ${
                            active
                              ? 'bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/50'
                              : 'bg-[#FFF7E6] border border-[#B77B28]/50 text-[#452016] hover:bg-[#F4D79D]/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black uppercase text-[#452016] block">AUDIO SOUND EFFECTS</span>
                    <p className="text-xs text-[#6E3B1F]">Play gavel strikes, countdown warnings, and crowd celebrations.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (auctionId) {
                          getSoldAudioController(auctionId).unlockAudio();
                        }
                        if (isSoundMuted) {
                          handleToggleSound(false);
                        } else {
                          playCountdownWarning(false, 2);
                          setTimeout(() => playSoldSound(false), 320);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider bg-[#FFF7E6] border border-[#B77B28]/50 text-[#452016] hover:bg-[#F4D79D]/60 transition-colors cursor-pointer"
                      title="Preview Countdown Warning + Gavel & Crowd Cheer"
                    >
                      Test Sound
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSound()}
                      className={`px-4 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer ${
                        isSoundMuted ? 'bg-[#B51E22] text-[#FFF7E6]' : 'bg-[#075C4C] text-[#FFF7E6]'
                      }`}
                    >
                      {isSoundMuted ? 'MUTED' : 'ENABLED'}
                    </button>
                  </div>
                </div>

                <div className="p-4 bg-[#FFFDF7] rounded-2xl border border-[#B77B28]/50">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-black uppercase text-[#452016] block">DEFAULT COUNTDOWN DURATION</span>
                    <span className="text-[11px] font-black text-[#075C4C] tabular-nums">
                      Active: {configuredCountdown} SECONDS
                    </span>
                  </div>
                  <p className="text-xs text-[#6E3B1F] mb-3">Seconds per bidding cycle before expiry warning.</p>
                  <div className="flex flex-wrap gap-2">
                    {[15, 30, 45].map((secs) => {
                      const active = configuredCountdown === secs;
                      return (
                        <button
                          key={secs}
                          type="button"
                          disabled={savingAuctionSettings}
                          onClick={() => handleUpdateAuctionSettings({ countdownSeconds: secs })}
                          className={`px-4 py-1.5 rounded-xl text-xs font-black transition-colors cursor-pointer disabled:opacity-60 ${
                            active
                              ? 'bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/50'
                              : 'bg-[#FFF7E6] border border-[#B77B28]/50 text-[#452016] hover:bg-[#F4D79D]/60'
                          }`}
                        >
                          {secs} SECONDS
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Danger Zone: Secure Entire Auction Reset */}
                <div className="p-5 bg-[#FFF5F5] rounded-2xl border-2 border-[#B51E22]/60 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-black uppercase tracking-wider text-[#8D1619] block">
                        DANGER ZONE • RESET ENTIRE AUCTION
                      </span>
                      <p className="text-xs text-[#6E3B1F] mt-0.5">
                        Reconciles active purchases via ledger reversals, restores franchise purses, and resets lots &amp; bids while preserving players, franchises, owners, and approved marquee definitions.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={resetPreviewBusy || !snapshot?.tournamentId}
                      onClick={handlePreviewAuctionReset}
                      className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#8D1619] hover:bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/50 cursor-pointer disabled:opacity-50"
                    >
                      {resetPreviewBusy ? 'Generating Preview...' : 'Dry-Run Reset Preview'}
                    </button>
                  </div>

                  {resetNotice && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-bold ${
                        resetNotice.type === 'success'
                          ? 'bg-[#075C4C]/12 border-[#075C4C]/40 text-[#075C4C]'
                          : 'bg-[#B51E22]/12 border-[#B51E22]/40 text-[#8D1619]'
                      }`}
                    >
                      {resetNotice.text}
                    </div>
                  )}

                  {resetPreviewData && (
                    <div className="p-4 rounded-xl bg-white border border-[#B51E22]/40 space-y-3 text-xs text-[#452016]">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="p-2.5 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/40">
                          <span className="text-[10px] uppercase font-bold text-[#6E3B1F] block">Purchases Reversed</span>
                          <strong className="text-sm font-black text-[#8D1619] tabular-nums">
                            {resetPreviewData.counts?.activePurchasesToReverse ?? 0}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/40">
                          <span className="text-[10px] uppercase font-bold text-[#6E3B1F] block">Refund Restored</span>
                          <strong className="text-sm font-black text-[#075C4C] tabular-nums">
                            ₹{Number(resetPreviewData.counts?.totalRefundAmount || 0).toLocaleString()}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/40">
                          <span className="text-[10px] uppercase font-bold text-[#6E3B1F] block">Bids Reversed</span>
                          <strong className="text-sm font-black text-[#452016] tabular-nums">
                            {resetPreviewData.counts?.activeBidsToReverse ?? 0}
                          </strong>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#FFF7E6] border border-[#B77B28]/40">
                          <span className="text-[10px] uppercase font-bold text-[#6E3B1F] block">Franchises Intact</span>
                          <strong className="text-sm font-black text-[#075C4C] tabular-nums">
                            {resetPreviewData.counts?.franchisesPreserved ?? 0}
                          </strong>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                        <input
                          type="password"
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          placeholder="Server reset authorization password"
                          className="px-3 py-2 rounded-xl border border-[#B77B28]/60 bg-[#FFFDF7] text-xs font-semibold text-[#452016]"
                        />
                        <input
                          type="text"
                          value={resetReason}
                          onChange={(e) => setResetReason(e.target.value)}
                          placeholder="Audit reason (min 5 chars)"
                          className="px-3 py-2 rounded-xl border border-[#B77B28]/60 bg-[#FFFDF7] text-xs font-semibold text-[#452016]"
                        />
                        <input
                          type="text"
                          value={resetConfirmText}
                          onChange={(e) => setResetConfirmText(e.target.value)}
                          placeholder='Type "RESET AUCTION" to confirm'
                          className="px-3 py-2 rounded-xl border border-[#B51E22]/60 bg-[#FFFDF7] text-xs font-black uppercase text-[#8D1619]"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setResetPreviewData(null)}
                          className="px-3 py-1.5 rounded-xl border border-[#B77B28]/50 text-xs font-bold text-[#6E3B1F] cursor-pointer"
                        >
                          Cancel Preview
                        </button>
                        <button
                          type="button"
                          disabled={resetExecuteBusy || !resetPassword || resetReason.trim().length < 5}
                          onClick={handleExecuteAuctionReset}
                          className="px-4 py-1.5 rounded-xl bg-[#B51E22] hover:bg-[#8D1619] disabled:opacity-45 text-[#FFF7E6] text-xs font-black uppercase tracking-wider cursor-pointer"
                        >
                          {resetExecuteBusy ? 'Resetting Auction...' : 'Execute Verified Reset'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 5. FOREGROUND CRICKET DECORATIONS                        */}
      {/* ======================================================== */}
      <div className="fixed bottom-0 left-3 pointer-events-none z-0 opacity-75 hidden 2xl:block">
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

      <div className="fixed bottom-1 right-4 pointer-events-none z-0 opacity-80 hidden 2xl:block">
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
                className="w-10 h-10 rounded-xl flex items-center justify-center font-black text-white text-sm shadow-md border border-[#F0C56C]/40 shrink-0"
                style={{ backgroundColor: detailedSquadTeam.color || '#8D1619' }}
              >
                {detailedSquadTeam.abbreviation}
              </div>
              <div>
                <span className="text-xl font-black text-[#FFF7E6] tracking-tight font-display">{detailedSquadTeam.name}</span>
                <span className="text-xs text-[#F0C56C] font-bold ml-2 uppercase">Squad Roster</span>
              </div>
            </div>
          }
          subtitle="Real-time acquired player breakdown and purse expenditure"
        >
          <div className="space-y-5">
            {/* Franchise Purse & Squad Financial Overview Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Squad Size
                </span>
                <span className="text-lg font-black text-[#FFF7E6] tabular-nums">
                  {detailedSquadTeam.squadCount ?? ((detailedSquadTeam.retainedPlayers?.length || 0) + (detailedSquadTeam.purchases?.length || 0))} / {detailedSquadTeam.maxSquadLimit || 15}
                </span>
                {(detailedSquadTeam.retainedPlayers?.length || 0) > 0 && (
                  <span className="text-[10px] font-bold text-[#F0C56C] block">
                    {detailedSquadTeam.retainedPlayers.length} Retained • {detailedSquadTeam.purchases?.length || 0} Auction
                  </span>
                )}
              </div>

              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Remaining Purse
                </span>
                <span className="text-lg font-black text-emerald-300 tabular-nums">
                  ₹{Number(detailedSquadTeam.remainingPurse).toLocaleString()}
                </span>
              </div>

              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Spent Purse
                </span>
                <span className="text-lg font-black text-rose-300 tabular-nums">
                  ₹{Number(detailedSquadTeam.spentPurse || (Number(detailedSquadTeam.initialPurse || 50000) - Number(detailedSquadTeam.remainingPurse))).toLocaleString()}
                </span>
              </div>

              <div className="bg-[#560D12]/90 p-3 rounded-2xl border border-[#B77B28]/45">
                <span className="text-[10px] uppercase font-black text-[#E8C58E] block tracking-wider">
                  Initial Budget
                </span>
                <span className="text-lg font-black text-[#F0C56C] tabular-nums">
                  ₹{Number(detailedSquadTeam.initialPurse || 50000).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Role Filter Chips Bar */}
            <div className="flex items-center gap-1.5 flex-wrap pb-2 border-b border-[#B77B28]/30">
              <button
                type="button"
                onClick={() => setSquadRoleFilter('ALL')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'ALL'
                    ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 shadow'
                    : 'bg-[#2A0609] text-[#E8C58E] hover:text-[#FFF7E6] border border-[#B77B28]/40'
                }`}
              >
                All ({squadRoleCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('BATSMAN')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'BATSMAN'
                    ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 shadow'
                    : 'bg-[#2A0609] text-[#E8C58E] hover:text-[#FFF7E6] border border-[#B77B28]/40'
                }`}
              >
                Batsmen ({squadRoleCounts.batsman})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('BOWLER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'BOWLER'
                    ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 shadow'
                    : 'bg-[#2A0609] text-[#E8C58E] hover:text-[#FFF7E6] border border-[#B77B28]/40'
                }`}
              >
                Bowlers ({squadRoleCounts.bowler})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('ALL_ROUNDER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'ALL_ROUNDER'
                    ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 shadow'
                    : 'bg-[#2A0609] text-[#E8C58E] hover:text-[#FFF7E6] border border-[#B77B28]/40'
                }`}
              >
                All Rounders ({squadRoleCounts.allRounder})
              </button>
              <button
                type="button"
                onClick={() => setSquadRoleFilter('WICKET_KEEPER')}
                className={`px-3 py-1 rounded-full text-xs font-black transition-all cursor-pointer ${
                  squadRoleFilter === 'WICKET_KEEPER'
                    ? 'bg-[#B51E22] text-[#FFF7E6] border border-[#F0C56C]/60 shadow'
                    : 'bg-[#2A0609] text-[#E8C58E] hover:text-[#FFF7E6] border border-[#B77B28]/40'
                }`}
              >
                Wicket Keepers ({squadRoleCounts.wicketKeeper})
              </button>
            </div>

            {/* Squad Players List / Empty State */}
            {squadRetained.length > 0 || squadPurchases.length > 0 ? (
              <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
                {squadRetained.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-[#F0C56C]">
                      <span>Retained Players ({squadRetained.length})</span>
                      <span>₹{Number(detailedSquadTeam.retainedSpent || 0).toLocaleString()}</span>
                    </div>
                    {squadRetained.map((ret: any) => {
                      const playerInfo = resolveSquadPlayerDetails(
                        ret,
                        detailedSquadTeam.categoryLabel || snapshot?.categoryLabel
                      );
                      return (
                        <div
                          key={ret.id || playerInfo.id}
                          data-testid={`squad-retained-card-${playerInfo.id}`}
                          className="p-3 bg-[#560D12]/90 rounded-2xl border border-[#D99A27] flex items-center justify-between gap-4 shadow-xs"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            {playerInfo.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={playerInfo.id}
                                src={playerInfo.photoUrl}
                                alt={playerInfo.name}
                                fallbackText={playerInfo.initials}
                                subtitle={`${playerInfo.roleLabel}${playerInfo.category ? ` • ${playerInfo.category}` : ''}`}
                                className="h-12 w-12 shrink-0 rounded-xl border border-[#D99A27] shadow-xs"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#3B090D] to-[#650F13] text-[#F0C56C] font-black text-base flex items-center justify-center shrink-0 border border-[#D99A27]/60">
                                {playerInfo.initials}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <h4 className="font-black text-sm text-[#FFF7E6] tracking-tight leading-tight truncate">
                                {playerInfo.name}
                              </h4>
                              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                <span className="bg-[#D99A27] text-[#3B090D] text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                  {playerInfo.acquisitionBadgeLabel}
                                </span>
                                <span className="bg-[#B51E22] text-[#FFF7E6] text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                  {playerInfo.roleLabel}
                                </span>
                                {playerInfo.category && (
                                  <span className="text-[10px] text-[#F0C56C] font-bold px-2 py-0.5 rounded-full bg-[#2A0609] border border-[#B77B28]/40">
                                    {playerInfo.category}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[9px] uppercase font-bold text-[#F0C56C] block tracking-wider">
                              RETENTION PRICE
                            </span>
                            <span className="text-base font-black text-[#F0C56C] tabular-nums">
                              ₹{Number(ret.retentionPrice || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {squadPurchases.length > 0 && (
                  <div className="space-y-2">
                    {squadRetained.length > 0 && (
                      <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-emerald-300">
                        <span>Auction Acquisitions ({squadPurchases.length})</span>
                        <span>₹{Number(detailedSquadTeam.auctionSpent || 0).toLocaleString()}</span>
                      </div>
                    )}
                    {squadPurchases.map((purchase: any) => {
                      const p = purchase.player || purchase;
                      const playerInfo = resolveSquadPlayerDetails(
                        purchase,
                        detailedSquadTeam.categoryLabel || snapshot?.categoryLabel
                      );
                      return (
                        <div
                          key={purchase.id || playerInfo.id}
                          data-testid={`squad-purchase-card-${playerInfo.id}`}
                          className="p-3 bg-[#560D12]/90 rounded-2xl border border-[#B77B28]/45 flex items-center justify-between gap-4 hover:border-[#F0C56C] transition-all shadow-xs"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            {playerInfo.photoUrl ? (
                              <ResponsivePlayerImage
                                imageId={playerInfo.id}
                                src={playerInfo.photoUrl}
                                alt={playerInfo.name}
                                fallbackText={playerInfo.initials}
                                subtitle={`${playerInfo.roleLabel}${playerInfo.category ? ` • ${playerInfo.category}` : ''}`}
                                className="h-12 w-12 shrink-0 rounded-xl border border-[#B77B28] shadow-xs"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#3B090D] to-[#650F13] text-[#F0C56C] font-black text-base flex items-center justify-center shrink-0 border border-[#B77B28]/50">
                                {playerInfo.initials}
                              </div>
                            )}

                            <div className="min-w-0 flex-1">
                              <h4 className="font-black text-sm text-[#FFF7E6] tracking-tight leading-tight truncate">
                                {playerInfo.name}
                              </h4>
                              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                <span
                                  className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                    playerInfo.acquisitionType === 'MARQUEE_DRAFT'
                                      ? 'bg-[#D99A27] text-[#3B090D]'
                                      : playerInfo.acquisitionType === 'DIRECT_ALLOCATION'
                                        ? 'bg-[#075C4C] text-[#FFF7E6]'
                                        : 'bg-[#2A0609] text-[#E8C58E] border border-[#B77B28]/40'
                                  }`}
                                >
                                  {playerInfo.acquisitionBadgeLabel}
                                </span>
                                <span className="bg-[#B51E22] text-[#FFF7E6] text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                  {playerInfo.roleLabel}
                                </span>
                                {playerInfo.category && (
                                  <span className="text-[10px] text-[#F0C56C] font-bold px-2 py-0.5 rounded-full bg-[#2A0609] border border-[#B77B28]/40">
                                    {playerInfo.category}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-[9px] uppercase font-bold text-[#E8C58E] block tracking-wider">
                              PURCHASE PRICE
                            </span>
                            <span className="text-base font-black text-emerald-300 tabular-nums">
                              ₹{Number(purchase.purchasePrice || p.purchasePrice || p.basePrice || 0).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 px-6 text-center bg-[#560D12]/60 rounded-3xl border border-dashed border-[#B77B28]/45 flex flex-col items-center justify-center">
                <div className="w-16 h-16 rounded-2xl bg-[#2A0609] text-[#F0C56C] flex items-center justify-center mb-3 border border-[#B77B28]/40">
                  <Users className="w-8 h-8" />
                </div>
                <h4 className="text-base font-black text-[#FFF7E6]">No Players Acquired Yet</h4>
                <p className="text-xs text-[#E8C58E] max-w-sm mt-1">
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
                className="px-5 py-2 rounded-xl bg-[#2A0609] hover:bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] font-bold text-xs transition-colors cursor-pointer"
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
              <Users className="w-6 h-6 text-[#F0C56C]" />
              <span className="text-xl font-black text-[#FFF7E6] tracking-tight uppercase font-display">Tournament Player Directory</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40">
                {filteredPlayers.length} / {allPlayersList.length} Players
              </span>
            </div>
          }
          subtitle="Explore all registered cricket players, base prices, categories, and real-time live auction allocation"
        >
          <div className="space-y-4">
            {/* Search and Filters Toolbar */}
            <div className="bg-[#560D12]/90 p-3.5 rounded-2xl border border-[#B77B28]/45 flex flex-wrap items-center justify-between gap-3">
              {/* Search input */}
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-[#E8C58E] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  placeholder="Search player name or city..."
                  className="w-full pl-9 pr-8 py-1.5 bg-[#2A0609] border border-[#B77B28]/45 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
                />
                {playerSearch && (
                  <button
                    onClick={() => setPlayerSearch('')}
                    className="absolute right-2.5 top-2 text-[#E8C58E] hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Role Filter */}
              <select
                value={playerRoleFilter}
                onChange={(e) => setPlayerRoleFilter(e.target.value)}
                className="px-3 py-1.5 bg-[#2A0609] border border-[#B77B28]/45 rounded-xl text-xs font-bold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C] cursor-pointer"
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
                className="px-3 py-1.5 bg-[#2A0609] border border-[#B77B28]/45 rounded-xl text-xs font-bold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C] cursor-pointer"
              >
                <option value="ALL">All Categories</option>
                {consoleCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              {/* Status Filter */}
              <div className="flex items-center bg-[#2A0609] p-0.5 rounded-xl border border-[#B77B28]/45 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'ALL' ? 'bg-[#B51E22] text-[#FFF7E6] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('AVAILABLE')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'AVAILABLE' ? 'bg-[#B51E22] text-[#FFF7E6] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  In Pool
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('SOLD')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'SOLD' ? 'bg-[#075C4C] text-[#FFF7E6] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  Sold
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('UNSOLD')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'UNSOLD' ? 'bg-amber-600 text-[#FFF7E6] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  Unsold ({unsoldCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('RETAINED')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'RETAINED' ? 'bg-[#D99A27] text-[#3B090D] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  Retained ({retainedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerStatusFilter('MARQUEE')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    playerStatusFilter === 'MARQUEE' ? 'bg-[#D99A27] text-[#3B090D] shadow-xs' : 'text-[#E8C58E] hover:text-white'
                  }`}
                >
                  Marquee ({marqueeCount})
                </button>
              </div>

              {/* Sort selector */}
              <select
                value={playerSortBy}
                onChange={(e) => setPlayerSortBy(e.target.value as any)}
                className="px-3 py-1.5 bg-[#2A0609] border border-[#B77B28]/45 rounded-xl text-xs font-bold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C] cursor-pointer"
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
                    const isRetained = Boolean(p.retainedPlayer || p.allocationStatus === 'RETAINED' || p.poolStatus === 'RETAINED');
                    const purchase = p.purchases?.[0];
                    const isSold = !isRetained && !!purchase;

                    return (
                      <div
                        key={p.id}
                        className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                          isRetained
                            ? 'bg-[#3B090D]/90 border-[#D99A27]'
                            : isSold
                              ? 'bg-[#073D35]/70 border-[#075C4C]'
                              : 'bg-[#560D12]/90 border-[#B77B28]/45 hover:border-[#F0C56C]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {p.photoUrl ? (
                            <ResponsivePlayerImage imageId={p.id} src={p.photoUrl} alt={p.fullName} fallbackText={p.fullName} className="h-12 w-12 shrink-0 rounded-xl border border-[#B77B28] shadow-xs" />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#3B090D] to-[#650F13] text-[#F0C56C] font-black text-lg flex items-center justify-center shrink-0 border border-[#B77B28]/50">
                              {p.fullName?.charAt(0) || 'P'}
                            </div>
                          )}

                          <div className="truncate">
                            <h4 className="font-black text-sm text-[#FFF7E6] tracking-tight leading-tight truncate">
                              {p.fullName}
                            </h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="bg-[#B51E22] text-[#FFF7E6] text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                {String(p.role).replace(/_/g, ' ')}
                              </span>
                              <span className="text-[10px] text-[#F0C56C] font-bold px-2 py-0.5 rounded-full bg-[#2A0609] border border-[#B77B28]/40">
                                {p.playerCategory || 'Regular'}
                              </span>
                            </div>
                            <span className="text-[10px] text-[#E8C58E] mt-1 block">
                              Base: <strong className="text-[#FFF7E6]">₹{Number(p.basePrice).toLocaleString()}</strong>
                              {p.city && ` • ${p.city}`}
                            </span>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="text-right shrink-0">
                          {isRetained ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#D99A27] text-[#3B090D] shadow-xs">
                                <Lock className="w-3 h-3" />
                                <span>RETAINED</span>
                              </span>
                              <span className="text-xs font-black text-[#FFF7E6] block">
                                {p.retainedPlayer?.team?.name || 'Franchise'}
                              </span>
                              <span className="text-[11px] font-bold text-[#F0C56C] block tabular-nums">
                                ₹{Number(p.retainedPlayer?.retentionPrice || 0).toLocaleString()}
                              </span>
                            </div>
                          ) : isSold ? (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-[#075C4C] text-[#FFF7E6] border border-[#F0C56C]/40 shadow-xs">
                                <CheckCircle className="w-3 h-3 text-[#F0C56C]" />
                                <span>SOLD</span>
                              </span>
                              <span className="text-xs font-black text-[#FFF7E6] block">
                                {purchase.team?.name || 'Franchise'}
                              </span>
                              <span className="text-[11px] font-bold text-emerald-300 block tabular-nums">
                                ₹{Number(purchase.purchasePrice).toLocaleString()}
                              </span>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-[#2A0609] text-[#F0C56C] border border-[#B77B28]/50">
                              <Layers className="w-3 h-3 text-[#F0C56C]" />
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
              <div className="py-12 text-center bg-[#560D12]/60 rounded-3xl border border-dashed border-[#B77B28]/45 flex flex-col items-center justify-center">
                <Search className="w-10 h-10 text-[#F0C56C] mb-2" />
                <h4 className="text-base font-black text-[#FFF7E6]">No Players Found</h4>
                <p className="text-xs text-[#E8C58E] mt-1">
                  No cricket players match your search filter criteria. Try clearing search or category filters.
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPlayersModal(false)}
                className="px-5 py-2 rounded-xl bg-[#2A0609] hover:bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] font-bold text-xs transition-colors cursor-pointer"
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
          <div className="flex items-center gap-2.5 text-[#FFF7E6]">
            <div className="w-8 h-8 rounded-xl bg-[#B51E22]/40 border border-[#F0C56C]/60 flex items-center justify-center text-[#F0C56C]">
              <Gavel className="w-4 h-4" />
            </div>
            <span className="text-lg font-black tracking-tight font-display">CONFIRM PLAYER SALE</span>
          </div>
        }
        subtitle="Verify winning franchise and sale amount before recording the permanent hammer drop"
      >
        {currentLot && (
          <div className="space-y-4 pt-1">
            {/* Cricketer & Franchise Summary Box */}
            <div className="bg-[#560D12]/90 p-4 rounded-2xl border border-[#B77B28]/60 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-[#B77B28]/30">
                <div className="flex items-center gap-3">
                  {player?.photoUrl ? (
                    <ResponsivePlayerImage imageId={player.id} src={player.photoUrl} alt={player.fullName} fallbackText={player.fullName} className="h-12 w-12 shrink-0 rounded-xl border border-[#B77B28]" />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#2A0609] text-[#F0C56C] font-black text-lg flex items-center justify-center border border-[#B77B28]/50">
                      {player?.fullName.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h4 className="font-black text-base text-[#FFF7E6]">{player?.fullName}</h4>
                    <span className="text-xs text-[#F0C56C] font-bold uppercase">
                      {player?.role.replace(/_/g, ' ')} • {player?.category || 'Marquee'}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] uppercase font-black text-[#E8C58E] block">HAMMER PRICE</span>
                  <span className="text-2xl font-black text-emerald-300 tabular-nums">
                    ₹{(customBidAmount && Number(customBidAmount) > 0
                      ? Number(customBidAmount)
                      : (currentLot.currentBid || currentLot.basePrice)).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-[#E8C58E] font-medium">Acquiring Franchise:</span>
                {targetBuyerTeam ? (
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: targetBuyerTeam.color || '#D99A27' }}
                    />
                    <span className="font-black text-[#FFF7E6] text-sm">{targetBuyerTeam.name}</span>
                  </div>
                ) : (
                  <span className="text-[#F0C56C] font-bold">No franchise selected</span>
                )}
              </div>

              <div className="flex items-center justify-between text-xs text-[#E8C58E]">
                <span>Purse After Deduction:</span>
                <span className="font-mono font-bold text-[#FFF7E6]">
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

            <div className="p-3 rounded-xl bg-[#2A0609] border border-[#B77B28]/35 text-xs text-[#E8C58E] flex items-start gap-2">
              <Sparkles className="w-4 h-4 text-[#F0C56C] shrink-0 mt-0.5" />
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
                className="flex-1 bg-[#2A0609] text-[#FFF7E6] border-[#B77B28]/50 hover:bg-[#560D12]"
                onClick={() => setShowSoldConfirmModal(false)}
                disabled={isSubmittingSold}
              >
                Cancel [Esc]
              </Button>

              <button
                onClick={handleExecuteSold}
                disabled={isSubmittingSold || !targetBuyerTeam}
                className="flex-1 py-2.5 px-4 rounded-xl font-black text-xs sm:text-sm uppercase tracking-wider text-[#FFF7E6] bg-gradient-to-b from-[#C92328] to-[#8D1619] border border-[#F0C56C]/70 shadow-lg hover:brightness-110 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingSold ? (
                  <>
                    <span className="w-4 h-4 border-2 border-[#FFF7E6] border-t-transparent rounded-full animate-spin" />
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
      {/* 9. UNIFIED BROADCAST SOLD / UNSOLD OVERLAY               */}
      {/* ======================================================== */}
      <SoldCelebrationOverlay
        sale={resultAnnouncement}
        variant="broadcast"
        showAdminActions={true}
        onNextPlayer={handleNextPlayer}
        onDismiss={dismissResultAnnouncement}
      />

      {/* Undo Action Confirmation Modal */}
      <Modal
        isOpen={showUndoModal}
        onClose={() => {
          setShowUndoModal(false);
          setUndoTargetLot(null);
        }}
        title="Audited Action Reversal"
        subtitle="Reverse the selected bid or sale. This operation will be logged in the audit trail."
        maxWidth="sm"
        theme="dark"
      >
        <div className="space-y-4">
          {undoTargetLot?.summary && (
            <div className="p-3 rounded-xl bg-[#2A0609] border border-[#F0C56C]/45 text-xs font-bold text-[#F0C56C]">
              Target: <span className="text-[#FFF7E6]">{undoTargetLot.summary}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#E8C58E] mb-1">Reason for Reversal</label>
            <input
              type="text"
              value={undoReason}
              onChange={(e) => setUndoReason(e.target.value)}
              placeholder="e.g. Host accidental paddle tap"
              className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 bg-[#2A0609] text-[#FFF7E6] border-[#B77B28]/50"
              disabled={isReversingUndo}
              onClick={() => {
                setShowUndoModal(false);
                setUndoTargetLot(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              className="flex-1"
              loading={isReversingUndo}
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
            <div className="p-2.5 bg-[#B51E22]/25 border border-[#B51E22]/60 rounded-xl text-xs font-bold text-[#FFF7E6]">
              {playerCrudError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={crudFullName}
                onChange={(e) => setCrudFullName(e.target.value)}
                placeholder="Player full name"
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">
                {editingConsolePlayer && consoleAuctionStarted ? '# (Locked)' : 'Player # (Auto)'}
              </label>
              <input
                type="number"
                min="1"
                disabled={!!(editingConsolePlayer && consoleAuctionStarted)}
                value={crudPlayerNumber}
                onChange={(e) => setCrudPlayerNumber(e.target.value)}
                placeholder="Auto"
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#F0C56C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">Role</label>
              <select
                value={crudRole}
                onChange={(e) => setCrudRole(e.target.value)}
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none"
              >
                <option value="ALL_ROUNDER">All-Rounder</option>
                <option value="BATSMAN">Batsman</option>
                <option value="BOWLER">Bowler</option>
                <option value="WICKET_KEEPER">Wicket-Keeper</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">Category</label>
              <select
                value={crudCategory}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  const wasMarqueeCat = String(crudCategory || '').toUpperCase().includes('MARQUEE');
                  const nextIsMarqueeCat = String(nextCat || '').toUpperCase().includes('MARQUEE');
                  setCrudCategory(nextCat);
                  if (nextIsMarqueeCat) {
                    setCrudIsMarquee(true);
                  } else if (wasMarqueeCat) {
                    setCrudIsMarquee(false);
                  }
                }}
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none"
              >
                {consoleCategoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#E8C58E] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={crudIsMarquee}
              onChange={(e) => {
                const checked = e.target.checked;
                setCrudIsMarquee(checked);
                if (!checked && String(crudCategory || '').toUpperCase().includes('MARQUEE')) {
                  const fallbackCat = String(snapshot?.categoryLabel || 'MEN').trim().toUpperCase();
                  setCrudCategory(fallbackCat.includes('MARQUEE') ? 'MEN' : fallbackCat);
                }
              }}
              className="w-4 h-4 accent-[#D99A27] rounded"
            />
            <span>Marquee Player (uncheck to place strictly in regular category queue)</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">Base Price (₹)</label>
              <input
                type="number"
                required
                min={0}
                step={1}
                value={crudBasePrice}
                onChange={(e) => setCrudBasePrice(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">Age</label>
              <input
                type="number"
                min="14"
                max="65"
                value={crudAge}
                onChange={(e) => setCrudAge(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#E8C58E] mb-1">City</label>
              <input
                type="text"
                value={crudCity}
                onChange={(e) => setCrudCity(e.target.value)}
                placeholder="City"
                className="w-full px-3 py-2 bg-[#2A0609] border border-[#B77B28]/50 rounded-xl text-xs font-semibold text-[#FFF7E6] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="bg-[#2A0609] text-[#FFF7E6] border-[#B77B28]/50"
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
          <div className="p-3 bg-[#560D12]/90 rounded-xl border border-[#B77B28]/45">
            <span className="text-xs font-bold text-[#FFF7E6] block mb-1">Active Auction Mode</span>
            <p className="text-xs text-[#E8C58E] mb-2">Toggle between Online, Offline/Paddle, and Hybrid modes.</p>
            <div className="flex flex-wrap gap-2">
              {[
                { value: 'HYBRID' as const, label: 'Hybrid Mode' },
                { value: 'ONLINE' as const, label: 'Online Only' },
                { value: 'OFFLINE' as const, label: 'Offline Paddle' }
              ].map((opt) => {
                const active = (snapshot?.mode || 'HYBRID') === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={savingAuctionSettings}
                    onClick={() => handleUpdateAuctionSettings({ mode: opt.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-[#075C4C] border border-[#F0C56C]/50 text-[#FFF7E6]'
                        : 'bg-[#2A0609] border border-[#B77B28]/40 text-[#E8C58E] hover:border-[#F0C56C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 bg-[#560D12]/90 rounded-xl border border-[#B77B28]/45">
            <span className="text-xs font-bold text-[#FFF7E6] block mb-1">Default Countdown Duration</span>
            <p className="text-xs text-[#E8C58E] mb-2">Seconds per bidding cycle before expiry warning.</p>
            <div className="flex flex-wrap gap-2">
              {[15, 30, 45].map((secs) => {
                const active = configuredCountdown === secs;
                return (
                  <button
                    key={secs}
                    type="button"
                    disabled={savingAuctionSettings}
                    onClick={() => handleUpdateAuctionSettings({ countdownSeconds: secs })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-[#075C4C] border border-[#F0C56C]/50 text-[#FFF7E6]'
                        : 'bg-[#2A0609] border border-[#B77B28]/40 text-[#E8C58E] hover:border-[#F0C56C]'
                    }`}
                  >
                    {secs} Seconds
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 bg-[#560D12]/90 rounded-xl border border-[#B77B28]/45 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#FFF7E6] block">Automated Sound Alerts</span>
              <p className="text-[11px] text-[#E8C58E]">Play gavel strikes, countdown warnings, and crowd celebrations</p>
            </div>
            <input
              type="checkbox"
              checked={!isSoundMuted}
              onChange={(e) => handleToggleSound(!e.target.checked)}
              className="w-4 h-4 accent-[#D99A27] rounded cursor-pointer"
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button variant="primary" size="sm" onClick={() => setShowSettingsModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* UNSOLD Confirmation Modal */}
      <Modal
        isOpen={showUnsoldConfirmModal}
        onClose={() => setShowUnsoldConfirmModal(false)}
        title="Mark Player UNSOLD?"
        subtitle="Player will leave the active podium and can be re-auctioned later from the Players tab."
        maxWidth="sm"
        theme="dark"
      >
        {currentLot && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#560D12]/90 border border-[#B77B28]/50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black text-[#FFF7E6] uppercase truncate">{player?.fullName}</p>
                <p className="text-[11px] text-[#E8C58E]">
                  Lot #{currentLot.sequenceOrder} • Base ₹{currentLot.basePrice.toLocaleString()}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#B51E22]/30 border border-[#B51E22] text-[10px] font-black uppercase text-[#FFF7E6] shrink-0">
                UNSOLD
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 bg-[#2A0609] text-[#FFF7E6] border-[#B77B28]/50"
                disabled={isSubmittingUnsold}
                onClick={() => setShowUnsoldConfirmModal(false)}
              >
                Cancel [Esc]
              </Button>
              <Button
                variant="danger"
                size="sm"
                className="flex-1"
                loading={isSubmittingUnsold}
                onClick={handleUnsold}
              >
                Confirm UNSOLD [X]
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Phone Remote QR & Link Modal */}
      <MobileRemoteModal
        isOpen={showMobileRemote}
        onClose={() => setShowMobileRemote(false)}
        auctionId={auctionId}
        tournamentId={snapshot?.tournamentId}
      />

      {/* Sticky Bottom Phone Remote Control Dock (Visible on Mobile & Tablet < lg in LIVE tab) */}
      {activeTab === 'LIVE' && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#2A0609]/95 backdrop-blur-xl border-t-2 border-[#D99A27] px-3 pt-2 pb-2.5 shadow-[0_-10px_30px_rgba(0,0,0,0.65)]">
          {currentLot ? (
            <div className="max-w-xl mx-auto space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedTeamId) handleRegisterPaddleBid(selectedTeamId, effectiveRaiseAmount);
                  }}
                  disabled={!selectedTeamId || isSubmitting || snapshot?.isPaused}
                  className="flex-[2] min-h-[46px] px-3 py-2 rounded-xl btn-royal-crimson font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50 cursor-pointer shadow-lg"
                >
                  <Gavel className="w-4 h-4 text-[#F0C56C] shrink-0" />
                  <span className="truncate">
                    BID {selectedTeam?.abbreviation || ''} • ₹{effectiveRaiseAmount.toLocaleString()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleInitiateSold}
                  disabled={!currentLot || isSubmittingSold}
                  className="flex-1 min-h-[46px] px-3 py-2 rounded-xl bg-gradient-to-b from-[#075C4C] to-[#073D35] border border-[#F0C56C]/70 text-[#FFF7E6] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1 active:scale-[0.98] disabled:opacity-50 cursor-pointer shadow-lg"
                >
                  <Trophy className="w-3.5 h-3.5 text-[#F0C56C] shrink-0" />
                  <span>SOLD</span>
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowUnsoldConfirmModal(true)}
                  disabled={!currentLot || isSubmittingUnsold}
                  className="min-h-[38px] rounded-lg bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] text-[10px] font-black uppercase flex items-center justify-center gap-1 active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  <XCircle className="w-3 h-3 text-rose-300" />
                  <span>Unsold</span>
                </button>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className={`min-h-[38px] rounded-lg border text-[10px] font-black uppercase flex items-center justify-center gap-1 active:scale-95 cursor-pointer ${
                    snapshot?.isPaused
                      ? 'bg-amber-600 border-[#F0C56C] text-white'
                      : 'bg-[#560D12] border-[#B77B28]/50 text-[#FFF7E6]'
                  }`}
                >
                  {snapshot?.isPaused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3" />}
                  <span>{snapshot?.isPaused ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleNextPlayer}
                  className="min-h-[38px] rounded-lg bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] text-[10px] font-black uppercase flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3 text-emerald-300" />
                  <span>Next</span>
                </button>
                <button
                  type="button"
                  onClick={() => openUndoModal()}
                  className="min-h-[38px] rounded-lg bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] text-[10px] font-black uppercase flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-[#F0C56C]" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="min-h-[38px] rounded-lg bg-[#560D12] border border-[#B77B28]/50 text-[#FFF7E6] text-[10px] font-black uppercase flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
                >
                  <Settings className="w-3 h-3 text-[#E8C58E]" />
                  <span>Mode</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-xl mx-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl btn-royal-crimson font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current text-[#F0C56C]" />
                <span>Start / Resume Auction</span>
              </button>
              <button
                type="button"
                onClick={handleNextPlayer}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-[#075C4C] border border-[#F0C56C]/60 text-[#FFF7E6] font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Next Lot</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
