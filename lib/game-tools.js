'use strict';
/**
 * Admin tools around a game: draft preview links, safe slug rename, details history, update emails,
 * build info read from an APK, download statistics, and consent-only anonymous play counts.
 */
const crypto = require('crypto');
const { clean, bad, send, readJson, HttpError, slugify } = require('./util');
const GD = require('../public/js/game-details.js');

const PLATFORM_KEYS = ['android', 'windows', 'linux'];
const PREVIEW_MINUTES = 30;

function createGameTools(ctx) {
  const { db, mailer, rawGame, putContent, invalidate, unsubLink, SITE_URL, rate, salt } = ctx;
  const all = async (sql, p = []) => (await db.query(sql, p)).rows;
  const one = async (sql, p = []) => (await db.query(sql, p)).rows[0] || null;
  const ok = (res, data = {}) => { send(res, 200, { ok: true, ...data }); return true; };

  /* ---------- draft preview: a signed link that expires, so a draft can be checked without publishing ---------- */
  const sign = async (slug, exp) => crypto.createHmac('sha256', await salt()).update(`preview|${slug}|${exp}`).digest('hex').slice(0, 40);
  async function previewToken(slug) { const exp = Date.now() + PREVIEW_MINUTES * 60_000; return `${exp}.${await sign(slug, exp)}`; }
  async function previewOk(url, slug) {
    const t = String(url.searchParams.get('preview') || ''); const [exp, sig] = t.split('.');
    if (!exp || !sig || !(Number(exp) > Date.now())) return false;
    const want = await sign(slug, exp);
    return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
  }

  /* ---------- audience for "new version" emails: wishlisters and owners who allow update emails ---------- */
  async function updateAudience(slug, version) {
    const rows = await all(
      `select distinct on (u.email) u.id, u.email, u.name,
          (exists (select 1 from game_purchases p where p.user_id = u.id and p.slug = $1 and p.status = 'success')
            or exists (select 1 from game_grants g where g.user_id = u.id and g.slug = $1 and g.revoked_at is null)) as owner from users u
        where u.notify_updates and u.email_verified_at is not null and u.banned_at is null
          and (exists (select 1 from wishlists w where w.user_id = u.id and w.slug = $1)
            or exists (select 1 from game_purchases p where p.user_id = u.id and p.slug = $1 and p.status = 'success')
            or exists (select 1 from game_grants g where g.user_id = u.id and g.slug = $1 and g.revoked_at is null))
          and not exists (select 1 from update_sent s where s.email = u.email and s.slug = $1 and s.version = $2)
        order by u.email`, [slug, version]);
    return rows;
  }

  /* ---------- rename: move the game and everything that points at its slug, then redirect the old address ---------- */
  const SLUG_COLUMNS = [['wishlists', 'slug'], ['anon_wishlists', 'slug'], ['launch_alerts', 'slug'], ['downloads', 'slug'], ['tickets', 'game'],
    ['launch_sent', 'slug'], ['game_purchases', 'slug'], ['game_grants', 'slug'], ['game_promos', 'slug'], ['scores', 'slug'], ['beta_apps', 'slug'],
    ['event_rewards', 'game_slug'], ['events', 'reward_game'], ['game_auth_codes', 'game_slug'], ['game_access_tokens', 'game_slug'], ['update_sent', 'slug']];
  async function renameGame(from, to) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(to) || to.length > 60) throw bad('Use lowercase letters, numbers and single hyphens, up to 60 characters.');
    if (from === to) throw bad('That is already the slug.');
    const g = await rawGame(from); if (!g) throw new HttpError(404, 'Unknown game');
    if (await rawGame(to)) throw bad('Another game already uses that slug.');
    await db.tx(async (q) => {
      const { rows: [row] } = await q("select sort from content where kind='game' and id=$1", [from]);
      const moved = { ...g, slug: to, renamedFrom: [...new Set([...(g.renamedFrom || []), from])].slice(-10) };
      await q("insert into content (kind, id, data, sort) values ('game',$1,$2,$3)", [to, moved, row?.sort || 0]);
      await q("delete from content where kind='game' and id=$1", [from]);
      for (const old of moved.renamedFrom) await q(`insert into content (kind, id, data, sort) values ('redirect',$1,$2,0)
        on conflict (kind,id) do update set data=excluded.data, updated_at=now()`, [old, { to }]);
      await q("delete from content where kind='redirect' and id=$1", [to]);
      for (const [table, col] of SLUG_COLUMNS) await q(`update ${table} set ${col} = $2 where ${col} = $1`, [from, to]);
      await q("update comments set target = 'game:' || $2 where target = 'game:' || $1", [from, to]);
      await q('update collaborators set games = array_replace(games, $1, $2)', [from, to]);
      await q('update collab_invites set games = array_replace(games, $1, $2)', [from, to]);
      await q('update creator_profiles set games = array_replace(games, $1, $2)', [from, to]);
    });
    invalidate();
    return { slug: to };
  }

  /* ---------- delete a game and everything attached to it ---------- */
  // Records of real payments are kept for accounting, so a game that has been bought can only be unpublished.
  const blobFiles = (g) => {
    const out = []; const add = (u, priv) => { if (u && /blob\.vercel-storage\.com/.test(String(u))) out.push({ ref: u, priv: !!priv }); };
    for (const set of [g.builds, g.betaBuilds]) for (const b of Object.values(set || {})) { add(b.url, b.access === 'private'); if (b.access === 'private' && b.pathname) out.push({ ref: b.pathname, priv: true }); }
    add(g.cover); (g.media || []).forEach((m) => add(m.src));
    return out;
  };
  async function deletePlan(slug) {
    const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
    const count = async (sql, a = [slug]) => (await one(sql, a))?.n || 0;
    const sold = await count("select count(*)::int n from game_purchases where slug=$1 and status='success'")
      + await count("select count(*)::int n from game_grants where slug=$1");
    const counts = {
      wishlists: await count('select count(*)::int n from wishlists where slug=$1') + await count('select count(*)::int n from anon_wishlists where slug=$1'),
      downloads: await count('select count(*)::int n from downloads where slug=$1'),
      scores: await count('select count(*)::int n from scores where slug=$1'),
      comments: await count("select count(*)::int n from comments where target='game:'||$1"),
      devlogPosts: await count("select count(*)::int n from content where kind='post' and data->>'game'=$1"),
      betaRequests: await count('select count(*)::int n from beta_apps where slug=$1'),
    };
    return { g, sold, counts, files: blobFiles(g).length };
  }
  async function deleteGame(slug) {
    const { g, sold } = await deletePlan(slug);
    if (sold) throw bad(`${sold} purchase or grant record${sold === 1 ? '' : 's'} exist for this game. Payment records must be kept, so unpublish the game instead of deleting it.`);
    const files = blobFiles(g); const failed = [];
    await db.tx(async (q) => {
      await q("delete from content where kind='game' and id=$1", [slug]);
      await q("delete from content where kind='redirect' and (data->>'to'=$1 or id=$1)", [slug]);
      await q("delete from content where kind='post' and data->>'game'=$1", [slug]);
      for (const [table, col] of SLUG_COLUMNS) {
        if (table === 'events') await q(`update events set ${col} = null where ${col} = $1`, [slug]);
        else if (table !== 'game_purchases') await q(`delete from ${table} where ${col} = $1`, [slug]);
      }
      await q("delete from comments where target = 'game:' || $1", [slug]);
      await q('delete from telemetry_daily where slug = $1', [slug]);
      for (const t of ['collaborators', 'collab_invites', 'creator_profiles']) await q(`update ${t} set games = array_remove(games, $1)`, [slug]);
      await q("delete from game_purchases where slug=$1 and status <> 'success'", [slug]);
    });
    invalidate();
    // Uploaded files are removed after the records, so a storage problem never leaves a half-deleted game.
    for (const f of files) {
      try {
        const token = f.priv ? process.env.PAID_BLOB_READ_WRITE_TOKEN : process.env.BLOB_READ_WRITE_TOKEN;
        if (!token) { failed.push(f.ref); continue; }
        const { del } = await import('@vercel/blob'); await del(f.ref, { token });
      } catch { failed.push(f.ref); }
    }
    return { deleted: slug, filesRemoved: files.length - failed.length, filesLeft: failed.length };
  }
  async function redirectFor(slug) { const r = await one("select data from content where kind='redirect' and id=$1", [slug]); return r?.data?.to || null; }

  /* ---------- admin routes ---------- */
  async function adminApi(req, res, url, method, staff) {
    const p = url.pathname; if (!p.startsWith('/api/admin/game-tools/')) return false;
    if (!staff || !staff.admin) throw new HttpError(403, 'Only the studio admin can do that.');
    let m;

    if (method === 'GET' && p === '/api/admin/game-tools/stats') {
      const days = Math.min(Math.max(parseInt(url.searchParams.get('days'), 10) || 30, 1), 365);
      const perBuild = await all(`select slug, platform, coalesce(version,'') as version, count(*)::int as downloads, max(day)::text as last_day
        from downloads where day > current_date - $1::int group by 1,2,3 order by 4 desc limit 200`, [days]);
      const daily = await all(`select day::text as day, count(*)::int as downloads from downloads where day > current_date - $1::int group by 1 order by 1`, [days]);
      const play = await all(`select slug, version, platform, event, sum(n)::int as n from telemetry_daily where day > current_date - $1::int and event in ('launch','crash','install','check','session','playtime')
        group by 1,2,3,4 order by 1,2,3,4 limit 400`, [days]);
      const health = await all(`select slug, platform, event, sum(n)::int as n from telemetry_daily where day > current_date - $1::int and event like 'dl\\_%'
        group by 1,2,3 order by 1,2,3 limit 400`, [days]);
      return ok(res, { days, perBuild, daily, play, health });
    }
    if (method === 'GET' && p === '/api/admin/game-tools/template') {
      return ok(res, { json: GD.exampleText(), prompt: GD.promptText() });
    }
    if (!(m = /^\/api\/admin\/game-tools\/([a-z0-9-]+)\/([a-z-]+)$/.exec(p))) return false;
    const [, slug, action] = m;

    if (method === 'GET' && action === 'delete-plan') { const { sold, counts, files } = await deletePlan(slug); return ok(res, { sold, counts, files }); }
    if (method === 'POST' && action === 'delete') {
      const b = await readJson(req, 1024); if (clean(b.confirm, 60) !== slug) throw bad('Type the game slug to confirm.');
      return ok(res, await deleteGame(slug));
    }
    if (method === 'POST' && action === 'preview') {
      const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      return ok(res, { url: `/games/${slug}?preview=${await previewToken(slug)}`, minutes: PREVIEW_MINUTES });
    }
    if (method === 'POST' && action === 'rename') {
      const b = await readJson(req, 4096); const r = await renameGame(slug, slugify(clean(b.to, 80)));
      return ok(res, r);
    }
    if (method === 'GET' && action === 'history') {
      const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      return ok(res, { history: (g.detailsHistory || []).map((h) => ({ at: h.at, version: h.version || null, status: h.fields?.status || null, title: h.fields?.title || null })) });
    }
    if (method === 'POST' && action === 'restore') {
      const b = await readJson(req, 4096); const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      const snap = (g.detailsHistory || []).find((h) => h.at === clean(b.at, 40)); if (!snap) throw bad('That saved version no longer exists.');
      const next = GD.restoreSnapshot(g, snap.fields);
      next.detailsHistory = [GD.snapshotOf(g), ...(g.detailsHistory || [])].slice(0, 10); // restoring is itself undoable
      if (g.published !== undefined) next.published = g.published;
      await putContent('game', slug, next);
      return ok(res, { game: next });
    }
    if (method === 'GET' && action === 'update-audience') {
      const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      const version = clean(url.searchParams.get('version') || g.versions?.[0]?.version || g.currentVersion, 30);
      return ok(res, { version, recipients: (await updateAudience(slug, version)).length, delivery: mailer.configured() });
    }
    if (method === 'POST' && action === 'notify-update') {
      const b = await readJson(req, 4096); const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      if (g.published === false) throw bad('Publish the game before emailing players about it.');
      const version = clean(b.version, 30); const entry = (g.versions || []).find((v) => v.version === version);
      if (!entry) throw bad('Choose a version from the game’s release history.');
      await salt();
      const people = await updateAudience(slug, version); const link = `${SITE_URL}/games/${slug}`;
      for (const u of people) {
        const unsub = unsubLink('updates', u.id);
        await mailer.queue({ to: u.email, kind: 'update', subject: `${g.title} ${version} is out`, preheader: (entry.notes || [])[0] || `A new version of ${g.title} is available.`,
          headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          intro: [u.name ? `Hi ${u.name},` : 'Hi,', `${g.title} has been updated to version ${version}.`, ...(u.owner && g.store?.enabled ? ['This update is included in your purchase: there is nothing to pay. Sign in to your Chaos Games account and download it again.'] : [])],
          bullets: (entry.notes || []).slice(0, 8), button: { label: `See what's new`, url: link },
          footer: `You're receiving this because you own or wishlisted ${g.title}. <a href="${unsub}" style="color:#8a8a9a">Turn off update emails</a>` });
        await db.query('insert into update_sent (email, slug, version) values ($1,$2,$3) on conflict do nothing', [u.email, slug, version]);
      }
      return ok(res, { queued: people.length, delivered: mailer.configured() });
    }
    if (method === 'POST' && action === 'build-info') { // facts read from the file itself (an APK manifest); stored per platform
      const b = await readJson(req, 16 * 1024); const g = await rawGame(slug); if (!g) throw new HttpError(404, 'Unknown game');
      const platform = clean(b.platform, 20); if (!PLATFORM_KEYS.includes(platform)) throw bad('Unknown platform.');
      const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);
      const info = { ...(g.builds?.[platform]?.info || {}) };
      if (platform === 'android') {
        const pid = clean(b.packageId, 200); if (pid && !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(pid)) throw bad('That package ID is not valid.');
        if (pid) info.packageId = pid;
        if (num(b.versionCode) !== null) info.versionCode = num(b.versionCode);
        if (num(b.minSdk) !== null) info.minSdk = num(b.minSdk);
        if (num(b.targetSdk) !== null) info.targetSdk = num(b.targetSdk);
        if (Array.isArray(b.architectures)) info.architectures = b.architectures.map((x) => clean(x, 30)).filter(Boolean).slice(0, 8);
      } else throw bad('Only Android builds carry readable manifest details.');
      info.source = 'apk-manifest';
      g.builds = { ...(g.builds || {}), [platform]: { ...(g.builds?.[platform] || {}), info } };
      await putContent('game', slug, g);
      return ok(res, { info });
    }
    return false;
  }

  const bump = (slug, version, platform, event) => !PLATFORM_KEYS.includes(platform) ? Promise.resolve() : db.query(`insert into telemetry_daily (day, slug, version, platform, event, n) values (current_date,$1,$2,$3,$4,1)
    on conflict (day, slug, version, platform, event) do update set n = telemetry_daily.n + 1`, [slug, version || 'unknown', platform, event]);

  /* ---------- public: consent-only anonymous counts (no ids, no IP, no per-player rows) ---------- */
  async function api(req, res, url, method) {
    if (method === 'POST' && url.pathname === '/api/download-report') {
      // The player says whether a download they started worked. Anonymous daily totals only.
      rate(req, 'dlreport', 20, 60_000);
      const b = await readJson(req, 1024);
      const slug = clean(b.slug, 60); const platform = clean(b.platform, 20); const result = clean(b.result, 10);
      if (!['worked', 'problem'].includes(result) || !PLATFORM_KEYS.includes(platform)) throw bad('That report is not valid.');
      const g = await rawGame(slug); const ver = clean(g?.builds?.[platform]?.version || g?.currentVersion, 30);
      if (!g || !/^[0-9A-Za-z.+-]{1,30}$/.test(ver)) throw bad('Unknown game.');
      await bump(slug, ver, platform, 'dl_' + result);
      send(res, 204, ''); return true;
    }
    if (method !== 'POST' || url.pathname !== '/api/telemetry') return false;
    rate(req, 'telemetry', 60, 60_000);
    const b = await readJson(req, 2048);
    if (b.consent !== true) throw bad('Counts are only recorded when the player has agreed to share them.');
    const slug = clean(b.slug, 60); const version = clean(b.version, 30); const platform = clean(b.platform, 20); const event = clean(b.event, 20);
    if (!['launch', 'crash', 'install', 'session'].includes(event) || !PLATFORM_KEYS.includes(platform) || !/^[0-9A-Za-z.+-]{1,30}$/.test(version)) throw bad('That report is not valid.');
    if (!(await rawGame(slug))) throw bad('Unknown game.');
    const seconds = Math.round(Number(b.seconds));
    if (event === 'session' && (!Number.isFinite(seconds) || seconds < 5 || seconds > 43200)) throw bad('Session length must be between 5 seconds and 12 hours.');
    await db.query(`insert into telemetry_daily (day, slug, version, platform, event, n) values (current_date,$1,$2,$3,$4,1)
      on conflict (day, slug, version, platform, event) do update set n = telemetry_daily.n + 1`, [slug, version, platform, event]);
    if (event === 'session') {
      // A finished play session: its length in whole seconds is added to the day's play-time total.
      await db.query(`insert into telemetry_daily (day, slug, version, platform, event, n) values (current_date,$1,$2,$3,'playtime',$4)
        on conflict (day, slug, version, platform, event) do update set n = telemetry_daily.n + $4`, [slug, version, platform, seconds]);
    }
    send(res, 204, ''); return true;
  }

  return { api, adminApi, previewOk, redirectFor, previewToken, bump, deleteGame };
}

module.exports = { createGameTools };
