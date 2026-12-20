import type { SoldAudioSegmentPayload } from '@auctionos/shared';

export const DEFAULT_SOLD_AUDIO_SRC = '/audio/sold-sequence.mp3';
export const SOUND_MUTED_STORAGE_KEY = 'auctionos_sound_muted';
export const SOUND_VOLUME_STORAGE_KEY = 'auctionos_sold_audio_volume';
const SEEN_EVENTS_LIMIT = 200;
const LEADER_TTL_MS = 6000;
const LEADER_HEARTBEAT_MS = 2500;
const SEEK_TOLERANCE_SECONDS = 0.05;

export type SoldAudioStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'muted'
  | 'blocked'
  | 'error';

export interface SoldAudioSnapshot {
  enabled: boolean;
  volume: number;
  isPlaying: boolean;
  queueLength: number;
  status: SoldAudioStatus;
  loaded: boolean;
  lastSegment: {
    start: number;
    end: number;
    playCount: number;
    eventId: string;
  } | null;
  errorMessage: string | null;
}

export interface AudioElementLike {
  src: string;
  preload: string;
  volume: number;
  muted?: boolean;
  currentTime: number;
  duration: number;
  paused: boolean;
  seeking?: boolean;
  readyState: number;
  play: () => Promise<void> | void;
  pause: () => void;
  load?: () => void;
  canPlayType?: (type: string) => string;
  addEventListener: (event: string, listener: (...args: any[]) => void) => void;
  removeEventListener: (event: string, listener: (...args: any[]) => void) => void;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface BroadcastChannelLike {
  postMessage: (message: unknown) => void;
  close: () => void;
  onmessage: ((event: { data: any }) => void) | null;
}

export interface SoldAudioControllerOptions {
  auctionId: string;
  audioSrc?: string;
  createAudio?: (src: string) => AudioElementLike | null;
  storage?: StorageLike | null;
  createChannel?: (name: string) => BroadcastChannelLike | null;
  now?: () => number;
}

export function formatAudioTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return null;
}

function getDefaultAudioFactory(): (src: string) => AudioElementLike | null {
  return (src: string) => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }
    const audio = new Audio(src);
    audio.preload = 'auto';
    return audio as unknown as AudioElementLike;
  };
}

function getDefaultChannelFactory(): (name: string) => BroadcastChannelLike | null {
  return (name: string) => {
    try {
      if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
        return new BroadcastChannel(name) as unknown as BroadcastChannelLike;
      }
    } catch {
      // BroadcastChannel unavailable
    }
    return null;
  };
}

/**
 * Centralized, single-audio-instance playback controller for sequential 4-second SOLD clips.
 * Designed to live outside React state: one HTMLAudioElement per active auction session,
 * deterministic FIFO queueing, no overlapping segments, cross-tab & refresh deduplication,
 * and non-blocking failure handling.
 */
export class SoldAudioController {
  readonly auctionId: string;
  private readonly audioSrc: string;
  private readonly createAudio: (src: string) => AudioElementLike | null;
  private readonly storage: StorageLike | null;
  private readonly now: () => number;
  private readonly tabId: string;

  private audio: AudioElementLike | null = null;
  private channel: BroadcastChannelLike | null = null;
  private listeners = new Set<(state: SoldAudioSnapshot) => void>();

  private queue: SoldAudioSegmentPayload[] = [];
  private currentSegment: SoldAudioSegmentPayload | null = null;
  private pendingBlockedSegment: SoldAudioSegmentPayload | null = null;
  private pendingSeekStart: number | null = null;
  private playbackStartedForCurrent = false;
  private audioUnlocked = false;
  private unlockInFlight = false;
  private seenEventIds = new Set<string>();
  private seenEventOrder: string[] = [];

  private segmentEndTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private unloadHandler: (() => void) | null = null;
  private disposed = false;

  private state: SoldAudioSnapshot;

