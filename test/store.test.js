'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeStore } = require('../lib/store');

test('normalizes enabled store pricing and buyer benefits', () => {
  assert.deepEqual(normalizeStore({
    enabled: true, price: '24.5', compareAt: '30', summary: '  Indie adventure  ',
    features: ['Full game', 'Future updates'], includesUpdates: true,
  }), {
    enabled: true, price: 24.5, compareAt: 30, currency: 'GHS',
    summary: 'Indie adventure', features: ['Full game', 'Future updates'], includesUpdates: true,
  });
});

test('keeps disabled store settings valid without requiring a price', () => {
  assert.deepEqual(normalizeStore({ enabled: false }), {
    enabled: false, price: 0, compareAt: null, currency: 'GHS', summary: '', features: [], includesUpdates: true,
  });
});

test('rejects prices outside the supported GHS range', () => {
  assert.throws(() => normalizeStore({ enabled: true, price: 0.5 }), /GH₵1.00/);
  assert.throws(() => normalizeStore({ enabled: true, price: 50001 }), /GH₵1.00/);
});

test('rejects an original price that is not higher than the sale price', () => {
  assert.throws(() => normalizeStore({ enabled: true, price: 20, compareAt: 20 }), /higher than the current price/);
});
