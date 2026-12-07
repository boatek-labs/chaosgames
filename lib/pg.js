/**
 * Minimal PostgreSQL client (zero dependencies) built for Neon.
 *  - TLS with SNI (Neon routes by hostname), certificate verification on
 *  - SCRAM-SHA-256 and SCRAM-SHA-256-PLUS (channel binding) auth
 *  - Extended-protocol parameterised queries ($1, $2…) — no string building, no SQL injection
 *  - Small connection pool with automatic reconnect (Neon scales to zero and drops idle sockets)
 *
 *   const db = createPool(process.env.DATABASE_URL);
 *   const { rows } = await db.query('select * from users where email = $1', [email]);
 *   await db.tx(async (q) => { await q('…'); await q('…'); });
 */
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const PROTOCOL = 196608;

function parseUrl(url) {
  const u = new URL(url);
  const p = u.searchParams;
  return {
    host: decodeURIComponent(u.hostname),
    port: Number(u.port) || 5432,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || 'postgres',
    sslmode: p.get('sslmode') || 'require',
    channelBinding: p.get('channel_binding') || 'prefer',
  };
}

/* ---------- type parsing (text format) ---------- */
function parseValue(oid, s) {
  if (s === null) return null;
  switch (oid) {
    case 16: return s === 't';
    case 20: case 21: case 23: case 26: { const n = Number(s); return Number.isSafeInteger(n) ? n : s; }
    case 700: case 701: case 1700: return Number(s);
    case 114: case 3802: return JSON.parse(s);
    case 1114: case 1184: return new Date(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();
    case 1009: case 1015: return parseArray(s);
    case 1007: case 1016: return parseArray(s).map(Number);
    default: return s;
  }
}
const PG_ARRAY = Symbol('pgArray');
/** mark a JS array to be sent as a Postgres array (text[]); plain arrays are sent as JSON */
const pgArray = (a) => Object.assign([...(a || [])], { [PG_ARRAY]: true });
/** parse a one-dimensional Postgres array literal like {a,"b c",NULL} */
function parseArray(s) {
  const out = []; let i = 1; if (s === '{}') return out;
  while (i < s.length - 1) {
    if (s[i] === '"') { let v = ''; i++; while (s[i] !== '"') { if (s[i] === '\\') i++; v += s[i++]; } out.push(v); i += 2; }
    else { let j = s.indexOf(',', i); if (j < 0) j = s.length - 1; const v = s.slice(i, j); out.push(v === 'NULL' ? null : v); i = j + 1; }
  }
  return out;
}
function serialize(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v) && v[PG_ARRAY]) return '{' + v.map((x) => (x === null ? 'NULL' : '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"')).join(',') + '}';
  if (v instanceof Date) return v.toISOString();
  if (Buffer.isBuffer(v)) return '\\x' + v.toString('hex');
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'boolean') return v ? 't' : 'f';
  return String(v);
}

/* ---------- message builders ---------- */
const cstr = (s) => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.from([0])]);
function msg(type, ...parts) {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(type ? 5 : 4);
  if (type) { head.write(type, 0, 'latin1'); head.writeInt32BE(body.length + 4, 1); } else head.writeInt32BE(body.length + 4, 0);
  return Buffer.concat([head, body]);
}
const i16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };

class PgError extends Error {
  constructor(fields) { super(fields.M || 'Postgres error'); Object.assign(this, { code: fields.C, detail: fields.D, constraint: fields.n, severity: fields.S }); }
}

/* ---------- single connection ---------- */
class Connection {
  constructor(cfg) { this.cfg = cfg; this.buf = Buffer.alloc(0); this.queue = []; this.dead = false; }

