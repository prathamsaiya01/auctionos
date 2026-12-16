import test from 'node:test';
import assert from 'node:assert/strict';
import { getBuildIdentity } from '../config/buildIdentity';

test('build identity exposes a validated Render Git SHA only', () => {
  assert.deepEqual(getBuildIdentity({ RENDER_GIT_COMMIT: 'CA95FD9C20730B1FB8961EFACFEE0C608DF81B16' }), {
    service: 'AUCTIONOS_API',
    buildId: 'ca95fd9c20730b1fb8961efacfee0c608df81b16',
    gitSha: 'ca95fd9c20730b1fb8961efacfee0c608df81b16'
  });
});

test('build identity rejects arbitrary values and never echoes environment secrets', () => {
  const identity = getBuildIdentity({
    RENDER_GIT_COMMIT: 'arbitrary-value',
    DATABASE_URL: 'do-not-expose',
    JWT_SECRET: 'do-not-expose'
  } as NodeJS.ProcessEnv);

  assert.deepEqual(identity, { service: 'AUCTIONOS_API', buildId: 'unknown', gitSha: null });
  assert.equal(JSON.stringify(identity).includes('do-not-expose'), false);
});
