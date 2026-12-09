'use strict';

function normalizeStore(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Store settings must be an object.');
  const enabled = Boolean(input.enabled);
  const rawPrice = Number(input.price);
  const priceCents = Number.isFinite(rawPrice) ? Math.round(rawPrice * 100) : 0;
  if (enabled && (priceCents < 100 || priceCents > 5_000_000)) {
    throw new Error('Set a game price between GH₵1.00 and GH₵50,000.00.');
  }
  const rawCompareAt = Number(input.compareAt);
  const compareAtCents = Number.isFinite(rawCompareAt) && rawCompareAt > 0 ? Math.round(rawCompareAt * 100) : 0;
  if (enabled && compareAtCents && compareAtCents <= priceCents) {
    throw new Error('The original price must be higher than the current price.');
  }
  const featureSource = Array.isArray(input.features) ? input.features : String(input.features || '').split(/\r?\n/);
  const features = featureSource.map((value) => String(value || '').trim().replace(/\s+/g, ' ').slice(0, 120)).filter(Boolean).slice(0, 6);
  return {
    enabled,
    price: priceCents / 100,
    compareAt: compareAtCents > priceCents ? compareAtCents / 100 : null,
    currency: 'GHS',
    summary: String(input.summary || '').trim().replace(/\s+/g, ' ').slice(0, 220),
    features,
    includesUpdates: input.includesUpdates !== false,
  };
}

module.exports = { normalizeStore };
