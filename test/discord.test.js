'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { discordOk, discordPost } = require('../lib/integrations');

const webhook = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_123456';

test('Discord webhook validation only accepts HTTPS Discord webhook endpoints', () => {
  assert.equal(discordOk(webhook), true);
  assert.equal(discordOk('http://discord.com/api/webhooks/123/token'), false);
  assert.equal(discordOk('https://example.com/api/webhooks/123/token'), false);
  assert.equal(discordOk('https://discord.com/api/webhooks/not-a-number/token'), false);
});

test('Discord delivery sends an embed and suppresses mention parsing', async () => {
  let request;
  const result = await discordPost(webhook, { title: 'Release', description: 'Version is live', link: 'https://chaosgames.dev' }, async (url, options) => {
    request = { url, options };
    return { ok: true, status: 204 };
  });
  assert.deepEqual(result, { sent: true });
  assert.equal(request.url, webhook);
  const payload = JSON.parse(request.options.body);
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(payload.embeds[0].title, 'Release');
});

test('Discord delivery rejects non-success responses', async () => {
  await assert.rejects(
    discordPost(webhook, { title: 'Test' }, async () => ({ ok: false, status: 404 })),
    /Discord said 404/
  );
});

test('invalid webhook is skipped without making a network request', async () => {
  let called = false;
  const result = await discordPost('https://example.com/not-a-webhook', { title: 'Test' }, async () => {
    called = true;
    return { ok: true };
  });
  assert.deepEqual(result, { skipped: true });
  assert.equal(called, false);
});
