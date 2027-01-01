/* Chaos Games — shared front-end core (every page loads this). Vanilla JS, no build step. */
(() => {
  'use strict';
  document.documentElement.classList.remove('no-js');
  const $ = (s, el = document) => typeof s === 'string' && s.trim() ? el.querySelector(s) : null;
  const $$ = (s, el = document) => typeof s === 'string' && s.trim() ? [...el.querySelectorAll(s)] : [];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  /* ---------- icons (one sprite for every page) ---------- */
  const P = (d, extra = '') => `<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="${d}" ${extra}/>`;
  const ICONS = {
    windows: '<path fill="currentColor" d="M3 5.5 10.5 4.4v7.1H3zM11.5 4.3 21 3v8.5h-9.5zM3 12.5h7.5v7.1L3 18.5zM11.5 12.5H21V21l-9.5-1.3z"/>',
    android: '<path fill="currentColor" d="M17.6 9.5H6.4a.9.9 0 0 0-.9.9v6.8c0 .5.4.9.9.9h.9v2.6a1.2 1.2 0 0 0 2.4 0v-2.6h4.6v2.6a1.2 1.2 0 0 0 2.4 0v-2.6h.9c.5 0 .9-.4.9-.9v-6.8a.9.9 0 0 0-.9-.9zM3.8 9.5a1.2 1.2 0 0 0-1.2 1.2v5a1.2 1.2 0 0 0 2.4 0v-5a1.2 1.2 0 0 0-1.2-1.2zm16.4 0a1.2 1.2 0 0 0-1.2 1.2v5a1.2 1.2 0 0 0 2.4 0v-5a1.2 1.2 0 0 0-1.2-1.2zM15.3 4.6l1-1.6a.3.3 0 0 0-.5-.3l-1 1.6a6 6 0 0 0-5.6 0l-1-1.6a.3.3 0 1 0-.5.3l1 1.6a5 5 0 0 0-3 4h12.6a5 5 0 0 0-3-4zM9.6 7.1a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2zm4.8 0a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2z"/>',
    linux: P('M4 5h16v14H4zM7.5 10l2.5 2-2.5 2M12.5 15h4'),
    macos: P('M9 9V6.5A2.5 2.5 0 1 0 6.5 9H9zm0 0h6m-6 0v6m6-6V6.5A2.5 2.5 0 1 1 17.5 9H15zm0 0v6m0 0h2.5a2.5 2.5 0 1 1-2.5 2.5V15zm0 0H9m0 0v2.5A2.5 2.5 0 1 1 6.5 15H9z'),
    ios: P('M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2'),
    web: P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.7 3.6 5.7 3.6 9s-1.1 6.3-3.6 9c-2.5-2.7-3.6-5.7-3.6-9S9.5 5.7 12 3z'),
    heart: P('M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z'),
    'heart-fill': '<path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
    download: P('M12 4v11m-5-5 5 5 5-5M5 20h14'),
    arrow: P('M5 12h14m-6-6 6 6-6 6'),
    chev: P('m6 9 6 6 6-6'),
    play: '<path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/>',
    search: P('M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4'),
    copy: P('M8 8h12v12H8zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2'),
    x: P('m6 6 12 12M18 6 6 18'),
    check: P('m5 12.5 4.5 4.5L19 7.5'),
    bug: P('M7 12a5 5 0 0 1 10 0v3a5 5 0 0 1-10 0zM12 11v9M4 13h3m10 0h3M5 8l2.5 2M19 8l-2.5 2M5 19l2.5-2m11.5 2-2.5-2M9 7a3 3 0 0 1 6 0'),
    crash: P('M12 3 2.5 20h19zM12 10v4M12 17.2v.3'),
    shield: P('M12 3 5 6v6c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6zM9 12l2 2 4-4'),
    bell: P('M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0'),
    user: P('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'),
    lock: P('M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'),
    'shopping-bag': P('M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8'),
    eye: P('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'),
    'eye-off': P('M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-2.9 3.6M6.5 7.6C4 9.4 2.5 12 2.5 12S6 18 12 18a9 9 0 0 0 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2'),
    devices: P('M3 5h13v9H3zM1.5 17h16M18 9h4v11h-4z'),
    logout: P('M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3'),
    mail: P('M3 6h18v12H3zM3 7l9 6 9-6'),
    share: P('M8.6 13.5l6.8 4M15.4 6.5l-6.8 4M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'),
    link: P('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 7M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5'),
    file: P('M7 3h7l5 5v13H7zM14 3v5h5'),
    image: P('M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5a1.5 1.5 0 1 0 0-.01'),
    trash: P('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
    info: P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8v.3'),
    cal: P('M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'),
    clock: P('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2'),
    trophy: P('M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 14v4M8.5 20.5h7'),
    chat: P('M4 5h16v11H9l-5 4z'),
    flag: P('M5 21V4M5 4h11l-2 4 2 4H5'),
    edit: P('M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4'),
    gift: P('M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.5S10 7 12 7zm0 0c1.5-3 5-3.5 5-1.5S14 7 12 7z'),
    users: P('M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3.5 3 3.5 6'),
    up: P('m6 14 6-6 6 6'),
    cube: P('M12 2.5 20.5 7v10L12 21.5 3.5 17V7zM3.5 7 12 11.5 20.5 7M12 11.5v10'),
    spark: P('M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18'),
    map: P('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14'),
    whatsapp: '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.2-.2-.2-.4-.3z"/>',
    yt: '<path fill="currentColor" d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"/>',
    xsocial: '<path fill="currentColor" d="M17.7 3h3.1l-6.8 7.7L22 21h-6.3l-4.9-6.4L5.2 21H2.1l7.3-8.3L1.8 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.4 4.7H5.6z"/>',
    ig: P('M8 3.5h8A4.5 4.5 0 0 1 20.5 8v8a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 16V8A4.5 4.5 0 0 1 8 3.5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.3 6.7v.01'),
    discord: '<path fill="currentColor" d="M19.3 5.3A16.5 16.5 0 0 0 15.2 4l-.5 1a15 15 0 0 0-5.4 0l-.5-1a16.5 16.5 0 0 0-4.1 1.3C2.1 9.2 1.4 13 1.7 16.7a16.6 16.6 0 0 0 5 2.6l1.1-1.7a10.7 10.7 0 0 1-1.7-.8l.4-.3a11.8 11.8 0 0 0 11 0l.4.3-1.7.8 1.1 1.7a16.6 16.6 0 0 0 5-2.6c.4-4.3-.7-8-2.9-11.4zM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2z"/>',
    tiktok: '<path fill="currentColor" d="M16.6 3h-3.1v12.2a2.7 2.7 0 1 1-2.7-2.7c.3 0 .6 0 .8.1V9.4a5.9 5.9 0 1 0 5 5.8V9a7.4 7.4 0 0 0 4.3 1.4V7.3A4.3 4.3 0 0 1 16.6 3z"/>',
    itch: '<rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#fa5c5c"/><path fill="#fff" d="M7 8h10v2H7zm0 3.5h2v4.5H7zm3.2 0h2v4.5h-2zm3.2 0h2v4.5h-2z"/>',
  };
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('')}</svg>`);

  /* ---------- constants & formatting ---------- */
  const PLATFORM = {
    android: { label: 'Android', fmt: '.apk' }, windows: { label: 'Windows', fmt: '.exe / .zip' },
    linux: { label: 'Linux', fmt: '.AppImage / .tar.gz' }, macos: { label: 'macOS', fmt: '.dmg' }, ios: { label: 'iOS', fmt: 'App Store' },
  };
  const STATUS = {
    released: { label: 'Out now', cls: 'ok' }, 'early-access': { label: 'Early access', cls: 'warn' },
    'in-development': { label: 'In development', cls: 'dev' }, announced: { label: 'Announced', cls: 'muted' },
  };
  const BUILD = { available: 'Available', beta: 'Beta', 'coming-soon': 'Coming soon', planned: 'Planned' };
  const playable = (g) => g.status === 'released' || g.status === 'early-access';
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}/.test(d || '');
  const fmtDate = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => { const t = new Date(d); return isNaN(t) ? (d || '') : t.toLocaleDateString(undefined, o); };
  /** Does this platform's download need a purchase? No platforms chosen in the store means every platform is paid. */
  const isPaid = (g, platform) => Boolean(g?.store?.enabled) && (!g.store.paidPlatforms?.length || g.store.paidPlatforms.includes(platform));
  const fmtSize = (b) => !b ? '' : b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' KB' : b + ' B';
  const fmtNum = (n) => n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
  const verLabel = (v) => (/^\d/.test(v || '') ? 'v' + v : v || '');
  // Android browsers can expose a Linux platform string, especially with
  // desktop-site mode enabled. Prefer explicit platform hints, then use a
  // conservative touch-only fallback for Linux-family browsers.
  function coarseTouchDevice() {
    try {
      const coarse = matchMedia('(pointer: coarse)').matches;
      const noHover = matchMedia('(hover: none)').matches;
      const width = Number(window.screen?.width) || 0;
      const height = Number(window.screen?.height) || 0;
      const shortSide = width && height ? Math.min(width, height) : Infinity;
      return Number(navigator.maxTouchPoints) > 0 && coarse && noHover && shortSide <= 1100;
    } catch { return false; }
  }
  function platformKey(value) {
    const p = String(value || '').toLowerCase();
    if (/android/.test(p)) return 'android';
    if (/ios|iphone|ipad|ipod/.test(p)) return 'ios';
    if (/windows/.test(p)) return 'windows';
    if (/macos|mac os|macintosh/.test(p)) return 'macos';
    if (/chrome.?os|cros|linux|x11/.test(p)) return 'linux';
    return null;
  }
  function detectOS() {
    const ua = String(navigator.userAgent || '');
    const hints = navigator.userAgentData || null;
    const hintedPlatform = String(hints?.platform || '');
    const platform = String(navigator.platform || '');
    const all = ua + ' ' + hintedPlatform + ' ' + platform;

    // Client Hints remain useful when Chrome is requesting the desktop site
    // and the user-agent string no longer contains "Android".
    if (/android/i.test(all)) return 'android';
    if (/iphone|ipad|ipod|ios/i.test(all) ||
        (/MacIntel/i.test(platform) && Number(navigator.maxTouchPoints) > 1)) return 'ios';
    if (/windows/i.test(all)) return 'windows';
    if (/mac os|macintosh/i.test(ua) || /mac/i.test(hintedPlatform + ' ' + platform)) return 'macos';
    if (/cros|chrome.?os/i.test(all)) return 'linux';

    if (/linux|x11/i.test(all)) {
      if (hints?.mobile === true || /\bMobile\b/i.test(ua) || coarseTouchDevice()) return 'android';
      return 'linux';
    }
    return null;
  }
  let OS = detectOS();
  const platformReady = (async () => {
    const hints = navigator.userAgentData;
    if (hints && typeof hints.getHighEntropyValues === 'function') {
      try {
        const detail = await hints.getHighEntropyValues(['platform']);
        const resolved = platformKey(detail.platform);
        // Do not let a reduced "Linux" hint undo a confident Android result.
        if (resolved && !(OS === 'android' && resolved === 'linux') && resolved !== OS) {
          OS = resolved;
          window.dispatchEvent(new Event('cg:platform-change'));
        }
      } catch { /* Client Hints may be unavailable in private or restricted contexts. */ }
    }
    return OS;
  })();

  /* ---------- API ---------- */
  async function api(path, { method = 'GET', body, raw } = {}) {
    const r = await fetch('/api/' + path, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: method === 'GET' ? { 'Cache-Control': 'no-cache' } : { 'Content-Type': 'application/json', 'x-cg': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (raw) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); e.errors = j.errors || {}; e.status = r.status; throw e; }
    return j;
  }

  /* ---------- state ---------- */
  const state = { site: null, me: null, wishlist: new Set() };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(state));

  // Revalidate the HttpOnly session independently of the public site payload.
  // This keeps every page in sync even when it was opened before sign-in.
  let sessionCheckAt = 0;
  let sessionCheck = null;
  async function refreshSession(force = false) {
    if (sessionCheck && !force) return sessionCheck;
    if (!force && Date.now() - sessionCheckAt < 4000) return state.me;
    sessionCheckAt = Date.now();
    sessionCheck = (async () => {
      try {
        const result = await api('me');
        state.me = result.me || null;
        state.wishlist = new Set(result.wishlist || []);
        renderAccountChip();
        emit();
        return state.me;
      } catch (error) {
        if (error.status === 401) {
          state.me = null;
          state.wishlist = new Set();
          renderAccountChip();
          emit();
          return null;
        }
        // A temporary network/database failure must not erase a known session.
        console.warn('[Chaos Games] Session check failed:', error);
        return state.me;
      } finally {
        sessionCheck = null;
      }
    })();
    return sessionCheck;
  }

  function toast(msg) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = msg; t.classList.add('is-on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('is-on'), 3000); }

  /* ---------- branded dialogs (never use native browser pop-ups) ---------- */
  function dialog({ title = 'Chaos Games', message = '', mode = 'alert', placeholder = '', value = '', confirmLabel, cancelLabel = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'modal cg-dialog';
      el.setAttribute('role', 'alertdialog');
      el.setAttribute('aria-modal', 'true');
      const wantsInput = mode === 'prompt';
      const wantsChoice = mode === 'confirm' || wantsInput;
      el.innerHTML = `<div class="modal__scrim"></div>
        <form class="modal__panel form cg-dialog__panel" novalidate>
          <div class="cg-dialog__mark" aria-hidden="true">${icon(mode === 'confirm' ? 'info' : mode === 'prompt' ? 'edit' : 'check')}</div>
          <p class="eyebrow">Chaos Games</p>
          <h3>${esc(title)}</h3>
          <p class="cg-dialog__message">${esc(message)}</p>
          ${wantsInput ? `<label class="field cg-dialog__field"><span>Your answer</span><input name="answer" type="text" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off"></label>` : ''}
          <div class="cg-dialog__actions">
            ${wantsChoice ? `<button type="button" class="btn btn--line" data-dialog-cancel>${esc(cancelLabel)}</button>` : ''}
            <button type="submit" class="btn ${danger ? 'btn--danger' : 'btn--ink'}" data-dialog-accept>${esc(confirmLabel || (mode === 'confirm' ? 'Continue' : mode === 'prompt' ? 'Submit' : 'Got it'))}</button>
          </div>
        </form>`;
      document.body.append(el);
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        el.removeEventListener('keydown', onKey);
        closeModal(el);
        setTimeout(() => el.remove(), 320);
        resolve(result);
      };
      const onKey = (event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(mode === 'prompt' ? null : mode === 'confirm' ? false : undefined); }
      };
      el.addEventListener('keydown', onKey);
      $('[data-dialog-cancel]', el)?.addEventListener('click', () => finish(mode === 'prompt' ? null : false));
      el.querySelector('form').addEventListener('submit', (event) => {
        event.preventDefault();
        finish(wantsInput ? el.querySelector('[name="answer"]').value : mode === 'confirm' ? true : undefined);
      });
      openModal(el);
      if (wantsInput) setTimeout(() => el.querySelector('[name="answer"]')?.focus(), 100);
    });
  }
  const alertDialog = (message, title = 'Notice') => dialog({ title, message, mode: 'alert' });
  const confirmDialog = (message, title = 'Please confirm', options = {}) => dialog({ title, message, mode: 'confirm', ...options });
  const promptDialog = (message, value = '', title = 'Your input', placeholder = '') => dialog({ title, message, mode: 'prompt', value, placeholder });

  /* ---------- follow prompt: offered every time someone starts a download ---------- */
  function followPrompt(link) {
    const socials = state.site?.studio?.socials || {};
    const el = document.createElement('div');
    el.className = 'modal follow';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'followTitle');
    el.innerHTML = `<div class="modal__scrim" data-follow-close></div>
      <div class="modal__panel form follow__panel">
        <button type="button" class="iconbtn modal__x" data-follow-close aria-label="${esc(t('Close'))}">${icon('x')}</button>
        <div class="follow__mark" aria-hidden="true">${icon('discord')}</div>
        <h3 id="followTitle">${esc(t('Follow Chaos Games'))}</h3>
        <p>${esc(t('Join our Discord before you play.'))}</p>
        <ul class="follow__list">${['New games and updates as they drop', 'Patch notes and event news', 'A place to share feedback and get help'].map((x) => `<li>${icon('check')}<span>${esc(t(x))}</span></li>`).join('')}</ul>
        <a class="btn btn--grad" data-follow-join href="${esc(socials.discord)}" target="_blank" rel="noopener">${icon('discord')}${esc(t('Follow on Discord and download'))}</a>
        <button type="button" class="btn btn--outline" data-follow-skip>${esc(t('Skip and download'))}</button>
        ${socials.tiktok ? `<p class="follow__more">${esc(t('Also follow us on'))} <a href="${esc(socials.tiktok)}" target="_blank" rel="noopener">TikTok</a></p>` : ''}
      </div>`;
    document.body.append(el);
    const done = () => { closeModal(el); setTimeout(() => el.remove(), 320); };
    // Replays the original click so the page's usual download handling runs.
    const start = (sameTab) => {
      const target = link.getAttribute('target');
      if (sameTab) link.removeAttribute('target'); // the new tab is already used by Discord
      link.dataset.followed = '1'; link.click(); delete link.dataset.followed;
      if (target) link.setAttribute('target', target);
    };
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-follow-join]')) { start(true); done(); }
      else if (e.target.closest('[data-follow-skip]')) { done(); start(false); }
      else if (e.target.closest('[data-follow-close]')) done();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } });
    openModal(el);
  }
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[href^="/api/download/"]');
    if (!link || link.dataset.followed || !state.site?.studio?.socials?.discord) return;
    e.preventDefault(); e.stopPropagation();
    followPrompt(link);
  }, true);

  /* ---------- covers ---------- */
  function cover(g, cls = '', variant = '') {
    const img = g.cover || g.media?.find((m) => m.type === 'image')?.src;
    return img ? `<img class="cover" src="${esc(img)}" alt="" loading="lazy" decoding="async">`
      : `<canvas class="cover" data-art="${esc(g.slug)}" data-variant="${esc(variant)}" aria-hidden="true"></canvas>`;
  }
  function paintArt(root = document) {
    $$('canvas[data-art]', root).forEach((c) => {
      const g = state.site?.games.find((x) => x.slug === c.dataset.art);
      if (g && c.clientWidth && window.ChaosArt) ChaosArt.polyArt(c, g.palette, g.slug + (c.dataset.variant || ''));
    });
  }
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => paintArt(), 250); });
  // Each game's own accent colour (the middle of its saved palette) tints its cards and page; violet when none is set.
  const tint = (g) => { const c = String(g.palette?.[1] || ''); return /^#[0-9a-f]{6}$/i.test(c) ? `--gt:${c}` : ''; };
  const statusPill = (g) => `<span class="status status--${STATUS[g.status]?.cls || 'muted'}">${STATUS[g.status]?.label || esc(g.status)}</span>`;
  const platIcons = (g) => Object.entries(g.builds || {}).map(([p, b]) =>
    `<span class="pi ${b.status === 'available' ? 'is-on' : ''}" title="${PLATFORM[p]?.label || p}: ${BUILD[b.status] || b.status}" aria-label="${PLATFORM[p]?.label || p}: ${BUILD[b.status] || b.status}">${icon(p)}</span>`).join('');
  const heartBtn = (g, cls = '') => {
    const on = state.wishlist.has(g.slug);
    return `<button class="heart ${on ? 'is-on' : ''} ${cls}" data-wish="${esc(g.slug)}" aria-pressed="${on}" aria-label="${on ? 'Remove' : 'Add'} ${esc(g.title)} ${on ? 'from' : 'to'} wishlist">${icon(on ? 'heart-fill' : 'heart')}</button>`;
  };

  /* ---------- header, mobile menu, footer ---------- */
  const LINKS = [['Games', '/#games'], ['Downloads', '/#downloads'], ['Upcoming', '/#upcoming'], ['Events', '/events'], ['Roadmap', '/roadmap'], ['Ideas', '/ideas'], ['Team', '/team'], ['Careers', '/#careers'], ['Devlog', '/#devlog'], ['Help', '/#report']];
  function renderChrome() {
    const head = $('#siteHeader'); const foot = $('#siteFooter');
    if (head) head.outerHTML = `
      <div class="progress" aria-hidden="true"><i id="progressBar"></i></div>
      <header class="nav ${head.dataset.solid ? 'is-solid' : ''}" id="nav" data-dark="${head.dataset.dark || ''}">
        <div class="nav__in wrap">
          <a href="/" class="nav__logo" aria-label="Chaos Games home"><img src="/assets/logo-full.png" alt="Chaos Games" width="975" height="390"></a>
          <nav class="nav__links" aria-label="Main">${LINKS.map(([t, h]) => `<a href="${h}">${t}${t === 'Careers' ? '<span class="pill" data-roles hidden></span>' : ''}</a>`).join('')}</nav>
          <div class="nav__tools">
            <button class="iconbtn" data-open-search aria-label="Search (press /)">${icon('search')}</button>
            <button class="iconbtn" data-open-wishlist aria-label="Your wishlist">${icon('heart')}<span class="badge" data-wishcount hidden>0</span></button>
            <a href="/support" class="nav__donate">${icon('heart')}<span>Donate</span></a>
            <a href="/account" class="nav__account" data-account aria-label="Sign in">${icon('user')}<span class="nav__account-label">Sign in</span></a>
            <a href="/#downloads" class="btn btn--ink btn--sm nav__cta">${icon('download')}Download</a>
            <button class="burger" data-burger aria-label="Open menu" aria-expanded="false" aria-controls="mmenu"><span></span><span></span><span></span></button>
          </div>
        </div>
      </header>
      <div class="mmenu" id="mmenu" aria-hidden="true">
        <nav aria-label="Mobile">${LINKS.map(([t, h], i) => `<a href="${h}">${t}<small>0${i + 1}</small></a>`).join('')}<a href="/support">${icon('heart')}Donate<small>09</small></a><a href="/account">Account<small>10</small></a></nav>
        <div class="mmenu__foot">
          <div class="mmenu__row"><button class="btn btn--line" data-open-search>${icon('search')}Search</button><button class="btn btn--line" data-open-wishlist>${icon('heart')}Wishlist</button></div>
          <a href="/#downloads" class="btn btn--white btn--block">${icon('download')}Download games</a>
          <div class="socials" data-socials></div>
          <div class="langs" data-langs></div>
        </div>
      </div>`;
    if (foot) foot.outerHTML = `
      <footer class="footer">
        <div class="wrap footer__grid">
          <div class="footer__brand"><img src="/assets/logo-full-light.png" alt="Chaos Games" class="footer__logo" width="975" height="390">
            <p class="muted" style="color:var(--text-d2)">Dream / Create / Play. Independent games by Gad Ackah.</p><div class="socials" data-socials></div></div>
          <div><h4>Games</h4><ul data-footgames></ul></div>
          <div><h4>Studio</h4><ul><li><a href="/#studio">About</a></li><li><a href="/team">Team &amp; credits</a></li><li><a href="/#careers">Careers</a></li><li data-itch-item hidden><a data-itch-link href="https://gaddixegamer.itch.io" target="_blank" rel="noopener noreferrer">Creator page on itch.io</a></li><li data-tiktok-item hidden><a data-tiktok-link href="#" target="_blank" rel="noopener">TikTok</a></li><li><a href="/#devlog">Devlog</a></li><li><a href="/roadmap">Roadmap</a></li><li><a href="/ideas">Idea board</a></li><li><a href="/press">Press kit</a></li><li><a href="/#contact" data-open-contact>Contact</a></li></ul></div>
          <div><h4>Support</h4><ul><li><a href="/#report">Report a bug or crash</a></li><li><a href="/#faq">FAQ</a></li><li><a href="/#downloads">Downloads</a></li><li><a href="/account#beta">Beta program</a></li><li><a href="/support">Support the studio</a></li><li><a href="/account">Your account</a></li></ul></div>
          <div><h4>Legal</h4><ul><li><a href="/privacy">Privacy policy</a></li><li><a href="/terms">Terms of use</a></li><li><a href="/cookies">Cookies</a></li></ul></div>
        </div>
        <div class="wrap footer__base"><span>© ${new Date().getFullYear()} Chaos Games Ghana · independent game studio by Gad Ackah · https://chaos-games-two.vercel.app. All rights reserved. <button type="button" class="linkbtn" data-lite-toggle aria-pressed="false">Lite mode: off</button></span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/cookies">Cookies</a><a href="#" data-open-consent>Cookie settings</a></nav><div class="langs" data-langs></div></div>
      </footer>`;
  }
  function fillChrome() {
    const s = state.site; if (!s) return;
    const soc = { x: 'xsocial', youtube: 'yt', instagram: 'ig', tiktok: 'tiktok', discord: 'discord', whatsapp: 'whatsapp', itch: 'itch' };
    const socials = Object.entries(s.studio.socials || {}).filter(([k, u]) => soc[k] && u).map(([k, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="Chaos Games on ${k}">${icon(soc[k])}</a>`).join('');
    $$('[data-socials]').forEach((el) => (el.innerHTML = socials));
    $$('[data-footgames]').forEach((el) => (el.innerHTML = s.games.map((g) => `<li><a href="/games/${esc(g.slug)}">${esc(g.title)}</a></li>`).join('')));
    const itchItem = $('[data-itch-item]'); const itchLink = $('[data-itch-link]'); const itchUrl = s.studio?.socials?.itch; if (itchItem && itchLink) { itchItem.hidden = !itchUrl; if (itchUrl) itchLink.href = itchUrl; }
    const tiktokItem = $('[data-tiktok-item]'); const tiktokLink = $('[data-tiktok-link]'); const tiktokUrl = s.studio?.socials?.tiktok; if (tiktokItem && tiktokLink) { tiktokItem.hidden = !tiktokUrl; if (tiktokUrl) tiktokLink.href = tiktokUrl; }
    const roles = s.roles.filter((r) => r.open).length;
    $$('[data-roles]').forEach((el) => { el.textContent = roles; el.hidden = !roles; });
    renderAccountChip(); updateWishBadge();
  }
  function renderAccountChip() {
    $$('[data-account]').forEach((a) => {
      if (state.me) { a.innerHTML = `${avatar(state.me.avatar, state.me.name)}<span class="nav__account-label">${esc(state.me.name.split(' ')[0])}</span>`; a.setAttribute('aria-label', 'Your account'); }
      else { a.innerHTML = `${icon('user')}<span class="nav__account-label">Sign in</span>`; a.setAttribute('aria-label', 'Sign in'); }
    });
  }
  function wireNav() {
    const nav = $('#nav'); const bar = $('#progressBar'); if (!nav) return;
    const darkSecs = () => $$('.dark, .gp, .gp-hero');
    const onScroll = () => {
      const y = scrollY; const h = document.documentElement.scrollHeight - innerHeight;
      bar?.style.setProperty('--p', h > 0 ? (y / h).toFixed(4) : 0);
      const overDark = darkSecs().some((s) => { const r = s.getBoundingClientRect(); return r.top < 40 && r.bottom > 40; });
      nav.classList.toggle('is-dark', overDark);
      nav.classList.toggle('is-solid', y > 8 && !overDark);
    };
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
    // active link (home only)
    const links = $$('.nav__links a');
    if ('IntersectionObserver' in window) {
      const spy = new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) links.forEach((l) => l.classList.toggle('is-active', l.getAttribute('href') === '/#' + en.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
      $$('main section[id]').forEach((s) => spy.observe(s));
    }
    // mobile menu
    const burger = $('[data-burger]'); const menu = $('#mmenu');
    const setMenu = (open) => {
      document.documentElement.classList.toggle('menu-open', open);
      burger.setAttribute('aria-expanded', open); burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      menu.setAttribute('aria-hidden', !open); lockScroll(open);
      if (open) setTimeout(() => $('a', menu)?.focus({ preventScroll: true }), 300);
    };
    burger?.addEventListener('click', () => setMenu(!document.documentElement.classList.contains('menu-open')));
    menu?.addEventListener('click', (e) => { if (e.target.closest('a,button')) setMenu(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.documentElement.classList.contains('menu-open')) { setMenu(false); burger.focus(); } });
    const desktopQuery = window.matchMedia ? window.matchMedia('(min-width: 1080px)') : null;
    if (desktopQuery?.addEventListener) desktopQuery.addEventListener('change', (e) => e.matches && setMenu(false));
    else if (desktopQuery?.addListener) desktopQuery.addListener((e) => e.matches && setMenu(false));
  }

  /* ---------- scroll lock that keeps position (iOS-safe) ---------- */
  let lockY = 0, locks = 0;
  function lockScroll(on) {
    if (on) { if (locks++ === 0) { lockY = scrollY; Object.assign(document.body.style, { position: 'fixed', top: `-${lockY}px`, left: 0, right: 0 }); } }
    else if (locks > 0 && --locks === 0) { Object.assign(document.body.style, { position: '', top: '', left: '', right: '' }); scrollTo({ top: lockY, behavior: 'instant' }); }
  }

  /* ---------- modal (bottom sheet on phones, drag to dismiss) ---------- */
  let lastFocus = null; const open = [];
  function openModal(el) {
    if (typeof el === 'string') el = $(el);
    lastFocus = document.activeElement; el.hidden = false; open.push(el); lockScroll(true);
    requestAnimationFrame(() => el.classList.add('is-open'));
    const first = $('input:not([type=hidden]):not(.hp),select,textarea,button:not(.modal__x)', el);
    setTimeout(() => (matchMedia('(hover: hover)').matches ? first : $('.modal__panel', el) || first)?.focus({ preventScroll: true }), 80);
    const panel = $('.modal__panel', el);
    if (panel && !panel.dataset.drag) { panel.dataset.drag = 1; enableDrag(panel, () => closeModal(el)); }
  }
  function closeModal(el = open[open.length - 1]) {
    if (!el) return; el.classList.remove('is-open'); open.splice(open.indexOf(el), 1);
    setTimeout(() => { el.hidden = true; $('.modal__panel', el)?.style.removeProperty('--drag'); }, 280);
    lockScroll(false); lastFocus?.focus?.({ preventScroll: true });
  }
  function enableDrag(panel, onClose) {
    let y0 = null, dy = 0;
    panel.addEventListener('touchstart', (e) => { if (panel.scrollTop > 0 || !matchMedia('(max-width: 640px)').matches) return; y0 = e.touches[0].clientY; dy = 0; panel.style.transition = 'none'; }, { passive: true });
    panel.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); panel.style.setProperty('--drag', dy + 'px'); }, { passive: true });
    panel.addEventListener('touchend', () => { if (y0 === null) return; panel.style.transition = ''; y0 = null; if (dy > 110) onClose(); else panel.style.setProperty('--drag', '0px'); });
  }
  // focus trap
  document.addEventListener('keydown', (e) => {
    const top = open[open.length - 1] || ($('.drawer.is-open')) || ($('.search.is-open'));
    if (e.key === 'Escape' && top) { if (top.classList.contains('modal')) closeModal(top); else if (top.classList.contains('drawer')) closeDrawer(); else closeSearch(); return; }
    if (e.key !== 'Tab' || !top) return;
    const f = $$('a[href],button:not([disabled]),input:not(.hp),select,textarea,[tabindex="0"]', top).filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });

  /* ---------- wishlist ---------- */
  function updateWishBadge() { $$('[data-wishcount]').forEach((b) => { b.textContent = state.wishlist.size; b.hidden = !state.wishlist.size; }); }
  async function toggleWish(slug) {
    const g = state.site?.games.find((x) => x.slug === slug); if (!g) return;
    const on = !state.wishlist.has(slug);
    on ? state.wishlist.add(slug) : state.wishlist.delete(slug);
    g.wishlists = Math.max(0, (g.wishlists || 0) + (on ? 1 : -1));
    updateWishBadge(); refreshHearts(slug);
    toast(on ? `${g.title} added to your wishlist${state.me ? '' : '. Sign in to sync it across devices.'}` : `${g.title} removed from your wishlist`);
    api('wishlist', { method: 'POST', body: { slug, on } }).catch(() => toast('Could not save. Check your connection.'));
    if ($('#wishDrawer')?.classList.contains('is-open')) renderDrawer();
    emit();
  }
  function refreshHearts(slug) {
    const on = state.wishlist.has(slug);
    $$(`[data-wish="${CSS.escape(slug)}"]`).forEach((b) => {
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on);
      if (b.dataset.wishStyle === 'button') b.innerHTML = `${icon(on ? 'heart-fill' : 'heart')}${on ? 'Wishlisted' : 'Add to wishlist'}`;
      else b.innerHTML = icon(on ? 'heart-fill' : 'heart');
    });
  }
  function ensureDrawer() {
    if ($('#wishDrawer')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="drawer__scrim" id="wishScrim" hidden></div>
      <aside class="drawer" id="wishDrawer" aria-label="Your wishlist" role="dialog" aria-modal="true" hidden>
        <div class="drawer__head"><span>Your wishlist</span><button class="iconbtn" data-close-drawer aria-label="Close wishlist">${icon('x')}</button></div>
        <div class="drawer__body scroll-shadow" id="wishBody"></div></aside>`);
    $('#wishScrim').addEventListener('click', closeDrawer);
  }
  function renderDrawer() {
    const items = state.site.games.filter((g) => state.wishlist.has(g.slug));
    const sync = state.me
      ? `<div class="sync">${icon('check')}<span>Synced to your account. ${state.me.prefs.launches ? "We'll email you when these launch." : 'Launch emails are off. <a class="linkbtn" href="/account#prefs">Turn on</a>'}</span></div>`
      : `<div class="sync">${icon('info')}<span>Saved on this device only. <a class="linkbtn" href="/account">Sign in</a> to sync across devices and get launch emails.</span></div>`;
    $('#wishBody').innerHTML = items.length ? sync + items.map((g) => `
      <div class="wi"><a href="/games/${esc(g.slug)}" class="art wi__art" tabindex="-1" aria-hidden="true">${cover(g)}</a>
        <div><a href="/games/${esc(g.slug)}"><b>${esc(g.title)}</b></a><small>${STATUS[g.status]?.label}${isDate(g.releaseDate) && !playable(g) ? ' · ' + fmtDate(g.releaseDate) : ''}</small></div>${heartBtn(g, 'heart--light')}</div>`).join('')
      : `<div class="empty">${icon('heart')}<p>Nothing saved yet. Tap the heart on any game to keep track of it.</p><a href="/#upcoming" class="btn btn--ink btn--sm" data-close-drawer>Browse upcoming games</a></div>`;
    paintArt($('#wishBody'));
  }
  function openDrawer() {
    ensureDrawer(); renderDrawer(); lastFocus = document.activeElement;
    const d = $('#wishDrawer'), s = $('#wishScrim'); d.hidden = s.hidden = false; lockScroll(true);
    requestAnimationFrame(() => { d.classList.add('is-open'); s.classList.add('is-open'); });
    setTimeout(() => $('[data-close-drawer]', d)?.focus(), 60);
  }
  function closeDrawer() {
    const d = $('#wishDrawer'), s = $('#wishScrim'); if (!d?.classList.contains('is-open')) return;
    d.classList.remove('is-open'); s.classList.remove('is-open'); lockScroll(false);
    setTimeout(() => { d.hidden = s.hidden = true; }, 300); lastFocus?.focus?.();
  }

  /* ---------- search ---------- */
  function ensureSearch() {
    if ($('#searchBox')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="search" id="searchBox" role="dialog" aria-modal="true" aria-label="Search" hidden>
      <div class="search__panel"><div class="search__bar">${icon('search')}<input id="searchInput" type="search" placeholder="Search games, versions, jobs, help…" autocomplete="off" enterkeyhint="go" aria-controls="searchResults" aria-autocomplete="list"><button class="iconbtn" data-close-search aria-label="Close search">${icon('x')}</button></div>
      <ul class="search__results scroll-shadow" id="searchResults" role="listbox"></ul>
      <div class="search__foot"><span><kbd>↑</kbd> <kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span></div></div></div>`);
    const box = $('#searchBox'); const input = $('#searchInput');
    box.addEventListener('click', (e) => { if (e.target === box) closeSearch(); });
    input.addEventListener('input', () => renderSearch(input.value));
    input.addEventListener('keydown', (e) => {
      const items = $$('#searchResults a'); let i = items.findIndex((a) => a.classList.contains('is-hl'));
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) { e.preventDefault(); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((a, k) => { a.classList.toggle('is-hl', k === i); a.setAttribute('aria-selected', k === i); }); items[i]?.scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter' && items[i]) { e.preventDefault(); items[i].click(); }
    });
    $('#searchResults').addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; const recent = store.get('cg-recent', []).filter((x) => x !== input.value.trim()); if (input.value.trim()) store.set('cg-recent', [input.value.trim(), ...recent].slice(0, 5)); closeSearch(); });
  }
  function searchIndex() {
    const s = state.site; if (!s) return [];
    return [
      ...s.games.map((g) => ({ t: g.title, s: `${STATUS[g.status]?.label} · ${(g.genre || []).join(', ')}`, h: '/games/' + g.slug, k: 'Game', x: g.tagline + ' ' + g.description + ' ' + (g.itchUrl || '') })),
      ...s.games.filter((g) => g.itchUrl).map((g) => ({ t: `${g.title} on itch.io`, s: 'Official itch.io game page', h: g.itchUrl, k: 'itch.io', x: `itch ${g.title} ${g.slug} GaddixeGamer` })),
      ...s.games.flatMap((g) => (g.versions || []).map((v) => ({ t: `${g.title} ${verLabel(v.version)}`, s: `Patch notes · ${fmtDate(v.date)}`, h: `/games/${g.slug}#history`, k: 'Update', x: v.notes.join(' ') }))),
      ...s.roles.filter((r) => r.open).map((r) => ({ t: r.title, s: r.type, h: '/#careers', k: 'Job', x: (r.skills || []).join(' ') + ' ' + r.summary })),
      ...s.posts.map((p) => ({ t: p.title, s: 'Devlog · ' + fmtDate(p.date), h: '/devlog/' + (p.slug || p.id), k: 'Devlog', x: p.body })),
      ...s.faq.map((f) => ({ t: f.q, s: 'Help', h: '/#faq', k: 'FAQ', x: f.a })),
      { t: 'Report a bug or crash', s: 'Support', h: '/#report', k: 'Help', x: 'bug crash ticket problem error' },
      { t: 'Your account', s: 'Sign in, password, wishlist, email settings', h: '/account', k: 'Account', x: 'login signup password' },
    ];
  }
  function renderSearch(q) {
    q = q.trim().toLowerCase(); const ul = $('#searchResults');
    const hl = (t) => q ? esc(t).replace(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>') : esc(t);
    if (!q) {
      const recent = store.get('cg-recent', []);
      const quick = searchIndex().filter((x) => x.k === 'Game').slice(0, 5);
      ul.innerHTML = (recent.length ? `<li class="search__label">Recent</li>${recent.map((r) => `<li><a href="#" data-q="${esc(r)}">${icon('clock')}<b>${esc(r)}</b></a></li>`).join('')}` : '')
        + `<li class="search__label">Games</li>` + quick.map((r, i) => `<li><a href="${r.h}" role="option" class="${i === 0 && !recent.length ? 'is-hl' : ''}"><span class="tag">${r.k}</span><b>${esc(r.t)}</b><small>${esc(r.s)}</small></a></li>`).join('');
      $$('[data-q]', ul).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('#searchInput').value = a.dataset.q; renderSearch(a.dataset.q); }));
      return;
    }
    const res = searchIndex().map((x) => ({ ...x, score: x.t.toLowerCase().includes(q) ? 2 : (x.s + ' ' + (x.x || '')).toLowerCase().includes(q) ? 1 : 0 })).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, 10);
    ul.innerHTML = res.length ? res.map((r, i) => `<li><a href="${r.h}" role="option" aria-selected="${i === 0}" class="${i === 0 ? 'is-hl' : ''}"><span class="tag">${r.k}</span><b>${hl(r.t)}</b><small>${esc(r.s)}</small></a></li>`).join('')
      : `<li class="empty" style="border:0">No results for “${esc(q)}”. Try a game name or “crash”.</li>`;
  }
  function openSearch() {
    ensureSearch(); lastFocus = document.activeElement; const s = $('#searchBox'); s.hidden = false; lockScroll(true);
    requestAnimationFrame(() => s.classList.add('is-open')); $('#searchInput').value = ''; renderSearch(''); setTimeout(() => $('#searchInput').focus(), 40);
  }
  function closeSearch() { const s = $('#searchBox'); if (!s || s.hidden) return; s.classList.remove('is-open'); lockScroll(false); setTimeout(() => (s.hidden = true), 200); lastFocus?.focus?.(); }

  /* ---------- contact modal (footer link on every page) ---------- */
  function ensureContact() {
    if ($('#contactModal')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="contactModal" role="dialog" aria-modal="true" aria-labelledby="ctTitle" hidden><div class="modal__scrim" data-close-modal></div>
      <form class="modal__panel form scroll-shadow" id="contactForm" novalidate><div class="handle"></div><button type="button" class="iconbtn modal__x" data-close-modal aria-label="Close">${icon('x')}</button>
      <h3 id="ctTitle">Contact Chaos Games</h3><p class="muted">Press, business, creators or anything else. Gad reads every message.</p>
      <label class="field"><span>Topic</span><select name="topic"><option>General</option><option>Press / media</option><option>Business</option><option>Content creator</option></select></label>
      <div class="row2"><label class="field"><span>Name</span><input name="name" required autocomplete="name"></label><label class="field"><span>Email</span><input type="email" name="email" required autocomplete="email"></label></div>
      <label class="field"><span>Message</span><textarea name="message" rows="5" required></textarea></label>
      <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button class="btn btn--ink" type="submit">Send message ${icon('arrow')}</button><p class="msg" role="status"></p></form></div>`);
    wireForm($('#contactForm'), 'contact', () => 'Message sent. Thank you!');
  }

  /* ---------- forms: inline errors + busy state ---------- */
  function setErrors(form, errors = {}) {
    $$('.is-invalid', form).forEach((i) => { i.classList.remove('is-invalid'); i.removeAttribute('aria-invalid'); });
    $$('.field .err', form).forEach((e) => (e.textContent = ''));
    let first = null;
    for (const [name, msg] of Object.entries(errors)) {
      const input = form.elements[name]; if (!input) continue;
      const el = input.length && !input.tagName ? input[0] : input;
      el.classList.add('is-invalid'); el.setAttribute('aria-invalid', 'true');
      let err = $('.err', el.closest('.field') || el.parentElement);
      if (!err) { err = document.createElement('span'); err.className = 'err'; (el.closest('.field') || el.parentElement).append(err); }
      err.id = err.id || `err-${name}-${Math.random().toString(36).slice(2, 7)}`; el.setAttribute('aria-describedby', err.id);
      err.textContent = msg; first ||= el;
    }
    first?.focus();
  }
  function setMsg(form, text, kind = 'ok') { const m = $('.msg', form); if (!m) return text && toast(text); m.className = `msg msg--${kind}`; m.textContent = text || ''; }
  function wireForm(form, endpoint, onOk, { transform, validate } = {}) {
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); setMsg(form, '');
      let data = Object.fromEntries(new FormData(form));
      const errors = validate ? validate(data, form) : {};
      for (const el of $$('[required]', form)) {
        const v = (el.type === 'checkbox' ? (el.checked ? 'y' : '') : el.value).trim();
        if (!v && !errors[el.name]) errors[el.name] = el.dataset.req || 'This field is required.';
        else if (el.type === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) errors[el.name] = 'Enter a valid email address.';
      }
      if (Object.keys(errors).length) { setErrors(form, errors); setMsg(form, 'Please fix the highlighted fields.', 'err'); return; }
      setErrors(form, {});
      const btn = $('button[type=submit]', form); btn?.classList.add('is-busy'); btn && (btn.disabled = true);
      try {
        if (transform) data = await transform(data, form);
        const r = await api(endpoint, { method: 'POST', body: data });
        const out = onOk?.(r, form); if (out !== false) { setMsg(form, out || 'Done!', 'ok'); form.reset(); }
      } catch (err) { setErrors(form, err.errors); setMsg(form, err.message, 'err'); }
      finally { btn?.classList.remove('is-busy'); btn && (btn.disabled = false); }
    });
  }

  /* ---------- horizontal scroller edge cues ---------- */
  function enhanceScrollers(root = document) {
    $$('.hwrap', root).forEach((w) => {
      const sc = $('.hscroll, .dl-tabs, .gallery__strip, .tabs', w); if (!sc || w.dataset.ready) return; w.dataset.ready = 1;
      const upd = () => { w.classList.toggle('can-left', sc.scrollLeft > 4); w.classList.toggle('can-right', sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 4); };
      sc.addEventListener('scroll', upd, { passive: true }); new ResizeObserver(upd).observe(sc); upd();
      if (!$('.hwrap__btn', w)) {
        w.insertAdjacentHTML('beforeend', `<button class="hwrap__btn hwrap__btn--l" aria-label="Scroll left" tabindex="-1">${icon('arrow')}</button><button class="hwrap__btn hwrap__btn--r" aria-label="Scroll right" tabindex="-1">${icon('arrow')}</button>`);
        $('.hwrap__btn--l svg', w).style.transform = 'rotate(180deg)';
        $('.hwrap__btn--l', w).onclick = () => sc.scrollBy({ left: -sc.clientWidth * .7, behavior: 'smooth' });
        $('.hwrap__btn--r', w).onclick = () => sc.scrollBy({ left: sc.clientWidth * .7, behavior: 'smooth' });
      }
    });
  }
  function observeReveal() {
    if (!('IntersectionObserver' in window)) return $$('.reveal').forEach((e) => e.classList.add('is-in'));
    observeReveal.io ||= new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); observeReveal.io.unobserve(en.target); } }), { rootMargin: '0px 0px -6% 0px' });
    $$('.reveal:not(.is-in)').forEach((e) => observeReveal.io.observe(e));
  }

  /* ---------- global click handling ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-wish],[data-open-search],[data-open-wishlist],[data-close-drawer],[data-close-search],[data-close-modal],[data-open-contact],[data-copy],[data-lang]');
    if (!t) return;
    if (t.dataset.wish) { e.preventDefault(); e.stopPropagation(); return toggleWish(t.dataset.wish); }
    if (t.hasAttribute('data-open-search')) return openSearch();
    if (t.hasAttribute('data-open-wishlist')) return openDrawer();
    if (t.hasAttribute('data-close-drawer')) return closeDrawer();
    if (t.hasAttribute('data-close-search')) return closeSearch();
    if (t.hasAttribute('data-close-modal')) { e.preventDefault(); return closeModal(t.closest('.modal')); }
    if (t.hasAttribute('data-open-consent')) { e.preventDefault(); return openConsentPrefs(); }
    if (t.dataset.lang) { e.preventDefault(); return setLang(t.dataset.lang); }
    if (t.hasAttribute('data-open-contact')) { e.preventDefault(); ensureContact(); return openModal('#contactModal'); }
    if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast(t.dataset.copyMsg || 'Copied to clipboard')); }
  });
  /* a real /#contact address: opens the form when the page loads with it (new tab, shared link, no click handler yet) */
  function openContactFromHash() { if (location.hash === '#contact') { ensureContact(); openModal('#contactModal'); } }
  window.addEventListener('hashchange', openContactFromHash);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(openContactFromHash, 0)); else setTimeout(openContactFromHash, 0);
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { e.preventDefault(); openSearch(); } });

  /* ---------- analytics beacon (no cookies) ---------- */
  function track() {
    if (!consent()?.analytics) return;
    try { const body = JSON.stringify({ path: location.pathname }); fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cg': '1' }, body, keepalive: true }).catch(() => {}); } catch { /* */ }
  }

  /* ---------- avatars: 12 runner badges, no uploads needed ---------- */
  const AV = ['#ff2fd0', '#7b5cff', '#1fe3ff', '#18c37e', '#ffb020', '#ff5a5f', '#3d7bff', '#b45cff', '#00c2a8', '#ff7a1a', '#e8e8f0', '#0c0c11'];
  const AV_SHAPES = ['M16 6l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z', 'M16 5a11 11 0 1 0 0.01 0zM16 10a6 6 0 1 1-0.01 0z', 'M6 22l10-16 10 16z', 'M8 8h16v16H8z',
    'M16 4l12 12-12 12L4 16z', 'M6 16c0-6 4-10 10-10s10 4 10 10-4 10-10 10S6 22 6 16zm6 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0z'];
  function avatar(id = 'r1', name = '', cls = '') {
    const n = Math.max(1, Math.min(12, parseInt(String(id).slice(1), 10) || 1)) - 1; const bg = AV[n]; const fg = n >= 10 ? (n === 10 ? '#0c0c11' : '#fff') : '#fff';
    const ini = esc(String(name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
    return `<span class="avatar avatar--svg ${cls}" style="--av:${bg}" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="${AV_SHAPES[n % AV_SHAPES.length]}" fill="${fg}" opacity=".22"/></svg><b style="color:${fg}">${ini}</b></span>`;
  }

  /* ---------- languages (English / French) ---------- */
  const LANGS = { en: 'English', fr: 'Français' };
  let lang = store.get('cg-lang', null) || (/^fr/i.test(navigator.language || '') ? 'fr' : 'en');
  const DICT = () => (window.CG_I18N && window.CG_I18N[lang]) || null;
  function t(en) { const d = DICT(); return (d && d[en]) || en; }
  function translateTree(root) {
    const d = DICT(); if (!d || !root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('[data-no-i18n],script,style,textarea,code,pre,.prose') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) { const raw = n.nodeValue; const k = raw.trim(); if (k && d[k]) n.nodeValue = raw.replace(k, d[k]); }
    const els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[aria-label],[title]') : [];
    for (const el of [root, ...els]) for (const a of ['placeholder', 'aria-label', 'title']) { const v = el.getAttribute?.(a); if (v && d[v.trim()]) el.setAttribute(a, d[v.trim()]); }
  }
  function setLang(l) { if (!LANGS[l] || l === lang) return; store.set('cg-lang', l); if (state.me) api('me', { method: 'PATCH', body: { name: state.me.name, lang: l } }).catch(() => {}); location.assign(location.href); }
  function paintLangs() { $$('[data-langs]').forEach((el) => (el.innerHTML = Object.entries(LANGS).map(([k, v]) => `<button type="button" data-lang="${k}" aria-pressed="${k === lang}" lang="${k}">${v}</button>`).join(''))); }
  if (lang !== 'en') {
    document.documentElement.lang = lang;
    const run = () => { translateTree(document.body); new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => (n.nodeType === 1 ? translateTree(n) : n.nodeType === 3 && n.parentElement && translateTree(n.parentElement))))).observe(document.body, { childList: true, subtree: true }); };
    if (window.CG_I18N) run(); else { const sc = document.createElement('script'); sc.src = '/js/i18n.js'; sc.onload = run; document.head.append(sc); }
  }

  /* ---------- cookie consent ---------- */
  const CONSENT_V = 1;
  function consent() { const c = store.get('cg-consent', null); return c && c.v === CONSENT_V ? c : null; }
  function saveConsent(c) {
    const was = consent(); store.set('cg-consent', { v: CONSENT_V, analytics: Boolean(c.analytics), media: Boolean(c.media), prefs: Boolean(c.prefs), at: new Date().toISOString() });
    $('#consentBar')?.remove(); emit();
    if (!was?.analytics && c.analytics) track();
    if (!c.prefs) { store.set('cg-recent', []); }
    setTimeout(whatsNew, 400);
  }
  function consentBar() {
    if (consent() || /^\/(admin)/.test(location.pathname)) return;
    document.body.insertAdjacentHTML('beforeend', `<section class="consent" id="consentBar" role="region" aria-label="Cookie choices">
      <div class="consent__ic">${icon('shield')}</div>
      <div class="consent__text"><b>Your privacy, your choice</b><p>We use one essential cookie to keep you signed in. With your OK we also count visits anonymously (no cookies), remember your preferences, and load YouTube trailers. <a href="/cookies">Details</a></p></div>
      <div class="consent__btns"><button class="btn btn--outline btn--sm" data-consent="custom">Customize</button><button class="btn btn--outline btn--sm" data-consent="essential">Essential only</button><button class="btn btn--ink btn--sm" data-consent="all">Accept all</button></div>
    </section>`);
    $('#consentBar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-consent]'); if (!b) return;
      if (b.dataset.consent === 'all') saveConsent({ analytics: true, media: true, prefs: true });
      if (b.dataset.consent === 'essential') saveConsent({});
      if (b.dataset.consent === 'custom') openConsentPrefs();
    });
  }
  function openConsentPrefs() {
    const c = consent() || { analytics: true, media: true, prefs: true };
    $('#consentModal')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="consentModal" role="dialog" aria-modal="true" aria-labelledby="cnTitle" hidden><div class="modal__scrim" data-close-modal></div>
      <form class="modal__panel form scroll-shadow" novalidate><div class="handle"></div><button type="button" class="iconbtn modal__x" data-close-modal aria-label="Close">${icon('x')}</button>
      <h3 id="cnTitle">Cookie &amp; privacy settings</h3><p class="muted">Change these any time from “Cookie settings” at the bottom of every page.</p>
      <div>
        <label class="switch"><span><b>Essential</b><small>Keeps you signed in and protects forms. Always on.</small></span><input type="checkbox" checked disabled></label>
        <label class="switch"><span><b>Preferences</b><small>Remembers your recent searches, language and which updates you've seen.</small></span><input type="checkbox" name="prefs" ${c.prefs ? 'checked' : ''}></label>
        <label class="switch"><span><b>Anonymous statistics</b><small>Counts page views without cookies so we know what players use.</small></span><input type="checkbox" name="analytics" ${c.analytics ? 'checked' : ''}></label>
        <label class="switch"><span><b>Embedded media</b><small>Starts YouTube trailers without waiting for a second tap. YouTube may set its own cookies.</small></span><input type="checkbox" name="media" ${c.media ? 'checked' : ''}></label>
      </div>
      <div class="consent__btns"><button type="button" class="btn btn--outline" data-cn="none">Essential only</button><button class="btn btn--ink" type="submit">Save choices</button></div></form></div>`);
    const m = $('#consentModal'); const f = $('form', m); translateTree(m);
    f.addEventListener('submit', (e) => { e.preventDefault(); saveConsent({ prefs: f.elements.prefs.checked, analytics: f.elements.analytics.checked, media: f.elements.media.checked }); closeModal(m); toast(t('Privacy choices saved')); });
    $('[data-cn=none]', m).onclick = () => { saveConsent({}); closeModal(m); toast(t('Privacy choices saved')); };
    openModal(m);
  }

  /* ---------- "what's new" after an update (returning visitors) ---------- */
  async function whatsNew() {
    if (!consent() || $('#whatsNew') || /^\/(admin|account|reset-password)/.test(location.pathname)) return;
    const remember = consent().prefs ? store : { get: (k, d) => { try { return JSON.parse(sessionStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };
    const visited = store.get('cg-visited', false); store.set('cg-visited', true);
    if (!visited) return;
    let item; try { item = (await api('whats-new')).item; } catch { return; }
    if (!item || remember.get('cg-seen-release', '') === item.key) return;
    const g = state.site?.games.find((x) => x.slug === item.slug);
    document.body.insertAdjacentHTML('beforeend', `<aside class="whatsnew" id="whatsNew" role="dialog" aria-labelledby="wnTitle">
      <button class="iconbtn whatsnew__x" aria-label="Dismiss">${icon('x')}</button>
      <div class="whatsnew__art art">${g ? cover(g, '', 'wn') : ''}</div>
      <div class="whatsnew__body"><span class="eyebrow" style="margin:0">${t("What's new")}</span><b id="wnTitle">${esc(item.game)} ${esc(verLabel(item.version))}</b>
        <ul>${item.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        <a class="btn btn--ink btn--sm" href="/games/${esc(item.slug)}#updates">${t('See the full update')}</a></div></aside>`);
    const el = $('#whatsNew'); paintArt(el); translateTree(el); requestAnimationFrame(() => el.classList.add('is-on'));
    const close = () => { remember.set('cg-seen-release', item.key); el.classList.remove('is-on'); setTimeout(() => el.remove(), 300); };
    $('.whatsnew__x', el).onclick = close; $('a', el).addEventListener('click', () => remember.set('cg-seen-release', item.key));
  }

  /* ---------- boot ---------- */
  renderChrome(); wireNav();
  const ready = (async () => {
    try {
      // Neon may briefly reject the first request while a serverless instance
      // wakes or the database pool reconnects. Retry the public site payload
      // before falling back to the empty/offline state.
      let s, lastError;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          s = await api('site');
          if (s && Array.isArray(s.games) && s.studio) break;
          throw new Error('The site response was incomplete.');
        } catch (error) {
          lastError = error;
          if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (!s || !Array.isArray(s.games) || !s.studio) throw lastError || new Error('The site data is unavailable.');
      state.site = s; state.me = s.me || null;
      state.wishlist = new Set(s.wishlist || []);
      // /api/me is the authoritative session check; /api/site also supplies
      // public content and may be loaded by pages with different startup paths.
      await refreshSession(true);
    } catch (e) { console.error(e); toast('Could not load the latest data. Check your connection.'); }
    fillChrome(); paintLangs(); track(); consentBar(); whatsNew();
    return state;
  })();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});

  let focusSessionAt = 0;
  const checkOnReturn = () => {
    if (document.visibilityState !== 'visible' || Date.now() - focusSessionAt < 4000) return;
    focusSessionAt = Date.now();
    refreshSession(true);
  };
  addEventListener('focus', checkOnReturn);
  document.addEventListener('visibilitychange', checkOnReturn);
  addEventListener('storage', (event) => {
    if (event.key === 'cg-session-updated') refreshSession(true);
  });
  const announceSessionChange = () => {
    try { localStorage.setItem('cg-session-updated', String(Date.now())); } catch { /* storage may be unavailable */ }
  };

  /* ---------- Lite mode ---------- */
  const lite = {
    on: false,
    set(enabled) {
      this.on = Boolean(enabled);
      document.documentElement.classList.toggle('lite', this.on);
      store.set('cg-lite', this.on);
      $$('[data-lite-toggle]').forEach((button) => {
        button.textContent = this.on ? 'Lite mode: on' : 'Lite mode: off';
        button.setAttribute('aria-pressed', String(this.on));
      });
    },
  };
  (() => {
    const saved = store.get('cg-lite', null);
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const slow = Boolean(connection && (connection.saveData || /^(slow-2g|2g|3g)$/.test(connection.effectiveType || '')));
    lite.on = saved === true || saved === '1' || (saved === null && slow);
    document.documentElement.classList.toggle('lite', lite.on);
    document.addEventListener('click', (event) => {
      const button = event.target.closest('[data-lite-toggle]');
      if (!button) return;
      lite.set(!lite.on);
      toast(lite.on ? 'Lite mode on: reduced effects and media.' : 'Lite mode off.');
    });
    ready.then(() => lite.set(lite.on));
  })();

  const referralCode = new URLSearchParams(location.search).get('ref');
  if (referralCode && /^[a-f0-9]{12}$/i.test(referralCode)) fetch('/api/referrals/visit?code=' + encodeURIComponent(referralCode), { credentials: 'same-origin' }).catch(() => {});

  window.Chaos = { lite, $, $$, esc, icon, store, api, state, ready, refreshSession, announceSessionChange, on: (fn) => listeners.add(fn), emit, toast, cover, paintArt, tint, statusPill, platIcons, heartBtn,
    isPaid, PLATFORM, STATUS, BUILD, playable, isDate, fmtDate, fmtSize, fmtNum, verLabel, get OS() { return OS; }, platformReady, openModal, closeModal, lockScroll, alert: alertDialog, confirm: confirmDialog, prompt: promptDialog, wireForm, setErrors, setMsg,
    enhanceScrollers, observeReveal, toggleWish, refreshHearts, renderAccountChip, updateWishBadge, openSearch, avatar, t, lang: () => lang, translate: translateTree, consent, openConsentPrefs };
})();