  async connect(timeoutMs = 20000) {
    const { host, port, sslmode } = this.cfg;
    let sock = await new Promise((res, rej) => {
      const s = net.connect({ host, port });
      const t = setTimeout(() => { s.destroy(); rej(new Error('Database connection timed out')); }, timeoutMs);
      s.once('connect', () => { clearTimeout(t); res(s); });
      s.once('error', (e) => { clearTimeout(t); rej(e); });
    });
    if (sslmode !== 'disable') {
      sock.write(msg(null, i32(80877103)));
      const ans = await new Promise((res, rej) => { sock.once('data', (d) => res(d[0])); sock.once('error', rej); });
      if (ans !== 0x53) { sock.destroy(); throw new Error('Server refused TLS'); }
      const local = /^(localhost|127\.|::1)/.test(host);
      sock = await new Promise((res, rej) => {
        const t = tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host,
          rejectUnauthorized: sslmode === 'verify-full' || sslmode === 'verify-ca' || (!local && sslmode !== 'no-verify') });
        t.once('secureConnect', () => res(t)); t.once('error', rej);
      });
      this.tls = true;
    }
    this.sock = sock;
    sock.on('data', (d) => this.onData(d));
    sock.on('error', (e) => this.fail(e));
    sock.on('close', () => this.fail(new Error('Database connection closed')));
    await this.startup();
    return this;
  }

  fail(err) {
    if (this.dead) return; this.dead = true;
    const q = this.queue; this.queue = [];
    q.forEach((w) => w.reject(err));
    this.onDead?.();
  }

  onData(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1);
      if (this.buf.length < len + 1) break;
      const type = String.fromCharCode(this.buf[0]);
      const body = this.buf.subarray(5, len + 1);
      this.buf = this.buf.subarray(len + 1);
      this.handle(type, body);
    }
  }

  // messages are routed to the current waiter
  handle(type, body) {
    if (type === 'N' || type === 'S' || type === 'K' || type === 'A') return; // notice, param status, key data, notification
    const w = this.queue[0];
    if (!w) return;
    w.onMessage(type, body);
  }

  /** wait for messages until predicate resolves */
  exchange(out, onMessage) {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(new Error('Database connection closed'));
      const w = { reject, onMessage: (t, b) => { try { const r = onMessage(t, b); if (r !== undefined) { this.queue.shift(); resolve(r); } } catch (e) { this.queue.shift(); reject(e); } } };
      this.queue.push(w);
      if (out) this.sock.write(out);
    });
  }

  async startup() {
    const { user, database, password } = this.cfg;
    const params = Buffer.concat([cstr('user'), cstr(user), cstr('database'), cstr(database),
      cstr('application_name'), cstr('chaos-games'), cstr('client_encoding'), cstr('UTF8'), Buffer.from([0])]);
    let scram = null; let err = null;
    await this.exchange(msg(null, i32(PROTOCOL), params), (t, b) => {
      if (t === 'E') { err = new PgError(readFields(b)); return true; }
      if (t === 'Z') return true;
      if (t !== 'R') return;
      const code = b.readInt32BE(0);
      if (code === 0) return; // AuthenticationOk
      if (code === 3) { this.sock.write(msg('p', cstr(password))); return; }
      if (code === 5) {
        const salt = b.subarray(4, 8);
        const inner = crypto.createHash('md5').update(password + user).digest('hex');
        const outer = 'md5' + crypto.createHash('md5').update(Buffer.concat([Buffer.from(inner), salt])).digest('hex');
        this.sock.write(msg('p', cstr(outer))); return;
      }
      if (code === 10) { // SASL: pick mechanism
        const mechs = b.subarray(4).toString('utf8').split('\0').filter(Boolean);
        const plus = this.tls && mechs.includes('SCRAM-SHA-256-PLUS') && this.cfg.channelBinding !== 'disable';
        if (!plus && this.cfg.channelBinding === 'require') throw new Error('Channel binding required but not offered');
        if (!mechs.includes('SCRAM-SHA-256')) throw new Error('Unsupported auth: ' + mechs.join(','));
        scram = { nonce: crypto.randomBytes(18).toString('base64'), plus };
        scram.gs2 = plus ? 'p=tls-server-end-point,,' : 'n,,';
        scram.bare = `n=*,r=${scram.nonce}`;
        const first = Buffer.from(scram.gs2 + scram.bare);
        this.sock.write(msg('p', cstr(plus ? 'SCRAM-SHA-256-PLUS' : 'SCRAM-SHA-256'), i32(first.length), first));
        return;
      }
      if (code === 11) { // server-first → client-final
        const sf = b.subarray(4).toString('utf8');
        const a = Object.fromEntries(sf.split(',').map((kv) => [kv[0], kv.slice(2)]));
        if (!a.r.startsWith(scram.nonce)) throw new Error('SCRAM nonce mismatch');
        const salted = crypto.pbkdf2Sync(password, Buffer.from(a.s, 'base64'), Number(a.i), 32, 'sha256');
        const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
        const clientKey = hmac(salted, 'Client Key');
        const storedKey = crypto.createHash('sha256').update(clientKey).digest();
        let cbind = Buffer.from(scram.gs2);
        if (scram.plus) {
          const raw = this.sock.getPeerCertificate().raw;
          cbind = Buffer.concat([cbind, crypto.createHash(certHashAlgo(raw)).update(raw).digest()]);
        }
        const without = `c=${cbind.toString('base64')},r=${a.r}`;
        const authMsg = `${scram.bare},${sf},${without}`;
        const sig = hmac(storedKey, authMsg);
        const proof = Buffer.from(clientKey.map((x, i) => x ^ sig[i]));
        scram.serverSig = hmac(hmac(salted, 'Server Key'), authMsg).toString('base64');
        this.sock.write(msg('p', Buffer.from(`${without},p=${proof.toString('base64')}`)));
        return;
      }
      if (code === 12) {
        const v = b.subarray(4).toString('utf8').split(',').find((x) => x.startsWith('v='))?.slice(2);
        if (v !== scram.serverSig) throw new Error('SCRAM server signature mismatch');
        return;
      }
      throw new Error('Unsupported auth method ' + code);
    });
    if (err) throw err;
  }

  /** parameterised query (extended protocol) */
  query(text, params = []) {
    const vals = params.map(serialize);
    const bind = [cstr(''), cstr(''), i16(0), i16(vals.length)];
    for (const v of vals) {
      if (v === null) bind.push(i32(-1));
      else { const b = Buffer.from(v, 'utf8'); bind.push(i32(b.length), b); }
    }
    bind.push(i16(0));
    const out = Buffer.concat([
      msg('P', cstr(''), cstr(text), i16(0)),
      msg('B', ...bind),
      msg('D', Buffer.from('P'), cstr('')),
      msg('E', cstr(''), i32(0)),
      msg('S'),
    ]);
    let fields = []; const rows = []; let rowCount = 0; let error = null;
    return this.exchange(out, (t, b) => {
      if (t === 'T') fields = readRowDescription(b);
      else if (t === 'D') rows.push(readRow(b, fields));
      else if (t === 'C') { const tag = b.toString('utf8', 0, b.length - 1); rowCount = Number(tag.split(' ').pop()) || 0; }
      else if (t === 'E') error = new PgError(readFields(b));
      else if (t === 'Z') { if (error) throw error; return { rows, rowCount }; }
    });
  }

  /** simple protocol: multiple statements, no params (used for schema setup) */
  simple(text) {
    let error = null;
    return this.exchange(msg('Q', cstr(text)), (t, b) => {
      if (t === 'E') error = new PgError(readFields(b));
      if (t === 'Z') { if (error) throw error; return true; }
    });
  }

  end() { this.dead = true; try { this.sock.end(msg('X')); } catch { /* ignore */ } }
}

