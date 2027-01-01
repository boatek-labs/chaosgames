const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate, normalizeUpdate } = require('../lib/update-policy');

const game = { slug: 'ride-or-riot', title: 'Ride or Riot', currentVersion: '2.0.0',
  builds: { windows: { status: 'available', version: '2.0.0' }, android: { status: 'planned' } },
  versions: [{ version: '2.0.0', notes: ['New bikes'] }] };
const S = 'https://x.test';

test('up to date, optional and required', () => {
  assert.equal(evaluate(game, 'windows', '2.0.0', S).status, 'ok');
  const opt = evaluate(game, 'windows', '1.0.0', S);
  assert.equal(opt.status, 'optional'); assert.equal(opt.mandatory, false); assert.deepEqual(opt.notes, ['New bikes']);
  const req = evaluate({ ...game, update: { minVersion: '2.0.0' } }, 'windows', '1.9.9', S);
  assert.equal(req.status, 'required'); assert.equal(req.mandatory, true); assert.equal(req.minSupported, '2.0.0');
  assert.ok(req.downloadPage.endsWith('/games/ride-or-riot?platform=windows#get'));
});
test('unknown or bad installed version never forces an update', () => {
  const g = { ...game, update: { minVersion: '2.0.0' } };
  assert.equal(evaluate(g, 'windows', undefined, S).status, 'ok');
  assert.equal(evaluate(g, 'windows', '<script>', S).status, 'ok');
});
test('per-platform minimum and maintenance', () => {
  const g = { ...game, update: { minVersion: '1.0.0', minVersionByPlatform: { windows: '2.0.0' } } };
  assert.equal(evaluate(g, 'windows', '1.5.0', S).status, 'required');
  assert.equal(evaluate({ ...g, update: { maintenance: { on: true, message: 'Back soon' } } }, 'windows', '2.0.0', S).status, 'maintenance');
});
test('guardrails refuse to lock players out', () => {
  assert.throws(() => normalizeUpdate({ minVersion: '3.0.0' }, game), /higher than the latest/);
  assert.throws(() => normalizeUpdate({ minVersionByPlatform: { android: '1.0.0' } }, game), /Upload a android build/);
  assert.throws(() => normalizeUpdate({ minVersion: 'abc' }, game), /must look like/);
  assert.deepEqual(normalizeUpdate({ minVersion: '2.0.0', title: ' Hi ' }, game), { minVersion: '2.0.0', title: 'Hi' });
});
