/** Accounts: password hashing (scrypt), validation, cookie sessions, one-time email tokens. */
const crypto = require('crypto');
const { promisify } = require('util');
const { token, sha256, bad, isHttps, parseCookies, clean } = require('./util');
const scrypt = promisify(crypto.scrypt);

const COOKIE = 'cg_sid';
const SESSION_DAYS = 30;
const N = 16384, R = 8, P = 1, KEYLEN = 64;

async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw.normalize('NFKC'), salt, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
async function verifyPassword(pw, stored) {
  const [alg, n, r, p, salt, key] = String(stored || DUMMY).split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(String(pw).normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, { N: +n, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
  return crypto.timingSafeEqual(want, got) && stored !== undefined && stored !== null;
}

const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'iloveyou1', 'abc12345', 'chaosgames', 'chaosgames1', 'letmein1', 'welcome1', 'football1', 'admin123']);
/** returns an error message, or null when the password is acceptable */
function passwordProblem(pw, { email = '', name = '' } = {}) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'Use 128 characters or fewer.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Include at least one letter and one number.';
  const low = pw.toLowerCase();
  if (COMMON.has(low)) return 'That password is too common. Pick something harder to guess.';
  const local = email.split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return "Don't include your email address in your password.";
  if (name && name.length >= 4 && low.includes(name.toLowerCase())) return "Don't include your name in your password.";
  return null;
}

function createAuth(db) {
  async function createSession(res, req, userId) {
    const raw = token(32);
    const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
    const ua = clean(req.headers['user-agent'], 300);
    await db.query('insert into sessions (id, user_id, expires_at, user_agent, ip_hint) values ($1,$2,$3,$4,$5)',
      [sha256(raw), userId, expires, ua, null]);
    await db.query('update users set last_login_at = now() where id = $1', [userId]);
    setCookie(res, req, raw, SESSION_DAYS * 86400);
    return sha256(raw);
  }
  function setCookie(res, req, value, maxAge) {
    const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
    if (isHttps(req)) parts.push('Secure');
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(prev ? [].concat(prev) : []), parts.join('; ')]);
  }
  const clearCookie = (res, req) => setCookie(res, req, '', 0);

  /** resolve the signed-in user (or null). Adds req.user and req.sessionId */
  async function load(req) {
    if (req.user !== undefined) return req.user;
    req.user = null;
    const raw = parseCookies(req)[COOKIE];
    if (!raw || raw.length > 100) return null;
    const sid = sha256(raw);
    const { rows } = await db.query(
      `select u.*, s.id as sid, s.last_seen_at from sessions s join users u on u.id = s.user_id
       where s.id = $1 and s.expires_at > now()`, [sid]);
    if (!rows[0]) return null;
    const u = rows[0];
    if (Date.now() - new Date(u.last_seen_at).getTime() > 10 * 60_000) { // sliding expiry, written at most every 10 min
      db.query(`update sessions set last_seen_at = now(), expires_at = now() + interval '${SESSION_DAYS} days' where id = $1`, [sid]).catch(() => {});
    }
    req.sessionId = sid; req.user = u;
    return u;
  }
  async function requireUser(req) {
    const u = await load(req);
    if (!u) throw Object.assign(bad('Please sign in first.'), { status: 401 });
    if (u.banned_at) throw Object.assign(bad('This account has been suspended.'), { status: 403 });
    return u;
  }

  async function issueToken(userId, purpose, hours, payload = null) {
    const raw = token(32);
    await db.query('insert into auth_tokens (id, user_id, purpose, payload, expires_at) values ($1,$2,$3,$4, now() + make_interval(hours => $5))',
      [sha256(raw), userId, purpose, payload, hours]);
    return raw;
  }
  /** consume a one-time token; returns its row or null */
  async function useToken(raw, purpose) {
    if (!raw || String(raw).length > 100) return null;
    const { rows } = await db.query(
      `update auth_tokens set used_at = now() where id = $1 and purpose = $2 and used_at is null and expires_at > now() returning *`,
      [sha256(raw), purpose]);
    return rows[0] || null;
  }

  return { createSession, clearCookie, load, requireUser, issueToken, useToken };
}

const publicUser = (u) => u && ({
  id: u.id, name: u.name, email: u.email, role: u.role,
  emailVerified: Boolean(u.email_verified_at), emailVerifiedAt: u.email_verified_at,
  memberSince: u.created_at, passwordChangedAt: u.password_changed_at,
  prefs: { launches: u.notify_launches, updates: u.notify_updates, newsletter: u.newsletter },
  avatar: u.avatar || 'r1', hasPassword: Boolean(u.password_hash), lang: u.lang || 'en', banned: Boolean(u.banned_at),
});

module.exports = { createAuth, hashPassword, verifyPassword, passwordProblem, publicUser };
