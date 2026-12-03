/**
 * Chaos Games — website server
 * Zero dependencies: runs on plain Node 18+ (works in Termux too).
 *
 *   node server.js                 -> http://localhost:3000
 *   PORT=8080 ADMIN_KEY=secret node server.js
 */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { createFeatures } = require('./features');
const { URL } = require('url');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SEED_FILE = path.join(DATA_DIR, 'seed.json');
const BUILDS = path.join(ROOT, 'builds');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || (process.env.VERCEL ? '' : 'change-me-now');
const SERVERLESS = Boolean(process.env.VERCEL);
const DATABASE_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
let sql;
let dbRevision = 0;
let dbReady;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB per build

const PLATFORMS = ['windows', 'android', 'linux', 'macos', 'web'];

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
};

/* ---------------- tiny JSON database ---------------- */
let db;
const SEED_DATA = require('./data/seed.json');
const COLLECTIONS = ['applications','bugs','messages','subscribers','wishlistEmails','users','sessions','notificationQueue','downloadEvents','staff','staffSessions','otpCodes','comments','scores','roadmap','betaApplications','media','newsletterLogs','mailDrafts','teamMembers'];

function normalizeDb(data) {
  for (const key of COLLECTIONS) data[key] = data[key] || [];
  return data;
}

function loadLocalDb() {
  const source = fs.existsSync(DB_FILE) ? DB_FILE : null;
  db = normalizeDb(source
    ? JSON.parse(fs.readFileSync(source, 'utf8'))
    : JSON.parse(JSON.stringify(SEED_DATA)));
}

async function loadDb() {
  if (!DATABASE_URL) {
    if (SERVERLESS) throw Object.assign(new Error('DATABASE_URL is not configured'), { status: 503 });
    return;
  }
  if (!sql) {
    const { neon } = require('@neondatabase/serverless');
    sql = neon(DATABASE_URL);
  }
  if (!dbReady) {
    dbReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS chaos_games_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        revision BIGINT NOT NULL DEFAULT 1,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await sql`INSERT INTO chaos_games_state (id, revision, data)
        VALUES (1, 1, ${JSON.stringify(SEED_DATA)}::jsonb)
        ON CONFLICT (id) DO NOTHING`;
    })();
  }
  await dbReady;
  const rows = await sql`SELECT revision, data FROM chaos_games_state WHERE id = 1`;
  if (!rows.length) throw new Error('Chaos Games database state row is missing');
  dbRevision = Number(rows[0].revision);
  db = normalizeDb(rows[0].data);
}

async function save() {
  if (DATABASE_URL) {
    const rows = await sql`UPDATE chaos_games_state
      SET data = ${JSON.stringify(db)}::jsonb,
          revision = revision + 1,
          updated_at = NOW()
      WHERE id = 1 AND revision = ${dbRevision}
      RETURNING revision`;
    if (!rows.length) {
      throw Object.assign(
        new Error('Another request changed the database. Reload and try again.'),
        { status: 409 }
      );
    }
    dbRevision = Number(rows[0].revision);
    return;
  }

  const tmp = DB_FILE + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(db, null, 2));
  await fsp.rename(tmp, DB_FILE);
  await exportPublic();
}
/** Public snapshot so the front-end still works on static hosting (GitHub Pages, Netlify…) */
function publicData() {
  const { studio, games, roles, posts, faq } = db;
  return { studio, games, roles, posts, faq, generatedAt: new Date().toISOString() };
}
async function exportPublic() {
  await fsp.mkdir(path.join(PUBLIC, 'data'), { recursive: true });
  await fsp.writeFile(path.join(PUBLIC, 'data', 'site.json'), JSON.stringify(publicData(), null, 2));
}

