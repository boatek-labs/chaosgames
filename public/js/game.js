/* Game detail page: /games/:slug */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || new URLSearchParams(location.search).get('slug') || '');
  let g = null; let media = []; let lbIndex = 0;

  C.ready.then(async ({ site }) => {
    g = site?.games.find((x) => x.slug === slug);
    const previewTok = new URLSearchParams(location.search).get('preview');
    if (!g) { try { g = await C.api('games/' + encodeURIComponent(slug) + (previewTok ? '?preview=' + encodeURIComponent(previewTok) : '')); } catch { return notFound(); } }
    if (!g) return notFound();
    let purchaseConfirmed = false;
    const params = new URLSearchParams(location.search);
    const reference = params.get('reference') || params.get('trxref');
    if (reference) {
      try {
        const result = await C.api('game-purchases/verify?reference=' + encodeURIComponent(reference));
        if (result.status === 'success' && result.slug === slug) {
          g = await C.api('games/' + encodeURIComponent(slug));
          purchaseConfirmed = Boolean(g.owned);
        } else {
          C.toast('Payment is still being confirmed. Your game will unlock once Paystack confirms it.');
        }
      } catch (error) { C.toast(error.message || 'We could not verify this purchase yet. Check your account before trying again.'); }
      history.replaceState(null, '', `/games/${encodeURIComponent(slug)}${location.hash || '#get'}`);
    }
    if (params.get('need') === 'purchase') { // sent here from a download link by someone who has not bought the game on this account
      if (!g.owned) C.toast('This build is for owners. Buy it once with your account and every new version is yours free.');
      history.replaceState(null, '', `/games/${encodeURIComponent(slug)}#get`);
    }
    if (g.published === false) $('.wrap').insertAdjacentHTML('afterbegin', `<p class="draft-banner" role="status"><b>Draft preview.</b> ${previewTok ? 'You are viewing this through a temporary preview link.' : 'Only studio admins can see this page.'} Publish the game from the dashboard to make it public.</p>`);
    hero(); cast(); buyBar(); about(); gallery(); downloads(); whatsNew(); playInfo(); requirements(); compat(); history(); alerts(); share(); community();
    C.paintArt(); C.enhanceScrollers(); C.observeReveal(); spy();
    C.on(() => { alerts(); heroActions(); });
    C.platformReady.then(() => {
      if (g) { heroActions(); downloads(); }
    }).catch(() => {});
    if (purchaseConfirmed) C.toast('Purchase confirmed. This game is now in your library.');
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 60);
  });

  function notFound() {
    $('#gpTitle').textContent = 'Game not found';
    $('#gpTag').innerHTML = 'That game doesn’t exist or was renamed. <a href="/#games" style="text-decoration:underline">See all games</a>.';
    $('.subnav').hidden = true; $$('#main > .wrap').forEach((e) => (e.hidden = true));
  }

  /* ---------- character art that stands over the page frame ---------- */
  const CAST = { 'ride-or-riot': ['rider-bolt', 'rider-code'] };
  function cast() {
    const names = CAST[g.slug]; if (!names) return;
    const art = (where) => `<div class="cast cast--${where}" aria-hidden="true">${names.map((n) => `<img src="/assets/${g.slug}/${n}.webp" alt="" loading="lazy" decoding="async">`).join('')}</div>`;
    $('#main').classList.add('has-cast');
    $('#gpArt').insertAdjacentHTML('afterend', art('hero')); // phones and tablets: behind the title
    $('.about__side').insertAdjacentHTML('afterbegin', art('stand')); // large screens: standing on the info panel
  }

  /* ---------- hero ---------- */
  function hero() {
    $('#main').style.cssText = C.tint(g);
    $('#gpArt').innerHTML = C.cover(g, '', 'hero');
    $('#gpTitle').innerHTML = esc(g.title) + (g.codename ? ' <small style="display:block;font-size:.9rem;letter-spacing:.1em;color:var(--text-d2);margin-top:10px">Working title</small>' : '');
    $('#gpTag').textContent = g.tagline || '';
    $('#gpMeta').innerHTML = `${C.statusPill(g)}<span class="ver on-dark">${esc(C.verLabel(g.currentVersion))}</span>${(g.genre || []).map((x) => `<span class="tag tag--dark">${esc(x)}</span>`).join('')}`;
    heroActions();
  }
  const storeMoney = (value) => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' }).format(Number(value) || 0);
  function heroActions() {
    const on = C.state.wishlist.has(g.slug); const can = C.playable(g); const paid = Boolean(g.store?.enabled) && (!C.OS || !g.builds?.[C.OS] || C.isPaid(g, C.OS));
    const primary = paid
      ? (g.owned ? `<a class="btn btn--grad" href="#get">${icon('download')}Download your game</a>`
        : `<a class="btn btn--grad" href="#get">${icon('shopping-bag')}Buy for ${storeMoney(g.store.price)}</a>`)
      : (can ? `<a class="btn btn--grad" href="#get">${icon('download')}Download ${C.OS && g.builds?.[C.OS]?.status === 'available' ? 'for ' + C.PLATFORM[C.OS].label : ''}</a>` : '');
    $('#gpActions').innerHTML = `${primary}
      <button class="btn ${on ? 'btn--white' : (can || paid) ? 'btn--line on-dark' : 'btn--grad'}" data-wish="${esc(g.slug)}" data-wish-style="button" aria-pressed="${on}">${icon(on ? 'heart-fill' : 'heart')}${on ? 'Wishlisted' : 'Add to wishlist'}</button>
      ${g.trailer ? `<a class="btn btn--line on-dark" href="#media" data-play-trailer>${icon('play')}Watch trailer</a>` : ''}
      ${g.itchUrl ? `<a class="btn btn--line on-dark" href="${esc(g.itchUrl)}" target="_blank" rel="noopener noreferrer">${icon('itch')}View on itch.io</a>` : ''}`;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-play-trailer]')) { e.preventDefault(); if (media[0]?.type === 'youtube') openLb(0, e.target.closest('[data-play-trailer]'), true); else $('#media')?.scrollIntoView({ behavior: 'smooth' }); }
  });
  let promoCode = '';
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-promo-form]'); if (!f) return; e.preventDefault();
    const msg = $('.msg', f); const code = f.elements.code.value.trim();
    if (!code) { msg.textContent = 'Enter a promo code.'; return; }
    msg.textContent = 'Checking…'; msg.className = 'msg';
    try {
      const r = await C.api('games/purchase/promo', { method: 'POST', body: { slug, code } });
      promoCode = r.code; msg.textContent = `${r.code} applied: ${r.percent}% off. You pay ${storeMoney(r.total)}.`; msg.className = 'msg msg--ok';
      $$('[data-store-total]').forEach((x) => (x.textContent = storeMoney(r.total)));
    } catch (err) { promoCode = ''; msg.textContent = err.message; msg.className = 'msg msg--err'; $$('[data-store-total]').forEach((x) => (x.textContent = storeMoney(g.store.price))); }
  });
  function tickSale() {
    $$('[data-sale-end]').forEach((el) => {
      const ms = Date.parse(el.dataset.saleEnd) - Date.now();
      if (ms <= 0) { el.textContent = 'moments'; return; }
      const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), sec = Math.floor(ms % 6e4 / 1e3);
      el.textContent = d ? `${d}d ${h}h ${m}m` : `${h}h ${m}m ${sec}s`;
    });
  }
  setInterval(tickSale, 1000);
  function buyBar() {
    let bar = $('#buyBar'); if (bar) bar.remove();
    document.body.classList.remove('has-dock');
    if (!g.store?.enabled && !g.owned) { // free games get the same phone dock: status plus the one action that matters
      const play = C.playable(g); const label = C.STATUS[g.status]?.label || '';
      bar = document.createElement('div'); bar.id = 'buyBar'; bar.className = 'buy-bar is-on';
      bar.innerHTML = `<div><small style="display:block;opacity:.65">${esc(label)}${g.currentVersion ? ' · ' + esc(C.verLabel(g.currentVersion)) : ''}</small><b>${esc(g.title)}</b></div>` + (play
        ? `<a class="btn btn--grad btn--sm" href="#get">${icon('download')}Download</a>`
        : `<button class="btn btn--grad btn--sm" type="button" data-wish="${esc(g.slug)}" data-wish-style="button" aria-pressed="false">${icon('heart')}Wishlist</button>`);
      document.body.appendChild(bar); document.body.classList.add('has-dock'); return;
    }
    if (!g.store?.enabled || g.owned) return;
    bar = document.createElement('div'); bar.id = 'buyBar'; bar.className = 'buy-bar is-on';
    bar.innerHTML = `<div><small style="display:block;opacity:.65">${esc(g.title)}</small>${g.store.compareAt ? `<del>${storeMoney(g.store.compareAt)}</del>` : ''}<b>${storeMoney(g.store.price)}</b></div><button class="btn btn--grad btn--sm" type="button" data-buy-game>${icon('shopping-bag')}Buy now</button>`;
    document.body.appendChild(bar); document.body.classList.add('has-dock');
  }
  document.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-buy-game]');
    if (!button || !g) return;
    if (!C.state.me) {
      location.href = '/account?next=' + encodeURIComponent(`/games/${slug}#get`);
      return;
    }
    if (!C.state.me.emailVerified) {
      C.toast('Verify your email address before purchasing.');
      location.href = '/account#prefs';
      return;
    }
    const original = button.innerHTML;
    button.disabled = true; button.textContent = 'Preparing secure checkout…';
    try {
      const result = await C.api('games/purchase/init', { method: 'POST', body: { slug, promo: promoCode } });
      if (result.owned) {
        g = await C.api('games/' + encodeURIComponent(slug));
        hero(); downloads(); C.toast('This game is already in your library.');
        return;
      }
      if (!result.url) throw new Error('Paystack did not return a checkout link. Please try again.');
      location.assign(result.url);
    } catch (error) {
      C.toast(error.message || 'Checkout could not be started. Please try again.');
      button.disabled = false; button.innerHTML = original;
    }
  });

  /* ---------- about ---------- */
  function about() {
    const paras = String(g.longDescription || g.description || '').split(/\n{2,}/).filter(Boolean);
    $('#gpAbout').innerHTML = paras.map((p, i) => `<p class="${i === 0 ? 'about__lead' : 'about__p'}">${esc(p).replace(/\n/g, '<br>')}</p>`).join('') +
      (g.characters?.length ? `<div class="chars chars--dark">${g.characters.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>` : '');
    const plats = Object.entries(g.builds || {}).map(([p, b]) => `${C.PLATFORM[p]?.label || p}${b.status === 'available' ? '' : ' (' + (C.BUILD[b.status] || b.status).toLowerCase() + ')'}`);
    const kv = [['Status', C.STATUS[g.status]?.label || g.status], ['Current version', C.verLabel(g.currentVersion)],
      ['Release', C.isDate(g.releaseDate) ? C.fmtDate(g.releaseDate) : g.releaseDate || 'TBA'], ['Engine', [g.engine, g.engineVersion].filter(Boolean).join(' ') || 'Not specified'],
      ['Rating', g.rating], ['Developer', C.state.site?.studio?.name || 'Chaos Games'], ['Platforms', plats.join(', ')]].filter(([, v]) => v);
    const chips = [...(g.genre || []), ...(g.tags || [])];
    $('#gpKv').innerHTML = kv.map(([k, v]) => `<div${k === 'Platforms' ? ' style="grid-column:1/-1"' : ''}><small>${k}</small><b>${esc(v)}</b></div>`).join('') +
      `<div style="grid-column:1/-1"><small>Genre and tags</small>${chips.length ? `<div class="tagrow">${chips.map((t) => `<span class="tag tag--dark">${esc(t)}</span>`).join('')}</div>` : '<b class="is-unknown">Not specified</b>'}</div>`;
    $('#gpFeatures').innerHTML = (g.features || []).length ? g.features.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('') : '<li class="is-unknown"><span>Features: Not specified</span></li>';
  }

  /* ---------- media ---------- */
  const ytId = (u) => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
  /* ---------- screenshots and trailer: one scrolling row (like an app store listing); tapping opens the viewer ---------- */
  const thumbOf = (m) => m.type === 'youtube' ? `https://i.ytimg.com/vi/${m.id}/hqdefault.jpg` : m.poster || m.src;
  function gallery() {
    media = [...(g.trailer && ytId(g.trailer) ? [{ type: 'youtube', id: ytId(g.trailer), caption: `${g.title} trailer` }] : []), ...(g.media || [])];
    const box = $('#gpMedia');
    rail();
    if (!media.length) {
      box.innerHTML = `<div class="soon-media">${[0, 1, 2].map((i) => `<div class="art">${C.cover(g, '', 's' + i)}</div>`).join('')}</div>
        <p class="fine soon-note" style="color:var(--text-d2)">Screenshots and a trailer are on the way. Wishlist ${esc(g.title)} to see them first.</p>`;
      return;
    }
    box.innerHTML = `<div class="shots">
      <button class="shots__nav shots__nav--l" type="button" data-shots="-1" aria-label="Scroll left" hidden><svg width="20" height="20"><use href="#i-arrow"/></svg></button>
      <div class="shots__row" tabindex="0" role="list" aria-label="Screenshots and trailer">${media.map((m, i) => `
        <button class="shot ${m.type !== 'image' ? 'shot--vid' : ''}" type="button" role="listitem" data-i="${i}" aria-label="${esc(m.type === 'youtube' ? 'Play trailer' : m.type === 'video' ? 'Play video: ' + (m.caption || '') : (m.caption || 'Screenshot ' + (i + 1)) + ', open full size')}">
          ${m.type === 'video' && !m.poster ? '<span class="shot__ph" aria-hidden="true"></span>' : `<img src="${esc(thumbOf(m))}" alt="${esc(m.caption || (m.type === 'image' ? `${g.title} screenshot ${i + 1}` : `${g.title} trailer`))}" loading="${i < 3 ? 'eager' : 'lazy'}" decoding="async">`}
          ${m.type !== 'image' ? `<span class="shot__play" aria-hidden="true">${icon('play')}</span>${m.type === 'youtube' ? '<span class="shot__tag">Trailer</span>' : '<span class="shot__tag">Video</span>'}` : ''}
        </button>`).join('')}</div>
      <button class="shots__nav shots__nav--r" type="button" data-shots="1" aria-label="Scroll right" hidden><svg width="20" height="20"><use href="#i-arrow"/></svg></button>
    </div>
    ${media.some((m) => m.caption && m.type === 'image') ? '' : ''}`;
    const row = $('.shots__row', box); const navs = $$('.shots__nav', box);
    $$('.shot img', box).forEach((im) => { const fit = () => { if (im.naturalWidth && im.closest('.shot:not(.shot--vid)')) im.closest('.shot').style.aspectRatio = `${im.naturalWidth} / ${im.naturalHeight}`; edges(); }; im.complete ? fit() : im.addEventListener('load', fit, { once: true }); im.addEventListener('error', () => im.closest('.shot').classList.add('is-broken'), { once: true }); });
    function edges() { const max = row.scrollWidth - row.clientWidth - 2; navs[0].hidden = row.scrollLeft < 8; navs[1].hidden = row.scrollLeft >= max; }
    row.addEventListener('scroll', edges, { passive: true }); addEventListener('resize', edges); edges();
    box.addEventListener('click', (e) => {
      const n = e.target.closest('[data-shots]'); if (n) {
        row.scrollBy({ left: Number(n.dataset.shots) * row.clientWidth * .8, behavior: 'smooth' }); return;
      }
      const t = e.target.closest('.shot'); if (t) openLb(+t.dataset.i, t, media[+t.dataset.i]?.type === 'youtube');
    });
  }

  // Three previews at the foot of the hero (large screens); each opens the viewer.
  function rail() {
    const box = $('#gpRail'); const start = media[0]?.type === 'youtube' ? 0 : 1;
    const pick = media.map((m, i) => i).filter((i) => i === start || i > start + (start ? 0 : 1)).slice(0, 3);
    box.hidden = pick.length < 3; if (box.hidden) return;
    box.innerHTML = pick.map((i, k) => { const m = media[i]; const left = k === 2 ? media.length - 3 : 0;
      return `<button type="button" data-rail="${i}" aria-label="${esc(m.type === 'image' ? `Open screenshot ${i + 1}` : m.type === 'youtube' ? 'Play trailer' : 'Play video')}">${m.type === 'video' && !m.poster ? '' : `<img src="${esc(thumbOf(m))}" alt="" decoding="async">`}${m.type !== 'image' ? `<span class="shot__play" aria-hidden="true">${icon('play')}</span>` : left ? `<span class="gp-rail__more" aria-hidden="true">+${left}</span>` : ''}</button>`; }).join('');
    box.onclick = (e) => { const b = e.target.closest('[data-rail]'); if (b) openLb(+b.dataset.rail, b, media[+b.dataset.rail].type === 'youtube'); };
  }

  /* ---------- viewer: every picture and video, swipe/arrow keys, thumbnails, zoom, swipe down to close ---------- */
  const lb = $('#lightbox'); let lbOpener = null; let zoomed = false;
  const lbStage = () => $('#lbStage');
  let lbPlay = false;
  function openLb(i, opener, play) {
    lbPlay = !!play;
    if (!media.length) return; lbOpener = opener || document.activeElement; lbIndex = Math.max(0, Math.min(i, media.length - 1));
    lb.hidden = false; requestAnimationFrame(() => lb.classList.add('is-open')); C.lockScroll(true);
    $('#lbStrip').innerHTML = media.map((m, k) => `<button type="button" class="lb-thumb" data-k="${k}" aria-label="${esc(m.caption || (m.type === 'image' ? 'Screenshot ' + (k + 1) : m.type === 'youtube' ? 'Trailer' : 'Video'))}"><img src="${esc(thumbOf(m))}" alt="" loading="lazy" onerror="this.remove()">${m.type !== 'image' ? `<span class="lb-thumb__play">${icon('play')}</span>` : ''}</button>`).join('');
    paintLb(); $('[data-lb=close]', lb).focus();
  }
  function closeLb() { if (lb.hidden) return; lb.classList.remove('is-open'); lbStage().innerHTML = ''; setTimeout(() => (lb.hidden = true), 220); C.lockScroll(false); lbOpener?.focus?.(); }
  function step(d) {
    zoomed = false; lbIndex = (lbIndex + d + media.length) % media.length; paintLb();
    const st = lbStage(); st.classList.remove('slide-l', 'slide-r'); void st.offsetWidth; st.classList.add(d > 0 ? 'slide-r' : 'slide-l');
  }
  function paintLb() {
    const m = media[lbIndex]; zoomed = false; const st = lbStage(); st.classList.remove('is-zoomed');
    if (m.type === 'image') {
      st.innerHTML = `<div class="lb-wait" aria-hidden="true"></div><img class="lb-img" src="${esc(m.src)}" alt="${esc(m.caption || g.title + ' screenshot')}" draggable="false">`;
      const im = $('.lb-img', st); im.addEventListener('load', () => $('.lb-wait', st)?.remove(), { once: true }); im.addEventListener('error', () => { st.innerHTML = '<p class="lb-err">This picture could not be loaded.</p>'; }, { once: true });
    } else if (m.type === 'video') st.innerHTML = `<video src="${esc(m.src)}" ${m.poster ? `poster="${esc(m.poster)}"` : ''} controls autoplay playsinline></video>`;
    else {
      st.innerHTML = `<div class="lb-yt"><img src="https://i.ytimg.com/vi/${m.id}/hqdefault.jpg" alt="" onerror="this.remove()"><button class="play" type="button" data-yt="${m.id}" aria-label="Play trailer (loads YouTube)"><span>${icon('play')}</span></button><p class="lb-yt__note">${C.t('Plays from YouTube, which may set its own cookies.')} ${watchLink(m.id)}</p></div>`;
      if (lbPlay && C.consent()?.media) playYt(m.id); // opened from the trailer tile: start straight away
      lbPlay = false;
    }
    lb.style.setProperty('--lb-bg', m.type === 'image' ? `url("${String(m.src).replace(/["\\)]/g, encodeURIComponent)}")` : 'none');
    const cap = $('#lbCap'); cap.textContent = m.caption || '';
    if (m.type === 'image' && /^(https?:)?\/\//.test(m.src) || m.type === 'image' && String(m.src).startsWith('/')) { const a = document.createElement('a'); a.href = m.src; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Open original'; a.className = 'lb-orig'; cap.append(a); } $('#lbCount').textContent = `${lbIndex + 1} / ${media.length}`;
    $$('.lightbox__nav', lb).forEach((b) => (b.hidden = media.length < 2)); $('#lbStrip').hidden = media.length < 2;
    $$('.lb-thumb', lb).forEach((t) => t.setAttribute('aria-current', +t.dataset.k === lbIndex)); $('.lb-thumb[aria-current=true]', lb)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    [lbIndex - 1, lbIndex + 1].forEach((k) => { const n = media[(k + media.length) % media.length]; if (n?.type === 'image') new Image().src = n.src; }); // warm the neighbours
  }
  const watchLink = (id) => `<a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer">${C.t('Watch on YouTube')}</a>`;
  function playYt(id) {
    const box = $('.lb-yt', lb); if (!box) return;
    box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1" title="${esc(g.title)} trailer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><p class="lb-yt__note">${watchLink(id)}</p>`;
  }
  function setZoom(on, ev) {
    const im = $('.lb-img', lbStage()); if (!im) return; zoomed = on; lbStage().classList.toggle('is-zoomed', on);
    if (on && ev) { const r = im.getBoundingClientRect(); im.style.transformOrigin = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`; }
  }
  let lastTap = 0;
  lb.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lb]')?.dataset.lb; if (a === 'close') return closeLb(); if (a === 'prev') return step(-1); if (a === 'next') return step(1);
    const th = e.target.closest('.lb-thumb'); if (th) { lbIndex = +th.dataset.k; return paintLb(); }
    const yt = e.target.closest('[data-yt]');
    if (yt) return playYt(yt.dataset.yt); // pressing play is the go-ahead for this one video
    if (e.target.classList.contains('lb-img')) {
      if (matchMedia('(pointer: coarse)').matches) { const now = Date.now(); if (now - lastTap > 320) { lastTap = now; return; } lastTap = 0; }
      return setZoom(!zoomed, e);
    }
    if (e.target === lbStage() || e.target.classList.contains('lightbox__stage')) closeLb();
  });
  lb.addEventListener('pointermove', (e) => { if (zoomed && e.pointerType === 'mouse') { const im = $('.lb-img', lbStage()); if (im) { const r = im.parentElement.getBoundingClientRect(); im.style.transformOrigin = `${Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))}% ${Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100))}%`; } } });
  addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'Home') { lbIndex = 0; paintLb(); } else if (e.key === 'End') { lbIndex = media.length - 1; paintLb(); }
    else if (e.key === 'Tab') { const f = $$('button, [href]', lb).filter((x) => !x.hidden && x.offsetParent !== null); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
  });
  let pan = null;
  lb.addEventListener('touchmove', (e) => {
    if (!zoomed || e.touches.length !== 1) return; const im = $('.lb-img', lbStage()); if (!im) return;
    const t = e.touches[0]; if (pan) { const r = im.getBoundingClientRect(); const o = (im.style.transformOrigin || '50% 50%').split(' ').map(parseFloat);
      im.style.transformOrigin = `${Math.max(0, Math.min(100, o[0] - ((t.clientX - pan.x) / r.width) * 100))}% ${Math.max(0, Math.min(100, o[1] - ((t.clientY - pan.y) / r.height) * 100))}%`; }
    pan = { x: t.clientX, y: t.clientY }; e.preventDefault();
  }, { passive: false });
  lb.addEventListener('touchend', () => { pan = null; });
  let t0 = null; lb.addEventListener('touchstart', (e) => { t0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (!t0 || zoomed) { t0 = null; return; } const dx = e.changedTouches[0].clientX - t0.x, dy = e.changedTouches[0].clientY - t0.y; t0 = null;
    if (dy > 90 && dy > Math.abs(dx) * 1.5) closeLb(); else if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  });

  /* ---------- downloads ---------- */
  const stateOf = (b) => !b ? 'none' : b.status === 'available' ? 'available' : b.status === 'beta' ? 'beta' : b.status === 'coming-soon' ? 'soon' : 'planned';
  function downloads() {
    const plats = Object.keys(g.builds || {});
    const paid = Boolean(g.store?.enabled);
    const lockedOn = (p) => C.isPaid(g, p) && !g.owned; // only the platforms you charge for are locked
    const price = paid ? storeMoney(g.store.price) : '';
    const paidNames = paid ? plats.filter((p) => C.isPaid(g, p)).map((p) => C.PLATFORM[p]?.label || p) : [];
    const freeNames = paid ? plats.filter((p) => !C.isPaid(g, p) && g.builds[p]?.status === 'available').map((p) => C.PLATFORM[p]?.label || p) : [];
    const st = g.store || {};
    const save = st.compareAt && st.compareAt > st.price ? Math.round((1 - st.price / st.compareAt) * 100) : 0;
    const storePanel = paid ? `<section class="store-offer" aria-label="Game purchase">
      <div class="store-offer__top"><div>${st.onSale && !g.owned ? `<span class="store-offer__badge">${icon('spark')}Sale${save ? ` · ${save}% off` : ''}${st.saleEndsAt ? ` · ends in <span class="store-offer__timer" data-sale-end="${esc(st.saleEndsAt)}"></span>` : ''}</span><br>` : ''}
          <span class="eyebrow">CHAOS GAMES STORE · ONE-TIME PURCHASE</span><h3>${g.owned ? 'In your library' : freeNames.length ? `Get the ${esc(paidNames.join(' / '))} version` : 'Get the full game'}</h3></div>
        ${g.owned ? '' : `<div class="store-offer__price">${st.compareAt ? `<del>${storeMoney(st.compareAt)}</del>` : ''}<strong data-store-total>${price}</strong></div>`}</div>
      ${freeNames.length && !g.owned ? `<p class="fine">${esc(freeNames.join(' and '))} ${freeNames.length > 1 ? 'are' : 'is'} free to download.</p>` : ''}
      ${st.summary ? `<p>${esc(st.summary)}</p>` : '<p>Purchase once and keep this game linked to your Chaos Games account.</p>'}
      ${st.features?.length ? `<ul class="store-offer__features">${st.features.map((item) => `<li>${icon('check')}<span>${esc(item)}</span></li>`).join('')}</ul>` : ''}
      <div class="store-offer__foot">${g.owned
        ? `<span class="status status--ok">${icon('check')}Purchased</span><small>${paidNames.length ? esc(paidNames.join(' and ')) + ' unlocked' : 'Every available platform is unlocked'} on this account. New versions are always included: you never pay again, just keep this account active and sign in to download.</small>`
        : `<button class="btn btn--grad" type="button" data-buy-game>${icon('shopping-bag')}Buy game · <span data-store-total>${price}</span></button><small>Secure checkout with Mobile Money or card. ${C.state.me ? 'Your purchase is saved on your account.' : 'You need a Chaos Games account (a verified email) to buy and download.'} New versions are always included, so you never pay twice.</small>`}</div>
      ${g.owned ? '' : `<details class="store-offer__promo"><summary>Have a promo code?</summary><form data-promo-form novalidate><input name="code" maxlength="30" placeholder="PROMO CODE" aria-label="Promo code" autocomplete="off"><button class="btn btn--line on-dark btn--sm" type="submit">Apply</button><div class="msg" role="status"></div></form></details>
        <ul class="store-offer__trust"><li>${icon('lock')}Payments by Paystack</li><li>${icon('check')}Unlocks instantly after payment</li><li>${icon('download')}Re-download on any device</li><li>${icon('check')}New versions are free for owners</li></ul>`}
    </section>` : '';
    const betaNote = g.hasBeta ? `<div class="beta-cta">${icon('spark')}<div><b>${C.t('Want to try builds before everyone else?')}</b><small>${C.t('Join the beta program for early test builds.')}</small></div><a class="btn btn--line on-dark btn--sm" href="/account?beta=${esc(g.slug)}#beta">${C.t('Apply for beta')}</a></div>` : '';
    if (!plats.length) { $('#gpDownloads').innerHTML = storePanel + `<p class="muted" style="color:var(--text-d2)">No builds yet. ${esc(g.title)} is still in development.</p>` + betaNote; return; }
    if (C.OS && !plats.includes(C.OS)) plats.unshift(C.OS);
    const order = ['available', 'beta', 'soon', 'planned'];
    plats.sort((a, b) => (Number(b === C.OS) - Number(a === C.OS)) ||
      (order.indexOf(stateOf(g.builds[a])) - order.indexOf(stateOf(g.builds[b]))));
    $('#gpDownloads').innerHTML = storePanel + plats.map((p) => {
      const b = g.builds[p]; const st = stateOf(b); const label = C.PLATFORM[p]?.label || p; const mine = p === C.OS;
      const live = Boolean(b) && (st === 'available' || st === 'beta');
      const bits = [b?.filename || C.PLATFORM[p]?.fmt, b?.version && C.verLabel(b.version), b?.size && C.fmtSize(b.size), b?.uploadedAt && 'Updated ' + C.fmtDate(b.uploadedAt)].filter(Boolean).join(' · ');
      return `<div class="dl-state ${mine ? 'is-mine' : ''} ${C.isPaid(g, p) && g.owned ? 'is-unlocked' : ''}" style="margin-bottom:10px"><div class="dl-state__row">
          <span class="detect__ic">${icon(p)}</span>
          <div class="dl-state__info"><b>${esc(label)}${st === 'beta' ? ' (beta)' : ''} ${mine ? '<span class="mine-tag">Your device</span>' : ''}</b>
            <small>${!b ? `No ${esc(label)} build has been published for this game.` : live ? esc(bits) : st === 'soon' ? 'Coming soon. This build is being prepared.' : 'Planned. On the roadmap, no date yet.'}</small></div>
          ${!b ? `<span class="status status--muted">Not available</span>` : live ? (lockedOn(p) ? `<span class="status status--warn">Purchase required</span>` : `<a class="btn btn--grad" href="/api/download/${esc(g.slug)}/${p}" ${b.url ? 'target="_blank" rel="noopener"' : 'download'}>${icon('download')}Download</a>`)
            : `<span class="status status--muted">${st === 'soon' ? 'Soon' : 'Planned'}</span>`}</div>
        ${live && b.mirrors?.length ? `<p class="fine mirrors">${C.t('Also on')}: ${b.mirrors.map((m) => `<a href="/api/download/${esc(g.slug)}/${p}?mirror=${encodeURIComponent(m.name)}" target="_blank" rel="noopener">${esc(m.name)}</a>`).join(' · ')}</p>` : ''}
        ${p === 'android' && live ? '<p class="fine" style="margin-top:8px">Android may ask you to allow installs from your browser the first time. That’s normal for games not installed through a store.</p>' : ''}
      </div>`;
    }).join('') + betaNote;
  }

  /* ---------- leaderboard + comments ---------- */
  function community() {
    const CC = window.ChaosCommunity; if (!CC) return;
    if (C.playable(g) || g.leaderboard) { $('#leaderboard').hidden = false; CC.leaderboard($('#gpBoard'), g.slug, { dark: true }); }
    else $$('[data-only=leaderboard]').forEach((a) => a.remove());
    CC.comments($('#gpComments'), 'game:' + g.slug, { dark: true });
  }

  /* ---------- requirements ---------- */
  function requirements() {
    const info = g.requirementsInfo; const legacy = g.requirements || {};
    const STD = [['os', 'Operating system'], ['cpu', 'Processor'], ['ram', 'Memory'], ['gpu', 'Graphics'], ['storage', 'Storage']];
    const nice = (k) => (STD.find(([x]) => x === k.toLowerCase())?.[1]) || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
    const dl = (obj, std) => {
      const o = {}; Object.entries(obj || {}).forEach(([k, v]) => { o[k.toLowerCase()] = [k, v]; });
      const keys = [...(std ? STD.map(([k]) => k) : []), ...Object.keys(o).filter((k) => !std || !STD.some(([x]) => x === k))];
      return `<dl class="reqlist">${keys.map((k) => { const v = o[k]?.[1]; return `<div><dt>${esc(nice(o[k]?.[0] || k))}</dt><dd class="${v ? '' : 'is-unknown'}">${v ? esc(v) : 'Not specified'}</dd></div>`; }).join('')}</dl>`;
    };
    const unknownRow = (label, v) => `<div><dt>${label}</dt><dd class="${v ? '' : 'is-unknown'}">${v ? esc(v) : 'Not specified'}</dd></div>`;
    const plat = (p) => {
      const b = (g.builds || {})[p] || {}; const i = b.info || {}; const l = legacy[p];
      if (!l && !Object.keys(i).length) return '';
      const rows = p === 'android'
        ? [unknownRow('Package ID', i.packageId), unknownRow('Version code', i.versionCode), unknownRow('Minimum SDK', i.minSdk), unknownRow('Target SDK', i.targetSdk), unknownRow('Architectures', (i.architectures || []).join(', '))]
        : [unknownRow('Architecture', i.architecture), ...Object.entries(i.requirements || {}).map(([k, v]) => unknownRow(esc(nice(k)), v))];
      return `<div><span class="detect__ic">${icon(p)}</span><div><b>${esc(C.PLATFORM[p]?.label || p)}</b>${l ? `<p>${esc(l)}</p>` : ''}${Object.keys(i).length ? `<dl class="reqlist reqlist--tight">${rows.join('')}</dl>` : ''}</div></div>`;
    };
    const cards = [...new Set([...Object.keys(legacy), ...Object.keys(g.builds || {})])].map(plat).join('');
    const hasMinRec = info && (Object.keys(info.minimum || {}).length || Object.keys(info.recommended || {}).length);
    const ev = info?.evidence || 'unknown'; const evLabel = (window.GameDetails || {}).EVIDENCE_LABEL || {}; const evText = (window.GameDetails || {}).EVIDENCE_TEXT || {};
    const t = g.testing; const tested = (t?.testedPlatforms || []).map((p) => C.PLATFORM[p]?.label || p);
    $('#gpReq').className = 'reqwrap';
    if (!cards && !hasMinRec) { $('#gpReq').innerHTML = `<p class="is-unknown">System requirements: Not specified</p>`; return; }
    $('#gpReq').innerHTML = `<p class="evidence evidence--${esc(ev)}"><span class="evidence__badge">${esc(evLabel[ev] || ev)}</span><span>${esc(evText[ev] || '')}</span></p>
      ${hasMinRec ? `<div class="reqcols"><div class="reqbox"><b>Minimum</b>${dl(info.minimum, true)}</div><div class="reqbox"><b>Recommended</b>${dl(info.recommended, true)}</div></div>` : ''}
      ${cards ? `<div class="reqgrid">${cards}</div>` : ''}
      <p class="fine testing">${tested.length ? `<b>Tested on:</b> ${esc(tested.join(', '))}.` : '<b>Tested on:</b> <span class="is-unknown">Not specified</span>'} ${(t?.notes || []).map((n) => esc(n)).join(' ')}</p>`;
  }


  /* ---------- what's new since this device last downloaded, and a device check ---------- */
  const seenKey = () => 'cg-seen-' + g.slug;
  const getSeen = () => { try { return localStorage.getItem(seenKey()) || ''; } catch { return ''; } };
  const setSeen = (v) => { try { localStorage.setItem(seenKey(), v); } catch { /* storage unavailable */ } };
  function whatsNew() {
    const host = $('#gpDownloads'); if (!host) return;
    const vs = (g.versions || []).filter((v) => (v.channel || 'stable') === 'stable');
    host.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="/api/download/"]'); if (!a) return;
      if (vs[0]) setSeen(vs[0].version);
      askDownloadWorked(a, host);
    });
    const seen = getSeen(); if (!seen || !vs.length) return;
    const all = g.versions || []; const at = all.findIndex((v) => v.version === seen); if (at <= 0) return;
    const fresh = all.slice(0, at).filter((v) => (v.channel || 'stable') === 'stable'); if (!fresh.length) return;
    const box = document.createElement('div'); box.className = 'newsince';
    box.innerHTML = `<div><b>New since you last downloaded (${esc(C.verLabel(seen))})</b><button type="button" class="linkbtn" data-wn-x aria-label="Dismiss">Dismiss</button></div>
      <ul>${fresh.slice(0, 3).map((v) => `<li><b>${esc(C.verLabel(v.version))}</b>${v.date ? ` · ${esc(C.fmtDate(v.date))}` : ''}<ul>${(v.notes || []).slice(0, 4).map((n) => `<li>${esc(n)}</li>`).join('')}</ul></li>`).join('')}</ul>
      ${fresh.length > 3 ? `<a href="#updates">See all ${fresh.length} updates</a>` : ''}`;
    box.querySelector('[data-wn-x]').onclick = () => { setSeen(vs[0].version); box.remove(); };
    host.prepend(box);
  }
  // Ask once, after a download is started, whether it worked. Anonymous, optional, and only a total is stored.
  function askDownloadWorked(a, host) {
    const plat = (/\/api\/download\/[^/]+\/([a-z]+)/.exec(a.getAttribute('href')) || [])[1]; if (!plat) return;
    host.querySelector('.dlask')?.remove();
    const row = document.createElement('div'); row.className = 'dlask'; row.setAttribute('role', 'status');
    row.innerHTML = '<span>Download started. Did it work?</span><button type="button" class="btn btn--outline btn--sm" data-r="worked">Yes</button><button type="button" class="btn btn--outline btn--sm" data-r="problem">I had a problem</button>';
    row.addEventListener('click', (e) => {
      const r = e.target.closest('[data-r]')?.dataset.r; if (!r) return;
      fetch('/api/download-report', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cg': '1' }, body: JSON.stringify({ slug: g.slug, platform: plat, result: r }) }).catch(() => {});
      row.innerHTML = r === 'worked' ? 'Thanks for letting us know.' : 'Sorry about that. Please <a href="/support">contact support</a> and tell us which device you are using.';
    });
    setTimeout(() => a.closest('.dl-state')?.after(row), 4000);
  }
  const toMb = (txt) => { const m = /(\d+(?:\.\d+)?)\s*(gb|gib|mb|mib)/i.exec(String(txt || '')); return m ? Math.round(parseFloat(m[1]) * (/^g/i.test(m[2]) ? 1024 : 1)) : null; };
  function compat() {
    const host = $('#gpReq'); if (!host) return;
    const min = g.requirementsInfo?.minimum || {};
    const key = Object.keys(min).find((k) => /^(ram|memory)$/i.test(k));
    const need = key ? toMb(min[key]) : null;
    const wrap = document.createElement('section'); wrap.className = 'compat'; wrap.setAttribute('aria-label', 'Device compatibility check');

    // Browser platform strings are not device types: Android browsers can report
    // "Linux", and privacy modes may reduce or omit hardware hints entirely.
    const ua = navigator.userAgent || '';
    const uaData = navigator.userAgentData || null;
    const platform = String(uaData?.platform || navigator.platform || '').toLowerCase();
    const touchPoints = Number(navigator.maxTouchPoints) || 0;
    const android = C.OS === 'android' || /Android/i.test(ua) || /android/i.test(platform);
    const iphoneOrIpod = /iPhone|iPod/i.test(ua);
    const ipad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
    const screenShortSide = Math.min(Number(screen.width) || 9999, Number(screen.height) || 9999);
    const androidTablet = android && !/\bMobile\b/i.test(ua) && screenShortSide >= 600;
    const coarseTouch = (() => {
      try { return matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches; }
      catch { return false; }
    })();
    const smallTouchScreen = touchPoints > 0 && coarseTouch &&
      Math.min(screen.width || 9999, screen.height || 9999) <= 900;
    // Some Android browsers in desktop-site/privacy modes expose only "Linux".
    // Treat Linux as Android only when independent mobile/touch signals agree.
    const chromeLike = /Chrome|Chromium|CriOS/i.test(ua);
    const androidLikely = C.OS === 'android' || (!android && /linux/i.test(platform) &&
      (uaData?.mobile === true || (chromeLike && smallTouchScreen)));
    const mobileHint = C.OS === 'android' || uaData?.mobile === true || android || iphoneOrIpod || ipad ||
      /\bMobile\b/i.test(ua) || androidLikely;
    const tabletHint = ipad || androidTablet ||
      (androidLikely && Math.min(screen.width || 9999, screen.height || 9999) >= 600);
    const device = mobileHint ? (tabletHint ? 'Tablet' : 'Phone')
      : (smallTouchScreen && !/Windows NT|Macintosh/i.test(ua) ? 'Phone / tablet' : 'Computer');
    let os = android || androidLikely ? 'Android'
      : iphoneOrIpod || ipad ? 'iOS / iPadOS'
      : /Windows/i.test(ua) || /win/i.test(platform) ? 'Windows'
      : /Mac OS|Macintosh/i.test(ua) || /mac/i.test(platform) ? 'macOS'
      : /CrOS/i.test(ua) || /chrome.?os/i.test(platform) ? 'ChromeOS'
      : androidLikely ? 'Android (estimated from mobile signals)'
      : mobileHint ? 'Mobile system (browser hides details)'
      : /Linux/i.test(ua) || /linux/i.test(platform) ? 'Linux'
      : 'Not identified by browser';

    const mem = Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory > 0 ? navigator.deviceMemory : null;
    const cores = Number.isFinite(navigator.hardwareConcurrency) && navigator.hardwareConcurrency > 0 ? navigator.hardwareConcurrency : null;
    const fmt = (bytes) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${Math.round(bytes / 1024 ** 2)} MB` : `${Math.round(bytes / 1024)} KB`;
    wrap.innerHTML = `<b>Check my device</b>
      <p class="fine">We use browser-provided hints to estimate your device. Some browsers, including private browsing modes, hide hardware details. This check stays on this device; nothing from it is sent to Chaos Games.</p>
      <div class="compat__facts" aria-live="polite">
        <div><span>Device</span><b id="cpDevice">${device}</b></div>
        <div><span>System</span><b id="cpOs">${os}</b></div>
        <div><span>Processor threads</span><b id="cpCores">${cores ? `About ${cores}` : 'Not provided by browser'}</b></div>
        <div><span>Browser storage allowance</span><b id="cpStorage">Checking…</b></div>
      </div>
      <p class="fine" id="cpStorageNote">Browser storage is the space this website may use, not your phone's total storage or remaining free space. Private browsing may report a temporary or restricted allowance.</p>
      <div class="compat__row"><label for="cpRam">Memory (GB)</label><input id="cpRam" type="number" min="0.5" max="1024" step="0.5" inputmode="decimal" value="${mem || ''}" placeholder="Enter RAM if unknown"><span class="compat__out" role="status" aria-live="polite"></span></div>
      <p class="fine" id="cpRamNote">${mem ? 'Approximate browser estimate. Browsers may round or limit this value.' : 'Your browser does not reveal RAM. Private browsing can limit this too; enter the device memory manually for a comparison.'}</p>`;
    const $in = wrap.querySelector('#cpRam'); const out = wrap.querySelector('.compat__out');
    const compare = () => {
      const gb = Number.parseFloat($in.value); out.className = 'compat__out';
      if (!Number.isFinite(gb) || gb <= 0) { out.textContent = "Enter memory to compare with the game's requirements."; return; }
      if (need === null) { out.textContent = "Can't compare memory: the studio hasn't published a minimum for this game."; return; }
      const ok = gb * 1024 >= need; out.classList.add(ok ? 'is-ok' : 'is-low');
      out.textContent = ok ? `Meets the published minimum memory (${min[key]}).` : `Below the published minimum memory (${min[key]}).`;
    };
    $in.addEventListener('input', compare); compare();
    const storage = navigator.storage;
    if (storage && typeof storage.estimate === 'function') {
      storage.estimate().then((info) => {
        const quota = Number(info.quota); const usage = Number(info.usage);
        const label = Number.isFinite(quota) && quota > 0
          ? `${fmt(quota)} allowed · ${Number.isFinite(usage) ? fmt(usage) + ' used' : 'usage unknown'}`
          : 'Not provided by browser';
        wrap.querySelector('#cpStorage').textContent = label;
      }).catch(() => { wrap.querySelector('#cpStorage').textContent = 'Not available'; });
    } else wrap.querySelector('#cpStorage').textContent = 'Not supported by browser';
    // Chromium's high-entropy client hints can reveal the real platform when
    // the low-entropy UA/platform value is reduced to Linux.
    if (uaData && typeof uaData.getHighEntropyValues === 'function') {
      uaData.getHighEntropyValues(['platform', 'platformVersion', 'model']).then((hints) => {
        const actualPlatform = String(hints.platform || '').toLowerCase();
        const osNode = wrap.querySelector('#cpOs');
        const deviceNode = wrap.querySelector('#cpDevice');
        if (!osNode || !deviceNode) return;
        if (/android/.test(actualPlatform)) {
          osNode.textContent = 'Android';
          if (!mobileHint) deviceNode.textContent = hints.model ? 'Phone / tablet' : 'Mobile device';
        } else if (/chrome.?os/.test(actualPlatform)) {
          osNode.textContent = 'ChromeOS';
        } else if (/windows/.test(actualPlatform)) {
          osNode.textContent = 'Windows';
        } else if (/mac/.test(actualPlatform)) {
          osNode.textContent = 'macOS';
        } else if (/linux/.test(actualPlatform) && !androidLikely) {
          osNode.textContent = 'Linux';
        }
      }).catch(() => {});
    }
    host.append(wrap);
  }

  /* ---------- install, controls, known issues ---------- */
  function playInfo() {
    const none = '<p class="is-unknown">Not specified</p>';
    const controls = Object.entries(g.controls || {}).filter(([, v]) => (v || []).length);
    const steps = g.installation || []; const issues = g.knownIssues || [];
    const cap = (k) => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
    $('#gpPlay').classList.toggle('is-empty', !steps.length && !controls.length && !issues.length);
    $('#gpPlay').innerHTML = `
      <section class="gpi gpi--install" aria-labelledby="pi-i"><h3 id="pi-i">How to install</h3>${steps.length ? `<ol class="gpi-steps">${steps.map((x) => `<li><span>${esc(x)}</span></li>`).join('')}</ol>` : none}</section>
      <section class="gpi gpi--controls" aria-labelledby="pi-c"><h3 id="pi-c">Controls</h3>${controls.length ? `<ul class="gpi-ctl">${controls.map(([k, v]) => `<li><span class="gpi-ctl__k">${esc(cap(k))}</span><span class="gpi-ctl__v">${v.map((x) => esc(x)).join('<br>')}</span></li>`).join('')}</ul>` : none}</section>
      <section class="gpi gpi--issues" aria-labelledby="pi-k"><h3 id="pi-k">Known issues</h3>${issues.length ? `<ul class="gpi-issues">${issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : none}</section>`;
  }

  /* ---------- update history: search + channel filter + highlight ---------- */
  let chan = 'all';
  function history() {
    const vs = g.versions || [];
    if (!vs.length) { $('#updates .vh-tools').hidden = true; $('#vhList').innerHTML = `<li><b>No releases yet</b><p class="fine" style="color:var(--text-d2)">The first public build will show up here.</p></li>`; return; }
    const chans = [...new Set(vs.map((v) => v.channel || 'stable'))];
    $('#vhChan').innerHTML = ['all', ...chans].map((c) => `<button class="chip chip--dark ${c === 'all' ? 'is-on' : ''}" data-chan="${esc(c)}" aria-pressed="${c === 'all'}">${c === 'all' ? 'All' : esc(c[0].toUpperCase() + c.slice(1))}</button>`).join('');
    $('#vhChan').hidden = chans.length < 2;
    $('#vhChan').addEventListener('click', (e) => { const b = e.target.closest('[data-chan]'); if (!b) return; chan = b.dataset.chan; $$('#vhChan .chip').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b); }); paintHistory(); });
    let t; $('#vhQ').addEventListener('input', () => { clearTimeout(t); t = setTimeout(paintHistory, 120); });
    paintHistory();
  }
  function paintHistory() {
    const q = $('#vhQ').value.trim().toLowerCase(); const vs = g.versions || [];
    const re = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null;
    const hl = (s) => re ? esc(s).replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`) : esc(s);
    const list = vs.filter((v) => (chan === 'all' || (v.channel || 'stable') === chan) && (!q || [v.version, v.channel, v.date, ...(v.notes || [])].join(' ').toLowerCase().includes(q)));
    $('#vhCount').textContent = q || chan !== 'all' ? `${list.length} of ${vs.length} releases` : `${vs.length} release${vs.length === 1 ? '' : 's'}`;
    $('#vhList').innerHTML = list.map((v) => `<li class="${v === vs[0] ? 'is-latest' : ''}"><div class="timeline__h"><b>${hl(C.verLabel(v.version))}</b>
        ${v === vs[0] ? '<span class="status status--ok">Latest</span>' : ''}${v.channel && v.channel !== 'stable' ? `<span class="tag tag--dark">${esc(v.channel)}</span>` : ''}
        ${v.date ? `<time datetime="${esc(v.date)}">${C.fmtDate(v.date)}</time>` : '<span class="is-unknown">Date not specified</span>'}</div>
        <ul>${(v.notes || []).map((n) => `<li>${hl(n)}</li>`).join('')}</ul></li>`).join('') || `<li><b>No updates match “${esc(q)}”</b></li>`;
  }

  /* ---------- launch / update alerts ---------- */
  function alerts() {
    const me = C.state.me; const box = $('#gpAlert'); const released = C.playable(g); const wished = C.state.wishlist.has(g.slug);
    const title = released ? `Stay up to date with ${esc(g.title)}` : `Get an email when ${esc(g.title)} launches`;
    if (me) {
      const pref = released ? me.prefs?.updates : me.prefs?.launches;
      box.innerHTML = `<div class="form__head"><span class="ic">${icon('bell')}</span><div><b>${title}</b><small style="color:var(--text-d2)">Signed in as ${esc(me.email)}</small></div></div>
        <p style="color:#dedee9">${wished ? `${esc(g.title)} is on your wishlist.` : `Add ${esc(g.title)} to your wishlist and we'll email you.`} ${pref ? `${released ? 'Update' : 'Launch'} emails are <b>on</b>.` : `${released ? 'Update' : 'Launch'} emails are <b>off</b> in your account settings.`}
        ${me.emailVerified ? '' : ' Verify your email address so we can send them.'}</p>
        <div class="actions">${wished ? '' : `<button class="btn btn--grad" data-wish="${esc(g.slug)}" data-wish-style="button" aria-pressed="false">${icon('heart')}Add to wishlist</button>`}
          <a class="btn btn--line on-dark" href="/account#prefs">Email preferences</a></div>`;
      return;
    }
    box.innerHTML = `<div class="form__head"><span class="ic">${icon('bell')}</span><div><b>${title}</b><small style="color:var(--text-d2)">${released ? 'News and big updates, no spam.' : 'One email on launch day. Nothing else.'}</small></div></div>
      <form novalidate><div class="field"><label class="sr" for="alEmail">Email address</label><input id="alEmail" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" required data-req="Enter your email address."></div>
        <button class="btn btn--grad" type="submit">${icon('bell')}${released ? 'Subscribe' : 'Notify me'}</button><div class="msg" role="status"></div></form>
      <p class="fine" style="color:var(--text-d2)">Or <a href="/account?next=${encodeURIComponent(location.pathname)}" style="text-decoration:underline">create a free account</a> to sync your wishlist across devices. See our <a href="/privacy" style="text-decoration:underline">privacy policy</a>.</p>`;
    const f = $('form', box);
    if (released) C.wireForm(f, 'newsletter', (r) => (r.needsConfirm ? (r.mailStatus === 'sent' ? 'Almost there: check your inbox (including spam) and confirm.' : 'Your confirmation email is queued. Check again shortly.') : "You're subscribed."));
    else C.wireForm(f, 'launch-alert', (r) => (r.needsConfirm ? (r.mailStatus === 'sent' ? 'Check your inbox (including spam) and confirm. Then you’re on the list.' : 'Your confirmation email is queued. Check again shortly.') : `You're on the list for ${g.title}.`), { transform: (d) => ({ ...d, slug: g.slug }) });
  }

  /* ---------- share ---------- */
  function share() {
    const url = location.origin + '/games/' + g.slug; const text = `${g.title}: ${g.tagline}`;
    $('#gpShare').innerHTML = `${navigator.share ? `<button class="btn btn--line on-dark btn--sm" data-sh="native">${icon('share')}Share</button>` : ''}
      <button class="btn btn--line on-dark btn--sm" data-copy="${esc(url)}" data-copy-msg="Link copied">${icon('link')}Copy link</button>
      <a class="btn btn--line on-dark btn--sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}">${icon('whatsapp')}WhatsApp</a>
      <a class="btn btn--line on-dark btn--sm" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}">${icon('xsocial')}Post</a>`;
    $('[data-sh=native]')?.addEventListener('click', () => navigator.share({ title: g.title, text, url }).catch(() => {}));
  }

  /* ---------- sub-nav scroll spy ---------- */
  function spy() {
    const links = $$('#subnav a'); const map = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; links.forEach((a) => a.classList.remove('is-active'));
      const a = map.get(e.target.id);
      if (!a) return;
      a.classList.add('is-active');
      // Keep the sub-navigation aligned horizontally without scrollIntoView(),
      // which can also move the document vertically on mobile browsers.
      const nav = $('#subnav');
      const left = a.offsetLeft - Math.max(0, (nav.clientWidth - a.offsetWidth) / 2);
      const max = Math.max(0, nav.scrollWidth - nav.clientWidth);
      const target = Math.min(max, Math.max(0, left));
      if (Math.abs(nav.scrollLeft - target) > 8) {
        nav.scrollTo({ left: target, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    }), { rootMargin: '-45% 0px -50% 0px' });
    map.forEach((_, id) => document.getElementById(id) && io.observe(document.getElementById(id)));
  }
})();
