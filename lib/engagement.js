'use strict';
const crypto = require('crypto');
const U = require('./util');
const { clean, slugify, token, sha256, bad, send, readJson, HttpError } = U;
const { pgArray } = require('./pg');

const REWARD_TYPES = new Set(['premium_feature', 'full_game_access', 'custom']);
const EVENT_STATUSES = new Set(['draft', 'open', 'closed', 'completed']);

function cookieValue(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0 || part.slice(0, i).trim() !== name) continue;
    try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return ''; }
  }
  return '';
}
function isDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const d = new Date(String(value) + 'T00:00:00.000Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function safePushPath(value) {
  const s = String(value || '/events');
  return s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') && !/[\r\n]/.test(s) ? s.slice(0, 500) : '/events';
}
function makeReferralCode() { return crypto.randomBytes(6).toString('hex').toUpperCase(); }

/* Mark one registration as a winner and create (or reset) its pending non-cash reward. Must run inside a transaction. */
async function makeWinner(q, event, userId) {
  const { rows: [award] } = await q("insert into event_rewards(event_slug,user_id,reward_type,reward_title,game_slug,feature_code,reward_description,claim_instructions,status) " +
    "values($1,$2,$3,$4,$5,$6,$7,$8,'pending') on conflict(event_slug,user_id) do update set reward_type=excluded.reward_type," +
    "reward_title=excluded.reward_title,game_slug=excluded.game_slug,feature_code=excluded.feature_code,reward_description=excluded.reward_description," +
    "claim_instructions=excluded.claim_instructions," +
    "status=case when event_rewards.status='granted' then 'granted' else 'pending' end," +
    "revoked_at=null,granted_by=case when event_rewards.status='granted' then event_rewards.granted_by else null end," +
    "granted_at=case when event_rewards.status='granted' then event_rewards.granted_at else null end returning *",
    [event.slug, userId, event.reward_type, event.reward_title, event.reward_game, event.reward_feature, event.reward_description, event.reward_instructions]);
  await q("update event_registrations set status='winner' where event_slug=$1 and user_id=$2", [event.slug, userId]);
  return award;
}

