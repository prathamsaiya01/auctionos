import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePurseState,
  DEFAULT_PURSE_ALERT_THRESHOLDS,
  evaluateTeamPurseAlert
} from '../purse';

test('evaluateTeamPurseAlert identifies SAFE capacity cleanly', () => {
  const purse = calculatePurseState({
    totalKitty: 100000,
    amountSpent: 20000,
    playersPurchased: 3,
    maxSquadSize: 15,
    minBasePrice: 2000
  });
  // remainingSlots = 12, onHold = 24000, available = 80000, maximumBid = 56000, spare = 56000
  const alert = evaluateTeamPurseAlert(purse, 20000);
  assert.equal(alert.level, 'SAFE');
  assert.equal(alert.tone, 'green');
  assert.equal(alert.canPlaceCandidateBid, true);
  assert.equal(alert.sparePurse, 56000);
});

test('evaluateTeamPurseAlert triggers NEAR_MAX_BID with default and custom thresholds', () => {
  const purse = calculatePurseState({
    totalKitty: 100000,
    amountSpent: 46000,
    playersPurchased: 5,
    maxSquadSize: 15,
    minBasePrice: 2000
  });
  // onHold = 20000, available = 54000, maxBid = 34000
  // 85% of 34000 = 28900
  const nearDefault = evaluateTeamPurseAlert(purse, 30000);
  assert.equal(nearDefault.level, 'NEAR_MAX_BID');
  assert.equal(nearDefault.tone, 'amber');
  assert.equal(nearDefault.canPlaceCandidateBid, true);

  // Relax threshold to 95% -> 30000 should be SAFE under custom threshold without mutating formula
  const safeCustom = evaluateTeamPurseAlert(purse, 30000, {
    ...DEFAULT_PURSE_ALERT_THRESHOLDS,
    nearMaxBidRatio: 0.95
  });
  assert.equal(safeCustom.level, 'SAFE');
  assert.equal(safeCustom.tone, 'green');
});

test('evaluateTeamPurseAlert flags MAX_BID_REACHED and rejects BID_EXCEEDS_MAX', () => {
  const purse = calculatePurseState({
    totalKitty: 100000,
    amountSpent: 50000,
    playersPurchased: 5,
    maxSquadSize: 15,
    minBasePrice: 2000
  });
  // onHold = 20000, available = 50000, maximumBid = 30000

  const atLimit = evaluateTeamPurseAlert(purse, 30000);
  assert.equal(atLimit.level, 'MAX_BID_REACHED');
  assert.equal(atLimit.tone, 'red');
  assert.equal(atLimit.canPlaceCandidateBid, true);

  const overLimit = evaluateTeamPurseAlert(purse, 31000);
  assert.equal(overLimit.level, 'BID_EXCEEDS_MAX');
  assert.equal(overLimit.tone, 'red');
  assert.equal(overLimit.canPlaceCandidateBid, false);
});

test('evaluateTeamPurseAlert detects INSUFFICIENT_SPARE_PURSE and SQUAD_FULL', () => {
  const lowSparePurse = calculatePurseState({
    totalKitty: 50000,
    amountSpent: 32000,
    playersPurchased: 6,
    maxSquadSize: 15,
    minBasePrice: 2000
  });
  // remainingSlots = 9, onHold = 18000, available = 18000 => maximumBid = 0
  const insufficient = evaluateTeamPurseAlert(lowSparePurse, 2000);
  assert.equal(insufficient.level, 'INSUFFICIENT_SPARE_PURSE');
  assert.equal(insufficient.tone, 'red');
  assert.equal(insufficient.canPlaceCandidateBid, false);

  const fullSquad = calculatePurseState({
    totalKitty: 100000,
    amountSpent: 75000,
    playersPurchased: 15,
    maxSquadSize: 15,
    minBasePrice: 2000
  });
  const fullAlert = evaluateTeamPurseAlert(fullSquad, 5000);
  assert.equal(fullAlert.level, 'SQUAD_FULL');
  assert.equal(fullAlert.tone, 'red');
  assert.equal(fullAlert.canPlaceCandidateBid, false);
});
