'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { SOCKET_EVENTS, type SoldAudioSegmentPayload } from '@auctionos/shared';
import { getSocket } from '@/lib/socket';
import { useAuthStore } from '@/stores/authStore';
import {
  formatAudioTimestamp,
  getSoldAudioController,
  releaseSoldAudioController,
  retainSoldAudioController,
  type SoldAudioSnapshot
} from '@/lib/soldAudioController';
import { playSoundEnabledCue } from '@/lib/audioEffects';

interface SoldAudioControlsProps {
  auctionId: string;
  cursorSeconds?: number;
  durationSeconds?: number;
  playCount?: number;
  onMutedChange?: (muted: boolean) => void;
}

/**
 * Compact, self-contained sound control strip for the Auctioneer Console.
 * Subscribes directly to SoldAudioController outside parent page state so
 * playback ticks and queue transitions never re-render the heavy console tree.
 */
export function SoldAudioControls({
  auctionId,
  cursorSeconds = 0,
  durationSeconds = 157.776,
  playCount = 0,
  onMutedChange
}: SoldAudioControlsProps) {
  const token = useAuthStore((s) => s.token);
  const [audioState, setAudioState] = useState<SoldAudioSnapshot>(() =>
    getSoldAudioController(auctionId).getSnapshot()
  );
  const lastMutedRef = useRef<boolean>(!audioState.enabled);

  useEffect(() => {
    if (!auctionId) return;
    const controller = retainSoldAudioController(auctionId);
    controller.preload();

    const unsubscribe = controller.subscribe((next) => {
      setAudioState(next);
      const nextMuted = !next.enabled;
      if (lastMutedRef.current !== nextMuted) {
        lastMutedRef.current = nextMuted;
        onMutedChange?.(nextMuted);
      }
    });

    // Sync initial mute state immediately once mounted
    onMutedChange?.(!controller.getSnapshot().enabled);

    // Automatically unlock HTMLAudioElement on the host's first interaction
    const handleFirstGesture = () => {
      controller.unlockAudio();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
      unsubscribe();
      releaseSoldAudioController(auctionId);
    };
  }, [auctionId]);

  useEffect(() => {
    if (!auctionId) return;
    const socket = getSocket(token || undefined);
    const controller = getSoldAudioController(auctionId);

    const handlePlayerSold = (payload: {
      auctionId?: string;
      audioSegment?: SoldAudioSegmentPayload;
    }) => {
      if (!payload || (payload.auctionId && payload.auctionId !== auctionId)) {
        return;
      }
      if (payload.audioSegment) {
        controller.enqueue(payload.audioSegment);
      }
    };

    socket.on(SOCKET_EVENTS.PLAYER_SOLD, handlePlayerSold);
    return () => {
      socket.off(SOCKET_EVENTS.PLAYER_SOLD, handlePlayerSold);
    };
  }, [auctionId, token]);

  const handleToggle = () => {
    const controller = getSoldAudioController(auctionId);
    const nextEnabled = !audioState.enabled;
    controller.setEnabled(nextEnabled);
    if (nextEnabled) {
      playSoundEnabledCue(false);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value) / 100;
    getSoldAudioController(auctionId).setVolume(val);
  };

  const handleUnlockClick = () => {
    getSoldAudioController(auctionId).unlockAudio();
  };

  const statusMeta = (() => {
    if (!audioState.enabled || audioState.status === 'muted') {
      return {
        label: 'MUTED',
        dotClass: 'bg-red-500',
        pillClass: 'bg-red-50 border-red-200 text-royal-red'
      };
    }
    if (audioState.status === 'playing') {
      return {
        label: 'PLAYING',
        dotClass: 'bg-emerald-500 animate-pulse',
        pillClass: 'bg-emerald-50 border-emerald-300 text-emerald-800'
      };
    }
    if (audioState.status === 'loading') {
      return {
        label: 'LOADING',
        dotClass: 'bg-amber-500 animate-pulse',
        pillClass: 'bg-amber-50 border-amber-300 text-amber-800'
      };
    }
    if (audioState.status === 'blocked') {
      return {
        label: 'UNLOCK',
        dotClass: 'bg-amber-500',
        pillClass: 'bg-amber-50 border-amber-300 text-amber-800'
      };
    }
    if (audioState.status === 'error') {
      return {
        label: 'AUDIO ERR',
        dotClass: 'bg-red-500',
        pillClass: 'bg-red-50 border-red-200 text-red-700'
      };
    }
    return {
      label: 'READY',
      dotClass: 'bg-emerald-600',
      pillClass: 'bg-royal-softCream border-royal-borderGold text-royal-ink'
    };
  })();

  const cursorTooltip = `SOLD Track: ${formatAudioTimestamp(cursorSeconds)} / ${formatAudioTimestamp(
    durationSeconds
  )} (${playCount} played)${
    audioState.lastSegment
      ? ` • Last: ${formatAudioTimestamp(audioState.lastSegment.start)}–${formatAudioTimestamp(
          audioState.lastSegment.end
        )}`
      : ''
  }${audioState.errorMessage ? ` • ${audioState.errorMessage}` : ''}`;

  return (
    <div
      className="flex items-center gap-1.5 bg-royal-softCream/90 border border-royal-borderGold rounded-xl px-2 py-1 shadow-xs"
      title={cursorTooltip}
    >
      <button
        type="button"
        onClick={handleToggle}
        className={`p-1 rounded-lg border transition-all cursor-pointer ${
          !audioState.enabled
            ? 'bg-red-100 border-royal-red text-royal-red'
            : 'bg-white hover:bg-royal-softCream border-royal-borderGold text-royal-emerald'
        }`}
        aria-label={audioState.enabled ? 'Mute SOLD Sound' : 'Unmute SOLD Sound'}
        title={audioState.enabled ? 'Sound ON — Click to mute' : 'Sound OFF — Click to unmute'}
      >
        {!audioState.enabled ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      </button>

      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(audioState.volume * 100)}
        onChange={handleVolumeChange}
        aria-label="SOLD sound volume"
        title={`Volume ${Math.round(audioState.volume * 100)}%`}
        className="w-14 sm:w-16 h-1.5 accent-[#781B20] cursor-pointer"
      />

      <button
        type="button"
        onClick={handleUnlockClick}
        title={
          audioState.status === 'blocked'
            ? 'Click to unlock browser SOLD song playback'
            : cursorTooltip
        }
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-black uppercase tracking-wider cursor-pointer ${statusMeta.pillClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
        <span>{statusMeta.label}</span>
      </button>

      {audioState.queueLength > 0 && (
        <span
          className="px-1.5 py-0.5 rounded-md bg-[#781B20] text-[#F8E6AE] text-[9px] font-black uppercase tracking-wider"
          title={`${audioState.queueLength} SOLD clip(s) queued`}
        >
          Q:{audioState.queueLength}
        </span>
      )}
    </div>
  );
}
