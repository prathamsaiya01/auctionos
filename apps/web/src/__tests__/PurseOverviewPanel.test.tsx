import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PurseOverviewPanel } from '../components/owner/PurseOverviewPanel';

test('PurseOverviewPanel renders worked example values accurately', () => {
  const html = renderToStaticMarkup(
    React.createElement(PurseOverviewPanel, {
      purse: {
        totalKitty: 200000,
        amountSpent: 55000,
        onHold: 10000,
        maximumBid: 135000,
        availableBalance: 145000,
        playersPurchased: 5,
        maxSquadSize: 10,
        minSquadSize: 5,
        remainingSlots: 5,
        minBasePrice: 2000,
        utilizationPercent: 28,
        isSquadFull: false,
        canBid: true
      },
      currency: 'INR',
      nextBidAmount: 5000,
      hasActiveLot: true
    })
  );

  assert.match(html, /₹2,00,000/);
  assert.match(html, /₹55,000/);
  assert.match(html, /₹10,000/);
  assert.match(html, /₹1,35,000/);
  assert.match(html, /₹1,45,000/);
  assert.match(html, /5\/10/);
  assert.match(html, /5 Slots Open/);
  assert.match(html, /Bidding eligible/i);
});

test('PurseOverviewPanel renders squad full lock and warning when next bid exceeds Maximum Bid', () => {
  const fullHtml = renderToStaticMarkup(
    React.createElement(PurseOverviewPanel, {
      purse: {
        totalKitty: 200000,
        amountSpent: 160000,
        onHold: 0,
        maximumBid: 0,
        availableBalance: 40000,
        playersPurchased: 10,
        maxSquadSize: 10,
        minSquadSize: 5,
        remainingSlots: 0,
        minBasePrice: 2000,
        utilizationPercent: 80,
        isSquadFull: true,
        canBid: false
      },
      currency: 'INR',
      nextBidAmount: 2000,
      hasActiveLot: true
    })
  );

  assert.match(fullHtml, /Squad Full/);
  assert.match(fullHtml, /10\/10/);
  assert.match(fullHtml, /Bidding is locked/i);

  const overMaxHtml = renderToStaticMarkup(
    React.createElement(PurseOverviewPanel, {
      purse: {
        totalKitty: 200000,
        amountSpent: 55000,
        onHold: 10000,
        maximumBid: 135000,
        availableBalance: 145000,
        playersPurchased: 5,
        maxSquadSize: 10,
        minSquadSize: 5,
        remainingSlots: 5,
        minBasePrice: 2000,
        utilizationPercent: 28,
        isSquadFull: false,
        canBid: true
      },
      currency: 'INR',
      nextBidAmount: 140000,
      hasActiveLot: true
    })
  );

  assert.match(overMaxHtml, /exceeds your Maximum Bid/i);
});