  constructor(options: SoldAudioControllerOptions) {
    this.auctionId = options.auctionId;
    this.audioSrc = options.audioSrc || DEFAULT_SOLD_AUDIO_SRC;
    this.createAudio = options.createAudio || getDefaultAudioFactory();
    this.storage = options.storage !== undefined ? options.storage : getDefaultStorage();
    this.now = options.now || (() => Date.now());
    this.tabId = `tab_${Math.random().toString(36).slice(2, 10)}_${this.now()}`;

    const initialEnabled = this.readInitialEnabled();
    const initialVolume = this.readInitialVolume();

    this.state = {
      enabled: initialEnabled,
      volume: initialVolume,
      isPlaying: false,
      queueLength: 0,
      status: initialEnabled ? 'idle' : 'muted',
      loaded: false,
      lastSegment: null,
      errorMessage: null
    };

    this.hydrateSeenEvents();
    this.initCrossTabSync(options.createChannel || getDefaultChannelFactory());
  }

  /**
   * Lazy-initializes the single shared HTMLAudioElement when the Auctioneer screen initializes.
   */
  preload(): void {
    if (this.disposed) return;
    this.ensureAudioInstance();
  }

  getSnapshot(): SoldAudioSnapshot {
    return { ...this.state };
  }

  subscribe(listener: (state: SoldAudioSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed || this.state.enabled === enabled) return;

    this.writeStorage(SOUND_MUTED_STORAGE_KEY, String(!enabled));
    this.state.enabled = enabled;

    if (!enabled) {
      this.queue = [];
      this.pendingBlockedSegment = null;
      this.stopCurrentPlayback(false);
      this.releaseLeadership();
      this.state.status = 'muted';
      this.state.isPlaying = false;
      this.state.queueLength = 0;
    } else {
      this.state.errorMessage = null;
      this.state.status = this.state.isPlaying ? 'playing' : 'idle';
      this.refreshLeadershipIfAvailable();
      // Attempt non-blocking audio unlock when user re-enables sound
      this.unlockAudio();
    }

    this.emitState();
  }

  setVolume(volume: number): void {
    if (this.disposed) return;
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    this.writeStorage(SOUND_VOLUME_STORAGE_KEY, clamped.toFixed(2));
    this.state.volume = clamped;
    if (this.audio) {
      this.audio.volume = clamped;
    }
    this.emitState();
  }

  /**
   * Unlocks browser autoplay restrictions silently during an explicit user interaction.
   * Real HTMLAudioElements require an actual play() invocation inside a user gesture.
   */
  unlockAudio(): void {
    if (this.disposed || !this.state.enabled) return;
    const audio = this.ensureAudioInstance();
    if (!audio) return;

    if (this.state.status === 'blocked') {
      this.state.status = this.currentSegment ? 'playing' : 'idle';
      this.state.errorMessage = null;
      this.emitState();
    }

    if (this.currentSegment) return;

    const isDomAudio =
      typeof window !== 'undefined' && typeof audio.canPlayType === 'function';

    // If a previous segment was blocked by autoplay, replay it immediately inside this user gesture
    if (this.pendingBlockedSegment) {
      const retrySeg = this.pendingBlockedSegment;
      this.pendingBlockedSegment = null;
      this.startSegment(retrySeg);
      return;
    }

    if (!isDomAudio || this.audioUnlocked || this.unlockInFlight) {
      return;
    }

    this.unlockInFlight = true;
    const prevMuted = Boolean(audio.muted);
    try {
      audio.muted = true;
      audio.volume = 0;
      const playResult = audio.play();
      if (playResult && typeof (playResult as Promise<void>).then === 'function') {
        (playResult as Promise<void>)
          .then(() => {
            this.unlockInFlight = false;
            this.audioUnlocked = true;
            if (!this.disposed && !this.currentSegment) {
              this.pauseSafely(audio);
              audio.muted = prevMuted;
              audio.volume = this.state.volume;
              if (this.pendingBlockedSegment) {
                const retrySeg = this.pendingBlockedSegment;
                this.pendingBlockedSegment = null;
                this.startSegment(retrySeg);
              }
            } else if (!this.disposed) {
              audio.muted = prevMuted;
              audio.volume = this.state.volume;
            }
          })
          .catch(() => {
            this.unlockInFlight = false;
            audio.muted = prevMuted;
            audio.volume = this.state.volume;
          });
      } else {
        this.unlockInFlight = false;
        this.audioUnlocked = true;
        if (!this.currentSegment) {
          this.pauseSafely(audio);
        }
        audio.muted = prevMuted;
        audio.volume = this.state.volume;
      }
    } catch {
      this.unlockInFlight = false;
      audio.muted = prevMuted;
      audio.volume = this.state.volume;
    }
  }

