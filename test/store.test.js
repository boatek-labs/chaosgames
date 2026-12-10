'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeStore } = require('../lib/store');

test('normalizes enabled store pricing and buyer benefits', () => {
  assert.deepEqual(normalizeStore({
    enabled: true, price: '24.5', compareAt: '30', summary: '  Indie adventure  ',
    features: ['Full game', 'Future updates'], includesUpdates: true,
  }), {
    enabled: true, price: 24.5, salePrice: null, saleEndsAt: null, compareAt: 30, currency: 'GHS',
    summary: 'Indie adventure', features: ['Full game', 'Future updates'], includesUpdates: true,
  });
});

test('keeps disabled store settings valid without requiring a price', () => {
  assert.deepEqual(normalizeStore({ enabled: false }), {
    enabled: false, price: 0, salePrice: null, saleEndsAt: null, compareAt: null, currency: 'GHS', summary: '', features: [], includesUpdates: true,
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
