'use strict';
const test = require('node:test');
const assert = require('node:assert');
const seo = require('../lib/seo');

const game = { slug: 'demo', title: 'Demo', genre: ['Runner'], status: 'released', builds: { android: { status: 'available' }, linux: { status: 'planned' } } };
const opts = { siteUrl: 'https://example.test', absolute: (v) => 'https://example.test' + (v || '/assets/og-image.jpg'), founder: 'F', searchNames: [] };

test('titles and structured data only claim platforms that can be downloaded', () => {
  assert.strictEqual(seo.gameTitle(game), 'Demo: Free Download for Android | Chaos Games');
  const ld = seo.gameJsonLd(game, opts)['@graph'][0];
  assert.deepStrictEqual(ld.gamePlatform, ['Android']);
  assert.strictEqual(ld.offers.price, '0');
});

test('unreleased games offer no download or price', () => {
  const soon = { ...game, status: 'announced', builds: {} };
  assert.doesNotMatch(seo.gameTitle(soon), /Download/);
  assert.strictEqual(seo.gameJsonLd(soon, opts)['@graph'][0].offers, undefined);
});

test('paid games are not described as free', () => {
  const paid = { ...game, store: { enabled: true, price: 10, currency: 'GHS' } };
  assert.doesNotMatch(seo.gameDescription(paid), /free/i);
  assert.strictEqual(seo.gameJsonLd(paid, opts)['@graph'][0].offers.price, '10');
});

test('private fields do not count as a page change', () => {
  assert.strictEqual(seo.publicFingerprint({ a: 1, secret: 'x' }), seo.publicFingerprint({ secret: 'y', a: 1, updatedAt: 'z' }));
  assert.notStrictEqual(seo.publicFingerprint({ a: 1 }), seo.publicFingerprint({ a: 2 }));
});

test('sitemap and feed escape text', () => {
  assert.match(seo.sitemapXml([{ loc: 'https://e.test/a', images: ['https://e.test/i.png?x=1&y=2'] }]), /x=1&amp;y=2/);
  assert.match(seo.atomFeed([{ slug: 'd', title: 'A & B', versions: [{ version: '1', date: '2026-01-02', notes: ['<x>'] }] }], [], 'https://e.test'), /A &amp; B 1/);
});

test('trailers are listed for video search without invented dates', () => {
  const g = { ...game, trailer: 'https://www.youtube.com/watch?v=abcdefghijk' };
  const [v] = seo.gameVideos(g, opts.absolute);
  assert.strictEqual(v.player, 'https://www.youtube.com/embed/abcdefghijk');
  const ld = seo.gameJsonLd(g, opts)['@graph'].find((x) => x['@type'] === 'VideoObject');
  assert.strictEqual(ld.uploadDate, undefined);
  assert.match(seo.sitemapXml([{ loc: 'https://e.test/g', videos: [v] }]), /<video:player_loc>https:\/\/www\.youtube\.com\/embed\/abcdefghijk</);
  assert.deepStrictEqual(seo.gameVideos(game, opts.absolute), []);
});