/* ---------------- helpers ---------------- */
const id = () => crypto.randomBytes(6).toString('hex');
const now = () => new Date().toISOString();
const emailOk = (e) => typeof e === 'string' && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);
const clean = (s, max = 2000) => String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, max);
const urlOk = (u) => !u || /^https?:\/\/\S{3,300}$/i.test(u);
const slugify = (s) => clean(s, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const safeName = (s) => clean(s, 120).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readJson(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Payload too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const ipOf = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

/* simple per-IP rate limiter for public POSTs */
const hits = new Map();
function limited(req, max = 12, windowMs = 60_000) {
  const key = ipOf(req); const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  arr.push(t); hits.set(key, arr);
  return arr.length > max;
}
setInterval(() => hits.clear(), 10 * 60_000).unref();

function isAdmin(req) {
  if (!ADMIN_KEY) return false;
  const k = req.headers['x-admin-key'] || '';
  const a = Buffer.from(String(k)); const b = Buffer.from(ADMIN_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const findGame = (slug) => db.games.find((g) => g.slug === slug);

function cookieValue(req, name) {
  const raw = String(req.headers.cookie || '');
  const item = raw.split(';').map((x) => x.trim()).find((x) => x.startsWith(name + '='));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : '';
}
function sessionUser(req) {
  const token = cookieValue(req, 'cg_session');
  if (!token) return null;
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const session = db.sessions.find((s) => s.tokenHash === digest && new Date(s.expiresAt) > new Date());
  if (!session) return null;
  return db.users.find((u) => u.id === session.userId) || null;
}
function setSessionCookie(res, token, maxAge = 60 * 60 * 24 * 30) {
  const secure = SERVERLESS ? '; Secure' : '';
  res.setHeader('Set-Cookie', `cg_session=${encodeURIComponent(token)}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${maxAge}`);
}
function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt) > new Date());
  db.sessions.push({ id: id(), userId: user.id, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), createdAt: now(), expiresAt: new Date(Date.now() + 30 * 864e5).toISOString() });
  return token;
}
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, emailVerified: Boolean(user.emailVerified), notifyLaunch: user.notifyLaunch !== false, wishlistSlugs: user.wishlistSlugs || [], createdAt: user.createdAt || null, lastLoginAt: user.lastLoginAt || null, passwordChangedAt: user.passwordChangedAt || null };
}
function passwordHash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}
function queueLaunchNotifications(game, version) {\n  if (process.env.DISCORD_WEBHOOK_URL) fetch(process.env.DISCORD_WEBHOOK_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:'Chaos Games release: '+game.title+' '+version})}).catch(()=>{});
  const recipients = new Set();
  for (const item of db.wishlistEmails) if (item.slug === game.slug) recipients.add(String(item.email).toLowerCase());
  for (const user of db.users) if (user.notifyLaunch !== false && (user.wishlistSlugs || []).includes(game.slug)) recipients.add(String(user.email).toLowerCase());
  for (const email of recipients) {
    const exists = db.notificationQueue.some((n) => n.slug === game.slug && n.version === version && n.email === email);
    if (!exists) db.notificationQueue.unshift({ id: id(), type: 'game-launch', slug: game.slug, gameTitle: game.title, version, email, status: 'pending', createdAt: now(), sentAt: null });
  }
}
async function recordDownload(game, platform, req) {
  game.downloads = (game.downloads || 0) + 1;
  const build = game.builds?.[platform];
  if (build) build.downloads = (build.downloads || 0) + 1;
  db.downloadEvents.unshift({ id: id(), slug: game.slug, platform, country: clean(req?.headers?.['x-vercel-ip-country'] || 'unknown', 8), at: now() });
  if (db.downloadEvents.length > 10000) db.downloadEvents.length = 10000;
  await save();
}


/* ---------------- static files ---------------- */
async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden');
  try {
    const st = await fsp.stat(file);
    if (st.isDirectory()) return serveStatic(req, res, rel + '/');
    const ext = path.extname(file).toLowerCase();
    const longCache = rel.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': longCache ? 'public, max-age=604800' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  } catch {
    // SPA fallback for pretty URLs like /games/skyline-rush
    if (!path.extname(rel)) return serveStatic(req, res, '/index.html');
    send(res, 404, 'Not found');
  }
}

