const crypto = require('crypto');

const clean = (s, max = 2000) => String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
const emailOk = (e) => typeof e === 'string' && e.length <= 254 && /^[^\s@]{1,64}@[^\s@.][^\s@]{0,188}\.[^\s@]{2,}$/.test(e);
const normEmail = (e) => clean(e, 254).toLowerCase();
const urlOk = (u) => !u || /^https?:\/\/[^\s<>"]{3,400}$/i.test(u);
const slugify = (s) => clean(s, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }
const bad = (msg, extra) => new HttpError(400, msg, extra);

function send(res, status, body, headers = {}) {
  if (res.headersSent) return;
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks = [];
    // On overflow keep reading (and discarding) so the 413 reply can be delivered instead of a dropped connection.
    req.on('data', (c) => { if (over) return; size += c.length; if (size > limit) { over = true; chunks.length = 0; reject(new HttpError(413, 'That upload is too large.')); } else chunks.push(c); });
    req.on('end', () => { if (!over) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}
async function readJson(req, limit) {
  const b = await readBody(req, limit);
  if (!b.length) return {};
  try { return JSON.parse(b); } catch { throw bad('Invalid JSON'); }
}
/* On Vercel the socket address is Vercel's own proxy, so without this every visitor shares one rate-limit bucket (5 checkout starts an hour for the whole site). Vercel sets these headers itself. */
const ipOf = (req) => {
  if (process.env.VERCEL) {
    const v = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (v) return v;
  }
  return (process.env.TRUST_PROXY ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '') || req.socket.remoteAddress || '';
};
const isHttps = (req) => req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';

/* sliding-window rate limiter (in memory; fine for a single instance) */
const buckets = new Map();
function limited(key, max, windowMs) {
  const t = Date.now();
  const arr = (buckets.get(key) || []).filter((x) => t - x < windowMs);
  arr.push(t); buckets.set(key, arr);
  return arr.length > max;
}
setInterval(() => { const t = Date.now(); for (const [k, v] of buckets) if (!v.length || t - v[v.length - 1] > 3600_000) buckets.delete(k); }, 600_000).unref();

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const name = part.slice(0, i).trim();
    try { out[name] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { out[name] = ''; } // Ignore malformed cookie encoding instead of failing the entire request.
  }
  return out;
}
/* country from CDN headers (Cloudflare, Vercel, Fly…) or browser language region */
function countryOf(req) {
  const h = req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || req.headers['x-country-code'] || req.headers['fly-client-country'];
  if (h && /^[A-Z]{2}$/i.test(h) && h !== 'XX') return h.toUpperCase();
  const m = /[-_]([A-Z]{2})\b/.exec(String(req.headers['accept-language'] || ''));
  return m ? m[1].toUpperCase() : null;
}
function cmpVer(a = '0', b = '0') {
  const pa = String(a).split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
}
const ticketId = () => 'CG-' + crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);

module.exports = { clean, emailOk, normEmail, urlOk, slugify, token, sha256, esc, HttpError, bad, send, readBody, readJson, ipOf, isHttps, limited, parseCookies, countryOf, cmpVer, ticketId };
