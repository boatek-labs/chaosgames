'use strict';
/* Update policy: decides what an installed game should do when it asks the site about updates.
   The site owns the rules, so an old build never needs rebuilding when the rules change. */
const { cmpVer, clean } = require('./util');
const { platformPaid } = require('./store');

const VERSION_RE = /^[0-9][0-9A-Za-z.+-]{0,29}$/;
const PLATFORMS = ['android', 'windows', 'linux', 'macos', 'ios'];
const validVersion = (v) => typeof v === 'string' && VERSION_RE.test(v);

// Tidy the policy an admin typed. Throws a plain message the admin form can show.
function normalizeUpdate(input = {}, game = {}) {
  const out = {};
  const min = clean(input.minVersion, 30);
  if (min && !validVersion(min)) throw new Error('The minimum version must look like 1.2.3.');
  if (min) out.minVersion = min;
  const per = {};
  for (const p of PLATFORMS) {
    const v = clean(input.minVersionByPlatform?.[p], 30);
    if (!v) continue;
    if (!validVersion(v)) throw new Error(`The ${p} minimum version must look like 1.2.3.`);
    per[p] = v;
  }
  if (Object.keys(per).length) out.minVersionByPlatform = per;
  const title = clean(input.title, 80); if (title) out.title = title;
  const message = clean(input.message, 600); if (message) out.message = message;
  const mOn = Boolean(input.maintenance?.on); const mMsg = clean(input.maintenance?.message, 300);
  if (mOn || mMsg) out.maintenance = { on: mOn, message: mMsg };

  // Guardrails: never lock players out with nothing to download.
  const latestOf = (p) => game.builds?.[p]?.version || game.currentVersion;
  for (const [p, v] of [['any platform', out.minVersion], ...Object.entries(per)]) {
    if (!v) continue;
    const platforms = p === 'any platform' ? PLATFORMS.filter((x) => game.builds?.[x]) : [p];
    for (const pl of platforms) {
      const b = game.builds?.[pl]; const latest = latestOf(pl);
      if (p !== 'any platform' && (!b || b.status !== 'available')) throw new Error(`Upload a ${pl} build before requiring an update on ${pl}.`);
      if (b?.status === 'available' && latest && cmpVer(v, latest) > 0) throw new Error(`The ${pl} minimum version (${v}) is higher than the latest uploaded build (${latest}). Upload that build first.`);
    }
    if (p === 'any platform' && !platforms.some((x) => game.builds?.[x]?.status === 'available')) throw new Error('Upload at least one build before setting a minimum version.');
  }
  return out;
}

// What the game should do. Unknown or malformed installed versions never force an update.
function evaluate(game, platform, current, siteUrl) {
  const policy = game.update || {};
  const b = platform ? game.builds?.[platform] : null;
  const latest = b?.version || game.currentVersion || null;
  const minSupported = policy.minVersionByPlatform?.[platform] || policy.minVersion || null;
  const cur = validVersion(current) ? current : null;
  const maintenance = { on: Boolean(policy.maintenance?.on), message: policy.maintenance?.message || '' };
  let status = 'ok';
  if (maintenance.on) status = 'maintenance';
  else if (cur && minSupported && cmpVer(cur, minSupported) < 0) status = 'required';
  else if (cur && latest && validVersion(latest) && cmpVer(latest, cur) > 0) status = 'optional';
  const updateAvailable = cur && latest && validVersion(latest) ? cmpVer(latest, cur) > 0 : null;
  const notes = (game.versions || []).find((v) => v.version === latest)?.notes || game.versions?.[0]?.notes || [];
  const defaults = {
    required: ['Update required', `This version of ${game.title} is no longer supported. Please update to keep playing.`],
    optional: ['Update available', `Version ${latest} of ${game.title} is available.`],
  };
  const [dTitle, dMsg] = defaults[status] || ['', ''];
  return {
    game: game.slug, platform: platform || null, current: cur, latest, minSupported, status,
    mandatory: status === 'required', updateAvailable,
    title: status === 'required' || status === 'optional' ? (policy.title || dTitle) : '',
    message: status === 'required' || status === 'optional' ? (policy.message || dMsg) : '',
    notes, maintenance,
    downloadPage: `${siteUrl}/games/${game.slug}${platform ? `?platform=${platform}` : ''}#get`,
    download: b && b.status === 'available' && !platformPaid(game.store, platform) ? `${siteUrl}/api/download/${game.slug}/${platform}` : null,
  };
}

module.exports = { normalizeUpdate, evaluate, validVersion, PLATFORMS };
