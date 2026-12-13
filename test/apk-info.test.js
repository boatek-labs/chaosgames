'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { readApk } = require('../public/js/apk-info.js');

// ---- build a tiny but structurally real APK: zip index + binary AndroidManifest.xml ----
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
function axml({ pkg, code, name, minSdk, targetSdk, utf8 = false }) {
  const strs = ['manifest', 'package', 'versionCode', 'versionName', 'uses-sdk', 'minSdkVersion', 'targetSdkVersion', pkg, name];
  const enc = strs.map((s) => utf8 ? Buffer.concat([Buffer.from([s.length, Buffer.byteLength(s)]), Buffer.from(s), Buffer.from([0])]) : Buffer.concat([u16(s.length), Buffer.from(s, 'utf16le'), u16(0)]));
  const offs = []; let o = 0; enc.forEach((e) => { offs.push(o); o += e.length; });
  let body = Buffer.concat(enc); while (body.length % 4) body = Buffer.concat([body, Buffer.from([0])]);
  const poolSize = 28 + strs.length * 4 + body.length;
  const pool = Buffer.concat([u16(1), u16(28), u32(poolSize), u32(strs.length), u32(0), u32(utf8 ? 0x100 : 0), u32(28 + strs.length * 4), u32(0), ...offs.map(u32), body]);
  const attr = (nameIdx, raw, type, data) => Buffer.concat([u32(0xffffffff), u32(nameIdx), u32(raw), u16(8), Buffer.from([0, type]), u32(data)]);
  const el = (nameIdx, attrs) => Buffer.concat([u16(0x102), u16(16), u32(36 + attrs.length * 20), u32(1), u32(0xffffffff), u32(0xffffffff), u32(nameIdx), u16(0x14), u16(0x14), u16(attrs.length), u16(0), u16(0), u16(0), ...attrs]);
  const e1 = el(0, [attr(1, 7, 3, 7), attr(2, 0xffffffff, 0x10, code), attr(3, 8, 3, 8)]);
  const e2 = el(4, [attr(5, 0xffffffff, 0x10, minSdk), attr(6, 0xffffffff, 0x10, targetSdk)]);
  const total = 8 + pool.length + e1.length + e2.length;
  return Buffer.concat([u16(3), u16(8), u32(total), pool, e1, e2]);
}
function zip(files) {
  const locals = []; const cds = []; let off = 0;
  for (const f of files) {
    const data = f.deflate ? zlib.deflateRawSync(f.data) : f.data; const name = Buffer.from(f.name);
    const lh = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(f.deflate ? 8 : 0), u16(0), u16(0), u32(0), u32(data.length), u32(f.data.length), u16(name.length), u16(0), name, data]);
    cds.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(f.deflate ? 8 : 0), u16(0), u16(0), u32(0), u32(data.length), u32(f.data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off), name]));
    locals.push(lh); off += lh.length;
  }
  const cd = Buffer.concat(cds);
  return Buffer.concat([...locals, cd, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cd.length), u32(off), u16(0)]);
}
const apk = (opts, deflate = true) => new Blob([zip([
  { name: 'classes.dex', data: Buffer.from('dex') }, { name: 'AndroidManifest.xml', data: axml(opts), deflate },
  { name: 'lib/arm64-v8a/libgame.so', data: Buffer.from('x') }, { name: 'lib/x86_64/libgame.so', data: Buffer.from('x') }, { name: 'res/a.png', data: Buffer.from('x') }])]);

test('reads package, version, SDKs and ABIs (compressed manifest, UTF-16 strings)', async () => {
  const r = await readApk(apk({ pkg: 'com.chaos.tide', code: 7, name: '0.5.0', minSdk: 24, targetSdk: 34 }));
  assert.deepEqual(r, { packageId: 'com.chaos.tide', versionCode: 7, versionName: '0.5.0', minSdk: 24, targetSdk: 34, architectures: ['arm64-v8a', 'x86_64'] });
});
test('reads a stored manifest with UTF-8 string pool', async () => {
  const r = await readApk(apk({ pkg: 'dev.chaosgames.skyline', code: 120, name: '1.2.0', minSdk: 26, targetSdk: 35, utf8: true }, false));
  assert.equal(r.packageId, 'dev.chaosgames.skyline'); assert.equal(r.versionCode, 120); assert.equal(r.minSdk, 26); assert.equal(r.targetSdk, 35);
});
test('rejects files that are not APKs', async () => {
  await assert.rejects(readApk(new Blob([Buffer.from('hello world this is not a zip file at all')])), /not look like an APK|too small/);
  await assert.rejects(readApk(new Blob([zip([{ name: 'a.txt', data: Buffer.from('x') }])])), /No AndroidManifest/);
});
