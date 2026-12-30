'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');

globalThis.window = {};
require('../public/js/zip.js');
const { listFolder, zipFolder } = window.FolderZip;
const fakeFile = (rel, text, mtime = Date.UTC(2026, 11, 20)) => { const f = new File([text], rel.split('/').pop(), { lastModified: mtime }); Object.defineProperty(f, 'webkitRelativePath', { value: rel }); return f; };

test('a picked folder becomes a real zip that unzips to the same files', async () => {
  const picked = listFolder([fakeFile('My Game/game.exe', 'MZ-binary'), fakeFile('My Game/data/level 1.pck', 'x'.repeat(5000)), fakeFile('My Game/.DS_Store', 'junk'), fakeFile('My Game/data/Thumbs.db', 'junk')]);
  assert.equal(picked.files.length, 2); assert.equal(picked.skipped, 2); assert.equal(picked.root, 'My Game');
  const blob = await zipFolder(picked.files, () => {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zt-')); const zip = path.join(dir, 'a.zip');
  fs.writeFileSync(zip, Buffer.from(await blob.arrayBuffer()));
  assert.equal(fs.readFileSync(zip).subarray(0, 4).toString('hex'), '504b0304');
  execFileSync('python3', ['-I', '-c', `
import zipfile, sys
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
names = sorted(z.namelist()); assert names == ['My Game/data/level 1.pck', 'My Game/game.exe'], names
assert z.read('My Game/game.exe') == b'MZ-binary'
assert z.read('My Game/data/level 1.pck') == b'x' * 5000
`, zip]);
});

test('unsafe paths and empty folders are refused', async () => {
  assert.throws(() => listFolder([fakeFile('game/../../etc/passwd', 'x')]), /Unsafe/);
  await assert.rejects(() => zipFolder([]), /empty/);
});
