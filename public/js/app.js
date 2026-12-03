/* Chaos Games â€” front-end (vanilla JS, no build step) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  const PLATFORM = {
    windows: { label: 'Windows', fmt: '.exe / .zip' },
    android: { label: 'Android', fmt: '.apk' },
    linux:   { label: 'Linux',   fmt: '.AppImage / .tar.gz' },
    macos:   { label: 'macOS',   fmt: '.dmg' },
    web:     { label: 'Browser', fmt: 'Play online' },
  };
  const STATUS = {
    'released':       { label: 'Out now', cls: 'ok' },
    'early-access':   { label: 'Early access', cls: 'warn' },
    'in-development': { label: 'In development', cls: 'dev' },
    'announced':      { label: 'Announced', cls: 'muted' },
  };
  const BUILD_STATUS = { available: 'Available', beta: 'Beta', 'coming-soon': 'Coming soon', planned: 'Planned' };
  const playable = (g) => g.status === 'released' || g.status === 'early-access';

  let SITE = null, LIVE = false, ACCOUNT = null;
  let wish = new Set(stor¶»§q«^