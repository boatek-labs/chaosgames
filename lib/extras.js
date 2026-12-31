'use strict';
/**
 * Community and studio features: email-code sign in, comments + moderation, collaborators (scoped staff),
 * leaderboards, beta program, roadmap voting, Paystack support, press kit, team page,
 * Discord announcements, AI email composer and AI release notes, download mirrors, what's-new.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { pgArray } = require('./pg');
const U = require('./util');
const { clean, emailOk, normEmail, urlOk, slugify, token, sha256, esc, bad, send, readJson, readBody, HttpError } = U;
const { publicUser } = require('./auth');
const { renderEmail } = require('./mail');
const ai = require('./ai');
const integ = require('./integrations');
const { createEngagement } = require('./engagement');
const { normalizeStore, activePrice, createOwnership, checkPromo, storeProblem } = require('./store');
const { createStoreRoutes } = require('./store-routes');
const { createGameTools } = require('./game-tools');
const { createIdeas } = require('./ideas');

const PERMS = ['builds', 'devlog', 'media', 'tickets'];
const BAD_WORDS = /\b(fuck|shit|bitch|cunt|nigg\w*|fag\w*|retard\w*|whore|slut)\b/gi;
const tidy = (s) => String(s || '').replace(BAD_WORDS, (w) => w[0] + '*'.repeat(w.length - 1));

function createExtras(ctx) {
  const { db, auth, mailer, site, rawGame, putContent, findGame, invalidate, isAdmin, rate, salt, unsubLink, serveBuild, SITE_URL, PUBLIC, PLATFORMS } = ctx;
  const ownership = createOwnership(db);
  const engagement = createEngagement({ db, auth, mailer, site, findGame, SITE_URL, salt, rate, owns: ownership.owns, notifyDiscord: (kind, embed) => announce(kind, embed) });
  const gameTools = createGameTools({ db, mailer, rawGame, putContent, invalidate, unsubLink, SITE_URL, rate, salt });
  const storeRoutes = createStoreRoutes({ db, auth, mailer, site, findGame, SITE_URL, rate, integ, ownership });
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const all = async (sql, p) => (await db.query(sql, p)).rows;
  const ok = (res, data = {}) => send(res, 200, { ok: true, ...data });
  const needUser = async (req) => { const u = await auth.load(req); if (!u) throw new HttpError(401, 'Please sign in first.'); return u; };

  const ideas = createIdeas({ db, auth, site, rate, tidy });

  /* ---------- settings (stored in content kind=system id=settings) ---------- */
  let settingsCache = null;
  async function settings() {
    if (settingsCache) return settingsCache;
    const r = await one("select data from content where kind='system' and id='settings'");
    settingsCache = { discordWebhook: process.env.DISCORD_WEBHOOK_URL || '', discord: { release: true, devlog: true, launch: true, event: true }, whatsNew: true,
      supportAmounts: [10, 20, 50, 100], supportGoal: 0, ...(r?.data || {}) };
    return settingsCache;
  }
  async function saveSettings(patch) {
    const s = { ...(await settings()), ...patch }; settingsCache = null;
    await db.query("insert into content (kind, id, data, sort) values ('system','settings',$1,0) on conflict (kind, id) do update set data=$1, updated_at=now()", [s]);
    return settings();
  }

  /* ---------- staff & permissions ---------- */
  async function staff(req) {
    if (await isAdmin(req)) return { admin: true, user: await auth.load(req) };
    const u = await auth.load(req); if (!u || u.role !== 'collaborator' || u.banned_at) return null;
    const c = await one('select games, perms, title from collaborators where user_id=$1', [u.id]); if (!c) return null;
    return { admin: false, user: u, collab: c };
  }
  function can(st, perm, slug) {
    if (!st || st.admin) return;
    const c = st.collab;
    if (!c.perms.includes(perm)) throw new HttpError(403, `Your collaborator account can't do that (needs "${perm}" permission).`);
    if (!c.games.includes('*') && !c.games.includes(slug)) throw new HttpError(403, 'You can only do that for the games you work on.');
  }
  const COLLAB_ROUTES = new Set(['PUT /upload', 'POST /release', 'POST /post', 'GET /tickets', 'PATCH /tickets', 'GET /attachments']);
  function collabGate(st, m, seg) {
    if (m === 'POST' && seg[1] === 'game' && seg[3] === 'media' && !seg[4]) return; // picture/trailer editing; the handler checks the "media" permission and the game
    if (!COLLAB_ROUTES.has(`${m} /${seg[1] || ''}`)) throw new HttpError(403, 'Only the studio admin can do that.');
  }

  /* ---------- Discord announcements (awaited, non-blocking for saved content) ---------- */
  async function announce(kind, embed) {
    try {
      const s = await settings();
      if (!s.discordWebhook || s.discord?.[kind] === false) return { status: 'skipped', reason: !s.discordWebhook ? 'not_configured' : 'disabled' };
      await integ.discordPost(s.discordWebhook, embed);
      return { status: 'sent' };
    } catch (e) {
      console.error('[discord] announcement failed:', e.message);
      return { status: 'failed', error: clean(e.message, 180) || 'Discord delivery failed' };
    }
  }
  const onRelease = (g, v) => v ? announce('release', { title: `${g.title} ${/^\d/.test(v.version) ? 'v' + v.version : v.version} is out`, link: `${SITE_URL}/games/${g.slug}`,
    description: (v.notes || []).slice(0, 8).map((n) => `• ${n}`).join('\n'), color: v.channel === 'stable' ? 0x18c37e : 0x7b5cff,
    fields: [{ name: 'Channel', value: v.channel || 'stable', inline: true }, { name: 'Download', value: `${SITE_URL}/games/${g.slug}#get`, inline: true }] }) : Promise.resolve({ status: 'skipped', reason: 'no_release' });
  const onPost = (p) => announce('devlog', { title: p.title, link: `${SITE_URL}/devlog/${p.slug || p.id}`, description: String(p.body).slice(0, 300) + (p.body.length > 300 ? '…' : ''), color: 0x1fe3ff });
  const onLaunch = (g) => announce('launch', { title: `🚀 ${g.title} has launched`, link: `${SITE_URL}/games/${g.slug}`, description: g.tagline || '', color: 0xff2fd0 });

  /* ---------- helpers ---------- */
  const commentRow = (r, me) => ({ id: r.id, parent: r.parent_id, body: r.status === 'hidden' ? null : r.body, hidden: r.status === 'hidden', created: r.created_at, edited: r.edited_at,
    user: { id: r.user_id, name: r.name, avatar: r.avatar, staff: r.role === 'admin' || r.role === 'collaborator', role: r.role }, mine: me?.id === r.user_id,
    canEdit: me?.id === r.user_id && Date.now() - new Date(r.created_at) < 15 * 60_000 });
  const validTarget = async (t) => {
    const m = /^(game|post):([A-Za-z0-9_-]{1,80})$/.exec(String(t || '')); if (!m) return null;
    const s = await site();
    return (m[1] === 'game' ? s.games.some((g) => g.slug === m[2]) : s.posts.some((p) => p.id === m[2])) ? t : null;
  };
  const scoreSig = (secret, b) => crypto.createHmac('sha256', secret).update(`${b.game}|${b.board || 'main'}|${b.name}|${b.score}|${b.nonce}|${b.ts}`).digest('hex');
  async function audience(kind) {
    if (kind === 'newsletter') {
      const subs = await all("select email, token from subscribers where confirmed_at is not null and unsubscribed_at is null");
      const users = await all("select id, email, name from users where newsletter and email_verified_at is not null and banned_at is null");
      const seen = new Set(); const out = [];
      for (const u of users) if (!seen.has(u.email)) { seen.add(u.email); out.push({ email: u.email, name: u.name, unsub: unsubLink('usernews', u.id) }); }
      for (const s of subs) if (!seen.has(s.email)) { seen.add(s.email); out.push({ email: s.email, name: '', unsub: unsubLink('news', s.token) }); }
      return out;
    }
    let m;
    if ((m = /^wishlist:(.+)$/.exec(kind))) return (await all(`select u.id, u.email, u.name from wishlists w join users u on u.id=w.user_id
      where w.slug=$1 and u.notify_updates and u.email_verified_at is not null and u.banned_at is null`, [m[1]])).map((u) => ({ email: u.email, name: u.name, unsub: unsubLink('updates', u.id) }));
    if ((m = /^beta:(.+)$/.exec(kind))) return (await all(`select u.id, u.email, u.name from beta_apps b join users u on u.id=b.user_id where b.slug=$1 and b.status='approved'`, [m[1]]))
      .map((u) => ({ email: u.email, name: u.name, unsub: null }));
    if (kind === 'collaborators') return (await all("select u.email, u.name from collaborators c join users u on u.id=c.user_id")).map((u) => ({ ...u, unsub: null }));
    throw bad('Unknown audience');
  }

  /* =====================================================================
     PUBLIC API — returns true when handled
     ===================================================================== */
  async function api(req, res, url, m, seg, p) {
    const q = url.searchParams;
    if (m === 'GET' && p === '/api/me/library') await reconcilePending(req);
    if (await storeRoutes.api(req, res, url, m)) return true;
    if (await gameTools.api(req, res, url, m)) return true;
    if (await engagement.api(req, res, url, m)) return true;

    /* ----- email code (OTP) sign in: one flow for new and returning players ----- */
    if (m === 'POST' && p === '/api/auth/otp/request') {
      rate(req, 'otp', 5, 10 * 60_000);
      const b = await readJson(req); const email = normEmail(b.email);
      if (!emailOk(email)) throw bad('Enter a valid email address.', { errors: { email: 'Enter a valid email address.' } });
      if (U.limited(`otp-mail:${email}`, 3, 10 * 60_000)) throw new HttpError(429, 'We just sent a code to that address. Check your inbox or wait a few minutes.');
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      await db.query(`insert into otp_codes (email, code_hash, attempts, expires_at) values ($1,$2,0, now() + interval '10 minutes')
        on conflict (email) do update set code_hash=$2, attempts=0, expires_at=now() + interval '10 minutes', created_at=now()`, [email, sha256(`${email}:${code}`)]);
      const exists = Boolean(await one('select 1 from users where email=$1', [email]));
      const emailResult = await mailer.queue({ to: email, kind: 'otp', subject: `${code} is your Chaos Games sign-in code`, preheader: 'Your code expires in 10 minutes.',
        intro: ['Hi,', `Your sign-in code is: ${code}`, 'Type it on the Chaos Games site to continue. It expires in 10 minutes.'],
        outro: ["If you didn't ask for this code, you can ignore this email. Nobody can sign in without it."] });
      if (!mailer.configured()) console.log(`  [dev] sign-in code for ${email}: ${code}`);
      return ok(res, { sent: true, newAccount: !exists, mailEnabled: mailer.configured(), mailStatus: emailResult.status }), true;
    }
    if (m === 'POST' && p === '/api/auth/otp/verify') {
      rate(req, 'otpv', 12, 10 * 60_000);
      const b = await readJson(req); const email = normEmail(b.email); const code = String(b.code || '').replace(/\D/g, '');
      const fail = (msg) => { throw bad(msg, { errors: { code: msg } }); };
      if (!emailOk(email) || code.length !== 6) fail('Enter the 6-digit code from the email.');
      const row = await one('select * from otp_codes where email=$1', [email]);
      if (!row) fail('That code was already used or replaced by a newer one. Use the latest email, or request a new code.');
      // Expiry is decided by the database clock so it always agrees with the clock that set it.
      if (row.attempts >= 5) fail('Too many wrong tries. Request a new code.');
      const want = Buffer.from(row.code_hash); const got = Buffer.from(sha256(`${email}:${code}`));
      if (!crypto.timingSafeEqual(want, got)) { await db.query('update otp_codes set attempts=attempts+1 where email=$1', [email]); fail('That code is not right. Check the email and try again.'); }
      // Consume atomically: a double tap or second tab can only succeed once, and only before expiry.
      const used = await db.query('delete from otp_codes where email=$1 and code_hash=$2 and expires_at > now() returning 1', [email, row.code_hash]);
      if (!used.rows.length) {
        const still = await one('select 1 from otp_codes where email=$1', [email]);
        fail(still ? 'That code has expired. Request a new one.' : 'That code was already used. If you are not signed in, request a new code.');
      }
      let u = await one('select * from users where email=$1', [email]);
      const createdAccount = !u;
      if (!u) {
        const name = clean(b.name, 60) || email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
        if (b.terms !== true) throw bad('Please accept the Terms and Privacy Policy.', { errors: { terms: 'Please accept to continue.' }, needsTerms: true });
        const avatar = /^[a-z]\d{1,2}$/.test(b.avatar || '') ? b.avatar : 'r' + (1 + crypto.randomInt(0, 12));
        u = await one(`insert into users (email, name, password_hash, email_verified_at, avatar, role, newsletter) values ($1,$2,null,now(),$3,'player',$4) returning *`,
          [email, name, avatar, b.newsletter === true]);
      } else if (!u.email_verified_at) u = await one('update users set email_verified_at=now() where id=$1 returning *', [u.id]);
      if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
      await db.query('update users set last_login_at=now() where id=$1', [u.id]);
      for (const s of (Array.isArray(b.wishlist) ? b.wishlist : []).slice(0, 50)) if (await findGame(s)) await db.query('insert into wishlists (user_id, slug) values ($1,$2) on conflict do nothing', [u.id, s]);
      await auth.createSession(res, req, u.id);
      if (createdAccount) await engagement.onSignup(u.id, req, res);
      return ok(res, { me: publicUser(u) }), true;
    }

    /* ----- comments ----- */
    if (m === 'GET' && p === '/api/comments') {
      const target = await validTarget(q.get('target')); if (!target) return send(res, 404, { error: 'Unknown page' }), true;
      const me = await auth.load(req);
      const rows = await all(`select c.*, u.name, u.avatar, u.role from comments c join users u on u.id=c.user_id
        where c.target=$1 and (c.status='visible' or exists (select 1 from comments r where r.parent_id=c.id and r.status='visible')) order by c.created_at asc limit 500`, [target]);
      return send(res, 200, { comments: rows.map((r) => commentRow(r, me)), me: publicUser(me) }), true;
    }
    if (m === 'POST' && p === '/api/comments') {
      const u = await needUser(req);
      if (u.banned_at) throw new HttpError(403, 'Your account can no longer comment.');
      if (!u.email_verified_at) throw bad('Confirm your email before commenting.');
      rate(req, 'comment', 6);
      const b = await readJson(req); const target = await validTarget(b.target); if (!target) throw bad('Unknown page');
      const body = clean(b.body, 2000).trim();
      if (body.length < 2) throw bad('Write a little more.', { errors: { body: 'Write a little more.' } });
      if ((body.match(/https?:\/\//g) || []).length > 2) throw bad('Too many links in one comment.', { errors: { body: 'Too many links in one comment.' } });
      let parent = null;
      if (b.parent) { const pr = await one('select id, parent_id, target from comments where id=$1', [Number(b.parent)]); if (!pr || pr.target !== target) throw bad('That comment no longer exists.'); parent = pr.parent_id || pr.id; }
      const r = await one('insert into comments (target, user_id, parent_id, body) values ($1,$2,$3,$4) returning *', [target, u.id, parent, tidy(body)]);
      return ok(res, { comment: commentRow({ ...r, name: u.name, avatar: u.avatar, role: u.role }, u) }), true;
    }
    if (seg[0] === 'comments' && /^\d+$/.test(seg[1] || '')) {
      const u = await needUser(req); const id = Number(seg[1]);
      const c = await one('select * from comments where id=$1', [id]); if (!c) throw new HttpError(404, 'Comment not found');
      if (m === 'PATCH') {
        if (c.user_id !== u.id || Date.now() - new Date(c.created_at) > 15 * 60_000) throw new HttpError(403, 'You can only edit your comment for 15 minutes.');
        const b = await readJson(req); const body = clean(b.body, 2000).trim(); if (body.length < 2) throw bad('Write a little more.');
        const r = await one('update comments set body=$2, edited_at=now() where id=$1 returning *', [id, tidy(body)]);
        return ok(res, { comment: commentRow({ ...r, name: u.name, avatar: u.avatar, role: u.role }, u) }), true;
      }
      if (m === 'DELETE') {
        if (c.user_id !== u.id && !(await isAdmin(req))) throw new HttpError(403, 'Not your comment.');
        await db.query("update comments set status='hidden', body='' where id=$1", [id]); return ok(res), true;
      }
      if (m === 'POST' && seg[2] === 'report') {
        const b = await readJson(req);
        await db.query('insert into comment_reports (comment_id, user_id, reason) values ($1,$2,$3) on conflict do nothing', [id, u.id, clean(b.reason, 200)]);
        const { n } = await one('select count(*)::int n from comment_reports where comment_id=$1', [id]);
        if (n >= 3) await db.query("update comments set status='hidden' where id=$1", [id]); // community auto-hide; admin can restore
        return ok(res), true;
      }
    }

    /* ----- leaderboards ----- */
    if (m === 'GET' && seg[0] === 'leaderboard' && seg[1]) {
      const g = await rawGame(seg[1]); if (!g) return send(res, 404, { error: 'Unknown game' }), true;
      const period = ['daily', 'weekly', 'all'].includes(q.get('period')) ? q.get('period') : 'weekly';
      const board = clean(q.get('board') || 'main', 40); const limit = Math.min(100, Math.max(1, Number(q.get('limit')) || 20));
      const since = period === 'daily' ? "date_trunc('day', now())" : period === 'weekly' ? "date_trunc('week', now())" : "'epoch'::timestamptz";
      const rows = await all(`select * from (select distinct on (lower(name)) name, score, platform, created_at from scores
        where slug=$1 and board=$2 and not hidden and created_at >= ${since} order by lower(name), score desc, created_at asc) x order by score desc, created_at asc limit $3`, [g.slug, board, limit]);
      const boards = (await all('select distinct board from scores where slug=$1 and not hidden', [g.slug])).map((r) => r.board);
      return send(res, 200, { game: g.slug, board, period, boards: boards.length ? boards : ['main'], enabled: Boolean(g.secret), rows: rows.map((r, i) => ({ rank: i + 1, ...r })) }), true;
    }
    if (m === 'POST' && p === '/api/scores') {
      rate(req, 'score', 30);
      const b = await readJson(req); const g = await rawGame(b.game);
      if (!g?.secret) throw bad('Leaderboards are not enabled for this game.');
      const name = tidy(clean(b.name, 24).trim()); const score = Number(b.score); const ts = Number(b.ts); const nonce = clean(b.nonce, 64);
      if (!name || !Number.isSafeInteger(score) || score < 0 || score > 1e12) throw bad('Invalid score');
      if (!nonce || Math.abs(Date.now() / 1000 - ts) > 600) throw bad('Score is too old or missing a nonce');
      const want = scoreSig(g.secret, { ...b, board: b.board || 'main', name: clean(b.name, 24).trim() });
      const got = String(b.sig || ''); if (want.length !== got.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(got))) throw new HttpError(403, 'Bad signature');
      const max = Number(g.maxScore) || 0; const hidden = max > 0 && score > max; // obviously impossible scores are kept but hidden for review
      try {
        await db.query('insert into scores (slug, board, name, score, meta, platform, version, nonce, hidden, user_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [g.slug, clean(b.board || 'main', 40), name, score, b.meta && typeof b.meta === 'object' ? b.meta : {}, clean(b.platform, 20), clean(b.version, 30), nonce, hidden, null]);
      } catch (e) { if (e.code === '23505') throw bad('Score already submitted'); throw e; }
      const { rank } = await one(`select count(*)::int + 1 as rank from (select distinct on (lower(name)) score from scores where slug=$1 and board=$2 and not hidden
        and created_at >= date_trunc('week', now()) order by lower(name), score desc) x where x.score > $3`, [g.slug, clean(b.board || 'main', 40), score]);
      return ok(res, { weeklyRank: rank, hidden }), true;
    }

    /* ----- what's new (latest release in the last 30 days) ----- */
    if (m === 'GET' && p === '/api/whats-new') {
      const s = await site(); if (!(await settings()).whatsNew) return send(res, 200, { item: null }), true;
      let best = null;
      for (const g of s.games.filter((x) => x.published !== false)) { const v = g.versions?.[0]; if (v?.date && (!best || v.date > best.date)) best = { game: g.title, slug: g.slug, version: v.version, date: v.date, channel: v.channel, notes: (v.notes || []).slice(0, 3) }; }
      if (best && Date.now() - new Date(best.date) > 30 * 864e5) best = null;
      return send(res, 200, { item: best && { ...best, key: `${best.slug}@${best.version}` } }), true;
    }

    /* ----- beta program ----- */
    if (m === 'GET' && p === '/api/beta') {
      const s = await site(); const u = await auth.load(req);
      const games = (await Promise.all(s.games.map((g) => rawGame(g.slug)))).filter((g) => g && (g.betaOpen || Object.keys(g.betaBuilds || {}).length))
        .map((g) => ({ slug: g.slug, title: g.title, platforms: Object.keys(g.betaBuilds || {}), version: Object.values(g.betaBuilds || {})[0]?.version || null }));
      const mine = u ? await all('select slug, platform, status, created_at from beta_apps where user_id=$1', [u.id]) : [];
      return send(res, 200, { games, mine }), true;
    }
    if (m === 'POST' && p === '/api/beta') {
      const u = await needUser(req); rate(req, 'beta', 5);
      if (!u.email_verified_at) throw bad('Confirm your email first so we can send you the build.');
      const b = await readJson(req); const g = await rawGame(b.slug);
      if (!g || !(g.betaOpen || Object.keys(g.betaBuilds || {}).length)) throw bad('That game has no open beta right now.');
      if (!PLATFORMS.includes(b.platform)) throw bad('Choose your platform.', { errors: { platform: 'Choose your platform.' } });
      if (clean(b.device).length < 3) throw bad('Tell us your device.', { errors: { device: 'Tell us your phone model or PC specs.' } });
      await db.query(`insert into beta_apps (slug, user_id, platform, device, reason) values ($1,$2,$3,$4,$5)
        on conflict (slug, user_id) do update set platform=$3, device=$4, reason=$5`, [g.slug, u.id, b.platform, clean(b.device, 200), clean(b.reason, 1000)]);
      return ok(res, { status: 'pending' }), true;
    }
    if (m === 'GET' && seg[0] === 'beta-download' && seg[1] && seg[2]) {
      const u = await needUser(req);
      const a = await one("select 1 from beta_apps where slug=$1 and user_id=$2 and status='approved'", [seg[1], u.id]);
      if (!a && !(await isAdmin(req))) throw new HttpError(403, 'Your beta access has not been approved yet.');
      await serveBuild(req, res, seg[1], seg[2], { beta: true }); return true;
    }

    /* ----- idea board ----- */
    if (await ideas.api(req, res, m, seg)) return true;

    /* ----- roadmap ----- */
    if (m === 'GET' && p === '/api/roadmap') {
      const u = await auth.load(req);
      const items = await all(`select c.id, c.data, c.sort, (select count(*)::int from roadmap_votes v where v.item_id=c.id) votes
        ${u ? ', exists (select 1 from roadmap_votes v where v.item_id=c.id and v.user_id=$1) voted' : ''} from content c where c.kind='roadmap' order by c.sort, c.updated_at desc`, u ? [u.id] : []);
      return send(res, 200, { items: items.map((r) => ({ ...r.data, id: r.id, votes: r.votes, voted: Boolean(r.voted) })), signedIn: Boolean(u) }), true;
    }
    if (m === 'POST' && seg[0] === 'roadmap' && seg[1] && seg[2] === 'vote') {
      const u = await needUser(req); rate(req, 'vote', 30);
      if (!(await one("select 1 from content where kind='roadmap' and id=$1", [seg[1]]))) throw new HttpError(404, 'Unknown item');
      const del = await db.query('delete from roadmap_votes where item_id=$1 and user_id=$2', [seg[1], u.id]);
      if (!del.rowCount) await db.query('insert into roadmap_votes (item_id, user_id) values ($1,$2)', [seg[1], u.id]);
      const { n } = await one('select count(*)::int n from roadmap_votes where item_id=$1', [seg[1]]);
      return ok(res, { voted: !del.rowCount, votes: n }), true;
    }

    /* ----- team & press ----- */
    if (m === 'GET' && p === '/api/team') {
      const s = await site();
      const crew = await all(`select u.id, u.name, u.avatar, c.title, c.bio, c.links, c.games, c.created_at from collaborators c join users u on u.id=c.user_id
        where c.public and u.banned_at is null order by c.sort, c.created_at`);
      return send(res, 200, { founder: { name: s.studio.founder, title: s.studio.founderRole, bio: s.studio.founderBio, quote: s.studio.quote },
        crew: crew.map((c) => ({ ...c, games: c.games.includes('*') ? s.games.map((g) => g.slug) : c.games })), roles: s.roles.filter((r) => r.open).length }), true;
    }
    if (m === 'GET' && p === '/api/press') {
      const s = await site();
      return send(res, 200, { studio: s.studio, games: s.games.filter((x) => x.published !== false).map((g) => ({ slug: g.slug, title: g.title, tagline: g.tagline, description: g.description, status: g.status, genre: g.genre,
        releaseDate: g.releaseDate, currentVersion: g.currentVersion, platforms: Object.keys(g.builds || {}).filter((k) => g.builds[k].status === 'available'),
        screenshots: (g.media || []).filter((x) => x.type === 'image').map((x) => x.src), trailer: g.trailer || null, palette: g.palette })) }), true;
    }

    /* ----- one-time game purchases (Paystack) ----- */
    if (m === 'POST' && p === '/api/games/purchase/init') {
      rate(req, 'game-purchase', 5, 60 * 60_000);
      if (!integ.paystackReady()) throw bad('Online game purchases are not switched on yet.');
      const u = await needUser(req);
      if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
      if (!u.email_verified_at) throw new HttpError(403, 'Verify your email address before purchasing a game.');
      const b = await readJson(req); const slug = clean(b.slug, 80);
      const g = await findGame(slug);
      if (!g || !g.store?.enabled) throw bad('This game is not currently available for purchase.');
      if (storeProblem(g.store, g.builds)) throw bad('This game is not ready to be sold yet. Please check back soon.');
      const price = activePrice(g.store);
      if (!(price.current >= 100 && price.current <= 5_000_000)) throw bad('This game has an invalid store price. Contact the studio.');
      await reconcilePending(req, slug);
      if (await ownership.owns(u.id, slug)) return ok(res, { owned: true, slug });
      let promo = null;
      try { promo = await checkPromo(db, b.promo, slug, price.current); } catch (error) { throw bad(error.message); }
      const amount = promo ? promo.total : price.current;
      const reference = 'CGP-' + token(12).replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
      const data = await integ.paystack('/transaction/initialize', { method: 'POST', body: {
        email: u.email, amount, currency: 'GHS', reference,
        callback_url: `${SITE_URL}/games/${encodeURIComponent(slug)}?purchase=1`,
        channels: ['mobile_money', 'card'],
        metadata: { purpose: 'game_purchase', slug, user_id: u.id, cancel_action: `${SITE_URL}/games/${encodeURIComponent(slug)}` },
      } });
      await db.query('insert into game_purchases (reference, user_id, slug, amount, currency, status, list_amount, promo_code) values ($1,$2,$3,$4,$5,$6,$7,$8)',
        [reference, u.id, slug, amount, 'GHS', 'pending', price.list, promo ? promo.code : null]);
      return ok(res, { url: data.authorization_url, reference, slug });
    }
    if (m === 'GET' && p === '/api/game-purchases/verify') {
      const u = await needUser(req);
      if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
      const ref = clean(q.get('reference') || q.get('trxref'), 48);
      if (!ref) throw bad('Missing purchase reference.');
      const purchase = await one('select reference, user_id, slug, amount, currency, status from game_purchases where reference=$1 and user_id=$2', [ref, u.id]);
      if (!purchase) throw new HttpError(404, 'That purchase could not be found for this account.');
      if (purchase.status !== 'success' && integ.paystackReady()) {
        await settle(await integ.paystack('/transaction/verify/' + encodeURIComponent(ref)));
      }
      const after = await one('select status, slug, amount, currency from game_purchases where reference=$1 and user_id=$2', [ref, u.id]);
      return send(res, 200, { status: after.status, slug: after.slug, amount: Number(after.amount) / 100, currency: after.currency }), true;
    }

    /* ----- support / donations (Paystack) ----- */
    if (m === 'GET' && p === '/api/support') {
      const st = await settings();
      const wall = await all("select name, message, amount, currency, paid_at from donations where status='success' and public order by paid_at desc limit 30");
      const tot = await one("select coalesce(sum(amount),0)::bigint total, count(*)::int n from donations where status='success'");
      return send(res, 200, { ready: integ.paystackReady(), amounts: st.supportAmounts, goal: st.supportGoal, currency: 'GHS',
        supporters: wall.map((w) => ({ ...w, name: w.name || 'Anonymous supporter', amount: undefined })), count: tot.n, total: st.supportGoal ? Number(tot.total) : undefined }), true;
    }
    if (m === 'POST' && p === '/api/support/init') {
      rate(req, 'support', 6);
      if (!integ.paystackReady()) throw bad('Online support payments are not switched on yet.');
      const b = await readJson(req); const u = await auth.load(req);
      const email = normEmail(b.email || u?.email); const amount = Math.round(Number(b.amount) * 100);
      const errs = {};
      if (!emailOk(email)) errs.email = 'Paystack needs an email for your receipt.';
      if (!(amount >= 100 && amount <= 5_000_000)) errs.amount = 'Choose an amount between GH₵1 and GH₵50,000.';
      if (Object.keys(errs).length) throw bad('Please fix the highlighted fields.', { errors: errs });
      const reference = 'CGS-' + token(10).replace(/[^A-Za-z0-9]/g, '').slice(0, 14).toUpperCase();
      const data = await integ.paystack('/transaction/initialize', { method: 'POST', body: { email, amount, currency: 'GHS', reference,
        callback_url: `${SITE_URL}/support/thanks`, channels: ['mobile_money', 'card'], metadata: { purpose: 'support', name: clean(b.name, 60), cancel_action: `${SITE_URL}/support` } } });
      await db.query('insert into donations (reference, email, name, message, amount, public, user_id) values ($1,$2,$3,$4,$5,$6,$7)',
        [reference, email, tidy(clean(b.name, 60)), tidy(clean(b.message, 280)), amount, b.public !== false, u?.id || null]);
      return ok(res, { url: data.authorization_url, reference }), true;
    }
    if (m === 'GET' && p === '/api/support/verify') {
      const ref = clean(q.get('reference') || q.get('trxref'), 40); if (!ref) throw bad('Missing reference');
      const d = await one('select * from donations where reference=$1', [ref]); if (!d) throw new HttpError(404, 'Unknown payment');
      if (d.status !== 'success' && integ.paystackReady()) await settle(await integ.paystack('/transaction/verify/' + encodeURIComponent(ref)));
      const after = await one('select status, amount, name from donations where reference=$1', [ref]);
      return send(res, 200, { status: after.status, amount: Number(after.amount) / 100, name: after.name }), true;
    }
    if (m === 'POST' && p === '/api/paystack/webhook') {
      const raw = await readBody(req, 256 * 1024);
      if (!integ.paystackSigOk(raw, req.headers['x-paystack-signature'])) return send(res, 401, 'bad signature'), true;
      const ev = JSON.parse(raw);
      if (ev.event === 'charge.success') await settle(ev.data);
      else if (ev.event === 'charge.failed') await settle({ ...ev.data, status: 'failed' });
      return send(res, 200, 'ok'), true;
    }
    /* A buyer who paid but closed the tab before returning, with the webhook delayed, still gets the game: pending orders are checked with Paystack when they open their library. */
    async function reconcilePending(req, onlySlug) {
      if (!integ.paystackReady()) return;
      const u = await auth.load(req); if (!u) return;
      const rows = await all("select reference from game_purchases where user_id=$1 and status='pending' and created_at > now() - interval '3 days' and ($2::text is null or slug=$2) order by created_at desc limit 5", [u.id, onlySlug || null]);
      for (const r of rows) { try { await settle(await integ.paystack('/transaction/verify/' + encodeURIComponent(r.reference))); } catch { /* checked again on the next visit */ } }
    }
    async function settle(data) {
      if (!data?.reference) return;
      const d = await one('select * from donations where reference=$1', [data.reference]);
      if (d) {
        if (d.status === 'success') return;
        if (data.status === 'success' && Number(data.amount) === Number(d.amount) && String(data.currency).toUpperCase() === d.currency) {
          await db.query("update donations set status='success', paid_at=now(), channel=$2 where reference=$1", [d.reference, clean(data.channel, 30)]);
          await mailer.queue({ to: d.email, kind: 'support', subject: 'Thank you for supporting Chaos Games', intro: [d.name ? `Hi ${d.name},` : 'Hi,',
            `Thank you for your support of GH₵${(Number(d.amount) / 100).toFixed(2)}. It goes straight into making our games better: new art, animation and devices to test on.`, 'Paystack sends your official receipt separately.'],
            button: { label: 'See what we are building', url: `${SITE_URL}/roadmap` }, outro: ['Gad from Chaos Games'] });
        } else if (['failed', 'abandoned'].includes(data.status)) await db.query('update donations set status=$2 where reference=$1', [d.reference, data.status]);
        else if (data.status === 'success') { console.error(`[paystack] donation ${d.reference}: paid ${data.amount} ${data.currency}, expected ${d.amount} ${d.currency}`); await db.query("update donations set status='review' where reference=$1 and status='pending'", [d.reference]); }
        return;
      }
      const purchase = await one(`select p.*, u.email, u.name from game_purchases p join users u on u.id=p.user_id where p.reference=$1`, [data.reference]);
      if (!purchase || purchase.status === 'success') return;
      if (data.status === 'success' && Number(data.amount) === Number(purchase.amount) && String(data.currency).toUpperCase() === purchase.currency) {
        const updated = await one(`update game_purchases set status='success', paid_at=now(), channel=$2
          where reference=$1 and status<>'success' returning user_id, slug, amount`, [purchase.reference, clean(data.channel, 30)]);
        if (updated) {
          if (purchase.promo_code) await db.query('update game_promos set used=used+1 where code=$1', [purchase.promo_code]);
          const game = await findGame(updated.slug);
          await mailer.queue({ to: purchase.email, kind: 'game-purchase', subject: `Your Chaos Games purchase: ${game?.title || updated.slug}`,
            intro: [`Hi ${purchase.name || 'there'},`, `Your payment of GH₵${(Number(updated.amount) / 100).toFixed(2)} for ${game?.title || updated.slug} has been confirmed.`,
              'The game is now linked to your Chaos Games account. Sign in with this email address whenever you want to download it, and keep the account active: every new version is included, so you never pay for an update. Paystack sends your official receipt separately.'],
            button: { label: 'Open your game', url: `${SITE_URL}/games/${encodeURIComponent(updated.slug)}#get` },
            outro: ['Thank you for supporting independent games.', 'Chaos Games'] });
        }
      } else if (['failed', 'abandoned'].includes(data.status)) {
        await db.query("update game_purchases set status=$2 where reference=$1 and status<>'success'", [purchase.reference, data.status]);
      } else if (data.status === 'success') {
        // Paid, but not the amount we asked for: nothing is unlocked automatically. It shows as "review" in Admin → Game store.
        console.error(`[paystack] purchase ${purchase.reference}: paid ${data.amount} ${data.currency}, expected ${purchase.amount} ${purchase.currency}`);
        await db.query("update game_purchases set status='review', note=coalesce(note,'') || $2 where reference=$1 and status='pending'", [purchase.reference, ` Paid ${data.amount} ${data.currency}, expected ${purchase.amount} ${purchase.currency}.`]);
      }
    }

    /* ----- collaborator invites ----- */
    if (m === 'GET' && p === '/api/collab/invite') {
      const inv = await one('select email, title, games, perms, expires_at, used_at from collab_invites where token_hash=$1', [sha256(String(q.get('token') || ''))]);
      if (!inv || inv.used_at || new Date(inv.expires_at) < new Date()) return send(res, 404, { error: 'This invite link no longer works: it was already used, has expired, or was replaced by a newer invite to the same email. Ask Gad for a new one.' }), true;
      return send(res, 200, { email: inv.email, title: inv.title, games: inv.games, perms: inv.perms }), true;
    }
    if (m === 'POST' && p === '/api/collab/accept') {
      const u = await needUser(req); const b = await readJson(req);
      const inv = await one('select * from collab_invites where token_hash=$1', [sha256(String(b.token || ''))]);
      if (!inv || inv.used_at || new Date(inv.expires_at) < new Date()) throw bad('This invite link is invalid or has expired.');
      if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
      if (!u.email_verified_at) throw bad('Confirm your email address first, then open the invite link again.');
      if (String(inv.email).toLowerCase() !== String(u.email).toLowerCase()) throw new HttpError(403, `This invite is for ${inv.email}. Sign in with that email to accept it.`);
      await db.tx(async (tq) => {
        await tq(`insert into collaborators (user_id, title, games, perms) values ($1,$2,$3,$4)
          on conflict (user_id) do update set title=$2, games=$3, perms=$4`, [u.id, inv.title, pgArray(inv.games), pgArray(inv.perms)]);
        if (u.role === 'player') await tq("update users set role='collaborator' where id=$1", [u.id]);
        await tq('update collab_invites set used_at=now() where token_hash=$1', [inv.token_hash]);
      });
      return ok(res, { title: inv.title }), true;
    }
    return false;
  }

  /* =====================================================================
     ADMIN API additions — returns true when handled
     ===================================================================== */
  async function adminApi(req, res, url, m, seg, st) {
    const r = `${m} /${seg.slice(1).join('/')}`; const q = url.searchParams;
    const body = (limit) => readJson(req, limit || 512 * 1024);
    const adminOnly = () => { if (!st.admin) throw new HttpError(403, 'Only the studio admin can do that.'); };

    // Campaign batches live behind the admin router; process only the selected campaign.
    const campaignBatch = /^POST \/campaigns\/(\d+)\/process$/.exec(r);
    if (campaignBatch) {
      adminOnly();
      if (!mailer.configured()) throw bad('SMTP is not configured. The campaign remains queued.');
      const id = Number(campaignBatch[1]);
      const campaign = await one('select id, status, recipients from campaigns where id=$1', [id]);
      if (!campaign) throw bad('Campaign not found.');
      let batch = { sent: 0, failed: 0 };
      if (!['sent', 'failed'].includes(campaign.status)) {
        batch = await mailer.flush({ limit: 15, campaignId: id });
      }
      const state = await one('select status from campaigns where id=$1', [id]);
      const totals = await one(
        "select count(*) filter (where status='sent')::int as sent, count(*) filter (where status='failed')::int as failed, count(*) filter (where status in ('queued','sending','held'))::int as remaining from mail_outbox where campaign_id=$1",
        [id]
      );
      return ok(res, {
        campaign: id,
        status: state?.status || 'queued',
        sent: batch.sent || 0,
        failed: batch.failed || 0,
        sentTotal: totals?.sent || 0,
        failedTotal: totals?.failed || 0,
        remaining: totals?.remaining || 0
      }), true;
    }

    if (await storeRoutes.adminApi(req, res, url, m, st)) return true;
    if (await gameTools.adminApi(req, res, url, m, st)) return true;
    if (await engagement.adminApi(req, res, url, m, seg, st)) return true;

    if (r === 'GET /whoami') {
      const s = await site();
      return send(res, 200, { admin: st.admin, user: publicUser(st.user) || { name: 'Admin (key)', email: '' }, collab: st.collab || null,
        games: s.games.map((g) => ({ slug: g.slug, title: g.title })), ai: ai.configured(), paystack: integ.paystackReady(), mail: mailer.configured() }), true;
    }

    /* AI (release notes allowed for collaborators with builds permission) */
    if (r === 'POST /ai/release-notes') {
      const b = await body(); can(st, 'builds', b.slug); const g = await rawGame(b.slug); if (!g) throw bad('Choose a game');
      if (clean(b.rough, 4000).length < 5) throw bad('Write a few rough notes first.');
      return ok(res, await ai.releaseNotes({ game: g.title, version: clean(b.version, 30) || 'next', rough: clean(b.rough, 4000) })), true;
    }
    if (r === 'GET /ai/status') { adminOnly(); return send(res, 200, ai.status()), true; }
    if (r === 'POST /ai/email') {
      adminOnly(); const b = await body(); if (clean(b.notes, 4000).length < 5 && clean(b.topic, 200).length < 3) throw bad('Tell the AI what the email is about.');
      const s = await site();
      return ok(res, await ai.draftEmail({ topic: clean(b.topic, 200), notes: clean(b.notes, 4000), audience: clean(b.audienceLabel || b.audience, 80), tone: clean(b.tone, 60),
        link: urlOk(b.link) ? b.link : SITE_URL, games: s.games.map((g) => `${g.title} (${g.status}, ${g.currentVersion})`).join('; ') })), true;
    }

    /* media & mirrors */
    if (r === 'POST /media') {
      const b = await body(); can(st, 'media', b.slug); const g = await rawGame(b.slug); if (!g) throw bad('Choose a game');
      const type = ['image', 'video', 'gif'].includes(b.type) ? b.type : 'image';
      const src = String(b.src || '').trim(); if (!urlOk(src) && !/^\/assets\/[\w./-]+$/.test(src)) throw bad('Use an https:// link or an /assets/ path.');
      g.media = g.media || []; g.media.push({ type: type === 'gif' ? 'image' : type, src, caption: clean(b.caption, 140), ...(urlOk(b.poster) ? { poster: b.poster } : {}) });
      await putContent('game', g.slug, g); return ok(res, { media: g.media }), true;
    }
    if (m === 'DELETE' && seg[1] === 'media') {
      const slug = q.get('slug'); can(st, 'media', slug); const g = await rawGame(slug); const i = Number(q.get('i'));
      if (!g || !g.media?.[i]) throw bad('No such media item'); g.media.splice(i, 1); await putContent('game', g.slug, g); return ok(res, { media: g.media }), true;
    }
    if (r === 'POST /mirror') {
      const b = await body(); can(st, 'builds', b.slug); const g = await rawGame(b.slug);
      const key = b.beta ? 'betaBuilds' : 'builds'; const bd = g?.[key]?.[b.platform]; if (!bd) throw bad('Upload or add that build first.');
      if (!urlOk(b.url)) throw bad('Mirror links must start with https://');
      const name = clean(b.name || 'GitHub', 30); bd.mirrors = (bd.mirrors || []).filter((x) => x.name.toLowerCase() !== name.toLowerCase());
      if (!b.remove) bd.mirrors.push({ name, url: b.url });
      await putContent('game', g.slug, g); return ok(res, { mirrors: bd.mirrors }), true;
    }

    if (!st.admin) return false; // everything below: full admins only (collaborators fall through to collabGate)

    if (r === 'GET /store') {
      const [summary, rows, s] = await Promise.all([
        one("select coalesce(sum(amount) filter (where status='success'),0)::bigint revenue, count(*) filter (where status='success')::int sales, count(distinct user_id) filter (where status='success')::int buyers from game_purchases"),
        all(`select p.reference, p.slug, p.amount, p.currency, p.status, p.channel, p.created_at, p.paid_at, u.name, u.email
          from game_purchases p join users u on u.id=p.user_id order by p.created_at desc limit 100`),
        site(),
      ]);
      return send(res, 200, {
        paystackReady: integ.paystackReady(), paystackMode: integ.paystackMode(),
        privateBlobReady: Boolean(process.env.PAID_BLOB_READ_WRITE_TOKEN && process.env.PAID_BLOB_WEBHOOK_PUBLIC_KEY),
        summary: { revenue: Number(summary?.revenue || 0), sales: summary?.sales || 0, buyers: summary?.buyers || 0 },
        games: s.games.map((g) => ({ slug: g.slug, title: g.title, store: g.store || { enabled: false, price: 0, compareAt: null, summary: '', features: [], includesUpdates: true },
          builds: Object.values(g.builds || {}).filter((b) => b.status === 'available').map((b) => ({ status: b.status, access: b.access || 'public' })) })),
        rows,
      }), true;
    }
    const storeSave = /^POST \/store\/([a-z0-9-]+)$/.exec(r);
    if (storeSave) {
      const slug = storeSave[1]; const game = await rawGame(slug);
      if (!game) throw new HttpError(404, 'Game not found.');
      let store; try { store = normalizeStore(await body()); } catch (error) { throw bad(error.message || 'Invalid store settings.'); }
      if (store.enabled) {
        if (!integ.paystackReady()) throw bad('Connect Paystack before enabling paid downloads.');
        if (!process.env.PAID_BLOB_READ_WRITE_TOKEN || !process.env.PAID_BLOB_WEBHOOK_PUBLIC_KEY) throw bad('Connect a Private Blob store using the PAID_BLOB environment prefix before enabling paid downloads.');
        const problem = storeProblem(store, game.builds); if (problem) throw bad(problem);
      }
      game.store = store;
      await putContent('game', slug, game);
      return ok(res, { slug, store }), true;
    }

    /* collaborators */
    if (r === 'GET /collaborators') {
      const rows = await all(`select c.*, u.name, u.email, u.avatar, u.last_login_at from collaborators c join users u on u.id=c.user_id order by c.sort, c.created_at`);
      const invites = await all('select left(token_hash, 16) as id, email, title, games, perms, expires_at, created_at from collab_invites where used_at is null and expires_at > now() order by created_at desc');
      return send(res, 200, { collaborators: rows, invites }), true;
    }
    if (r === 'POST /collaborators/invite') {
      const b = await body(); const email = normEmail(b.email); if (!emailOk(email)) throw bad('Enter their email address.');
      const perms = (b.perms || []).filter((x) => PERMS.includes(x)); const games = (b.games || []).map((x) => clean(x, 80)).filter(Boolean);
      if (!perms.length || !games.length) throw bad('Pick at least one game and one permission.');
      const raw = token(24);
      await db.query('delete from collab_invites where email=$1 and used_at is null', [email]); // one live link per person
      await db.query("insert into collab_invites (token_hash, email, title, games, perms, expires_at) values ($1,$2,$3,$4,$5, now() + interval '14 days')",
        [sha256(raw), email, clean(b.title, 60) || 'Collaborator', pgArray(games), pgArray(perms)]);
      const link = `${SITE_URL}/account?invite=${raw}`;
      const mailed = await mailer.queue({ to: email, kind: 'invite', subject: `You're invited to join Chaos Games as ${clean(b.title, 60) || 'a collaborator'}`,
        intro: ['Hi,', `Gad has invited you to the Chaos Games studio dashboard as ${clean(b.title, 60) || 'a collaborator'}.`, 'Sign in (or create an account) with this email address, and the invite will be waiting.'],
        bullets: perms.map((x) => ({ builds: 'Upload builds and publish release notes', devlog: 'Write devlog posts', media: 'Add screenshots and videos', tickets: 'Triage bug reports' }[x])),
        button: { label: 'Accept the invite', url: link }, outro: ['This invite expires in 14 days.'] });
      if (!mailer.configured()) console.log(`  [dev] collaborator invite for ${email}: ${link}`);
      return ok(res, { link, mailStatus: mailed.status, mailEnabled: mailer.configured() }), true;
    }
    if (r === 'POST /collaborators/invites/clear') {
      const { rowCount } = await db.query('delete from collab_invites where used_at is null');
      return ok(res, { cleared: rowCount }), true;
    }
    if (m === 'DELETE' && seg[1] === 'collaborators' && seg[2] === 'invites' && seg[3]) {
      const { rowCount } = await db.query('delete from collab_invites where used_at is null and left(token_hash, 16)=$1', [String(seg[3])]);
      return ok(res, { revoked: rowCount }), true;
    }
    if (m === 'POST' && seg[1] === 'collaborators' && seg[2] === 'invites' && seg[3] && seg[4] === 'resend') {
      const old = await one('select * from collab_invites where used_at is null and left(token_hash, 16)=$1', [String(seg[3])]);
      if (!old) throw bad('That invite is no longer pending.');
      const raw = token(24);
      await db.query("update collab_invites set token_hash=$2, expires_at=now() + interval '14 days' where token_hash=$1", [old.token_hash, sha256(raw)]);
      const link = `${SITE_URL}/account?invite=${raw}`;
      const mailed = await mailer.queue({ to: old.email, kind: 'invite', subject: `You're invited to join Chaos Games as ${old.title || 'a collaborator'}`,
        intro: ['Hi,', `Gad has invited you to the Chaos Games studio dashboard as ${old.title || 'a collaborator'}.`, 'Sign in (or create an account) with this email address, and the invite will be waiting.'],
        button: { label: 'Accept the invite', url: link }, outro: ['This invite expires in 14 days. Any earlier link no longer works.'] });
      return ok(res, { link, mailStatus: mailed.status, mailEnabled: mailer.configured() }), true;
    }
    if (m === 'PATCH' && seg[1] === 'collaborators' && seg[2]) {
      const b = await body();
      await db.query(`update collaborators set title=coalesce($2,title), games=coalesce($3,games), perms=coalesce($4,perms), bio=coalesce($5,bio),
        links=coalesce($6,links), public=coalesce($7,public), sort=coalesce($8,sort) where user_id=$1`, [seg[2], b.title ? clean(b.title, 60) : null,
        Array.isArray(b.games) ? pgArray(b.games.map((x) => clean(x, 80))) : null, Array.isArray(b.perms) ? pgArray(b.perms.filter((x) => PERMS.includes(x))) : null,
        b.bio !== undefined ? clean(b.bio, 600) : null, b.links && typeof b.links === 'object' ? Object.fromEntries(Object.entries(b.links).filter(([, v]) => urlOk(v)).slice(0, 6)) : null,
        typeof b.public === 'boolean' ? b.public : null, Number.isInteger(b.sort) ? b.sort : null]);
      return ok(res), true;
    }
    if (m === 'DELETE' && seg[1] === 'collaborators' && seg[2]) {
      await db.query('delete from collab_invites where lower(email) = (select lower(email) from users where id=$1)', [seg[2]]);
      await db.query('delete from collaborators where user_id=$1', [seg[2]]);
      await db.query("update users set role='player' where id=$1 and role='collaborator'", [seg[2]]);
      await db.query('delete from sessions where user_id=$1', [seg[2]]);
      return ok(res), true;
    }

    /* administrator account management */
    if (r === 'GET /admins') {
      const rows = await all(`select id, name, email, email_verified_at, created_at, last_login_at
        from users where role='admin' order by created_at asc`);
      return send(res, 200, rows), true;
    }
    if (r === 'POST /admins') {
      const b = await body(); const email = normEmail(b.email);
      if (!emailOk(email)) throw bad('Enter a valid account email address.');
      const target = await one('select id, role from users where email=$1', [email]);
      if (!target) throw bad('No account exists with that email. Ask them to create an account first.');
      if (target.role === 'admin') throw bad('That account is already an administrator.');
      await db.tx(async (q) => {
        await q('select pg_advisory_xact_lock($1)', [741920262]);
        await q("update users set role='admin' where id=$1", [target.id]);
        await q('delete from collaborators where user_id=$1', [target.id]);
      });
      return ok(res), true;
    }
    if (m === 'DELETE' && seg[1] === 'admins' && seg[2]) {
      const id = seg[2];
      if (id === st.user?.id) throw bad('You cannot delete your own administrator account while signed in.');
      await db.tx(async (q) => {
        await q('select pg_advisory_xact_lock($1)', [741920262]);
        const { rows: [target] } = await q("select id from users where id=$1 and role='admin' for update", [id]);
        if (!target) throw new HttpError(404, 'Administrator account not found.');
        const { rows: [count] } = await q("select count(*)::int n from users where role='admin'");
        if (count.n <= 1) throw bad('The last administrator cannot be deleted. Add another administrator first.');
        await q('delete from collaborators where user_id=$1', [id]);
        await q("delete from users where id=$1 and role='admin'", [id]);
      });
      return ok(res), true;
    }

    /* comment moderation */
    if (r === 'GET /comments') {
      const f = q.get('filter') || 'reported';
      const rows = await all(`select c.*, u.name, u.email, u.avatar, u.banned_at, (select count(*)::int from comment_reports r where r.comment_id=c.id) reports
        from comments c join users u on u.id=c.user_id where ${f === 'reported' ? 'exists (select 1 from comment_reports r where r.comment_id=c.id)' : f === 'hidden' ? "c.status='hidden'" : 'true'}
        order by c.created_at desc limit 200`);
      return send(res, 200, rows), true;
    }
    if (m === 'PATCH' && seg[1] === 'comments' && seg[2]) {
      const b = await body(); if (!['visible', 'hidden'].includes(b.status)) throw bad('status must be visible or hidden');
      await db.query('update comments set status=$2 where id=$1', [Number(seg[2]), b.status]);
      if (b.status === 'visible') await db.query('delete from comment_reports where comment_id=$1', [Number(seg[2])]);
      return ok(res), true;
    }
    if (m === 'DELETE' && seg[1] === 'comments' && seg[2]) { await db.query('delete from comments where id=$1', [Number(seg[2])]); return ok(res), true; }
    if (m === 'POST' && seg[1] === 'users' && seg[2] && seg[3] === 'ban') {
      const b = await body(); const id = Number(seg[2]);
      await db.query('update users set banned_at = case when $2 then now() else null end where id=$1 and role <> $3', [id, Boolean(b.banned), 'admin']);
      if (b.banned) { await db.query('delete from sessions where user_id=$1', [id]); if (b.hideComments) await db.query("update comments set status='hidden' where user_id=$1", [id]); }
      return ok(res), true;
    }

    /* leaderboards */
    if (r === 'GET /scores') {
      const rows = await all('select * from scores where ($1::text is null or slug=$1) order by created_at desc limit 300', [q.get('slug') || null]);
      return send(res, 200, rows), true;
    }
    if (m === 'PATCH' && seg[1] === 'scores' && seg[2]) { const b = await body(); await db.query('update scores set hidden=$2 where id=$1', [Number(seg[2]), Boolean(b.hidden)]); return ok(res), true; }
    if (m === 'POST' && seg[1] === 'game-secret' && seg[2]) {
      const g = await rawGame(seg[2]); if (!g) throw bad('Unknown game');
      g.secret = token(24); await putContent('game', g.slug, g); return ok(res, { secret: g.secret }), true;
    }
    if (m === 'GET' && seg[1] === 'game-secret' && seg[2]) { const g = await rawGame(seg[2]); return send(res, 200, { secret: g?.secret || null }), true; }

    /* beta */
    if (r === 'GET /beta') {
      const rows = await all(`select b.*, u.name, u.email from beta_apps b join users u on u.id=b.user_id order by (b.status='pending') desc, b.created_at desc limit 500`);
      const games = (await Promise.all((await site()).games.map((g) => rawGame(g.slug)))).map((g) => ({ slug: g.slug, title: g.title, betaOpen: Boolean(g.betaOpen), builds: g.betaBuilds || {} }));
      return send(res, 200, { apps: rows, games }), true;
    }
    if (m === 'PATCH' && seg[1] === 'beta' && seg[2]) {
      const b = await body(); if (!['approved', 'declined', 'pending'].includes(b.status)) throw bad('Bad status');
      const a = await one('update beta_apps set status=$2, decided_at=now() where id=$1 returning *', [Number(seg[2]), b.status]); if (!a) throw bad('Not found');
      if (b.status === 'approved') {
        const u = await one('select email, name from users where id=$1', [a.user_id]); const g = await rawGame(a.slug);
        await mailer.queue({ to: u.email, kind: 'beta', subject: `You're in: ${g?.title || a.slug} beta`, intro: [`Hi ${u.name},`, `You've been approved for the ${g?.title || a.slug} beta. Your private download is waiting in your account.`, 'Beta builds can be unstable. Please report anything odd from the support page; that is the whole point!'],
          button: { label: 'Get the beta build', url: `${SITE_URL}/account#beta` }, outro: ["Please don't share the build publicly."] });
      }
      return ok(res), true;
    }
    if (m === 'POST' && seg[1] === 'beta-open' && seg[2]) { const g = await rawGame(seg[2]); const b = await body(); g.betaOpen = Boolean(b.open); await putContent('game', g.slug, g); return ok(res), true; }

    /* idea board review */
    if (seg[1] === 'ideas' || seg[1] === 'idea-notes') { adminOnly(); return ideas.adminApi(req, res, m, seg); }

    /* roadmap */
    if (r === 'POST /roadmap') {
      const b = await body(); if (!clean(b.title)) throw bad('Title is required');
      const id = b.id ? slugify(b.id) : slugify(b.title).slice(0, 50) + '-' + token(3).toLowerCase().replace(/[^a-z0-9]/g, '');
      await putContent('roadmap', id, { title: clean(b.title, 120), description: clean(b.description, 600), status: ['idea', 'planned', 'in-progress', 'done'].includes(b.status) ? b.status : 'idea', game: clean(b.game, 80) }, Number(b.sort) || 50);
      return ok(res, { id }), true;
    }
    if (m === 'DELETE' && seg[1] === 'roadmap' && seg[2]) { await db.query("delete from content where kind='roadmap' and id=$1", [seg[2]]); await db.query('delete from roadmap_votes where item_id=$1', [seg[2]]); return ok(res), true; }

    /* donations */
    if (r === 'GET /donations') {
      const rows = await all('select * from donations order by created_at desc limit 300');
      const t = await one("select coalesce(sum(amount),0)::bigint total, count(*)::int n from donations where status='success'");
      return send(res, 200, { ready: integ.paystackReady(), total: Number(t.total) / 100, count: t.n, rows }), true;
    }

    /* settings & discord */
    if (r === 'GET /settings') { const s = await settings(); return send(res, 200, { ...s, discordWebhook: s.discordWebhook ? s.discordWebhook.replace(/\/[\w-]+$/, '/••••••') : '', discordSet: Boolean(s.discordWebhook) }), true; }
    if (r === 'POST /settings') {
      const b = await body(); const patch = {};
      if (b.discordWebhook !== undefined) { if (b.discordWebhook && !integ.discordOk(b.discordWebhook)) throw bad('That is not a Discord webhook link.'); patch.discordWebhook = b.discordWebhook; }
      if (b.discord) patch.discord = { release: b.discord.release !== false, devlog: b.discord.devlog !== false, launch: b.discord.launch !== false, event: b.discord.event !== false };
      if (typeof b.whatsNew === 'boolean') patch.whatsNew = b.whatsNew;
      if (Array.isArray(b.supportAmounts)) patch.supportAmounts = b.supportAmounts.map(Number).filter((n) => n >= 1 && n <= 50000).slice(0, 6);
      if (b.supportGoal !== undefined) patch.supportGoal = Math.max(0, Number(b.supportGoal) || 0);
      await saveSettings(patch); return ok(res), true;
    }
    if (r === 'POST /discord/test') {
      const s = await settings(); if (!s.discordWebhook) throw bad('Add a Discord webhook link first.');
      await integ.discordPost(s.discordWebhook, { title: 'Chaos Games is connected', description: 'New releases, devlogs and launches will appear here.', link: SITE_URL });
      return ok(res), true;
    }

    /* application pipeline: art test task + submission */
    if (m === 'POST' && seg[1] === 'applications' && seg[2] && seg[3] === 'art-test') {
      const b = await body(); const row = await one("select * from inbox where id=$1 and kind='application'", [Number(seg[2])]); if (!row) throw bad('Application not found');
      const to = normEmail(row.data?.email); if (!emailOk(to)) throw bad('This applicant left no valid email.');
      const brief = clean(b.brief, 3000); if (brief.length < 20) throw bad('Write the art test brief first.');
      const days = Math.min(30, Math.max(1, Number(b.days) || 7)); const due = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
      const data = { ...row.data, artTest: { brief, days, dueAt: due, sentAt: new Date().toISOString() } };
      await db.query("update inbox set data=$2, status='test task' where id=$1", [row.id, JSON.stringify(data)]);
      await mailer.queue({ to, kind: 'application', subject: 'Your Chaos Games art test', intro: [`Hi ${row.data.name || ''},`.replace(' ,', ','), 'Thank you for applying to Chaos Games. The next step is a short paid-attention test so we can see how you work. Here is the brief:',
        ...brief.split(/\n+/).slice(0, 12)], bullets: [`Please send your result by ${due}.`, 'Reply to this email with a link (Google Drive, Dropbox, ArtStation, GitHub).', 'Tell us how long it took. Rough work is fine.'],
        outro: ['Questions? Just reply. Good luck!', 'Gad from Chaos Games'] });
      return ok(res, { dueAt: due, mailEnabled: mailer.configured() }), true;
    }
    if (m === 'POST' && seg[1] === 'applications' && seg[2] && seg[3] === 'submission') {
      const b = await body(); const row = await one("select * from inbox where id=$1 and kind='application'", [Number(seg[2])]); if (!row) throw bad('Application not found');
      if (b.url && !urlOk(b.url)) throw bad('Submission links must start with https://');
      const data = { ...row.data, artTest: { ...(row.data.artTest || {}), submission: b.url || '', score: Math.min(10, Math.max(0, Number(b.score) || 0)) || undefined, receivedAt: new Date().toISOString() } };
      await db.query("update inbox set data=$2, status=case when status='test task' then 'test received' else status end where id=$1", [row.id, JSON.stringify(data)]);
      return ok(res), true;
    }

    /* AI mail campaigns */
    if (r === 'GET /audiences') {
      const s = await site(); const counts = {};
      counts.newsletter = (await audience('newsletter')).length;
      for (const g of s.games) { counts[`wishlist:${g.slug}`] = (await audience(`wishlist:${g.slug}`)).length; counts[`beta:${g.slug}`] = (await audience(`beta:${g.slug}`)).length; }
      counts.collaborators = (await audience('collaborators')).length;
      return send(res, 200, { counts, games: s.games.map((g) => ({ slug: g.slug, title: g.title })) }), true;
    }
    if (r === 'POST /campaigns/preview') {
      const b = await body(); const d = ai.sanitizeEmail(b.payload || {}, SITE_URL);
      const { html } = renderEmail({ title: d.subject, ...d, intro: d.intro, logoSrc: '/assets/email-logo.png',
        footer: `You're receiving this because you subscribed to Chaos Games news. <a href="#" style="color:#8a8a9a">Unsubscribe</a>` });
      return send(res, 200, { html, subject: d.subject }), true;
    }
    if (r === 'POST /campaigns/send') {
      const b = await body(); const d = ai.sanitizeEmail(b.payload || {}, SITE_URL);
      if (!d.intro.length) throw bad('The email has no text yet.');
      if (b.test) {
        const to = normEmail(b.test); if (!emailOk(to)) throw bad('Enter a valid test email.');
        const email = await mailer.queue({ to, kind: 'test', subject: '[Test] ' + d.subject, ...d, footer: 'Test send from the Chaos Games dashboard.' });
        return ok(res, { test: true, mailEnabled: mailer.configured(), mailStatus: email.status }), true;
      }
      const list = await audience(String(b.audience || '')); if (!list.length) throw bad('Nobody is in that audience yet.');
      if (b.confirm !== list.length) throw bad(`Confirm sending to ${list.length} people.`, { needConfirm: list.length });
      const { id } = await one('insert into campaigns (subject, payload, audience, status, recipients, sent_at) values ($1,$2,$3,$4,$5, null) returning id', [d.subject, d, b.audience, 'queued', list.length]);
      await salt();
      for (const rcp of list) {
        await mailer.queue({ to: rcp.email, kind: 'campaign', campaignId: id, defer: true, subject: d.subject, ...d, intro: d.intro.map((x, i) => (i === 0 && rcp.name ? x.replace(/^Hi,?$/i, `Hi ${rcp.name},`) : x)),
          headers: rcp.unsub ? { 'List-Unsubscribe': `<${rcp.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
          footer: rcp.unsub ? `You're receiving this because you opted in to Chaos Games emails. <a href="${rcp.unsub}" style="color:#8a8a9a">Unsubscribe</a>` : 'Chaos Games studio message.' });
      }
      return ok(res, { campaign: id, recipients: list.length, mailEnabled: mailer.configured(), status: 'queued', remaining: list.length }), true;
    }
    if (r === 'GET /campaigns') { return send(res, 200, await all('select id, subject, audience, status, recipients, created_at, sent_at from campaigns order by id desc limit 50')), true; }
    return false;
  }

  /* =====================================================================
     Non-API pages: press kit zip
     ===================================================================== */
  async function page(req, res, url) {
    if (url.pathname === '/press/kit.zip') {
      const s = await site(); const files = [];
      for (const f of ['logo-full.png', 'logo-full-light.png', 'logo-wordmark.png', 'icon-512.png', 'og-image.jpg', 'chaos-hero.jpg']) {
        try { files.push({ name: `chaos-games-press-kit/${/logo|icon/.test(f) ? 'logos' : 'key-art'}/${f}`, data: await fsp.readFile(path.join(PUBLIC, 'assets', f)) }); } catch { /* optional */ }
      }
      for (const g of s.games.filter((x) => x.published !== false)) for (const [i, md] of (g.media || []).entries()) {
        if (md.type === 'image' && /^\/assets\/[\w./-]+$/.test(md.src)) try { files.push({ name: `chaos-games-press-kit/${g.slug}/screenshot-${i + 1}${path.extname(md.src)}`, data: await fsp.readFile(path.join(PUBLIC, md.src)) }); } catch { /* skip */ }
      }
      const st = s.studio;
      const sheet = [`CHAOS GAMES — PRESS FACT SHEET`, '', `Studio: ${st.name || 'Chaos Games'}`, `Founder: ${st.founder}`, `Based in: ${st.location || ''}`, `Website: ${SITE_URL}`,
        `Press contact: ${st.pressEmail || st.email || ''}`, '', st.founderBio || '', '', 'GAMES', ...s.games.filter((x) => x.published !== false).flatMap((g) => ['', `${g.title} — ${g.tagline}`, `Status: ${g.status}  ·  Version: ${g.currentVersion}  ·  Release: ${g.releaseDate || 'TBA'}`,
          `Platforms: ${Object.keys(g.builds || {}).join(', ')}`, g.description || '', `${SITE_URL}/games/${g.slug}`]), '', 'You may use these logos and screenshots in coverage of Chaos Games. Please do not alter the logo.'].join('\r\n');
      files.push({ name: 'chaos-games-press-kit/fact-sheet.txt', data: sheet });
      const buf = integ.zip(files);
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length, 'Content-Disposition': 'attachment; filename="chaos-games-press-kit.zip"', 'Cache-Control': 'no-cache' });
      res.end(buf); return true;
    }
    return false;
  }

  async function init() {
    await db.simple(await fsp.readFile(path.join(__dirname, 'schema2.sql'), 'utf8'));
    await engagement.init();
    await ideas.init();
  }

  return { init, api, adminApi, page, staff, can, previewOk: gameTools.previewOk, countDownloadEvent: gameTools.bump, deleteGame: gameTools.deleteGame, redirectFor: gameTools.redirectFor, collabGate, onRelease, onPost, onLaunch, settings,
    onSignup: engagement.onSignup, onVerified: engagement.onVerified };
}

module.exports = { createExtras };