/** RFC 5929 tls-server-end-point: hash with the certificate's signature hash (MD5/SHA-1 → SHA-256) */
function certHashAlgo(der) {
  try {
    const len = (i) => { const b = der[i + 1]; if (b < 0x80) return [2, b]; const n = b & 0x7f; let v = 0; for (let k = 0; k < n; k++) v = (v << 8) | der[i + 2 + k]; return [2 + n, v]; };
    const [h0] = len(0);              // Certificate SEQUENCE header
    const [h1, l1] = len(h0);         // tbsCertificate
    const algSeq = h0 + h1 + l1;      // signatureAlgorithm SEQUENCE
    const [h2] = len(algSeq);
    const oidAt = algSeq + h2; const [h3, l3] = len(oidAt);
    const oid = der.subarray(oidAt + h3, oidAt + h3 + l3).toString('hex');
    if (oid.endsWith('01010c') || oid === '2a8648ce3d040303') return 'sha384';
    if (oid.endsWith('01010d') || oid === '2a8648ce3d040304') return 'sha512';
  } catch { /* fall through */ }
  return 'sha256';
}

function readFields(b) {
  const f = {}; let i = 0;
  while (i < b.length && b[i] !== 0) { const k = String.fromCharCode(b[i]); const end = b.indexOf(0, i + 1); f[k] = b.toString('utf8', i + 1, end); i = end + 1; }
  return f;
}
function readRowDescription(b) {
  const n = b.readInt16BE(0); let i = 2; const out = [];
  for (let k = 0; k < n; k++) {
    const end = b.indexOf(0, i); const name = b.toString('utf8', i, end); i = end + 1;
    const oid = b.readInt32BE(i + 6); i += 18;
    out.push({ name, oid });
  }
  return out;
}
function readRow(b, fields) {
  const n = b.readInt16BE(0); let i = 2; const row = {};
  for (let k = 0; k < n; k++) {
    const len = b.readInt32BE(i); i += 4;
    const s = len === -1 ? null : b.toString('utf8', i, i + len); if (len > 0) i += len;
    row[fields[k].name] = parseValue(fields[k].oid, s);
  }
  return row;
}

