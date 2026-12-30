/* Packs a folder the admin picked into one .zip file, in the browser, so a whole game folder can be uploaded as a build.
 * Files are stored as they are (game data is usually compressed already), which keeps memory low: each file is read once to
 * get its checksum and then referenced, never copied into memory. Plain ZIP (no ZIP64), so up to 65,535 files and 4 GB. */
(() => {
  const TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; }
  const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX|\.git|\.svn)(\/|$)/i;
  const EXEC = /\.(appimage|x86_64|x86|arm64|sh|run|bin)$/i;
  const enc = new TextEncoder();

  async function crcOf(file, onBytes) {
    let crc = 0xFFFFFFFF; const reader = file.stream().getReader();
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      for (let i = 0; i < value.length; i++) crc = TABLE[(crc ^ value[i]) & 255] ^ (crc >>> 8);
      onBytes(value.length);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  const dosTime = (ms) => { const d = new Date(ms || Date.now()); return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()]; };
  const u16 = (v, n) => { v.push(n & 255, (n >>> 8) & 255); };
  const u32 = (v, n) => { v.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255); };

  /** The files of a picked folder that belong in the zip, with the folder name kept as the top level. */
  function listFolder(fileList) {
    const files = []; let skipped = 0;
    for (const f of Array.from(fileList || [])) {
      const rel = String(f.webkitRelativePath || f.name).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!rel || rel.split('/').includes('..')) throw new Error(`Unsafe file path in the folder: ${rel}`);
      if (JUNK.test(rel)) { skipped++; continue; }
      files.push({ file: f, path: rel });
    }
    return { files, skipped, root: (files[0]?.path || '').split('/')[0] || 'folder', bytes: files.reduce((a, x) => a + x.file.size, 0) };
  }

  async function zipFolder(entries, onProgress) {
    if (!entries.length) throw new Error('The folder is empty.');
    if (entries.length > 65535) throw new Error('A zip can hold up to 65,535 files. Zip this folder yourself with a zip tool and upload that.');
    const total = entries.reduce((a, x) => a + x.file.size, 0);
    if (total >= 0xFFFFFFFF) throw new Error('This folder is over 4 GB, which a plain zip cannot hold.');
    let done = 0; const parts = []; const central = []; let offset = 0;
    for (const { file, path } of entries) {
      const name = enc.encode(path); const crc = await crcOf(file, (n) => { done += n; if (onProgress) onProgress(done / (total || 1)); });
      const [t, d] = dosTime(file.lastModified);
      const head = []; u32(head, 0x04034b50); u16(head, 20); u16(head, 0x0800); u16(head, 0); u16(head, t); u16(head, d);
      u32(head, crc); u32(head, file.size); u32(head, file.size); u16(head, name.length); u16(head, 0);
      parts.push(new Uint8Array(head), name, file);
      const mode = EXEC.test(path) || !/\.[A-Za-z0-9]+$/.test(path) ? 0o100755 : 0o100644; // keep launchable files launchable on Linux and macOS
      const c = []; u32(c, 0x02014b50); u16(c, (3 << 8) | 20); u16(c, 20); u16(c, 0x0800); u16(c, 0); u16(c, t); u16(c, d);
      u32(c, crc); u32(c, file.size); u32(c, file.size); u16(c, name.length); u16(c, 0); u16(c, 0); u16(c, 0); u16(c, 0); u32(c, (mode << 16) >>> 0); u32(c, offset);
      central.push(new Uint8Array(c), name);
      offset += head.length + name.length + file.size;
    }
    const cdSize = central.reduce((a, x) => a + x.length, 0);
    const end = []; u32(end, 0x06054b50); u16(end, 0); u16(end, 0); u16(end, entries.length); u16(end, entries.length); u32(end, cdSize); u32(end, offset); u16(end, 0);
    return new Blob([...parts, ...central, new Uint8Array(end)], { type: 'application/zip' });
  }

  window.FolderZip = { listFolder, zipFolder };
})();