  /**
   * Enqueues a confirmed backend SOLD audio segment.
   * Safe against duplicate Socket.IO + HTTP responses, duplicate tabs, and page reloads.
   */
  enqueue(segment?: SoldAudioSegmentPayload | null, options?: { force?: boolean }): boolean {
    if (this.disposed || !segment || !segment.eventId) return false;
    if (segment.auctionId && segment.auctionId !== this.auctionId) return false;

    // 1. Deduplicate by unique sale purchaseId/eventId across session & refreshes
    if (this.seenEventIds.has(segment.eventId)) {
      return false;
    }

    // 2. When sound is muted, record progression without holding leadership or playing audio
    if (!this.state.enabled) {
      this.recordSeenEvent(segment.eventId);
      this.state.lastSegment = {
        start: segment.segmentStart,
        end: segment.segmentEnd,
        playCount: segment.playCount,
        eventId: segment.eventId
      };
      this.state.status = 'muted';
      this.emitState();
      return false;
    }

    // 3. Prevent two open Auctioneer tabs from both playing the same sale
    if (!this.tryAcquireLeadershipAndClaim(segment.eventId, options?.force)) {
      this.recordSeenEvent(segment.eventId);
      return false;
    }

    this.recordSeenEvent(segment.eventId);
    this.broadcastClaim(segment.eventId);

    this.state.lastSegment = {
      start: segment.segmentStart,
      end: segment.segmentEnd,
      playCount: segment.playCount,
      eventId: segment.eventId
    };

    // 4. Queue if a clip is already playing, otherwise play immediately
    if (this.currentSegment) {
      this.queue.push(segment);
      this.state.queueLength = this.queue.length;
      this.emitState();
      return true;
    }

    this.startSegment(segment);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopCurrentPlayback(true);
    this.queue = [];
    this.pendingBlockedSegment = null;
    this.pendingSeekStart = null;
    this.playbackStartedForCurrent = false;
    this.listeners.clear();

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.unloadHandler && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.unloadHandler);
      window.removeEventListener('beforeunload', this.unloadHandler);
      this.unloadHandler = null;
    }

    this.releaseLeadership();

    if (this.channel) {
      try {
        this.channel.onmessage = null;
        this.channel.close();
      } catch {
        // Ignore close errors
      }
      this.channel = null;
    }
  }

  private ensureAudioInstance(): AudioElementLike | null {
    if (this.audio || this.disposed) return this.audio;

    try {
      const audio = this.createAudio(this.audioSrc);
      if (!audio) return null;

      audio.preload = 'auto';
      audio.volume = this.state.volume;

      audio.addEventListener('canplaythrough', this.handleCanPlay);
      audio.addEventListener('loadedmetadata', this.handleLoadedMetadata);
      audio.addEventListener('timeupdate', this.handleTimeUpdate);
      audio.addEventListener('ended', this.handleAudioEnded);
      audio.addEventListener('error', this.handleAudioError);

      this.audio = audio;
      if (audio.readyState >= 1) {
        this.state.loaded = true;
      }
      return audio;
    } catch (err: any) {
      this.state.status = 'error';
      this.state.errorMessage = err?.message || 'Unable to initialize audio element';
      this.emitState();
      return null;
    }
  }

  private startSegment(segment: SoldAudioSegmentPayload): void {
    if (this.disposed) return;
    if (!this.state.enabled) {
      this.finishCurrentAndAdvance();
      return;
    }

    const audio = this.ensureAudioInstance();
    if (!audio) {
      this.state.status = 'error';
      this.state.errorMessage = 'Audio playback unavailable';
      this.finishCurrentAndAdvance();
      return;
    }

    this.clearSegmentTimer();
    this.playbackStartedForCurrent = false;
    this.pendingSeekStart = null;
    this.currentSegment = segment;

    const effectiveDuration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : segment.durationSeconds;

    const safeStart = Math.max(0, Math.min(segment.segmentStart, Math.max(0, effectiveDuration - 0.05)));
    const safeEnd = Math.max(
      safeStart + 0.1,
      Math.min(segment.segmentEnd, effectiveDuration)
    );
    const clipDurationMs = Math.max(150, Math.round((safeEnd - safeStart) * 1000));

    this.currentSegment = {
      ...segment,
      segmentStart: safeStart,
      segmentEnd: safeEnd
    };

    this.state.isPlaying = true;
    this.state.queueLength = this.queue.length;
    this.state.status = audio.readyState >= 1 ? 'playing' : 'loading';
    this.state.errorMessage = null;
    this.emitState();

    try {
      audio.muted = false;
      audio.volume = this.state.volume;

      if (audio.readyState >= 1) {
        if (Math.abs(audio.currentTime - safeStart) > SEEK_TOLERANCE_SECONDS) {
          audio.currentTime = safeStart;
        }
      } else {
        // Metadata not yet loaded: defer seek until loadedmetadata fires
        this.pendingSeekStart = safeStart;
      }

      const scheduleTimerAfterPlay = () => {
        if (this.disposed || this.currentSegment?.eventId !== segment.eventId) return;
        this.playbackStartedForCurrent = true;
        // Start boundary timer once playback actually begins (and seek if metadata already ready)
        if (this.pendingSeekStart === null) {
          this.scheduleSegmentEndTimer(segment.eventId, clipDurationMs + 120);
        } else {
          // Safety fallback in case metadata stalls
          this.scheduleSegmentEndTimer(segment.eventId, clipDurationMs + 4000);
        }
      };

      const playResult = audio.play();
      if (playResult && typeof (playResult as Promise<void>).then === 'function') {
        (playResult as Promise<void>)
          .then(() => {
            if (this.disposed || this.currentSegment?.eventId !== segment.eventId) return;
            this.audioUnlocked = true;
            this.state.loaded = audio.readyState >= 1 || this.state.loaded;
            this.state.status = 'playing';
            this.emitState();
            scheduleTimerAfterPlay();
          })
          .catch((err: any) => {
            if (this.disposed || this.currentSegment?.eventId !== segment.eventId) return;
            const isAutoplayError =
              err?.name === 'NotAllowedError' ||
              String(err?.message || '')
                .toLowerCase()
                .includes('autoplay') ||
              String(err?.message || '')
                .toLowerCase()
                .includes('interact');
            if (isAutoplayError) {
              this.pendingBlockedSegment = segment;
              this.state.status = 'blocked';
              this.state.errorMessage = 'Click anywhere or tap UNLOCK to play SOLD song';
            } else {
              this.state.status = 'error';
              this.state.errorMessage = err?.message || 'Audio playback failed';
            }
            this.finishCurrentAndAdvance();
          });
      } else {
        this.audioUnlocked = true;
        this.state.status = 'playing';
        this.emitState();
        scheduleTimerAfterPlay();
      }
    } catch (err: any) {
      this.state.status = 'error';
      this.state.errorMessage = err?.message || 'Failed to seek or play audio';
      this.finishCurrentAndAdvance();
    }
  }

  private scheduleSegmentEndTimer(eventId: string, delayMs: number): void {
    this.clearSegmentTimer();
    this.segmentEndTimer = setTimeout(() => {
      if (this.currentSegment?.eventId === eventId && this.audio) {
        this.pauseSafely(this.audio);
        this.finishCurrentAndAdvance();
      }
    }, delayMs);
  }

  private finishCurrentAndAdvance(): void {
    this.clearSegmentTimer();
    this.currentSegment = null;
    this.pendingSeekStart = null;
    this.playbackStartedForCurrent = false;

    if (!this.disposed && this.state.enabled && this.queue.length > 0 && this.state.status !== 'blocked') {
      const next = this.queue.shift()!;
      this.state.queueLength = this.queue.length;
      this.startSegment(next);
      return;
    }

    this.state.isPlaying = false;
    this.state.queueLength = this.queue.length;
    if (!this.state.enabled) {
      this.state.status = 'muted';
    } else if (this.state.status === 'playing' || this.state.status === 'loading') {
      this.state.status = 'idle';
    }
    this.emitState();
  }

  private stopCurrentPlayback(detachListeners: boolean): void {
    this.clearSegmentTimer();
    this.currentSegment = null;
    this.pendingSeekStart = null;
    this.playbackStartedForCurrent = false;

    if (this.audio) {
      this.pauseSafely(this.audio);
      if (detachListeners) {
        this.audio.removeEventListener('canplaythrough', this.handleCanPlay);
        this.audio.removeEventListener('loadedmetadata', this.handleLoadedMetadata);
        this.audio.removeEventListener('timeupdate', this.handleTimeUpdate);
        this.audio.removeEventListener('ended', this.handleAudioEnded);
        this.audio.removeEventListener('error', this.handleAudioError);
        this.audio = null;
      }
    }
  }

  private pauseSafely(audio: AudioElementLike): void {
    try {
      audio.pause();
    } catch {
      // Ignore pause errors
    }
  }

  private clearSegmentTimer(): void {
    if (this.segmentEndTimer) {
      clearTimeout(this.segmentEndTimer);
      this.segmentEndTimer = null;
    }
  }

  private readonly handleLoadedMetadata = () => {
    if (this.disposed) return;
    if (!this.state.loaded) {
      this.state.loaded = true;
    }
    if (this.currentSegment && this.audio && this.pendingSeekStart !== null) {
      const effectiveDuration =
        Number.isFinite(this.audio.duration) && this.audio.duration > 0
          ? this.audio.duration
          : this.currentSegment.durationSeconds;
      const safeStart = Math.max(
        0,
        Math.min(this.pendingSeekStart, Math.max(0, effectiveDuration - 0.05))
      );
      const safeEnd = Math.max(
        safeStart + 0.1,
        Math.min(this.currentSegment.segmentEnd, effectiveDuration)
      );
      this.currentSegment = {
        ...this.currentSegment,
        segmentStart: safeStart,
        segmentEnd: safeEnd
      };
      this.pendingSeekStart = null;
      try {
        if (Math.abs(this.audio.currentTime - safeStart) > SEEK_TOLERANCE_SECONDS) {
          this.audio.currentTime = safeStart;
        }
      } catch {
        // Ignore seek errors
      }
      if (this.playbackStartedForCurrent) {
        const clipDurationMs = Math.max(150, Math.round((safeEnd - safeStart) * 1000));
        this.scheduleSegmentEndTimer(this.currentSegment.eventId, clipDurationMs + 120);
      }
    }
    this.emitState();
  };

  private readonly handleCanPlay = () => {
    if (this.disposed) return;
    if (!this.state.loaded) {
      this.state.loaded = true;
      this.emitState();
    }
  };

  private readonly handleTimeUpdate = () => {
    if (this.disposed || !this.currentSegment || !this.audio) return;
    if (this.audio.seeking || this.pendingSeekStart !== null) return;
    if (this.audio.currentTime >= this.currentSegment.segmentEnd - 0.03) {
      this.pauseSafely(this.audio);
      this.finishCurrentAndAdvance();
    }
  };

  private readonly handleAudioEnded = () => {
    if (this.disposed || !this.currentSegment) return;
    this.finishCurrentAndAdvance();
  };

  private readonly handleAudioError = () => {
    if (this.disposed) return;
    this.state.status = 'error';
    this.state.errorMessage = 'Unable to load SOLD audio track';
    if (this.currentSegment) {
      this.finishCurrentAndAdvance();
    } else {
      this.emitState();
    }
  };

  private readInitialEnabled(): boolean {
    const raw = this.readStorage(SOUND_MUTED_STORAGE_KEY);
    return raw !== 'true';
  }

  private readInitialVolume(): number {
    const raw = this.readStorage(SOUND_VOLUME_STORAGE_KEY);
    if (!raw) return 0.85;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0.85;
    return Math.max(0, Math.min(1, parsed));
  }

  private get seenStorageKey(): string {
    return `auctionos_sold_audio_seen_${this.auctionId}`;
  }

  private get leaderStorageKey(): string {
    return `auctionos_sold_audio_leader_${this.auctionId}`;
  }

  private hydrateSeenEvents(): void {
    const raw = this.readStorage(this.seenStorageKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && !this.seenEventIds.has(item)) {
            this.seenEventIds.add(item);
            this.seenEventOrder.push(item);
          }
        }
      }
    } catch {
      // Ignore malformed storage
    }
  }

  private recordSeenEvent(eventId: string): void {
    if (this.seenEventIds.has(eventId)) return;
    this.seenEventIds.add(eventId);
    this.seenEventOrder.push(eventId);
    while (this.seenEventOrder.length > SEEN_EVENTS_LIMIT) {
      const removed = this.seenEventOrder.shift();
      if (removed) this.seenEventIds.delete(removed);
    }
    this.writeStorage(this.seenStorageKey, JSON.stringify(this.seenEventOrder));
  }

  private initCrossTabSync(
    createChannel: (name: string) => BroadcastChannelLike | null
  ): void {
    const channel = createChannel(`auctionos_sold_audio_${this.auctionId}`);
    if (channel) {
      channel.onmessage = (event) => {
        const msg = event?.data;
        if (!msg || msg.senderTabId === this.tabId) return;
        if (msg.type === 'CLAIM_EVENT' && typeof msg.eventId === 'string') {
          this.recordSeenEvent(msg.eventId);
        }
      };
      this.channel = channel;
    }

    // Become leader if none is active and this tab is unmuted
    if (this.state.enabled) {
      this.refreshLeadershipIfAvailable();
    }
    if (typeof setInterval !== 'undefined') {
      this.heartbeatTimer = setInterval(() => {
        if (!this.disposed) {
          this.renewLeadershipIfHolder();
        }
      }, LEADER_HEARTBEAT_MS);
    }

    if (typeof window !== 'undefined') {
      this.unloadHandler = () => {
        this.releaseLeadership();
      };
      window.addEventListener('pagehide', this.unloadHandler);
      window.addEventListener('beforeunload', this.unloadHandler);
    }
  }

  private broadcastClaim(eventId: string): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage({
        type: 'CLAIM_EVENT',
        eventId,
        senderTabId: this.tabId
      });
    } catch {
      // Ignore channel failures
    }
  }

  private isTabVisible(): boolean {
    if (typeof document === 'undefined') return true;
    return !document.hidden;
  }

  private readLeaderRecord(): { tabId: string; updatedAt: number; visible?: boolean } | null {
    const raw = this.readStorage(this.leaderStorageKey);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.tabId === 'string' && typeof parsed.updatedAt === 'number') {
        return parsed;
      }
    } catch {
      // Ignore malformed leader record
    }
    return null;
  }

  private refreshLeadershipIfAvailable(force = false): boolean {
    if (!this.storage) return true;
    if (!this.state.enabled && !force) return false;
    const now = this.now();
    const visible = this.isTabVisible();
    const existing = this.readLeaderRecord();
    if (
      !force &&
      existing &&
      existing.tabId !== this.tabId &&
      now - existing.updatedAt < LEADER_TTL_MS &&
      (existing.visible !== false || !visible)
    ) {
      return false;
    }
    this.writeStorage(
      this.leaderStorageKey,
      JSON.stringify({ tabId: this.tabId, updatedAt: now, visible })
    );
    return true;
  }

  private renewLeadershipIfHolder(): void {
    if (!this.state.enabled || this.state.status === 'blocked') {
      this.releaseLeadership();
      return;
    }
    const existing = this.readLeaderRecord();
    const visible = this.isTabVisible();
    if (
      !existing ||
      existing.tabId === this.tabId ||
      this.now() - existing.updatedAt >= LEADER_TTL_MS ||
      (existing.visible === false && visible)
    ) {
      this.writeStorage(
        this.leaderStorageKey,
        JSON.stringify({ tabId: this.tabId, updatedAt: this.now(), visible })
      );
    }
  }

  private tryAcquireLeadershipAndClaim(eventId: string, force = false): boolean {
    if (!this.storage) return true;
    const claimKey = `auctionos_sold_claim_${this.auctionId}_${eventId}`;
    const existingClaim = this.readStorage(claimKey);
    if (existingClaim && existingClaim !== this.tabId) {
      return false;
    }
    if (!this.refreshLeadershipIfAvailable(force)) {
      return false;
    }
    this.writeStorage(claimKey, this.tabId);
    return true;
  }

  private releaseLeadership(): void {
    const existing = this.readLeaderRecord();
    if (existing && existing.tabId === this.tabId) {
      try {
        this.storage?.removeItem(this.leaderStorageKey);
      } catch {
        // Ignore removal errors
      }
    }
  }

  private readStorage(key: string): string | null {
    if (!this.storage) return null;
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(key, value);
    } catch {
      // Ignore write failures
    }
  }

  private emitState(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

const controllerRegistry = new Map<string, SoldAudioController>();
const controllerRetainCounts = new Map<string, number>();
const pendingDisposeTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function getSoldAudioController(auctionId: string): SoldAudioController {
  const pendingTimer = pendingDisposeTimers.get(auctionId);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingDisposeTimers.delete(auctionId);
  }
  let controller = controllerRegistry.get(auctionId);
  if (!controller) {
    controller = new SoldAudioController({ auctionId });
    controllerRegistry.set(auctionId, controller);
  }
  return controller;
}

