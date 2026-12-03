/* Chaos Games — front-end (vanilla JS, no build step) */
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
  let wish = new Set(store.get('cg-wishlist', []));

  /* ---------- data ---------- */
  async function load() {
    try {
      const r = await fetch('/api/site', { cache: 'no-store' });
      if (!r.ok) throw 0; SITE = await r.json(); LIVE = true;
    } catch {
      const r = await fetch('data/site.json'); SITE = await r.json(); LIVE = false;
    }
  }
  async function post(endpoint, data) {
    if (!LIVE) { // static hosting: keep it locally so nothing is lost while testing
      const q = store.get('cg-outbox', []); q.push({ endpoint, data, at: Date.now() }); store.set('cg-outbox', q);
      return { ok: true, offline: true };
    }
    const r = await fetch('/api/' + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    return j;
  }

  async function accountRequest(path, options = {}) {
    const r = await fetch('/api/' + path, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Account request failed'); return j;
  }
  async function initAccount() {
    try { const data=await accountRequest('auth/me'); ACCOUNT=data.user; if(ACCOUNT) { const previous=[...wish]; const merged=[...new Set([...(ACCOUNT.wishlistSlugs||[]),...previous])]; const result=await accountRequest('account/wishlist',{method:'POST',body:JSON.stringify({slugs:merged,preserveCounts:true})}); wish=new Set(result.wishlistSlugs||[]); store.set('cg-wishlist',[...wish]); ACCOUNT.wishlistSlugs=[...wish]; SITE.games.forEach((g)=>{if(previous.includes(g.slug)&&!(data.user.wishlistSlugs||[]).includes(g.slug))g.wishlists=(g.wishlists||0)+1;}); } } catch { ACCOUNT=null; }
    updateAccountButton(); updateWishBadge();
  }
  function updateAccountButton(){const b=$('#openAccount');if(b)b.textContent=ACCOUNT?(ACCOUNT.name.split(/\s+/)[0]||'Account'):'Sign in';}
  function renderAccount(){const signed=$('#accountSignedIn'),forms=$('#accountForms');if(ACCOUNT){forms.hidden=true;signed.hidden=false;signed.innerHTML='<div class="account-profile"><span class="account-avatar">'+esc(ACCOUNT.name.slice(0,1).toUpperCase())+'</span><div><b>'+esc(ACCOUNT.name)+'</b><small>'+esc(ACCOUNT.email)+'</small><small>'+ (ACCOUNT.emailVerified?'Email verified':'Email verification pending') +'</small><small>Member since '+esc(ACCOUNT.createdAt?fmtDate(ACCOUNT.createdAt):'recently')+'</small></div></div><div class="account-settings"><label><input type="checkbox" id="accountNotify" '+(ACCOUNT.notifyLaunch!==false?'checked':'')+'> Email me when wishlisted games launch</label><p class="fine">Launch emails are queued and will be sent after studio email delivery is configured.</p></div><section class="account-security"><h4>Security</h4><form id="accountPasswordForm"><label>Current password<input type="password" name="currentPassword" autocomplete="current-password" required></label><label>New password <small>(10–200 characters)</small><input type="password" name="newPassword" autocomplete="new-password" minlength="10" maxlength="200" required></label><button class="btn btn--line-ink" type="submit">Update password</button><p class="form__msg" role="status"></p></form><button class="account-text-btn" id="revokeSessions" type="button">Sign out of other devices</button><p class="fine">Changing your password also signs out other devices.</p></section><button class="btn btn--line-ink" id="accountLogout" type="button">Sign out</button>';$('#accountNotify').onchange=async(e)=>{try{const r=await accountRequest('account/preferences',{method:'PATCH',body:JSON.stringify({notifyLaunch:e.target.checked})});ACCOUNT=r.user;toast('Preference saved');}catch(err){e.target.checked=!e.target.checked;toast(err.message);}};$('#accountPasswordForm').onsubmit=async(e)=>{e.preventDefault();const form=e.currentTarget,msg=$('.form__msg',form),button=$('button[type=submit]',form),payload=Object.fromEntries(new FormData(form));button.disabled=true;msg.textContent='Updating password…';try{const r=await accountRequest('account/password',{method:'POST',body:JSON.stringify(payload)});ACCOUNT=r.user;form.reset();msg.className='form__msg';msg.textContent='Password updated. Other devices have been signed out.';toast('Password updated');}catch(err){msg.className='form__msg is-err';msg.textContent=err.message;}finally{button.disabled=false;}};$('#revokeSessions').onclick=async(e)=>{const button=e.currentTarget;button.disabled=true;try{const r=await accountRequest('account/sessions/revoke-others',{method:'POST',body:'{}'});toast(r.revoked?'Other devices signed out.':'No other active sessions found.');}catch(err){toast(err.message);}finally{button.disabled=false;}};$('#accountLogout').onclick=async()=>{try{await accountRequest('auth/logout',{method:'POST',body:'{}'});ACCOUNT=null;wish.clear();store.set('cg-wishlist',[]);renderAccount();updateAccountButton();updateWishBadge();renderGames();renderUpcoming();renderSpotlight();toast('Signed out');}catch(err){toast(err.message);}};}else{signed.hidden=true;forms.hidden=false;}}
  async function accountSubmit(form,mode){const msg=$('.form__msg',form),button=$('button[type=submit]',form),payload=Object.fromEntries(new FormData(form));if(mode==='register'&&payload.password!==payload.confirmPassword){msg.className='form__msg is-err';msg.textContent='The passwords do not match.';return;}delete payload.confirmPassword;button.disabled=true;msg.textContent=mode==='register'?'Creating account…':'Signing in…';try{const result=await accountRequest('auth/'+mode,{method:'POST',body:JSON.stringify(payload)});ACCOUNT=result.user;await initAccount();renderAccount();updateAccountButton();form.reset();msg.textContent='';toast(result.emailSetupPending?'Account created. Email verification will be enabled later.':'Signed in. Wishlist synced.');}catch(err){msg.className='form__msg is-err';msg.textContent=err.message;}finally{button.disabled=false;}}
  /* ---------- helpers ---------- */
  function detectOS() {
    const ua = navigator.userAgent;
    if (/android/i.test(ua)) return 'android';
    if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
    if (/win/i.test(navigator.platform) || /windows/i.test(ua)) return 'windows';
    if (/mac/i.test(navigator.platform)) return 'macos';
    if (/linux|x11|cros/i.test(ua)) return 'linux';
    return null;
  }
  const OS = detectOS();
  const fmtSize = (b) => !b ? '' : b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' KB' : b + ' B';
  const fmtDate = (d) => { const t = new Date(d); return isNaN(t) ? d : t.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
  const fmtNum = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n);
  const dlHref = (g, p) => {
    const b = g.builds?.[p];
    if (!b || b.status !== 'available' && b.status !== 'beta') return null;
    if (b.url) return b.url;
    return LIVE ? `/api/download/${g.slug}/${p}` : null;
  };
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('is-on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('is-on'), 2800); }
  function cover(g, cls = '') {
    return g.cover
      ? `<img class="cover ${cls}" src="${esc(g.cover)}" alt="" loading="lazy">`
      : `<canvas class="cover ${cls}" data-art="${esc(g.slug)}" aria-hidden="true"></canvas>`;
  }
  function paintArt(root = document) {
    $$('canvas[data-art]', root).forEach((c) => {
      const g = SITE.games.find((x) => x.slug === c.dataset.art);
      if (g && c.clientWidth) ChaosArt.polyArt(c, g.palette, g.slug + (c.dataset.variant || ''));
    });
  }
  const platIcons = (g) => Object.entries(g.builds || {}).map(([p, b]) =>
    `<span class="pi ${b.status === 'available' ? 'is-on' : ''}" title="${PLATFORM[p]?.label}: ${BUILD_STATUS[b.status] || b.status}">${icon(p)}</span>`).join('');
  const statusPill = (g) => `<span class="status status--${STATUS[g.status]?.cls}">${STATUS[g.status]?.label || g.status}</span>`;
  const heartBtn = (g, extra = '') => `<button class="heart ${wish.has(g.slug) ? 'is-on' : ''} ${extra}" data-wish="${esc(g.slug)}" aria-pressed="${wish.has(g.slug)}" aria-label="Wishlist ${esc(g.title)}">${icon(wish.has(g.slug) ? 'heart-fill' : 'heart')}</button>`;

  /* ---------- hero ---------- */
  function renderHero() {
    const games = SITE.games;
    const plats = new Set(games.flatMap((g) => Object.keys(g.builds || {})));
    const stats = {
      games: games.length, platforms: plats.size,
      downloads: games.reduce((a, g) => a + (g.downloads || 0), 0),
      wishlists: games.reduce((a, g) => a + (g.wishlists || 0), 0),
    };
    $$('#heroStats [data-count]').forEach((el) => countUp(el, stats[el.dataset.count]));
    const latest = games.filter(playable).sort((a, b) => (b.versions?.[0]?.date || '').localeCompare(a.versions?.[0]?.date || ''))[0];
    if (latest) {
      $('#floatLatest').href = '#game/' + latest.slug;
      $('#floatLatest small').textContent = `${latest.title} v${latest.currentVersion}`;
      $('#heroPrimary').href = '#game/' + latest.slug;
      $('#heroPrimary').firstChild.textContent = `Play ${latest.title} `;
    }
    const next = games.filter((g) => !playable(g)).sort((a, b) => String(a.releaseDate).localeCompare(String(b.releaseDate)))[0];
    if (next) $('#floatNext small').textContent = `${next.title} · ${/^\d{4}/.test(next.releaseDate) ? fmtDate(next.releaseDate) : next.releaseDate}`;
    $('#navRoles').textContent = SITE.roles.filter((r) => r.open).length;
    const words = ['Dream', 'Create', 'Play', ...games.map((g) => g.title), 'Now hiring animators', 'Windows', 'Android', 'Linux'];
    const line = words.map((w) => `<span>${esc(w)}</span><i>✦</i>`).join('');
    $('#ticker').innerHTML = line + line;
  }
  function countUp(el, to) {
    if (!to) { el.textContent = '0'; return; }
    const t0 = performance.now(), dur = 1200;
    const step = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = fmtNum(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /* ---------- library ---------- */
  let filter = 'all';
  function renderSpotlight() {
    const g = SITE.games.find((x) => x.featured) || SITE.games[0]; if (!g) return;
    const rec = OS && g.builds?.[OS] ? OS : Object.keys(g.builds || {}).find((p) => g.builds[p].status === 'available');
    const href = rec && dlHref(g, rec);
    $('#spotlight').innerHTML = `
      <div class="spotlight__art">${cover(g)}<span class="spotlight__glow"></span></div>
      <div class="spotlight__body">
        <div class="spotlight__meta">${statusPill(g)}<span class="ver">v${esc(g.currentVersion)}</span>${g.genre.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>
        <h3>${esc(g.title)}</h3>
        <p class="spotlight__tag">${esc(g.tagline)}</p>
        <p class="muted">${esc(g.description)}</p>
        ${g.characters ? `<div class="chars">${g.characters.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>` : ''}
        <div class="spotlight__actions">
          ${href ? `<a class="btn btn--grad" href="${href}" ${dlAttrs(g, rec)}>${icon('download')}Download for ${PLATFORM[rec].label}</a>` : `<a class="btn btn--grad" href="#downloads">${icon('download')}See downloads</a>`}
          <a class="btn btn--line" href="#game/${g.slug}">Details &amp; changelog</a>
          ${heartBtn(g, 'heart--lg')}
        </div>
        <div class="platrow">${platIcons(g)}</div>
      </div>`;
    paintArt($('#spotlight'));
  }
  function renderGames() {
    const list = SITE.games.filter((g) => filter === 'all' ? true
      : filter === 'playable' ? playable(g)
      : filter === 'dev' ? !playable(g)
      : g.builds?.[filter]);
    $('#gameGrid').innerHTML = list.map((g) => `
      <article class="gcard reveal" data-slug="${esc(g.slug)}">
        <a href="#game/${esc(g.slug)}" class="gcard__art" aria-label="${esc(g.title)} details">${cover(g)}
          <span class="gcard__title">${esc(g.title)}${g.codename ? '<small>working title</small>' : ''}</span></a>
        ${heartBtn(g, 'gcard__heart')}
        <div class="gcard__foot">
          <div class="platrow">${platIcons(g)}</div>
          <div class="gcard__right">${statusPill(g)}<span class="ver">${/^\d/.test(g.currentVersion) ? 'v' + esc(g.currentVersion) : esc(g.currentVersion)}</span></div>
        </div>
      </article>`).join('') || `<p class="empty">No games match this filter yet.</p>`;
    paintArt($('#gameGrid')); observeReveal();
  }
  function dlAttrs(g, p) { return g.builds?.[p]?.url ? 'target="_blank" rel="noopener"' : 'download'; }

  /* ---------- downloads ---------- */
  function renderDownloads() {
    const osLabel = OS === 'ios' ? 'iPhone / iPad' : PLATFORM[OS]?.label;
    const recs = SITE.games.filter((g) => OS && dlHref(g, OS));
    $('#detect').innerHTML = OS
      ? `<span class="detect__ic">${icon(OS === 'ios' ? 'web' : OS)}</span><div><b>You're on ${esc(osLabel)}.</b> ${recs.length ? `We've highlighted the builds made for your device.` : OS === 'ios' ? 'iOS builds aren\'t available yet. Wishlist a game to hear when they are.' : 'No builds for your platform yet. Check back soon or wishlist a game.'}</div>`
      : `<span class="detect__ic">${icon('web')}</span><div>Pick your platform below.</div>`;
    const rows = SITE.games.filter((g) => Object.keys(g.builds || {}).length).map((g) => {
      const cells = Object.keys(PLATFORM).map((p) => {
        const b = g.builds?.[p];
        if (!b) return `<div class="dl dl--none" role="cell"><span>${icon(p)}${PLATFORM[p].label}</span><small>—</small></div>`;
        const href = dlHref(g, p);
        const mine = p === OS;
        if (b.status === 'available' || b.status === 'beta') {
          const sub = [b.version && 'v' + b.version, fmtSize(b.size), b.status === 'beta' && 'beta'].filter(Boolean).join(' · ') || PLATFORM[p].fmt;
          return `<div class="dl dl--on ${mine ? 'is-mine' : ''}" role="cell">
            <a href="${href || '#'}" ${href ? dlAttrs(g, p) : 'data-needs-server'} class="dl__btn">${icon(p)}<span><b>${PLATFORM[p].label}</b><small>${esc(sub)}</small></span>${icon('download', 'dl__arr')}</a>
            ${b.sha256 ? `<button class="sha" data-copy="${esc(b.sha256)}" title="Copy SHA-256">${icon('shield')}SHA-256 ${esc(b.sha256.slice(0, 10))}…${icon('copy')}</button>` : `<span class="sha sha--na">${icon('shield')}${esc(PLATFORM[p].fmt)}</span>`}
            ${mine ? '<span class="mine">Your device</span>' : ''}
          </div>`;
        }
        return `<div class="dl dl--soon" role="cell"><span>${icon(p)}${PLATFORM[p].label}</span><small>${BUILD_STATUS[b.status] || esc(b.status)}</small></div>`;
      }).join('');
      return `<div class="dl-row" role="row">
        <a class="dl-game" href="#game/${esc(g.slug)}" role="rowheader">${cover(g, 'dl-game__art')}<span><b>${esc(g.title)}</b><small>${statusPill(g)} ${/^\d/.test(g.currentVersion) ? 'v' + esc(g.currentVersion) : ''}</small></span></a>
        <div class="dl-cells">${cells}</div>
      </div>`;
    }).join('');
    $('#dlTable').innerHTML = rows;
    paintArt($('#dlTable'));
  }

  /* ---------- upcoming ---------- */
  function renderUpcoming() {
    const list = SITE.games.filter((g) => !playable(g));
    $('#upcomingList').innerHTML = list.map((g, i) => `
      <article class="up reveal ${i === 0 ? 'up--lead' : ''}">
        <div class="up__art">${cover(g)}<div class="up__over">${statusPill(g)}<h3>${esc(g.title)}${g.codename ? ' <small>(working title)</small>' : ''}</h3><p>${esc(g.tagline)}</p></div></div>
        <div class="up__body">
          <p class="muted">${esc(g.description)}</p>
          ${/^\d{4}-\d{2}-\d{2}/.test(g.releaseDate)
            ? `<div class="countdown" data-countdown="${esc(g.releaseDate)}" aria-label="Time until target release"></div><p class="fine">Target window: ${fmtDate(g.releaseDate)} · dates can move</p>`
            : `<div class="tba">Release: <b>${esc(g.releaseDate || 'TBA')}</b></div>`}
          ${g.progress ? `<div class="bars">${Object.entries(g.progress).map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="--v:${+v}%"></i><em>${+v}%</em></div>`).join('')}</div>` : ''}
          <div class="up__actions">
            <button class="btn ${wish.has(g.slug) ? 'btn--ink' : 'btn--grad'}" data-wish="${esc(g.slug)}">${icon(wish.has(g.slug) ? 'heart-fill' : 'heart')}${wish.has(g.slug) ? 'Wishlisted' : 'Add to wishlist'}</button>
            <a class="btn btn--line-ink" href="#game/${esc(g.slug)}">Follow development</a>
          </div>
        </div>
      </article>`).join('') || '<p class="empty">New projects are being dreamed up. Stay tuned.</p>';
    paintArt($('#upcomingList')); tickCountdowns(); observeReveal();
  }
  function tickCountdowns() {
    $$('[data-countdown]').forEach((el) => {
      let ms = new Date(el.dataset.countdown + 'T00:00:00') - Date.now();
      if (ms <= 0) { el.innerHTML = '<b class="live">Launching now</b>'; return; }
      const d = Math.floor(ms / 864e5); ms -= d * 864e5;
      const h = Math.floor(ms / 36e5); ms -= h * 36e5;
      const m = Math.floor(ms / 6e4); const s = Math.floor((ms - m * 6e4) / 1000);
      el.innerHTML = [[d, 'days'], [h, 'hrs'], [m, 'min'], [s, 'sec']].map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join('');
    });
  }

  /* ---------- studio / careers / devlog / faq ---------- */
  function renderStudio() {
    const s = SITE.studio;
    $('#founderName').textContent = s.founder; $('#founderRole').textContent = s.founderRole;
    $('#founderBio').textContent = s.founderBio;
    $('.founder__mono').textContent = s.founder.split(/\s+/).map((w) => w[0]).join('').slice(0, 2);
    const fa = $('#founderArt'); if (fa.clientWidth) ChaosArt.polyArt(fa, ['#f1f1f4', '#2a2a35', '#ff2fd0'], 'gad', { cell: 60 });
    const soc = { x: 'xsocial', youtube: 'yt', instagram: 'ig', tiktok: 'tiktok', discord: 'discord' };
    $('#socials').innerHTML = Object.entries(s.socials || {}).filter(([k]) => soc[k]).map(([k, u]) =>
      `<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${k}">${icon(soc[k])}</a>`).join('');
    $('#footGames').innerHTML = SITE.games.map((g) => `<li><a href="#game/${esc(g.slug)}">${esc(g.title)}</a></li>`).join('');
  }
  function renderRoles() {
    $('#roleList').innerHTML = SITE.roles.map((r) => `
      <article class="role reveal ${r.open ? '' : 'role--closed'}">
        <div class="role__top"><span class="role__type">${esc(r.type)}</span><span class="status status--${r.open ? 'ok' : 'muted'}">${r.open ? 'Open' : 'Closed'}</span></div>
        <h3>${esc(r.title)}</h3>
        <p class="muted">${esc(r.summary)}</p>
        <ul class="skills">${r.skills.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
        <div class="role__foot"><small>${esc(r.level)}</small>
        ${r.open ? `<button class="btn btn--ink btn--sm" data-apply="${esc(r.id)}">Apply ${icon('arrow')}</button>` : '<small>Not hiring right now</small>'}</div>
      </article>`).join('');
    $('#apRole').innerHTML = SITE.roles.filter((r) => r.open).map((r) => `<option value="${esc(r.id)}">${esc(r.title)}</option>`).join('');
    observeReveal();
  }
  function renderPosts() {
    $('#postList').innerHTML = SITE.posts.slice(0, 6).map((p) => {
      const g = SITE.games.find((x) => x.slug === p.game);
      return `<article class="post reveal">
        ${g ? `<a href="#game/${esc(g.slug)}" class="post__art">${cover(g)}</a>` : `<div class="post__art post__art--studio"><img src="/assets/logo-full-light.png" alt=""></div>`}
        <div class="post__body"><div class="post__meta"><span class="tag tag--ink">${esc(p.tag)}</span><time datetime="${esc(p.date)}">${fmtDate(p.date)}</time></div>
        <h3>${esc(p.title)}</h3><p class="muted">${esc(p.body)}</p></div>
      </article>`;
    }).join('');
    paintArt($('#postList')); observeReveal();
  }
  function renderFaq() {
    $('#faqList').innerHTML = SITE.faq.map((f) => `<details><summary>${esc(f.q)}<span></span></summary><p>${esc(f.a)}</p></details>`).join('');
    $('#bugGame').innerHTML = SITE.games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('');
    const syncVer = () => { const g = SITE.games.find((x) => x.slug === $('#bugGame').value); $('#bugVersion').value = /^\d/.test(g?.currentVersion) ? g.currentVersion : ''; };
    $('#bugGame').onchange = syncVer; syncVer();
    if (OS && OS !== 'ios') $('#bugPlatform').value = OS;
    $('#bugDevice').placeholder = navigator.userAgentData?.platform ? `${navigator.userAgentData.platform} device` : 'Phone model / PC specs';
  }

  /* ---------- game detail modal (route: #game/slug) ---------- */
  function openGame(slug) {
    const g = SITE.games.find((x) => x.slug === slug); if (!g) return;
    const builds = Object.entries(g.builds || {});
    $('#gameModalBody').innerHTML = `
      <button class="iconbtn modal__x modal__x--light" data-close aria-label="Close">${icon('x')}</button>
      <div class="gm__hero">${cover(g)}<div class="gm__heroin">${statusPill(g)}<h2 id="gmTitle">${esc(g.title)}</h2><p>${esc(g.tagline)}</p></div></div>
      <div class="gm__tabs" role="tablist">
        ${['Overview', 'Downloads', 'Changelog', 'Requirements'].map((t, i) => `<button role="tab" aria-selected="${i === 0}" data-tab="${i}">${t}</button>`).join('')}
        <span class="gm__spacer"></span>${heartBtn(g)}
      </div>
      <div class="gm__panes">
        <section data-pane="0">
          <p>${esc(g.description)}</p>
          <div class="kv"><div><small>Current version</small><b>${esc(g.currentVersion)}</b></div><div><small>Release</small><b>${/^\d{4}-/.test(g.releaseDate) ? fmtDate(g.releaseDate) : esc(g.releaseDate || 'TBA')}</b></div><div><small>Genre</small><b>${esc((g.genre || []).join(', '))}</b></div><div><small>Wishlists</small><b>${fmtNum(g.wishlists || 0)}</b></div></div>
          ${g.features ? `<ul class="ticks">${g.features.map((f) => `<li>${icon('check')}${esc(f)}</li>`).join('')}</ul>` : ''}
          ${g.trailer && /^https:\/\//i.test(g.trailer) ? `<p class="trailer-link"><a class="btn btn--line-ink btn--sm" href="${esc(g.trailer)}" target="_blank" rel="noopener noreferrer">${icon('play')}Watch trailer ↗</a></p>` : ''}
          ${g.screenshots?.length ? `<h4>Gallery</h4><div class="gm__gallery">${g.screenshots.map((src, i) => `<img src="${esc(src)}" alt="${esc(g.title)} screenshot ${i + 1}" loading="lazy">`).join('')}</div>` : ''}
          ${g.characters ? `<h4>Runners</h4><div class="chars">${g.characters.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>` : ''}
        </section>
        <section data-pane="1" hidden>
          ${builds.length ? `<div class="gm__dl">${builds.map(([p, b]) => {
            const href = dlHref(g, p);
            return `<div class="gm__dlrow ${p === OS ? 'is-mine' : ''}">${icon(p)}<div><b>${PLATFORM[p]?.label}</b><small>${esc([b.filename, b.version && 'v' + b.version, fmtSize(b.size)].filter(Boolean).join(' · ') || PLATFORM[p]?.fmt)}</small>
              ${b.sha256 ? `<button class="sha" data-copy="${esc(b.sha256)}">${icon('shield')}SHA-256 ${esc(b.sha256.slice(0, 16))}…${icon('copy')}</button>` : ''}</div>
              ${href ? `<a class="btn btn--grad btn--sm" href="${href}" ${dlAttrs(g, p)}>${icon('download')}Download</a>`
                : (b.status === 'available' || b.status === 'beta') ? `<a class="btn btn--line btn--sm" href="#" data-needs-server>${icon('download')}Download</a>`
                : `<span class="status status--muted">${BUILD_STATUS[b.status] || esc(b.status)}</span>`}</div>`;
          }).join('')}</div>` : '<p class="muted">No builds yet.</p>'}
          <p class="verify-note">After downloading, compare the full SHA-256 fingerprint with a checksum calculated on your device. Windows: <code>Get-FileHash filename -Algorithm SHA256</code>. Linux: <code>sha256sum filename</code>. On Android, use a trusted checksum utility.</p>
        </section>
        <section data-pane="2" hidden>
          <label class="history-search">Search version history<input type="search" data-history-search placeholder="Search versions and patch notes…"></label>
          ${(g.versions || []).length ? `<ol class="timeline">${g.versions.map((v, i) => `<li ${i === 0 ? 'class="is-latest"' : ''}><div class="timeline__h"><b>v${esc(v.version)}</b>${i === 0 ? '<span class="status status--ok">Latest</span>' : ''}${v.channel && v.channel !== 'stable' ? `<span class="tag">${esc(v.channel)}</span>` : ''}<time>${fmtDate(v.date)}</time></div><ul>${v.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></li>`).join('')}</ol>` : '<p class="muted">No versions published yet.</p>'}
        </section>
        <section data-pane="3" hidden>
          ${g.requirements ? `<div class="reqs">${Object.entries(g.requirements).map(([p, r]) => `<div>${icon(p)}<div><b>${PLATFORM[p]?.label || esc(p)}</b><p>${esc(r)}</p></div></div>`).join('')}</div>` : '<p class="muted">Requirements will be announced closer to release.</p>'}
        </section>
      </div>`;
    showModal('#gameModal');
    paintArt($('#gameModal'));
    document.title = `${g.title} — Chaos Games`;
  }

  /* ---------- modals / drawer / search ---------- */
  let lastFocus = null;
  function showModal(sel) {
    lastFocus = document.activeElement;
    const m = $(sel); m.hidden = false; document.body.classList.add('locked');
    requestAnimationFrame(() => m.classList.add('is-open'));
    setTimeout(() => ($('input,select,button:not(.modal__x)', m) || m).focus({ preventScroll: true }), 60);
  }
  function closeAll() {
    $$('.modal.is-open, .drawer.is-open, .search.is-open').forEach((m) => { m.classList.remove('is-open'); setTimeout(() => (m.hidden = true), 220); });
    document.body.classList.remove('locked');
    document.title = 'Chaos Games — Dream / Create / Play';
    if (location.hash.startsWith('#game/')) history.replaceState(null, '', location.pathname + '#games');
    lastFocus?.focus?.({ preventScroll: true });
  }
  function openDrawer() {
    const items = SITE.games.filter((g) => wish.has(g.slug));
    $('#wishBody').innerHTML = items.length ? items.map((g) => `
      <div class="wi">${cover(g, 'wi__art')}<div><a href="#game/${esc(g.slug)}"><b>${esc(g.title)}</b></a><small>${STATUS[g.status]?.label}${/^\d{4}-/.test(g.releaseDate) && !playable(g) ? ' · ' + fmtDate(g.releaseDate) : ''}</small></div>${heartBtn(g)}</div>`).join('') + `
      <form class="wi__notify" id="wishNotify"><label>${icon('bell')}Email me when these launch<input type="email" name="email" placeholder="you@example.com" required></label><button class="btn btn--ink btn--sm">Notify me</button></form>`
      : `<div class="empty">${icon('heart')}<p>Nothing here yet. Tap the heart on any game to save it.</p><a href="#upcoming" class="btn btn--ink btn--sm" data-close>Browse upcoming</a></div>`;
    paintArt($('#wishBody'));
    const d = $('#wishDrawer'); lastFocus = document.activeElement; d.hidden = false; document.body.classList.add('locked');
    requestAnimationFrame(() => d.classList.add('is-open'));
    const f = $('#wishNotify');
    if (f && ACCOUNT) f.email.value = ACCOUNT.email;
    if (f) f.onsubmit = async (e) => {
      e.preventDefault(); const email = f.email.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email');
      try { await accountRequest('notifications/subscribe',{method:'POST',body:JSON.stringify({email,slugs:[...wish]})}); store.set('cg-wish-email',email); toast('Saved. Launch emails will start after email delivery is configured.'); f.reset(); } catch(err) { toast(err.message); }
    };
  }
  function updateWishBadge() { const b = $('#wishCount'); b.textContent = wish.size; b.hidden = !wish.size; }
  async function toggleWish(slug) {
    const g = SITE.games.find((x) => x.slug === slug); if (!g) return;
    const on = !wish.has(slug);
    on ? wish.add(slug) : wish.delete(slug);
    store.set('cg-wishlist', [...wish]);
    g.wishlists = Math.max(0, (g.wishlists || 0) + (on ? 1 : -1));
    updateWishBadge();
    $$(`[data-wish="${CSS.escape(slug)}"]`).forEach((b) => {
      b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on);
      if (b.classList.contains('btn')) { b.className = `btn ${on ? 'btn--ink' : 'btn--grad'}`; b.innerHTML = `${icon(on ? 'heart-fill' : 'heart')}${on ? 'Wishlisted' : 'Add to wishlist'}`; }
      else b.innerHTML = icon(on ? 'heart-fill' : 'heart');
    });
    toast(on ? `${g.title} added to your wishlist` : `${g.title} removed from your wishlist`);
    if (ACCOUNT) accountRequest('account/wishlist',{method:'POST',body:JSON.stringify({slug,remove:!on})}).then((r)=>{ACCOUNT.wishlistSlugs=r.wishlistSlugs;}).catch((err)=>toast(err.message));
    else post('wishlist', { slug, remove: !on }).catch(() => {});
    if ($('#wishDrawer').classList.contains('is-open')) openDrawer();
  }

  function searchIndex() {
    return [
      ...SITE.games.map((g) => ({ t: g.title, s: `${STATUS[g.status]?.label} · ${g.genre.join(', ')}`, h: '#game/' + g.slug, k: 'Game' })),
      ...SITE.roles.filter((r) => r.open).map((r) => ({ t: r.title, s: r.type, h: '#careers', k: 'Job', role: r.id })),
      ...SITE.posts.map((p) => ({ t: p.title, s: fmtDate(p.date), h: '#devlog', k: 'Devlog' })),
      ...SITE.faq.map((f) => ({ t: f.q, s: 'Help', h: '#support', k: 'FAQ' })),
    ];
  }
  function openSearch() {
    const s = $('#searchBox'); lastFocus = document.activeElement; s.hidden = false; requestAnimationFrame(() => s.classList.add('is-open'));
    const inp = $('#searchInput'); inp.value = ''; renderSearch(''); setTimeout(() => inp.focus(), 30);
  }
  function renderSearch(q) {
    q = q.toLowerCase().trim();
    const res = searchIndex().filter((x) => !q || (x.t + ' ' + x.s).toLowerCase().includes(q)).slice(0, 8);
    $('#searchResults').innerHTML = res.map((r, i) => `<li><a href="${r.h}" ${r.role ? `data-apply="${r.role}"` : ''} class="${i === 0 ? 'is-hl' : ''}"><span class="tag tag--ink">${r.k}</span><b>${esc(r.t)}</b><small>${esc(r.s)}</small></a></li>`).join('') || '<li class="empty">No matches</li>';
  }

  /* ---------- forms ---------- */
  function wireForm(sel, endpoint, after) {
    const f = $(sel); if (!f) return;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('.form__msg', f); const btn = $('button[type=submit]', f);
      const data = Object.fromEntries(new FormData(f));
      const bad = $$('[required]', f).find((i) => !i.value.trim() || (i.type === 'email' && !/^\S+@\S+\.\S+$/.test(i.value)));
      if (bad) { msg.className = 'form__msg is-err'; msg.textContent = `Please fill in ${bad.closest('label')?.firstChild?.textContent?.trim() || 'all required fields'}.`; bad.focus(); return; }
      btn.disabled = true; msg.className = 'form__msg'; msg.textContent = 'Sending…';
      try {
        const r = await post(endpoint, data);
        msg.className = 'form__msg is-ok';
        msg.textContent = r.offline ? 'Saved on this device (site is in preview mode; start the server to receive it).' : (after?.(r) || 'Sent, thank you!');
        f.reset(); if (sel === '#bugForm') renderFaq();
      } catch (err) { msg.className = 'form__msg is-err'; msg.textContent = err.message; }
      finally { btn.disabled = false; }
    });
  }

  /* ---------- nav, reveal, routing ---------- */
  function observeReveal() {
    if (!('IntersectionObserver' in window)) return $$('.reveal').forEach((e) => e.classList.add('is-in'));
    observeReveal.io ||= new IntersectionObserver((ens) => ens.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); observeReveal.io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal:not(.is-in)').forEach((e) => observeReveal.io.observe(e));
  }
  function route() {
    const h = location.hash;
    if (h.startsWith('#game/')) openGame(decodeURIComponent(h.slice(6)));
  }
  function wireNav() {
    const nav = $('#nav');
    addEventListener('scroll', () => nav.classList.toggle('is-scrolled', scrollY > 10), { passive: true });
    $('#burger').onclick = () => { const o = nav.classList.toggle('is-menu'); $('#burger').setAttribute('aria-expanded', o); if (o) $('#nav').querySelector('.nav__links a')?.focus({preventScroll:true}); };
    document.addEventListener('click', (e) => { if (nav.classList.contains('is-menu') && !e.target.closest('#nav')) { nav.classList.remove('is-menu'); $('#burger').setAttribute('aria-expanded','false'); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-menu')) { nav.classList.remove('is-menu'); $('#burger').setAttribute('aria-expanded','false'); $('#burger').focus(); } });
    $$('.nav__links a').forEach((a) => a.addEventListener('click', () => { nav.classList.remove('is-menu'); $('#burger').setAttribute('aria-expanded','false'); }));
    const links = $$('.nav__links a');
    const spy = new IntersectionObserver((ens) => ens.forEach((en) => {
      if (en.isIntersecting) links.forEach((l) => l.classList.toggle('is-active', l.getAttribute('href') === '#' + en.target.id));
    }), { rootMargin: '-45% 0px -50% 0px' });
    $$('main > section[id]').forEach((s) => spy.observe(s));
    // dark sections → light nav
    const darkSpy = new IntersectionObserver((ens) => {
      const anyDark = $$('.section.dark').some((s) => { const r = s.getBoundingClientRect(); return r.top < 70 && r.bottom > 70; });
      nav.classList.toggle('is-dark', anyDark);
    }, { threshold: [0, 0.01, 0.99, 1], rootMargin: '-70px 0px 0px 0px' });
    $$('.section.dark').forEach((s) => darkSpy.observe(s));
    addEventListener('scroll', () => { const anyDark = $$('.section.dark').some((s) => { const r = s.getBoundingClientRect(); return r.top < 70 && r.bottom > 70; }); nav.classList.toggle('is-dark', anyDark); }, { passive: true });
  }

  /* ---------- global events ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-wish],[data-close],[data-apply],[data-copy],[data-needs-server],[data-filter],[data-tab],[data-open]');
    if (!t) return;
    if (t.dataset.wish) { e.preventDefault(); e.stopPropagation(); return toggleWish(t.dataset.wish); }
    if (t.hasAttribute('data-close')) { if (t.tagName !== 'A') e.preventDefault(); return closeAll(); }
    if (t.dataset.apply) { e.preventDefault(); closeAll(); setTimeout(() => { $('#apRole').value = t.dataset.apply; $('#apTitle').textContent = 'Apply: ' + (SITE.roles.find((r) => r.id === t.dataset.apply)?.title || ''); showModal('#applyModal'); }, 230); return; }
    if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast('SHA-256 copied. Compare it with your downloaded file.')); return; }
    if (t.hasAttribute('data-needs-server')) { e.preventDefault(); return toast('Downloads go live once the Chaos Games server is running.'); }
    if (t.dataset.filter) { filter = t.dataset.filter; $$('#gameFilters .chip').forEach((c) => c.classList.toggle('is-on', c === t)); return renderGames(); }
    if (t.dataset.open === 'contact') { e.preventDefault(); return showModal('#contactModal'); }
    if (t.dataset.tab) {
      const panel = t.closest('.modal__panel');
      $$('[role=tab]', panel).forEach((b) => b.setAttribute('aria-selected', b === t));
      $$('[data-pane]', panel).forEach((p) => (p.hidden = p.dataset.pane !== t.dataset.tab));
    }
  });
  $('#openWishlist').onclick = openDrawer;
  $('#openAccount').onclick = () => { renderAccount(); showModal('#accountModal'); };
  $('#accountLoginForm').onsubmit = (e) => { e.preventDefault(); accountSubmit(e.currentTarget,'login'); };
  $('#accountRegisterForm').onsubmit = (e) => { e.preventDefault(); accountSubmit(e.currentTarget,'register'); };
  $$('[data-account-mode]').forEach((b) => b.onclick = () => { const mode=b.dataset.accountMode; $('#accountLoginForm').hidden=mode!=='login'; $('#accountRegisterForm').hidden=mode!=='register'; $$('[data-account-mode]').forEach((x)=>x.classList.toggle('is-active',x===b)); });
  $('#gameModalBody').addEventListener('input',(e)=>{ if(!e.target.matches('[data-history-search]')) return; const q=e.target.value.toLowerCase(); $$('.timeline > li').forEach((li)=>li.hidden=!li.textContent.toLowerCase().includes(q)); });
  $('#openSearch').onclick = openSearch;
  $('#searchBox').addEventListener('click', (e) => { if (e.target.id === 'searchBox') closeAll(); else if (e.target.closest('a')) closeAll(); });
  $('#searchInput').addEventListener('input', (e) => renderSearch(e.target.value));
  $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = $('#searchResults a'); if (a) { const href=a.getAttribute('href'); closeAll(); location.hash = href; } }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const items=$$('#searchResults a'); if (!items.length) return; e.preventDefault(); const i=items.indexOf(document.activeElement); items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); openSearch(); }
  });
  addEventListener('hashchange', route);

  /* ---------- boot ---------- */
  (async function boot() {
    $('#year').textContent = new Date().getFullYear();
    ChaosArt.plexus($('#plexus'));
    wireNav();
    try { await load(); } catch { toast('Could not load game data'); return; }
    await initAccount();
    renderHero(); renderSpotlight(); renderGames(); renderDownloads(); renderUpcoming();
    renderStudio(); renderRoles(); renderPosts(); renderFaq(); updateWishBadge();
    wireForm('#bugForm', 'bug', (r) => `Thanks! Ticket #${r.ticket} created.`);
    wireForm('#newsForm', 'newsletter', () => "You're in. Watch your inbox.");
    wireForm('#applyForm', 'apply', () => 'Application sent. Gad will be in touch.');
    wireForm('#contactForm', 'contact', () => 'Message sent, thank you!');
    const em = store.get('cg-wish-email', ''); if (em) $('#newsForm input[type=email]').value = em;
    setInterval(tickCountdowns, 1000);
    observeReveal(); route();
    let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { paintArt(); renderStudio(); }, 200); });
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});
  })();
})();


