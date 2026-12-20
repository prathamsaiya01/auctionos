import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlayerBasePrice, createPlayerSchema, updatePlayerSchema } from '@auctionos/shared';

test('validatePlayerBasePrice accepts 2000 and arbitrary integer prices across MEN, WOMEN, and LEGENDS', () => {
  for (const minRule of [undefined, 0, 500, 1000, 2000]) {
    const res = validatePlayerBasePrice(2000, { minBasePrice: minRule });
    assert.equal(res.valid, true, `₹2,000 must be accepted when minBasePrice=${String(minRule)}`);
    assert.equal(res.value, 2000, 'Must preserve exact entered amount without rounding or altering');
  }

  for (const price of [100, 1250, 1750, 2000, 2345, 5000]) {
    const res = validatePlayerBasePrice(price);
    assert.equal(res.valid, true);
    assert.equal(res.value, price);
  }
});

test('validatePlayerBasePrice rejects invalid prices cleanly without silent rounding', () => {
  const decimal = validatePlayerBasePrice(2000.5);
  assert.equal(decimal.valid, false);
  assert.match(decimal.error || '', /whole number/i);

  const negative = validatePlayerBasePrice(-500);
  assert.equal(negative.valid, false);
  assert.match(negative.error || '', /negative/i);

  const belowMin = validatePlayerBasePrice(1500, { minBasePrice: 2000 });
  assert.equal(belowMin.valid, false);
  assert.match(belowMin.error || '', /2,000/);

  const empty = validatePlayerBasePrice('');
  assert.equal(empty.valid, false);
});

test('shared createPlayerSchema and updatePlayerSchema accept ₹2,000 for Men, Women, and Legends categories', () => {
  for (const category of ['MEN', 'WOMEN', 'LEGENDS']) {
    const parsedCreate = createPlayerSchema.parse({
      tournamentId: '11111111-1111-4111-8111-111111111111',
      fullName: `Test ${category} Player`,
      role: 'ALL_ROUNDER',
      playerCategory: category,
      basePrice: 2000
    });
    assert.equal(parsedCreate.basePrice, 2000);
    assert.equal(parsedCreate.playerCategory, category);

    const parsedUpdate = updatePlayerSchema.parse({
      playerCategory: category,
      basePrice: 2000
    });
    assert.equal(parsedUpdate.basePrice, 2000);
  }
});
