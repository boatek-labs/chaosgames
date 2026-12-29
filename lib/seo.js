'use strict';
/* Search engine support: game titles, descriptions, structured data, sitemap entries, feed and IndexNow. */

const INDEXNOW_KEY = '20cd744e8e1442bc83a8fb5fa0b8b2f9'; // matches public/<key>.txt
const PLATFORM_NAMES = { android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS', ios: 'iOS' };
const PRIVATE_FIELDS = new Set(['updatedAt', 'secret', 'detailsHistory', 'mirrors', 'betaOpen', 'wishlists', 'downloads', 'createdByUserId']);

const xml = (v) => String(v ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
const isoDate = (v) => (v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString().slice(0, 10) : '');
const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '');
function clip(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return s.slice(0, s.lastIndexOf(' ', max - 1)).replace(/[\s,.;:]+$/, '') + '…';
}

/** Only platforms with a build people can actually get today. */
const playablePlatforms = (g) => Object.entries(g.builds || {}).filter(([, b]) => ['available', 'beta'].includes(b?.status)).map(([k]) => PLATFORM_NAMES[k] || k);
const isFree = (g) => !g.store?.enabled && playablePlatforms(g).length > 0;
const kindOf = (g) => ((g.genre || []).slice(0, 2).join(' and ').toLowerCase() || 'video') + ' game';

function gameTitle(g) {
  const on = playablePlatforms(g);
  if (on.length) return `${g.title}: ${isFree(g) ? 'Free Download' : 'Download'} for ${list(on)} | Chaos Games`;
  return `${g.title} | ${(g.genre || []).slice(0, 2).join(' / ') || 'Video'} game by Chaos Games Ghana`;
}

function gameDescription(g) {
  const on = playablePlatforms(g);
  const kind = kindOf(g);
  const an = /^[aeiou]/.test(kind) ? 'An' : 'A';
  const lead = on.length ? `Download ${g.title}${isFree(g) ? ' free' : ''} for ${list(on)}.`
    : g.status === 'announced' ? `${g.title} has been announced.` : `Follow the development of ${g.title}.`;
  return clip(`${lead} ${g.tagline || ''} ${an} ${kind} by Chaos Games, Ghana.`, 158);
}

function gameImages(g, absolute) {
  const all = [g.cover, ...(g.media || []).filter((m) => m?.type === 'image').map((m) => m.src)].filter(Boolean);
  return [...new Set(all.map(absolute))];
}

const youtubeId = (u) => (String(u || '').match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];

/** The trailer and uploaded videos of a game, with only facts the site actually holds. */
function gameVideos(g, absolute) {
  const id = youtubeId(g.trailer);
  const about = clip(g.description || gameDescription(g), 2000);
  const out = id ? [{ title: `${g.title} trailer`, description: about, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, player: `https://www.youtube.com/embed/${id}`, watch: `https://www.youtube.com/watch?v=${id}` }] : [];
  for (const m of g.media || []) {
    if (m?.type !== 'video' || !m.src || !(m.poster || g.cover)) continue;
    out.push({ title: clip(m.caption || `${g.title} gameplay video`, 100), description: about, thumbnail: absolute(m.poster || g.cover), content: absolute(m.src), watch: absolute(m.src) });
  }
  return out;
}

function gameJsonLd(g, { siteUrl, absolute, founder, searchNames }) {
  const url = `${siteUrl}/games/${g.slug}`;
  const on = playablePlatforms(g);
  const images = gameImages(g, absolute);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(g.releaseDate || '') ? g.releaseDate : undefined;
  let offers;
  if (isFree(g)) offers = { '@type': 'Offer', price: '0', priceCurrency: 'GHS', availability: 'https://schema.org/InStock', url };
  else if (g.store?.enabled && g.store.price && !g.store.sale) offers = { '@type': 'Offer', price: String(g.store.price), priceCurrency: g.store.currency || 'GHS', availability: 'https://schema.org/InStock', url };
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'VideoGame', '@id': url + '#game', name: g.title, url, description: g.longDescription || g.description || gameDescription(g),
      image: images.length ? images : [absolute('')], genre: g.genre?.length ? g.genre : undefined,
      keywords: [g.title, ...(g.genre || []), ...on.map((p) => `${p} game`), 'Chaos Games', 'Ghana game studio'].join(', '),
      gamePlatform: on.length ? on : undefined, version: g.currentVersion || undefined,
      datePublished: date, dateModified: isoDate(g.updatedAt) || undefined, contentRating: g.rating || undefined,
      isAccessibleForFree: isFree(g) || undefined, offers, sameAs: g.itchUrl ? [g.itchUrl] : undefined,
      author: { '@type': 'Person', name: founder },
      publisher: { '@type': 'Organization', name: 'Chaos Games', alternateName: searchNames, url: siteUrl + '/', logo: { '@type': 'ImageObject', url: siteUrl + '/favicon.png' }, address: { '@type': 'PostalAddress', addressCountry: 'GH' } } },
    ...gameVideos(g, absolute).map((v) => ({ '@type': 'VideoObject', name: v.title, description: v.description, thumbnailUrl: [v.thumbnail], embedUrl: v.player, contentUrl: v.content, url: v.watch, about: { '@id': url + '#game' } })),
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl + '/' },
      { '@type': 'ListItem', position: 2, name: 'Games', item: siteUrl + '/#games' },
      { '@type': 'ListItem', position: 3, name: g.title, item: url },
    ] },
  ] };
}

