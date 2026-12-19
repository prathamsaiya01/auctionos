'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import confetti from 'canvas-confetti';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useMarqueeDraftSocket } from '@/lib/useMarqueeDraftSocket';
import { MarqueeDraftCardDto, MarqueeDraftSnapshotDto } from '@auctionos/shared';
import { MarqueeLiveStageFullscreen } from '@/components/marquee/MarqueeLiveStageFullscreen';
import { RandomOrderCeremonyModal } from '@/components/marquee/RandomOrderCeremonyModal';
import { getMarqueeAssetConfig } from '@/lib/marqueeAssets';
import {
  canDrawMarqueeRandomOrder,
  hasOfficialMarqueeOrder
} from '@/lib/marqueeOrderState';
import { Lock, AlertTriangle } from 'lucide-react';

export default function MarqueeDraftStagePage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tournamentId = params?.tournamentId as string;
  const initialCategory = searchParams?.get('category') || 'MEN';

  const { user, token } = useAuthStore();
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [selectingBusy, setSelectingBusy] = useState(false);
  const [hostActionBusy, setHostActionBusy] = useState<string | null>(null);
  const [showCeremonyModal, setShowCeremonyModal] = useState(false);

  useEffect(() => {
    const cat = searchParams?.get('category');
    if (cat) setSelectedCategory(cat);
  }, [searchParams]);

  const isHostRole = Boolean(
    user &&
      ['SUPER_ADMIN', 'ORG_ADMIN', 'TOURNAMENT_ADMIN', 'AUCTIONEER', 'ASSISTANT_AUCTIONEER'].includes(
        user.role
      )
  );
  const isOwnerRole = Boolean(
    user && (user.role === 'TEAM_OWNER' || user.role === 'TEAM_MANAGER')
  );

  const endpoint = isHostRole
    ? `/marquee-draft/host/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`
    : isOwnerRole && token
      ? `/marquee-draft/owner/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`
      : `/marquee-draft/public/tournaments/${tournamentId}?category=${encodeURIComponent(selectedCategory)}`;

  const {
    data: stageData,
    isLoading,
    error,
    refetch
  } = useQuery({
    queryKey: ['marquee-stage', tournamentId, selectedCategory, user?.id || 'public'],
    queryFn: async () => {
      const res: any = await api.get(endpoint);
      return res.data;
    },
    enabled: !!tournamentId,
    retry: false
  });

  const draft: MarqueeDraftSnapshotDto | undefined = stageData?.draft;
  const context = stageData?.context;
  const myTeamIds: string[] = stageData?.myTeamIds || [];
  const activeTargetTournamentId =
    context?.activeCategory?.targetTournamentId || draft?.tournamentId || tournamentId;
  const effectiveCategory = draft?.categoryKey || selectedCategory;

  const { connected } = useMarqueeDraftSocket({
    tournamentId: activeTargetTournamentId,
    categoryKey: effectiveCategory,
    token: token || undefined,
    teamId: myTeamIds[0] || undefined,
    onCeremonyStarted: () => {
      refetch();
      setShowCeremonyModal(true);
    },
    onRevealCompleted: () => {
      refetch();
      confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 } });
    },
    onAnyMutation: () => {
      refetch();
    }
  });

  const handleHostAssignCard = async (card: MarqueeDraftCardDto) => {
    if (!draft?.id || !draft.currentTurnTeamId || selectingBusy) return;
    setSelectingBusy(true);
    try {
      await api.post(`/marquee-draft/host/drafts/${draft.id}/manual-allocate`, {
        teamId: draft.currentTurnTeamId,
        cardId: card.id,
        confirmOutOfTurnOverride: false
      });
      await refetch();
    } finally {
      setSelectingBusy(false);
    }
  };

  const handleOwnerSelectCard = async (card: MarqueeDraftCardDto) => {
    if (!draft?.id || selectingBusy) return;
    setSelectingBusy(true);
    try {
      await api.post(`/marquee-draft/owner/drafts/${draft.id}/select`, {
        cardId: card.id
      });
      await refetch();
    } finally {
      setSelectingBusy(false);
    }
  };

  const handleHostAction = async (
    action: 'lock' | 'draw' | 'start-selection' | 'undo-selection' | 'reset' | 'reveal' | 'finalize'
  ) => {
    if (!draft?.id || hostActionBusy) return;
    if (action === 'reset' && typeof window !== 'undefined') {
      const ok = window.confirm('Reset the Marquee Draft selection order and clear all picked cards?');
      if (!ok) return;
    }
    if (action === 'undo-selection' && typeof window !== 'undefined') {
      const ok = window.confirm('Undo the latest Marquee Card selection?');
      if (!ok) return;
    }
    if (action === 'finalize' && typeof window !== 'undefined') {
      const ok = window.confirm(
        'Finalize revealed marquee allocations and deduct team purses once? This commits squads & purchases.'
      );
      if (!ok) return;
    }
    setHostActionBusy(action);
    try {
    const path =
        action === 'lock'
          ? `/marquee-draft/host/drafts/${draft.id}/lock`
          : action === 'draw'
            ? `/marquee-draft/host/drafts/${draft.id}/draw-order`
            : action === 'start-selection'
              ? `/marquee-draft/host/drafts/${draft.id}/start-selection`
              : action === 'undo-selection'
                ? `/marquee-draft/host/drafts/${draft.id}/undo-selection`
                : action === 'reset'
                  ? `/marquee-draft/host/drafts/${draft.id}/reset-order`
                  : action === 'finalize'
                    ? `/marquee-draft/host/drafts/${draft.id}/finalize`
                    : `/marquee-draft/host/drafts/${draft.id}/reveal`;
      const body =
        action === 'reset'
          ? {
              reason: 'Host reset marquee draft from live stage',
              confirmOverride: true
            }
          : {};
      await api.post(path, body);
      await refetch();
      if (action === 'draw') setShowCeremonyModal(true);
      if (action === 'reveal') confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 } });
    } finally {
      setHostActionBusy(null);
    }
  };

  if (isLoading && !stageData) {
    return (
      <div className="min-h-screen royal-stage-bg flex items-center justify-center text-[#FFF7E6] font-black uppercase tracking-wider">
        Loading Live Mystery Marquee Draft Stage...
      </div>
    );
  }

  if (error || !draft) {
    return (
      <div className="min-h-screen royal-stage-bg flex items-center justify-center p-6">
        <div className="parchment-surface rounded-3xl p-8 max-w-md w-full text-center space-y-4">
          <Lock className="w-10 h-10 text-[#8D1619] mx-auto" />
          <h1 className="text-lg font-black uppercase text-[#452016] font-display">
            Marquee Draft Stage Unavailable
          </h1>
          <p className="text-xs text-[#6E3B1F] flex items-center justify-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-[#8D1619] shrink-0" />
            <span>
              {(error as any)?.message ||
                'Public spectator visibility is disabled or this draft is not accessible.'}
            </span>
          </p>
          <button
            type="button"
            onClick={() => router.back()}
            className="px-5 py-2.5 rounded-xl bg-[#650F13] text-[#FFF7E6] text-xs font-black uppercase cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  const assets = getMarqueeAssetConfig(draft);

  return (
    <>
      <MarqueeLiveStageFullscreen
        draft={draft}
        categories={context?.categories || []}
        connected={connected}
        isHost={isHostRole}
        myTeamIds={myTeamIds}
        selectingBusy={selectingBusy}
        hostActionBusy={hostActionBusy}
        onSelectCategory={(catKey) => setSelectedCategory(catKey)}
        onHostAssignCard={isHostRole ? handleHostAssignCard : undefined}
        onOwnerSelectCard={isOwnerRole ? handleOwnerSelectCard : undefined}
        onHostLockConfig={() => handleHostAction('lock')}
        onHostDrawOrder={() => handleHostAction('draw')}
        onHostStartSelection={() => handleHostAction('start-selection')}
        onHostUndoSelection={() => handleHostAction('undo-selection')}
        onHostResetDraft={() => handleHostAction('reset')}
        onHostTriggerReveal={() => handleHostAction('reveal')}
        onHostFinalizeDraft={() => handleHostAction('finalize')}
        onExit={() => router.back()}
        exitLabel="Back to Dashboard"
      />

      <RandomOrderCeremonyModal
        isOpen={showCeremonyModal}
        categoryLabel={draft.categoryLabel}
        tournamentName={context?.rootTournamentName || draft.tournamentName}
        selectionOrder={draft.selectionOrder}
        ceremonyBgImageUrl={assets.ceremonyBgImageUrl}
        isHost={isHostRole}
        isOrderLocked={hasOfficialMarqueeOrder(draft)}
        canDrawOrder={canDrawMarqueeRandomOrder(draft)}
        drawOrderBusy={hostActionBusy === 'draw'}
        onDrawOrder={() => handleHostAction('draw')}
        canStartSelection={draft.status === 'ORDER_DRAWN'}
        onStartSelection={() => handleHostAction('start-selection')}
        onClose={() => setShowCeremonyModal(false)}
      />
    </>
  );
}
