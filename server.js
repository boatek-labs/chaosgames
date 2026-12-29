/**
 * Chaos Games — website server (Node 18+, zero npm dependencies)
 * Database: PostgreSQL (Neon). Set DATABASE_URL in .env or the environment.
 *
 *   node server.js            → http://localhost:3000
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

loadEnv(path.join(__dirname, '.env'));

const { createPool, pgArray } = require('./lib/pg');
const U = require('./lib/util');
const { createAuth, hashPassword, verifyPassword, passwordProblem, publicUser } = require('./lib/auth');
const { createMailer } = require('./lib/mail');
const { clean, emailOk, normEmail, urlOk, slugify, token, sha256, esc, bad, send, readJson, readBody, limited, ipOf, countryOf, cmpVer, ticketId, HttpError } = U;

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';

const PRODUCTION_SITE_URL = 'https://chaos-games-two.vercel.app';
const SITE_URL = (process.env.SITE_URL || (process.env.NODE_ENV === 'production' ? PRODUCTION_SITE_URL : `http://localhost:${PORT}`)).replace(/\/$/, '');
const PLATFORMS = ['windows', 'android', 'linux', 'macos', 'ios'];
const MAX_UPLOAD = 2 * 1024 ** 3;

const DB_URL = process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
if (!DB_URL) {
  console.error('\n  Missing DATABASE_URL or DATABASE_URL_UNPOOLED. Connect the Neon database in Vercel.\n');
  process.exit(1);
}
const db = createPool(DB_URL, { max: Number(process.env.DB_POOL) || 5 });
const auth = createAuth(db);
const mailer = createMailer(db);
const { createExtras } = require('./lib/extras');
const updatePolicy = require('./lib/update-policy');
const PLATFORM_KEYS = updatePolicy.PLATFORMS;
const { storePublic, createOwnership, platformPaid, storeProblem } = require('./lib/store');
const ownership = createOwnership(db);
let extras = null; // created after helpers are defined (see bottom)

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

/* =====================================================================
   Content (games, roles, posts, FAQ, studio) — cached in memory
   ===================================================================== */
let cache = null; let cacheAt = 0;
function postsWithSlugs(posts) {
  const used = new Set();
  return posts.map((post) => {
    const base = slugify(post.slug || post.title).slice(0, 60) || ('devlog-' + (slugify(post.id).slice(0, 20) || 'post'));
    let slug = base; let suffix = 2;
    while (used.has(slug)) slug = base.slice(0, 54) + '-' + suffix++;
    used.add(slug);
    return { ...post, slug };
  });
}
/* Bare home pages such as https://tiktok.com/ are unfilled placeholders, so they are never shown.
   A real profile link saved in the studio profile replaces the default here. */
function studioSocials(saved) {
  const real = Object.entries(saved || {}).filter(([, u]) => { try { const url = new URL(u); return url.pathname.length > 1; } catch { return false; } });
  return { tiktok: 'https://www.tiktok.com/@gadackah225', ...Object.fromEntries(real), itch: 'https://gaddixegamer.itch.io' };
}
async function site(force = false) {
  if (!force && cache && Date.now() - cacheAt < 15_000) return cache;
  const [{ rows }, anon, wl, dl] = await Promise.all([
    db.query('select kind, id, data from content order by sort, id'),
    db.query('select slug, count from anon_wishlists'),
    db.query('select slug, count(*)::int as n from wishlists group by slug'),
    db.query('select slug, platform, count(*)::int as n from downloads group by slug, platform'),
  ]);
  const by = (k) => rows.filter((r) => r.kind === k).map((r) => r.data);
  const wish = {}; anon.rows.forEach((r) => (wish[r.slug] = (wish[r.slug] || 0) + r.count)); wl.rows.forEach((r) => (wish[r.slug] = (wish[r.slug] || 0) + r.n));
  const dls = {}; dl.rows.forEach((r) => { dls[r.slug] = (dls[r.slug] || 0) + r.n; });
  const games = by('game').map((g) => {
    const latestStable = (g.versions || []).find((v) => (v.channel || 'stable') === 'stable');
    return { ...g, currentVersion: latestStable?.version || g.currentVersion, wishlists: wish[g.slug] || 0, downloads: dls[g.slug] || 0 };
  });
  const volunteerRoles = by('role').map((role) => {
    const { compensation, ...details } = role;
    return { ...details, type: 'Remote · Volunteer' };
  });
  const volunteerHiringSteps = [
    { t: 'Apply', d: 'Send your portfolio or showreel with the form below. Applying is free and takes about 5 minutes.' },
    { t: 'Review', d: 'Gad reviews applications and replies by email, usually within about a week.' },
    { t: 'Get to know each other', d: 'We may invite you to a short conversation or an optional sample exercise. We will not ask you to complete unpaid production work for the game as an application test.' },
    { t: 'Decide together', d: 'If it feels like a good fit, we will discuss the voluntary role, expectations, time commitment and credits before you decide whether to join.' },
  ];
  cache = {
    studio: (() => { const studio = rows.find((r) => r.kind === 'studio')?.data || {}; return { ...studio, socials: studioSocials(studio.socials) }; })(),
    games: games.map((game) => game.slug === 'skyline-rush' ? { ...game, itchUrl: game.itchUrl || 'https://gaddixegamer.itch.io/skylinerush' } : game),
    roles: volunteerRoles, posts: postsWithSlugs(by('post').sort((a, b) => String(b.date).localeCompare(String(a.date)))),
    faq: by('faq'), hiringSteps: volunteerHiringSteps,
    mail: { enabled: mailer.configured() },
  };
  cacheAt = Date.now();
  return cache;
}
const invalidate = () => { cacheAt = 0; };
const SEO = require('./lib/seo');
const GD = require('./public/js/game-details.js');
/** Builds named <slug>-<version>-<platform>.<ext> must agree with the game, platform and version chosen in the form. Other names still work. */
/** A real zip starts with "PK" and a local-file (03 04) or empty-archive (05 06) signature. */
const zipHeadOk = (b) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6));
function checkBuildName(filename, slug, platform, version) {
  const hit = GD.matchBuildFilename(filename, [slug]); if (!hit) return;
  if (hit.mismatch) throw bad(hit.mismatch);
  if (hit.slug && hit.slug !== slug) throw bad(`The file name belongs to "${hit.slug}", but you chose "${slug}".`);
  if (hit.platform !== platform) throw bad(`The file name says ${hit.platform}, but you chose ${platform}. Each build is saved under its own platform.`);
  if (hit.version && hit.version !== version) throw bad(`The file name says version ${hit.version}, but you entered ${version}.`);
}
// Upload-library failures caused by a malformed request are the caller's problem (400), not a server fault.
const guardUpload = (fn) => fn().catch((e) => { throw e instanceof HttpError ? e : bad('The upload request was not valid.'); });
const isLive = (g) => g.published !== false; // games saved from pasted details stay drafts until an admin publishes them
const findGame = async (slug) => (await site()).games.find((g) => g.slug === slug);
async function putContent(kind, id, data, sort) {
  let changed = false; let before = null;
  if (kind === 'game' || kind === 'post') {
    before = (await db.query('select data from content where kind=$1 and id=$2', [kind, id])).rows[0]?.data || null;
    changed = SEO.publicFingerprint(before) !== SEO.publicFingerprint(data);
    // Search engines read this as the page's last change date.
    data.updatedAt = changed ? new Date().toISOString() : before?.updatedAt || data.updatedAt;
  }
  await db.query(`insert into content (kind, id, data, sort) values ($1,$2,$3,coalesce($4,0))
    on conflict (kind, id) do update set data = excluded.data, sort = coalesce($4, content.sort), updated_at = now()`, [kind, id, data, sort ?? null]);
  invalidate();
  // Public games and posts are sent to search engines as soon as they appear, change or are unpublished.
  if (changed && (isLive(data) || (before && isLive(before)))) {
    const page = kind === 'game' ? '/games/' + id : '/devlog/' + (data.slug || id);
    await SEO.indexNow(SITE_URL, [page, '/']);
  }
}
async function rawGame(slug) {
  const { rows } = await db.query("select data from content where kind='game' and id=$1", [slug]);
  return rows[0]?.data || null;
}

/* =====================================================================
   Boot: schema + first-run seed
   ===================================================================== */
async function removePlaceholderGames() {
  // One-time cleanup: the two placeholder starter projects (Shardfall, Project NEXUS) were removed from the site.
  // Everything attached to them goes with them; a game with payment records is left alone and reported.
  try {
    const done = await db.query("select 1 from content where kind='meta' and id='cleanup-placeholder-games'");
    if (!done.rows.length) {
      let ok = true;
      for (const old of ['project-shardfall', 'project-nexus']) {
        if (!(await rawGame(old))) continue;
        try { await extras.deleteGame(old); console.log('  Removed placeholder project', old); } catch (e) { ok = false; console.error('  Could not remove', old + ':', e.message); }
      }
      if (ok) await putContent('meta', 'cleanup-placeholder-games', { at: new Date().toISOString() }, 0);
    }
  } catch (e) { console.error('  Placeholder cleanup skipped:', e.message); }
}

async function init() {
  const userIdMeta = await db.query(`select udt_name from information_schema.columns where table_schema = current_schema() and table_name = 'users' and column_name = 'id'`);
  if (userIdMeta.rows[0] && userIdMeta.rows[0].udt_name !== 'uuid') throw new Error(`Expected users.id to be UUID, found ${userIdMeta.rows[0].udt_name}`);
  await db.simple(fs.readFileSync(path.join(ROOT, 'lib', 'schema.sql'), 'utf8'));
  const { rows } = await db.query('select count(*)::int as n from content');
  if (rows[0].n === 0) {
    const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'seed.json'), 'utf8'));
    await db.tx(async (q) => {
      const put = (k, id, d, s) => q('insert into content (kind,id,data,sort) values ($1,$2,$3,$4)', [k, id, d, s]);
      await put('studio', 'main', seed.studio, 0);
      for (const [i, g] of seed.games.entries()) await put('game', g.slug, g, i);
      for (const [i, r] of seed.roles.entries()) await put('role', r.id, r, i);
      for (const [i, p] of seed.posts.entries()) await put('post', p.id, p, i);
      for (const [i, f] of seed.faq.entries()) await put('faq', 'f' + i, f, i);
      await put('meta', 'hiringSteps', seed.hiringSteps || [], 0);
      await put('system', 'salt', { value: token(32) }, 0);
    });
    console.log('  Seeded database with starter content.');
  }

  // Give every existing devlog a stable, title-based public slug while retaining its internal ID
  // for comments, ownership and legacy links.
  const storedPosts = await db.query("select id, data from content where kind='post' order by sort, id");
  const usedPostSlugs = new Set();
  for (const row of storedPosts.rows) {
    const data = row.data || {};
    const base = slugify(data.slug || data.title).slice(0, 60) || ('devlog-' + (slugify(row.id).slice(0, 20) || 'post'));
    let slug = base; let suffix = 2;
    while (usedPostSlugs.has(slug)) slug = base.slice(0, 54) + '-' + suffix++;
    usedPostSlugs.add(slug);
    if (data.slug !== slug) {
      await db.query("update content set data=jsonb_set(data, '{slug}', to_jsonb($2::text), true), updated_at=now() where kind='post' and id=$1", [row.id, slug]);
    }
  }

}
let SALT = null;
async function salt() {
  if (SALT) return SALT;
  const { rows } = await db.query("select data from content where kind='system' and id='salt'");
  if (rows[0]) return (SALT = rows[0].data.value);
  SALT = token(32); await putContent('system', 'salt', { value: SALT }); return SALT;
}

/* =====================================================================
   Helpers
   ===================================================================== */