function sitemapXml(entries) {
  const body = entries.map((e) => `<url><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}${(e.images || []).map((i) => `<image:image><image:loc>${xml(i)}</image:loc></image:image>`).join('')}${(e.videos || []).map((v) => `<video:video><video:thumbnail_loc>${xml(v.thumbnail)}</video:thumbnail_loc><video:title>${xml(v.title)}</video:title><video:description>${xml(v.description)}</video:description>${v.content ? `<video:content_loc>${xml(v.content)}</video:content_loc>` : `<video:player_loc>${xml(v.player)}</video:player_loc>`}</video:video>`).join('')}</url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${body}</urlset>`;
}

/** Atom feed of game releases and devlog posts. */
function atomFeed(games, posts, siteUrl) {
  const items = [
    ...games.flatMap((g) => (g.versions || []).map((v) => ({ id: `${siteUrl}/games/${g.slug}#v${encodeURIComponent(v.version)}`, url: `${siteUrl}/games/${g.slug}`, title: `${g.title} ${v.version}`, date: isoDate(v.date), text: (v.notes || []).join('\n') }))),
    ...posts.map((p) => ({ id: `${siteUrl}/devlog/${p.slug || p.id}`, url: `${siteUrl}/devlog/${p.slug || p.id}`, title: p.title, date: isoDate(p.date), text: clip(p.body, 500) })),
  ].filter((i) => i.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const entries = items.map((i) => `<entry><id>${xml(i.id)}</id><title>${xml(i.title)}</title><link href="${xml(i.url)}"/><updated>${i.date}T00:00:00Z</updated><content type="text">${xml(i.text || i.title)}</content></entry>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom"><id>${xml(siteUrl)}/</id><title>Chaos Games: releases and news</title><link href="${xml(siteUrl)}/"/><link rel="self" href="${xml(siteUrl)}/feed.xml"/><author><name>Chaos Games</name></author><updated>${items[0]?.date || '2026-01-01'}T00:00:00Z</updated>${entries}</feed>`;
}

/** Stable text of the parts of a record that visitors can see, used to spot real changes. */
function publicFingerprint(value) {
  const walk = (v) => (Array.isArray(v) ? v.map(walk)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => !PRIVATE_FIELDS.has(k)).map((k) => [k, walk(v[k])])) : v);
  return JSON.stringify(walk(value || null));
}

/** Tell IndexNow search engines (Bing, Yandex and others) that pages changed. Never throws. */
async function indexNow(siteUrl, paths, fetchImpl = fetch) {
  if (process.env.VERCEL_ENV !== 'production' || !siteUrl.startsWith('https://') || !paths.length) return false;
  try {
    const res = await fetchImpl('https://api.indexnow.org/indexnow', {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(2500),
      body: JSON.stringify({ host: new URL(siteUrl).host, key: INDEXNOW_KEY, keyLocation: `${siteUrl}/${INDEXNOW_KEY}.txt`, urlList: [...new Set(paths)].map((p) => siteUrl + p) }),
    });
    if (!res.ok) console.warn('[seo] IndexNow replied', res.status);
    return res.ok;
  } catch (error) { console.warn('[seo] IndexNow failed:', error.message); return false; }
}

module.exports = { gameTitle, gameDescription, gameImages, gameVideos, gameJsonLd, sitemapXml, atomFeed, publicFingerprint, indexNow, playablePlatforms, isoDate };
