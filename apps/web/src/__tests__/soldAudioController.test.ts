import test from 'node:test';
import assert from 'node:assert/strict';
import type { SoldAudioSegmentPayload } from '@auctionos/shared';
import {
  SoldAudioController,
  type AudioElementLike,
  type BroadcastChannelLike,
  type StorageLike
} from '../lib/soldAudioController';

class MockStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

class MockChannel implements BroadcastChannelLike {
  onmessage: ((event: { data: any }) => void) | null = null;
  sent: unknown[] = [];
  postMessage(message: unknown) {
    this.sent.push(message);
  }
  close() {
    this.onmessage = null;
  }
}

class MockAudio implements AudioElementLike {
  src: string;
  preload = 'auto';
  volume = 1;
  currentTime = 0;
  duration = 157.776;
  paused = true;
  readyState = 4;
  playCount = 0;
  seeks: number[] = [];
  shouldRejectPlay: Error | null = null;
  private listeners = new Map<string, Set<(...args: any[]) => void>>();

  constructor(src: string) {
    this.src = src;
  }

  play(): Promise<void> {
    if (this.shouldRejectPlay) {
      return Promise.reject(this.shouldRejectPlay);
    }
    this.paused = false;
    this.playCount++;
    this.seeks.push(this.currentTime);
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }

  addEventListener(event: string, listener: (...args: any[]) => void): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
  }

  removeEventListener(event: string, listener: (...args: any[]) => void): void {
    this.listeners.get(event)?.delete(listener);
  }

  triggerTimeUpdate(currentTime: number): void {
    this.currentTime = currentTime;
    for (const cb of this.listeners.get('timeupdate') || []) {
      cb();
    }
  }

  triggerLoadedMetadata(duration = 157.776): void {
    this.duration = duration;
    this.readyState = 4;
    for (const cb of this.listeners.get('loadedmetadata') || []) {
      cb();
    }
  }
}

function makeSegment(
  eventId: string,
  segmentStart: number,
  segmentEnd: number,
  playCount: number
): SoldAudioSegmentPayload {
  return {
    eventId,
    auctionId: 'auc-1',
    tournamentId: 'tour-1',
    segmentStart,
    segmentEnd,
    nextCursor: segmentEnd >= 157.776 ? 0 : segmentEnd,
    durationSeconds: 157.776,
    playCount
  };
}

test('SoldAudioController reuses a single audio instance, queues rapidly, and dedupes duplicates', async () => {
  const createdAudios: MockAudio[] = [];
  const storage = new MockStorage();
  const channel = new MockChannel();

  const controller = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    createAudio: (src) => {
      const audio = new MockAudio(src);
      createdAudios.push(audio);
      return audio;
    },
    createChannel: () => channel
  });

  controller.preload();
  assert.equal(createdAudios.length, 1);

  // Enqueue 2 rapid consecutive SOLD events -> 2nd queues without overlapping 1st
  const firstAccepted = controller.enqueue(makeSegment('sale-1', 0, 4, 1));
  const secondAccepted = controller.enqueue(makeSegment('sale-2', 4, 8, 2));
  const duplicateIgnored = controller.enqueue(makeSegment('sale-1', 0, 4, 1));

  assert.equal(firstAccepted, true);
  assert.equal(secondAccepted, true);
  assert.equal(duplicateIgnored, false);
  assert.equal(createdAudios.length, 1);
  assert.equal(createdAudios[0].playCount, 1);
  assert.equal(createdAudios[0].seeks[0], 0);
  assert.equal(controller.getSnapshot().queueLength, 1);
  assert.equal(controller.getSnapshot().isPlaying, true);

  // Advance first clip to 4.0s -> stops 1st cleanly and immediately starts queued 2nd segment at 4s
  createdAudios[0].triggerTimeUpdate(4.0);
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(createdAudios[0].playCount, 2);
  assert.equal(createdAudios[0].seeks[1], 4);
  assert.equal(controller.getSnapshot().queueLength, 0);

  // Finish 2nd clip cleanly at 8.0s
  createdAudios[0].triggerTimeUpdate(8.0);
  assert.equal(controller.getSnapshot().isPlaying, false);
  assert.equal(controller.getSnapshot().status, 'idle');

  controller.dispose();
});

