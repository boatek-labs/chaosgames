'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { validateIdea } = require('../lib/ideas');

const good = { kind: 'feature', game: 'demo', title: 'Ghost replays', what: 'Let players race a replay of their own best run.', why: 'It gives a reason to play again.' };

test('a complete idea passes', () => assert.deepStrictEqual(validateIdea(good, ['demo']).errors, {}));
test('unknown kind, unknown game and short text are rejected', () => {
  const { errors } = validateIdea({ kind: 'x', game: 'nope', title: 'a', what: 'b', why: 'c' }, ['demo']);
  assert.deepStrictEqual(Object.keys(errors).sort(), ['game', 'kind', 'title', 'what', 'why']);
});