/* ---------------- downloads (with resume support) ---------------- */
async function serveBuild(req, res, slug, platform) {
  const game = findGame(slug);
  const build = game?.builds?.[platform];
  if (!build) return send(res, 404, { error: 'No build for this platform' });
  if (build.url) { // external host (itch.io, Play Store, GitHub releases…)
    await recordDownload(game, platform, req);
    res.writeHead(302, { Location: build.url }); return res.end();
  }
  if (!build.file) return send(res, 404, { error: 'Build not uploaded yet' });
  const file = path.normalize(path.join(BUILDS, build.file));
  if (!file.startsWith(BUILDS)) return send(res, 403, { error: 'Forbidden' });
  let st; try { st = await fsp.stat(file); } catch { return send(res, 404, { error: 'Build file missing on server' }); }

  const headers = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${path.basename(file)}"`,
    'Accept-Ranges': 'bytes',
  };
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range) {
    const start = range[1] ? +range[1] : 0;
    const end = range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  await recordDownload(game, platform);
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  fs.createReadStream(file).pipe(res);
}

/* admin: stream an uploaded build straight to disk while hashing it */
async function uploadBuild(req, res, q) {
  if (SERVERLESS) return send(res, 501, { error: 'Build uploads need durable object storage; use an external release URL for now.' });
  const game = findGame(q.get('slug'));
  const platform = q.get('platform');
  const version = clean(q.get('version'), 30);
  const filename = safeName(q.get('filename'));
  if (!game || !PLATFORMS.includes(platform) || !/^[0-9A-Za-z.\-+]{1,30}$/.test(version) || !filename)
    return send(res, 400, { error: 'Need valid slug, platform, version and filename' });
  const dir = path.join(BUILDS, game.slug, version);
  await fsp.mkdir(dir, { recursive: true });
  const dest = path.join(dir, filename);
  const hash = crypto.createHash('sha256');
  let size = 0;
  const out = fs.createWriteStream(dest);
  req.on('data', (c) => {
    size += c.length; hash.update(c);
    if (size > MAX_UPLOAD) { req.destroy(); out.destroy(); fsp.unlink(dest).catch(() => {}); }
  });
  req.pipe(out);
  out.on('finish', async () => {
    game.builds = game.builds || {};
    game.builds[platform] = {
      ...(game.builds[platform] || {}),
      status: 'available', version, file: path.relative(BUILDS, dest).split(path.sep).join('/'),
      filename, size, sha256: hash.digest('hex'), uploadedAt: now(), url: undefined,
    };
    await save();
    send(res, 200, { ok: true, build: game.builds[platform] });
  });
  out.on('error', (e) => send(res, 500, { error: e.message }));
}

