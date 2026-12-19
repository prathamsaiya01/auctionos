'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import {
  Crown,
  Lock,
  Unlock,
  Shuffle,
  Play,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Upload,
  RotateCcw,
  History,
  ShieldCheck,
  Wand2,
  Users,
  Edit3,
  ArrowRight,
  SkipForward,
  Maximize2,
  ExternalLink,
  UserCheck,
  ChevronDown,
  Undo2,
  Settings2
} from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { MarqueeDraftSnapshotDto, formatPlayerNumber } from '@auctionos/shared';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import {
  canDrawMarqueeRandomOrder,
  canLockMarqueeConfiguration,
  hasOfficialMarqueeOrder
} from '@/lib/marqueeOrderState';
import { useMarqueeDraftSocket } from '@/lib/useMarqueeDraftSocket';
import { MysteryMarqueeCard } from './MysteryMarqueeCard';
import { BlindAllocationPanel, resolveBlindAllocationStageLabel } from './BlindAllocationPanel';
import { RandomOrderCeremonyModal } from './RandomOrderCeremonyModal';
import { MarqueeLiveStageFullscreen } from './MarqueeLiveStageFullscreen';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TeamShield } from '@/components/ui/TeamShield';
import { ResponsivePlayerImage } from '@/components/ui/ResponsivePlayerImage';

interface MarqueeHostStudioProps {
  tournamentId: string;
}

type HostSubTab = 'STAGE' | 'SETUP' | 'CARDS' | 'HISTORY';