async function isAdmin(req) {
  const k = String(req.headers['x-admin-key'] || '');
  if (ADMIN_KEY && k) {
    const a = Buffer.from(k), b = Buffer.from(ADMIN_KEY);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  const u = await auth.load(req);
  return Boolean(u && u.role === 'admin' && !u.banned_at);
}
async function requireAdmin(req) { if (!(await isAdmin(req))) throw new HttpError(401, 'Admin access required'); }
function rate(req, key, max, windowMs = 60_000) {
  if (limited(`${key}:${ipOf(req)}`, max, windowMs)) throw new HttpError(429, 'Too many attempts. Please wait a minute and try again.');
}
const unsubLink = (kind, id) => `${SITE_URL}/unsubscribe?k=${kind}&id=${encodeURIComponent(id)}&s=${sha256(`${kind}:${id}:${SALT}`).slice(0, 32)}`;

async function sendVerification(user) {
  const raw = await auth.issueToken(user.id, 'verify', 48);
  return mailer.queue({
    to: user.email, kind: 'verify', subject: 'Confirm your Chaos Games email',
    preheader: 'One click to confirm your email address.',
    intro: [`Hi ${user.name},`, 'Thanks for creating a Chaos Games account. Confirm your email so we can send launch alerts and help you recover your account.'],
    button: { label: 'Confirm my email', url: `${SITE_URL}/verify-email?token=${raw}` },
    outro: ["This link expires in 48 hours. If you didn't create an account, you can ignore this email."],
  });
}

/** Email everyone waiting for a game's launch (wishlisters with alerts on + confirmed alert sign-ups). */
async function notifyLaunch(slug) {
  const g = await rawGame(slug); if (!g) throw bad('Unknown game');
  await salt();
  const { rows: users } = await db.query(
    `select u.id, u.email, u.name from wishlists w join users u on u.id = w.user_id
     where w.slug = $1 and u.notify_launches and u.email_verified_at is not null
       and not exists (select 1 from launch_sent s where s.email = u.email and s.slug = $1)`, [slug]);
  const { rows: alerts } = await db.query(
    `select a.id, a.email, a.token from launch_alerts a where a.slug = $1 and a.confirmed_at is not null and a.notified_at is null
       and not exists (select 1 from launch_sent s where s.email = a.email and s.slug = $1)`, [slug]);
  const url = `${SITE_URL}/games/${slug}`;
  const recipients = [
    ...users.map((u) => ({ email: u.email, name: u.name, unsub: unsubLink('launches', u.id) })),
    ...alerts.map((a) => ({ email: a.email, name: '', unsub: unsubLink('alert', a.token), alertId: a.id })),
  ];
  const seen = new Set();
  for (const r of recipients) {
    if (seen.has(r.email)) continue; seen.add(r.email);
    await mailer.queue({
      to: r.email, kind: 'launch', subject: `${g.title} is out now`,
      preheader: g.tagline || `${g.title} just launched.`,
      headers: { 'List-Unsubscribe': `<${r.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      intro: [r.name ? `Hi ${r.name},` : 'Hi,', `You asked us to tell you when ${g.title} launched. It's here.`, g.description || ''].filter(Boolean),
      bullets: (g.features || []).slice(0, 4),
      button: { label: `Get ${g.title}`, url },
      footer: `You're receiving this because you wishlisted ${esc(g.title)}. <a href="${r.unsub}" style="color:#8a8a9a">Unsubscribe</a>`,
    });
    await db.query('insert into launch_sent (email, slug) values ($1,$2) on conflict do nothing', [r.email, slug]);
    if (r.alertId) await db.query('update launch_alerts set notified_at = now() where id = $1', [r.alertId]);
  }
  return { queued: seen.size, delivered: mailer.configured() };
}

function gamePublic(g, owned = false) { // never expose private build locations to browsers
  const out = { ...g }; delete out.update; delete out.secret; delete out.betaBuilds; delete out.detailsHistory; delete out.renamedFrom;
  out.hasBeta = Boolean(g.betaBuilds && Object.keys(g.betaBuilds).length) || Boolean(g.betaOpen);
  out.builds = Object.fromEntries(Object.entries(g.builds || {}).map(([platform, build]) => {
    const safe = { ...build };
    if (safe.access === 'private' || platformPaid(g.store, platform)) {
      delete safe.url; delete safe.pathname; delete safe.mirrors;
    }
    delete safe.publicRevokedAt;
    return [platform, safe];
  }));
  if (g.store && typeof g.store === 'object') out.store = storePublic(g.store);
  out.owned = Boolean(g.store?.enabled && owned);
  return out;
}

/* =====================================================================
   Static files & server-rendered SEO pages
   ===================================================================== */
async function serveFile(req, res, file, { cache: longCache = false, inject } = {}) {
  const st = await fsp.stat(file);
  const ext = path.extname(file).toLowerCase();
  if (inject) {
    const html = inject(await fsp.readFile(file, 'utf8'));
    res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    return res.end(html);
  }
  const cacheControl = longCache
    ? 'public, max-age=604800, stale-while-revalidate=86400'
    : ['.css', '.js', '.woff2'].includes(ext)
      ? 'public, max-age=300, stale-while-revalidate=86400'
      : 'no-cache';
  res.writeHead(200, { ...SEC_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
    'Cache-Control': cacheControl });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}
/* Names people actually type when looking for us. They are also published as structured data so search engines
   can tell this studio (Ghana, founded by Gad Ackah, chaosgames.dev) apart from other companies called "Chaos Games". */
const SEARCH_NAMES = ['Chaos Games Ghana'];
function studioJsonLd(s) {
  const st = s.studio || {};
  const sameAs = Object.values(st.socials || {}).filter((u) => { try { return new URL(u).pathname.length > 1; } catch { return false; } });
  const org = { '@type': 'Organization', '@id': SITE_URL + '/#studio', name: 'Chaos Games', alternateName: SEARCH_NAMES, url: SITE_URL + '/',
    logo: { '@type': 'ImageObject', url: SITE_URL + '/favicon.png', width: 512, height: 512, caption: 'Chaos Games logo' }, image: SITE_URL + '/assets/og-image.jpg', email: st.email || undefined,
    description: 'Chaos Games is an independent video game studio in Ghana, founded by Gad Ackah. We make and publish games for Android, Windows and Linux.',
    disambiguatingDescription: 'Independent video game studio based in Ghana, founded by Gad Ackah. Official website: https://chaos-games-two.vercel.app.',
    slogan: st.tagline || 'Dream / Create / Play', areaServed: 'Worldwide', foundingLocation: { '@type': 'Country', name: 'Ghana' },
    address: { '@type': 'PostalAddress', addressCountry: 'GH' }, knowsAbout: ['Video games', 'Android games', 'Indie game development', 'Game design'],
    founder: { '@type': 'Person', name: st.founder || 'Gad Ackah', jobTitle: st.founderRole || 'Founder & Lead Developer', nationality: 'Ghanaian' },
    sameAs: sameAs.length ? sameAs : undefined };
  const site = { '@type': 'WebSite', '@id': SITE_URL + '/#website', url: SITE_URL + '/', name: 'Chaos Games', alternateName: SEARCH_NAMES, inLanguage: 'en', publisher: { '@id': SITE_URL + '/#studio' } };
  const games = { '@type': 'ItemList', '@id': SITE_URL + '/#game-library', name: 'Chaos Games video game library', itemListElement: (s.games || []).filter(isLive).map((g, i) => ({ '@type': 'ListItem', position: i + 1, name: g.title, url: SITE_URL + '/games/' + encodeURIComponent(g.slug) })) };
  return { '@context': 'https://schema.org', '@graph': [org, site, games] };
}
function seoBlock({ title, description, url, image, jsonld, noindex }) {
  const img = image ? (image.startsWith('http') ? image : SITE_URL + (image.startsWith('/') ? image : '/' + image)) : `${SITE_URL}/assets/og-image.jpg`;
  return `<title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="author" content="Chaos Games">
  <meta name="robots" content="${noindex ? 'noindex,follow' : 'index,follow,max-image-preview:large'}">
  <meta name="geo.region" content="GH">
  <meta name="geo.placename" content="Ghana">
  <meta name="application-name" content="Chaos Games">
  <link rel="icon" href="${SITE_URL}/favicon.ico" sizes="48x48">
  <link rel="icon" type="image/png" sizes="96x96" href="${SITE_URL}/assets/favicon-96.png">
  <link rel="icon" type="image/png" sizes="192x192" href="${SITE_URL}/assets/favicon-192.png">
  <link rel="apple-touch-icon" href="${SITE_URL}/assets/apple-touch-icon.png">
  <link rel="canonical" href="${esc(url)}">
  <link rel="alternate" type="application/atom+xml" title="Chaos Games releases and news" href="${SITE_URL}/feed.xml">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Chaos Games">
  <meta property="og:locale" content="en_GH">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(img)}">
  <meta property="og:image:alt" content="${esc(title)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(img)}">
  <meta name="twitter:image:alt" content="${esc(title)}">
  ${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}`;
}

function absoluteSiteAsset(value) {
  const raw = String(value || '').trim();
  if (!raw) return SITE_URL + '/assets/og-image.jpg';
  if (/^https?:\/\//i.test(raw)) return raw;
  return SITE_URL + (raw.startsWith('/') ? raw : '/' + raw);
}
function gameImage(g) {
  return g.cover || (g.media || []).find((item) => item.type === 'image' && item.src)?.src || '/assets/og-image.jpg';
}
function paragraphsHtml(value) {
  return String(value || '').split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
    .map((part) => '<p>' + esc(part).replace(/\n/g, '<br>') + '</p>').join('');
}
const platformName = (k) => ({ android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS' })[k] || k;
const statusName = (k) => ({ released: 'Out now', 'early-access': 'Early access', beta: 'beta', available: 'available', 'coming-soon': 'coming soon', 'in-development': 'In development', announced: 'Announced', planned: 'planned' })[k] || k;
function homeGameDirectory(s) {
  return (s.games || []).filter(isLive).map((g) => {
    const palette = Array.isArray(g.palette) ? g.palette.slice(0, 3) : [];
    const background = palette.length
      ? 'background:linear-gradient(135deg,' + palette.map((x) => /^[#(),.%\w -]+$/.test(String(x)) ? x : '#171722').join(',') + ')'
      : 'background:linear-gradient(135deg,#171722,#29243a)';
    const platforms = Object.entries(g.builds || {}).filter(([, b]) => b?.status === 'available').map(([k]) => platformName(k)).join(' · ');
    return '<article class="gcard reveal"><a href="/games/' + encodeURIComponent(g.slug) + '" class="art gcard__art" aria-label="' + esc(g.title) + ' game details" style="' + background + '">' +
      '<span class="gcard__over"><span class="gcard__title">' + esc(g.title) + (g.codename ? '<small>Working title</small>' : '') + '</span><span class="gcard__tagline">' + esc(g.tagline || '') + '</span></span></a>' +
      '<div class="gcard__foot"><span class="fine">' + esc((g.genre || []).join(' · ')) + (platforms ? ' · ' + esc(platforms) : '') + '</span><span class="ver">' + esc(g.currentVersion || '') + '</span></div>' +
      '<p class="fine">' + esc(g.description || '') + '</p></article>';
  }).join('');
}
function homePostDirectory(s) {
  return (s.posts || []).filter((p) => p.published !== false).slice(0, 6).map((p) => {
    const date = p.date ? '<time datetime="' + esc(p.date) + '">' + esc(p.date) + '</time>' : '';
    const excerpt = String(p.body || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    const href = '/devlog/' + encodeURIComponent(p.slug || p.id);
    return '<article class="post"><div class="post__body"><div class="post__meta"><span class="tag">' + esc(p.tag || 'Devlog') + '</span>' + date + '</div><h3><a href="' + href + '">' + esc(p.title) + '</a></h3><p>' + esc(excerpt) + '</p><a class="more" href="' + href + '">Read more</a></div></article>';
  }).join('') || '<p class="empty">No posts yet.</p>';
}
function renderGameForCrawler(g) {
  const description = g.longDescription || g.description || '';
  const platformEntries = Object.entries(g.builds || {});
  const platformLabels = platformEntries.map(([platform, build]) => platformName(platform) + ' (' + statusName(build.status || 'planned') + ')').join(' · ');
  const facts = [['Status', g.status && statusName(g.status)], ['Version', g.currentVersion], ['Release', g.releaseDate], ['Engine', g.engine], ['Platforms', platformLabels], ['Rating', g.rating]].filter(([, value]) => value);
  const features = (g.features || []).map((feature) => '<li>' + esc(feature) + '</li>').join('');
  const requirements = Object.entries(g.requirements || {}).map(([platform, requirement]) => '<div><b>' + esc(platformName(platform)) + '</b><p>' + esc(requirement) + '</p></div>').join('');
  const versions = (g.versions || []).map((version) => '<li><b>' + esc(version.version || '') + '</b><time datetime="' + esc(version.date || '') + '">' + esc(version.date || '') + '</time><ul>' + (version.notes || []).map((note) => '<li>' + esc(note) + '</li>').join('') + '</ul></li>').join('');
  const genre = (g.genre || []).join(' and ') || 'video game';
  const stage = g.status === 'released' ? 'This game is released.' : g.status === 'announced' ? 'This project has been announced and is not presented as a released game.' : 'This project is in development; planned platforms are not the same as released builds.';
  const projectContext = '<p>' + esc(g.title + ' is a ' + genre.toLowerCase() + ' game from Chaos Games, an independent game studio based in Ghana. ' + stage + ' The details on this page bring together the studio’s published features, platform status, system requirements and release notes.') + '</p>';
  const progress = Object.entries(g.progress || {}).map(([area, value]) => '<li><b>' + esc(area) + ':</b> ' + esc(String(value)) + '%</li>').join('');
  const progressHtml = progress
    ? '<section class="section" id="development-progress" aria-labelledby="h-development-progress"><h2 id="h-development-progress">Development progress</h2><p>Current progress indicators published by the studio:</p><ul>' + progress + '</ul></section>'
    : '';
  const mediaItems = (g.media || []).filter((item) => item && item.type === 'image' && item.src);
  if (g.cover) mediaItems.unshift({ src: g.cover, alt: g.title + ' game artwork' });
  const videoHtml = SEO.gameVideos(g, absoluteSiteAsset).map((v) => '<figure><a href="' + esc(v.watch) + '"><img src="' + esc(v.thumbnail) + '" alt="' + esc(v.title) + '" loading="lazy"></a><figcaption><a href="' + esc(v.watch) + '">' + esc(v.title) + '</a></figcaption></figure>').join('');
  const mediaHtml = mediaItems.length || videoHtml
    ? videoHtml + mediaItems.map((item) => '<figure><img src="' + esc(absoluteSiteAsset(item.src)) + '" alt="' + esc(item.alt || item.caption || (g.title + ' screenshot')) + '" loading="lazy"><figcaption>' + esc(item.caption || item.alt || g.title) + '</figcaption></figure>').join('')
    : '<p>No screenshots or trailer have been published for this game yet.</p>';
  const listValue = (value) => (Array.isArray(value) ? value : value ? [value] : []).map((item) => '<li>' + esc(item) + '</li>').join('');
  const playSections = [
    ['Installation', g.installation],
    ['Controls', g.controls],
    ['Known issues', g.knownIssues || g.known_issues],
  ].filter(([, value]) => value);
  const playHtml = playSections.map(([heading, value]) => '<section><h3>' + heading + '</h3>' + (Array.isArray(value) ? '<ul>' + listValue(value) + '</ul>' : typeof value === 'object' ? '<ul>' + Object.entries(value).map(([device, lines]) => '<li><b>' + esc(device) + ':</b> ' + esc([].concat(lines).join('; ')) + '</li>').join('') + '</ul>' : '<p>' + esc(value) + '</p>') + '</section>').join('');
  return (html) => html
    .replace('<h1 id="gpTitle">Loading…</h1>', '<h1 id="gpTitle">' + esc(g.title) + '</h1>')
    .replace('<p class="gp-hero__tag" id="gpTag"></p>', '<p class="gp-hero__tag" id="gpTag">' + esc(g.tagline || '') + '</p>')
    .replace('<div class="about__text" id="gpAbout"></div>', '<div class="about__text" id="gpAbout">' + paragraphsHtml(description) + projectContext + '</div>')
    .replace('<div class="kv" id="gpKv"></div>', '<div class="kv" id="gpKv">' + facts.map(([key, value]) => '<div><small>' + esc(key) + '</small><b>' + esc(value) + '</b></div>').join('') + '</div>')
    .replace('<ul class="ticks" id="gpFeatures"></ul>', '<ul class="ticks" id="gpFeatures">' + features + '</ul>')
    .replace('<div id="gpMedia"></div>', '<div id="gpMedia">' + mediaHtml + '</div>')
    .replace('<div id="gpDownloads" class="dl-list"></div>', '<div id="gpDownloads" class="dl-list"><p>' + esc(g.title + ' build availability: ' + (platformLabels || 'No public builds yet.')) + '</p></div>')
    .replace('<div class="reqgrid" id="gpReq"></div>', '<div class="reqgrid" id="gpReq">' + (requirements || '<p>System requirements will be published when verified.</p>') + '</div>')
    .replace('<div class="playgrid" id="gpPlay"></div>', '<div class="playgrid" id="gpPlay">' + (playHtml || '<p>Installation instructions, controls and known issues will be added when confirmed for a public build.</p>') + '</div>')
    .replace('<ol class="timeline" id="vhList"></ol>', '<ol class="timeline" id="vhList">' + (versions || '<li><b>No public release notes yet.</b></li>') + '</ol>')
    .replace('<section class="section" id="media"', progressHtml + '<section class="section" id="media"');
}
function renderPostForCrawler(p, siteData) {
  const game = (siteData?.games || []).find((item) => item.slug === p.game);
  const platformStatus = game ? Object.entries(game.builds || {}).map(([platform, build]) => platform.toUpperCase() + ': ' + (build.status || 'planned')).join(' · ') : '';
  const progress = game ? Object.entries(game.progress || {}).map(([area, value]) => '<li>' + esc(area) + ': ' + esc(String(value)) + '%</li>').join('') : '';
  const stable = game && (game.versions || []).find((version) => (version.channel || 'stable') === 'stable');
  const latestVersion = game && (game.versions || []).slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
  const developmentNotes = latestVersion && (latestVersion.notes || []).length
    ? '<h3>Recorded development notes</h3><ul>' + latestVersion.notes.map((note) => '<li>' + esc(note) + '</li>').join('') + '</ul>'
    : '';
  const gameContext = game
    ? '<section class="section" aria-labelledby="post-game-context"><h2 id="post-game-context">About ' + esc(game.title) + '</h2><p>' +
      esc(game.description || game.tagline || '') + '</p>' +
      ((game.features || []).length ? '<h3>Listed game features</h3><ul>' + game.features.map((feature) => '<li>' + esc(feature) + '</li>').join('') + '</ul>' : '') +
      (platformStatus ? '<p><b>Platform availability:</b> ' + esc(platformStatus) + '.</p>' : '') +
      (stable ? '<p><b>Latest listed stable version:</b> ' + esc(stable.version || '') + (stable.date ? ' (' + esc(stable.date) + ')' : '') + '.</p>' : '') +
      (latestVersion && !stable ? '<p><b>Latest recorded development version:</b> ' + esc(latestVersion.version || '') + (latestVersion.date ? ' (' + esc(latestVersion.date) + ')' : '') + '.</p>' : '') +
      developmentNotes +
      (progress ? '<h3>Published development progress</h3><ul>' + progress + '</ul>' : '') +
      '<p><a href="/games/' + encodeURIComponent(game.slug) + '">View the ' + esc(game.title) + ' game page</a> for current status, platform availability and release information.</p></section>'
    : p.id === 'p3'
      ? (() => {
          const roles = (siteData?.roles || []).filter((role) => role.open);
          const roleList = roles.length
            ? '<h3>Currently listed volunteer roles</h3><ul>' + roles.map((role) => '<li><b>' + esc(role.title) + ':</b> ' + esc(role.summary || '') + '</li>').join('') + '</ul>'
            : '';
          return '<section class="section" aria-labelledby="post-careers-context"><h2 id="post-careers-context">Work with Chaos Games</h2>' +
            '<p>Chaos Games is an early-stage independent studio based in Ghana. The roles listed on the careers page are voluntary and unpaid; there is currently no salary, per-session or per-project payment, or revenue share. Applying is free and applicants can share a portfolio or showreel.</p>' +
            roleList +
            '<p>The application process starts with a portfolio review, followed by a conversation if there is a possible fit. Applicants are not asked to complete unpaid production work as a test. Expectations and time commitment are discussed before anyone decides to join.</p>' +
            '<p><a href="/#careers">Read the careers information and apply</a> or <a href="/team">view team and studio credits</a>.</p></section>';
        })()
      : '';
  return '<header><p class="eyebrow">' + esc(p.tag || 'Devlog') + '</p><h1>' + esc(p.title) + '</h1><p class="fine">By ' + esc(p.author || 'Chaos Games') + ' · <time datetime="' + esc(p.date || '') + '">' + esc(p.date || '') + '</time></p></header><div class="prose">' + paragraphsHtml(p.body) + '</div>' + gameContext;
}


function seoDiscoveryLinks(pathname, games = [], posts = []) {
  const current = pathname.replace(/\/$/, '') || '/';
  const links = new Map();
  const add = (href, label) => { if (href && !links.has(href) && href !== current) links.set(href, label); };
  add('/', 'Chaos Games home');
  add('/#games', 'Game library');
  add('/#downloads', 'Game downloads');
  add('/#devlog', 'Development updates');
  add('/events', 'Community events');
  add('/team', 'Team and credits');
  add('/press', 'Press kit');
  add('/roadmap', 'Public roadmap');
  add('/ideas', 'Idea board');
  add('/support', 'Support the studio');

  if (current !== '/') for (const game of games.filter((item) => item.published !== false)) add('/games/' + encodeURIComponent(game.slug), game.title);
  const gameMatch = /^\/games\/([a-z0-9-]+)$/.exec(current);
  const postMatch = /^\/devlog\/([A-Za-z0-9_-]+)$/.exec(current);
  if (current === '/') {
    for (const game of games.filter((item) => item.published !== false)) add('/games/' + encodeURIComponent(game.slug), game.title);
    for (const post of posts.filter((item) => item.published !== false)) add('/devlog/' + encodeURIComponent(post.slug || post.id), post.title);
  } else if (gameMatch) {
    const currentGame = games.find((item) => item.slug === gameMatch[1]);
    if (currentGame?.itchUrl) add(currentGame.itchUrl, currentGame.title + ' on itch.io');
    for (const game of games.filter((item) => item.published !== false && item.slug !== gameMatch[1])) add('/games/' + encodeURIComponent(game.slug), game.title);
    for (const post of posts.filter((item) => item.published !== false && item.game === gameMatch[1])) add('/devlog/' + encodeURIComponent(post.slug || post.id), post.title);
  } else if (postMatch) {
    const post = posts.find((item) => item.slug === postMatch[1] || item.id === postMatch[1]);
    const game = post && games.find((item) => item.slug === post.game);
    if (game && game.published !== false) add('/games/' + encodeURIComponent(game.slug), game.title);
    for (const related of posts.filter((item) => item.published !== false && item.id !== post.id)) add('/devlog/' + encodeURIComponent(related.slug || related.id), related.title);
  }
  const items = [...links].slice(0, 18).map(([href, label]) => '<a href="' + esc(href) + '">' + esc(label) + '</a>').join('');
  return '<aside class="seo-discovery" aria-label="Explore Chaos Games"><div class="wrap"><nav aria-label="Related pages">' + items + '</nav></div></aside>';
}

function addSeoDiscoveryLinks(html, pathname, games = [], posts = []) {
  const marker = '<div id="siteFooter"></div>';
  if (!html.includes(marker)) return html;
  return html.replace(marker, seoDiscoveryLinks(pathname, games, posts) + marker);
}

async function servePage(req, res, pathname) {
  let s;
  let m;
  if (pathname === '/' || pathname === '/index.html') {
    s = await site();
    return serveFile(req, res, path.join(PUBLIC, 'index.html'), { inject: (h) => h
      .replace('<!--SEO-->', seoBlock({
        title: 'Chaos Games Ghana | Independent Game Studio',
        url: SITE_URL + '/',
        description: 'Chaos Games is an independent game studio in Ghana. Discover original games, download available builds and follow development.',
        image: '/assets/og-image.jpg',
        jsonld: studioJsonLd(s),
      }))
      .replace('<div class="game-grid" id="gameGrid" aria-live="polite"></div>', '<div class="game-grid" id="gameGrid" aria-live="polite">' + homeGameDirectory(s) + '</div>')
      .replace('<div class="posts" id="postList"></div>', '<div class="posts" id="postList">' + homePostDirectory(s) + '</div>')
      .replace('<div id="siteFooter"></div>', seoDiscoveryLinks('/', s.games, s.posts) + '<div id="siteFooter"></div>') });
  }
  const PAGE_SEO = {
    '/press': { title: 'Press kit: logos, screenshots and facts | Chaos Games Ghana', description: 'Press kit for Chaos Games, the independent game studio in Ghana founded by Gad Ackah: logos, screenshots, game facts and one-click download.' },
    '/support': { title: 'Support Chaos Games Ghana | Mobile Money and card', description: 'Support the independent studio Chaos Games in Ghana and help fund new games. Pay with Mobile Money or card through Paystack.' },
    '/support/thanks': { title: 'Thank you | Chaos Games Ghana', description: 'Thank you for supporting Chaos Games.', noindex: true },
    '/roadmap': { title: 'Public roadmap | Chaos Games Ghana', description: 'See what Chaos Games Ghana is building next and vote on ideas for games and features.' },
    '/ideas': { title: 'Idea board: suggest and back ideas | Chaos Games Ghana', description: 'Suggest game, feature and event ideas to Chaos Games, back the ones you care about and follow what the studio decides.' },
    '/events': { title: 'Community Events | Chaos Games Ghana', description: 'Join free Chaos Games community events, compete with other players and earn non-cash game rewards.' },
    '/team': { title: 'Team and credits | Chaos Games Ghana, founded by Gad Ackah', description: 'Meet the founder and collaborators behind Chaos Games, an independent game studio based in Ghana.' },
  };
  const staticSeo = PAGE_SEO[pathname.replace(/\/$/, '')];
  if (staticSeo) {
    const file = pathname.startsWith('/support/thanks') ? 'support.html' : pathname.replace(/\/$/, '').slice(1) + '.html';
    return serveFile(req, res, path.join(PUBLIC, file), { inject: (h) => addSeoDiscoveryLinks(h.replace('<!--SEO-->', seoBlock({ ...staticSeo, url: SITE_URL + pathname.replace(/\/$/, '') })), pathname) });
  }
  if ((m = /^\/games\/([a-z0-9-]+)\/?$/.exec(pathname))) {
    s = await site();
    const reqUrl = new URL(req.url, 'http://localhost');
    const previewing = await extras.previewOk(reqUrl, m[1]);
    const g = s.games.find((x) => x.slug === m[1]); if (!g) { const to = await extras.redirectFor(m[1]); if (to) { res.writeHead(301, { Location: '/games/' + to + reqUrl.search }); return res.end(); } return notFound(req, res); }
    if (!isLive(g) && !previewing && !(await extras.staff(req))) return notFound(req, res);
    const canonical = SITE_URL + '/games/' + g.slug;
    const image = absoluteSiteAsset(gameImage(g));
    const jsonld = SEO.gameJsonLd(g, { siteUrl: SITE_URL, absolute: absoluteSiteAsset, founder: s.studio?.founder || 'Gad Ackah', searchNames: SEARCH_NAMES });
    return serveFile(req, res, path.join(PUBLIC, 'game.html'), { inject: (h) => addSeoDiscoveryLinks(renderGameForCrawler(g)(h.replace('<!--SEO-->', seoBlock({
      title: SEO.gameTitle(g), description: SEO.gameDescription(g), url: canonical, image, jsonld,
      noindex: !isLive(g), // draft previews must never be listed
    }))), pathname, s.games, s.posts) });
  }
  if ((m = /^\/devlog\/([A-Za-z0-9_-]+)\/?$/.exec(pathname))) {
    s = await site();
    const p = s.posts.find((x) => x.slug === m[1] || x.id === m[1]); if (!p) return notFound(req, res);
    const canonicalPath = '/devlog/' + (p.slug || slugify(p.title));
    if (m[1] !== (p.slug || slugify(p.title)) || pathname.endsWith('/')) {
      res.writeHead(301, { Location: canonicalPath }); return res.end();
    }
    const postUrl = SITE_URL + canonicalPath;
    const postImage = absoluteSiteAsset(p.cover || '/assets/og-image.jpg');
    const postJsonLd = { '@context': 'https://schema.org', '@graph': [
      { '@type': 'BlogPosting', headline: p.title, description: String(p.body || '').slice(0, 200), datePublished: p.date || undefined, dateModified: p.updatedAt || p.date || undefined,
        mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl }, image: postImage,
        author: { '@type': 'Person', name: p.author || s.studio.founder || 'Chaos Games' },
        publisher: { '@type': 'Organization', name: 'Chaos Games', url: SITE_URL + '/', logo: { '@type': 'ImageObject', url: SITE_URL + '/favicon.png' } } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL + '/' },
        { '@type': 'ListItem', position: 2, name: 'Devlog', item: SITE_URL + '/#devlog' },
        { '@type': 'ListItem', position: 3, name: p.title, item: postUrl }
      ] }
    ] };
    return serveFile(req, res, path.join(PUBLIC, 'post.html'), { inject: (h) => addSeoDiscoveryLinks(
      h.replace('<!--SEO-->', seoBlock({ title: p.title + ' | Chaos Games Ghana devlog',
        description: String(p.body || '').slice(0, 200), url: postUrl, image: postImage, jsonld: postJsonLd }))
       .replace('<article id="post" aria-live="polite"><p class="fine" style="padding:40px 0">Loading…</p></article>', '<article id="post" aria-live="polite">' + renderPostForCrawler(p, s) + '</article>'),
      pathname, s.games, s.posts) });
  }
  if (pathname === '/sitemap.xml' || pathname === '/feed.xml') {
    s = await site();
    const games = (s.games || []).filter(isLive);
    const posts = (s.posts || []).filter((p) => p.published !== false);
    if (pathname === '/feed.xml') {
      res.writeHead(200, { 'Content-Type': 'application/atom+xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' });
      return res.end(SEO.atomFeed(games, posts, SITE_URL));
    }
    const gameDate = (g) => SEO.isoDate(g.updatedAt) || (g.versions || []).map((v) => SEO.isoDate(v.date)).filter(Boolean).sort().pop() || SEO.isoDate(g.releaseDate);
    const postDate = (p) => SEO.isoDate(p.updatedAt || p.date);
    const latest = [...games.map(gameDate), ...posts.map(postDate)].filter(Boolean).sort().pop() || '';
    const entries = [
      { loc: SITE_URL + '/', lastmod: latest },
      ...['/team', '/press', '/support', '/roadmap', '/ideas', '/events', '/privacy', '/terms', '/cookies'].map((p) => ({ loc: SITE_URL + p })),
      ...games.map((g) => ({ loc: `${SITE_URL}/games/${g.slug}`, lastmod: gameDate(g), images: SEO.gameImages(g, absoluteSiteAsset), videos: SEO.gameVideos(g, absoluteSiteAsset) })),
      ...posts.map((p) => ({ loc: `${SITE_URL}/devlog/${p.slug || p.id}`, lastmod: postDate(p) })),
    ];
    res.writeHead(200, { 'Content-Type': MIME['.xml'], 'Cache-Control': 'public, max-age=900' });
    return res.end(SEO.sitemapXml(entries));
  }
  if (pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': MIME['.txt'], 'Cache-Control': 'public, max-age=86400' });
    return res.end(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  }
  return null;
}
async function notFound(req, res) {
  try {
    const html = await fsp.readFile(path.join(PUBLIC, '404.html'));
    res.writeHead(404, { ...SEC_HEADERS, 'Content-Type': MIME['.html'] }); res.end(html);
  } catch { send(res, 404, 'Not found'); }
}
async function serveStatic(req, res, pathname) {
  // Serve the studio's square brand mark at the conventional root favicon URLs.
  // Google commonly checks /favicon.ico directly; return the actual Chaos Games icon, not a platform fallback.
  if (pathname === '/favicon.ico') return serveFile(req, res, path.join(PUBLIC, 'assets', 'favicon.ico'), { cache: true });
  if (pathname === '/favicon.png') return serveFile(req, res, path.join(PUBLIC, 'assets', 'icon-512.png'), { cache: true });
  if (pathname === '/apple-touch-icon.png' || pathname === '/apple-touch-icon-precomposed.png') return serveFile(req, res, path.join(PUBLIC, 'assets', 'apple-touch-icon.png'), { cache: true });
  const handled = await servePage(req, res, pathname);
  if (handled !== null) return;
  let rel = decodeURIComponent(pathname);
  if (rel.replace(/\/$/, '') === '/admin/phase3') { res.writeHead(301, { Location: '/admin/engagement' }); return res.end(); } // old bookmark
  const pretty = { '/account': 'account.html', '/reset-password': 'account.html', '/admin': 'admin.html', '/admin/engagement': 'admin-engagement.html', '/events': 'events.html', '/creator': 'creator.html', '/notifications': 'notifications.html', '/privacy': 'privacy.html', '/terms': 'terms.html', '/cookies': 'cookies.html',
    '/team': 'team.html', '/press': 'press.html', '/support': 'support.html', '/support/thanks': 'support.html', '/roadmap': 'roadmap.html', '/ideas': 'ideas.html' };
  if (pretty[rel.replace(/\/$/, '')]) rel = '/' + pretty[rel.replace(/\/$/, '')];
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  try {
    const st = await fsp.stat(file);
    if (st.isDirectory()) return notFound(req, res);
    return serveFile(req, res, file, { cache: rel.startsWith('/assets/') });
  } catch { return notFound(req, res); }
}

/* =====================================================================
   Downloads
   ===================================================================== */
async function serveBuild(req, res, slug, platform, { beta = false, mirror = null } = {}) {
  const g = await rawGame(slug);
  const b = beta ? g?.betaBuilds?.[platform] : g?.builds?.[platform];
  // A refused download is counted (anonymous daily total) so the admin can see builds players cannot get.
  const refuse = async (code, error) => {
    if (g && /^[a-z]+$/.test(platform)) await Promise.resolve(extras.countDownloadEvent(slug, b?.version || g.currentVersion || 'unknown', platform, 'dl_refused')).catch(() => {});
    return send(res, code, { error });
  };
  if (!b || (!beta && !['available', 'beta'].includes(b.status))) return refuse(404, 'No build for this platform yet');
  if (!/^[a-f0-9]{64}$/i.test(String(b.sha256 || ''))) return refuse(503, 'This build is still being verified. Please try again shortly.');
  // Count one download only when the first byte (or normal GET) is requested.
  // Await the database write before redirecting: an unawaited insert can be dropped
  // when a serverless function is frozen immediately after returning the redirect.
  const isFirstByte = !req.headers.range || /^bytes=0-/.test(req.headers.range);
  const log = async () => {
    if (!isFirstByte) return;
    await db.query('insert into downloads (slug, platform, version, country) values ($1,$2,$3,$4)',
      [slug, platform, b.version || g.currentVersion, countryOf(req)]);
    invalidate();
  };
  if (platformPaid(g.store, platform) && b.access !== 'private') return refuse(503, 'This paid build has not been moved to private storage yet. Contact the studio.');
  if (b.access === 'private') {
    if (!process.env.PAID_BLOB_READ_WRITE_TOKEN || !b.pathname) return refuse(503, 'Private game storage is not configured yet. Please contact the studio.');
    try {
      const { issueSignedToken, presignUrl } = await import('@vercel/blob');
      const delegation = await issueSignedToken({
        token: process.env.PAID_BLOB_READ_WRITE_TOKEN, pathname: b.pathname, operations: ['get'],
        validUntil: Date.now() + 20 * 60_000,
      });
      const { presignedUrl } = await presignUrl(delegation, {
        operation: 'get', pathname: b.pathname, access: 'private', validUntil: Date.now() + 15 * 60_000,
      });
      await log();
      res.writeHead(302, { Location: presignedUrl, 'Cache-Control': 'private, no-store' });
      return res.end();
    } catch (error) {
      console.error('[paid build link]', error);
      return refuse(503, 'A secure download link could not be created. Please try again shortly.');
    }
  }
  const mir = mirror && (b.mirrors || []).find((x) => x.name.toLowerCase() === String(mirror).toLowerCase());
  if (mir) { await log(); res.writeHead(302, { Location: mir.url }); return res.end(); }
  if (b.url) { await log(); res.writeHead(302, { Location: b.url }); return res.end(); }
  if (b.file) return refuse(410, 'This legacy server-stored build must be re-uploaded to Vercel Blob.');
  return refuse(404, 'Build not uploaded yet');
}
/* =====================================================================
   API
   ===================================================================== */
async function api(req, res, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const seg = p.split('/').slice(2);
  const body = () => readJson(req);
  const ok = (data = {}) => send(res, 200, { ok: true, ...data });

  // Authenticated Vercel Cron worker retries queued mail after transient SMTP failures.
  if (m === 'GET' && p === '/api/cron/mail') {
    const secret = process.env.CRON_SECRET;
    if (!secret) return send(res, 503, { error: 'Mail worker is not configured.' });
    const expected = Buffer.from('Bearer ' + secret);
    const actual = Buffer.from(String(req.headers.authorization || ''));
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return send(res, 401, { error: 'Unauthorized' });
    // Work through the backlog within the function time limit.
    const total = { sent: 0, failed: 0, remaining: 0 }; const t0 = Date.now();
    do { const r = await mailer.flush({ limit: 25 }); total.sent += r.sent; total.failed += r.failed; total.remaining = r.remaining; if (!r.sent && !r.failed) break; } while (total.remaining && Date.now() - t0 < 40_000);
    return ok(total);
  }


  // Vercel Blob direct upload: browser uploads large files directly to object storage.
  if (m === 'POST' && p === '/api/blob/upload') {
    const uploadBody = await readJson(req, 64 * 1024);
    const { handleUpload } = require('@vercel/blob/client'); // loaded on demand so the rest of the site never depends on it
    const result = await guardUpload(() => handleUpload({
      body: uploadBody,
      request: req,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        let meta;
        try { meta = JSON.parse(clientPayload || '{}'); } catch { throw bad('Invalid upload details'); }
        let staff = await extras.staff(req);
        if (!staff && ADMIN_KEY && meta.adminKey) {
          const supplied = Buffer.from(String(meta.adminKey)); const expected = Buffer.from(ADMIN_KEY);
          if (supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)) staff = { admin: true };
        }
        if (!staff) throw new HttpError(401, 'Admin access required');
        const slug = clean(meta.slug, 80);
        const platform = clean(meta.platform, 20);
        const version = clean(meta.version, 30);
        const filename = clean(meta.filename, 120).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
        if (!slug || !PLATFORMS.includes(platform) || !/^[0-9A-Za-z.+-]{1,30}$/.test(version) || !filename) throw bad('Need a valid game, platform, version and file name');
        extras.can(staff, 'builds', slug);
        if (!/\.(exe|zip|apk|appimage|dmg|msi|tar|gz|7z|deb|rpm|x86_64)$/i.test(filename)) throw bad('Unsupported build file type');
        checkBuildName(filename, slug, platform, version);
        return {
          addRandomSuffix: true,
          maximumSizeInBytes: MAX_UPLOAD,
          tokenPayload: JSON.stringify({ slug, platform, version, filename, channel: meta.channel === 'beta' ? 'beta' : 'stable' }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const meta = JSON.parse(tokenPayload || '{}');
        const g = await rawGame(meta.slug);
        if (!g || !PLATFORMS.includes(meta.platform)) throw new Error('Game or platform no longer exists');
        const response = await fetch(blob.url);
        if (!response.ok || !response.body) throw new Error('Could not verify uploaded build');
        const hash = crypto.createHash('sha256');
        let measuredSize = 0; let head = Buffer.alloc(0);
        for await (const chunk of response.body) { if (head.length < 4) head = Buffer.concat([head, chunk]).subarray(0, 4); hash.update(chunk); measuredSize += chunk.length; }
        if (/\.zip$/i.test(meta.filename || '') && !zipHeadOk(head)) { await import('@vercel/blob').then(({ del }) => del(blob.url)).catch(() => {}); throw new Error('The uploaded .zip is not a valid zip file'); }
        const key = meta.channel === 'beta' ? 'betaBuilds' : 'builds';
        g[key] = g[key] || {};
        g[key][meta.platform] = {
          ...(g[key][meta.platform] || {}), status: 'available', version: meta.version,
          url: blob.url, pathname: blob.pathname, access: 'public', filename: meta.filename, size: Number(blob.size) || measuredSize,
          sha256: hash.digest('hex'), uploadedAt: new Date().toISOString(),
        };
        delete g[key][meta.platform].file;
        await putContent('game', meta.slug, g);
      },
    }));
    return send(res, 200, result);
  }

  // Pictures and videos for the game page. Staff with the "media" permission only; files go straight to Blob.
  if (m === 'POST' && p === '/api/blob/media-upload') {
    const uploadBody = await readJson(req, 64 * 1024);
    const { handleUpload } = require('@vercel/blob/client');
    const result = await guardUpload(() => handleUpload({
      body: uploadBody, request: req,
      onBeforeGenerateToken: async (_pathname, clientPayload) => {
        let meta; try { meta = JSON.parse(clientPayload || '{}'); } catch { throw bad('Invalid upload details'); }
        let staff = await extras.staff(req);
        if (!staff && ADMIN_KEY && meta.adminKey) {
          const supplied = Buffer.from(String(meta.adminKey)); const expected = Buffer.from(ADMIN_KEY);
          if (supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)) staff = { admin: true };
        }
        if (!staff) throw new HttpError(401, 'Admin access required');
        const slug = clean(meta.slug, 80); if (!/^[a-z0-9-]{1,60}$/.test(slug)) throw bad('Choose a valid game first');
        extras.can(staff, 'media', slug);
        const isVideo = meta.kind === 'video';
        return {
          addRandomSuffix: true,
          allowedContentTypes: isVideo ? ['video/mp4', 'video/webm'] : ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
          maximumSizeInBytes: isVideo ? 200 * 1024 ** 2 : 12 * 1024 ** 2,
          tokenPayload: JSON.stringify({ slug }),
        };
      },
      onUploadCompleted: async () => {},
    }));
    return send(res, 200, result);
  }

  // Private Blob uploads are reserved for game-store builds. They remain inaccessible
  // without a short-lived signed URL issued after an account entitlement check.
  if (m === 'POST' && p === '/api/blob/paid-upload') {
    const uploadBody = await readJson(req, 64 * 1024);
    const privateToken = process.env.PAID_BLOB_READ_WRITE_TOKEN;
    const webhookKey = process.env.PAID_BLOB_WEBHOOK_PUBLIC_KEY;
    if (!privateToken || !webhookKey) throw new HttpError(503, 'Private game storage is not connected. Create a Private Blob store with the PAID_BLOB environment prefix.');
    const { handleUploadPresigned } = require('@vercel/blob/client');
    const { issueSignedToken, presignUrl } = require('@vercel/blob');
    const result = await guardUpload(() => handleUploadPresigned({
      body: uploadBody,
      request: req,
      webhookPublicKey: webhookKey,
      getSignedToken: async (pathname, clientPayload) => {
        let meta;
        try { meta = JSON.parse(clientPayload || '{}'); } catch { throw bad('Invalid upload details'); }
        let staff = await extras.staff(req);
        if (!staff && ADMIN_KEY && meta.adminKey) {
          const supplied = Buffer.from(String(meta.adminKey)); const expected = Buffer.from(ADMIN_KEY);
          if (supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected)) staff = { admin: true };
        }
        if (!staff) throw new HttpError(401, 'Admin access required');
        const slug = clean(meta.slug, 80); const platform = clean(meta.platform, 20);
        const version = clean(meta.version, 30);
        const filename = clean(meta.filename, 120).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
        if (!slug || !PLATFORMS.includes(platform) || !/^[0-9A-Za-z.+-]{1,30}$/.test(version) || !filename) throw bad('Need a valid game, platform, version and file name');
        if (meta.channel !== 'paid') throw bad('Choose the private store-build upload option.');
        extras.can(staff, 'builds', slug);
        if (!/\.(exe|zip|apk|appimage|dmg|msi|tar|gz|7z|deb|rpm|x86_64)$/i.test(filename)) throw bad('Unsupported build file type');
        checkBuildName(filename, slug, platform, version);
        const prefix = `paid-game-builds/${slug}/${platform}/${version}/`;
        if (!String(pathname).startsWith(prefix)) throw bad('Invalid paid-build storage path.');
        const token = await issueSignedToken({
          token: privateToken, pathname, operations: ['put'], maximumSizeInBytes: MAX_UPLOAD,
          validUntil: Date.now() + 10 * 60_000,
        });
        return { token, urlOptions: { maximumSizeInBytes: MAX_UPLOAD, addRandomSuffix: true, allowOverwrite: false, validUntil: Date.now() + 5 * 60_000 } };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        let meta = {};
        try { meta = JSON.parse(tokenPayload || '{}'); } catch { /* derive identifiers from the server-controlled upload path */ }
        const parts = String(blob.pathname || '').split('/');
        const slug = clean(meta.slug || parts[1], 80);
        const platform = clean(meta.platform || parts[2], 20);
        const version = clean(meta.version || parts[3], 30);
        const filename = clean(meta.filename || parts.slice(4).join('/'), 120);
        if (parts[0] !== 'paid-game-builds' || !slug || !PLATFORMS.includes(platform) || !/^[0-9A-Za-z.+-]{1,30}$/.test(version) || !filename) throw new Error('Invalid private build metadata');
        const g = await rawGame(slug);
        if (!g) throw new Error('Game no longer exists');
        const delegation = await issueSignedToken({
          token: privateToken, pathname: blob.pathname, operations: ['get'], validUntil: Date.now() + 5 * 60_000,
        });
        const { presignedUrl } = await presignUrl(delegation, {
          operation: 'get', pathname: blob.pathname, access: 'private', validUntil: Date.now() + 3 * 60_000,
        });
        const response = await fetch(presignedUrl);
        if (!response.ok || !response.body) throw new Error('Could not verify uploaded private build');
        const hash = crypto.createHash('sha256'); let measuredSize = 0; let head = Buffer.alloc(0);
        for await (const chunk of response.body) { if (head.length < 4) head = Buffer.concat([head, chunk]).subarray(0, 4); hash.update(chunk); measuredSize += chunk.length; }
        if (/\.zip$/i.test(filename) && !zipHeadOk(head)) throw new Error('The uploaded .zip is not a valid zip file');
        const previous = g.builds?.[platform];
        if (previous?.mirrors?.length) {
          throw new Error('This platform still has public mirror links. Delete those files from their hosting providers and remove every mirror entry before uploading a private store build.');
        }
        let publicRevokedAt = previous?.publicRevokedAt || null;
        if (previous?.url && previous.access !== 'private') {
          let oldUrl;
          try { oldUrl = new URL(previous.url); } catch { throw new Error('The previous public build URL is invalid. Remove it from the game record before migrating this platform.'); }
          if (!oldUrl.hostname.endsWith('.public.blob.vercel-storage.com')) {
            throw new Error('The previous build is not in the connected public Blob store. Remove that external URL before migrating this platform to paid storage.');
          }
          const publicToken = process.env.BLOB_READ_WRITE_TOKEN;
          if (!publicToken) throw new Error('BLOB_READ_WRITE_TOKEN is required to revoke the previous public game build safely.');
          const { del } = await import('@vercel/blob');
          await del(previous.url, { token: publicToken });
          publicRevokedAt = new Date().toISOString();
        }
        g.builds = g.builds || {};
        g.builds[platform] = {
          ...(previous || {}), status: 'available', version, url: blob.url, pathname: blob.pathname,
          access: 'private', filename, size: Number(blob.size) || measuredSize, sha256: hash.digest('hex'),
          uploadedAt: new Date().toISOString(), ...(publicRevokedAt ? { publicRevokedAt } : {}),
        };
        delete g.builds[platform].mirrors;
        await putContent('game', slug, g);
      },
    }));
    return send(res, 200, result);
  }

  // CSRF: state-changing requests must come from our own pages.
  // Blob upload callbacks are authenticated by Vercel's signed callback verification.
  if (m !== 'GET' && m !== 'HEAD' && p !== '/api/paystack/webhook' && p !== '/api/blob/upload' && p !== '/api/blob/media-upload' && p !== '/api/blob/paid-upload') {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Cross-site request blocked');
    if (req.headers['x-cg'] !== '1' && !req.headers['x-admin-key']) throw new HttpError(403, 'Missing request header');
  }

  /* ---------- public reads ---------- */
  if (m === 'GET' && p === '/api/site') {
    const s = await site(); const u = await auth.load(req);
    let wishlist = null; let owned = new Set();
    if (u) {
      const [wl, mine] = await Promise.all([
        db.query('select slug from wishlists where user_id = $1', [u.id]),
        ownership.ownedSlugs(u.id),
      ]);
      wishlist = wl.rows.map((r) => r.slug);
      owned = mine;
    }
    const showDrafts = s.games.some((g) => !isLive(g)) && Boolean(await extras.staff(req)); // admins see drafts; the public does not
    return send(res, 200, { ...s, games: s.games.filter((g) => showDrafts || isLive(g)).map((g) => gamePublic(g, owned.has(g.slug))), me: publicUser(u), wishlist });
  }
  if (m === 'GET' && seg[0] === 'games' && seg[1]) {
    const g = await findGame(seg[1]); if (!g || (!isLive(g) && !(await extras.previewOk(url, seg[1])) && !(await extras.staff(req)))) return send(res, 404, { error: 'Unknown game' });
    const u = await auth.load(req);
    const owned = u ? await ownership.owns(u.id, g.slug) : false;
    return send(res, 200, gamePublic(g, owned));
  }
  if (m === 'GET' && seg[0] === 'download' && seg[1] && seg[2]) {
    const g = await rawGame(seg[1]);
    if (g && !isLive(g) && !(await extras.staff(req))) return send(res, 404, { error: 'Unknown game' });
    if (g && platformPaid(g.store, seg[2])) {
      const u = await auth.load(req);
      // A person clicking a download link gets sent to the right page with an explanation; apps and scripts still get the plain error.
      const toPage = (why, where) => { res.writeHead(302, { Location: where || `/account?why=${why}&next=${encodeURIComponent(`/games/${g.slug}#get`)}`, 'Cache-Control': 'no-store' }); return res.end(); };
      const browser = /text\/html/.test(String(req.headers.accept || ''));
      if (!u) return browser ? toPage('paid-download') : send(res, 401, { error: 'Sign in to download your purchased game.' });
      if (u.banned_at) return send(res, 403, { error: 'This account has been suspended.' });
      if (!u.email_verified_at) return browser ? toPage('verify') : send(res, 403, { error: 'Verify your email address before downloading.' });
      if (!(await ownership.owns(u.id, g.slug))) return browser ? toPage('', `/games/${encodeURIComponent(g.slug)}?need=purchase#get`) : send(res, 402, { error: 'Purchase this game to unlock its downloads.' });
      // Sharing guard: a purchase is for one person. Many downloads, or downloads from many different networks, in a day are held for a human to look at.
      const first = !req.headers.range || /^bytes=0-/.test(req.headers.range);
      if (first) {
        const ipHash = crypto.createHash('sha256').update(`dl:${SALT || 'cg'}:${ipOf(req)}`).digest('hex').slice(0, 16);
        const { rows: [use] } = await db.query("select count(*)::int n, count(distinct ip_hash)::int places from paid_download_log where user_id=$1 and slug=$2 and at > now() - interval '24 hours'", [u.id, g.slug]);
        if (use.n >= 20 || use.places >= 6) {
          await extras.countDownloadEvent(g.slug, 'n/a', seg[2], 'dl_refused').catch(() => {});
          return send(res, 429, { error: 'This account has downloaded this game many times today. Try again tomorrow, or contact support if you need help.' });
        }
        if (Math.random() < 0.02) await db.query("delete from paid_download_log where at < now() - interval '90 days'").catch(() => {});
        await db.query('insert into paid_download_log (user_id, slug, platform, version, ip_hash, country) values ($1,$2,$3,$4,$5,$6)', [u.id, g.slug, seg[2], g.builds?.[seg[2]]?.version || g.currentVersion || null, ipHash, countryOf(req)]);
      }
    }
    return serveBuild(req, res, seg[1], seg[2], { mirror: url.searchParams.get('mirror') });
  }
  if (m === 'GET' && seg[0] === 'latest' && seg[1]) {
    rate(req, 'latest', 120, 60_000);
    const g = await findGame(seg[1]); if (!g || !isLive(g)) return send(res, 404, { error: 'Unknown game' });
    const plat = url.searchParams.get('platform'); const cur = url.searchParams.get('current');
    const out = updatePolicy.evaluate(g, PLATFORM_KEYS.includes(plat) ? plat : null, cur, SITE_URL);
    // Counted only when the player agreed to share anonymous usage counts (share=1). No identifiers are stored.
    if (url.searchParams.get('share') === '1' && out.current && ['android', 'windows', 'linux'].includes(plat)) {
      await db.query(`insert into telemetry_daily (day, slug, version, platform, event, n) values (current_date,$1,$2,$3,'check',1)
        on conflict (day, slug, version, platform, event) do update set n = telemetry_daily.n + 1`, [g.slug, out.current, plat]).catch(() => {});
    }
    return send(res, 200, out, { 'Cache-Control': 'public, max-age=60' });
  }
  if (m === 'GET' && seg[0] === 'tickets' && seg[1]) {
    const { rows } = await db.query('select id, kind, status, game, platform, version, title, public_note, created_at, updated_at from tickets where id = $1', [clean(seg[1], 12).toUpperCase()]);
    return rows[0] ? send(res, 200, rows[0]) : send(res, 404, { error: 'No ticket with that ID. Check it and try again.' });
  }
  if (m === 'GET' && p === '/api/known-issues') {
    const { rows } = await db.query("select id, kind, status, game, platform, version, title, public_note, updated_at from tickets where is_public order by updated_at desc limit 30");
    return send(res, 200, rows);
  }

  /* ---------- analytics beacon (cookieless) ---------- */
  if (m === 'POST' && p === '/api/t') {
    const b = await body(); const pth = clean(b.path, 120).split('?')[0];
    if (!/^\/[\w\-/.]*$/.test(pth) || limited('t:' + ipOf(req), 60, 60_000)) return send(res, 204, '');
    const day = new Date().toISOString().slice(0, 10);
    const vh = sha256(`${await salt()}:${day}:${ipOf(req)}:${req.headers['user-agent'] || ''}`).slice(0, 24);
    await db.query('insert into pageviews (day, path, views) values ($1,$2,1) on conflict (day, path) do update set views = pageviews.views + 1', [day, pth]);
    await db.query('insert into visitors (day, hash) values ($1,$2) on conflict do nothing', [day, vh]);
    return send(res, 204, '');
  }

  /* ---------- wishlist & launch alerts ---------- */
  if (m === 'POST' && p === '/api/wishlist') {
    rate(req, 'wish', 40);
    const b = await body(); const g = await findGame(b.slug); if (!g) throw bad('Unknown game');
    const u = await auth.load(req); const on = Boolean(b.on);
    if (u) {
      if (on) await db.query('insert into wishlists (user_id, slug) values ($1,$2) on conflict do nothing', [u.id, g.slug]);
      else await db.query('delete from wishlists where user_id = $1 and slug = $2', [u.id, g.slug]);
    } else {
      await db.query(`insert into anon_wishlists (slug, count) values ($1, greatest($2,0)) on conflict (slug) do update set count = greatest(anon_wishlists.count + $2, 0)`, [g.slug, on ? 1 : -1]);
    }
    invalidate();
    return ok({ wishlists: (await findGame(g.slug)).wishlists, synced: Boolean(u) });
  }
  if (m === 'POST' && p === '/api/launch-alert') {
    rate(req, 'alert', 6);
    const b = await body(); const g = await findGame(b.slug); const email = normEmail(b.email);
    if (!g) throw bad('Unknown game'); if (!emailOk(email)) throw bad('Please enter a valid email address.');
    const u = await auth.load(req);
    const trusted = u && u.email === email && u.email_verified_at;
    const tk = token(24);
    const { rows } = await db.query(`insert into launch_alerts (email, slug, token, confirmed_at) values ($1,$2,$3,$4)
      on conflict (email, slug) do update set email = excluded.email returning token, confirmed_at`, [email, g.slug, tk, trusted ? new Date() : null]);
    if (!rows[0].confirmed_at) {
      await mailer.queue({ to: email, kind: 'confirm-alert', subject: `Confirm your ${g.title} launch alert`,
        preheader: 'Confirm to get one email when it launches.',
        intro: [`Someone (hopefully you) asked to be emailed when ${g.title} launches.`, 'Confirm below and we will send exactly one email on launch day.'],
        button: { label: 'Yes, notify me', url: `${SITE_URL}/confirm-alert?token=${rows[0].token}` },
        outro: ["If this wasn't you, ignore this email and you won't hear from us."] });
    }
    return ok({ confirmed: Boolean(rows[0].confirmed_at), needsConfirm: !rows[0].confirmed_at });
  }
  if (m === 'POST' && p === '/api/newsletter') {
    rate(req, 'news', 6);
    const b = await body(); const email = normEmail(b.email); if (!emailOk(email)) throw bad('Please enter a valid email address.');
    const { rows } = await db.query(`insert into subscribers (email, token) values ($1,$2)
      on conflict (email) do update set unsubscribed_at = null returning token, confirmed_at`, [email, token(24)]);
    const emailResult = !rows[0].confirmed_at ? await mailer.queue({ to: email, kind: 'confirm-news', subject: 'Confirm your Chaos Games newsletter subscription',
      intro: ['Confirm your subscription to get new games, updates and devlogs from Chaos Games.'],
      button: { label: 'Confirm subscription', url: `${SITE_URL}/confirm-news?token=${rows[0].token}` },
      outro: ["Didn't sign up? Ignore this email."] }) : null;
    return ok({ needsConfirm: !rows[0].confirmed_at, mailStatus: emailResult?.status || (rows[0].confirmed_at ? 'sent' : 'queued') });
  }

  /* ---------- forms: careers, contact ---------- */
  if (m === 'POST' && (p === '/api/apply' || p === '/api/contact')) {
    rate(req, 'form', 5);
    const b = await body(); if (b.website) return ok();
    if (p === '/api/apply') {
      const s = await site(); const role = s.roles.find((r) => r.id === b.role && r.open);
      if (!clean(b.name) || !emailOk(normEmail(b.email)) || !role) throw bad('Name, a valid email and an open role are required.');
      if (!urlOk(b.portfolio)) throw bad('Portfolio must be a full link starting with https://');
      await db.query("insert into inbox (kind, data) values ('application', $1)", [{ role: role.id, roleTitle: role.title, name: clean(b.name, 120), email: normEmail(b.email),
        portfolio: clean(b.portfolio, 400), location: clean(b.location, 120), availability: clean(b.availability, 60), tools: clean(b.tools, 400), message: clean(b.message, 4000) }]);
    } else {
      if (!clean(b.name) || !emailOk(normEmail(b.email)) || !clean(b.message)) throw bad('Please fill in every field.');
      await db.query("insert into inbox (kind, data) values ('message', $1)", [{ topic: clean(b.topic, 40), name: clean(b.name, 120), email: normEmail(b.email), message: clean(b.message, 4000) }]);
    }
    return ok();
  }

  /* ---------- bug & crash tickets ---------- */
  if (m === 'POST' && p === '/api/tickets') {
    rate(req, 'ticket', 5);
    const b = await readJson(req, 4.5 * 1024 * 1024); if (b.website) return ok({ ticket: 'CG-000000' });
    const kind = b.kind === 'crash' ? 'crash' : 'bug';
    if (!(await findGame(b.game))) throw bad('Choose the game this is about.');
    if (clean(b.description).length < 10) throw bad('Please describe what happened (at least a sentence).');
    const email = b.email ? normEmail(b.email) : null; if (email && !emailOk(email)) throw bad('That email address looks wrong.');
    const u = await auth.load(req);
    let att = null;
    if (b.attachment?.data) {
      const buf = Buffer.from(String(b.attachment.data), 'base64');
      const mime = String(b.attachment.mime);
      const isImg = (buf[0] === 0x89 && buf[1] === 0x50) || (buf[0] === 0xff && buf[1] === 0xd8) || buf.subarray(8, 12).toString() === 'WEBP';
      const isText = mime.startsWith('text/') && !buf.includes(0);
      if (!(isImg || isText) || buf.length > 3 * 1024 * 1024) throw bad('Attach a PNG/JPG/WebP screenshot or a .txt/.log file under 3 MB.');
      att = { mime: isImg ? (buf[0] === 0x89 ? 'image/png' : buf[0] === 0xff ? 'image/jpeg' : 'image/webp') : 'text/plain', name: clean(b.attachment.name, 120), buf };
    }
    const id = ticketId();
    await db.tx(async (q) => {
      await q(`insert into tickets (id, kind, game, platform, version, severity, device, title, description, steps, log, email)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [id, kind, b.game, clean(b.platform, 20), clean(b.version, 30), clean(b.severity, 20),
        clean(b.device, 200), clean(b.title, 140), clean(b.description, 6000), clean(b.steps, 4000), clean(b.log, 60000), email || u?.email || null]);
      if (att) await q('insert into attachments (id, ticket_id, mime, name, bytes) values ($1,$2,$3,$4,$5)', [token(9), id, att.mime, att.name, att.buf]);
    });
    if (email || u?.email) await mailer.queue({ to: email || u.email, kind: 'ticket', subject: `We got your ${kind} report (${id})`,
      intro: [`Thanks for reporting this. Your ticket ID is ${id}.`, 'You can check its status any time on the support page.'],
      button: { label: 'Track my report', url: `${SITE_URL}/#report` } });
    return ok({ ticket: id });
  }

  /* =================== COMMUNITY (comments, OTP, leaderboards, beta, roadmap, support…) =================== */
  if (await extras.api(req, res, url, m, seg, p)) return;

  /* =================== ACCOUNTS =================== */
  if (seg[0] === 'auth' || seg[0] === 'me') return account(req, res, m, seg, ok);

  // Private verification: only a signed-in account with the admin role can inspect this status.
  if (m === 'GET' && p === '/api/admin/bootstrap-status') {
    const u = await auth.load(req);
    if (!u || u.role !== 'admin') throw new HttpError(401, 'Admin access required');
    const { rows } = await db.query("select count(*)::int as total from users where role = 'admin'");
    return ok({ isAdmin: true, adminCount: rows[0]?.total || 0, checkedAt: new Date().toISOString() });
  }

  /* =================== ADMIN (full admins, or collaborators within their permissions) =================== */
  if (seg[0] === 'admin') {
    const st = await extras.staff(req);
    if (!st) throw new HttpError(401, 'Admin access required');
    req.staff = st;
    if (await extras.adminApi(req, res, url, m, seg, st)) return;
    if (!st.admin) extras.collabGate(st, m, seg);
    return admin(req, res, url, m, seg, ok);
  }

  return send(res, 404, { error: 'No such endpoint' });
}

/* ---------------- account routes ---------------- */
async function account(req, res, m, seg, ok) {
  const b = m === 'GET' || m === 'DELETE' ? {} : await readJson(req);
  const route = `${m} /${seg.join('/')}`;

  if (route === 'POST /auth/signup') {
    rate(req, 'signup', 5, 10 * 60_000);
    const name = clean(b.name, 60); const email = normEmail(b.email);
    const errors = {};
    if (name.length < 2) errors.name = 'Enter your name (at least 2 characters).';
    if (!emailOk(email)) errors.email = 'Enter a valid email address.';
    const pp = passwordProblem(b.password, { email, name }); if (pp) errors.password = pp;
    if (b.password !== b.confirm) errors.confirm = "Passwords don't match.";
    if (!b.terms) errors.terms = 'Please accept the terms and privacy policy.';
    if (Object.keys(errors).length) throw bad('Please fix the highlighted fields.', { errors });
    const hash = await hashPassword(b.password);
    let user;
    try {
      // One-time bootstrap: while holding a transaction-scoped advisory lock,
      // promote the first account only if no administrator currently exists.
      // The decision is made exclusively on the server; no client flag can request admin.
      user = await db.tx(async (q) => {
        await q('select pg_advisory_xact_lock($1)', [741920261]);
        const { rows: [created] } = await q(
          `insert into users (email, name, password_hash, newsletter)
           values ($1,$2,$3,$4) returning *`,
          [email, name, hash, Boolean(b.newsletter)]
        );
        const { rows: [admins] } = await q(`select count(*)::int as total from users where role='admin'`);
        if (admins.total === 0) {
          const { rows: [promoted] } = await q(`update users set role='admin' where id=$1 returning *`, [created.id]);
          return promoted;
        }
        return created;
      });
    } catch (e) {
      if (e.code === '23505') throw bad('An account with this email already exists.', { errors: { email: 'An account with this email already exists. Try signing in.' } });
      throw e;
    }
    await auth.createSession(res, req, user.id);
    await extras.onSignup(user.id, req, res);
    await mergeLocalWishlist(user.id, b.wishlist);
    const delivery = await sendVerification(user);
    return ok({ me: publicUser(user), emailStatus: delivery.status });
  }
  if (route === 'POST /auth/signin') {
    const email = normEmail(b.email);
    rate(req, 'signin', 10);
    if (limited('signin-email:' + email, 8, 15 * 60_000)) throw new HttpError(429, 'Too many attempts for this account. Wait 15 minutes or reset your password.');
    const { rows: [u] } = await db.query('select * from users where email = $1', [email]);
    const valid = await verifyPassword(String(b.password || ''), u?.password_hash);
    if (!u || !valid) throw bad('Email or password is incorrect.');
    if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
    await auth.createSession(res, req, u.id);
    await mergeLocalWishlist(u.id, b.wishlist);
    return ok({ me: publicUser(u) });
  }
  if (route === 'POST /auth/signout') {
    const u = await auth.load(req);
    if (u) await db.query('delete from sessions where id = $1', [req.sessionId]);
    auth.clearCookie(res, req); return ok();
  }
  if (route === 'POST /auth/forgot') {
    rate(req, 'forgot', 5, 10 * 60_000);
    const email = normEmail(b.email); if (!emailOk(email)) throw bad('Enter a valid email address.');
    const { rows: [u] } = await db.query('select * from users where email = $1', [email]);
    if (u && !limited('forgot-email:' + email, 3, 60 * 60_000)) {
      const raw = await auth.issueToken(u.id, 'reset', 1);
      await mailer.queue({ to: u.email, kind: 'reset', subject: 'Reset your Chaos Games password',
        intro: [`Hi ${u.name},`, 'We received a request to reset your password. Use the button below to choose a new one.'],
        button: { label: 'Choose a new password', url: `${SITE_URL}/reset-password?token=${raw}` },
        outro: ["This link expires in 1 hour and works once. If you didn't ask for this, you can ignore this email; your password won't change."] });
    }
    return ok({ message: 'If an account exists for that email, a reset link is on its way.' });
  }
  if (route === 'POST /auth/reset') {
    rate(req, 'reset', 10, 10 * 60_000);
    const errs = {};
    const t = String(b.token || '');
    const { rows: [peek] } = await db.query("select t.user_id, u.email, u.name from auth_tokens t join users u on u.id=t.user_id where t.id=$1 and t.purpose='reset' and t.used_at is null and t.expires_at > now()", [sha256(t)]);
    if (!peek) throw bad('This reset link is invalid or has expired. Request a new one.');
    const pp = passwordProblem(b.password, { email: peek.email, name: peek.name }); if (pp) errs.password = pp;
    if (b.password !== b.confirm) errs.confirm = "Passwords don't match.";
    if (Object.keys(errs).length) throw bad('Please fix the highlighted fields.', { errors: errs });
    const used = await auth.useToken(t, 'reset'); if (!used) throw bad('This reset link has already been used.');
    await db.query('update users set password_hash=$2, password_changed_at=now(), email_verified_at=coalesce(email_verified_at, now()) where id=$1', [used.user_id, await hashPassword(b.password)]);
    await db.query('delete from sessions where user_id = $1', [used.user_id]); // sign out everywhere
    await auth.createSession(res, req, used.user_id);
    return ok();
  }

  // everything below needs a signed-in user
  const u = await auth.requireUser(req);

  if (route === 'GET /me') {
    const wl = (await db.query('select slug from wishlists where user_id=$1 order by created_at', [u.id])).rows.map((r) => r.slug);
    return send(res, 200, { me: publicUser(u), wishlist: wl, mailEnabled: mailer.configured() });
  }
  if (route === 'PATCH /me') {
    const name = b.name !== undefined ? clean(b.name, 60) : u.name;
    if (name.length < 2) throw bad('Name must be at least 2 characters.', { errors: { name: 'Name must be at least 2 characters.' } });
    const pr = b.prefs || {};
    const avatar = /^[a-z]\d{1,2}$/.test(b.avatar || '') ? b.avatar : null; const lang = ['en', 'fr'].includes(b.lang) ? b.lang : null;
    const { rows: [nu] } = await db.query(`update users set name=$2, notify_launches=coalesce($3, notify_launches), notify_updates=coalesce($4, notify_updates),
      newsletter=coalesce($5, newsletter), avatar=coalesce($6, avatar), lang=coalesce($7, lang) where id=$1 returning *`, [u.id, name, pr.launches ?? null, pr.updates ?? null, pr.newsletter ?? null, avatar, lang]);
    return ok({ me: publicUser(nu) });
  }
  if (route === 'POST /me/password') {
    rate(req, 'pw', 6, 10 * 60_000);
    const errs = {};
    if (u.password_hash && !(await verifyPassword(String(b.current || ''), u.password_hash))) errs.current = 'Your current password is incorrect.';
    const pp = passwordProblem(b.password, { email: u.email, name: u.name }); if (pp) errs.password = pp;
    if (!errs.password && u.password_hash && b.password === b.current) errs.password = 'Choose a password different from your current one.';
    if (b.password !== b.confirm) errs.confirm = "Passwords don't match.";
    if (Object.keys(errs).length) throw bad('Please fix the highlighted fields.', { errors: errs });
    await db.query('update users set password_hash=$2, password_changed_at=now() where id=$1', [u.id, await hashPassword(b.password)]);
    const { rowCount } = await db.query('delete from sessions where user_id=$1 and id<>$2', [u.id, req.sessionId]);
    if (u.email_verified_at) await mailer.queue({ to: u.email, kind: 'security', subject: 'Your Chaos Games password was changed',
      intro: [`Hi ${u.name},`, `Your password was just changed and ${rowCount} other device${rowCount === 1 ? '' : 's'} ${rowCount === 1 ? 'was' : 'were'} signed out.`],
      outro: ["If this wasn't you, reset your password right away from the sign-in page."] });
    return ok({ signedOut: rowCount });
  }
  if (route === 'GET /auth/sessions') {
    const { rows } = await db.query('select id, created_at, last_seen_at, user_agent from sessions where user_id=$1 and expires_at > now() order by last_seen_at desc', [u.id]);
    return send(res, 200, rows.map((r) => ({ id: r.id.slice(0, 10), current: r.id === req.sessionId, created: r.created_at, lastSeen: r.last_seen_at, device: r.user_agent })));
  }
  if (route === 'POST /auth/signout-others') {
    const { rowCount } = await db.query('delete from sessions where user_id=$1 and id<>$2', [u.id, req.sessionId]);
    return ok({ signedOut: rowCount });
  }
  if (route === 'POST /auth/resend-verification') {
    if (u.email_verified_at) return ok({ already: true });
    if (limited('verify:' + u.id, 3, 60 * 60_000)) throw new HttpError(429, 'We already sent a few emails. Please check your inbox and spam folder, or try again in an hour.');
    const email = await sendVerification(u); return ok({ mailEnabled: mailer.configured(), mailStatus: email.status });
  }
  if (route === 'POST /me/wishlist') {
    const g = await findGame(b.slug); if (!g) throw bad('Unknown game');
    if (b.on) await db.query('insert into wishlists (user_id, slug) values ($1,$2) on conflict do nothing', [u.id, g.slug]);
    else await db.query('delete from wishlists where user_id=$1 and slug=$2', [u.id, g.slug]);
    invalidate(); return ok();
  }
  if (route === 'POST /me/delete') {
    if (u.password_hash ? !(await verifyPassword(String(b.password || ''), u.password_hash)) : String(b.password || '').trim().toUpperCase() !== 'DELETE')
      throw bad(u.password_hash ? 'Password is incorrect.' : 'Type DELETE to confirm.', { errors: { password: u.password_hash ? 'Password is incorrect.' : 'Type DELETE to confirm.' } });
    await db.query('delete from launch_alerts where email=$1', [u.email]);
    await db.query('delete from users where id=$1', [u.id]); // cascades sessions, wishlists, tokens
    auth.clearCookie(res, req); invalidate(); return ok();
  }
  return send(res, 404, { error: 'No such endpoint' });
}
async function mergeLocalWishlist(userId, slugs) {
  if (!Array.isArray(slugs) || !slugs.length) return;
  const s = await site(); const valid = slugs.filter((x) => s.games.some((g) => g.slug === x && isLive(g))).slice(0, 50);
  for (const slug of valid) await db.query('insert into wishlists (user_id, slug) values ($1,$2) on conflict do nothing', [userId, slug]);
  invalidate();
}

/* ---------------- admin routes ---------------- */
async function admin(req, res, url, m, seg, ok) {
  const r = `${m} /${seg.slice(1).join('/')}`;
  const qs = url.searchParams;
  const body = () => readJson(req, 512 * 1024);

  if (r === 'GET /overview') {
    const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
    const [users, tickets, apps, dl7, subs, mail] = await Promise.all([
      one("select count(*)::int n, count(*) filter (where created_at > now() - interval '7 days')::int week, count(*) filter (where email_verified_at is not null)::int verified from users"),
      one("select count(*) filter (where status='open')::int open, count(*) filter (where kind='crash' and status='open')::int crashes from tickets"),
      one("select count(*) filter (where status='new')::int n from inbox where kind='application'"),
      one("select count(*)::int n, count(*) filter (where day > current_date - 7)::int week, count(*) filter (where day = current_date)::int today from downloads"),
      one("select count(*) filter (where confirmed_at is not null and unsubscribed_at is null)::int n from subscribers"),
      one("select count(*) filter (where status='held')::int held, count(*) filter (where status='queued')::int queued, count(*) filter (where status='failed')::int failed, count(*) filter (where status='sent')::int sent from mail_outbox"),
    ]);
    return send(res, 200, { users, tickets, apps, downloads7: dl7.week, downloadsAll: dl7.n, downloadsToday: dl7.today, subscribers: subs.n, mail: { ...mail, configured: mailer.configured() } });
  }
  if (r === 'GET /analytics') {
    const to = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('to')) ? qs.get('to') : new Date().toISOString().slice(0, 10);
    const from = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('from')) ? qs.get('from') : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
    const slug = qs.get('game') || null;
    const W = 'day between $1::date and $2::date and ($3::text is null or slug = $3)';
    const P = [from, to, slug];
    const q = async (sql) => (await db.query(sql, P)).rows;
    const [byDay, byPlatform, byGame, byCountry, byVersion, views, uniques, pages] = await Promise.all([
      q(`select to_char(d, 'YYYY-MM-DD') as day, coalesce(x.n,0)::int as n from generate_series($1::date, $2::date, '1 day') d
         left join (select day, count(*) n from downloads where ${W} group by day) x on x.day = d`),
      q(`select platform as k, count(*)::int n from downloads where ${W} group by 1 order by 2 desc`),
      q(`select slug as k, count(*)::int n from downloads where ${W} group by 1 order by 2 desc`),
      q(`select coalesce(country,'Unknown') as k, count(*)::int n from downloads where ${W} group by 1 order by 2 desc limit 15`),
      q(`select slug || ' ' || coalesce(version,'?') as k, count(*)::int n from downloads where ${W} group by 1 order by 2 desc limit 10`),
      db.query(`select to_char(d,'YYYY-MM-DD') as day, coalesce(sum(p.views),0)::int as n from generate_series($1::date,$2::date,'1 day') d left join pageviews p on p.day=d group by d order by d`, [from, to]).then((x) => x.rows),
      db.query(`select to_char(d,'YYYY-MM-DD') as day, count(v.hash)::int as n from generate_series($1::date,$2::date,'1 day') d left join visitors v on v.day=d group by d order by d`, [from, to]).then((x) => x.rows),
      db.query('select path as k, sum(views)::int n from pageviews where day between $1 and $2 group by 1 order by 2 desc limit 10', [from, to]).then((x) => x.rows),
    ]);
    if (qs.get('format') === 'csv') {
      const { rows } = await db.query(`select day, slug, platform, coalesce(version,'') version, coalesce(country,'') country, count(*)::int downloads
        from downloads where ${W} group by 1,2,3,4,5 order by 1,2,3`, P);
      const csv = 'day,game,platform,version,country,downloads\n' + rows.map((x) => [x.day, x.slug, x.platform, x.version, x.country, x.downloads].join(',')).join('\n');
      return send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="chaos-downloads-${from}-to-${to}.csv"` });
    }
    const wishTop = (await db.query(`select slug as k, sum(n)::int n from (select slug, count(*) n from wishlists group by 1 union all select slug, "count" n from anon_wishlists) w group by 1 order by 2 desc limit 10`)).rows;
    return send(res, 200, { wishTop, from, to, game: slug, byDay, byPlatform, byGame, byCountry, byVersion, views, uniques, pages,
      total: byDay.reduce((a, x) => a + x.n, 0) });
  }
  if (r === 'GET /inbox') {
    const { rows } = await db.query('select * from inbox where kind=$1 order by created_at desc limit 200', [qs.get('kind') || 'application']);
    return send(res, 200, rows);
  }
  if (m === 'PATCH' && seg[1] === 'inbox' && seg[2]) {
    const b = await body();
    await db.query('update inbox set status=coalesce($2,status), note=coalesce($3,note) where id=$1', [Number(seg[2]), b.status ? clean(b.status, 30) : null, b.note !== undefined ? clean(b.note, 2000) : null]);
    return ok();
  }
  if (r === 'GET /tickets') {
    const games = req.staff?.admin ? null : (req.staff.collab.games.includes('*') ? null : req.staff.collab.games);
    const { rows } = await db.query(`select t.*, (select json_agg(json_build_object('id',a.id,'mime',a.mime,'name',a.name)) from attachments a where a.ticket_id=t.id) as files
      from tickets t where ($1::text is null or t.kind=$1) and ($2::text[] is null or t.game = any($2)) order by t.created_at desc limit 200`, [qs.get('kind') || null, games && pgArray(games)]);
    return send(res, 200, rows);
  }
  if (m === 'PATCH' && seg[1] === 'tickets' && seg[2]) {
    const b = await body();
    if (!req.staff.admin) { const { rows: [tk] } = await db.query('select game from tickets where id=$1', [seg[2]]); extras.can(req.staff, 'tickets', tk?.game); }
    const { rows: [t] } = await db.query(`update tickets set status=coalesce($2,status), public_note=coalesce($3,public_note), is_public=coalesce($4,is_public),
      title=coalesce($5,title), updated_at=now() where id=$1 returning *`, [seg[2], b.status ? clean(b.status, 20) : null, b.public_note !== undefined ? clean(b.public_note, 2000) : null,
      typeof b.is_public === 'boolean' ? b.is_public : null, b.title !== undefined ? clean(b.title, 140) : null]);
    if (!t) throw bad('No such ticket');
    if (b.notify && t.email) await mailer.queue({ to: t.email, kind: 'ticket', subject: `Update on your report ${t.id}: ${t.status}`,
      intro: [`Your ${t.kind} report is now marked "${t.status}".`, t.public_note || ''].filter(Boolean), button: { label: 'View status', url: `${SITE_URL}/#report` } });
    return ok({ ticket: t });
  }
  if (m === 'GET' && seg[1] === 'attachments' && seg[2]) {
    const { rows: [a] } = await db.query('select mime, name, bytes from attachments where id=$1', [seg[2]]);
    if (!a) return send(res, 404, 'Not found');
    const buf = Buffer.from(String(a.bytes).replace(/^\\x/, ''), 'hex');
    return send(res, 200, buf, { 'Content-Type': a.mime, 'Content-Disposition': `inline; filename="${(a.name || 'attachment').replace(/"/g, '')}"`, 'Content-Security-Policy': "default-src 'none'; img-src 'self'" });
  }
  if (r === 'GET /users') {
    const { rows } = await db.query(`select u.id, u.name, u.email, u.role, u.email_verified_at, u.created_at, u.last_login_at,
      (select count(*)::int from wishlists w where w.user_id=u.id) wishlist from users u order by u.created_at desc`);
    return send(res, 200, rows);
  }
  if (m === 'DELETE' && seg[1] === 'users' && seg[2]) {
    const id = seg[2];
    if (id === req.staff?.user?.id) throw bad('You cannot delete the account you are currently using.');
    let mailStatus = 'held';
    await db.tx(async (q) => {
      await q('select pg_advisory_xact_lock($1)', [741920262]);
      const { rows: [target] } = await q('select id, name, email, role from users where id=$1 for update', [id]);
      if (!target) throw new HttpError(404, 'Account not found.');
      if (target.role === 'admin') throw bad('Administrator accounts must be managed in the Administrators section.');
      mailStatus = mailer.configured() ? 'queued' : 'held';
      await mailer.queue({
        to: target.email,
        kind: 'account-deletion',
        subject: 'Your Chaos Games account has been deleted',
        intro: [
          `Hi ${target.name || 'there'},`,
          'This is to let you know that your Chaos Games account has been deleted by the studio administration team.',
          'Your account can no longer be used to sign in. If you believe this was a mistake, please contact the Chaos Games team through the official website.'
        ],
        outro: ['Thank you for being part of Chaos Games.']
      });
      await q('delete from users where id=$1', [id]);
    });
    return ok({ deleted: true, noticeStatus: mailStatus });
  }
  if (m === 'PATCH' && seg[1] === 'users' && seg[2]) {
    const b = await body(); if (!['player', 'admin', 'collaborator'].includes(b.role)) throw bad('Role must be player, collaborator or admin');
    await db.tx(async (q) => {
      await q('select pg_advisory_xact_lock($1)', [741920262]);
      const { rows: [target] } = await q('select id, role from users where id=$1 for update', [seg[2]]);
      if (!target) throw new HttpError(404, 'Account not found.');
      if (target.role === 'admin' && b.role !== 'admin') {
        if (seg[2] === req.staff?.user?.id) throw bad('You cannot remove your own administrator access here.');
        const { rows: [count] } = await q("select count(*)::int n from users where role='admin'");
        if (count.n <= 1) throw bad('The last administrator cannot be demoted. Add another administrator first.');
      }
      await q('update users set role=$2 where id=$1', [seg[2], b.role]);
    });
    return ok();
  }
  if (r === 'GET /audience') {
    const [subs, alerts, wl] = await Promise.all([
      db.query('select email, confirmed_at, unsubscribed_at, created_at from subscribers order by created_at desc'),
      db.query('select slug, count(*) filter (where confirmed_at is not null)::int confirmed, count(*)::int total, count(*) filter (where notified_at is not null)::int notified from launch_alerts group by slug'),
      db.query("select w.slug, count(*)::int n, count(*) filter (where u.notify_launches and u.email_verified_at is not null)::int reachable from wishlists w join users u on u.id=w.user_id group by w.slug"),
    ]);
    return send(res, 200, { subscribers: subs.rows, alerts: alerts.rows, wishlists: wl.rows });
  }
  if (m === 'POST' && seg[1] === 'launch' && seg[2]) return ok(await notifyLaunch(seg[2]));
  if (r === 'GET /mail') {
    const { rows } = await db.query('select id, to_email, subject, kind, status, attempts, error, created_at, sent_at from mail_outbox order by id desc limit 100');
    // Codes never appear in the admin list, even for a mail that has not been sent yet.
    for (const row of rows) if (row.kind === 'otp' || /^\d{4,8} is /.test(row.subject || '')) row.subject = 'Sign-in code email';
    return send(res, 200, { configured: mailer.configured(), items: rows });
  }
  if (r === 'POST /mail/clear-failed') {
    const { rowCount } = await db.query("delete from mail_outbox where status = 'failed'");
    return ok({ deleted: rowCount });
  }
  if (r === 'POST /mail/release-held') {
    if (!mailer.configured()) throw bad('Configure SMTP first (SMTP_HOST, SMTP_USER, SMTP_PASS).');
    const { rowCount } = await db.query("update mail_outbox set status='queued' where status='held' and kind in ('launch','ticket','campaign','beta','support') ");
    await db.query("update mail_outbox set status='failed', error='expired before SMTP was configured' where status='held'");
    await mailer.flush({ limit: 25 }); return ok({ released: rowCount });
  }
  if (r === 'POST /mail/test') {
    const b = await body(); const to = normEmail(b.to); if (!emailOk(to)) throw bad('Enter a valid email');
    await mailer.queue({ to, kind: 'test', subject: 'Chaos Games test email', intro: ['If you can read this with the logo above, email is working.'], button: { label: 'Open the site', url: SITE_URL } });
    return ok({ configured: mailer.configured() });
  }

  /* content management */
  if (r === 'GET /update-policy') {
    const g = await rawGame(clean(qs.get('slug'), 60)); if (!g) throw bad('Unknown game');
    return ok({ update: g.update || {}, latest: g.currentVersion || null, builds: Object.fromEntries(Object.entries(g.builds || {}).map(([p, b]) => [p, { status: b.status, version: b.version || null }])) });
  }
  if (r === 'POST /update-policy') {
    const b = await body(); extras.can(req.staff, 'builds', b.slug); const g = await rawGame(b.slug); if (!g) throw bad('Unknown game');
    try { g.update = updatePolicy.normalizeUpdate(b.update || {}, g); } catch (error) { throw bad(error.message); }
    if (!Object.keys(g.update).length) delete g.update;
    await putContent('game', g.slug, g); return ok({ update: g.update || {} });
  }
  if (r === 'POST /release') {
    const b = await body(); extras.can(req.staff, 'builds', b.slug); const g = await rawGame(b.slug); if (!g || !clean(b.version)) throw bad('Game and version are required');
    g.versions = g.versions || [];
    // One entry per version: posting the same version again updates it instead of adding a second copy.
    const entry = { version: clean(b.version, 30), date: new Date().toISOString().slice(0, 10), channel: clean(b.channel || 'stable', 20),
      notes: (Array.isArray(b.notes) ? b.notes : String(b.notes || '').split('\n')).map((n) => clean(n, 300)).filter(Boolean) };
    const dup = g.versions.findIndex((v) => v.version === entry.version);
    if (dup >= 0) { g.versions.splice(dup, 1); g.versions = g.versions.filter((v) => v.version !== entry.version); }
    g.versions.unshift(entry);
    if ((b.channel || 'stable') === 'stable') g.currentVersion = clean(b.version, 30);
    await putContent('game', g.slug, g); const discord = isLive(g) ? await extras.onRelease(g, g.versions[0]) : { status: 'skipped', reason: 'game_not_published' }; return ok({ game: g, discord });
  }
  if (m === 'PUT' && seg[1] === 'upload') throw new HttpError(410, 'Build uploads now use Vercel Blob. Refresh the admin page and try again.');
  if (r === 'POST /game') {
    const b = await body(); const slug = slugify(b.slug || b.title); if (!slug) throw bad('A title is required');
    const prev = await rawGame(slug);
    const next = { ...(prev || { versions: [], builds: {}, media: [] }), ...b, slug };
    delete next.wishlists; delete next.downloads;
    if (prev && prev.published !== undefined) next.published = prev.published; else if (prev) delete next.published; else next.published = false; // publishing is a separate, deliberate action
    if (prev?.detailsHistory && next.detailsHistory === undefined) next.detailsHistory = prev.detailsHistory;
    if (prev?.renamedFrom && next.renamedFrom === undefined) next.renamedFrom = prev.renamedFrom;
    for (const md of next.media || []) if (!urlOk(md.src) && !String(md.src || '').startsWith('/')) throw bad('Media sources must be https:// links or /assets/ paths');
    if (next.store !== undefined) { try { next.store = require('./lib/store').normalizeStore(next.store); } catch (error) { throw bad(error.message || 'Invalid store settings.'); } }
    if (next.store?.enabled) {
      if (!require('./lib/integrations').paystackReady()) throw bad('Connect Paystack before enabling paid downloads.');
      if (!process.env.PAID_BLOB_READ_WRITE_TOKEN || !process.env.PAID_BLOB_WEBHOOK_PUBLIC_KEY) throw bad('Connect a Private Blob store using the PAID_BLOB environment prefix before enabling paid downloads.');
      const problem = storeProblem(next.store, next.builds); if (problem) throw bad(problem);
    }
    await putContent('game', slug, next, prev ? null : 99);
    let launch = null;
    let discord = null;
    if (prev && prev.status !== 'released' && next.status === 'released' && b.autoNotify !== false && isLive(next)) { launch = await notifyLaunch(slug); discord = await extras.onLaunch(next); }
    return ok({ game: next, launch, discord });
  }
  if (r === 'POST /game/details') { // fill-the-form save: only the parsed fields are stored, never the pasted text
    if (!req.staff?.admin) throw new HttpError(403, 'Only the studio admin can do that.');
    const b = await body(); const checked = GD.validate(b.details);
    const problems = [...checked.errors, ...GD.saveProblems(checked.value)];
    if (problems.length) throw bad(problems.map((x) => x.message).join(' '));
    const v = checked.value; const prev = await rawGame(v.slug);
    const channel = ['stable', 'beta', 'alpha', 'hotfix'].includes(b.channel) ? b.channel : 'beta';
    const next = GD.applyToGame(prev, v, { channel });
    if (prev) GD.pushHistory(prev, next);
    if (prev && prev.published !== undefined) next.published = prev.published; else if (prev) delete next.published; else next.published = false;
    for (const md of next.media || []) if (!urlOk(md.src) && !String(md.src || '').startsWith('/')) throw bad('Media sources must be https:// links or /assets/ paths');
    await putContent('game', v.slug, next, prev ? null : 99);
    return ok({ game: next, created: !prev, published: isLive(next) });
  }
  let pub;
  if ((pub = /^POST \/game\/([a-z0-9-]+)\/media$/.exec(r))) { // edit cover, trailer and gallery of one game; nothing else is touched
    extras.can(req.staff, 'media', pub[1]);
    const g = await rawGame(pub[1]); if (!g) throw new HttpError(404, 'Unknown game');
    const b = await body(); const okSrc = (v) => urlOk(v) || /^\/[A-Za-z0-9_\-./%]+$/.test(String(v || ''));
    const one = (v, what) => { const t = clean(v, 500); if (!t) return ''; if (!okSrc(t)) throw bad(what + ' must be an https:// link or a path on this site.'); return t; };
    if ('cover' in b) g.cover = one(b.cover, 'Cover image') || undefined;
    if ('trailer' in b) g.trailer = one(b.trailer, 'Trailer') || undefined;
    if (Array.isArray(b.media)) {
      if (b.media.length > 40) throw bad('A game can have at most 40 pictures and videos.');
      g.media = b.media.map((x) => {
        const type = ['image', 'video'].includes(x?.type) ? x.type : 'image'; const src = one(x?.src, 'Each picture or video');
        if (!src) throw bad('Every item needs a link or an uploaded file.');
        return { type, src, caption: clean(x.caption, 140), ...(x.d ? { d: 1 } : {}) };
      });
    }
    await putContent('game', g.slug, g);
    return ok({ game: g });
  }
  if ((pub = /^POST \/game\/([a-z0-9-]+)\/publish$/.exec(r))) {
    if (!req.staff?.admin) throw new HttpError(403, 'Only the studio admin can do that.');
    const g = await rawGame(pub[1]); if (!g) throw new HttpError(404, 'Unknown game');
    const b = await body(); const want = b.published !== false;
    if (want && (!clean(g.title) || !clean(g.description || g.longDescription))) throw bad('Add a title and a description before publishing.');
    const wasLive = isLive(g);
    g.published = want; if (want) g.publishedAt = new Date().toISOString();
    await putContent('game', g.slug, g);
    // A game that goes public already marked Out now is a launch: tell the people waiting and the Discord channel, once.
    let launch = null; let discord = null;
    if (want && !wasLive && g.status === 'released' && b.announce !== false) { launch = await notifyLaunch(g.slug); discord = await extras.onLaunch(g); }
    return ok({ published: want, launch, discord });
  }
  if (m === 'DELETE' && seg[1] === 'game' && seg[2]) { // removes the game and everything attached to it (see lib/game-tools.js)
    if (!req.staff?.admin) throw new HttpError(403, 'Only the studio admin can do that.');
    const removed = await extras.deleteGame(seg[2]);
    await SEO.indexNow(SITE_URL, ['/games/' + seg[2], '/']);
    return ok(removed);
  }
  if (r === 'POST /role') { const b = await body(); const id = slugify(b.id || b.title); await putContent('role', id, { open: true, skills: [], ...b, id }); return ok(); }
  if (m === 'DELETE' && seg[1] === 'role' && seg[2]) { await db.query("delete from content where kind='role' and id=$1", [seg[2]]); invalidate(); return ok(); }
  if (r === 'POST /post') {
    const b = await body(); extras.can(req.staff, 'devlog', b.game); if (!clean(b.title) || !clean(b.body)) throw bad('Title and body are required');
    const id = b.id ? slugify(b.id) : slugify(b.title).slice(0, 60) || token(6);
    const allPosts = (await site()).posts;
    const previousPost = allPosts.find((x) => x.id === id);
    const isNew = !previousPost;
    const baseSlug = slugify(b.slug || b.title).slice(0, 60) || token(6);
    let slug = previousPost?.slug || baseSlug;
    if (!previousPost) {
      let suffix = 2;
      while (allPosts.some((x) => x.slug === slug)) slug = baseSlug.slice(0, 54) + '-' + suffix++;
    }
    const post = { id, slug, date: b.date || new Date().toISOString().slice(0, 10), title: clean(b.title, 160), tag: clean(b.tag, 30),
      game: clean(b.game, 80), body: clean(b.body, 20000), author: clean(b.author || req.staff?.user?.name || 'Gad Ackah', 80), cover: clean(b.cover, 300),
      createdByUserId: previousPost?.createdByUserId || req.staff?.user?.id || null };
    await putContent('post', id, post);
    const discord = isNew ? await extras.onPost(post) : { status: 'skipped', reason: 'existing_post_updated' };
    return ok({ id, slug, discord });
  }
  if (m === 'DELETE' && seg[1] === 'post' && seg[2]) { await db.query("delete from content where kind='post' and id=$1", [seg[2]]); invalidate(); return ok(); }
  if (r === 'POST /studio') { const b = await body(); const s = await site(); await putContent('studio', 'main', { ...s.studio, ...b }); return ok(); }
  if (r === 'GET /export') {
    const { rows } = await db.query('select kind, id, data from content order by kind, sort');
    return send(res, 200, rows, { 'Content-Disposition': 'attachment; filename="chaos-content-backup.json"' });
  }
  return send(res, 404, { error: 'No such admin endpoint' });
}

/* ---------------- email link landings (GET, render small pages) ---------------- */
function notice(res, title, msg, link = { href: '/', label: 'Back to Chaos Games' }, status = 200) {
  res.writeHead(status, { ...SEC_HEADERS, 'Content-Type': MIME['.html'] });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Chaos Games</title><link rel="stylesheet" href="/css/style.css"></head>
<body class="notice-page"><main class="notice"><a href="/"><img src="/assets/logo-full.png" alt="Chaos Games" class="notice__logo"></a><h1>${esc(title)}</h1><p>${esc(msg)}</p><a class="btn btn--ink" href="${esc(link.href)}">${esc(link.label)}</a></main></body></html>`);
  return true;
}
async function landings(req, res, url) {
  const p = url.pathname; const t = url.searchParams.get('token');
  if (await extras.page(req, res, url)) return true;
  if (p === '/verify-email') {
    const row = await auth.useToken(t, 'verify');
    if (!row) return notice(res, 'Link expired', 'This verification link is invalid or was already used. Sign in and request a new one from your account page.', { href: '/account', label: 'Go to my account' }, 400);
    await db.query('update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1', [row.user_id]);
    await extras.onVerified(row.user_id);
    res.writeHead(302, { Location: '/account?verified=1' }); res.end(); return true;
  }
  if (p === '/confirm-alert') {
    const { rows: [a] } = await db.query('update launch_alerts set confirmed_at = coalesce(confirmed_at, now()) where token = $1 returning slug', [String(t || '').slice(0, 64)]);
    if (!a) return notice(res, 'Link not found', 'This confirmation link is invalid.', undefined, 400), true;
    const g = await findGame(a.slug);
    return notice(res, "You're on the list", `We'll email you once when ${g?.title || 'the game'} launches.`, { href: `/games/${a.slug}`, label: `Back to ${g?.title || 'the game'}` }), true;
  }
  if (p === '/confirm-news') {
    const { rowCount } = await db.query('update subscribers set confirmed_at = coalesce(confirmed_at, now()), unsubscribed_at = null where token = $1', [String(t || '').slice(0, 64)]);
    return notice(res, rowCount ? 'Subscription confirmed' : 'Link not found', rowCount ? "You'll get new games, updates and devlogs from Chaos Games." : 'This link is invalid.'), true;
  }
  if (p === '/unsubscribe') {
    const k = url.searchParams.get('k'); const id = url.searchParams.get('id') || ''; const s = url.searchParams.get('s') || '';
    await salt();
    if (sha256(`${k}:${id}:${SALT}`).slice(0, 32) !== s) return notice(res, 'Link not valid', 'This unsubscribe link is incomplete. Manage email settings from your account page.', { href: '/account', label: 'Email settings' }, 400), true;
    if (k === 'launches') await db.query('update users set notify_launches=false where id=$1', [id]);
    else if (k === 'news') await db.query('update subscribers set unsubscribed_at=now() where token=$1', [id]);
    else if (k === 'alert') await db.query('delete from launch_alerts where token=$1', [id]);
    else if (k === 'usernews') await db.query('update users set newsletter=false where id=$1', [id]);
    else if (k === 'updates') await db.query('update users set notify_updates=false where id=$1', [id]);
    if (req.method === 'POST') return send(res, 200, 'Unsubscribed'), true; // RFC 8058 one-click
    return notice(res, 'You are unsubscribed', "You won't get these emails any more. You can turn them back on from your account settings.", { href: '/account', label: 'Email settings' }), true;
  }
  return false;
}

/* =====================================================================
   HTTP server
   ===================================================================== */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (await landings(req, res, url)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    send(res, status, { error: status >= 500 ? 'Something went wrong on our side. Please try again.' : e.message, ...(e.extra || {}) });
  }
});

extras = createExtras({ db, auth, mailer, site, rawGame, putContent, findGame, invalidate, isAdmin, rate, salt: async () => { await salt(); return SALT; },
  unsubLink: (k, id) => unsubLink(k, id), serveBuild, SITE_URL, PUBLIC, PLATFORMS });

// Initialize lazily: static pages and assets must remain available while Neon
// wakes up or is temporarily unreachable. Failed initialization can retry later.
let ready = null;
function ensureReady() {
  if (!ready) {
    ready = init().then(() => extras.init()).then(removePlaceholderGames).then(salt).catch((e) => {
      console.error('[chaos-games startup]', e && e.stack || e);
      ready = null;
      throw e;
    });
  }
  return ready;
}
function requestNeedsDatabase(req) {
  const pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  return pathname.startsWith('/api/') || pathname === '/' || pathname === '/index.html' ||
    pathname === '/sitemap.xml' || pathname === '/feed.xml' || pathname === '/press/kit.zip' ||
    /^\/(?:games|devlog)\//.test(pathname) ||
    ['/verify-email', '/confirm-alert', '/confirm-news', '/unsubscribe'].includes(pathname);
}
function logStartup() {
  console.log('\n  CHAOS GAMES  —  Dream / Create / Play');
  console.log(`  Site:     ${SITE_URL}`);
  console.log(`  Admin:    ${SITE_URL}/admin`);
  console.log(`  Database: ${db.cfg.host}/${db.cfg.database}`);
  console.log(`  Email:    ${mailer.configured() ? 'SMTP ' + process.env.SMTP_HOST : 'not configured (emails are held; links print here)'}`);
  if (!ADMIN_KEY) console.log('  Admin account: the first successful signup is promoted automatically.');
}
async function handler(req, res) {
  try {
    if (requestNeedsDatabase(req)) await ensureReady();
    server.emit('request', req, res);
  }
  catch (e) {
    if (!res.headersSent) send(res, 503, { error: 'Chaos Games is temporarily unavailable. Please try again shortly.' });
  }
}
module.exports = handler;
if (!process.env.VERCEL) {
  ensureReady().then(() => { logStartup(); server.listen(PORT); }).catch(() => { process.exitCode = 1; });
}

/* tiny .env loader (no dotenv package needed) */
function loadEnv(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const mm = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); if (!mm || process.env[mm[1]] !== undefined) continue;
      process.env[mm[1]] = mm[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* no .env */ }
}