export function retainSoldAudioController(auctionId: string): SoldAudioController {
  const controller = getSoldAudioController(auctionId);
  controllerRetainCounts.set(auctionId, (controllerRetainCounts.get(auctionId) || 0) + 1);
  return controller;
}

export function releaseSoldAudioController(auctionId: string): void {
  const nextCount = Math.max(0, (controllerRetainCounts.get(auctionId) || 0) - 1);
  controllerRetainCounts.set(auctionId, nextCount);
  if (nextCount > 0) return;

  const existingTimer = pendingDisposeTimers.get(auctionId);
  if (existingTimer) clearTimeout(existingTimer);

  // Short grace delay avoids destroying the preloaded <audio> element during React StrictMode remounts
  const timer = setTimeout(() => {
    pendingDisposeTimers.delete(auctionId);
    if ((controllerRetainCounts.get(auctionId) || 0) === 0) {
      disposeSoldAudioController(auctionId);
    }
  }, 250);
  pendingDisposeTimers.set(auctionId, timer);
}

export function disposeSoldAudioController(auctionId: string): void {
  const pendingTimer = pendingDisposeTimers.get(auctionId);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingDisposeTimers.delete(auctionId);
  }
  controllerRetainCounts.delete(auctionId);
  const controller = controllerRegistry.get(auctionId);
  if (controller) {
    controller.dispose();
    controllerRegistry.delete(auctionId);
  }
}
