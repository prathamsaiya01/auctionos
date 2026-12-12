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
  Undo2
} from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { MarqueeDraftSnapshotDto } from '@auctionos/shared';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import { useMarqueeDraftSocket } from '@/lib/useMarqueeDraftSocket';
import { MysteryMarqueeCard } from './MysteryMarqueeCard';
import { RandomOrderCeremonyModal } from './RandomOrderCeremonyModal';
import { MarqueeLiveStageFullscreen } from './MarqueeLiveStageFullscreen';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { TeamShield } from '@/components/ui/TeamShield';

interface MarqueeHostStudioProps {
  tournamentId: string;
}

type HostSubTab = 'STAGE' | 'SETUP' | 'HISTORY';

export function MarqueeHostStudio({ tournamentId }: MarqueeHostStudioProps) {
  const { token } = useAuthStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('MEN');
  const [subTab, setSubTab] = useState<HostSubTab>('STAGE');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Setup Form State
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Record<number, string>>({});
  const [allocationFee, setAllocationFee] = useState<number>(0);
  const [cardBackUrl, setCardBackUrl] = useState<string>('');
  const [cardFrontUrl, setCardFrontUrl] = useState<string>('');
  const [ceremonyBgUrl, setCeremonyBgUrl] = useState<string>('');
  const [isPublicVisible, setIsPublicVisible] = useState<boolean>(true);
  const [showPrivateReview, setShowPrivateReview] = useState<boolean>(false);
  const [showAllPlayersOverride, setShowAllPlayersOverride] = useState<boolean>(false);

  // Modals State
  const [showCeremonyModal, setShowCeremonyModal] = useState(false);
  const [showFullscreenStage, setShowFullscreenStage] = useState(false);
  const [showRevealConfirmModal, setShowRevealConfirmModal] = useState(false);
  const [showResetOrderModal, setShowResetOrderModal] = useState(false);
  const [resetReason, setResetReason] = useState('');
  const [resetConfirmOverride, setResetConfirmOverride] = useState(false);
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
  const players: any[] = workspace?.players || [];
  const auditLogs: any[] = workspace?.auditLogs || [];
  const activeTargetTournamentId = context?.activeCategory?.targetTournamentId || tournamentId;

  // Hydrate setup form whenever draft or category changes
  useEffect(() => {
    if (!draft) return;
    const defaultTeamIds =
      draft.participatingTeamIds && draft.participatingTeamIds.length > 0
        ? draft.participatingTeamIds
        : teams.map((t) => t.id);
    setSelectedTeamIds(defaultTeamIds);

    const map: Record<number, string> = {};
    for (const c of draft.cards || []) {
      if (c.playerId) map[c.cardNumber] = c.playerId;
    }
    setAssignments(map);
    setAllocationFee(draft.allocationFee || 0);
    setCardBackUrl(draft.cardBackImageUrl || '');
    setCardFrontUrl(draft.cardFrontImageUrl || '');
    setCeremonyBgUrl(draft.ceremonyBgImageUrl || '');
    setIsPublicVisible(draft.status === 'NOT_CONFIGURED' ? true : Boolean(draft.isPublicVisible));

    if (draft.status === 'NOT_CONFIGURED' || draft.status === 'CONFIGURATION_IN_PROGRESS') {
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

  const cardCount = selectedTeamIds.length;
  const assignedPlayerIds = useMemo(() => {
    const s = new Set<string>();
    for (let i = 1; i <= cardCount; i++) {
      if (assignments[i]) s.add(assignments[i]);
    }
    return s;
  }, [assignments, cardCount]);

  const eligiblePlayers = useMemo(() => {
    return players.filter((p) =>
      showAllPlayersOverride
        ? p.allocationStatus !== 'MARQUEE_ALLOCATED' && !p.reservedInOtherCategory
        : p.isEligibleForDraft
    );
  }, [players, showAllPlayersOverride]);

  const allCardsAssigned = useMemo(() => {
    if (cardCount < 2) return false;
    for (let i = 1; i <= cardCount; i++) {
      if (!assignments[i]) return false;
    }
    return assignedPlayerIds.size === cardCount;
  }, [cardCount, assignments, assignedPlayerIds]);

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
        setFeedback({ type: 'ok', text: 'Artwork uploaded cleanly. Save setup to persist.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Asset upload failed.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutoAssignEligible = () => {
    const next: Record<number, string> = { ...assignments };
    const used = new Set(Object.values(next).filter(Boolean));
    // First honor any Marquee Card No pre-tagged from Excel import
    for (const p of eligiblePlayers) {
      const cardNo = Number(p.marqueeCardNo || 0);
      if (cardNo >= 1 && cardNo <= cardCount && !next[cardNo] && !used.has(p.id)) {
        next[cardNo] = p.id;
        used.add(p.id);
      }
    }
    const pool = eligiblePlayers.filter((p) => !used.has(p.id));
    let idx = 0;
    for (let num = 1; num <= cardCount; num++) {
      if (!next[num] && pool[idx]) {
        next[num] = pool[idx].id;
        used.add(pool[idx].id);
        idx++;
      }
    }
    setAssignments(next);
  };

  const handleSaveConfig = async (alsoLock = false) => {
    setBusyAction(alsoLock ? 'lock' : 'save');
    setFeedback(null);
    try {
      const payloadAssignments = Array.from({ length: cardCount }, (_, idx) => ({
        cardNumber: idx + 1,
        playerId: assignments[idx + 1] || null
      }));

      const saveRes: any = await api.post(
        `/marquee-draft/host/tournaments/${activeTargetTournamentId}/configure`,
        {
          categoryKey: selectedCategory,
          participatingTeamIds: selectedTeamIds,
          assignments: payloadAssignments,
          allocationFee: Number(allocationFee) || 0,
          cardBackImageUrl: cardBackUrl.trim() || null,
          cardFrontImageUrl: cardFrontUrl.trim() || null,
          ceremonyBgImageUrl: ceremonyBgUrl.trim() || null,
          isPublicVisible
        }
      );

      const savedDraftId = saveRes?.data?.draft?.id || draft?.id;
      if (alsoLock && savedDraftId) {
        await api.post(`/marquee-draft/host/drafts/${savedDraftId}/lock`, {});
        setSubTab('STAGE');
        setFeedback({
          type: 'ok',
          text: `${context?.activeCategory?.categoryLabel || selectedCategory} configuration saved and locked! Ready to draw selection order.`
        });
      } else {
        setFeedback({ type: 'ok', text: 'Draft configuration saved.' });
      }
      await refetch();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Failed to save configuration.' });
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
        text: 'GRAND REVEAL COMPLETE! All marquee players have been allocated to their respective franchise squads.'
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err.message || 'Grand reveal failed.' });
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
              { id: 'SETUP', label: 'Setup & Private Map', icon: Lock },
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

      {/* ================================================================= */}
      {/* SUB-TAB 1: SETUP & PRIVATE PLAYER-TO-CARD MAPPING                 */}
      {/* ================================================================= */}
      {subTab === 'SETUP' && (
        <div className="space-y-5">
          {isLockedOrLater && (
            <div className="parchment-surface rounded-2xl p-4 border-2 border-[#D99A27] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#452016]">
                <Lock className="w-4 h-4 text-[#8D1619]" />
                <span>
                  Configuration is currently <strong>{draft?.status.replace(/_/g, ' ')}</strong>.
                  {draft?.status === 'CONFIGURATION_LOCKED'
                    ? ' You can unlock it before drawing the selection order.'
                    : ' Editing is locked because the selection order has already been drawn.'}
                </span>
              </div>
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
                      1 Mystery Card is automatically created per participating franchise.
                    </p>
                  </div>
                  {!isLockedOrLater && (
                    <button
                      type="button"
                      onClick={() => setSelectedTeamIds(teams.map((t) => t.id))}
                      className="text-[11px] font-black text-[#8D1619] underline cursor-pointer"
                    >
                      Select All
                    </button>
                  )}
                </div>

                {teams.length === 0 ? (
                  <p className="text-xs text-[#8D1619] font-bold py-3">
                    No franchises registered in this tournament category yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {teams.map((team) => {
                      const checked = selectedTeamIds.includes(team.id);
                      return (
                        <label
                          key={team.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs transition-all ${
                            checked
                              ? 'bg-[#FFFDF7] border-[#B77B28] shadow-xs'
                              : 'bg-[#FFF7E6]/50 border-[#B77B28]/30 opacity-70'
                          } ${isLockedOrLater ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              disabled={Boolean(isLockedOrLater)}
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedTeamIds([...selectedTeamIds, team.id]);
                                } else {
                                  setSelectedTeamIds(selectedTeamIds.filter((id) => id !== team.id));
                                }
                              }}
                              className="accent-[#8D1619]"
                            />
                            <TeamShield abbreviation={team.abbreviation} color={team.color} size="sm" />
                            <div className="min-w-0">
                              <p className="font-black text-[#452016] truncate">{team.name}</p>
                              <span className="text-[10px] text-[#6E3B1F]">
                                Balance: ₹{Number(team.availableBalance).toLocaleString()} • Squad:{' '}
                                {team.squadCount}/{team.maxSquadLimit}
                              </span>
                            </div>
                          </div>
                        </label>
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

            {/* Right Column: Private Player-to-Card Assignments */}
            <div className="lg:col-span-7 parchment-surface rounded-3xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B77B28]/35 pb-3">
                  <div>
                    <span className="px-2 py-0.5 rounded bg-[#8D1619] text-[#FFF7E6] text-[9px] font-black uppercase tracking-wider">
                      HOST EYES ONLY • CONFIDENTIAL
                    </span>
                    <h3 className="text-base font-black uppercase text-[#452016] font-display mt-1">
                      3. Assign 1 Marquee Player Per Mystery Card ({assignedPlayerIds.size}/{cardCount})
                    </h3>
                  </div>

                  {!isLockedOrLater && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#6E3B1F] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showAllPlayersOverride}
                          onChange={(e) => setShowAllPlayersOverride(e.target.checked)}
                          className="accent-[#8D1619]"
                        />
                        <span>Show all unallocated</span>
                      </label>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleAutoAssignEligible}
                        icon={<Wand2 className="w-3.5 h-3.5" />}
                      >
                        Auto-Fill
                      </Button>
                    </div>
                  )}
                </div>

                {cardCount < 2 ? (
                  <p className="text-xs font-bold text-[#8D1619] py-6 text-center">
                    Select at least 2 participating franchises to configure mystery cards.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
                    {Array.from({ length: cardCount }, (_, idx) => {
                      const num = idx + 1;
                      const chosenId = assignments[num] || '';
                      const chosenPlayer = players.find((p) => p.id === chosenId);

                      return (
                        <div
                          key={num}
                          className="p-3 rounded-2xl bg-[#FFFDF7] border border-[#B77B28]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#650F13] to-[#3B090D] border border-[#D99A27] text-[#F0C56C] font-mono font-black text-xs flex items-center justify-center">
                              #{String(num).padStart(2, '0')}
                            </div>
                            <div>
                              <p className="text-xs font-black uppercase text-[#452016]">
                                Mystery Card #{num}
                              </p>
                              <span className="text-[10px] font-bold text-[#6E3B1F]">
                                {chosenPlayer
                                  ? `${chosenPlayer.role.replace(/_/g, ' ')} • ${chosenPlayer.playerCategory}`
                                  : 'Unassigned'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-1 sm:max-w-sm">
                            {chosenPlayer?.photoUrl && (
                              <img
                                src={chosenPlayer.photoUrl}
                                alt={chosenPlayer.fullName}
                                className="w-9 h-9 rounded-lg object-cover border border-[#B77B28]/60 shrink-0"
                              />
                            )}
                            <select
                              disabled={Boolean(isLockedOrLater)}
                              value={chosenId}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAssignments((prev) => ({ ...prev, [num]: val }));
                              }}
                              className="w-full px-3 py-2 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/70 text-xs font-bold text-[#452016]"
                            >
                              <option value="">-- Select Marquee Player --</option>
                              {eligiblePlayers.map((p) => {
                                const usedElsewhere =
                                  assignedPlayerIds.has(p.id) && p.id !== chosenId;
                                return (
                                  <option key={p.id} value={p.id} disabled={usedElsewhere}>
                                    {p.playerNumber ? `#${p.playerNumber} ` : ''}
                                    {p.fullName} ({p.role.replace(/_/g, ' ')} • {p.playerCategory}
                                    {p.isMarquee ? ' • MARQUEE' : ' • REGULAR'}
                                    {p.marqueeCardNo ? ` • Ref Card #${String(p.marqueeCardNo).padStart(2, '0')}` : ''})
                                    {usedElsewhere ? ' [Assigned]' : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {!isLockedOrLater && (
                <div className="pt-4 border-t border-[#B77B28]/35 flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowPrivateReview(true)}
                    disabled={!allCardsAssigned}
                    icon={<Eye className="w-3.5 h-3.5" />}
                  >
                    Review Private Mapping
                  </Button>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleSaveConfig(false)}
                      isLoading={busyAction === 'save'}
                      disabled={cardCount < 2}
                    >
                      Save Draft Setup
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleSaveConfig(true)}
                      isLoading={busyAction === 'lock'}
                      disabled={!allCardsAssigned}
                      icon={<Lock className="w-3.5 h-3.5" />}
                    >
                      Save &amp; Lock Configuration
                    </Button>
                  </div>
                </div>
              )}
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
                  STATUS: {(draft?.status || 'NOT_CONFIGURED').replace(/_/g, ' ')}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#075C4C] text-[#FFF7E6] text-[10px] font-black uppercase tracking-wider">
                  {draft?.selectedCount || 0} / {draft?.totalCards || 0} Cards Selected
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF7E6] border border-[#B77B28] text-[#452016] text-[10px] font-black uppercase">
                  Marquee Fee: ₹{(draft?.allocationFee || 0).toLocaleString()}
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
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {(draft?.status === 'NOT_CONFIGURED' || draft?.status === 'CONFIGURATION_IN_PROGRESS') && (
                <Button variant="primary" size="sm" onClick={() => setSubTab('SETUP')}>
                  Complete Draft Setup First
                </Button>
              )}

              {draft?.status === 'CONFIGURATION_LOCKED' && (
                <Button
                  variant="gold"
                  size="md"
                  onClick={handleDrawRandomOrder}
                  isLoading={busyAction === 'draw'}
                  icon={<Shuffle className="w-4 h-4" />}
                  className="font-black uppercase tracking-wider shadow-lg"
                >
                  Draw Selection Order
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
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowCeremonyModal(true)}
                    icon={<Sparkles className="w-3.5 h-3.5" />}
                  >
                    View Order Board
                  </Button>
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
                  onClick={() => setShowResetOrderModal(true)}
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
                <h3 className="text-sm font-black uppercase text-[#452016] font-display border-b border-[#B77B28]/35 pb-2 flex items-center justify-between">
                  <span>Selection Order ({draft.selectionOrder.length})</span>
                  {draft.orderDrawnAt && (
                    <span className="text-[10px] font-mono text-[#6E3B1F]">Locked Order</span>
                  )}
                </h3>

                {draft.selectionOrder.length === 0 ? (
                  <p className="text-xs text-[#6E3B1F] py-4">
                    Lock configuration and click <strong>DRAW RANDOM ORDER</strong> to generate the selection order.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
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
                              color={entry.team.color}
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

      {/* Private Review Modal */}
      <Modal
        isOpen={showPrivateReview}
        onClose={() => setShowPrivateReview(false)}
        title="Private Card-to-Player Mapping Review"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
            Confidential Host Review: Never share this mapping with franchise owners or spectators before the Grand Reveal.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto">
            {Array.from({ length: cardCount }, (_, idx) => {
              const num = idx + 1;
              const p = players.find((pl) => pl.id === assignments[num]);
              return (
                <div
                  key={num}
                  className="p-3 rounded-xl bg-[#FFF7E6] border border-[#B77B28]/60 flex items-center gap-3"
                >
                  <span className="px-2 py-1 rounded bg-[#650F13] text-[#F0C56C] font-mono text-xs font-black">
                    #{String(num).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#452016] truncate">
                      {p?.fullName || 'Unassigned'}
                    </p>
                    <span className="text-[10px] text-[#6E3B1F]">
                      {p ? `${p.role.replace(/_/g, ' ')} • ${p.playerCategory}` : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowPrivateReview(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setShowPrivateReview(false);
                handleSaveConfig(true);
              }}
              isLoading={busyAction === 'lock'}
              icon={<Lock className="w-3.5 h-3.5" />}
            >
              Confirm &amp; Lock Configuration
            </Button>
          </div>
        </div>
      </Modal>

      {/* Random Order Ceremony Modal */}
      <RandomOrderCeremonyModal
        isOpen={showCeremonyModal}
        categoryLabel={draft?.categoryLabel || selectedCategory}
        tournamentName={context?.rootTournamentName || draft?.tournamentName || 'Tournament'}
        selectionOrder={draft?.selectionOrder || []}
        ceremonyBgImageUrl={assets.ceremonyBgImageUrl}
        isHost={true}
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
            <p>• All {draft?.totalCards || 0} mystery cards will flip simultaneously across Host &amp; Owner dashboards.</p>
            <p>• Each revealed player will be atomically allocated to their selecting franchise&apos;s squad.</p>
            <p>• Purse fee applied per franchise: ₹{(draft?.allocationFee || 0).toLocaleString()}.</p>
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
                {players
                  .filter((p) => p.isEligibleForDraft)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.playerNumber ? `#${p.playerNumber} ` : ''}
                      {p.fullName} ({p.role.replace(/_/g, ' ')})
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
            setFeedback(null);
          }}
          onHostDrawOrder={handleDrawRandomOrder}
          onHostStartSelection={handleStartSelection}
          onHostAssignCard={(chosen) => handleDirectAssignConfirm(chosen)}
          onHostUndoSelection={() => {
            setUndoReason('');
            setShowUndoConfirmModal(true);
          }}
          onHostResetDraft={() => setShowResetOrderModal(true)}
          onHostTriggerReveal={() => setShowRevealConfirmModal(true)}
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
              {draft.currentTurnTeam.logoUrl ? (
                <img
                  src={draft.currentTurnTeam.logoUrl}
                  alt={draft.currentTurnTeam.name}
                  className="w-11 h-11 rounded-xl object-contain bg-white/10 p-1 shrink-0"
                />
              ) : (
                <TeamShield
                  abbreviation={draft.currentTurnTeam.abbreviation}
                  color={draft.currentTurnTeam.color}
                  size="md"
                />
              )}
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
                          {selectedOrderEntry.team.logoUrl ? (
                            <img
                              src={selectedOrderEntry.team.logoUrl}
                              alt={selectedOrderEntry.team.name}
                              className="w-6 h-6 object-contain rounded shrink-0"
                            />
                          ) : (
                            <TeamShield
                              abbreviation={selectedOrderEntry.team.abbreviation}
                              color={selectedOrderEntry.team.color}
                              size="sm"
                              className="w-6 h-6"
                            />
                          )}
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
                                {entry.team.logoUrl ? (
                                  <img
                                    src={entry.team.logoUrl}
                                    alt={entry.team.name}
                                    className="w-6 h-6 object-contain rounded shrink-0"
                                  />
                                ) : (
                                  <TeamShield
                                    abbreviation={entry.team.abbreviation}
                                    color={entry.team.color}
                                    size="sm"
                                    className="w-6 h-6"
                                  />
                                )}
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
    </div>
  );
}
