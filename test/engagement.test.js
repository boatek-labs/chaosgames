'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { __test } = require('../lib/engagement');
const fs = require('node:fs');
const path = require('node:path');
const coreSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'core.js'), 'utf8');

test('referral cookie parser reads the requested cookie only', () => {
  assert.equal(__test.cookieValue('a=1; cg_ref=ABCDEF123456; b=2', 'cg_ref'), 'ABCDEF123456');
  assert.equal(__test.cookieValue('a=1; other=ABC', 'cg_ref'), '');
});

test('date-only validation accepts real calendar dates', () => {
  assert.equal(__test.isDateOnly('2026-12-07'), true);
  assert.equal(__test.isDateOnly('2026-02-29'), false);
  assert.equal(__test.isDateOnly('2026-13-01'), false);
  assert.equal(__test.isDateOnly('not-a-date'), false);
});

test('notification click paths cannot become external redirects', () => {
  assert.equal(__test.safePushPath('/events?tab=upcoming'), '/events?tab=upcoming');
  assert.equal(__test.safePushPath('//attacker.example'), '/events');
  assert.equal(__test.safePushPath('https://attacker.example'), '/events');
  assert.equal(__test.safePushPath('/\\\\attacker.example'), '/events');
});

test('referral codes are unique-format opaque identifiers', () => {
  const code = __test.makeReferralCode();
  assert.match(code, /^[A-F0-9]{12}$/);
});

test('browser core exports both single and multi-element selectors', () => {
  assert.match(coreSource, /window\.Chaos\s*=\s*\{\s*lite,\s*\$,\s*\$\$/);
});

test('Lite Mode updates every toggle with the multi-element selector', () => {
  const liteBlock = coreSource.match(/const lite = \{([\s\S]*?)\n  \};/);
  assert.ok(liteBlock, 'Lite Mode controller must exist');
  assert.match(liteBlock[1], /\$\$\('\[data-lite-toggle\]'\)\.forEach/);
});
