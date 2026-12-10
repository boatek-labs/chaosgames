'use strict';
/**
 * Store extras on top of checkout: promo codes, "my library", gifted access, refunds and a sales export.
 * Checkout, verification and the Paystack webhook stay in extras.js.
 */
const { clean, bad, send, readJson, HttpError, emailOk, normEmail } = require('./util');
const { activePrice, checkPromo } = require('./store');

function createStoreRoutes(ctx) {
  const { db, auth, mailer, site, findGame, SITE_URL, rate, integ, ownership } = ctx;
  const one = async (sql, p = []) => (await db.query(sql, p)).rows[0] || null;
  const all = async (sql, p = []) => (await db.query(sql, p)).rows;
  const ok = (res, data = {}) => { send(res, 200, { ok: true, ...data }); return true; };
  const needUser = async (req) => {
    const u = await auth.load(req);
    if (!u) throw new HttpError(401, 'Please sign in first.');
    if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
    return u;
  };
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v instanceof Date ? v.toISOString() : v);
    return /^[=+\-@]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  async function api(req, res, url, method) {
    const p = url.pathname;
    if (method === 'POST' && p === '/api/games/purchase/promo') {
      rate(req, 'promo-check', 20);
      const b = await readJson(req, 4096); const g = await findGame(clean(b.slug, 80));
      if (!g || !g.store?.enabled) throw bad('This game is not currently available for purchase.');
      const a = activePrice(g.store);
      let hit; try { hit = await checkPromo(db, b.code, g.slug, a.current); } catch (e) { throw bad(e.message); }
      if (!hit) throw bad('Enter a promo code.');
      return ok(res, { code: hit.code, percent: hit.percent, total: hit.total / 100, price: a.current / 100 });
    }
    if (method === 'GET' && p === '/api/me/library') {
      const u = await needUser(req); const s = await site(); const slugs = await ownership.ownedSlugs(u.id);
      const how = new Map();
      for (const r of await all("select slug, 'purchase' as how, paid_at as at from game_purchases where user_id=$1 and status='success'", [u.id])) how.set(r.slug, r);
      for (const r of await all("select slug, 'gift' as how, created_at as at from game_grants where user_id=$1 and revoked_at is null", [u.id])) if (!how.has(r.slug)) how.set(r.slug, r);
      for (const r of await all("select game_slug as slug, 'event' as how, granted_at as at from event_rewards where user_id=$1 and status='granted' and reward_type='full_game_access' and game_slug is not null", [u.id])) if (!how.has(r.slug)) how.set(r.slug, r);
      const items = [...slugs].map((slug) => {
        const g = s.games.find((x) => x.slug === slug); if (!g) return null;
        return { slug, title: g.title, tagline: g.tagline || '', how: how.get(slug)?.how || 'purchase', since: how.get(slug)?.at || null,
          version: g.currentVersion || '', platforms: Object.entries(g.builds || {}).filter(([, b]) => b.status === 'available').map(([k]) => k) };
      }).filter(Boolean).sort((a, b) => String(b.since).localeCompare(String(a.since)));
      const orders = await all("select reference, slug, amount, status, promo_code, paid_at, created_at from game_purchases where user_id=$1 and status in ('success','refunded') order by created_at desc limit 50", [u.id]);
      return ok(res, { items, orders: orders.map((o) => ({ ...o, title: s.games.find((x) => x.slug === o.slug)?.title || o.slug, amount: Number(o.amount) / 100 })) });
    }
    return false;
  }

  async function adminApi(req, res, url, method, staff) {
    const p = url.pathname; if (!p.startsWith('/api/admin/store/')) return false;
    if (!staff || !staff.admin) return false;
    const adminId = staff.user && staff.user.id || null; let m;

    if (method === 'GET' && p === '/api/admin/store/ledger') {
      const perGame = await all(`select slug, count(*) filter (where status='success')::int as sales, coalesce(sum(amount) filter (where status='success'),0)::bigint as revenue,
        count(*) filter (where status='refunded')::int as refunds, count(*) filter (where status='success' and promo_code is not null)::int as promo_sales
        from game_purchases group by slug order by 3 desc`);
      const daily = await all(`select to_char(paid_at::date,'YYYY-MM-DD') as day, count(*)::int as sales, sum(amount)::bigint as revenue from game_purchases
        where status='success' and paid_at > now() - interval '30 days' group by 1 order by 1`);
      const grants = await all(`select g.id, g.slug, g.note, g.created_at, u.email, u.name from game_grants g join users u on u.id=g.user_id where g.revoked_at is null order by g.created_at desc limit 200`);
      const promos = await all('select code, slug, percent, max_uses, used, expires_at, active, created_at from game_promos order by created_at desc limit 100');
      return ok(res, { perGame: perGame.map((r) => ({ ...r, revenue: Number(r.revenue) })), daily: daily.map((r) => ({ ...r, revenue: Number(r.revenue) })), grants, promos });
    }
    if (method === 'GET' && p === '/api/admin/store/export.csv') {
      const rows = await all(`select p.reference, u.email, p.slug, p.list_amount, p.amount, p.promo_code, p.status, p.channel, p.created_at, p.paid_at, p.refunded_at
        from game_purchases p left join users u on u.id=p.user_id order by p.created_at desc`);
      const head = 'reference,email,game,list_ghs,paid_ghs,promo,status,channel,created,paid,refunded\n';
      const body = rows.map((r) => [r.reference, r.email, r.slug, r.list_amount === null ? '' : Number(r.list_amount) / 100, Number(r.amount) / 100, r.promo_code, r.status, r.channel, r.created_at, r.paid_at, r.refunded_at].map(cell).join(',')).join('\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="chaos-games-sales.csv"', 'Cache-Control': 'no-store' });
      res.end(head + body + '\n'); return true;
    }
    if (method === 'POST' && p === '/api/admin/store/grant') {
      const b = await readJson(req, 4096); const g = await findGame(clean(b.slug, 80)); if (!g) throw bad('Choose a game.');
      const email = normEmail(b.email); if (!emailOk(email)) throw bad('Enter a valid email address.');
      const u = await one('select id, name from users where email=$1', [email]); if (!u) throw bad('No account uses that email yet. Ask them to sign up first.');
      await db.query("insert into game_grants (user_id, slug, note, granted_by) values ($1,$2,$3,$4) on conflict (user_id, slug) do update set revoked_at=null, note=excluded.note, granted_by=excluded.granted_by, created_at=now()", [u.id, g.slug, clean(b.note, 200), adminId]);
      await mailer.queue({ to: email, kind: 'game-purchase', subject: `${g.title} is now in your Chaos Games library`,
        intro: [`Hi ${u.name || 'there'},`, `${g.title} has been added to your Chaos Games account as a gift from the studio. Sign in with this email address to download it.`],
        button: { label: `Open ${g.title}`, url: `${SITE_URL}/games/${encodeURIComponent(g.slug)}#get` }, outro: ['Chaos Games'] });
      return ok(res, { granted: true });
    }
    if (method === 'DELETE' && (m = /^\/api\/admin\/store\/grants\/(\d+)$/.exec(p))) {
      const r = await db.query('update game_grants set revoked_at=now() where id=$1 and revoked_at is null', [m[1]]);
      return ok(res, { revoked: r.rowCount });
    }
    if (method === 'POST' && (m = /^\/api\/admin\/store\/refund\/([A-Za-z0-9-]+)$/.exec(p))) {
      const b = await readJson(req, 4096); const o = await one('select * from game_purchases where reference=$1', [m[1]]);
      if (!o) throw new HttpError(404, 'Purchase not found.');
      if (o.status !== 'success') throw bad('Only paid purchases can be refunded.');
      let viaPaystack = false;
      if (!b.alreadyRefunded) {
        if (!integ.paystackReady()) throw bad('Paystack is not connected. Refund in the Paystack dashboard, then tick “already refunded”.');
        await integ.paystack('/refund', { method: 'POST', body: { transaction: o.reference } }); viaPaystack = true;
      }
      await db.query("update game_purchases set status='refunded', refunded_at=now(), note=$2 where reference=$1 and status='success'", [o.reference, clean(b.note, 200)]);
      return ok(res, { refunded: true, viaPaystack });
    }
    if (method === 'POST' && p === '/api/admin/store/promos') {
      const b = await readJson(req, 4096); const code = clean(b.code, 30).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const percent = Math.round(Number(b.percent));
      if (code.length < 3) throw bad('Promo codes need at least 3 letters or numbers.');
      if (!(percent >= 5 && percent <= 90)) throw bad('Discount must be between 5% and 90%.');
      const slug = clean(b.slug, 80) || null; if (slug && !(await findGame(slug))) throw bad('Unknown game.');
      const max = b.maxUses ? Math.round(Number(b.maxUses)) : null; if (max !== null && !(max > 0)) throw bad('Max uses must be a positive number.');
      const exp = b.expiresAt ? new Date(b.expiresAt) : null; if (exp && Number.isNaN(exp.getTime())) throw bad('Enter a valid expiry date.');
      await db.query('insert into game_promos (code, slug, percent, max_uses, expires_at) values ($1,$2,$3,$4,$5) on conflict (code) do update set slug=$2, percent=$3, max_uses=$4, expires_at=$5, active=true',
        [code, slug, percent, max, exp ? exp.toISOString() : null]);
      return ok(res, { code });
    }
    if (method === 'DELETE' && (m = /^\/api\/admin\/store\/promos\/([A-Za-z0-9_-]+)$/.exec(p))) {
      await db.query('update game_promos set active=false where code=$1', [m[1].toUpperCase()]); return ok(res, { disabled: true });
    }
    return false;
  }

  return { api, adminApi };
}

module.exports = { createStoreRoutes };