function createEngagement(ctx) {
  const { db, auth, mailer, findGame, SITE_URL, salt, rate } = ctx;
  const one = async (sql, p = []) => (await db.query(sql, p)).rows[0] || null;
  const all = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ok = (res, data = {}, status = 200) => { send(res, status, Object.assign({ ok: true }, data)); return true; };
  const fail = (res, status, message) => { send(res, status, { error: message }); return true; };
  const userFor = async (req) => {
    const u = await auth.load(req);
    if (!u) throw new HttpError(401, 'Please sign in first.');
    if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
    return u;
  };
  const validDateTime = (value, label) => {
    if (value === undefined || value === null || value === '') return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw bad('Enter a valid ' + label + '.');
    return d.toISOString();
  };
  const eventView = (r) => ({
    slug: r.slug, title: r.title, summary: r.summary, description: r.description, status: r.status,
    startsAt: r.starts_at, endsAt: r.ends_at, registrationOpensAt: r.registration_opens_at,
    registrationClosesAt: r.registration_closes_at, maxParticipants: r.max_participants,
    participants: Number(r.participants || 0), registered: Boolean(r.registered),
    rewardTitle: r.reward_title, rewardDescription: r.reward_description, rewardType: r.reward_type
  });

  let pushClient = null;
  let pushChecked = false;
  function webPush() {
    if (pushChecked) return pushClient;
    pushChecked = true;
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) return null;
    try {
      pushClient = require('web-push');
      pushClient.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
      return pushClient;
    } catch (e) {
      console.error('[engagement] Web Push unavailable:', e.message);
      pushClient = null;
      return null;
    }
  }
  async function sendPush(subscription, payload) {
    const client = webPush();
    if (!client) throw new Error('Web Push is not configured.');
    return client.sendNotification(subscription, JSON.stringify(payload), { TTL: 300, urgency: 'normal' });
  }
  const pushStatus = (e) => Number(e && (e.statusCode || e.status) || 0);

  async function ensureReferralCode(userId) {
    let row = await one('select code from referral_codes where user_id=$1', [userId]);
    if (row) return row.code;
    for (let i = 0; i < 4; i++) {
      try {
        await db.query('insert into referral_codes(user_id,code) values($1,$2) on conflict(user_id) do nothing', [userId, makeReferralCode()]);
        row = await one('select code from referral_codes where user_id=$1', [userId]);
        if (row) return row.code;
      } catch (e) { if (e.code !== '23505') throw e; }
    }
    throw new Error('Could not allocate a referral code.');
  }
  async function referralStats(userId) {
    const code = await ensureReferralCode(userId);
    const stats = await one('select (select count(*)::int from referral_visits where code=$1) visits,' +
      '(select count(*)::int from referral_signups where code=$1) signups,' +
      '(select count(*)::int from referral_signups where code=$1 and verified_at is not null) verified_signups', [code]);
    return { code, url: SITE_URL + '/?ref=' + encodeURIComponent(code), visits: stats.visits,
      signups: stats.signups, verifiedSignups: stats.verified_signups };
  }
  async function onSignup(userId, req, res) {
    const code = clean(cookieValue(req && req.headers && req.headers.cookie, 'cg_ref'), 24).toUpperCase();
    if (code) {
      try {
        await db.query('insert into referral_signups(code,referrer_id,referred_user_id,verified_at) ' +
          'select rc.code,rc.user_id,u.id,case when u.email_verified_at is not null then now() else null end ' +
          'from referral_codes rc join users u on u.id=$2 where rc.code=$1 and rc.user_id<>u.id ' +
          'on conflict(referred_user_id) do nothing', [code, userId]);
      } catch (e) { console.error('[engagement] referral attribution:', e.message); }
    }
    if (res && res.setHeader) {
      const previous = res.getHeader('Set-Cookie');
      const cookies = previous ? (Array.isArray(previous) ? previous : [previous]) : [];
      const secure = req && (req.headers['x-forwarded-proto'] === 'https' || req.socket && req.socket.encrypted);
      cookies.push('cg_ref=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
      res.setHeader('Set-Cookie', cookies);
    }
  }
  async function onVerified(userId) {
    try { await db.query('update referral_signups set verified_at=coalesce(verified_at,now()) where referred_user_id=$1', [userId]); }
    catch (e) { console.error('[engagement] referral verification:', e.message); }
  }

  async function api(req, res, url, method) {
    const path = url.pathname;
    const query = url.searchParams;
    let m;

    if (method === 'GET' && path === '/api/referrals/visit') {
      const code = clean(query.get('code'), 24).toUpperCase();
      if (!/^[A-F0-9]{12}$/.test(code) || !(await one('select user_id from referral_codes where code=$1', [code])))
        return fail(res, 404, 'Referral link not found.');
      if (rate) rate(req, 'referral-visit', 60);
      const visitor = crypto.createHmac('sha256', await salt())
        .update(String(U.ipOf(req) || 'unknown') + '|' + code + '|' + new Date().toISOString().slice(0, 10)).digest('hex');
      await db.query('insert into referral_visits(code,visitor_hash,visit_day) values($1,$2,current_date) on conflict do nothing', [code, visitor]);
      const secure = req.headers['x-forwarded-proto'] === 'https' || req.socket && req.socket.encrypted;
      res.setHeader('Set-Cookie', 'cg_ref=' + encodeURIComponent(code) + '; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
      return ok(res, { captured: true });
    }
    if (method === 'GET' && path === '/api/referrals/me') {
      const u = await userFor(req);
      return ok(res, { referral: await referralStats(u.id) });
    }

    if (method === 'GET' && path === '/api/events') {
      const u = await auth.load(req);
      const rows = await all('select e.*,count(r.user_id)::int participants,' +
        'coalesce(bool_or(r.user_id=$1::uuid),false) registered from events e ' +
        'left join event_registrations r on r.event_slug=e.slug ' +
        "where e.status in ('open','closed','completed') group by e.slug order by e.starts_at nulls last,e.created_at desc",
        [u ? u.id : null]);
      const winners = await all("select event_slug, in_game_name from event_registrations where status='winner' and event_slug = any($1::text[]) order by created_at",
        [pgArray(rows.map((r) => r.slug))]);
      return ok(res, { events: rows.map((r) => Object.assign(eventView(r), { winners: winners.filter((w) => w.event_slug === r.slug).map((w) => w.in_game_name) })) });
    }
    if (method === 'GET' && path === '/api/me/rewards') {
      const u = await userFor(req);
      const rewards = await all('select id,event_slug,reward_type,reward_title,game_slug,feature_code,reward_description,' +
        'claim_instructions,status,granted_at,revoked_at,audit_note from event_rewards where user_id=$1 order by created_at desc', [u.id]);
      return ok(res, { rewards });
    }
    if (method === 'GET' && (m = /^\/api\/me\/entitlements\/([a-z0-9-]+)$/.exec(path))) {
      const u = await userFor(req);
      if (!(await findGame(m[1]))) return fail(res, 404, 'Unknown game.');
      const rewards = await all("select reward_type,feature_code,reward_title,granted_at from event_rewards " +
        "where user_id=$1 and game_slug=$2 and status='granted' and reward_type in ('premium_feature','full_game_access')",
        [u.id, m[1]]);
      return ok(res, { game: m[1], fullGameAccess: rewards.some((r) => r.reward_type === 'full_game_access'),
        premiumFeatures: [...new Set(rewards.filter((r) => r.reward_type === 'premium_feature').map((r) => r.feature_code).filter(Boolean))] });
    }
    if (method === 'POST' && (m = /^\/api\/events\/([a-z0-9-]+)\/register$/.exec(path))) {
      const u = await userFor(req);
      if (!u.email_verified_at) throw bad('Verify your email before registering for an event.');
      if (rate) rate(req, 'event-register', 8);
      const b = await readJson(req, 32 * 1024);
      const inGameName = clean(b.inGameName || u.name, 40).trim();
      const teamName = clean(b.teamName, 60).trim();
      if (inGameName.length < 2) throw bad('Enter the in-game name you will use for this event.');
      const registration = await db.tx(async (q) => {
        const { rows: [event] } = await q('select * from events where slug=$1 for update', [m[1]]);
        if (!event || event.status !== 'open') throw bad('Registration is not open for this event.');
        const now = Date.now();
        if (event.registration_opens_at && new Date(event.registration_opens_at).getTime() > now) throw bad('Registration has not opened yet.');
        if (event.registration_closes_at && new Date(event.registration_closes_at).getTime() < now) throw bad('Registration has closed.');
        if (event.starts_at && new Date(event.starts_at).getTime() < now) throw bad('This event has already started.');
        const { rows: [already] } = await q('select id from event_registrations where event_slug=$1 and user_id=$2', [m[1],u.id]);
        if (already) throw bad('You are already registered for this event.');
        const { rows: [taken] } = await q('select 1 x from event_registrations where event_slug=$1 and lower(in_game_name)=lower($2)', [m[1], inGameName]);
        if (taken) throw bad('That in-game name is already taken in this event. Use the exact name you play with, or add a number.');
        if (event.max_participants) {
          const { rows: [count] } = await q("select count(*)::int n from event_registrations where event_slug=$1 and status<>'disqualified'", [m[1]]);
          if (count.n >= event.max_participants) throw bad('This event has reached its participant limit.');
        }
        const { rows: [created] } = await q('insert into event_registrations(event_slug,user_id,in_game_name,team_name) ' +
          'values($1,$2,$3,$4) returning id,event_slug,user_id,in_game_name,team_name,status,created_at',
          [m[1], u.id, inGameName, teamName]);
        return created;
      });
      const discord = notifyDiscord ? await notifyDiscord('event', { title: `New registration · ${registration.event_slug}`, description: 'A player has registered for a Chaos Games community event.', link: `${SITE_URL}/events`, color: 0x1fe3ff }) : { status: 'skipped', reason: 'not_configured' };
      return ok(res, { registration, discord }, 201);
    }

    if (method === 'DELETE' && (m = /^\/api\/events\/([a-z0-9-]+)\/register$/.exec(path))) {
      const u = await userFor(req);
      const event = await one('select status, starts_at from events where slug=$1', [m[1]]);
      if (!event) return fail(res, 404, 'Event not found.');
      if (event.status === 'completed' || (event.starts_at && new Date(event.starts_at).getTime() <= Date.now())) throw bad('You can no longer cancel because the event has started.');
      const gone = await one("delete from event_registrations where event_slug=$1 and user_id=$2 and status='registered' returning id", [m[1], u.id]);
      if (!gone) throw bad('You are not registered for this event.');
      return ok(res, { cancelled: true });
    }

    if (method === 'GET' && path === '/api/push/config') {
      const enabled = Boolean(webPush());
      return ok(res, { enabled, publicKey: enabled ? process.env.VAPID_PUBLIC_KEY : null });
    }
    if (method === 'POST' && path === '/api/push/subscription') {
      const u = await userFor(req);
      if (!u.email_verified_at) throw bad('Verify your email before enabling notifications.');
      if (!webPush()) return fail(res, 503, 'Push notifications are not configured on this site yet.');
      if (rate) rate(req, 'push-subscribe', 5);
      const b = await readJson(req, 32 * 1024);
      const sub = b.subscription || {};
      const endpoint = String(sub.endpoint || '');
      let endpointHost = '';
      try { endpointHost = new URL(endpoint).hostname.toLowerCase(); } catch { endpointHost = ''; }
      const trustedPushHost = endpointHost === 'fcm.googleapis.com' || endpointHost === 'android.googleapis.com' ||
        endpointHost === 'web.push.apple.com' || endpointHost.endsWith('.push.services.mozilla.com') || endpointHost.endsWith('.notify.windows.com');
      if (!/^https:\/\//i.test(endpoint) || endpoint.length > 2048 || !trustedPushHost ||
          !/^[A-Za-z0-9_-]{40,256}$/.test(String(sub.keys && sub.keys.p256dh || '')) ||
          !/^[A-Za-z0-9_-]{8,128}$/.test(String(sub.keys && sub.keys.auth || ''))) throw bad('The browser returned an invalid push subscription.');
      const saved = await one('insert into push_subscriptions(endpoint,user_id,subscription) values($1,$2,$3::jsonb) ' +
        'on conflict(endpoint) do update set subscription=excluded.subscription,verified_at=null,disabled_at=null,last_error=null,updated_at=now() ' +
        'where push_subscriptions.user_id=excluded.user_id returning endpoint', [endpoint, u.id, JSON.stringify(sub)]);
      if (!saved) throw new HttpError(409, 'This browser notification subscription is already linked to another account.');
      try {
        await sendPush(sub, { title: 'Chaos Games notifications enabled', body: 'This device has passed the notification delivery check.',
          url: '/notifications', tag: 'cg-push-verification' });
        await db.query('update push_subscriptions set verified_at=now(),last_verified_at=now(),last_error=null,updated_at=now() where endpoint=$1 and user_id=$2', [endpoint, u.id]);
        await db.query('update users set notify_challenges=true where id=$1', [u.id]);
        return ok(res, { verified: true, message: 'The push service accepted the verification notification.' });
      } catch (e) {
        const status = pushStatus(e);
        if (status === 404 || status === 410) await db.query('delete from push_subscriptions where endpoint=$1 and user_id=$2', [endpoint, u.id]);
        else await db.query('update push_subscriptions set last_error=$2,updated_at=now() where endpoint=$1 and user_id=$3', [endpoint, clean(e.message, 300), u.id]);
        console.error('[engagement] push verification failed:', status || e.message);
        return fail(res, 502, 'The push service could not verify this device. Check browser permission and try again.');
      }
    }
    if (method === 'DELETE' && path === '/api/push/subscription') {
      const u = await userFor(req);
      const b = await readJson(req, 8 * 1024);
      if (b.endpoint) await db.query('delete from push_subscriptions where endpoint=$1 and user_id=$2', [String(b.endpoint).slice(0, 2048), u.id]);
      else await db.query('delete from push_subscriptions where user_id=$1', [u.id]);
      await db.query('update users set notify_challenges=false where id=$1', [u.id]);
      return ok(res, { disabled: true });
    }

    if (method === 'GET' && path === '/api/creator/me') {
      const u = await userFor(req);
      const profile = await one('select handle,display_name,title,bio,games,created_at from creator_profiles where user_id=$1 and active=true', [u.id]);
      if (!profile) return fail(res, 403, 'A creator profile has not been enabled for this account.');
      const referrals = await referralStats(u.id);
      const stats = await one("select " +
        "(select count(*)::int from content where kind='post' and data->>'createdByUserId'=$1) posts," +
        "(select coalesce(sum(views),0)::int from pageviews where path in (select '/devlog/'||id from content where kind='post' and data->>'createdByUserId'=$1 union select '/devlog/'||coalesce(data->>'slug',id) from content where kind='post' and data->>'createdByUserId'=$1)) post_views," +
        "(select count(*)::int from comments where user_id=$1) comments," +
        "(select count(*)::int from event_registrations where user_id=$1) event_entries," +
        "(select count(*)::int from event_registrations where user_id=$1 and status='winner') event_wins," +
        "(select count(*)::int from downloads where slug=any($2::text[])) game_downloads," +
        "(select count(*)::int from referral_signups where referrer_id=$1) referral_signups," +
        "(select count(*)::int from referral_signups where referrer_id=$1 and verified_at is not null) verified_referrals",
        [u.id, pgArray(profile.games || [])]);
      const posts = await all("select id,data->>'title' title,data->>'date' date,updated_at from content " +
        "where kind='post' and data->>'createdByUserId'=$1 order by updated_at desc limit 20", [u.id]);
      return ok(res, { profile, stats, referrals, posts });
    }
    if (method === 'GET' && (m = /^\/api\/creators\/([a-z0-9-]+)$/.exec(path))) {
      const profile = await one('select p.handle,p.display_name,p.title,p.bio,p.games,u.avatar from creator_profiles p ' +
        'join users u on u.id=p.user_id where p.handle=$1 and p.active=true', [m[1]]);
      if (!profile) return fail(res, 404, 'Creator not found.');
      const posts = await all("select id,data->>'title' title,data->>'date' date from content where kind='post' " +
        "and data->>'createdByUserId'=(select user_id::text from creator_profiles where handle=$1) order by updated_at desc limit 20", [m[1]]);
      return ok(res, { profile, posts });
    }

    if (method === 'POST' && path === '/api/game-auth/code') {
      const u = await userFor(req);
      if (!u.email_verified_at) throw bad('Verify your email before connecting a game.');
      if (rate) rate(req, 'game-auth-code', 8);
      const b = await readJson(req, 8 * 1024);
      const game = clean(b.game, 80).toLowerCase();
      if (!(await findGame(game))) throw bad('Unknown game.');
      const code = token(32);
      await db.query('insert into game_auth_codes(code_hash,user_id,game_slug,expires_at) values($1,$2,$3,now()+interval \'5 minutes\')',
        [sha256(code), u.id, game]);
      return ok(res, { code, game, expiresInSeconds: 300 });
    }
    if (method === 'POST' && path === '/api/game-auth/exchange') {
      if (rate) rate(req, 'game-auth-exchange', 10);
      const b = await readJson(req, 8 * 1024);
      const code = String(b.code || '');
      if (code.length < 24 || code.length > 128) throw bad('Invalid or expired authorization code.');
      const access = token(32);
      const result = await db.tx(async (q) => {
        const { rows: [entry] } = await q('select * from game_auth_codes where code_hash=$1 and used_at is null and expires_at>now() for update', [sha256(code)]);
        if (!entry) throw new HttpError(401, 'Invalid or expired authorization code.');
        await q('update game_auth_codes set used_at=now() where code_hash=$1', [entry.code_hash]);
        await q('insert into game_access_tokens(token_hash,user_id,game_slug,expires_at) values($1,$2,$3,now()+interval \'30 days\')',
          [sha256(access), entry.user_id, entry.game_slug]);
        return { game: entry.game_slug };
      });
      return ok(res, { accessToken: access, game: result.game, expiresInDays: 30 });
    }
    if (method === 'GET' && path === '/api/game/entitlements') {
      const bearer = /^Bearer\s+([A-Za-z0-9_-]{20,128})$/i.exec(String(req.headers.authorization || ''));
      if (!bearer) return fail(res, 401, 'Game authorization token required.');
      const session = await one('select t.user_id,t.game_slug from game_access_tokens t join users u on u.id=t.user_id ' +
        'where t.token_hash=$1 and t.revoked_at is null and t.expires_at>now() and u.banned_at is null and u.email_verified_at is not null', [sha256(bearer[1])]);
      if (!session) return fail(res, 401, 'Game authorization token is invalid or expired.');
      const rewards = await all("select reward_type,feature_code from event_rewards where user_id=$1 and game_slug=$2 " +
        "and status='granted' and reward_type in ('premium_feature','full_game_access')", [session.user_id, session.game_slug]);
      // A purchase, a gift or an event reward all count: this is the licence check a paid build makes when it starts.
      const owned = ctx.owns ? Boolean(await ctx.owns(session.user_id, session.game_slug)) : false;
      return ok(res, { game: session.game_slug, owned, checkedAt: new Date().toISOString(), fullGameAccess: owned || rewards.some((r) => r.reward_type === 'full_game_access'),
        premiumFeatures: [...new Set(rewards.filter((r) => r.reward_type === 'premium_feature').map((r) => r.feature_code).filter(Boolean))] });
    }

    if (method === 'GET' && path === '/api/cron/daily-challenge') {
      const secret = process.env.CRON_SECRET;
      if (!secret) return fail(res, 503, 'Daily challenge notifications are not configured.');
      const actual = Buffer.from(String(req.headers.authorization || ''));
      const expected = Buffer.from('Bearer ' + secret);
      if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return fail(res, 401, 'Unauthorized.');
      if (!webPush()) return fail(res, 503, 'Push notifications are not configured.');
      const challenge = await one('select challenge_date,title,body,url from daily_challenges where challenge_date=current_date and active=true');
      if (!challenge) return ok(res, { sent: 0, skipped: true, reason: 'No published challenge for today.' });
      const subscriptions = await all('select p.endpoint,p.subscription,p.user_id from push_subscriptions p ' +
        'join users u on u.id=p.user_id where p.verified_at is not null and p.disabled_at is null ' +
        'and u.notify_challenges=true and u.banned_at is null');
      let sent = 0; let skipped = 0; let expired = 0; let failed = 0;
      for (const sub of subscriptions) {
        const claimed = await one("insert into push_deliveries(endpoint,user_id,challenge_date,status) values($1,$2,$3,'sending') " +
          "on conflict(endpoint,challenge_date) do update set status='sending',error=null,updated_at=now() " +
          "where push_deliveries.status='failed' or (push_deliveries.status='sending' and push_deliveries.updated_at<now()-interval '15 minutes') returning id", [sub.endpoint, sub.user_id, challenge.challenge_date]);
        if (!claimed) { skipped++; continue; }
        try {
          await sendPush(sub.subscription, { title: challenge.title, body: challenge.body, url: safePushPath(challenge.url),
            tag: 'daily-challenge-' + String(challenge.challenge_date) });
          await db.query("update push_deliveries set status='sent',sent_at=now(),error=null,updated_at=now() where id=$1", [claimed.id]);
          sent++;
        } catch (e) {
          const status = pushStatus(e);
          if (status === 404 || status === 410) {
            await db.query('delete from push_subscriptions where endpoint=$1', [sub.endpoint]);
            await db.query("update push_deliveries set status='expired',error='Push endpoint expired',updated_at=now() where id=$1", [claimed.id]);
            expired++;
          } else {
            await db.query("update push_deliveries set status='failed',error=$2,updated_at=now() where id=$1", [claimed.id, clean(e.message,300)]);
            failed++;
          }
        }
      }
      return ok(res, { challengeDate: challenge.challenge_date, sent, skipped, expired, failed, verifiedDevices: subscriptions.length });
    }
    return false;
  }

  async function adminApi(req, res, url, method, seg, staff) {
    const path = url.pathname;
    if (!path.startsWith('/api/admin/')) return false;
    if (!staff || !staff.admin) return false;
    const adminId = staff.user && staff.user.id || null;
    let m;

    if (method === 'POST' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)\/draw$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const mode = b.mode === 'leaderboard' ? 'leaderboard' : 'random';
      const result = await db.tx(async (q) => {
        const { rows: [event] } = await q('select * from events where slug=$1 for update',[m[1]]);
        if (!event) throw new HttpError(404,'Event not found.');
        if (event.status === 'draft') throw bad('Publish the event before drawing winners.');
        const { rows: [have] } = await q("select count(*)::int n from event_registrations where event_slug=$1 and status='winner'",[m[1]]);
        const slots = event.winner_count - have.n;
        if (slots <= 0) throw bad('This event already has all of its winners.');
        let pool;
        if (mode === 'leaderboard') {
          const game = clean(b.game || event.reward_game, 80).toLowerCase();
          if (!game || !(await findGame(game))) throw bad('Pick the game whose leaderboard decides the winners.');
          const board = clean(b.board || 'main', 60) || 'main';
          if (!event.starts_at || !event.ends_at) throw bad('Set the event start and end time so scores can be counted.');
          ({ rows: pool } = await q("select r.user_id, r.in_game_name, max(s.score)::bigint as score from event_registrations r join scores s on lower(s.name)=lower(r.in_game_name) " +
            "and s.slug=$2 and s.board=$3 and s.hidden=false and s.created_at between $4 and $5 join users u on u.id=r.user_id " +
            "where r.event_slug=$1 and r.status='registered' and u.banned_at is null and u.email_verified_at is not null group by r.user_id, r.in_game_name order by score desc limit $6",
            [m[1], game, board, event.starts_at, event.ends_at, slots]));
          if (!pool.length) throw bad('No registered player has a score in that time window yet.');
        } else {
          const { rows } = await q("select r.user_id, r.in_game_name from event_registrations r join users u on u.id=r.user_id where r.event_slug=$1 and r.status='registered' and u.banned_at is null and u.email_verified_at is not null",[m[1]]);
          if (!rows.length) throw bad('There are no eligible (email-verified) registrations to draw from.');
          for (let i = rows.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [rows[i], rows[j]] = [rows[j], rows[i]]; }
          pool = rows.slice(0, slots);
        }
        for (const w of pool) await makeWinner(q, event, w.user_id);
        const picked = pool.map((w) => ({ userId: w.user_id, inGameName: w.in_game_name, score: w.score === undefined ? null : String(w.score) }));
        await q('insert into event_draws(event_slug,mode,picked,created_by) values($1,$2,$3::jsonb,$4)',[m[1],mode,JSON.stringify(picked),adminId]);
        return { mode, picked };
      });
      return ok(res, result);
    }

    if (method === 'GET' && path === '/api/admin/events') {
      const events = await all('select e.*,(select count(*)::int from event_registrations r where r.event_slug=e.slug) participants,' +
        "(select count(*)::int from event_registrations r where r.event_slug=e.slug and r.status='winner') winners " +
        'from events e order by e.created_at desc');
      return ok(res, { events });
    }
    if (method === 'POST' && path === '/api/admin/events') {
      const b = await readJson(req, 32 * 1024);
      const title = clean(b.title,120).trim();
      const slug = slugify(b.slug || title).slice(0,70);
      const status = EVENT_STATUSES.has(b.status) ? b.status : 'draft';
      const type = String(b.rewardType || '');
      if (!title || !slug) throw bad('Enter an event title.');
      if (await one('select slug from events where slug=$1', [slug])) throw bad('An event with that address already exists. Choose another title.');
      if (!REWARD_TYPES.has(type)) throw bad('Choose a non-cash reward type.');
      const rewardTitle = clean(b.rewardTitle,120).trim();
      const rewardDescription = clean(b.rewardDescription,1000).trim();
      if (!rewardTitle || !rewardDescription) throw bad('Describe the non-cash reward.');
      const rewardGame = clean(b.rewardGame,80).toLowerCase() || null;
      const feature = clean(b.rewardFeature,100).toLowerCase() || null;
      if ((type === 'premium_feature' || type === 'full_game_access') && (!rewardGame || !(await findGame(rewardGame))))
        throw bad('Select an existing game for this reward.');
      if (type === 'premium_feature' && !feature) throw bad('Enter the game feature code to unlock.');
      const open = validDateTime(b.registrationOpensAt,'registration opening date');
      const close = validDateTime(b.registrationClosesAt,'registration closing date');
      const start = validDateTime(b.startsAt,'event start date');
      const end = validDateTime(b.endsAt,'event end date');
      if (open && close && new Date(open) >= new Date(close)) throw bad('Registration must close after it opens.');
      if (start && end && new Date(start) >= new Date(end)) throw bad('The event must end after it starts.');
      if (close && start && new Date(close) > new Date(start)) throw bad('Registration must close before the event starts.');
      const max = b.maxParticipants ? Math.max(1,Math.min(50000,Math.floor(Number(b.maxParticipants) || 1))) : null;
      const winners = Math.max(1,Math.min(50,Math.floor(Number(b.winnerCount) || 1)));
      const event = await one('insert into events(slug,title,summary,description,status,registration_opens_at,registration_closes_at,starts_at,ends_at,' +
        'max_participants,reward_type,reward_title,reward_game,reward_feature,reward_description,reward_instructions,winner_count,created_by) ' +
        'values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning *',
        [slug,title,clean(b.summary,240),clean(b.description,4000),status,open,close,start,end,max,type,rewardTitle,rewardGame,feature,
          rewardDescription,clean(b.rewardInstructions,1500),winners,adminId]);
      return ok(res, { event }, 201);
    }
    if (method === 'PATCH' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)$/.exec(path))) {
      const b = await readJson(req,16 * 1024);
      const current = await one('select * from events where slug=$1',[m[1]]);
      if (!current) return fail(res,404,'Event not found.');
      const has = (k) => b[k] !== undefined;
      const status = has('status') ? b.status : current.status;
      if (!EVENT_STATUSES.has(status)) throw bad('Invalid event status.');
      const title = has('title') ? clean(b.title,120).trim() : current.title;
      if (!title) throw bad('Event title is required.');
      const pick = (k, label, col) => has(k) ? validDateTime(b[k], label) : current[col];
      const open = pick('registrationOpensAt','registration opening date','registration_opens_at');
      const close = pick('registrationClosesAt','registration closing date','registration_closes_at');
      const start = pick('startsAt','event start date','starts_at');
      const end = pick('endsAt','event end date','ends_at');
      const t = (v) => v ? new Date(v).getTime() : null;
      if (t(open) && t(close) && t(open) >= t(close)) throw bad('Registration must close after it opens.');
      if (t(start) && t(end) && t(start) >= t(end)) throw bad('The event must end after it starts.');
      if (t(close) && t(start) && t(close) > t(start)) throw bad('Registration must close before the event starts.');
      let max = current.max_participants;
      if (has('maxParticipants')) max = b.maxParticipants ? Math.max(1,Math.min(50000,Math.floor(Number(b.maxParticipants) || 1))) : null;
      const winners = has('winnerCount') ? Math.max(1,Math.min(50,Math.floor(Number(b.winnerCount) || 1))) : current.winner_count;
      const rewardTitle = has('rewardTitle') ? clean(b.rewardTitle,120).trim() : current.reward_title;
      const rewardDescription = has('rewardDescription') ? clean(b.rewardDescription,1000).trim() : current.reward_description;
      if (!rewardTitle || !rewardDescription) throw bad('Describe the non-cash reward.');
      const event = await one('update events set title=$2,summary=$3,description=$4,status=$5,registration_opens_at=$6,registration_closes_at=$7,starts_at=$8,ends_at=$9,' +
        'max_participants=$10,winner_count=$11,reward_title=$12,reward_description=$13,reward_instructions=$14,updated_at=now() where slug=$1 returning *',
        [m[1],title,has('summary') ? clean(b.summary,240) : current.summary,has('description') ? clean(b.description,4000) : current.description,status,open,close,start,end,
          max,winners,rewardTitle,rewardDescription,has('rewardInstructions') ? clean(b.rewardInstructions,1500) : current.reward_instructions]);
      return ok(res,{event});
    }
    if (method === 'GET' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)\/registrations$/.exec(path))) {
      if (!(await one('select slug from events where slug=$1',[m[1]]))) return fail(res,404,'Event not found.');
      const registrations = await all('select r.id,r.user_id,r.in_game_name,r.team_name,r.status,r.created_at,u.name,u.email,u.email_verified_at ' +
        'from event_registrations r join users u on u.id=r.user_id where r.event_slug=$1 order by case when r.status=\'winner\' then 0 else 1 end,r.created_at',[m[1]]);
      const awards = await all('select a.*,u.name,u.email from event_rewards a join users u on u.id=a.user_id where a.event_slug=$1 order by a.created_at desc',[m[1]]);
      const draws = await all('select id,mode,picked,created_at from event_draws where event_slug=$1 order by created_at desc limit 10',[m[1]]);
      return ok(res,{registrations,awards,draws});
    }
    if (method === 'PATCH' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)\/registrations\/([0-9a-f-]{36})$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const status = String(b.status || '');
      if (!['registered','winner','disqualified'].includes(status)) throw bad('Invalid registration status.');
      const result = await db.tx(async (q) => {
        const { rows: [event] } = await q('select * from events where slug=$1 for update',[m[1]]);
        if (!event) throw new HttpError(404,'Event not found.');
        const { rows: [reg] } = await q('select * from event_registrations where event_slug=$1 and user_id=$2 for update',[m[1],m[2]]);
        if (!reg) throw new HttpError(404,'Registration not found.');
        if (status === 'winner' && reg.status !== 'winner') {
          const { rows: [count] } = await q("select count(*)::int n from event_registrations where event_slug=$1 and status='winner'",[m[1]]);
          if (count.n >= event.winner_count) throw bad('The event already has its maximum number of winners.');
          const award = await makeWinner(q, event, m[2]);
          return { registration: Object.assign({},reg,{status:'winner'}), award };
        }
        if (status !== 'winner') {
          await q('update event_registrations set status=$3 where event_slug=$1 and user_id=$2',[m[1],m[2],status]);
          await q("update event_rewards set status='revoked',revoked_at=now(),audit_note='Registration status changed by administrator' " +
            "where event_slug=$1 and user_id=$2 and status in ('pending','granted')",[m[1],m[2]]);
        }
        return { registration: Object.assign({},reg,{status}), award: null };
      });
      return ok(res,result);
    }
    if (method === 'POST' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)\/rewards\/(\d+)\/grant$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const award = await one("update event_rewards set status='granted',granted_by=$3,granted_at=now(),audit_note=$4 " +
        "where event_slug=$1 and id=$2 and status='pending' returning *",[m[1],Number(m[2]),adminId,clean(b.note,500)]);
      if (!award) throw bad('The reward is missing or has already been processed.');
      const winner = await one('select name,email from users where id=$1',[award.user_id]);
      const emailStatus = mailer.configured() ? 'queued' : 'held';
      if (winner) await mailer.queue({to:winner.email,kind:'event-reward',subject:'You have a Chaos Games event reward',
        intro:['Hi '+winner.name+',','Your reward for '+award.event_slug+' has been granted.',award.reward_title+': '+award.reward_description,
          award.claim_instructions || 'Sign in to your Chaos Games account to view the reward.'],
        button:{label:'View my rewards',url:SITE_URL+'/account#rewards'},
        outro:['This is a non-cash reward. Chaos Games will never ask you to pay to claim an event prize.']});
      return ok(res,{award,emailStatus});
    }
    if (method === 'POST' && (m = /^\/api\/admin\/events\/([a-z0-9-]+)\/rewards\/(\d+)\/revoke$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const award = await one("update event_rewards set status='revoked',revoked_at=now(),audit_note=$3 " +
        "where event_slug=$1 and id=$2 and status='granted' returning id,status,revoked_at",[m[1],Number(m[2]),clean(b.note,500)]);
      if (!award) throw bad('Only a granted reward can be revoked.');
      return ok(res,{award});
    }

    if (method === 'GET' && path === '/api/admin/creator-content') {
      const creators = await all('select user_id,handle,display_name from creator_profiles where active=true order by display_name');
      const posts = await all("select id,data->>'title' title,data->>'createdByUserId' owner_id,data->>'author' author " +
        "from content where kind='post' order by updated_at desc limit 150");
      return ok(res,{creators,posts});
    }
    if (method === 'PATCH' && (m = /^\/api\/admin\/creator-content\/([A-Za-z0-9_-]{1,80})$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const userId = b.userId ? String(b.userId) : null;
      if (userId && !(await one('select user_id from creator_profiles where user_id=$1 and active=true',[userId])))
        throw bad('Choose an active creator profile.');
      const updated = userId
        ? await one("update content set data=jsonb_set(data,'{createdByUserId}',to_jsonb($2::text),true),updated_at=now() where kind='post' and id=$1 returning id,data->>'title' title",[m[1],userId])
        : await one("update content set data=data-'createdByUserId',updated_at=now() where kind='post' and id=$1 returning id,data->>'title' title",[m[1]]);
      if (!updated) return fail(res,404,'Devlog not found.');
      return ok(res,{post:updated,ownerId:userId});
    }
    if (method === 'GET' && path === '/api/admin/creators') {
      return ok(res,{creators:await all('select p.user_id,p.handle,p.display_name,p.title,p.bio,p.games,p.active,p.created_at,u.name,u.email ' +
        'from creator_profiles p join users u on u.id=p.user_id order by p.created_at desc')});
    }
    if (method === 'POST' && path === '/api/admin/creators') {
      const b = await readJson(req,16 * 1024);
      const email = String(b.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid account email.');
      const user = await one('select id,name from users where email=$1',[email]);
      if (!user) throw bad('That person must create a Chaos Games account first.');
      const handle = slugify(b.handle || user.name).slice(0,40);
      if (!handle || ['admin','api','events','notifications'].includes(handle)) throw bad('Choose a different creator handle.');
      const games = Array.isArray(b.games) ? b.games.map((v) => clean(v,80).toLowerCase()).filter(Boolean).slice(0,30) : [];
      const handleOwner = await one('select user_id from creator_profiles where handle=$1 and user_id<>$2',[handle,user.id]);
      if (handleOwner) throw bad('That creator handle is already in use.');
      for (const game of games) if (!(await findGame(game))) throw bad('Unknown game: '+game);
      const profile = await one('insert into creator_profiles(user_id,handle,display_name,title,bio,games,active) values($1,$2,$3,$4,$5,$6,true) ' +
        'on conflict(user_id) do update set handle=$2,display_name=$3,title=$4,bio=$5,games=$6,active=true,updated_at=now() returning *',
        [user.id,handle,clean(b.displayName || user.name,80),clean(b.title,80),clean(b.bio,700),pgArray(games)]);
      return ok(res,{creator:profile});
    }
    if (method === 'PATCH' && (m = /^\/api\/admin\/creators\/([0-9a-f-]{36})$/.exec(path))) {
      const b = await readJson(req,8 * 1024);
      const active = typeof b.active === 'boolean' ? b.active : null;
      const profile = await one('update creator_profiles set active=coalesce($2,active),updated_at=now() where user_id=$1 returning *',[m[1],active]);
      if (!profile) return fail(res,404,'Creator profile not found.');
      return ok(res,{creator:profile});
    }

    if (method === 'GET' && path === '/api/admin/challenges')
      return ok(res,{challenges:await all('select * from daily_challenges order by challenge_date desc limit 90')});
    if (method === 'POST' && path === '/api/admin/challenges') {
      const b = await readJson(req,12 * 1024);
      if (!isDateOnly(b.date)) throw bad('Choose a valid challenge date.');
      const title = clean(b.title,120).trim(); const body = clean(b.body,500).trim();
      if (!title || !body) throw bad('Challenge title and message are required.');
      const challenge = await one('insert into daily_challenges(challenge_date,title,body,url,active,created_by) values($1::date,$2,$3,$4,$5,$6) ' +
        'on conflict(challenge_date) do update set title=$2,body=$3,url=$4,active=$5,created_by=$6,updated_at=now() returning *',
        [b.date,title,body,safePushPath(b.url),b.active !== false,adminId]);
      return ok(res,{challenge});
    }
    if (method === 'DELETE' && (m = /^\/api\/admin\/challenges\/(\d{4}-\d{2}-\d{2})$/.exec(path))) {
      await db.query('delete from daily_challenges where challenge_date=$1::date',[m[1]]);
      return ok(res,{deleted:true});
    }
    if (method === 'GET' && path === '/api/admin/push/stats') {
      const stats = await one('select (select count(*)::int from push_subscriptions where verified_at is not null and disabled_at is null) verified_devices,' +
        '(select count(distinct user_id)::int from push_subscriptions where verified_at is not null and disabled_at is null) verified_users,' +
        "(select count(*)::int from push_deliveries where status='sent' and sent_at::date=current_date) delivered_today");
      return ok(res,{stats});
    }
    return false;
  }

  async function init() {
    const fs = require('fs');
    const path = require('path');
    await db.simple(fs.readFileSync(path.join(__dirname,'schema3.sql'),'utf8'));
  }
  return { init, api, adminApi, onSignup, onVerified };
}
module.exports = { createEngagement, __test: { cookieValue, isDateOnly, safePushPath, makeReferralCode } };