/* ---------- pool ---------- */
function createPool(url, { max = 5, idleMs = 60_000 } = {}) {
  const cfg = parseUrl(url);
  const idle = []; let open = 0; const waiting = [];

  async function openConnection() {
    open++;
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const c = new Connection(cfg);
      c.onDead = () => { const i = idle.indexOf(c); if (i >= 0) idle.splice(i, 1); };
      try {
        // Neon can briefly need to wake from scale-to-zero. Retry one fresh
        // connection instead of making the first page load fail immediately.
        return await c.connect(7_000);
      } catch (e) {
        lastError = e;
        try { c.sock?.destroy(); } catch { /* already closed */ }
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
    open--;
    // A failed connection must not leave callers queued forever at pool max.
    if (waiting.length && open < max) {
      const next = waiting.shift();
      openConnection().then(next.res, next.rej);
    }
    throw lastError;
  }

  async function acquire() {
    while (idle.length) { const c = idle.pop(); clearTimeout(c.idleTimer); if (!c.dead) return c; open--; }
    if (open < max) return openConnection();
    return new Promise((res, rej) => waiting.push({ res, rej }));
  }
  function release(c) {
    if (c.dead) {
      open--;
      if (waiting.length && open < max) {
        const waiter = waiting.shift();
        acquire().then(waiter.res, waiter.rej);
      }
      return;
    }
    const w = waiting.shift(); if (w) return w.res(c);
    c.idleTimer = setTimeout(() => { const i = idle.indexOf(c); if (i >= 0) { idle.splice(i, 1); open--; c.end(); } }, idleMs);
    c.idleTimer.unref?.();
    idle.push(c);
  }
  const isConnErr = (e) => !(e instanceof PgError);

  async function query(text, params) {
    for (let attempt = 0; ; attempt++) {
      const c = await acquire();
      try { const r = await c.query(text, params); release(c); return r; }
      catch (e) { release(c); if (attempt < 1 && isConnErr(e) && c.dead) continue; throw e; }
    }
  }
  async function tx(fn) {
    const c = await acquire();
    try {
      await c.query('begin');
      const r = await fn((t, p) => c.query(t, p));
      await c.query('commit'); release(c); return r;
    } catch (e) {
      if (!c.dead) await c.query('rollback').catch(() => {});
      release(c); throw e;
    }
  }
  async function simple(text) { const c = await acquire(); try { await c.simple(text); release(c); } catch (e) { release(c); throw e; } }
  async function end() { idle.splice(0).forEach((c) => c.end()); }
  return { query, tx, simple, end, cfg: { host: cfg.host, database: cfg.database } };
}

module.exports = { createPool, PgError, pgArray };
