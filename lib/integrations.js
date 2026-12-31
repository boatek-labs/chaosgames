'use strict';
/** Discord webhooks, Paystack payments and a tiny ZIP writer (no dependencies). */
const crypto = require('crypto');
const zlib = require('zlib');

/* ---------------- Discord ---------------- */
// Discord webhook URLs look like https://discord.com/api/webhooks/<id>/<token>
const discordOk = (u) => /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(String(u || ''));
async function discordPost(url, { title, description, link, color = 0xff2fd0, image, fields = [] }, fetchImpl = globalThis.fetch) {
  if (!discordOk(url)) return { skipped: true };
  const embed = { title: String(title).slice(0, 250), description: String(description || '').slice(0, 3800), url: link, color,
    fields: fields.slice(0, 10).map((f) => ({ name: String(f.name).slice(0, 250), value: String(f.value).slice(0, 1000), inline: Boolean(f.inline) })),
    footer: { text: 'Chaos Games · Dream / Create / Play' }, timestamp: new Date().toISOString() };
  if (image) embed.image = { url: image };
  const r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'Chaos Games', embeds: [embed], allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Discord said ${r.status}`);
  return { sent: true };
}

/* ---------------- Paystack ---------------- */
const paystackKey = () => process.env.PAYSTACK_SECRET_KEY || '';
const paystackReady = () => /^sk_(test|live)_/.test(paystackKey());
const paystackMode = () => (/^sk_live_/.test(paystackKey()) ? 'live' : /^sk_test_/.test(paystackKey()) ? 'test' : 'off');
async function paystack(path, { method = 'GET', body } = {}, fetchImpl = globalThis.fetch) {
  const r = await fetchImpl('https://api.paystack.co' + path, { method, headers: { Authorization: `Bearer ${paystackKey()}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) })
    .catch((e) => { throw Object.assign(new Error(e.name === 'TimeoutError' ? 'Paystack took too long to answer. Please try again.' : 'Could not reach Paystack. Please try again.'), { status: 502 }); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status === false) throw Object.assign(new Error(j.message || `Paystack error ${r.status}`), { status: 502 });
  return j.data;
}
/** Verify the x-paystack-signature header (HMAC SHA-512 of the raw body with the secret key). */
function paystackSigOk(raw, sig) {
  if (!paystackReady() || !sig) return false;
  const want = crypto.createHmac('sha512', paystackKey()).update(raw).digest('hex');
  const a = Buffer.from(want), b = Buffer.from(String(sig));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------------- ZIP (deflate) ---------------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** files: [{name, data: Buffer|string}] -> Buffer */
function zip(files) {
  const parts = []; const central = []; let offset = 0;
  const d = new Date(); const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data)); const name = Buffer.from(f.name);
    const comp = zlib.deflateRawSync(data, { level: 9 }); const useDeflate = comp.length < data.length; const body = useDeflate ? comp : data; const crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(useDeflate ? 8 : 0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    parts.push(h, name, body);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(useDeflate ? 8 : 0, 10);
    c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name); offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

module.exports = { discordOk, discordPost, paystack, paystackReady, paystackMode, paystackSigOk, zip, crc32 };
