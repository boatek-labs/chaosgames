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
  const rawSale = Number(input.salePrice);
  const saleCents = Number.isFinite(rawSale) && rawSale > 0 ? Math.round(rawSale * 100) : 0;
  if (saleCents && saleCents < 100) throw new Error('The sale price must be at least GH₵1.00.');
  if (enabled && saleCents && saleCents >= priceCents) throw new Error('The sale price must be lower than the normal price.');
  let saleEndsAt = null;
  if (saleCents && input.saleEndsAt) {
    const d = new Date(input.saleEndsAt);
    if (Number.isNaN(d.getTime())) throw new Error('Enter a valid sale end date.');
    saleEndsAt = d.toISOString();
  }
  return {
    enabled,
    price: priceCents / 100,
    salePrice: saleCents ? saleCents / 100 : null,
    saleEndsAt,
    compareAt: compareAtCents > priceCents ? compareAtCents / 100 : null,
    currency: 'GHS',
    summary: String(input.summary || '').trim().replace(/\s+/g, ' ').slice(0, 220),
    features,
    includesUpdates: input.includesUpdates !== false,
  };
}

/** The price a buyer pays right now, in pesewas, taking a running sale into account. */
function activePrice(store, now = Date.now()) {
  const list = Math.round(Number(store?.price) * 100) || 0;
  const sale = Math.round(Number(store?.salePrice) * 100) || 0;
  const live = sale >= 100 && sale < list && (!store.saleEndsAt || Date.parse(store.saleEndsAt) > now);
  return { list, current: live ? sale : list, onSale: live, endsAt: live ? store.saleEndsAt || null : null };
}

/** The store block a browser may see: current price, crossed-out price during a sale, countdown date. */
function storePublic(store, now = Date.now()) {
  if (!store || typeof store !== 'object') return undefined;
  const a = activePrice(store, now);
  return {
    enabled: Boolean(store.enabled), price: a.current / 100,
    compareAt: a.onSale ? a.list / 100 : (Number(store.compareAt) || null),
    onSale: a.onSale, saleEndsAt: a.endsAt, currency: 'GHS',
    summary: String(store.summary || ''), features: Array.isArray(store.features) ? store.features.slice(0, 6) : [],
    includesUpdates: store.includesUpdates !== false,
  };
}

/** Who owns what: a paid purchase, a gift from the studio, or full game access won in an event. */
function createOwnership(db) {
  const UNION = `select slug from game_purchases where user_id=$1 and status='success'
    union select slug from game_grants where user_id=$1 and revoked_at is null
    union select game_slug from event_rewards where user_id=$1 and status='granted' and reward_type='full_game_access' and game_slug is not null`;
  async function ownedSlugs(userId) { return userId ? new Set((await db.query(UNION, [userId])).rows.map((r) => r.slug)) : new Set(); }
  async function owns(userId, slug) { return userId && slug ? (await ownedSlugs(userId)).has(slug) : false; }
  return { ownedSlugs, owns };
}

/** Promo code check. Returns { code, percent, total } in pesewas or throws a friendly error. */
async function checkPromo(db, code, slug, currentCents) {
  const c = String(code || '').trim().toUpperCase().slice(0, 30); if (!c) return null;
  const { rows: [p] } = await db.query('select * from game_promos where code=$1', [c]);
  const err = (m) => Object.assign(new Error(m), { status: 400 });
  if (!p || !p.active) throw err('That promo code is not valid.');
  if (p.slug && p.slug !== slug) throw err('That promo code is for a different game.');
  if (p.expires_at && new Date(p.expires_at) < new Date()) throw err('That promo code has expired.');
  if (p.max_uses !== null && p.used >= p.max_uses) throw err('That promo code has been used up.');
  return { code: p.code, percent: p.percent, total: Math.max(100, Math.round(currentCents * (100 - p.percent) / 100)) };
}

module.exports = { normalizeStore, activePrice, storePublic, createOwnership, checkPromo };
