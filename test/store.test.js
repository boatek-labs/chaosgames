'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeStore } = require('../lib/store');

test('normalizes enabled store pricing and buyer benefits', () => {
  assert.deepEqual(normalizeStore({
    enabled: true, price: '24.5', compareAt: '30', summary: '  Indie adventure  ',
    features: ['Full game', 'Future updates'], includesUpdates: true,
  }), {
    enabled: true, paidPlatforms: [], price: 24.5, salePrice: null, saleEndsAt: null, compareAt: 30, currency: 'GHS',
    summary: 'Indie adventure', features: ['Full game', 'Future updates'], includesUpdates: true,
  });
});

test('keeps disabled store settings valid without requiring a price', () => {
  assert.deepEqual(normalizeStore({ enabled: false }), {
    enabled: false, paidPlatforms: [], price: 0, salePrice: null, saleEndsAt: null, compareAt: null, currency: 'GHS', summary: '', features: [], includesUpdates: true,
  });
});

test('rejects prices outside the supported GHS range', () => {
  assert.throws(() => normalizeStore({ enabled: true, price: 0.5 }), /GH₵1.00/);
  assert.throws(() => normalizeStore({ enabled: true, price: 50001 }), /GH₵1.00/);
});

test('rejects an original price that is not higher than the sale price', () => {
  assert.throws(() => normalizeStore({ enabled: true, price: 20, compareAt: 20 }), /higher than the current price/);
});

test('a running sale replaces the price and shows the old one crossed out', () => {
  const { activePrice, storePublic } = require('../lib/store');
  const now = Date.parse('2026-12-10T12:00:00Z');
  const store = { enabled: true, price: 30, salePrice: 18, saleEndsAt: '2026-12-12T00:00:00Z' };
  assert.deepEqual(activePrice(store, now), { list: 3000, current: 1800, onSale: true, endsAt: '2026-12-12T00:00:00Z' });
  assert.equal(storePublic(store, now).price, 18);
  assert.equal(storePublic(store, now).compareAt, 30);
});

test('an ended sale goes back to the normal price', () => {
  const { activePrice } = require('../lib/store');
  const a = activePrice({ price: 30, salePrice: 18, saleEndsAt: '2026-12-01T00:00:00Z' }, Date.parse('2026-12-10T00:00:00Z'));
  assert.equal(a.current, 3000); assert.equal(a.onSale, false);
});

test('rejects a sale price that is not lower than the normal price', () => {
  assert.throws(() => normalizeStore({ enabled: true, price: 20, salePrice: 25 }), /lower than the normal price/);
});

/* ---- per-platform payment, discount maths and store readiness ---- */
const { platformPaid, storeProblem, afterPercent } = require('../lib/store');

test('a store with no platforms ticked charges for every platform; ticked platforms are the only paid ones', () => {
  const all = normalizeStore({ enabled: true, price: 10 });
  assert.deepEqual(all.paidPlatforms, []);
  assert.equal(platformPaid(all, 'android'), true);
  const pc = normalizeStore({ enabled: true, price: 10, paidPlatforms: ['windows', 'WINDOWS', 'toaster'] });
  assert.deepEqual(pc.paidPlatforms, ['windows']);
  assert.equal(platformPaid(pc, 'windows'), true);
  assert.equal(platformPaid(pc, 'android'), false);
  assert.equal(platformPaid({ enabled: false, paidPlatforms: ['windows'] }, 'windows'), false);
});

test('only the platforms you charge for must be in private storage', () => {
  const pc = normalizeStore({ enabled: true, price: 10, paidPlatforms: ['windows'] });
  const priv = { status: 'available', access: 'private', pathname: 'paid-game-builds/x/windows/1/x.zip' };
  const pub = { status: 'available', access: 'public', url: 'https://x' };
  assert.equal(storeProblem(pc, { windows: priv, android: pub }), null);
  assert.match(storeProblem(pc, { windows: pub, android: pub }), /windows/);
  assert.match(storeProblem(pc, { android: pub }), /at least one private/);
  assert.match(storeProblem(normalizeStore({ enabled: true, price: 10 }), { windows: priv, android: pub }), /android/);
  assert.equal(storeProblem(normalizeStore({ enabled: false }), { android: pub }), null);
});

test('discount maths: GH₵10 at 50% off leaves GH₵5, and rounding is to the pesewa', () => {
  assert.equal(afterPercent(1000, 50), 500);
  assert.equal(afterPercent(1055, 33), 707);
  assert.equal(afterPercent(1000, 0), 1000);
  assert.equal(afterPercent(1000, 100), 0);
});
