import Redis from 'ioredis';
import { config } from './env';

export type RedisValidationReason =
  | 'missing'
  | 'malformed_url'
  | 'unsupported_protocol'
  | 'missing_hostname'
  | 'invalid_port';

export interface RedisUrlValidationResult {
  valid: boolean;
  normalizedUrl: string | null;
  sanitizedTarget: string | null;
  reason: RedisValidationReason | null;
}

let redisClient: Redis | null = null;
let redisSubClient: Redis | null = null;
let redisAvailable = false;
let warnedUnavailable = false;
let lastInvalidConfigDiagnosticKey: string | null = null;
let runtimeUrlOverride: string | null | undefined = undefined;

/**
 * Strips embedded credentials/userinfo and accidental raw URL secrets from diagnostic strings.
 */
export function sanitizeRedisErrorMessage(message?: string | null): string {
  if (!message || typeof message !== 'string') return 'Unknown Redis error';
  return message
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^@\s]+@/g, '$1***@')
    .replace(/(password|token|secret|auth)=([^\s&]+)/gi, '$1=***');
}

/**
 * Validates and trims a Redis connection string. Supports only redis:// and rediss://.
 * Returns a sanitized target (protocol + host + port) that never exposes credentials.
 */
export function validateRedisUrl(rawUrl?: string | null): RedisUrlValidationResult {
  if (typeof rawUrl !== 'string') {
    return { valid: false, normalizedUrl: null, sanitizedTarget: null, reason: 'missing' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: null, sanitizedTarget: null, reason: 'missing' };
  }

  // Reject wrapped quotes, internal whitespace, or control chars copied from env dashboards
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    /[\s\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return { valid: false, normalizedUrl: null, sanitizedTarget: null, reason: 'malformed_url' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: null, sanitizedTarget: null, reason: 'malformed_url' };
  }

  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    return {
      valid: false,
      normalizedUrl: null,
      sanitizedTarget: null,
      reason: 'unsupported_protocol'
    };
  }

  if (!parsed.hostname || !parsed.hostname.trim()) {
    return {
      valid: false,
      normalizedUrl: null,
      sanitizedTarget: null,
      reason: 'missing_hostname'
    };
  }

  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return {
        valid: false,
        normalizedUrl: null,
        sanitizedTarget: null,
        reason: 'invalid_port'
      };
    }
  }

  const sanitizedTarget = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}`;
  return {
    valid: true,
    normalizedUrl: trimmed,
    sanitizedTarget,
    reason: null
  };
}

function getEffectiveRedisUrl(): string {
  if (runtimeUrlOverride !== undefined) {
    return runtimeUrlOverride ?? '';
  }
  return config.redisUrl || '';
}

function logInvalidConfigOnce(validation: RedisUrlValidationResult): void {
  const key = validation.reason || 'invalid';
  if (lastInvalidConfigDiagnosticKey === key) return;
  lastInvalidConfigDiagnosticKey = key;

  if (validation.reason === 'missing') {
    console.warn('[Redis] REDIS_URL not configured; using local in-memory fallback.');
  } else {
    console.warn(
      `[Redis] Invalid REDIS_URL configuration (${key}); falling back cleanly to local memory.`
    );
  }
}

export function getRedisDiagnostics(): {
  configured: boolean;
  valid: boolean;
  available: boolean;
  sanitizedTarget: string | null;
  reason: RedisValidationReason | null;
} {
  const raw = getEffectiveRedisUrl();
  const validation = validateRedisUrl(raw);
  return {
    configured: Boolean(raw && raw.trim()),
    valid: validation.valid,
    available: Boolean(redisAvailable && redisClient && redisClient.status === 'ready'),
    sanitizedTarget: validation.sanitizedTarget,
    reason: validation.reason
  };
}

/**
 * Test helper for exercising valid/invalid/unavailable Redis configurations safely.
 */
export async function configureRedisForTesting(overrideUrl?: string | null): Promise<void> {
  await closeRedisClients();
  runtimeUrlOverride = overrideUrl;
  lastInvalidConfigDiagnosticKey = null;
  warnedUnavailable = false;
}

export function getRedisClient(): Redis | null {
  const validation = validateRedisUrl(getEffectiveRedisUrl());
  if (!validation.valid || !validation.normalizedUrl) {
    logInvalidConfigOnce(validation);
    return null;
  }

  if (!redisClient) {
    try {
      const client = new Redis(validation.normalizedUrl, {
        connectTimeout: 5000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true,
        retryStrategy(times) {
          if (times > 5) return 15000;
          return Math.min(times * 500, 3000);
        }
      });

      client.on('ready', () => {
        redisAvailable = true;
        warnedUnavailable = false;
        console.log(`[Redis] Connected and ready (${validation.sanitizedTarget})`);
      });

      client.on('error', (err) => {
        redisAvailable = false;
        if (!warnedUnavailable) {
          warnedUnavailable = true;
          console.warn(
            `[Redis] Unavailable (${validation.sanitizedTarget}), falling back cleanly to local memory:`,
            sanitizeRedisErrorMessage(err?.message)
          );
        }
      });

      client.on('close', () => {
        redisAvailable = false;
      });

      redisClient = client;
      client.connect().catch(() => {
        redisAvailable = false;
      });
    } catch (err: any) {
      redisClient = null;
      redisAvailable = false;
      if (!warnedUnavailable) {
        warnedUnavailable = true;
        console.warn(
          '[Redis] Client initialization failed; falling back cleanly to local memory:',
          sanitizeRedisErrorMessage(err?.message)
        );
      }
      return null;
    }
  }

  return redisAvailable && redisClient.status === 'ready' ? redisClient : null;
}

export function isRedisAvailable(): boolean {
  return Boolean(getRedisClient());
}

/**
 * Initializes a Redis Pub/Sub subscriber for multi-instance Socket.IO fan-out.
 */
export function subscribeRedisChannel(
  channel: string,
  handler: (rawMessage: string) => void
): () => void {
  const validation = validateRedisUrl(getEffectiveRedisUrl());
  if (!validation.valid || !validation.normalizedUrl) {
    logInvalidConfigOnce(validation);
    return () => {};
  }

  try {
    if (!redisSubClient) {
      const sub = new Redis(validation.normalizedUrl, {
        connectTimeout: 5000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true
      });
      sub.on('error', (err) => {
        if (!warnedUnavailable) {
          warnedUnavailable = true;
          console.warn(
            `[Redis] Pub/Sub unavailable (${validation.sanitizedTarget}), local room broadcast active:`,
            sanitizeRedisErrorMessage(err?.message)
          );
        }
      });
      redisSubClient = sub;
      sub.connect().catch(() => {});
    }

    const onMessage = (ch: string, msg: string) => {
      if (ch === channel) handler(msg);
    };

    redisSubClient.on('message', onMessage);
    redisSubClient.subscribe(channel).catch(() => {});

    return () => {
      redisSubClient?.off('message', onMessage);
    };
  } catch (err: any) {
    redisSubClient = null;
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      console.warn(
        '[Redis] Pub/Sub initialization failed; local room broadcast active:',
        sanitizeRedisErrorMessage(err?.message)
      );
    }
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
  warnedUnavailable = false;
  lastInvalidConfigDiagnosticKey = null;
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
