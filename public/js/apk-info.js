/* Reads facts out of an .apk without running it: the package ID, version, SDK numbers and CPU architectures.
   Only the zip index and AndroidManifest.xml are read, so large files are not loaded into memory. Runs in the browser and in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.ApkInfo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const u16 = (v, o) => v.getUint16(o, true);
  const u32 = (v, o) => v.getUint32(o, true);
  const buf = async (blob, a, b) => new DataView(await blob.slice(a, b).arrayBuffer());

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed files.');
    const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(bytes); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }

  /** Find the zip central directory and list entries: { name, method, compSize, offset }. */
  async function listZip(blob) {
    const size = blob.size; if (size < 22) throw new Error('This file is too small to be an APK.');
    const tailStart = Math.max(0, size - 65557); const tail = await buf(blob, tailStart, size);
    let e = -1; for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This does not look like an APK (no zip index found).');
    const count = u16(tail, e + 10); const cdSize = u32(tail, e + 12); const cdOff = u32(tail, e + 16);
    if (cdOff === 0xffffffff || count === 0xffff) throw new Error('This file is too large to read here.');
    const cd = await buf(blob, cdOff, cdOff + cdSize); const out = []; let p = 0; const dec = new TextDecoder();
    for (let i = 0; i < count && p + 46 <= cd.byteLength; i++) {
      if (u32(cd, p) !== 0x02014b50) break;
      const nameLen = u16(cd, p + 28), extraLen = u16(cd, p + 30), commentLen = u16(cd, p + 32);
      out.push({ method: u16(cd, p + 10), compSize: u32(cd, p + 20), offset: u32(cd, p + 42), name: dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen)) });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  async function readEntry(blob, entry) {
    const h = await buf(blob, entry.offset, entry.offset + 30);
    if (u32(h, 0) !== 0x04034b50) throw new Error('The APK index is damaged.');
    const start = entry.offset + 30 + u16(h, 26) + u16(h, 28);
    const raw = new Uint8Array(await blob.slice(start, start + entry.compSize).arrayBuffer());
    if (entry.method === 0) return raw; if (entry.method === 8) return inflateRaw(raw);
    throw new Error('Unsupported compression in the APK.');
  }

  /** Decode Android's binary XML far enough to read attributes of <manifest> and <uses-sdk>. */
  function parseManifest(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (u16(v, 0) !== 0x0003) throw new Error('AndroidManifest.xml is not in the expected format.');
    let p = u16(v, 2); let strings = [];
    const readStrings = (at) => {
      const count = u32(v, at + 8), flags = u32(v, at + 16), strStart = at + u32(v, at + 20); const utf8 = (flags & 0x100) !== 0; const list = [];
      for (let i = 0; i < count; i++) {
        let o = strStart + u32(v, at + 28 + i * 4);
        if (utf8) { let l = v.getUint8(o++); if (l & 0x80) o++; let b = v.getUint8(o++); if (b & 0x80) b = ((b & 0x7f) << 8) | v.getUint8(o++); list.push(new TextDecoder().decode(bytes.subarray(o, o + b))); }
        else { let l = u16(v, o); o += 2; if (l & 0x8000) { l = ((l & 0x7fff) << 16) | u16(v, o); o += 2; } let s = ''; for (let k = 0; k < l; k++) s += String.fromCharCode(u16(v, o + k * 2)); list.push(s); }
      }
      return list;
    };
    const found = {};
    while (p + 8 <= v.byteLength) {
      const type = u16(v, p), size = u32(v, p + 4); if (size < 8) break;
      if (type === 0x0001) strings = readStrings(p);
      else if (type === 0x0102) {
        const name = strings[u32(v, p + 20)]; const aStart = u16(v, p + 24), aSize = u16(v, p + 26) || 20, aCount = u16(v, p + 28);
        if (name === 'manifest' || name === 'uses-sdk') {
          for (let i = 0; i < aCount; i++) {
            const a = p + 16 + aStart + i * aSize; const attr = strings[u32(v, a + 4)]; const raw = u32(v, a + 8); const dt = v.getUint8(a + 15); const data = u32(v, a + 16);
            found[`${name}.${attr}`] = dt === 0x03 ? strings[data] : (raw !== 0xffffffff && dt === 0 ? strings[raw] : data);
          }
        }
      }
      p += size;
    }
    return found;
  }

  async function readApk(blob) {
    const entries = await listZip(blob);
    const manifest = entries.find((e) => e.name === 'AndroidManifest.xml'); if (!manifest) throw new Error('No AndroidManifest.xml found. This is not an APK.');
    const f = parseManifest(await readEntry(blob, manifest));
    const abis = [...new Set(entries.map((e) => /^lib\/([^/]+)\//.exec(e.name)).filter(Boolean).map((m) => m[1]))].sort();
    const n = (x) => (typeof x === 'number' ? x : null);
    return { packageId: typeof f['manifest.package'] === 'string' ? f['manifest.package'] : null, versionCode: n(f['manifest.versionCode']),
      versionName: typeof f['manifest.versionName'] === 'string' ? f['manifest.versionName'] : null, minSdk: n(f['uses-sdk.minSdkVersion']), targetSdk: n(f['uses-sdk.targetSdkVersion']), architectures: abis };
  }

  return { readApk, listZip, parseManifest };
});