/* ---------------- API router ---------------- */
const featureRoutes = createFeatures({getDb:()=>db,save,send:(...args)=>{send(...args);return true;},readJson,clean,emailOk,id,now,sessionUser,createSession,setSessionCookie,isAdmin,SERVERLESS,limited,ipOf});
async function api(req, res, url) {
  if (await featureRoutes.handle(req,res,url)) return;
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const seg = p.split('/').slice(2); // after /api

  // ---- public reads
  if (m === 'GET' && p === '/api/site') return send(res, 200, publicData());
  if (m === 'GET' && p === '/api/games') return send(res, 200, db.games);
  if (m === 'GET' && seg[0] === 'games' && seg[1]) {
    const g = findGame(seg[1]); return g ? send(res, 200, g) : send(res, 404, { error: 'Unknown game' });
  }
  if (m === 'GET' && seg[0] === 'download' && seg[1] && seg[2]) return serveBuild(req, res, seg[1], seg[2]);
  if (m === 'GET' && p === '/api/stats') {
    return send(res, 200, {
      games: db.games.length,
      released: db.games.filter((g) => g.status === 'released' || g.status === 'early-access').length,
      downloads: db.games.reduce((a, g) => a + (g.downloads || 0), 0),
      wishlists: db.games.reduce((a, g) => a + (g.wishlists || 0), 0),
      openRoles: db.roles.filter((r) => r.open).length,
    });
  }
  /* update checker for in-game "new version available" popups:
     GET /api/latest/skyline-rush?platform=android&current=1.0.0  */
  if (m === 'GET' && seg[0] === 'latest' && seg[1]) {
    const g = findGame(seg[1]); if (!g) return send(res, 404, { error: 'Unknown game' });
    const plat = url.searchParams.get('platform'); const cur = url.searchParams.get('current');
    const b = plat ? g.builds?.[plat] : null;
    const latest = b?.version || g.currentVersion;
    return send(res, 200, {
      game: g.slug, latest, current: cur || null,
      updateAvailable: cur ? cmpVer(latest, cur) > 0 : null,
      download: b && b.status === 'available' ? `/api/download/${g.slug}/${plat}` : null,
      notes: g.versions?.[0]?.notes || [],
    });
  }


  // ---- player accounts (passwords are scrypt-hashed; sessions are HttpOnly cookies)
  if (m === 'GET' && p === '/api/auth/me') {
    const user = sessionUser(req);
    return send(res, 200, { user: user ? publicUser(user) : null });
  }
  if (m === 'POST' && ['auth/register', 'auth/login', 'auth/logout'].includes(seg.join('/'))) {
    if (limited(req, 8, 60_000)) return send(res, 429, { error: 'Too many account requests. Try again shortly.' });
    const b = await readJson(req);
    if (seg.join('/') === 'auth/logout') {
      const token = cookieValue(req, 'cg_session');
      const digest = token ? crypto.createHash('sha256').update(token).digest('hex') : '';
      db.sessions = db.sessions.filter((s) => s.tokenHash !== digest);
      await save(); setSessionCookie(res, '', 0); return send(res, 200, { ok: true });
    }
    if (seg.join('/') === 'auth/register') {
      const name = clean(b.name, 80), email = clean(b.email, 254).toLowerCase(), password = String(b.password || '');
      if (name.length < 2 || !emailOk(email) || password.length < 10 || password.length > 200)
        return send(res, 400, { error: 'Enter your name, a valid email and a password of at least 10 characters.' });
      if (db.users.some((u) => u.email === email)) return send(res, 409, { error: 'An account with that email already exists. Sign in instead.' });
      const credentials = passwordHash(password);
      const user = { id: id(), name, email, passwordSalt: credentials.salt, passwordHash: credentials.hash, createdAt: now(), lastLoginAt: now(), emailVerified: false, notifyLaunch: true, wishlistSlugs: [] };
      db.users.push(user);
      const token = createSession(user); await save(); setSessionCookie(res, token);
      return send(res, 201, { ok: true, user: publicUser(user), emailSetupPending: true });
    }
    const email = clean(b.email, 254).toLowerCase(), password = String(b.password || '');
    const user = db.users.find((u) => u.email === email);
    const supplied = crypto.scryptSync(password.slice(0, 200), user?.passwordSalt || 'chaos-games-login-salt', 64);
    const expected = user ? Buffer.from(user.passwordHash, 'hex') : Buffer.alloc(64);
    if (!user || expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied))
      return send(res, 401, { error: 'Email or password is incorrect.' });
    user.lastLoginAt = now();
    const token = createSession(user); await save(); setSessionCookie(res, token);
    return send(res, 200, { ok: true, user: publicUser(user) });
  }
  if (m === 'POST' && p === '/api/account/wishlist') {
    const user = sessionUser(req); if (!user) return send(res, 401, { error: 'Sign in to sync your wishlist.' });
    const b = await readJson(req);
    const slugs = Array.isArray(b.slugs) ? b.slugs : [b.slug];
    for (const slug of slugs) {
      const game = findGame(slug); if (!game) continue;
      const current = new Set(user.wishlistSlugs || []);
      if (b.remove) {
        if (current.delete(slug)) game.wishlists = Math.max(0, (game.wishlists || 0) - 1);
      } else if (!current.has(slug)) {
        current.add(slug); if (!b.preserveCounts) game.wishlists = (game.wishlists || 0) + 1;
      }
      user.wishlistSlugs = [...current];
    }
    await save(); return send(res, 200, { ok: true, wishlistSlugs: user.wishlistSlugs || [] });
  }
  if (m === 'PATCH' && p === '/api/account/preferences') {
    const user = sessionUser(req); if (!user) return send(res, 401, { error: 'Sign in first.' });
    const b = await readJson(req); if (typeof b.notifyLaunch === 'boolean') user.notifyLaunch = b.notifyLaunch;
    await save(); return send(res, 200, { ok: true, user: publicUser(user) });
  }
  if (m === 'POST' && p === '/api/account/password') {
    if (limited(req, 5, 60_000)) return send(res, 429, { error: 'Too many security changes. Try again shortly.' });
    const user = sessionUser(req); if (!user) return send(res, 401, { error: 'Sign in first.' });
    const b = await readJson(req), current = String(b.currentPassword || ''), next = String(b.newPassword || '');
    const supplied = crypto.scryptSync(current.slice(0, 200), user.passwordSalt, 64);
    const expected = Buffer.from(user.passwordHash, 'hex');
    if (!current || expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied))
      return send(res, 401, { error: 'Your current password is incorrect.' });
    if (next.length < 10 || next.length > 200) return send(res, 400, { error: 'Your new password must be between 10 and 200 characters.' });
    if (next === current) return send(res, 400, { error: 'Choose a password different from your current one.' });
    const credentials = passwordHash(next);
    user.passwordSalt = credentials.salt; user.passwordHash = credentials.hash; user.passwordChangedAt = now();
    const token = cookieValue(req, 'cg_session');
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    db.sessions = db.sessions.filter((session) => session.userId !== user.id || session.tokenHash === digest);
    await save();
    return send(res, 200, { ok: true, user: publicUser(user), otherSessionsRevoked: true });
  }
  if (m === 'POST' && p === '/api/account/sessions/revoke-others') {
    const user = sessionUser(req); if (!user) return send(res, 401, { error: 'Sign in first.' });
    const token = cookieValue(req, 'cg_session');
    const digest = crypto.createHash('sha256').update(token).digest('hex');
    const before = db.sessions.length;
    db.sessions = db.sessions.filter((session) => session.userId !== user.id || session.tokenHash === digest);
    await save();
    return send(res, 200, { ok: true, revoked: before - db.sessions.length });
  }
  if (m === 'POST' && p === '/api/notifications/subscribe') {
    if (limited(req, 8, 60_000)) return send(res, 429, { error: 'Too many requests. Try again shortly.' });
    const b = await readJson(req), email = clean(b.email, 254).toLowerCase();
    if (!emailOk(email) || !Array.isArray(b.slugs) || !b.slugs.length) return send(res, 400, { error: 'Enter a valid email and choose at least one game.' });
    for (const slug of b.slugs) {
      const game = findGame(slug); if (!game) continue;
      if (!db.wishlistEmails.some((w) => w.email.toLowerCase() === email && w.slug === slug))
        db.wishlistEmails.push({ slug, email, at: now() });
    }
    await save(); return send(res, 200, { ok: true, queued: false, message: 'Saved. Launch emails will be enabled when studio email delivery is configured.' });
  }

  // ---- public writes
  if (m === 'POST' && ['wishlist', 'newsletter', 'apply', 'bug', 'contact'].includes(seg[0])) {
    if (limited(req)) return send(res, 429, { error: 'Too many requests — try again in a minute.' });
    const b = await readJson(req);
    if (b.website) return send(res, 200, { ok: true }); // honeypot field: bots fill it, humans never see it

    if (seg[0] === 'wishlist') {
      const g = findGame(b.slug); if (!g) return send(res, 404, { error: 'Unknown game' });
      const user = sessionUser(req);
      if (user) {
        const current = new Set(user.wishlistSlugs || []);
        if (b.remove) { if (current.delete(g.slug)) g.wishlists = Math.max(0, (g.wishlists || 0) - 1); }
        else if (!current.has(g.slug)) { current.add(g.slug); g.wishlists = (g.wishlists || 0) + 1; }
        user.wishlistSlugs = [...current];
      } else {
        const delta = b.remove ? -1 : 1;
        g.wishlists = Math.max(0, (g.wishlists || 0) + delta);
      }
      if (b.email && emailOk(b.email) && !db.wishlistEmails.some((w) => w.email.toLowerCase() === b.email.toLowerCase() && w.slug === g.slug))
        db.wishlistEmails.push({ slug: g.slug, email: clean(b.email, 254), at: now() });
      await save(); return send(res, 200, { ok: true, wishlists: g.wishlists });
    }
    if (seg[0] === 'newsletter') {
      if (!emailOk(b.email)) return send(res, 400, { error: 'Please enter a valid email.' });
      if (!db.subscribers.some((s) => s.email === b.email)) db.subscribers.push({ email: clean(b.email, 254), at: now() });
      await save(); return send(res, 200, { ok: true });
    }
    if (seg[0] === 'apply') {
      const role = db.roles.find((r) => r.id === b.role);
      if (!clean(b.name) || !emailOk(b.email) || !role) return send(res, 400, { error: 'Name, valid email and a role are required.' });
      if (!urlOk(b.portfolio)) return send(res, 400, { error: 'Portfolio must be a full https:// link.' });
      db.applications.unshift({
        id: id(), at: now(), status: 'new', role: role.id, roleTitle: role.title,
        name: clean(b.name, 120), email: clean(b.email, 254), portfolio: clean(b.portfolio, 300),
        location: clean(b.location, 120), availability: clean(b.availability, 60),
        tools: clean(b.tools, 400), message: clean(b.message, 3000),
      });
      await save(); return send(res, 200, { ok: true });
    }
    if (seg[0] === 'bug') {
      if (!clean(b.description) || !findGame(b.game)) return send(res, 400, { error: 'Pick a game and describe the bug.' });
      db.bugs.unshift({
        id: id(), at: now(), status: 'open', game: b.game, platform: clean(b.platform, 30),
        version: clean(b.version, 30), severity: clean(b.severity, 20), device: clean(b.device, 200),
        description: clean(b.description, 4000), email: emailOk(b.email) ? b.email : '',
      });
      await save(); return send(res, 200, { ok: true, ticket: db.bugs[0].id });
    }
    if (seg[0] === 'contact') {
      if (!clean(b.name) || !emailOk(b.email) || !clean(b.message)) return send(res, 400, { error: 'All fields are required.' });
      db.messages.unshift({ id: id(), at: now(), topic: clean(b.topic, 40), name: clean(b.name, 120), email: b.email, message: clean(b.message, 4000) });
      await save(); return send(res, 200, { ok: true });
    }
  }

  // ---- admin
  if (seg[0] === 'admin') {
    if (!isAdmin(req)) return send(res, 401, { error: 'Wrong admin key' });
    if (m === 'GET' && seg[1] === 'analytics') {
      const days = Math.max(7, Math.min(365, Number(url.searchParams.get('days')) || 30));
      const since = Date.now() - days * 864e5;
      const events = db.downloadEvents.filter((e) => new Date(e.at).getTime() >= since);
      const daily = {};
      const byGame = {}, byPlatform = {}, byCountry = {};
      for (const e of events) {
        const day = e.at.slice(0, 10); daily[day] = (daily[day] || 0) + 1;
        byGame[e.slug] = (byGame[e.slug] || 0) + 1; byPlatform[e.platform] = (byPlatform[e.platform] || 0) + 1; byCountry[e.country || 'unknown'] = (byCountry[e.country || 'unknown'] || 0) + 1;
      }
      return send(res, 200, { generatedAt: now(), days, total: events.length, daily, byGame, byPlatform, byCountry, games: db.games.map((g) => ({ slug:g.slug, title:g.title, downloads:g.downloads || 0, wishlists:g.wishlists || 0, platforms:Object.entries(g.builds || {}).map(([platform,b]) => ({ platform, downloads:b.downloads || 0, status:b.status || 'planned' })) })) });
    }
    if (m === 'GET' && seg[1] === 'notifications') {
      return send(res, 200, { queue: db.notificationQueue.slice(0, 500), pending: db.notificationQueue.filter((n) => n.status === 'pending').length });
    }
    if (m === 'GET' && seg[1] === 'inbox') {
      const { applications, bugs, messages, subscribers, wishlistEmails, notificationQueue } = db;
      return send(res, 200, { applications, bugs, messages, subscribers, wishlistEmails, notificationQueue });
    }
    if (m === 'PUT' && seg[1] === 'upload') return uploadBuild(req, res, url.searchParams);
    if (m === 'POST' && seg[1] === 'release') { // new version + changelog
      const b = await readJson(req); const g = findGame(b.slug);
      if (!g || !clean(b.version)) return send(res, 400, { error: 'slug and version required' });
      g.versions = g.versions || [];
      g.versions.unshift({ version: clean(b.version, 30), date: now().slice(0, 10), channel: clean(b.channel || 'stable', 20),
        notes: (Array.isArray(b.notes) ? b.notes : String(b.notes || '').split('\n')).map((n) => clean(n, 300)).filter(Boolean) });
      g.currentVersion = clean(b.version, 30); g.updatedAt = now();
      if (g.status === 'released' || g.status === 'early-access') queueLaunchNotifications(g, g.currentVersion);
      await save(); return send(res, 200, { ok: true, game: g });
    }
    if (m === 'POST' && seg[1] === 'game') { // create or update a game (whole object)
      const b = await readJson(req, 256 * 1024);
      const slug = slugify(b.slug || b.title); if (!slug) return send(res, 400, { error: 'title required' });
      const i = db.games.findIndex((g) => g.slug === slug);
      const previous = i >= 0 ? db.games[i] : null;
      const merged = { ...(previous || { wishlists: 0, downloads: 0, versions: [], builds: {} }), ...b, slug };
      if (i >= 0) db.games[i] = merged; else db.games.push(merged);
      if ((!previous || !['released','early-access'].includes(previous.status)) && ['released','early-access'].includes(merged.status)) queueLaunchNotifications(merged, merged.currentVersion || 'launch');
      await save(); return send(res, 200, { ok: true, game: merged });
    }
    if (m === 'DELETE' && seg[1] === 'game' && seg[2]) {
      db.games = db.games.filter((g) => g.slug !== seg[2]); await save(); return send(res, 200, { ok: true });
    }
    if (m === 'POST' && seg[1] === 'role') {
      const b = await readJson(req); const rid = slugify(b.id || b.title);
      const i = db.roles.findIndex((r) => r.id === rid);
      const role = { ...(i >= 0 ? db.roles[i] : { open: true }), ...b, id: rid };
      if (i >= 0) db.roles[i] = role; else db.roles.push(role);
      await save(); return send(res, 200, { ok: true, role });
    }
    if (m === 'POST' && seg[1] === 'post') {
      const b = await readJson(req, 128 * 1024);
      db.posts.unshift({ id: id(), date: now().slice(0, 10), title: clean(b.title, 160), tag: clean(b.tag, 30), game: clean(b.game, 80), body: clean(b.body, 8000) });
      await save(); return send(res, 200, { ok: true });
    }
    if (m === 'PATCH' && ['applications', 'bugs'].includes(seg[1]) && seg[2]) {
      const b = await readJson(req); const item = db[seg[1]].find((x) => x.id === seg[2]);
      if (!item) return send(res, 404, { error: 'Not found' });
      item.status = clean(b.status, 30); item.note = clean(b.note ?? item.note, 1000); await save();
      return send(res, 200, { ok: true, item });
    }
    if (m === 'GET' && seg[1] === 'export') { const backup = { ...db, users: db.users.map(publicUser), sessions: [] }; return send(res, 200, backup, { 'Content-Disposition': 'attachment; filename="chaos-db-backup.json"' }); }
  }
  return send(res, 404, { error: 'No such endpoint' });
}

function cmpVer(a = '0', b = '0') {
  const pa = String(a).split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

/* ---------------- boot ---------------- */
if (!SERVERLESS) {
  loadLocalDb();
  fs.mkdirSync(BUILDS, { recursive: true });
  exportPublic().catch((error) => console.error('Could not export public data:', error));
}

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      if (SERVERLESS || DATABASE_URL) await loadDb();
      return await api(req, res, url);
    }
    if (url.pathname === '/admin') return serveStatic(req, res, '/admin.html');
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Server error' });
    if (!e.status) console.error(e);
  }
}

module.exports = handler;

// Local Node/Termux development server. Vercel imports the handler above.
if (require.main === module) {
  http.createServer(handler).listen(PORT, () => {
    console.log(`\\n  CHAOS GAMES  —  Dream / Create / Play`);
    console.log(`  Site:   http://localhost:${PORT}`);
    console.log(`  Admin:  http://localhost:${PORT}/admin`);
    if (ADMIN_KEY === 'change-me-now') console.log('  ⚠  Set ADMIN_KEY before going live:  ADMIN_KEY=yourSecret node server.js');
    console.log('');
  });
}