export function MarqueeHostStudio({ tournamentId }: MarqueeHostStudioProps) {
  const { token } = useAuthStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('MEN');
  const [subTab, setSubTab] = useState<HostSubTab>('SETUP');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Blind Setup & Display Artwork State (NEVER holds hidden player assignments pre-reveal)
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [allocationFee, setAllocationFee] = useState<number>(0);
  const [cardBackUrl, setCardBackUrl] = useState<string>('');
  const [cardFrontUrl, setCardFrontUrl] = useState<string>('');
  const [ceremonyBgUrl, setCeremonyBgUrl] = useState<string>('');
  const [isPublicVisible, setIsPublicVisible] = useState<boolean>(true);

  // Modals State
  const [showCeremonyModal, setShowCeremonyModal] = useState(false);
  const [showFullscreenStage, setShowFullscreenStage] = useState(false);
  const [showRevealConfirmModal, setShowRevealConfirmModal] = useState(false);
  const [showFinalizeConfirmModal, setShowFinalizeConfirmModal] = useState(false);
  const [showConfirmRulesModal, setShowConfirmRulesModal] = useState(false);
  const [confirmRulesMode, setConfirmRulesMode] = useState<'HIDDEN_CARDS' | 'DIRECT_ONLY'>('HIDDEN_CARDS');
  const [confirmRulesReason, setConfirmRulesReason] = useState('');
  const [showResetOrderModal, setShowResetOrderModal] = useState(false);
  const [resetReason, setResetReason] = useState('');
  const [resetConfirmOverride, setResetConfirmOverride] = useState(false);
  const [showResetBlindModal, setShowResetBlindModal] = useState(false);
  const [resetBlindReason, setResetBlindReason] = useState('');
  const [resetBlindConfirmed, setResetBlindConfirmed] = useState(false);
  const [directAssignCard, setDirectAssignCard] = useState<any | null>(null);
  const [showUndoConfirmModal, setShowUndoConfirmModal] = useState(false);
  const [undoReason, setUndoReason] = useState('');

  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideAction, setOverrideAction] = useState<'DEFER_TO_END' | 'ASSIGN_CARD'>('DEFER_TO_END');
  const [overrideCardId, setOverrideCardId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const [correctionTarget, setCorrectionTarget] = useState<any | null>(null);
  const [correctionPlayerId, setCorrectionPlayerId] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionConfirmed, setCorrectionConfirmed] = useState(false);

  // Host Card-to-Franchise Assignment Modal State (pre-reveal, player stays hidden)
  const [assignModalCard, setAssignModalCard] = useState<any | null>(null);
  const [assignModalTeamId, setAssignModalTeamId] = useState<string | null>(null);
  const [assignModalConfirmReassign, setAssignModalConfirmReassign] = useState(false);
  const [assignModalReason, setAssignModalReason] = useState('');
  const [assignModalError, setAssignModalError] = useState<string | null>(null);

  // Manual Card Allocation Fallback State
  const [showManualAllocModal, setShowManualAllocModal] = useState(false);
  const [showFranchiseDropdown, setShowFranchiseDropdown] = useState(false);
  const [manualTeamId, setManualTeamId] = useState('');
  const [manualCardId, setManualCardId] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualOutOfTurnConfirmed, setManualOutOfTurnConfirmed] = useState(false);
  const [showManualConfirmDialog, setShowManualConfirmDialog] = useState(false);
  const [manualAllocError, setManualAllocError] = useState<string | null>(null);

  const {
    data: workspace,
    isLoading,
    refetch
  } = useQuery({
    queryKey: ['marquee-host-workspace', tournamentId, selectedCategory],
    queryFn: async () => {
      const res: any = await api.get(
        `/marquee-draft/host/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`
      );
      return res.data;
    },
    enabled: !!tournamentId
  });

  const draft: MarqueeDraftSnapshotDto | undefined = workspace?.draft;
  const context = workspace?.context;
  const teams: any[] = workspace?.teams || [];
  // Only populated by backend AFTER Grand Reveal for audited post-reveal replacement swaps
  const postRevealReplacementPlayers: any[] = draft?.isRevealed ? workspace?.players || [] : [];
  const auditLogs: any[] = workspace?.auditLogs || [];
  const finalizationConflicts: any[] = workspace?.finalizationConflicts || [];
  const activeTargetTournamentId = context?.activeCategory?.targetTournamentId || tournamentId;

  // Admin-only card player replacement & individual fee studio/modal
  const [showAdminCardModal, setShowAdminCardModal] = useState(false);
  const [adminCardsData, setAdminCardsData] = useState<{
    draftId: string | null;
    draftStatus?: string;
    selectionMode?: string;
    isRevealed?: boolean;
    isFinalized?: boolean;
    cards: any[];
    candidatePlayers?: any[];
    candidates?: any[];
    directAllocations?: any[];
  } | null>(null);
  const [adminCardsLoading, setAdminCardsLoading] = useState(false);
  const [selectedAdminCardId, setSelectedAdminCardId] = useState<string | null>(null);
  const [adminCardEdits, setAdminCardEdits] = useState<
    Record<string, { playerId: string; marqueeFee: string; reason: string }>
  >({});
  const [adminCardSavingId, setAdminCardSavingId] = useState<string | null>(null);
  const [adminCardStatusMap, setAdminCardStatusMap] = useState<
    Record<string, { status: 'saving' | 'saved' | 'error'; message: string }>
  >({});
  const [adminCardError, setAdminCardError] = useState<string | null>(null);
  const [displayModeSaving, setDisplayModeSaving] = useState(false);

  const syncAdminCardState = (payload: any) => {
    setAdminCardsData(payload || null);
    const cardsList: any[] = payload?.cards || [];
    const nextEdits: Record<string, { playerId: string; marqueeFee: string; reason: string }> = {};
    for (const c of cardsList) {
      nextEdits[c.id] = {
        playerId: c.player?.id || '',
        marqueeFee: String(c.marqueeFee ?? c.player?.marqueePrice ?? draft?.allocationFee ?? 30000),
        reason: ''
      };
    }
    setAdminCardEdits(nextEdits);
    setSelectedAdminCardId((prev) =>
      prev && cardsList.some((c) => c.id === prev) ? prev : cardsList[0]?.id || null
    );
  };

  const loadAdminCardPlayers = async () => {
    setAdminCardsLoading(true);
    setAdminCardError(null);
    try {
      const res: any = await api.get(
        `/marquee-draft/admin/tournaments/${activeTargetTournamentId}/cards?category=${encodeURIComponent(selectedCategory)}`
      );
      syncAdminCardState(res?.data);
    } catch (err: any) {
      setAdminCardError(err?.response?.data?.message || err.message || 'Unable to load admin marquee card details.');
    } finally {
      setAdminCardsLoading(false);
    }
  };

  const handleSaveAdminCard = async (cardId: string, opts?: { unassign?: boolean }) => {
    if (!adminCardsData?.draftId) return;
    const edit = adminCardEdits[cardId];
    const targetPlayerId = opts?.unassign ? null : edit?.playerId || '';
    if (!opts?.unassign && !targetPlayerId) {
      setAdminCardError('Please select a player before saving.');
      setAdminCardStatusMap((prev) => ({
        ...prev,
        [cardId]: { status: 'error', message: 'Select a player before saving.' }
      }));
      return;
    }
    const feeInput = edit?.marqueeFee.trim() || '';
    const numericFee = Number(feeInput);
    if (!feeInput || !Number.isInteger(numericFee) || numericFee < 0) {
      setAdminCardError('Marquee fee must be a valid non-negative integer.');
      setAdminCardStatusMap((prev) => ({
        ...prev,
        [cardId]: { status: 'error', message: 'Enter a valid non-negative marquee fee.' }
      }));
      return;
    }

    setAdminCardSavingId(cardId);
    setAdminCardError(null);
    setAdminCardStatusMap((prev) => ({
      ...prev,
      [cardId]: { status: 'saving', message: 'Saving assignment to database...' }
    }));
    try {
      const res: any = await api.patch(
        `/marquee-draft/admin/drafts/${adminCardsData.draftId}/cards/${cardId}/player`,
        {
          playerId: targetPlayerId,
          marqueeFee: numericFee,
          reason:
            edit?.reason?.trim() ||
            (opts?.unassign ? 'Admin cleared player from marquee card' : 'Admin marquee card player/pricing update')
        }
      );
      if (res?.data) {
        syncAdminCardState(res.data);
      }
      await refetch();
      setAdminCardStatusMap((prev) => ({
        ...prev,
        [cardId]: {
          status: 'saved',
          message: opts?.unassign
            ? 'Player unassigned and saved to database.'
            : 'Player assignment saved and synced live.'
        }
      }));
      setFeedback({
        type: 'ok',
        text: opts?.unassign
          ? 'Marquee card unassigned cleanly and synced.'
          : 'Marquee card player & pricing saved to database and synced.'
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err.message || 'Failed to update card player/price.';
      setAdminCardError(msg);
      setAdminCardStatusMap((prev) => ({
        ...prev,
        [cardId]: { status: 'error', message: msg }
      }));
    } finally {
      setAdminCardSavingId(null);
    }
  };

  const handleSwitchSpectatorDisplayMode = async (mode: 'DIRECT_ONLY' | 'HIDDEN_CARDS') => {
    const activeDraftId = adminCardsData?.draftId || draft?.id;
    if (!activeDraftId) return;
    setDisplayModeSaving(true);
    setAdminCardError(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${activeDraftId}/confirm-rules`, {
        selectionMode: mode,
        reason:
          mode === 'DIRECT_ONLY'
            ? 'Admin switched marquee cards to live Public Showcase mode'
            : 'Admin switched marquee cards to Blind Mystery hidden mode'
      });
      await Promise.all([loadAdminCardPlayers(), refetch()]);
      setFeedback({
        type: 'ok',
        text:
          mode === 'DIRECT_ONLY'
            ? 'Spectator Public Showcase enabled — assigned players are now visible live on spectator cards.'
            : 'Blind Mystery mode enabled — card players stay hidden until Grand Reveal.'
      });
    } catch (err: any) {
      setAdminCardError(err?.response?.data?.message || err.message || 'Unable to switch spectator display mode.');
    } finally {
      setDisplayModeSaving(false);
    }
  };

  useEffect(() => {
    if (subTab === 'CARDS' || showAdminCardModal) {
      loadAdminCardPlayers();
    }
  }, [subTab, showAdminCardModal, activeTargetTournamentId, selectedCategory]);

  // Hydrate setup display metadata whenever draft or category changes (zero hidden player state)
  useEffect(() => {
    if (!draft) return;
    const directTeamIds = new Set(
      (draft.directAllocations || []).map((d) => d.teamId || d.team?.id).filter(Boolean)
    );
    const directTeamNames = new Set(
      (draft.directAllocations || [])
        .map((d) => d.targetTeamName?.trim().toLowerCase())
        .filter(Boolean)
    );
    const defaultTeamIds =
      draft.participatingTeamIds && draft.participatingTeamIds.length > 0
        ? draft.participatingTeamIds
        : teams
            .filter(
              (t) =>
                !directTeamIds.has(t.id) &&
                !directTeamNames.has(String(t.name || '').trim().toLowerCase())
            )
            .map((t) => t.id);
    setSelectedTeamIds(defaultTeamIds);
    setAllocationFee(draft.allocationFee || 0);
    setCardBackUrl(draft.cardBackImageUrl || '');
    setCardFrontUrl(draft.cardFrontImageUrl || '');
    setCeremonyBgUrl(draft.ceremonyBgImageUrl || '');
    setIsPublicVisible(draft.status === 'NOT_CONFIGURED' ? true : Boolean(draft.isPublicVisible));

    if (
      draft.status === 'NOT_CONFIGURED' ||
      (draft.status === 'CONFIGURATION_IN_PROGRESS' && (draft.cards?.length || 0) === 0) ||
      draft.status === 'READY_FOR_REVEAL'
    ) {
      setSubTab('SETUP');
    }
  }, [draft?.id, draft?.tournamentId, draft?.categoryKey, draft?.version]);

  const { connected } = useMarqueeDraftSocket({
    tournamentId: activeTargetTournamentId,
    categoryKey: selectedCategory,
    token,
    onAnyMutation: () => {
      refetch();
    },
    onRevealCompleted: () => {
      refetch();
      confetti({ particleCount: 110, spread: 80, origin: { y: 0.6 } });
    }
  });

  const assets = useMemo(
    () =>
      getMarqueeAssetConfig({
        cardBackImageUrl: cardBackUrl || draft?.cardBackImageUrl,
        cardFrontImageUrl: cardFrontUrl || draft?.cardFrontImageUrl,
        ceremonyBgImageUrl: ceremonyBgUrl || draft?.ceremonyBgImageUrl
      }),
    [cardBackUrl, cardFrontUrl, ceremonyBgUrl, draft]
  );

  const isLockedOrLater =
    draft &&
    draft.status !== 'NOT_CONFIGURED' &&
    draft.status !== 'CONFIGURATION_IN_PROGRESS';

  const officialOrderLocked = hasOfficialMarqueeOrder(draft);
  const canDrawOrder = canDrawMarqueeRandomOrder(draft);
  const canLockConfig = canLockMarqueeConfiguration(draft);

  const directAllocations = draft?.directAllocations || [];
  const cardCount =
    draft?.requiredHiddenCount ??
    Math.max(selectedTeamIds.length, draft?.cards?.length || 0);

  const handleUploadAsset = async (
    target: 'back' | 'front' | 'ceremony',
    file: File | undefined
  ) => {
    if (!file) return;
    setBusyAction(`upload-${target}`);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res: any = await api.post(
        `/marquee-draft/host/tournaments/${activeTargetTournamentId}/assets/upload`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      const uploadedUrl = res?.data?.url;
      if (uploadedUrl) {
        if (target === 'back') setCardBackUrl(uploadedUrl);
        if (target === 'front') setCardFrontUrl(uploadedUrl);
        if (target === 'ceremony') setCeremonyBgUrl(uploadedUrl);
        setFeedback({ type: 'ok', text: 'Artwork uploaded cleanly.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Asset upload failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutoFillBlind = async () => {
    setBusyAction('auto-fill');
    setFeedback(null);
    try {
      const res: any = await api.post(
        `/marquee-draft/host/tournaments/${activeTargetTournamentId}/auto-fill`,
        {
          categoryKey: selectedCategory,
          allocationFee: Number(allocationFee) || 0,
          isPublicVisible
        }
      );
      await refetch();
      setFeedback({
        type: 'ok',
        text: res?.alreadyCompleted
          ? 'Allocations are already complete and locked against reshuffling. Trigger Grand Reveal when ready.'
          : 'Cryptographic server-side blind allocation complete! Identities remain sealed until Grand Reveal.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Blind auto-fill failed.'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareBlindCards = async (): Promise<MarqueeDraftSnapshotDto | null> => {
    setBusyAction('prepare-cards');
    setFeedback(null);
    try {
      const res: any = await api.post(
        `/marquee-draft/host/tournaments/${activeTargetTournamentId}/prepare-cards`,
        {
          categoryKey: selectedCategory,
          allocationFee: Number(allocationFee) || 0,
          isPublicVisible
        }
      );
      await refetch();
      setFeedback({
        type: 'ok',
        text: res?.alreadyPrepared
          ? 'Mystery cards are already prepared. Assign a franchise to each card below.'
          : 'Sealed mystery cards prepared! Click Assign Franchise on each card to map teams.'
      });
      return res?.data?.draft || null;
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Unable to prepare sealed mystery cards.'
      });
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenAssignFranchiseModal = async (card: any) => {
    let targetCard = card;
    if (
      !draft?.id ||
      String(card.id || '').startsWith('unallocated-card-') ||
      String(card.id || '').startsWith('placeholder-card-')
    ) {
      const preparedDraft = await handlePrepareBlindCards();
      const matched = preparedDraft?.cards?.find((c) => c.cardNumber === card.cardNumber);
      if (!matched) return;
      targetCard = matched;
    }
    setAssignModalCard(targetCard);
    setAssignModalTeamId(targetCard.selectedByTeamId || null);
    setAssignModalConfirmReassign(false);
    setAssignModalReason('');
    setAssignModalError(null);
  };

  const handleSubmitAssignFranchise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id || !assignModalCard) return;
    const previousTeamId = assignModalCard.selectedByTeamId || null;
    if (previousTeamId === assignModalTeamId) {
      setAssignModalCard(null);
      return;
    }
    if (previousTeamId && !assignModalConfirmReassign) {
      setAssignModalError('Confirm reassignment before changing or clearing an existing franchise.');
      return;
    }

    setBusyAction('assign-franchise');
    setAssignModalError(null);
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/assign-franchise`, {
        cardId: assignModalCard.id,
        teamId: assignModalTeamId,
        confirmReassign: Boolean(previousTeamId && assignModalConfirmReassign),
        reason: assignModalReason.trim() || undefined
      });
      const assignedTeamObj = assignModalTeamId
        ? teams.find((t) => t.id === assignModalTeamId)
        : null;
      const cardLabel = `#${String(assignModalCard.cardNumber).padStart(2, '0')}`;
      setAssignModalCard(null);
      await refetch();
      setFeedback({
        type: 'ok',
        text: assignedTeamObj
          ? `Mystery Card ${cardLabel} assigned to ${assignedTeamObj.name} (player remains sealed).`
          : `Franchise unassigned from Mystery Card ${cardLabel}.`
      });
    } catch (err: any) {
      setAssignModalError(
        err?.response?.data?.message || err.message || 'Unable to assign franchise to card.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetBlindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id || !resetBlindConfirmed) return;
    setBusyAction('reset-blind');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/reset`, {
        reason: resetBlindReason,
        confirmOverride: true
      });
      setShowResetBlindModal(false);
      setResetBlindReason('');
      setResetBlindConfirmed(false);
      await refetch();
      setFeedback({
        type: 'ok',
        text: 'Mystery card allocations reset cleanly with audit log. Run Auto-Fill to allocate again.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Failed to reset blind allocation.'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleLockConfig = async () => {
    if (!draft?.id) return;
    setBusyAction('lock');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/lock`, {});
      await refetch();
      setFeedback({
        type: 'ok',
        text: 'Configuration locked! Click Draw Random Order to generate and lock the selection order.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Unable to lock configuration.'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnlockConfig = async () => {
    if (!draft?.id) return;
    setBusyAction('unlock');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/unlock`, {});
      setSubTab('SETUP');
      setFeedback({ type: 'ok', text: 'Configuration unlocked for edits.' });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Unable to unlock configuration.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDrawRandomOrder = async () => {
    if (!draft?.id) return;
    setBusyAction('draw');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/draw-order`, {});
      await refetch();
      setSubTab('STAGE');
      setShowCeremonyModal(true);
      setFeedback({ type: 'ok', text: 'Cryptographically secure selection order drawn & saved!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to draw random order.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartSelection = async () => {
    if (!draft?.id) return;
    setBusyAction('start-selection');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/start-selection`, {});
      await refetch();
      setFeedback({ type: 'ok', text: 'Turn-based card selection is now LIVE!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Unable to start selection.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id) return;
    setBusyAction('reset');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/reset-order`, {
        reason: resetReason,
        confirmOverride: resetConfirmOverride
      });
      setShowResetOrderModal(false);
      setResetReason('');
      setResetConfirmOverride(false);
      await refetch();
      setFeedback({ type: 'ok', text: 'Selection order reset and logged in audit trail.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to reset order.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id) return;
    setBusyAction('override');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/override-turn`, {
        action: overrideAction,
        cardId: overrideAction === 'ASSIGN_CARD' ? overrideCardId : undefined,
        reason: overrideReason
      });
      setShowOverrideModal(false);
      setOverrideReason('');
      setOverrideCardId('');
      await refetch();
      setFeedback({ type: 'ok', text: 'Host turn override executed and logged.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Turn override failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTriggerGrandReveal = async () => {
    if (!draft?.id) return;
    setBusyAction('reveal');
    setFeedback(null);
    try {
      const res: any = await api.post(`/marquee-draft/host/drafts/${draft.id}/reveal`, {});
      setShowRevealConfirmModal(false);
      await refetch();
      if (!res?.alreadyRevealed) {
        confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 } });
      }
      setFeedback({
        type: 'ok',
        text: 'GRAND REVEAL COMPLETE! Review revealed players and click Finalize Allocations to deduct purses.'
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Grand reveal failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinalizeAllocations = async () => {
    if (!draft?.id) return;
    setBusyAction('finalize');
    setFeedback(null);
    try {
      const res: any = await api.post(`/marquee-draft/host/drafts/${draft.id}/finalize`, {});
      setShowFinalizeConfirmModal(false);
      await refetch();
      setFeedback({
        type: 'ok',
        text: res?.alreadyFinalized
          ? 'Draft allocations were already finalized cleanly (zero duplicate deductions).'
          : 'MARQUEE ALLOCATIONS FINALIZED! Squads updated and marquee prices deducted once.'
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Finalization failed.'
      });
      await refetch();
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRulesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id) return;
    setBusyAction('confirm-rules');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/confirm-rules`, {
        selectionMode: confirmRulesMode,
        reason: confirmRulesReason
      });
      setShowConfirmRulesModal(false);
      setConfirmRulesReason('');
      await refetch();
      setFeedback({
        type: 'ok',
        text: `${draft.categoryLabel} selection rules confirmed (${confirmRulesMode}).`
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.response?.data?.message || err.message || 'Unable to confirm selection rules.'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCorrectAllocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.id || !correctionTarget) return;
    setBusyAction('correct');
    setFeedback(null);
    try {
      await api.post(
        `/marquee-draft/host/drafts/${draft.id}/allocations/${correctionTarget.id}/correct`,
        {
          newPlayerId: correctionPlayerId,
          reason: correctionReason,
          confirmCorrection: correctionConfirmed
        }
      );
      setCorrectionTarget(null);
      setCorrectionPlayerId('');
      setCorrectionReason('');
      setCorrectionConfirmed(false);
      await refetch();
      setFeedback({ type: 'ok', text: 'Allocation corrected and audited cleanly.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Allocation correction failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleVisibility = async () => {
    if (!draft?.id) {
      setIsPublicVisible(!isPublicVisible);
      return;
    }
    setBusyAction('visibility');
    try {
      await api.patch(`/marquee-draft/host/drafts/${draft.id}/visibility`, {
        isPublicVisible: !draft.isPublicVisible
      });
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Unable to update public visibility.' });
    } finally {
      setBusyAction(null);
    }
  };

  const openManualAllocationModal = () => {
    const defaultTeamId =
      draft?.currentTurnTeamId ||
      draft?.selectionOrder?.find((o) => !o.hasSelected && !o.isSkipped)?.teamId ||
      '';
    const firstAvailableCard = (draft?.cards || []).find((c) => c.status === 'AVAILABLE');
    setManualTeamId(defaultTeamId);
    setManualCardId(firstAvailableCard?.id || '');
    setManualReason('');
    setManualOutOfTurnConfirmed(false);
    setManualAllocError(null);
    setShowFranchiseDropdown(false);
    setShowManualConfirmDialog(false);
    setShowManualAllocModal(true);
  };

  const handleExecuteManualAllocation = async () => {
    if (!draft?.id || !manualTeamId || !manualCardId || busyAction === 'manual-allocate') return;
    setBusyAction('manual-allocate');
    setManualAllocError(null);
    setFeedback(null);
    try {
      const targetTeam = draft.selectionOrder.find((o) => o.teamId === manualTeamId)?.team;
      const targetCard = draft.cards.find((c) => c.id === manualCardId);
      await api.post(`/marquee-draft/host/drafts/${draft.id}/manual-allocate`, {
        teamId: manualTeamId,
        cardId: manualCardId,
        reason: manualReason.trim() || undefined,
        confirmOutOfTurnOverride:
          manualTeamId !== draft.currentTurnTeamId ? manualOutOfTurnConfirmed : false
      });
      setShowManualConfirmDialog(false);
      setShowManualAllocModal(false);
      await refetch();
      const cardLabel = targetCard ? `Card ${String(targetCard.cardNumber).padStart(2, '0')}` : 'Mystery Card';
      setFeedback({
        type: 'ok',
        text: `${cardLabel} manually allocated to ${targetTeam?.name || 'Franchise'} by Host and synchronized across all screens.`
      });
    } catch (err: any) {
      setShowManualConfirmDialog(false);
      setManualAllocError(err?.response?.data?.message || err.message || 'Manual card allocation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDirectAssignConfirm = async (cardArg?: any) => {
    const targetCard = cardArg || directAssignCard;
    if (!draft?.id || !draft.currentTurnTeamId || !targetCard || busyAction === 'assign-card') return;
    setBusyAction('assign-card');
    setFeedback(null);
    try {
      const targetTeam = draft.currentTurnTeam;
      await api.post(`/marquee-draft/host/drafts/${draft.id}/manual-allocate`, {
        teamId: draft.currentTurnTeamId,
        cardId: targetCard.id,
        confirmOutOfTurnOverride: false
      });
      setDirectAssignCard(null);
      await refetch();
      setFeedback({
        type: 'ok',
        text: `Mystery Card #${String(targetCard.cardNumber).padStart(2, '0')} assigned to ${targetTeam?.name || 'current franchise'} and locked across all screens.`
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || err.message || 'Card assignment failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleUndoSelectionConfirm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft?.id || busyAction === 'undo-selection') return;
    setBusyAction('undo-selection');
    setFeedback(null);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/undo-selection`, {
        reason: undoReason.trim() || undefined
      });
      setShowUndoConfirmModal(false);
      setUndoReason('');
      await refetch();
      setFeedback({
        type: 'ok',
        text: 'Last Marquee card selection undone cleanly. Turn restored to that franchise.'
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.response?.data?.message || err.message || 'Undo selection failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  if (isLoading && !workspace) {
    return (
      <div className="parchment-surface rounded-3xl p-8 text-center text-royal-brown font-bold">
        Loading Mystery Marquee Player Draft Studio...
      </div>
    );
  }

  const categories = context?.categories || [
    { categoryKey: 'MEN', categoryLabel: "Men's", teamCount: teams.length, draftStatus: 'NOT_CONFIGURED' },
    { categoryKey: 'WOMEN', categoryLabel: "Women's", teamCount: teams.length, draftStatus: 'NOT_CONFIGURED' }
  ];

  const isRevealed = Boolean(draft?.isRevealed);
  const availableCards = (draft?.cards || []).filter((c) => c.status === 'AVAILABLE');
  const selectionsStarted =
    draft?.status === 'SELECTION_IN_PROGRESS' ||
    draft?.status === 'READY_FOR_REVEAL' ||
    (draft?.selectedCount || 0) > 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* ================================================================= */}
      {/* TOP BAR: CATEGORY SWITCHER + STATUS + LIVE SYNC                    */}
      {/* ================================================================= */}
      <div className="rounded-3xl bg-gradient-to-br from-[#650F13] via-[#4D0B10] to-[#34070A] border-2 border-[#B77B28] p-5 sm:p-6 text-[#FFF7E6] shadow-2xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#075C4C] border border-[#F0C56C]/60 text-[10px] font-black uppercase tracking-widest text-[#FFF7E6]">
              <Crown className="w-3.5 h-3.5 text-[#F0C56C]" />
              <span>HOST COMMAND • MYSTERY MARQUEE PLAYER DRAFT</span>
            </div>
            <h2 className="text-xl sm:text-3xl font-black font-display uppercase tracking-wide text-[#FFF7E6]">
              {context?.rootTournamentName || draft?.tournamentName || 'Tournament'} —{' '}
              {context?.activeCategory?.categoryLabel || selectedCategory} Draft
            </h2>
            <p className="text-xs text-[#F4D79D] font-medium">
              Independent category workflow • Private hidden card mappings • Strict turn-based selection • Simultaneous Grand Reveal
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sync Pill */}
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#240406] border border-[#B77B28]/60 text-[11px] font-black">
              <span
                className={`w-2 h-2 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>{connected ? 'LIVE SYNCED' : 'CONNECTING'}</span>
            </span>

            {/* Public Visibility Toggle */}
            <button
              type="button"
              onClick={handleToggleVisibility}
              disabled={busyAction === 'visibility'}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border flex items-center gap-1.5 cursor-pointer transition-all ${
                (draft?.id ? draft.isPublicVisible : isPublicVisible)
                  ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]'
                  : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50'
              }`}
            >
              {(draft?.id ? draft.isPublicVisible : isPublicVisible) ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Spectators Allowed</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Spectators Hidden</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAdminCardModal(true);
                loadAdminCardPlayers();
              }}
              className="px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border border-[#F0C56C]/70 bg-[#4A0B0F] hover:bg-[#650F13] text-[#F0C56C] flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Admin Players &amp; Pricing</span>
            </button>
          </div>
        </div>

        {/* Independent Category Switcher + Sub-navigation */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-[#B77B28]/35">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#F0C56C] mr-1">
              Category:
            </span>
            {categories.map((cat: any) => {
              const active = cat.categoryKey === selectedCategory;
              return (
                <button
                  key={cat.categoryKey}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.categoryKey);
                    setShowCeremonyModal(false);
                    setFeedback(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer flex items-center gap-2 ${
                    active
                      ? 'bg-gradient-to-b from-[#F0C56C] to-[#D99A27] text-[#3B090D] border-[#FFF7E6] shadow-md'
                      : 'bg-[#2A0609] text-[#F4D79D] border-[#B77B28]/50 hover:border-[#F0C56C]'
                  }`}
                >
                  <span>{cat.categoryLabel} Draft</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                      active ? 'bg-[#3B090D]/15 text-[#3B090D]' : 'bg-white/10 text-[#F0C56C]'
                    }`}
                  >
                    {cat.teamCount} Teams
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'STAGE', label: 'Live Draft Stage', icon: Sparkles },
              { id: 'CARDS', label: 'Card Players', icon: Crown },
              { id: 'SETUP', label: 'Blind Allocation', icon: Lock },
              { id: 'HISTORY', label: 'History & Corrections', icon: History }
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id as HostSubTab)}
                  className={`px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 border cursor-pointer transition-all ${
                    subTab === t.id
                      ? 'bg-[#075C4C] text-[#FFF7E6] border-[#F0C56C]'
                      : 'bg-[#2A0609]/80 text-[#F4D79D] border-[#B77B28]/40 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border-2 text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-950/90 border-emerald-400 text-emerald-100'
              : 'bg-red-950/90 border-red-400 text-red-100'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline text-[11px] cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Post-Reveal Duplicate / Existing Acquisition Conflict Diagnostics (A9) */}
      {finalizationConflicts.length > 0 && !draft?.isFinalized && (
        <div className="p-4 rounded-2xl border-2 border-amber-400 bg-amber-950/90 text-amber-100 space-y-2 text-xs shadow-lg">
          <div className="flex items-center gap-2 font-black uppercase tracking-wider text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Finalization Blocked — Existing Acquisition Conflict Detected</span>
          </div>
          <p className="text-amber-100/90">
            The following player(s) already have an active recorded purchase in this tournament. To protect purse integrity, finalization will not double-deduct or silently alter that purchase until explicitly reversed or resolved:
          </p>
          <div className="space-y-1.5">
            {finalizationConflicts.map((c: any, idx: number) => (
              <div
                key={`${c.playerId}-${idx}`}
                className="p-2.5 rounded-xl bg-black/30 border border-amber-400/40 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-black text-amber-200">{c.playerName}</span>{' '}
                  <span className="text-[11px] text-amber-300/90">
                    ({c.acquisitionType || 'AUCTION'})
                  </span>
                  <p className="text-[11px] text-amber-100/85 mt-0.5">{c.message}</p>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 font-mono text-[10px]">
                  {c.teamName || 'Existing Franchise'} • ₹{Number(c.amount || 0).toLocaleString()} ({c.acquisitionType || 'AUCTION'})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 1: SETUP & PRIVATE PLAYER-TO-CARD MAPPING                 */}
      {/* ================================================================= */}
      {subTab === 'SETUP' && (
        <div className="space-y-5">
          {draft?.selectionMode === 'PENDING_CONFIRMATION' && (
            <div className="rounded-2xl p-4 bg-gradient-to-r from-[#7A440B] via-[#650F13] to-[#3B090D] border-2 border-[#F0C56C] text-[#FFF7E6] flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-2.5 text-xs">
                <AlertTriangle className="w-5 h-5 text-[#F0C56C] shrink-0" />
                <div>
                  <p className="font-black uppercase tracking-wider text-[#F0C56C]">
                    Selection Rules Pending Administrator Confirmation
                  </p>
                  <p className="text-[#FFF7E6]/90">
                    {draft.categoryLabel} Marquee players are pre-staged at ₹30,000 each, but locking or starting selection is blocked until rules are confirmed.
                  </p>
                </div>
              </div>
              {draft.id && (
                <Button
                  variant="gold"
                  size="sm"
                  onClick={() => {
                    setConfirmRulesMode('HIDDEN_CARDS');
                    setConfirmRulesReason('');
                    setShowConfirmRulesModal(true);
                  }}
                >
                  Confirm Rules
                </Button>
              )}
            </div>
          )}

          {directAllocations.length > 0 && (
            <div className="parchment-surface rounded-2xl p-4 border-2 border-[#D99A27] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider">
                  CONFIRMED DIRECT ALLOCATIONS ({directAllocations.length})
                </span>
                <span className="text-[11px] font-bold text-[#6E3B1F]">
                  Excluded from hidden selection cards • Assigned directly upon franchise creation
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {directAllocations.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/70 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-black text-[#452016] truncate">
                        {d.player?.fullName || 'Marquee Player'}
                      </p>
                      <p className="text-[11px] font-bold text-[#075C4C] flex items-center gap-1.5 flex-wrap">
                        <span>→ {d.team?.name || d.targetTeamName || 'Pending Franchise'}</span>
                        {d.isLinkedTeam && (
                          <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase">
                            Allotted
                          </span>
                        )}
                        {!d.isLinkedTeam && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase">
                            Pending Franchise Creation
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="font-mono font-black text-[#8D1619] shrink-0">
                      ₹{d.allocationFee.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isLockedOrLater && canLockConfig && (
            <div className="parchment-surface rounded-2xl p-4 border-2 border-[#D99A27] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#452016]">
                <ShieldCheck className="w-4 h-4 text-[#075C4C]" />
                <span>
                  Draft cards ({draft?.cards?.length || 0}) match participating franchises ({selectedTeamIds.length}). Lock configuration to enable <strong>Draw Random Order</strong>.
                </span>
              </div>
              <Button
                variant="gold"
                size="sm"
                onClick={handleLockConfig}
                isLoading={busyAction === 'lock'}
                icon={<Lock className="w-3.5 h-3.5" />}
                className="font-black uppercase tracking-wider"
              >
                Lock Configuration
              </Button>
            </div>
          )}

          {isLockedOrLater && (
            <div className="parchment-surface rounded-2xl p-4 border-2 border-[#D99A27] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#452016]">
                <Lock className="w-4 h-4 text-[#8D1619]" />
                <span>
                  Configuration is currently <strong>{draft?.status.replace(/_/g, ' ')}</strong>.
                  {draft?.status === 'CONFIGURATION_LOCKED'
                    ? ' You can draw the official random selection order or unlock before drawing.'
                    : canDrawOrder
                      ? ' Cards are prepared — click Draw Random Order to generate & lock the official selection sequence.'
                      : ' Editing is locked because the selection order has already been drawn.'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canDrawOrder && (
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={handleDrawRandomOrder}
                    isLoading={busyAction === 'draw'}
                    icon={<Shuffle className="w-3.5 h-3.5" />}
                    className="font-black uppercase tracking-wider"
                  >
                    Draw Random Order
                  </Button>
                )}
                {draft?.status === 'CONFIGURATION_LOCKED' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleUnlockConfig}
                    isLoading={busyAction === 'unlock'}
                    icon={<Unlock className="w-3.5 h-3.5" />}
                  >
                    Unlock Configuration
                  </Button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Franchises, Fee & Canva Artwork */}
            <div className="lg:col-span-5 space-y-5">
              {/* Participating Franchises */}
              <div className="parchment-surface rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[#B77B28]/35 pb-2.5">
                  <div>
                    <h3 className="text-sm font-black uppercase text-[#452016] font-display">
                      1. Participating Franchises ({selectedTeamIds.length} / {teams.length})
                    </h3>
                    <p className="text-[11px] text-[#6E3B1F]">
                      1 sealed Mystery Card per participating franchise (direct allocations excluded automatically).
                    </p>
                  </div>
                </div>

                {teams.length === 0 ? (
                  <p className="text-xs text-[#8D1619] font-bold py-3">
                    No franchises registered in this tournament category yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {teams.map((team) => {
                      const isDirectAllocated = directAllocations.some(
                        (d) =>
                          d.teamId === team.id ||
                          d.team?.id === team.id ||
                          (d.targetTeamName &&
                            d.targetTeamName.trim().toLowerCase() ===
                              String(team.name || '').trim().toLowerCase())
                      );
                      const isPendingIdentity =
                        String(team.name || '').trim().toLowerCase() === 'pending';
                      const checked = !isDirectAllocated && selectedTeamIds.includes(team.id);
                      return (
                        <div
                          key={team.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all ${
                            checked
                              ? 'bg-[#FFFDF7] border-[#B77B28] shadow-xs'
                              : 'bg-[#FFF7E6]/50 border-[#B77B28]/30 opacity-85'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              disabled
                              readOnly
                              checked={checked}
                              className="accent-[#8D1619]"
                            />
                            <TeamShield
                              abbreviation={team.abbreviation}
                              name={team.name}
                              color={team.color}
                              logoUrl={team.logoUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-black text-[#452016] truncate">{team.name}</p>
                                {isDirectAllocated && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase">
                                    Direct Allocation
                                  </span>
                                )}
                                {isPendingIdentity && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 border border-amber-400 text-[9px] font-black uppercase">
                                    Awaiting Confirmation
                                  </span>
                                )}
                                {(!team.logoUrl || team.logoStatus === 'PENDING') && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase">
                                    Logo Pending
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-[#6E3B1F] block">
                                {team.ownerName ? `Owner: ${team.ownerName} • ` : ''}
                                Balance: ₹{Number(team.availableBalance).toLocaleString()} • Squad:{' '}
                                {team.squadCount}/{team.maxSquadLimit}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Allocation Fee & Ready-Made Official Card Design */}
              <div className="parchment-surface rounded-3xl p-5 space-y-4">
                <h3 className="text-sm font-black uppercase text-[#452016] font-display border-b border-[#B77B28]/35 pb-2">
                  2. Purse Fee &amp; Official Mystery Card Design
                </h3>

                <div>
                  <label className="block text-[11px] font-black uppercase text-[#452016] mb-1">
                    Marquee Allocation Fee (₹0 = Free Allocation)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={Boolean(isLockedOrLater)}
                    value={allocationFee}
                    onChange={(e) => setAllocationFee(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/70 text-sm font-black text-[#452016]"
                  />
                  <p className="text-[10px] text-[#6E3B1F] mt-1">
                    Displayed clearly to all franchise owners before selection begins. Deducted atomically on Grand Reveal.
                  </p>
                </div>

                {/* Official Ready-Made Default Template Preview */}
                <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border-2 border-[#D99A27] flex items-center gap-4 shadow-xs">
                  <div className="w-28 shrink-0">
                    <MysteryMarqueeCard
                      card={{ id: 'preview', cardNumber: 1, status: 'AVAILABLE' }}
                      categoryLabel={context?.activeCategory?.categoryLabel || selectedCategory}
                      assets={assets}
                      canSelect={false}
                      size="compact"
                    />
                  </div>
                  <div className="text-[11px] text-[#6E3B1F] space-y-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase tracking-wider">
                      <CheckCircle2 className="w-3 h-3 text-[#F0C56C]" />
                      <span>{assets.isCustomCardBack ? 'Custom Override Active' : 'Official Default Selected'}</span>
                    </span>
                    <p className="font-black text-[#452016] uppercase text-xs">
                      Official GKUG × AuctionOS Mystery Card
                    </p>
                    <p>
                      Ready-made built-in template — no upload or Canva link required. All {cardCount || 0} mystery cards use this exact card back with hidden identities until Grand Reveal.
                    </p>
                    {assets.isCustomCardBack && !isLockedOrLater && (
                      <button
                        type="button"
                        onClick={() => setCardBackUrl('')}
                        className="text-[10px] font-black uppercase text-[#8D1619] underline cursor-pointer"
                      >
                        Restore Official Default Card Back
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional Custom Artwork Override (Collapsed by default so workflow stays zero-friction) */}
                <details className="rounded-2xl border border-[#B77B28]/50 bg-[#FFF7E6]/60 p-3">
                  <summary className="text-[11px] font-black uppercase text-[#6E3B1F] cursor-pointer select-none">
                    Optional: Customize Card-Back or Reveal Frame Artwork
                  </summary>
                  <div className="space-y-3 pt-3">
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-black uppercase text-[#452016]">
                        Custom Mystery Card-Back Override (Leave blank for official default)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={Boolean(isLockedOrLater)}
                          placeholder="Leave blank to use official built-in card back"
                          value={cardBackUrl}
                          onChange={(e) => setCardBackUrl(e.target.value)}
                          className="flex-1 px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/70 text-xs text-[#452016]"
                        />
                        {!isLockedOrLater && (
                          <label className="px-3 py-2 rounded-xl bg-[#650F13] text-[#FFF7E6] text-[11px] font-black uppercase cursor-pointer flex items-center gap-1 shrink-0 hover:brightness-110">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => handleUploadAsset('back', e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-black uppercase text-[#452016]">
                        Player Reveal Card-Front Frame (Optional)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          disabled={Boolean(isLockedOrLater)}
                          placeholder="Optional reusable reveal frame artwork"
                          value={cardFrontUrl}
                          onChange={(e) => setCardFrontUrl(e.target.value)}
                          className="flex-1 px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/70 text-xs text-[#452016]"
                        />
                        {!isLockedOrLater && (
                          <label className="px-3 py-2 rounded-xl bg-[#650F13] text-[#FFF7E6] text-[11px] font-black uppercase cursor-pointer flex items-center gap-1 shrink-0 hover:brightness-110">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => handleUploadAsset('front', e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            </div>

            {/* Right Column: Blind Mystery Card Allocation Grid (zero player names/dropdowns pre-reveal) */}
            <div className="lg:col-span-7">
              <BlindAllocationPanel
                draft={draft}
                categoryKey={selectedCategory}
                categoryLabel={context?.activeCategory?.categoryLabel || selectedCategory}
                busyAction={busyAction}
                onAutoFill={handleAutoFillBlind}
                onPrepareCards={handlePrepareBlindCards}
                onAssignFranchise={handleOpenAssignFranchiseModal}
                onOpenReset={() => {
                  setResetBlindReason('');
                  setResetBlindConfirmed(false);
                  setShowResetBlindModal(true);
                }}
                onOpenReveal={() => setShowRevealConfirmModal(true)}
                onOpenFinalize={() => setShowFinalizeConfirmModal(true)}
              />
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: LIVE DRAFT STAGE (DRAW ORDER -> SELECTION -> REVEAL)   */}
      {/* ================================================================= */}
      {subTab === 'STAGE' && (
        <div className="space-y-5">
          {/* Status & Primary Host Action Strip */}
          <div className="parchment-surface rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#650F13] text-[#F0C56C] border border-[#D99A27] text-[10px] font-black uppercase tracking-wider">
                  {resolveBlindAllocationStageLabel(draft)}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider">
                  {draft?.selectedCount || 0} / {draft?.totalCards || 0} Cards Selected
                </span>
                {directAllocations.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#D99A27] text-[#3B090D] text-[10px] font-black uppercase tracking-wider">
                    +{directAllocations.length} Direct
                  </span>
                )}
                {draft?.selectionMode === 'PENDING_CONFIRMATION' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-400 text-[10px] font-black uppercase tracking-wider">
                    Rules Pending Confirmation
                  </span>
                )}
                {draft?.isFinalized ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider">
                    Finalized &amp; Purses Deducted
                  </span>
                ) : draft?.isRevealed ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-black uppercase tracking-wider">
                    Revealed • Awaiting Finalize
                  </span>
                ) : null}
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF7E6] border border-[#B77B28] text-[#452016] text-[10px] font-black uppercase">
                  Default Fee: ₹{(draft?.allocationFee || 0).toLocaleString()}
                </span>
              </div>

              {draft?.status === 'SELECTION_IN_PROGRESS' && draft.currentTurnTeam && (
                <p className="text-sm font-black text-[#8D1619] uppercase">
                  Active Turn: Position #{draft.currentTurnPosition} — {draft.currentTurnTeam.name}
                </p>
              )}
              {draft?.status === 'READY_FOR_REVEAL' && (
                <p className="text-sm font-black text-[#075C4C] uppercase">
                  All {draft.totalFranchises} franchises have locked their mystery cards! Ready for simultaneous Grand Reveal.
                </p>
              )}
              {draft?.status === 'REVEALED' && !draft.isFinalized && (
                <p className="text-sm font-black text-[#8D1619] uppercase">
                  All cards revealed! Click Finalize Allocations to assign players &amp; deduct franchise purses once.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {(draft?.status === 'NOT_CONFIGURED' ||
                (draft?.status === 'CONFIGURATION_IN_PROGRESS' && !canLockConfig)) && (
                <Button variant="primary" size="sm" onClick={() => setSubTab('SETUP')}>
                  Complete Draft Setup First
                </Button>
              )}

              {canLockConfig && (
                <>
                  <Button
                    variant="gold"
                    size="md"
                    onClick={handleLockConfig}
                    isLoading={busyAction === 'lock'}
                    icon={<Lock className="w-4 h-4" />}
                    className="font-black uppercase tracking-wider shadow-lg"
                  >
                    Lock Configuration
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setSubTab('SETUP')}>
                    Edit Draft Setup
                  </Button>
                </>
              )}

              {canDrawOrder && (
                <Button
                  variant="gold"
                  size="md"
                  onClick={handleDrawRandomOrder}
                  isLoading={busyAction === 'draw'}
                  icon={<Shuffle className="w-4 h-4" />}
                  className="font-black uppercase tracking-wider shadow-lg"
                >
                  Draw Random Order
                </Button>
              )}

              {draft?.status === 'ORDER_DRAWN' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowCeremonyModal(true)}
                    icon={<Sparkles className="w-3.5 h-3.5" />}
                  >
                    Replay Order Ceremony
                  </Button>
                  <Button
                    variant="emerald"
                    size="md"
                    onClick={handleStartSelection}
                    isLoading={busyAction === 'start-selection'}
                    icon={<Play className="w-4 h-4" />}
                  >
                    Start Card Selection
                  </Button>
                </>
              )}

              {draft?.status === 'SELECTION_IN_PROGRESS' && (
                <>
                  <button
                    type="button"
                    onClick={openManualAllocationModal}
                    className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#781B20] to-[#410B12] hover:brightness-110 border-2 border-[#D4AF37] text-[#F8E6AE] text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-lg cursor-pointer transition-all active:scale-95"
                  >
                    <UserCheck className="w-4 h-4 text-[#D4AF37]" />
                    <span>Assign Card (Override)</span>
                  </button>
                  {officialOrderLocked && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowCeremonyModal(true)}
                      icon={<Sparkles className="w-3.5 h-3.5" />}
                    >
                      View Order Board
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowOverrideModal(true)}
                    icon={<SkipForward className="w-3.5 h-3.5" />}
                  >
                    Host Turn Override
                  </Button>
                </>
              )}

              {(draft?.status === 'SELECTION_IN_PROGRESS' || draft?.status === 'READY_FOR_REVEAL') &&
                (draft?.selectedCount || 0) > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setUndoReason('');
                      setShowUndoConfirmModal(true);
                    }}
                    icon={<Undo2 className="w-3.5 h-3.5" />}
                  >
                    Undo Last Selection
                  </Button>
                )}

              {(draft?.status === 'ORDER_DRAWN' ||
                draft?.status === 'SELECTION_IN_PROGRESS' ||
                draft?.status === 'READY_FOR_REVEAL') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (draft?.cards?.some((c) => c.allocationMethod === 'AUTO_FILL')) {
                      setResetBlindReason('');
                      setResetBlindConfirmed(false);
                      setShowResetBlindModal(true);
                    } else {
                      setShowResetOrderModal(true);
                    }
                  }}
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                >
                  Reset Marquee Draft
                </Button>
              )}

              {draft?.status === 'READY_FOR_REVEAL' && (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setShowRevealConfirmModal(true)}
                  icon={<Sparkles className="w-4 h-4" />}
                  className="font-black uppercase tracking-wider shadow-xl"
                >
                  Grand Reveal
                </Button>
              )}

              {draft?.status === 'REVEALED' && !draft?.isFinalized && (
                <Button
                  variant="emerald"
                  size="md"
                  onClick={() => setShowFinalizeConfirmModal(true)}
                  isLoading={busyAction === 'finalize'}
                  icon={<CheckCircle2 className="w-4 h-4" />}
                  className="font-black uppercase tracking-wider shadow-xl"
                >
                  Finalize Allocations
                </Button>
              )}

              {draft && draft.cards.length > 0 && (
                <>
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => setShowFullscreenStage(true)}
                    icon={<Maximize2 className="w-3.5 h-3.5" />}
                  >
                    Full-Screen Stage
                  </Button>
                  <Link
                    href={`/marquee-draft/${activeTargetTournamentId}/stage?category=${encodeURIComponent(selectedCategory)}`}
                    target="_blank"
                    className="px-3 py-2 rounded-xl bg-[#2A0609] text-[#F0C56C] border border-[#B77B28]/70 text-[11px] font-black uppercase tracking-wider hover:brightness-110 inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Projector Tab</span>
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Selection Order Board + Mystery Card Grid */}
          {draft && draft.cards.length > 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Selection Order Panel */}
              <div className="xl:col-span-4 parchment-surface rounded-3xl p-5 space-y-3">
                <h3 className="text-sm font-black uppercase text-[#452016] font-display border-b border-[#B77B28]/35 pb-2 flex items-center justify-between gap-2">
                  <span>Selection Order ({draft.selectionOrder.length})</span>
                  {officialOrderLocked ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black uppercase">
                      Locked &amp; Synchronized
                    </span>
                  ) : canLockConfig ? (
                    <span className="text-[10px] font-mono text-[#8D1619]">Config Unlocked</span>
                  ) : (
                    <span className="text-[10px] font-mono text-[#8D1619]">Order Not Drawn</span>
                  )}
                </h3>

                {draft.selectionOrder.length === 0 ? (
                  <div className="space-y-3 py-3">
                    <p className="text-xs text-[#6E3B1F]">
                      {canDrawOrder
                        ? 'Click DRAW RANDOM ORDER to generate, lock, and synchronize the official selection order.'
                        : 'Lock configuration and click DRAW RANDOM ORDER to generate the selection order.'}
                    </p>
                    {canLockConfig && (
                      <Button
                        variant="gold"
                        size="sm"
                        onClick={handleLockConfig}
                        isLoading={busyAction === 'lock'}
                        icon={<Lock className="w-3.5 h-3.5" />}
                        className="w-full font-black uppercase tracking-wider shadow"
                      >
                        Lock Configuration
                      </Button>
                    )}
                    {canDrawOrder && (
                      <Button
                        variant="gold"
                        size="md"
                        onClick={handleDrawRandomOrder}
                        isLoading={busyAction === 'draw'}
                        icon={<Shuffle className="w-4 h-4" />}
                        className="w-full font-black uppercase tracking-wider shadow-lg"
                      >
                        Draw Random Order
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                    {!officialOrderLocked && (
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] font-bold text-amber-950 space-y-2">
                        <p>
                          Pre-draw franchise lineup — official random order has not been drawn or locked yet.
                        </p>
                        {canLockConfig && (
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={handleLockConfig}
                            isLoading={busyAction === 'lock'}
                            icon={<Lock className="w-3.5 h-3.5" />}
                            className="w-full font-black uppercase tracking-wider"
                          >
                            Lock Configuration
                          </Button>
                        )}
                      </div>
                    )}
                    {draft.selectionOrder.map((entry) => {
                      const isCurrent =
                        draft.status === 'SELECTION_IN_PROGRESS' &&
                        draft.currentTurnTeamId === entry.teamId;
                      const pickedCard = draft.cards.find((c) => c.selectedByTeamId === entry.teamId);
                      const isManualPick = pickedCard?.allocationMethod === 'MANUAL';
                      return (
                        <div
                          key={entry.id}
                          className={`p-3 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                            isCurrent
                              ? 'bg-gradient-to-r from-[#8D1619] to-[#650F13] text-[#FFF7E6] border-[#F0C56C] shadow-lg'
                              : entry.hasSelected
                                ? 'bg-emerald-50 border-emerald-300 text-[#452016]'
                                : 'bg-[#FFFDF7] border-[#B77B28]/50 text-[#452016]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg font-mono font-black text-xs flex items-center justify-center shrink-0 ${
                                isCurrent
                                  ? 'bg-[#F0C56C] text-[#3B090D]'
                                  : 'bg-[#650F13] text-[#FFF7E6]'
                              }`}
                            >
                              #{entry.position}
                            </span>
                            <TeamShield
                              abbreviation={entry.team.abbreviation}
                              name={entry.team.name}
                              color={entry.team.color}
                              logoUrl={entry.team.logoUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-black truncate block">{entry.team.name}</span>
                              {isManualPick && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mt-0.5 rounded bg-[#650F13] text-[#F8E6AE] border border-[#D4AF37] text-[8px] font-black uppercase tracking-wider">
                                  MANUALLY ALLOCATED
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                              isCurrent
                                ? 'bg-[#F0C56C] text-[#3B090D] animate-pulse'
                                : entry.hasSelected
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-[#F4D79D]/60 text-[#6E3B1F]'
                            }`}
                          >
                            {isCurrent ? 'SELECTING' : entry.hasSelected ? 'DONE' : 'WAITING'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Mystery Cards Grid */}
              <div className="xl:col-span-8 parchment-surface rounded-3xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-2">
                  <div>
                    <h3 className="text-sm font-black uppercase text-[#452016] font-display">
                      {isRevealed
                        ? `Grand Reveal Summary — ${draft.categoryLabel} Marquee Players`
                        : `Mystery Card Board (${draft.remainingCount} Available)`}
                    </h3>
                    {draft.status === 'SELECTION_IN_PROGRESS' && draft.currentTurnTeam && (
                      <p className="text-[11px] font-bold text-[#075C4C] mt-0.5">
                        Click any available Mystery Card to assign it to {draft.currentTurnTeam.name} (Position #{draft.currentTurnPosition}).
                      </p>
                    )}
                  </div>
                  {!isRevealed && (
                    <span className="text-[10px] font-bold text-[#6E3B1F]">
                      Identities remain sealed until Grand Reveal
                    </span>
                  )}
                </div>

                {directAllocations.length > 0 && (
                  <div className="p-3 rounded-2xl bg-[#FFFDF7] border-2 border-[#D99A27] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-[9px] font-black uppercase tracking-wider text-[#8D1619] block">
                        Confirmed Direct Marquee Allocation (Excluded from Hidden Cards)
                      </span>
                      {directAllocations.map((d) => (
                        <p key={d.id} className="font-black text-[#452016]">
                          {d.player?.fullName || 'Marquee Player'} →{' '}
                          <span className="text-[#075C4C]">
                            {d.team?.name || d.targetTeamName || 'Pending Franchise'}
                          </span>{' '}
                          <span className="font-mono text-[#8D1619]">
                            (₹{d.allocationFee.toLocaleString()})
                          </span>
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {draft.cards.map((card) => (
                    <MysteryMarqueeCard
                      key={card.id}
                      card={
                        isRevealed
                          ? card
                          : { ...card, player: null, playerId: null }
                      }
                      categoryLabel={draft.categoryLabel}
                      assets={assets}
                      allocationFee={draft.allocationFee}
                      showManualBadge={true}
                      canSelect={
                        draft.status === 'SELECTION_IN_PROGRESS' &&
                        Boolean(draft.currentTurnTeamId) &&
                        card.status === 'AVAILABLE'
                      }
                      isSelectingBusy={busyAction === 'assign-card'}
                      onSelectCard={(chosen) => setDirectAssignCard(chosen)}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB: VISUAL CARD-TO-PLAYER ASSIGNMENT & PRICING STUDIO        */}
      {/* ================================================================= */}
      {subTab === 'CARDS' && (
        <div className="parchment-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-3">
            <div>
              <h3 className="text-base font-black uppercase text-[#452016] font-display">
                Marquee Card Player Assignment — {draft?.categoryLabel || selectedCategory}
              </h3>
              <p className="text-xs text-[#6E3B1F]">
                Select any marquee card below, assign or swap an eligible player, save to the database, and sync with the spectator board.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={loadAdminCardPlayers}
              isLoading={adminCardsLoading}
            >
              Refresh Cards
            </Button>
          </div>
          {renderCardPlayerAssignmentStudio()}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: MARQUEE DRAFT HISTORY & HOST ALLOCATION CORRECTIONS    */}
      {/* ================================================================= */}
      {subTab === 'HISTORY' && (
        <div className="space-y-5">
          {/* Allocations Table */}
          <div className="parchment-surface rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-3">
              <div>
                <h3 className="text-base font-black uppercase text-[#452016] font-display">
                  Marquee Draft Allocations ({draft?.allocations?.length || 0})
                </h3>
                <p className="text-xs text-[#6E3B1F]">
                  Authoritative record of revealed marquee allocations, timestamps, purse fees, and host corrections.
                </p>
              </div>
            </div>

            {!draft?.allocations || draft.allocations.length === 0 ? (
              <p className="text-xs text-[#6E3B1F] py-6 text-center">
                No marquee allocations recorded for {context?.activeCategory?.categoryLabel || selectedCategory} yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#B77B28]/50 text-[10px] font-black uppercase text-[#6E3B1F]">
                      <th className="py-2 pr-3">Pos</th>
                      <th className="py-2 pr-3">Card</th>
                      <th className="py-2 pr-3">Franchise</th>
                      <th className="py-2 pr-3">Allocated Player</th>
                      <th className="py-2 pr-3">Fee</th>
                      <th className="py-2 pr-3">Method</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Timestamps</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#B77B28]/25">
                    {draft.allocations.map((alloc) => (
                      <tr key={alloc.id} className="hover:bg-white/40">
                        <td className="py-2.5 pr-3 font-mono font-black">
                          #{alloc.selectionPosition || '-'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-bold">
                          Card #{alloc.cardNumber || '-'}
                        </td>
                        <td className="py-2.5 pr-3 font-black text-[#452016]">
                          {alloc.team.name}
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-[#8D1619]">
                          {alloc.player.fullName}
                          <span className="block text-[10px] text-[#6E3B1F] font-normal">
                            {String(alloc.player.role).replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-bold">
                          ₹{alloc.allocationFee.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-3">
                          {alloc.allocationMethod === 'MANUAL' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#650F13] text-[#F8E6AE] border border-[#D4AF37] text-[9px] font-black uppercase">
                              <UserCheck className="w-2.5 h-2.5 text-[#D4AF37]" />
                              <span>MANUALLY ALLOCATED</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#FFF7E6] border border-[#B77B28]/50 text-[#6E3B1F] text-[9px] font-bold uppercase">
                              OWNER PICK
                            </span>
                          )}
                          {alloc.allocationReason && (
                            <span className="block text-[10px] text-[#6E3B1F] mt-0.5">
                              {alloc.allocationReason}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                              alloc.status === 'MARQUEE_ALLOCATED'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-800 border border-amber-300'
                            }`}
                          >
                            {alloc.status}
                          </span>
                          {alloc.correctionReason && (
                            <span className="block text-[10px] text-[#6E3B1F] mt-0.5">
                              Reason: {alloc.correctionReason}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-[10px] text-[#6E3B1F]">
                          <div>Selected: {alloc.selectedAt ? new Date(alloc.selectedAt).toLocaleString() : '-'}</div>
                          <div>Revealed: {alloc.revealedAt ? new Date(alloc.revealedAt).toLocaleString() : '-'}</div>
                        </td>
                        <td className="py-2.5 text-right">
                          {alloc.status === 'MARQUEE_ALLOCATED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectionTarget(alloc);
                                setCorrectionPlayerId('');
                                setCorrectionReason('');
                                setCorrectionConfirmed(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#650F13] text-[#FFF7E6] text-[10px] font-black uppercase hover:brightness-110 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Correct</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Audit Log Feed */}
          <div className="parchment-surface rounded-3xl p-5 space-y-3">
            <h3 className="text-sm font-black uppercase text-[#452016] font-display border-b border-[#B77B28]/35 pb-2">
              Immutable Audit Trail ({auditLogs.length})
            </h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-[#6E3B1F]">No audit entries recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/45 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <span className="px-2 py-0.5 rounded bg-[#650F13] text-[#F0C56C] font-mono text-[10px] font-black uppercase mr-2">
                        {log.action}
                      </span>
                      <span className="font-bold text-[#452016]">
                        {log.actor?.fullName || 'System'} ({log.actor?.role || 'HOST'})
                      </span>
                      {log.reason && (
                        <p className="text-[11px] text-[#8D1619] mt-1 font-semibold">
                          Reason: {log.reason}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-[#6E3B1F] shrink-0">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS                                                            */}
      {/* ================================================================= */}

      {/* Blind Reset Confirmation Modal */}
      <Modal
        isOpen={showResetBlindModal}
        onClose={() => setShowResetBlindModal(false)}
        title="Confirm Blind Allocation Reset"
      >
        <form onSubmit={handleResetBlindSubmit} className="space-y-4 text-[#452016]">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950">
            This clears all pre-reveal masked mystery card assignments (direct allocations such as GCC Legends stay intact) and logs the reset in the audit trail.
          </div>
          <div>
            <label className="block text-xs font-black uppercase text-[#452016] mb-1">
              Mandatory Audit Reason (min 5 characters)
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={resetBlindReason}
              onChange={(e) => setResetBlindReason(e.target.value)}
              placeholder="e.g. Re-running blind shuffle prior to ceremony"
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-[#8D1619] cursor-pointer">
            <input
              type="checkbox"
              required
              checked={resetBlindConfirmed}
              onChange={(e) => setResetBlindConfirmed(e.target.checked)}
            />
            <span>Confirm resetting pre-reveal blind allocations and recording audit entry.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowResetBlindModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={busyAction === 'reset-blind'}
              icon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Confirm Reset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Random Order Ceremony Modal */}
      <RandomOrderCeremonyModal
        isOpen={showCeremonyModal}
        categoryLabel={draft?.categoryLabel || selectedCategory}
        tournamentName={context?.rootTournamentName || draft?.tournamentName || 'Tournament'}
        selectionOrder={draft?.selectionOrder || []}
        ceremonyBgImageUrl={assets.ceremonyBgImageUrl}
        isHost={true}
        isOrderLocked={officialOrderLocked}
        canDrawOrder={canDrawOrder}
        drawOrderBusy={busyAction === 'draw'}
        onDrawOrder={handleDrawRandomOrder}
        canStartSelection={draft?.status === 'ORDER_DRAWN'}
        onStartSelection={handleStartSelection}
        onClose={() => setShowCeremonyModal(false)}
      />

      {/* Grand Reveal Confirmation Modal */}
      <Modal
        isOpen={showRevealConfirmModal}
        onClose={() => setShowRevealConfirmModal(false)}
        title="Confirm Simultaneous Grand Reveal"
      >
        <div className="space-y-4">
          <p className="text-sm font-bold text-[#452016]">
            All franchises have selected their mystery marquee player. Are you ready to reveal all players simultaneously?
          </p>
          <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#6E3B1F] space-y-1">
            <p>• All {draft?.totalCards || 0} mystery cards will flip simultaneously across Host, Owner &amp; Spectator views.</p>
            <p>• Stage A reveal exposes player identities, franchises, and individual marquee prices without deducting purses yet.</p>
            <p>• Click Finalize Allocations afterwards to add marquee players to squads and deduct each marquee price once.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowRevealConfirmModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleTriggerGrandReveal}
              isLoading={busyAction === 'reveal'}
              icon={<Sparkles className="w-4 h-4" />}
            >
              Confirm &amp; Reveal All Players
            </Button>
          </div>
        </div>
      </Modal>

      {/* Finalize Allocations Confirmation Modal */}
      <Modal
        isOpen={showFinalizeConfirmModal}
        onClose={() => setShowFinalizeConfirmModal(false)}
        title="Finalize Marquee Allocations & Deduct Purses"
      >
        <div className="space-y-4 text-[#452016]">
          <p className="text-sm font-bold">
            Commit revealed marquee picks and confirmed direct allocations to franchise squads?
          </p>
          <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#6E3B1F] space-y-1">
            <p>• Each franchise purse will be deducted once by its assigned player&apos;s individual marquee price (₹20,000 or ₹30,000).</p>
            <p>• Allocated marquee players will be marked MARQUEE_ALLOCATED and withdrawn from the regular auction pool.</p>
            <p>• This action is idempotent and prevents double purse deduction.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowFinalizeConfirmModal(false)}>
              Cancel
            </Button>
            <Button
              variant="emerald"
              size="sm"
              onClick={handleFinalizeAllocations}
              isLoading={busyAction === 'finalize'}
              icon={<CheckCircle2 className="w-4 h-4" />}
            >
              Confirm &amp; Finalize Allocations
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Rules Modal (e.g. Legends Pending Confirmation) */}
      <Modal
        isOpen={showConfirmRulesModal}
        onClose={() => setShowConfirmRulesModal(false)}
        title={`Confirm ${draft?.categoryLabel || selectedCategory} Selection Rules`}
      >
        <form onSubmit={handleConfirmRulesSubmit} className="space-y-4 text-[#452016]">
          <div>
            <label className="block text-xs font-black uppercase mb-1">
              Selection Mode
            </label>
            <select
              value={confirmRulesMode}
              onChange={(e) => setConfirmRulesMode(e.target.value as 'HIDDEN_CARDS' | 'DIRECT_ONLY')}
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs font-bold bg-[#FFFDF7]"
            >
              <option value="HIDDEN_CARDS">HIDDEN_CARDS (Turn-by-Turn Hidden Cards)</option>
              <option value="DIRECT_ONLY">DIRECT_ONLY (Direct Franchise Allocations Only)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-black uppercase mb-1">
              Administrator Confirmation Reason
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={confirmRulesReason}
              onChange={(e) => setConfirmRulesReason(e.target.value)}
              placeholder="e.g. Legends 3-franchise selection rules approved by committee"
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowConfirmRulesModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={busyAction === 'confirm-rules'}>
              Confirm &amp; Unlock Draft
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Order Modal */}
      <Modal
        isOpen={showResetOrderModal}
        onClose={() => setShowResetOrderModal(false)}
        title="Authorized Order Reset"
      >
        <form onSubmit={handleResetOrderSubmit} className="space-y-4">
          {selectionsStarted && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-900">
              Warning: Selections have already started. Resetting the order will clear existing card selections and record a host override audit log.
            </div>
          )}
          <div>
            <label className="block text-xs font-black uppercase text-[#452016] mb-1">
              Mandatory Audit Reason
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={resetReason}
              onChange={(e) => setResetReason(e.target.value)}
              placeholder="Explain why the order is being reset..."
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
            />
          </div>
          {selectionsStarted && (
            <label className="flex items-center gap-2 text-xs font-bold text-[#8D1619] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={resetConfirmOverride}
                onChange={(e) => setResetConfirmOverride(e.target.checked)}
              />
              <span>I confirm overriding in-progress selections and logging this action.</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowResetOrderModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={busyAction === 'reset'}>
              Confirm Reset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Host Turn Override Modal */}
      <Modal
        isOpen={showOverrideModal}
        onClose={() => setShowOverrideModal(false)}
        title="Host Exceptional Turn Override"
      >
        <form onSubmit={handleOverrideSubmit} className="space-y-4">
          <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#452016]">
            Current Turn: <strong>{draft?.currentTurnTeam?.name}</strong> (Position #{draft?.currentTurnPosition})
          </div>
          <div>
            <label className="block text-xs font-black uppercase text-[#452016] mb-1">
              Override Action
            </label>
            <select
              value={overrideAction}
              onChange={(e) => setOverrideAction(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs font-bold"
            >
              <option value="DEFER_TO_END">Defer Turn to End of Queue (Skip Temporarily)</option>
              <option value="ASSIGN_CARD">Assign Available Mystery Card on Franchise Behalf</option>
            </select>
          </div>
          {overrideAction === 'ASSIGN_CARD' && (
            <div>
              <label className="block text-xs font-black uppercase text-[#452016] mb-1">
                Select Mystery Card
              </label>
              <select
                required
                value={overrideCardId}
                onChange={(e) => setOverrideCardId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs font-bold"
              >
                <option value="">-- Choose Available Card --</option>
                {availableCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    Mystery Card #{c.cardNumber}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-black uppercase text-[#452016] mb-1">
              Mandatory Audit Reason
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="e.g. Owner requested host assistance after technical issue"
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowOverrideModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={busyAction === 'override'}>
              Execute Audited Override
            </Button>
          </div>
        </form>
      </Modal>

      {/* Allocation Correction Modal */}
      <Modal
        isOpen={Boolean(correctionTarget)}
        onClose={() => setCorrectionTarget(null)}
        title="Audited Marquee Allocation Correction"
      >
        {correctionTarget && (
          <form onSubmit={handleCorrectAllocationSubmit} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs space-y-1">
              <p>
                <strong>Franchise:</strong> {correctionTarget.team.name}
              </p>
              <p>
                <strong>Current Player:</strong> {correctionTarget.player.fullName}
              </p>
            </div>
            <div>
              <label className="block text-xs font-black uppercase text-[#452016] mb-1">
                Replacement Eligible Player
              </label>
              <select
                required
                value={correctionPlayerId}
                onChange={(e) => setCorrectionPlayerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs font-bold"
              >
                <option value="">-- Select Replacement Player --</option>
                {postRevealReplacementPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.playerNumber ? `#${p.playerNumber} ` : ''}
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-black uppercase text-[#452016] mb-1">
                Mandatory Audit Correction Reason
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Explain the correction..."
                className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold text-[#8D1619] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={correctionConfirmed}
                onChange={(e) => setCorrectionConfirmed(e.target.checked)}
              />
              <span>Confirm swapping player in squad, player pool, and purse ledger.</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCorrectionTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={busyAction === 'correct'}>
                Confirm Correction
              </Button>
            </div>
          </form>
        )}
      </Modal>
      {/* Dedicated Full-Screen Live Selection & Grand Reveal Stage */}
      {showFullscreenStage && draft && (
        <MarqueeLiveStageFullscreen
          draft={draft}
          categories={categories}
          connected={connected}
          isHost={true}
          selectingBusy={busyAction === 'assign-card'}
          hostActionBusy={busyAction}
          onSelectCategory={(catKey) => {
            setSelectedCategory(catKey);
            setShowCeremonyModal(false);
            setFeedback(null);
          }}
          onHostLockConfig={handleLockConfig}
          onHostDrawOrder={handleDrawRandomOrder}
          onHostStartSelection={handleStartSelection}
          onHostAssignCard={(chosen) => handleDirectAssignConfirm(chosen)}
          onHostUndoSelection={() => {
            setUndoReason('');
            setShowUndoConfirmModal(true);
          }}
          onHostResetDraft={() => setShowResetOrderModal(true)}
          onHostTriggerReveal={() => setShowRevealConfirmModal(true)}
          onHostFinalizeDraft={() => setShowFinalizeConfirmModal(true)}
          onHostOpenManualAllocate={openManualAllocationModal}
          onExit={() => setShowFullscreenStage(false)}
        />
      )}

      {/* ================================================================= */}
      {/* HOST CONFIRMATION MODAL: ASSIGN MARQUEE CARD TO CURRENT FRANCHISE */}
      {/* ================================================================= */}
      <Modal
        isOpen={Boolean(directAssignCard)}
        onClose={() => setDirectAssignCard(null)}
        title="Confirm Marquee Card Assignment"
      >
        {directAssignCard && draft?.currentTurnTeam && (
          <div className="space-y-4 text-[#452016]">
            <div className="p-4 rounded-2xl bg-gradient-to-r from-[#650F13] to-[#3B090D] border-2 border-[#D99A27] text-[#FFF7E6] flex items-center gap-3">
              <TeamShield
                abbreviation={draft.currentTurnTeam.abbreviation}
                name={draft.currentTurnTeam.name}
                color={draft.currentTurnTeam.color}
                logoUrl={draft.currentTurnTeam.logoUrl}
                size="md"
                customSize={{ width: 44, height: 44 }}
              />
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#F0C56C] block">
                  Position #{draft.currentTurnPosition} • Mystery Card #{String(directAssignCard.cardNumber).padStart(2, '0')}
                </span>
                <p className="text-base font-black uppercase font-display leading-snug break-words">
                  Assign this Marquee Card to {draft.currentTurnTeam.name}?
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#6E3B1F] space-y-1">
              <p>• Card #{String(directAssignCard.cardNumber).padStart(2, '0')} will immediately lock with {draft.currentTurnTeam.name}&apos;s logo.</p>
              <p>• Player identity remains sealed until the Host starts Grand Reveal.</p>
              <p>• The draft will automatically advance to the next franchise&apos;s turn.</p>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDirectAssignCard(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleDirectAssignConfirm()}
                isLoading={busyAction === 'assign-card'}
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                Assign Card to {draft.currentTurnTeam.name}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ================================================================= */}
      {/* HOST CONFIRMATION MODAL: UNDO LAST SELECTION                      */}
      {/* ================================================================= */}
      <Modal
        isOpen={showUndoConfirmModal}
        onClose={() => setShowUndoConfirmModal(false)}
        title="Undo Last Marquee Selection"
      >
        <form onSubmit={handleUndoSelectionConfirm} className="space-y-4 text-[#452016]">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950">
            This will revert the most recently assigned hidden Marquee Card back to AVAILABLE and restore the turn back to that franchise.
          </div>
          <div>
            <label className="block text-xs font-black uppercase text-[#452016] mb-1">
              Reason (Optional)
            </label>
            <input
              type="text"
              value={undoReason}
              onChange={(e) => setUndoReason(e.target.value)}
              placeholder="e.g. Host clicked wrong card number"
              className="w-full px-3 py-2 rounded-xl border border-[#B77B28] text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowUndoConfirmModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={busyAction === 'undo-selection'}
              icon={<Undo2 className="w-4 h-4" />}
            >
              Confirm Undo Selection
            </Button>
          </div>
        </form>
      </Modal>

      {/* ================================================================= */}
      {/* MANUAL CARD ALLOCATION FALLBACK MODAL                             */}
      {/* ================================================================= */}
      <Modal
        isOpen={showManualAllocModal}
        onClose={() => {
          setShowManualAllocModal(false);
          setShowFranchiseDropdown(false);
        }}
        title="Manual Mystery Card Allocation (Host Fallback)"
        maxWidth="4xl"
      >
        {draft && (() => {
          const selectedOrderEntry = draft.selectionOrder.find((o) => o.teamId === manualTeamId) || null;
          const selectedCardObj = draft.cards.find((c) => c.id === manualCardId) || null;
          const isCurrentTurnSelected = Boolean(manualTeamId && manualTeamId === draft.currentTurnTeamId);
          const isOutOfTurn = Boolean(manualTeamId && !isCurrentTurnSelected);
          const selectedCardNumPadded = selectedCardObj
            ? String(selectedCardObj.cardNumber).padStart(2, '0')
            : '--';
          const canConfirmManual = Boolean(
            manualTeamId &&
              manualCardId &&
              selectedOrderEntry &&
              !selectedOrderEntry.hasSelected &&
              selectedCardObj?.status === 'AVAILABLE' &&
              (!isOutOfTurn || (manualOutOfTurnConfirmed && manualReason.trim().length >= 5))
          );

          return (
            <div className="space-y-5 text-[#452016]">
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#781B20] to-[#410B12] border border-[#D4AF37] text-[#FFF7E6] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37] flex items-center justify-center shrink-0">
                    <UserCheck className="w-4 h-4 text-[#F8E6AE]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-wider text-[#F8E6AE]">
                      Fallback Allocation by Host
                    </p>
                    <p className="text-[11px] text-[#F4D79D]">
                      Allocates a card on behalf of a franchise if their dashboard or network is unavailable.
                    </p>
                  </div>
                </div>
                {draft.currentTurnTeam && (
                  <span className="px-2.5 py-1 rounded-full bg-[#075C4C] border border-[#D4AF37]/70 text-[10px] font-black uppercase shrink-0">
                    Turn #{draft.currentTurnPosition}: {draft.currentTurnTeam.abbreviation}
                  </span>
                )}
              </div>

              {manualAllocError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-700" />
                  <span>{manualAllocError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left Column: Select Franchise & Mystery Card */}
                <div className="lg:col-span-7 space-y-4">
                  {/* 1. Select Franchise (Custom Dropdown with Logo, Name, Position, Status) */}
                  <div className="space-y-1.5 relative">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#452016]">
                      1. Select Franchise
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowFranchiseDropdown((v) => !v)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FFFDF7] border-2 border-[#B77B28] text-left flex items-center justify-between gap-2 cursor-pointer hover:border-[#781B20]"
                    >
                      {selectedOrderEntry ? (
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="px-2 py-0.5 rounded bg-[#650F13] text-[#F8E6AE] font-mono text-[10px] font-black shrink-0">
                            #{selectedOrderEntry.position}
                          </span>
                          <TeamShield abbreviation={selectedOrderEntry.team.abbreviation} name={selectedOrderEntry.team.name} color={selectedOrderEntry.team.color} logoUrl={selectedOrderEntry.team.logoUrl} size="sm" customSize={{ width: 24, height: 24 }} />
                          <span className="text-xs font-black truncate">{selectedOrderEntry.team.name}</span>
                          {isCurrentTurnSelected && (
                            <span className="px-1.5 py-0.5 rounded bg-[#075C4C] text-[#FFF7E6] text-[9px] font-black uppercase shrink-0">
                              ACTIVE TURN
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-[#6E3B1F]">-- Choose Participating Franchise --</span>
                      )}
                      <ChevronDown className="w-4 h-4 text-[#6E3B1F] shrink-0" />
                    </button>

                    {showFranchiseDropdown && (
                      <div className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto rounded-2xl bg-[#FFFDF7] border-2 border-[#D4AF37] shadow-2xl divide-y divide-[#B77B28]/25">
                        {draft.selectionOrder.map((entry) => {
                          const isTurn = entry.teamId === draft.currentTurnTeamId;
                          const isSelectedItem = entry.teamId === manualTeamId;
                          const disabled = entry.hasSelected || entry.isSkipped;
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setManualTeamId(entry.teamId);
                                setManualOutOfTurnConfirmed(false);
                                setManualAllocError(null);
                                setShowFranchiseDropdown(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors ${
                                disabled
                                  ? 'bg-[#F4D79D]/30 opacity-60 cursor-not-allowed'
                                  : isSelectedItem
                                    ? 'bg-[#FFF3D6] cursor-pointer'
                                    : 'hover:bg-[#FFF7E6] cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-6 h-6 rounded-lg bg-[#650F13] text-[#F8E6AE] font-mono text-[10px] font-black flex items-center justify-center shrink-0">
                                  #{entry.position}
                                </span>
                                <TeamShield abbreviation={entry.team.abbreviation} name={entry.team.name} color={entry.team.color} logoUrl={entry.team.logoUrl} size="sm" customSize={{ width: 24, height: 24 }} />
                                <span className="text-xs font-black text-[#452016] truncate">
                                  {entry.team.name}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                                  entry.hasSelected
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : isTurn
                                      ? 'bg-[#075C4C] text-[#FFF7E6]'
                                      : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {entry.hasSelected
                                  ? 'Already Selected'
                                  : isTurn
                                    ? 'Current Turn'
                                    : 'Pending'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Out-of-Turn Override Warning & Confirmation */}
                  {isOutOfTurn && (
                    <div className="p-3 rounded-2xl bg-amber-50 border-2 border-amber-400 text-xs space-y-2">
                      <p className="font-black text-amber-950 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Selected franchise is NOT currently on turn</span>
                      </p>
                      <p className="text-[11px] text-amber-900">
                        Active turn belongs to <strong>{draft.currentTurnTeam?.name}</strong> (Position #
                        {draft.currentTurnPosition}). Selecting another franchise requires explicit host override confirmation and a mandatory audit reason.
                      </p>
                      <label className="flex items-center gap-2 font-bold text-[#781B20] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={manualOutOfTurnConfirmed}
                          onChange={(e) => setManualOutOfTurnConfirmed(e.target.checked)}
                          className="accent-[#781B20]"
                        />
                        <span>Confirm host eligibility override &amp; audit logging</span>
                      </label>
                    </div>
                  )}

                  {/* 2. Select Mystery Card */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#452016]">
                      2. Select Mystery Card ({availableCards.length} Available)
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                      {draft.cards.map((card) => {
                        const cNum = String(card.cardNumber).padStart(2, '0');
                        const isAvail = card.status === 'AVAILABLE';
                        const isChosen = card.id === manualCardId;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            disabled={!isAvail}
                            onClick={() => setManualCardId(card.id)}
                            className={`px-2.5 py-2 rounded-xl border text-center transition-all ${
                              !isAvail
                                ? 'bg-[#F4D79D]/30 border-[#B77B28]/30 text-[#6E3B1F]/60 cursor-not-allowed'
                                : isChosen
                                  ? 'bg-gradient-to-b from-[#781B20] to-[#410B12] border-2 border-[#D4AF37] text-[#F8E6AE] shadow-md cursor-pointer'
                                  : 'bg-[#FFFDF7] border-[#B77B28]/60 hover:border-[#781B20] text-[#452016] cursor-pointer'
                            }`}
                          >
                            <span className="block font-mono text-xs font-black">
                              Card {cNum}
                            </span>
                            <span className="block text-[9px] font-bold uppercase truncate">
                              {isAvail ? 'Available' : card.selectedByTeam?.abbreviation || 'Locked'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional / Mandatory Reason */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#452016]">
                      Reason for Manual Allocation {isOutOfTurn ? '(Required, min 5 chars)' : '(Optional, recommended)'}
                    </label>
                    <input
                      type="text"
                      value={manualReason}
                      onChange={(e) => setManualReason(e.target.value)}
                      placeholder="e.g. Owner network disconnected during turn"
                      className="w-full px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28] text-xs font-medium text-[#452016]"
                    />
                  </div>
                </div>

                {/* Right Column: Visual Preview + Allocation Summary */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="p-3 rounded-2xl bg-[#FFF7E6] border border-[#B77B28]/60 flex flex-col items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#6E3B1F]">
                      Selected Card Preview
                    </span>
                    <div className="w-36">
                      <MysteryMarqueeCard
                        card={
                          selectedCardObj
                            ? { ...selectedCardObj, player: null, playerId: null }
                            : { id: 'manual-preview', cardNumber: 1, status: 'AVAILABLE' }
                        }
                        categoryLabel={draft.categoryLabel}
                        assets={assets}
                        canSelect={false}
                        size="compact"
                      />
                    </div>
                  </div>

                  {/* Allocation Summary */}
                  <div className="p-3.5 rounded-2xl bg-[#FFFDF7] border-2 border-[#D4AF37] space-y-2 text-xs">
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-[#781B20] border-b border-[#B77B28]/30 pb-1.5">
                      Allocation Summary
                    </h4>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E3B1F] font-semibold">Franchise:</span>
                      <span className="font-black text-[#452016] text-right">
                        {selectedOrderEntry?.team.name || 'Not selected'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E3B1F] font-semibold">Selection Position:</span>
                      <span className="font-mono font-black text-[#452016]">
                        {selectedOrderEntry ? `#${selectedOrderEntry.position}` : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E3B1F] font-semibold">Selected Card:</span>
                      <span className="font-mono font-black text-[#781B20]">
                        {selectedCardObj ? `Card ${selectedCardNumPadded}` : 'Not selected'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6E3B1F] font-semibold">Allocation Method:</span>
                      <span className="px-2 py-0.5 rounded bg-[#650F13] text-[#F8E6AE] border border-[#D4AF37] text-[10px] font-black uppercase">
                        MANUAL BY HOST
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#B77B28]/35">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowManualAllocModal(false)}
                >
                  Cancel
                </Button>
                <button
                  type="button"
                  disabled={!canConfirmManual || busyAction === 'manual-allocate'}
                  onClick={() => setShowManualConfirmDialog(true)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#781B20] to-[#410B12] hover:brightness-110 border-2 border-[#D4AF37] text-[#F8E6AE] text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <UserCheck className="w-4 h-4 text-[#D4AF37]" />
                  <span>CONFIRM MANUAL ALLOCATION</span>
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ================================================================= */}
      {/* EXPLICIT CONFIRMATION DIALOG FOR MANUAL ALLOCATION                */}
      {/* ================================================================= */}
      <Modal
        isOpen={showManualConfirmDialog}
        onClose={() => setShowManualConfirmDialog(false)}
        title="Confirm Manual Mystery Card Allocation"
      >
        {draft && (() => {
          const team = draft.selectionOrder.find((o) => o.teamId === manualTeamId)?.team;
          const card = draft.cards.find((c) => c.id === manualCardId);
          const cardLabel = card ? `Card ${String(card.cardNumber).padStart(2, '0')}` : 'this card';
          return (
            <div className="space-y-4 text-[#452016]">
              <p className="text-sm font-black text-[#781B20]">
                Are you sure you want to allocate {cardLabel} to {team?.name || 'this franchise'} manually?
              </p>
              <div className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs text-[#6E3B1F] space-y-1">
                <p>• The card will be immediately locked and stamped with {team?.name}&apos;s logo.</p>
                <p>• Player identity remains sealed until the Host triggers Grand Reveal.</p>
                <p>• All Host, Owner, Spectator &amp; Live Selection screens will update in real time.</p>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowManualConfirmDialog(false)}
                >
                  CANCEL
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleExecuteManualAllocation}
                  isLoading={busyAction === 'manual-allocate'}
                  icon={<CheckCircle2 className="w-4 h-4" />}
                >
                  CONFIRM ALLOCATION
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ================================================================= */}
      {/* HOST FRANCHISE ASSIGNMENT MODAL (PRE-REVEAL, PLAYER SEALED)       */}
      {/* ================================================================= */}
      <Modal
        isOpen={Boolean(assignModalCard)}
        onClose={() => setAssignModalCard(null)}
        title={
          assignModalCard
            ? `Assign Franchise — Mystery Card #${String(assignModalCard.cardNumber).padStart(2, '0')}`
            : 'Assign Franchise'
        }
      >
        {assignModalCard && (
          <form onSubmit={handleSubmitAssignFranchise} className="space-y-4 text-[#452016]">
            <div className="p-3 rounded-2xl bg-[#FFF7E6] border border-[#B77B28]/60 text-xs flex items-center justify-between gap-2">
              <div>
                <span className="font-black uppercase text-[#8D1619] block">
                  Mystery Card #{String(assignModalCard.cardNumber).padStart(2, '0')}
                </span>
                <span className="text-[11px] text-[#6E3B1F]">
                  Player identity stays encrypted and hidden until authorized Grand Reveal.
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#650F13] text-[#F0C56C] font-black text-[10px] uppercase shrink-0">
                1 Card / Franchise
              </span>
            </div>

            {assignModalError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{assignModalError}</span>
              </div>
            )}

            {teams.length === 0 ? (
              <p className="text-xs font-bold text-[#8D1619] py-6 text-center">
                No franchises registered in this tournament category yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {teams.map((tm) => {
                  const isDirectTeam = directAllocations.some(
                    (d) =>
                      d.teamId === tm.id ||
                      d.team?.id === tm.id ||
                      (d.targetTeamName &&
                        d.targetTeamName.trim().toLowerCase() === String(tm.name || '').trim().toLowerCase())
                  );
                  const assignedOtherCard = (draft?.cards || []).find(
                    (c) => c.id !== assignModalCard.id && c.selectedByTeamId === tm.id
                  );
                  const isCurrentHere = assignModalCard.selectedByTeamId === tm.id;
                  const isDisabled = isDirectTeam || Boolean(assignedOtherCard);
                  const isSelected = assignModalTeamId === tm.id;

                  return (
                    <button
                      key={tm.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => {
                        setAssignModalTeamId(tm.id);
                        setAssignModalError(null);
                      }}
                      className={`w-full p-2.5 rounded-2xl border-2 text-left flex items-center justify-between gap-2.5 transition-all ${
                        isSelected
                          ? 'bg-[#650F13] text-[#FFF7E6] border-[#F0C56C] shadow-md cursor-pointer'
                          : isDisabled
                            ? 'bg-[#FFF7E6]/50 border-[#B77B28]/25 text-[#6E3B1F]/70 opacity-65 cursor-not-allowed'
                            : 'bg-[#FFFDF7] border-[#B77B28]/50 hover:border-[#8D1619] text-[#452016] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamShield abbreviation={tm.abbreviation} name={tm.name} color={tm.color} logoUrl={tm.logoUrl} size="sm" customSize={{ width: 32, height: 32 }} />
                        <div className="min-w-0">
                          <p className="text-xs font-black truncate">{tm.name}</p>
                          <p
                            className={`text-[10px] truncate ${
                              isSelected ? 'text-[#F4D79D]' : 'text-[#6E3B1F]'
                            }`}
                          >
                            {tm.ownerName ? `${tm.ownerName} • ` : ''}
                            Squad {tm.squadCount}/{tm.maxSquadLimit} • ₹
                            {Number(tm.availableBalance).toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase shrink-0 ${
                          isDirectTeam
                            ? 'bg-emerald-900/15 text-[#075C4C] border border-[#075C4C]/30'
                            : assignedOtherCard
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : isCurrentHere
                                ? 'bg-[#F0C56C] text-[#3B090D]'
                                : isSelected
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-[#FFF7E6] text-[#6E3B1F] border border-[#B77B28]/40'
                        }`}
                      >
                        {isDirectTeam
                          ? 'Direct Allocation'
                          : assignedOtherCard
                            ? `Assigned #${String(assignedOtherCard.cardNumber).padStart(2, '0')}`
                            : isCurrentHere
                              ? 'Currently Assigned'
                              : isSelected
                                ? 'Selected'
                                : 'Available'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {assignModalCard.selectedByTeamId && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-amber-950">
                    Reassignment Confirmation Required
                  </span>
                  {assignModalTeamId !== null && (
                    <button
                      type="button"
                      onClick={() => setAssignModalTeamId(null)}
                      className="text-[10px] font-black uppercase text-[#8D1619] underline cursor-pointer"
                    >
                      Clear Assignment
                    </button>
                  )}
                </div>
                <label className="flex items-start gap-2 cursor-pointer text-amber-950 font-semibold">
                  <input
                    type="checkbox"
                    checked={assignModalConfirmReassign}
                    onChange={(e) => setAssignModalConfirmReassign(e.target.checked)}
                    className="mt-0.5 accent-[#8D1619]"
                  />
                  <span>
                    I confirm changing this card&apos;s franchise assignment (logged in audit trail without revealing any player).
                  </span>
                </label>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-black uppercase text-[#6E3B1F] mb-1">
                Audit Note (Optional)
              </label>
              <input
                type="text"
                value={assignModalReason}
                onChange={(e) => setAssignModalReason(e.target.value)}
                placeholder="e.g. Manual franchise card mapping before Grand Reveal"
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF7] border border-[#B77B28]/60 text-xs font-semibold text-[#452016]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#B77B28]/35">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAssignModalCard(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={busyAction === 'assign-franchise'}
                disabled={
                  busyAction === 'assign-franchise' ||
                  (assignModalTeamId === (assignModalCard.selectedByTeamId || null)) ||
                  (Boolean(assignModalCard.selectedByTeamId) && !assignModalConfirmReassign)
                }
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                {assignModalTeamId ? 'Confirm Assignment' : 'Confirm Unassign'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin-Only Marquee Card Player Replacement & Individual Fee Modal (A2) */}
      <Modal
        isOpen={showAdminCardModal}
        onClose={() => setShowAdminCardModal(false)}
        maxWidth="4xl"
        title={`Admin Marquee Players & Individual Pricing — ${draft?.categoryLabel || selectedCategory}`}
      >
        <div className="space-y-4 text-[#452016]">
          {renderCardPlayerAssignmentStudio()}
          <div className="flex justify-end pt-2 border-t border-[#B77B28]/35">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAdminCardModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );

  function renderCardPlayerAssignmentStudio() {
    const cardsList: any[] = adminCardsData?.cards || [];
    const candidateList: any[] =
      adminCardsData?.candidatePlayers || adminCardsData?.candidates || [];
    const activeSelectionMode =
      adminCardsData?.selectionMode || draft?.selectionMode || 'HIDDEN_CARDS';
    const isDirectShowcase = activeSelectionMode === 'DIRECT_ONLY';
    const editable =
      !adminCardsData?.isRevealed &&
      !adminCardsData?.isFinalized &&
      adminCardsData?.draftStatus !== 'REVEALED' &&
      adminCardsData?.draftStatus !== 'REVEAL_IN_PROGRESS' &&
      adminCardsData?.draftStatus !== 'COMPLETED';
    const assignedCount = cardsList.filter((c) => Boolean(c.player)).length;
    const unassignedCount = Math.max(0, cardsList.length - assignedCount);
    const activeCard =
      cardsList.find((c) => c.id === selectedAdminCardId) || cardsList[0] || null;

    const assignedPlayerIdsForOtherCards = new Set(
      cardsList
        .filter((other) => other.id !== activeCard?.id && other.player?.id)
        .map((other) => other.player.id)
    );

    const activeEdit = activeCard
      ? adminCardEdits[activeCard.id] || {
          playerId: activeCard.player?.id || '',
          marqueeFee: String(activeCard.marqueeFee ?? 30000),
          reason: ''
        }
      : null;

    const activeSaveState = activeCard ? adminCardStatusMap[activeCard.id] : undefined;

    return (
      <div className="space-y-4 text-[#452016]">
        {/* Mode & Summary Bar */}
        <div className="p-3.5 rounded-2xl bg-[#FFF7E6] border border-[#B77B28]/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-[#8D1619] uppercase">
                Spectator Visibility Mode:
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  isDirectShowcase
                    ? 'bg-[#075C4C] text-[#FFF7E6]'
                    : 'bg-[#650F13] text-[#F0C56C]'
                }`}
              >
                {isDirectShowcase ? 'Public Showcase (Live Assigned Players)' : 'Blind Mystery (Hidden Until Reveal)'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#B77B28]/50 text-[10px] font-black text-[#452016]">
                {assignedCount} Assigned • {unassignedCount} Unassigned
              </span>
            </div>
            <p className="text-[11px] text-[#6E3B1F]">
              {isDirectShowcase
                ? 'Assigned players, photos, numbers, and categories appear immediately on the Spectator view when saved.'
                : 'Assigned players stay hidden from Spectators until Grand Reveal (switch to Public Showcase to display assignments live).'}
            </p>
          </div>

          {adminCardsData?.draftId && editable && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={displayModeSaving || isDirectShowcase}
                onClick={() => handleSwitchSpectatorDisplayMode('DIRECT_ONLY')}
                className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase border cursor-pointer transition-all ${
                  isDirectShowcase
                    ? 'bg-[#075C4C] text-[#FFF7E6] border-[#075C4C]'
                    : 'bg-white text-[#075C4C] border-[#075C4C]/60 hover:bg-[#075C4C]/10'
                }`}
              >
                Show Live to Spectators
              </button>
              <button
                type="button"
                disabled={displayModeSaving || !isDirectShowcase}
                onClick={() => handleSwitchSpectatorDisplayMode('HIDDEN_CARDS')}
                className={`px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase border cursor-pointer transition-all ${
                  !isDirectShowcase
                    ? 'bg-[#650F13] text-[#F0C56C] border-[#650F13]'
                    : 'bg-white text-[#650F13] border-[#650F13]/50 hover:bg-[#650F13]/10'
                }`}
              >
                Keep Mystery Sealed
              </button>
            </div>
          )}
        </div>

        {adminCardError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-xs font-bold text-red-900">
            {adminCardError}
          </div>
        )}

        {adminCardsLoading && cardsList.length === 0 ? (
          <div className="py-8 text-center text-xs font-bold text-[#6E3B1F]">
            Loading marquee card assignments...
          </div>
        ) : cardsList.length === 0 ? (
          <div className="py-8 text-center space-y-3 rounded-2xl bg-[#FFFDF7] border border-dashed border-[#B77B28]/70 p-6">
            <p className="text-xs font-bold text-[#6E3B1F]">
              No marquee cards prepared yet for {selectedCategory}. Prepare cards first to begin assigning players.
            </p>
            <Button
              type="button"
              size="sm"
              variant="primary"
              isLoading={busyAction === 'prepare-cards'}
              onClick={async () => {
                await handlePrepareBlindCards();
                await loadAdminCardPlayers();
              }}
            >
              Prepare Marquee Cards for {selectedCategory}
            </Button>
          </div>
        ) : (
          <>
            {/* Visual Card Selection Grid — Obvious Assigned vs Unassigned States */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {cardsList.map((c: any) => {
                const isSelected = activeCard?.id === c.id;
                const assignedPlayer = c.player;
                const cardNumStr = String(c.cardNumber).padStart(2, '0');
                const cardStatus = adminCardStatusMap[c.id];

                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedAdminCardId(c.id)}
                    data-testid={`admin-marquee-card-${c.cardNumber}`}
                    className={`text-left rounded-2xl p-2.5 transition-all cursor-pointer flex flex-col gap-2 border-2 ${
                      assignedPlayer
                        ? 'bg-[#FFFDF7] border-[#D99A27] shadow-sm'
                        : 'bg-[#FFF7E6]/75 border-dashed border-[#B77B28]/80'
                    } ${
                      isSelected
                        ? 'ring-2 ring-[#8D1619] ring-offset-2 ring-offset-[#F4EDDE] scale-[1.01] shadow-lg'
                        : 'hover:border-[#8D1619]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="px-2 py-0.5 rounded-full bg-[#650F13] text-[#F0C56C] text-[10px] font-black">
                        CARD #{cardNumStr}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase ${
                          assignedPlayer
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-400'
                            : 'bg-amber-100 text-amber-900 border border-dashed border-amber-400'
                        }`}
                      >
                        {assignedPlayer ? 'ASSIGNED' : 'UNASSIGNED'}
                      </span>
                    </div>

                    {assignedPlayer ? (
                      <div className="space-y-1.5 w-full">
                        <div className="relative h-28 w-full rounded-xl overflow-hidden bg-[#260406] border border-[#D4AF37]/50">
                          <ResponsivePlayerImage
                            imageId={assignedPlayer.id}
                            src={assignedPlayer.photoUrl}
                            alt={assignedPlayer.fullName}
                            fallbackText={assignedPlayer.fullName}
                            subtitle={assignedPlayer.playerCategory || selectedCategory}
                            objectFit="contain"
                            objectPosition="top"
                            className="w-full h-full bg-[#260406]"
                          />
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs font-black text-[#452016] truncate leading-tight">
                            {assignedPlayer.fullName}
                          </p>
                          <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                            <span className="font-mono text-[#8D1619]">
                              {assignedPlayer.playerNumber
                                ? formatPlayerNumber(assignedPlayer.playerNumber)
                                : 'No #'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#650F13]/10 text-[#650F13] uppercase truncate">
                              {assignedPlayer.playerCategory || selectedCategory}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono font-black text-[#075C4C]">
                            ₹{Number(c.marqueeFee ?? 0).toLocaleString()}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="h-36 w-full rounded-xl border border-dashed border-[#B77B28]/70 bg-[#FFF7E6] flex flex-col items-center justify-center text-center px-2 gap-1">
                        <span className="text-[10px] font-black uppercase text-[#8D1619]">
                          Unassigned Card
                        </span>
                        <span className="text-[10px] font-medium text-[#6E3B1F]">
                          Click to select &amp; assign a player
                        </span>
                      </div>
                    )}

                    {cardStatus?.status === 'saved' && (
                      <span className="text-[9px] font-black text-[#075C4C]">✓ Saved</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Selected Card Editor Panel */}
            {activeCard && activeEdit && (
              <div
                data-testid="selected-marquee-card-editor"
                className="p-4 rounded-2xl bg-[#FFFDF7] border-2 border-[#8D1619]/75 shadow-md space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[#650F13] text-[#F0C56C] text-xs font-black">
                      SELECTED: CARD #{String(activeCard.cardNumber).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-black text-[#452016]">
                      {activeCard.player
                        ? `Currently Assigned: ${
                            activeCard.player.playerNumber
                              ? `${formatPlayerNumber(activeCard.player.playerNumber)} `
                              : ''
                          }${activeCard.player.fullName} (${activeCard.player.playerCategory || selectedCategory})`
                        : 'Status: Unassigned — Choose a player to assign to this card'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-[#075C4C]">
                    {activeCard.selectedByTeam
                      ? `Franchise: ${activeCard.selectedByTeam.name}`
                      : 'Franchise Not Picked Yet'}
                  </span>
                </div>

                {activeSaveState && (
                  <div
                    className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                      activeSaveState.status === 'saved'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : activeSaveState.status === 'error'
                          ? 'bg-red-50 border-red-300 text-red-900'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    {activeSaveState.message}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor={`card-player-select-${activeCard.id}`}
                      className="block text-[10px] font-black uppercase text-[#6E3B1F] mb-1"
                    >
                      Assign Player to Card #{String(activeCard.cardNumber).padStart(2, '0')}
                    </label>
                    <select
                      id={`card-player-select-${activeCard.id}`}
                      disabled={!editable || adminCardSavingId === activeCard.id}
                      value={activeEdit.playerId}
                      onChange={(e) =>
                        setAdminCardEdits((prev) => ({
                          ...prev,
                          [activeCard.id]: { ...activeEdit, playerId: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-[#B77B28]/60 bg-white text-xs font-bold text-[#452016]"
                    >
                      <option value="">-- Select Eligible Player --</option>
                      {candidateList.map((cand: any) => {
                        const duplicateCard = cardsList.find(
                          (other) => other.id !== activeCard.id && other.player?.id === cand.id
                        );
                        const takenElsewhere = assignedPlayerIdsForOtherCards.has(cand.id);
                        return (
                          <option key={cand.id} value={cand.id} disabled={takenElsewhere}>
                            {cand.playerNumber ? `#${cand.playerNumber} ` : ''}
                            {cand.fullName} ({cand.playerCategory || selectedCategory})
                            {cand.isMarquee ? ' ★' : ''}
                            {duplicateCard
                              ? ` — Assigned to Card #${String(duplicateCard.cardNumber).padStart(2, '0')}`
                              : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-black uppercase text-[#6E3B1F] mb-1">
                      Individual Price (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      disabled={!editable || adminCardSavingId === activeCard.id}
                      value={activeEdit.marqueeFee}
                      onChange={(e) =>
                        setAdminCardEdits((prev) => ({
                          ...prev,
                          [activeCard.id]: { ...activeEdit, marqueeFee: e.target.value }
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-[#B77B28]/60 bg-white text-xs font-bold text-[#452016] tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-4 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      disabled={!editable || adminCardSavingId === activeCard.id}
                      value={activeEdit.reason}
                      onChange={(e) =>
                        setAdminCardEdits((prev) => ({
                          ...prev,
                          [activeCard.id]: { ...activeEdit, reason: e.target.value }
                        }))
                      }
                      placeholder="Audit note (optional)..."
                      className="flex-1 min-w-[110px] px-2.5 py-2 rounded-xl border border-[#B77B28]/60 bg-white text-xs text-[#452016]"
                    />
                    {editable && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          isLoading={adminCardSavingId === activeCard.id}
                          onClick={() => handleSaveAdminCard(activeCard.id)}
                        >
                          {activeCard.player ? 'Save Assignment' : 'Assign Player'}
                        </Button>
                        {activeCard.player && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={adminCardSavingId === activeCard.id}
                            onClick={() => handleSaveAdminCard(activeCard.id, { unassign: true })}
                          >
                            Unassign
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  }
}
