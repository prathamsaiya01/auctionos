import Redis from 'ioredis';
import { config } from './env';

let redisClient: Redis | null = null;
let redisSubClient: Redis | null = null;
let redisAvailable = false;
let warnedUnavailable = false;

export function getRedisClient(): Redis | null {
  if (!config.redisUrl) return null;

  if (!redisClient) {
    redisClient = new Redis(config.redisUrl, {
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 5) return 15000;
        return Math.min(times * 500, 3000);
      }
    });

    redisClient.on('ready', () => {
      redisAvailable = true;
      warnedUnavailable = false;
      console.log('[Redis] Connected and ready for shared ephemeral state');
    });

    redisClient.on('error', (err) => {
      redisAvailable = false;
      if (!warnedUnavailable) {
        warnedUnavailable = true;
        console.warn('[Redis] Unavailable, falling back cleanly to local memory:', err.message);
      }
    });

    redisClient.on('close', () => {
      redisAvailable = false;
    });

    redisClient.connect().catch(() => {
      redisAvailable = false;
    });
  }

  return redisAvailable && redisClient.status === 'ready' ? redisClient : null;
}

export function isRedisAvailable(): boolean {
  return Boolean(getRedisClient());
}

/**
 * Initializes a Redis Pub/Sub subscriber for multi-instance Socket.IO fan-out
 */
export function subscribeRedisChannel(
  channel: string,
  handler: (rawMessage: string) => void
): () => void {
  if (!config.redisUrl) return () => {};

  try {
    if (!redisSubClient) {
      redisSubClient = new Redis(config.redisUrl, {
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true
      });
      redisSubClient.on('error', () => {});
      redisSubClient.connect().catch(() => {});
    }

    const onMessage = (ch: string, msg: string) => {
      if (ch === channel) handler(msg);
    };

    redisSubClient.on('message', onMessage);
    redisSubClient.subscribe(channel).catch(() => {});

    return () => {
      redisSubClient?.off('message', onMessage);
    };
  } catch {
    return () => {};
  }
}

export async function publishRedisChannel(channel: string, payload: unknown): Promise<void> {
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.publish(channel, JSON.stringify(payload));
  } catch {
    // Non-blocking fallback
  }
}

export async function closeRedisClients(): Promise<void> {
  const clients = [redisClient, redisSubClient];
  redisClient = null;
  redisSubClient = null;
  redisAvailable = false;
  await Promise.all(
    clients.map(async (c) => {
      if (!c) return;
      try {
        await c.quit();
      } catch {
        c.disconnect();
      }
    })
  );
}
