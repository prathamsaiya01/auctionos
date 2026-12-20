const GIT_SHA_PATTERN = /^[a-f0-9]{7,40}$/i;

export interface BuildIdentity {
  service: 'AUCTIONOS_API';
  buildId: string;
  gitSha: string | null;
}

/** Exposes only a validated source revision, never arbitrary environment values. */
export function getBuildIdentity(env: NodeJS.ProcessEnv = process.env): BuildIdentity {
  const candidate = String(env.RENDER_GIT_COMMIT || '').trim();
  const gitSha = GIT_SHA_PATTERN.test(candidate) ? candidate.toLowerCase() : null;

  return {
    service: 'AUCTIONOS_API',
    buildId: gitSha || 'unknown',
    gitSha
  };
}
