import dotenv from 'dotenv';
import path from 'path';

// Load root .env
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const DEV_JWT_FALLBACK = 'super_secret_auctionos_jwt_token_key_change_in_production_min32chars';
const nodeEnv = process.env.NODE_ENV || 'development';

if (nodeEnv === 'production') {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEV_JWT_FALLBACK || process.env.JWT_SECRET.length < 32) {
    throw new Error('FATAL: JWT_SECRET must be set to a strong unique secret (min 32 chars) in production.');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('FATAL: DATABASE_URL must be set in production.');
  }
}

const rawCorsOrigins = [
  process.env.CORS_ORIGINS,
  process.env.CORS_ORIGIN,
  process.env.NEXT_PUBLIC_APP_URL
]
  .filter(Boolean)
  .join(',');

const corsOrigins = Array.from(
  new Set(
    rawCorsOrigins
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  )
);

export function isAllowedOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (nodeEnv !== 'production') return true;
  if (corsOrigins.length === 0) return false;
  return corsOrigins.includes(origin.replace(/\/+$/, ''));
}

const rawRedisUrl = typeof process.env.REDIS_URL === 'string' ? process.env.REDIS_URL.trim() : '';

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  webPort: parseInt(process.env.WEB_PORT || '3000', 10),
  nodeEnv,
  jwtSecret: process.env.JWT_SECRET || DEV_JWT_FALLBACK,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  frontendUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  corsOrigins,
  databaseUrl: process.env.DATABASE_URL || 'postgresql://auctionos:auctionos_secret_password@localhost:5432/auctionos_db?schema=public',
  redisUrl: rawRedisUrl || (nodeEnv === 'production' ? '' : 'redis://localhost:6379'),
  auctionResetPasswordHash: (process.env.AUCTION_RESET_PASSWORD_HASH || '').trim(),
  auctionResetPassword: process.env.AUCTION_RESET_PASSWORD || ''
};
