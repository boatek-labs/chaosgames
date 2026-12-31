'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

test('Paystack mode follows the key prefix and the webhook signature uses the secret key', () => {
  const integ = require('../lib/integrations');
  delete process.env.PAYSTACK_SECRET_KEY; assert.equal(integ.paystackMode(), 'off'); assert.equal(integ.paystackReady(), false);
  process.env.PAYSTACK_SECRET_KEY = 'sk_test_abc'; assert.equal(integ.paystackMode(), 'test');
  process.env.PAYSTACK_SECRET_KEY = 'sk_live_abc'; assert.equal(integ.paystackMode(), 'live');
  const raw = Buffer.from('{"event":"charge.success"}');
  const sig = crypto.createHmac('sha512', 'sk_live_abc').update(raw).digest('hex');
  assert.equal(integ.paystackSigOk(raw, sig), true);
  assert.equal(integ.paystackSigOk(raw, sig.replace(/.$/, '0')), false);
  assert.equal(integ.paystackSigOk(raw, ''), false);
  delete process.env.PAYSTACK_SECRET_KEY;
});

test('on Vercel each visitor is counted by their own address, not the shared proxy', () => {
  const { ipOf } = require('../lib/util');
  const req = (h) => ({ headers: h, socket: { remoteAddress: '10.0.0.1' } });
  delete process.env.VERCEL; assert.equal(ipOf(req({ 'x-vercel-forwarded-for': '203.0.113.9' })), '10.0.0.1');
  process.env.VERCEL = '1';
  assert.equal(ipOf(req({ 'x-vercel-forwarded-for': '203.0.113.9, 10.1.1.1' })), '203.0.113.9');
  assert.equal(ipOf(req({ 'x-real-ip': '198.51.100.4' })), '198.51.100.4');
  assert.equal(ipOf(req({})), '10.0.0.1');
  delete process.env.VERCEL;
});