/* Game media, OTP player comments and returning-player update banner */
(() => {
 const body=document.getElementById('gameModalBody');
 const escText=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
 async function comments(slug,root){try{const d=await fetch('/api/comments?slug='+encodeURIComponent(slug)).then(r=>r.json());root.innerHTML=(d.comments||[]).map(x=>'<article class="cg-comment"><span class="cg-avatar">'+({runner:'<i class="fa-solid fa-person-running"></i>',bolt:'<i class="fa-solid fa-bolt"></i>',star:'<i class="fa-solid fa-star"></i>',pixel:'<i class="fa-solid fa-cube"></i>'}[x.avatar]||'<i class="fa-solid fa-user"></i>')+'</span><b>'+escText(x.name)+'</b><p>'+escText(x.body)+'</p></article>').join('')||'<p class="muted">Be the first to comment.</p>';}catch{root.textContent='Comments unavailable.';}}
 async function enhance(){if(!body)return;const pane=body.querySelector('[data-pane="0"]');if(!pane||pane.querySelector('[data-extra-community]')||pane.dataset.enhancing==='1')return;pane.dataset.enhancing='1';const m=location.hash.match(/^#game\/([^/?]+)/);if(!m)return;const slug=decodeURIComponent(m[1]);try{const game=await fetch('/api/games/'+encodeURIComponent(slug)).then(r=>r.json());if(game.media&&game.media.length){const g=document.createElement('div');g.className='cg-media-gallery';g.innerHTML='<h4>Media gallery</h4><div>'+game.media.map(x=>x.type==='video'?'<video controls playsinline preload="metadata" src="'+escText(x.url)+'"></video>':'<a href="'+escText(x.url)+'" target="_blank" rel="noopener"><img src="'+escText(x.url)+'" alt="'+escText(x.caption||game.title)+'" loading="lazy"></a>').join('')+'</div>';pane.appendChild(g);}if(game.builds&&game.builds.web&&String(game.builds.web.url||'').startsWith('https://')){const p=document.createElement('section');p.className='cg-browser-play';p.innerHTML='<h4>Play in your browser</h4><iframe title="'+escText(game.title)+' web build" src="'+escText(game.builds.web.url)+'" loading="lazy" sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; gamepad"></iframe>';pane.appendChild(p);}const beta=document.createElement('p');beta.innerHTML='<a class="btn btn--line btn--sm" href="/beta?game='+encodeURIComponent(slug)+'">Apply to beta test</a>';pane.appendChild(beta);if(slug==='skyline-rush'){const board=document.createElement('p');board.innerHTML='<a class="btn btn--line btn--sm" href="/leaderboards">View leaderboards</a>';pane.appendChild(board);}const c=document.createElement('section');c.className='cg-community';c.dataset.extraCommunity='1';c.dataset.slug=slug;c.innerHTML='<h4>Community comments</h4><p class="muted">Sign in with an email code to join the conversation. Comments are reviewed before publication.</p><div class="cg-comments"></div><form data-cg-request><label>Email<input name="email" type="email" required></label><label>Avatar<select name="avatar"><option value="runner">Runner</option><option value="bolt">Bolt</option><option value="star">Star</option><option value="pixel">Pixel</option></select></label><button class="btn btn--line btn--sm">Send sign-in code</button><p class="form__msg"></p></form><form data-cg-verify hidden><label>Six-digit code<input name="code" inputmode="numeric" maxlength="6" required></label><button class="btn btn--line btn--sm">Verify</button><p class="form__msg"></p></form><form data-cg-comment hidden><label>Your comment<textarea name="body" rows="3" maxlength="1200" required></textarea></label><button class="btn btn--grad btn--sm">Post comment</button><p class="form__msg"></p></form>';pane.appendChild(c);comments(slug,c.querySelector('.cg-comments'));}catch{}}
 if(body)new MutationObserver(enhance).observe(body,{childList:true,subtree:true});
 document.addEventListener('click',e=>{const a=e.target.closest('.gm__gallery a,.cg-media-gallery a');if(!a)return;e.preventDefault();const x=document.createElement('div');x.className='cg-lightbox';x.innerHTML='<button type="button" aria-label="Close image">×</button><img src="'+escText(a.href)+'" alt="'+escText(a.querySelector('img')?.alt||'Game image')+'">';document.body.appendChild(x);x.addEventListener('click',v=>{if(v.target===x||v.target.tagName==='BUTTON')x.remove();});});
 document.addEventListener('submit',async e=>{const f=e.target;if(f.matches('[data-cg-request]')){e.preventDefault();const d=Object.fromEntries(new FormData(f));try{const r=await fetch('/api/auth/request-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}),j=await r.json();if(!r.ok)throw Error(j.error);f.hidden=true;const v=f.parentElement.querySelector('[data-cg-verify]');v.hidden=false;v.dataset.email=d.email;v.querySelector('.form__msg').textContent=j.message||'Code sent.';}catch(err){f.querySelector('.form__msg').textContent=err.message;}}if(f.matches('[data-cg-verify]')){e.preventDefault();const d=Object.fromEntries(new FormData(f));d.email=f.dataset.email;try{const r=await fetch('/api/auth/verify-code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}),j=await r.json();if(!r.ok)throw Error(j.error);f.hidden=true;f.parentElement.querySelector('[data-cg-comment]').hidden=false;}catch(err){f.querySelector('.form__msg').textContent=err.message;}}if(f.matches('[data-cg-comment]')){e.preventDefault();const d=Object.fromEntries(new FormData(f));d.slug=f.closest('[data-extra-community]').dataset.slug;try{const r=await fetch('/api/comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)}),j=await r.json();if(!r.ok)throw Error(j.error);f.querySelector('.form__msg').textContent='Comment submitted for moderation.';f.reset();}catch(err){f.querySelector('.form__msg').textContent=err.message;}}});
 document.addEventListener('DOMContentLoaded',async()=>{try{const d=await fetch('/api/site').then(r=>r.json()),latest=d.games.flatMap(g=>(g.versions||[]).slice(0,1).map(v=>({game:g,version:v}))).sort((a,b)=>String(b.version.date).localeCompare(String(a.version.date)))[0];if(!latest)return;const key='cg-whats-new:'+latest.game.slug,seen=localStorage.getItem(key);if(!seen){localStorage.setItem(key,latest.version.version);return;}if(seen===latest.version.version)return;const x=document.createElement('aside');x.className='cg-whats-new';x.innerHTML='<div><small>WHAT’S NEW · '+escText(latest.game.title)+'</small><b>Version '+escText(latest.version.version)+'</b><p>'+escText((latest.version.notes||[]).slice(0,2).join(' · '))+'</p><a href="#game/'+encodeURIComponent(latest.game.slug)+'">Read patch notes</a></div><button type="button" aria-label="Dismiss">×</button>';document.body.appendChild(x);x.querySelector('button').onclick=()=>{localStorage.setItem(key,latest.version.version);x.remove();};}catch{}});
})();
