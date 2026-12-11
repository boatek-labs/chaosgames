'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const GD = require('../public/js/game-details.js');

const sample = {
  schemaVersion: 1, title: 'Skyline Rush', slug: 'skyline-rush', tagline: 'Run the rooftops.', description: 'A runner.', genre: ['Runner'], tags: [],
  engine: { name: 'Godot', version: '4.2' }, version: '1.2.0', status: 'released', platforms: ['android'],
  builds: { android: { available: true, filename: 'skyline-rush-1.2.0-android.apk', packageId: 'com.chaos.rush', versionCode: 12, minSdk: 24, targetSdk: 34, architectures: ['arm64-v8a'] }, windows: { available: false, filename: null, architecture: null, requirements: {} }, linux: null },
  requirements: { minimum: { os: 'Android 7', ram: null }, recommended: {}, evidence: 'unknown' }, features: ['Daily challenges'], controls: { touch: ['Tap to jump'] },
  installation: [], knownIssues: [], media: { cover: null, screenshots: ['https://example.com/a.png'], trailer: null }, release: { date: null, changes: ['First release'] }, testing: { testedPlatforms: [], notes: [] },
};

test('invalid JSON reports the line and column and never throws', () => {
  const r = GD.parseText('{\n  "title": "x",\n}');
  assert.equal(r.ok, false); assert.equal(r.error.line, 3); assert.match(r.error.message, /line 3, column 1/);
});
test('empty text and curly quotes get clear messages', () => {
  assert.match(GD.parseText('  ').error.message, /Paste the game details/);
  assert.match(GD.parseText('{"title": “x”}').error.message, /curly quotes/);
});
test('a pasted code block is tolerated', () => {
  assert.equal(GD.parseText('```json\n{"title":"A"}\n```').value.title, 'A');
});
test('null, empty lists and unknown stay as they are', () => {
  const v = GD.validate(sample).value;
  assert.equal(v.release.date, null); assert.equal(v.requirements.minimum.ram, null);
  assert.deepEqual(v.installation, []); assert.equal(v.requirements.evidence, 'unknown'); assert.equal(v.builds.windows.filename, null);
});
test('unknown fields are ignored and a newer schemaVersion is tolerated', () => {
  const r = GD.validate({ ...sample, schemaVersion: 7, brandNew: { a: 1 } });
  assert.deepEqual(r.errors, []); assert.match(r.warnings[0], /newer/); assert.equal(r.value.title, 'Skyline Rush'); assert.equal(r.value.brandNew, undefined);
});
test('wrong types are reported with the field name', () => {
  const r = GD.validate({ ...sample, genre: 'Runner', slug: 'Bad Slug', version: 'a b', status: 'live' });
  const paths = r.errors.map((e) => e.path); assert.ok(paths.includes('genre')); assert.ok(paths.includes('slug')); assert.ok(paths.includes('version')); assert.ok(paths.includes('status'));
});
test('evidence aliases are understood and unknown labels fall back to unknown with a warning', () => {
  assert.equal(GD.validate({ requirements: { evidence: 'QA tested' } }).value.requirements.evidence, 'qa-tested');
  const r = GD.validate({ requirements: { evidence: 'trust me' } }); assert.equal(r.value.requirements.evidence, 'unknown'); assert.ok(r.warnings.length);
});
test('image links must be https or a site path', () => {
  assert.ok(GD.validate({ media: { cover: 'javascript:alert(1)' } }).errors.length);
  assert.deepEqual(GD.validate({ media: { cover: '/assets/c.png', screenshots: ['https://x.io/a.png'] } }).errors, []);
});
test('save needs a title, slug and status', () => {
  assert.equal(GD.saveProblems(GD.validate({}).value).length, 3); assert.equal(GD.saveProblems(GD.validate(sample).value).length, 0);
});
test('build file names map to the right platform', () => {
  assert.deepEqual(GD.matchBuildFilename('skyline-rush-1.2.0-android.apk', ['skyline-rush']), { slug: 'skyline-rush', version: '1.2.0', platform: 'android' });
  assert.equal(GD.matchBuildFilename('project-nexus-0.3.1-beta-windows.exe', ['project-nexus']).version, '0.3.1-beta');
  assert.equal(GD.matchBuildFilename('skyline-rush-1.2.0-linux.x86_64', ['skyline-rush']).platform, 'linux');
  assert.match(GD.matchBuildFilename('skyline-rush-1.2.0-linux.exe', ['skyline-rush']).mismatch, /x86_64/);
  assert.equal(GD.matchBuildFilename('SkylineRush-1.1.0.apk', []), null);
});
test('applying details keeps other platforms and earlier history, and never publishes', () => {
  const prev = { slug: 'skyline-rush', title: 'Skyline Rush', description: 'd', status: 'released', versions: [{ version: '1.1.0', date: '2026-10-09', channel: 'stable', notes: ['Old'] }],
    builds: { android: { status: 'available', filename: 'a.apk', sha256: 'x'.repeat(64), size: 5 }, windows: { status: 'available', filename: 'w.exe' } }, media: [{ type: 'image', src: '/assets/m.png' }], published: true, store: { enabled: false } };
  const m = GD.validate(sample).value; const next = GD.applyToGame(prev, m, { channel: 'beta' });
  assert.equal(next.versions.length, 2); assert.equal(next.versions[1].version, '1.1.0'); assert.equal(next.versions[0].channel, 'beta'); assert.equal(next.versions[0].date, null);
  assert.equal(next.builds.android.sha256, 'x'.repeat(64)); assert.equal(next.builds.android.info.packageId, 'com.chaos.rush'); assert.equal(next.builds.windows.filename, 'w.exe'); assert.equal(next.builds.windows.info, undefined);
  assert.equal(next.published, true); assert.equal(next.store.enabled, false); assert.equal(next.media.length, 2);
});
test('the same version again updates its entry instead of duplicating it', () => {
  const m = GD.validate(sample).value; const first = GD.applyToGame(null, m, {}); const second = GD.applyToGame(first, { ...m, release: { date: '2026-12-01', changes: ['Changed'] } }, { channel: 'beta' });
  assert.equal(second.versions.length, 1); assert.equal(second.versions[0].date, '2026-12-01'); assert.deepEqual(second.versions[0].notes, ['Changed']);
});
test('a model made from a stored game round-trips', () => {
  const g = GD.applyToGame(null, GD.validate(sample).value, {}); const back = GD.validate(GD.modelFromGame(g));
  assert.deepEqual(back.errors, []); assert.equal(back.value.builds.android.packageId, 'com.chaos.rush'); assert.equal(back.value.title, 'Skyline Rush');
});