test('SoldAudioController remembers played events across refresh and avoids dual-tab duplicate playback', () => {
  const storage = new MockStorage();
  const audiosA: MockAudio[] = [];
  const audiosB: MockAudio[] = [];

  const tabA = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    now: () => 10000,
    createAudio: (src) => {
      const a = new MockAudio(src);
      audiosA.push(a);
      return a;
    },
    createChannel: () => null
  });

  const tabB = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    now: () => 10500,
    createAudio: (src) => {
      const a = new MockAudio(src);
      audiosB.push(a);
      return a;
    },
    createChannel: () => null
  });

  // Only leader Tab A plays sale-1
  assert.equal(tabA.enqueue(makeSegment('sale-1', 0, 4, 1)), true);
  assert.equal(tabB.enqueue(makeSegment('sale-1', 0, 4, 1)), false);
  assert.equal(audiosB.length, 0);

  // Simulate page refresh of Tab A: sale-1 should not replay after reload
  tabA.dispose();
  const refreshedTab = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    now: () => 12000,
    createAudio: (src) => {
      const a = new MockAudio(src);
      audiosA.push(a);
      return a;
    },
    createChannel: () => null
  });
  assert.equal(refreshedTab.enqueue(makeSegment('sale-1', 0, 4, 1)), false);
  assert.equal(refreshedTab.enqueue(makeSegment('sale-2', 4, 8, 2)), true);

  refreshedTab.dispose();
  tabB.dispose();
});

test('SoldAudioController muted state records backend segment progression without replaying old clips on unmute', () => {
  const storage = new MockStorage();
  const audios: MockAudio[] = [];
  const controller = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    createAudio: (src) => {
      const a = new MockAudio(src);
      audios.push(a);
      return a;
    },
    createChannel: () => null
  });

  controller.setEnabled(false);
  assert.equal(controller.getSnapshot().status, 'muted');

  const played = controller.enqueue(makeSegment('sale-3', 8, 12, 3));
  assert.equal(played, false);
  assert.equal(controller.getSnapshot().lastSegment?.start, 8);
  assert.equal(controller.getSnapshot().queueLength, 0);
  assert.equal(audios.length, 0);

  // Re-enabling sound stays idle without replaying sale-3
  controller.setEnabled(true);
  assert.equal(controller.getSnapshot().status, 'idle');
  assert.equal(controller.enqueue(makeSegment('sale-3', 8, 12, 3)), false);

  // Next sale (00:12-00:16) plays normally
  assert.equal(controller.enqueue(makeSegment('sale-4', 12, 16, 4)), true);
  assert.equal(audios[0].seeks[0], 12);

  controller.dispose();
});

test('SoldAudioController clamps partial end segment and handles autoplay rejection gracefully', async () => {
  const storage = new MockStorage();
  const audios: MockAudio[] = [];
  const controller = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    createAudio: (src) => {
      const a = new MockAudio(src);
      a.duration = 157.776;
      audios.push(a);
      return a;
    },
    createChannel: () => null
  });

  // Final partial segment (156 -> 157.776)
  controller.enqueue(makeSegment('sale-40', 156, 157.776, 40));
  assert.equal(audios[0].seeks[0], 156);
  audios[0].triggerTimeUpdate(157.76);
  assert.equal(controller.getSnapshot().isPlaying, false);

  // Simulate autoplay rejection on next clip -> never throws, updates status cleanly, and replays on unlockAudio()
  audios[0].shouldRejectPlay = Object.assign(new Error('Autoplay blocked'), {
    name: 'NotAllowedError'
  });
  controller.enqueue(makeSegment('sale-41', 0, 4, 41));
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(controller.getSnapshot().status, 'blocked');
  assert.equal(controller.getSnapshot().isPlaying, false);

  audios[0].shouldRejectPlay = null;
  controller.unlockAudio();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(controller.getSnapshot().status, 'playing');
  assert.equal(controller.getSnapshot().isPlaying, true);

  controller.dispose();
});

test('SoldAudioController defers seek until loadedmetadata when readyState is 0 and muted tab yields leadership', () => {
  const storage = new MockStorage();
  const audiosA: MockAudio[] = [];
  const audiosB: MockAudio[] = [];

  const tabA = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    now: () => 20000,
    createAudio: (src) => {
      const a = new MockAudio(src);
      a.readyState = 0;
      a.duration = NaN;
      audiosA.push(a);
      return a;
    },
    createChannel: () => null
  });

  const tabB = new SoldAudioController({
    auctionId: 'auc-1',
    storage,
    now: () => 20500,
    createAudio: (src) => {
      const a = new MockAudio(src);
      audiosB.push(a);
      return a;
    },
    createChannel: () => null
  });

  // Tab A mutes -> releases leadership so Tab B can immediately play
  tabA.setEnabled(false);
  assert.equal(tabB.enqueue(makeSegment('sale-10', 12, 16, 10)), true);
  assert.equal(audiosB.length, 1);
  assert.equal(audiosB[0].seeks[0], 12);

  // Re-enable Tab A with readyState=0 -> seek waits until loadedmetadata
  tabA.setEnabled(true);
  assert.equal(tabA.enqueue(makeSegment('sale-11', 16, 20, 11), { force: true }), true);
  assert.equal(audiosA[0].currentTime, 0);
  audiosA[0].triggerLoadedMetadata(157.776);
  assert.equal(audiosA[0].currentTime, 16);

  tabA.dispose();
  tabB.dispose();
});
