/* Home page */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  let filter = 'all';
  let homeSite = null;
  let renderedPlatform = C.OS;

  // Decorative canvas effects must never prevent real page content from rendering.
  try { window.ChaosArt?.plexus?.($('#plexus')); } catch (error) { console.warn('[home] Hero artwork unavailable:', error); }

  C.ready.then(({ site }) => {
    if (!site || !Array.isArray(site.games)) {
      showHomeLoadError('The studio information could not be loaded. Check your connection and refresh.');
      return;
    }
    homeSite = site;
    const sections = [
      ['hero', renderHero], ['spotlight', renderSpotlight], ['games', renderGames],
      ['downloads', renderDownloads], ['upcoming', renderUpcoming], ['studio', renderStudio],
      ['careers', renderCareers], ['devlog', renderPosts], ['support', renderReport]
    ];
    for (const [name, render] of sections) {
      try { render(site); }
      catch (error) {
        console.error('[home] Section failed:', name, error);
        showSectionError(name, error);
      }
    }
    try { C.enhanceScrollers(); C.observeReveal(); } catch (error) { console.warn('[home] Enhancement failed:', error); }
    setInterval(tickCountdowns, 1000);
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
    let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { try { paintFounder(site); } catch (error) { console.warn(error); } }, 250); });
  }).catch((error) => {
    console.error('[home] Page initialisation failed:', error);
    showHomeLoadError('Chaos Games could not load right now. Please refresh in a moment.');
  });

  C.platformReady.then((platform) => {
    if (!homeSite || !platform || platform === renderedPlatform) return;
    renderedPlatform = platform;
    renderDownloads(homeSite);
  }).catch(() => {});

  function showHomeLoadError(message) {
    const target = $('#gameGrid');
    if (target && !target.children.length) target.innerHTML = '<p class="empty" role="status">' + esc(message) + '</p>';
    const next = $('#floatNext small'); if (next && next.textContent.trim() === 'Loading…') next.textContent = 'Updates coming soon';
    $$('#heroStats [data-count]').forEach((el) => { if (el.textContent.trim() === '–') el.textContent = '—'; });
  }
  function showSectionError(name, error) {
    const targets = {
      games: '#gameGrid', downloads: '#dlList', upcoming: '#upcomingList',
      careers: '#roleList', devlog: '#postList', support: '#knownIssues'
    };
    const selector = targets[name];
    const target = selector ? $(selector) : null;
    if (target && !target.children.length) target.innerHTML = '<p class="empty" role="status">This section could not load. Please refresh the page.</p>';
    console.warn('[home] ' + name + ' section needs attention:', error);
  }

  /* ---------- hero ---------- */
  function renderHero(s) {
    const plats = new Set(s.games.flatMap((g) => Object.keys(g.builds || {})));
    const stats = { games: s.games.length, platforms: plats.size, downloads: s.games.reduce((a, g) => a + (g.downloads || 0), 0), wishlists: s.games.reduce((a, g) => a + (g.wishlists || 0), 0) };
    $$('#heroStats [data-count]').forEach((el) => countUp(el, stats[el.dataset.count]));
    const latest = s.games.filter(C.playable).sort((a, b) => String(b.versions?.[0]?.date).localeCompare(String(a.versions?.[0]?.date)))[0];
    if (latest) {
      const a = $('#heroLatest'); a.href = `/games/${latest.slug}`; a.hidden = false;
      $('b', a).textContent = `${latest.title} ${C.verLabel(latest.currentVersion)} is out`;
      $('small', a).textContent = latest.versions?.[0]?.notes?.[0] || latest.tagline;
    }
    const dated = (g) => C.isDate(g.releaseDate) ? g.releaseDate : '9999';
    const next = s.games.filter((g) => !C.playable(g)).sort((a, b) => dated(a).localeCompare(dated(b)))[0];
    if (next) $('#floatNext small').textContent = `${next.title} · ${C.isDate(next.releaseDate) ? C.fmtDate(next.releaseDate, { month: 'short', year: 'numeric' }) : (next.releaseDate && next.releaseDate !== 'undefined' ? next.releaseDate : (C.STATUS[next.status]?.label || 'Date to be announced'))}`;
    else $('#floatNext').style.display = 'none';
    $('#floatNext .float-card__ic').innerHTML = icon('bell'); $$('.float-card__ic--m').forEach((e) => (e.innerHTML = icon('user')));
    const words = ['Dream', 'Create', 'Play', ...s.games.map((g) => g.title), 'Now hiring animators', 'Android', 'Windows', 'Linux'];
    const line = words.map((w) => `<span>${esc(w)}</span><i>✦</i>`).join('');
    $('#ticker').innerHTML = line + line;
  }
  // If uploaded key art is missing or its URL fails, use the same deterministic artwork as the canvas fallback.
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('cover') || img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = '1';
    const gameLink = img.closest('a');
    const game = C.state.site?.games.find((item) => gameLink?.getAttribute('href') === '/games/' + item.slug);
    const canvas = document.createElement('canvas');
    canvas.className = img.className;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.dataset.art = game?.slug || 'chaos';
    img.replaceWith(canvas);
    if (game) C.paintArt(canvas.parentElement || document);
  }, true);

  function countUp(el, to) {
    if (!to) { el.textContent = '0'; return; }
    const t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / 1100); el.textContent = C.fmtNum(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  /* ---------- library ---------- */
  let spotTimer = null; let spotIdx = 0; let spotPaused = false;
  function renderSpotlight(s) {
    // Featured games first, then the rest of the live games, so the spotlight rotates through the whole library.
    const list = [...s.games.filter((x) => x.featured), ...s.games.filter((x) => !x.featured)].slice(0, 6); if (!list.length) return;
    const box = $('#spotlight'); clearInterval(spotTimer); spotIdx = Math.min(spotIdx, list.length - 1);
    const slide = (g) => `
      <a class="art spotlight__art" href="/games/${esc(g.slug)}" aria-label="${esc(g.title)} details">${C.cover(g)}</a>
      <div class="spotlight__body">
        <div class="spotlight__meta">${C.statusPill(g)}<span class="ver">${C.verLabel(g.currentVersion)}</span>${(g.genre || []).slice(0, 3).map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>
        <h3>${esc(g.title)}</h3>
        <p class="spotlight__tag">${esc(g.tagline)}</p>
        <p class="muted">${esc(g.description)}</p>
        ${g.characters ? `<div class="chars">${g.characters.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>` : ''}
        <div class="spotlight__actions">
          <a class="btn btn--grad" href="/games/${esc(g.slug)}#get">${icon('download')}Get ${esc(g.title)}</a>
          <a class="btn btn--line" href="/games/${esc(g.slug)}">Details &amp; updates</a>
          ${C.heartBtn(g)}
        </div>
        <div class="platrow">${C.platIcons(g)}</div>
      </div>`;
    const paint = () => { const st = $('.spot-stage', box); st.innerHTML = slide(list[spotIdx]); C.paintArt(st); $$('.spot-dot', box).forEach((d, k) => { d.setAttribute('aria-current', k === spotIdx); d.classList.toggle('is-on', k === spotIdx); }); };
    box.innerHTML = `<div class="spot-stage" aria-live="polite"></div>${list.length > 1 ? `<div class="spot-nav" role="group" aria-label="Choose a featured game">
      <button type="button" class="spot-arrow" data-spot="-1" aria-label="Previous game"><svg width="18" height="18" style="transform:rotate(180deg)"><use href="#i-arrow"/></svg></button>
      ${list.map((g, k) => `<button type="button" class="spot-dot" data-i="${k}" aria-label="Show ${esc(g.title)}"><span></span></button>`).join('')}
      <button type="button" class="spot-arrow" data-spot="1" aria-label="Next game"><svg width="18" height="18"><use href="#i-arrow"/></svg></button></div>` : ''}`;
    const go = (i, fade = true) => { spotIdx = (i + list.length) % list.length; const st = $('.spot-stage', box); if (fade && !matchMedia('(prefers-reduced-motion: reduce)').matches) { st.classList.add('is-out'); setTimeout(() => { paint(); st.classList.remove('is-out'); }, 180); } else paint(); restart(); };
    const restart = () => { clearInterval(spotTimer); if (list.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return; $('#spotlight').style.setProperty('--spot-ms', '7000ms'); box.classList.remove('is-tick'); void box.offsetWidth; box.classList.add('is-tick'); spotTimer = setInterval(() => { if (!spotPaused && !document.hidden) go(spotIdx + 1); }, 7000); };
    box.onclick = (e) => { const a = e.target.closest('[data-spot]'); const d = e.target.closest('.spot-dot'); if (a) go(spotIdx + Number(a.dataset.spot)); else if (d) go(+d.dataset.i); };
    ['mouseenter', 'focusin', 'touchstart'].forEach((ev) => box.addEventListener(ev, () => { spotPaused = true; box.classList.add('is-paused'); }, { passive: true }));
    ['mouseleave', 'focusout'].forEach((ev) => box.addEventListener(ev, () => { spotPaused = false; box.classList.remove('is-paused'); }));
    let x0 = null; box.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) go(spotIdx + (dx < 0 ? 1 : -1)); setTimeout(() => { spotPaused = false; box.classList.remove('is-paused'); }, 4000); });
    paint(); restart();
  }
  function renderGames(s) {
    const list = s.games.filter((g) => filter === 'all' ? true : filter === 'playable' ? C.playable(g) : filter === 'dev' ? !C.playable(g) : g.builds?.[filter]);
    $('#gameGrid').innerHTML = list.map((g) => `
      <article class="gcard reveal">
        <a href="/games/${esc(g.slug)}" class="art gcard__art" aria-label="${esc(g.title)}: ${esc(C.STATUS[g.status]?.label || '')}">${C.cover(g)}
          <span class="gcard__over">${(g.genre || []).length ? `<span class="ctags">${g.genre.slice(0, 2).map((x) => `<span class="ctag">${esc(x)}</span>`).join('')}</span>` : ''}<span class="gcard__title">${esc(g.title)}${g.codename ? '<small>Working title</small>' : ''}</span><span class="gcard__tagline">${esc(g.tagline)}</span></span></a>
        <div class="gcard__top on-art">${C.statusPill(g)}${C.heartBtn(g)}</div>
        <div class="gcard__foot"><div class="platrow">${C.platIcons(g)}</div><span class="ver">${esc(C.verLabel(g.currentVersion))}</span></div>
      </article>`).join('') || `<p class="empty">No games match this filter yet.</p>`;
    C.paintArt($('#gameGrid')); C.observeReveal();
  }
  $('#gameFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]'); if (!b) return;
    filter = b.dataset.filter;
    $$('#gameFilters .chip').forEach((c) => { c.classList.toggle('is-on', c === b); c.setAttribute('aria-pressed', c === b); });
    renderGames(C.state.site);
  });

  /* ---------- downloads: one card per game with a platform switcher ---------- */
  const stateOf = (b) => !b ? 'none' : b.status === 'available' ? 'available' : b.status === 'beta' ? 'beta' : b.status === 'coming-soon' ? 'soon' : 'planned';
  function renderDownloads(s) {
    const games = s.games.filter((g) => Object.keys(g.builds || {}).length);
    const osLabel = C.PLATFORM[C.OS]?.label;
    const mine = games.filter((g) => Boolean(C.OS && g.builds?.[C.OS]));
    $('#detect').innerHTML = `<span class="detect__ic">${icon(C.OS || 'web')}</span><div>${C.OS
      ? `<b>You're on ${esc(osLabel)}.</b> ${mine.length ? `We've pre-selected the ${esc(osLabel)} build where one exists.` : `There's no ${esc(osLabel)} build yet. Wishlist a game to hear when there is.`}`
      : 'Choose your platform for each game below.'}</div>`;
    $('#dlList').innerHTML = games.map((g) => {
      const plats = Object.keys(g.builds);
      const order = ['available', 'beta', 'soon', 'planned'];
      plats.sort((a, b) => order.indexOf(stateOf(g.builds[a])) - order.indexOf(stateOf(g.builds[b])));
      // Keep the device platform selected. If no build exists, show that
      // clearly instead of silently offering a different operating system.
      const tabPlats = C.OS ? [C.OS, ...plats.filter((p) => p !== C.OS)] : plats;
      const pick = C.OS || plats[0];
      return `<article class="dlc reveal" data-game="${esc(g.slug)}">
        <div class="dlc__head"><a href="/games/${esc(g.slug)}" class="art art--clean dlc__thumb" tabindex="-1" aria-hidden="true">${C.cover(g)}</a>
          <div style="min-width:0"><b>${esc(g.title)}</b><div class="meta">${C.statusPill(g)}<span class="ver">${esc(C.verLabel(g.currentVersion))}</span>${g.store?.enabled ? '<span class="dl-store-pill">Paid</span>' : ''}</div></div>
          <a class="iconbtn go" href="/games/${esc(g.slug)}" aria-label="${esc(g.title)} page">${icon('arrow')}</a></div>
        <div class="hwrap on-dark" style="--fade: var(--ink-3)"><div class="dl-tabs" role="tablist" aria-label="${esc(g.title)} platforms">
          ${tabPlats.map((p) => `<button role="tab" class="dl-tab" data-plat="${p}" data-state="${stateOf(g.builds[p])}" aria-selected="${p === pick}">${icon(p)}${C.PLATFORM[p]?.label || p}<span class="mini" aria-hidden="true"></span></button>`).join('')}
        </div></div>
        <div class="dl-panel" role="tabpanel">${panel(g, pick)}</div>
      </article>`;
    }).join('');
    C.paintArt($('#dlList'));
    const list = $('#dlList');
    if (list && !list.dataset.platformEventsBound) {
      list.dataset.platformEventsBound = '1';
      list.addEventListener('click', (e) => {
        const t = e.target.closest('.dl-tab'); if (!t) return;
        const card = t.closest('.dlc'); const game = C.state.site.games.find((x) => x.slug === card.dataset.game);
        $$('.dl-tab', card).forEach((b) => b.setAttribute('aria-selected', b === t));
        $('.dl-panel', card).innerHTML = panel(game, t.dataset.plat);
      });
      list.addEventListener('keydown', (e) => { // arrow keys between platform tabs
        const t = e.target.closest('.dl-tab'); if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const tabs = $$('.dl-tab', t.parentElement); const i = tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1);
        const n = tabs[(i + tabs.length) % tabs.length]; n.focus(); n.click();
      });
    }
  }
  function panel(g, p) {
    const b = g.builds?.[p]; const label = C.PLATFORM[p]?.label || p; const mine = p === C.OS;
    if (!b) return `<div class="dl-state ${mine ? 'is-mine' : ''}"><div class="dl-state__row"><div class="dl-state__info"><b>${esc(label)} build not listed ${mine ? '<span class="mine-tag">Your device</span>' : ''}</b><small>No ${esc(label)} download has been published for this game. Other platform builds are separate downloads and may not work on this device.</small></div></div></div>`;
    const st = stateOf(b);
    if (st === 'available' || st === 'beta') {
      const href = `/api/download/${g.slug}/${p}`;
      const bits = [b.filename || C.PLATFORM[p]?.fmt, b.version && C.verLabel(b.version), C.fmtSize(b.size), b.uploadedAt && C.fmtDate(b.uploadedAt)].filter(Boolean).join(' · ');
      return `<div class="dl-state ${mine ? 'is-mine' : ''}">
        <div class="dl-state__row"><div class="dl-state__info"><b>${esc(label)} ${st === 'beta' ? '(beta)' : ''} ${mine ? '<span class="mine-tag">Your device</span>' : ''}</b><small>${esc(bits)}</small></div>
          ${g.store?.enabled && !g.owned
            ? `<a class="btn btn--grad" href="/games/${esc(g.slug)}#get">${icon('shopping-bag')}View price · GH₵${Number(g.store.price || 0).toFixed(2)}</a>`
            : `<a class="btn btn--grad" href="${href}" ${b.url ? 'target="_blank" rel="noopener"' : 'download'}>${icon('download')}Download</a>`}</div>
        ${b.sha256 ? `<button class="sha" data-copy="${esc(b.sha256)}" data-copy-msg="SHA-256 copied. Compare it with your downloaded file." aria-label="Copy SHA-256 fingerprint">${icon('shield')}<span>SHA-256 ${esc(b.sha256)}</span>${icon('copy')}</button>
          <a class="fine" href="/games/${esc(g.slug)}#verify" style="text-decoration:underline">How to verify this download</a>` : ''}
      </div>`;
    }
    const soon = st === 'soon';
    return `<div class="dl-state"><div class="dl-state__row"><div class="dl-state__info"><b>${esc(label)}: ${soon ? 'coming soon' : 'planned'}</b>
      <small>${soon ? 'This build is being prepared.' : 'On the roadmap, no date yet.'} Wishlist the game to hear when it lands.</small></div>
      ${C.heartBtn(g)}</div></div>`;
  }

  /* ---------- upcoming ---------- */
  const STAGES = ['Announced', 'Prototype', 'Alpha', 'Beta', 'Launch'];
  function stageOf(g) {
    const v = String(g.currentVersion || '').toLowerCase();
    if (g.status === 'announced') return 0; if (/beta/.test(v)) return 3; if (/alpha/.test(v)) return 2; return 1;
  }
  function renderUpcoming(s) {
    const list = s.games.filter((g) => !C.playable(g));
    $('#upcomingList').innerHTML = list.map((g) => {
      const prog = g.progress ? Object.values(g.progress) : []; const avg = prog.length ? Math.round(prog.reduce((a, b) => a + +b, 0) / prog.length) : 0;
      const st = stageOf(g);
      return `<article class="up reveal">
        <a class="art up__art" href="/games/${esc(g.slug)}" aria-label="${esc(g.title)} details">${C.cover(g)}
          <div class="up__over on-art">${C.statusPill(g)}<h3>${esc(g.title)}${g.codename ? '<small>Working title</small>' : ''}</h3><p>${esc(g.tagline)}</p></div></a>
        <div class="up__body">
          <ol class="milestones" aria-label="Development stage: ${STAGES[st]}">${STAGES.map((n, i) => `<li class="${i < st ? 'done' : i === st ? 'now' : ''}">${n}</li>`).join('')}</ol>
          ${g.progress ? `<div class="devprog"><div class="ring" style="--v:${avg}" role="img" aria-label="Overall progress ${avg}%"><div><b>${avg}%</b><small>overall</small></div></div>
            <div class="bars">${Object.entries(g.progress).map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="--v:${+v}%" role="progressbar" aria-valuenow="${+v}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(k)}"></i><em>${+v}%</em></div>`).join('')}</div></div>` : ''}
          ${C.isDate(g.releaseDate) ? `<div class="countdown" data-countdown="${esc(g.releaseDate)}" role="timer" aria-label="Time until target release"></div><p class="fine">Target: ${C.fmtDate(g.releaseDate)}. Dates can move while we polish.</p>`
            : `<div class="tba">Release date: <b>${esc(g.releaseDate || 'to be announced')}</b></div>`}
          <div class="actions">
            <button class="btn ${C.state.wishlist.has(g.slug) ? 'btn--ink' : 'btn--grad'}" data-wish="${esc(g.slug)}" data-wish-style="button" aria-pressed="${C.state.wishlist.has(g.slug)}">${icon(C.state.wishlist.has(g.slug) ? 'heart-fill' : 'heart')}${C.state.wishlist.has(g.slug) ? 'Wishlisted' : 'Add to wishlist'}</button>
            <a class="btn btn--outline" href="/games/${esc(g.slug)}">Follow development</a>
          </div>
        </div>
      </article>`;
    }).join('') || '<p class="empty">New projects are being dreamed up. Stay tuned.</p>';
    C.paintArt($('#upcomingList')); tickCountdowns();
    C.on(() => $$('[data-wish-style=button]').forEach((b) => { const on = C.state.wishlist.has(b.dataset.wish); b.className = `btn ${on ? 'btn--ink' : 'btn--grad'}`; }));
  }
  function tickCountdowns() {
    $$('[data-countdown]').forEach((el) => {
      let ms = new Date(el.dataset.countdown + 'T00:00:00') - Date.now();
      if (ms <= 0) { el.innerHTML = '<div style="grid-column:1/-1"><b>Launch day</b></div>'; return; }
      const d = Math.floor(ms / 864e5); ms -= d * 864e5; const h = Math.floor(ms / 36e5); ms -= h * 36e5; const m = Math.floor(ms / 6e4); const sec = Math.floor((ms - m * 6e4) / 1000);
      el.innerHTML = [[d, 'days'], [h, 'hrs'], [m, 'min'], [sec, 'sec']].map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join('');
    });
  }

  /* ---------- studio ---------- */
  function paintFounder(s) { const fa = $('#founderArt'); if (fa?.clientWidth) ChaosArt.polyArt(fa, ['#f1f1f4', '#2a2a35', '#ff2fd0'], 'gad', { cell: 64 }); }
  function renderStudio(s) {
    const st = s.studio;
    $('#founderName').textContent = st.founder; $('#founderRole').textContent = st.founderRole;
    $('#founderBio').textContent = st.founderBio; $('#founderQuote').textContent = st.quote ? `“${st.quote}”` : '';
    $('#founderMono').textContent = (st.founder || 'GA').split(/\s+/).map((w) => w[0]).join('').slice(0, 2);
    $('#facts').innerHTML = (st.facts || []).map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('');
    paintFounder(s);
  }

  /* ---------- careers ---------- */
  function renderCareers(s) {
    $('#hiringSteps').innerHTML = (s.hiringSteps || []).map((x) => `<li><b>${esc(x.t)}</b><span>${esc(x.d)}</span></li>`).join('');
    const list = (title, arr) => arr?.length ? `<div><h4>${title}</h4><ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
    $('#roleList').innerHTML = `
      <aside class="msg msg--info" role="note" style="margin-bottom:18px">
        <b>Important: all roles are voluntary and unpaid.</b>
        <p>Chaos Games is an early-stage startup. There is currently no salary, wage, per-session or per-asset payment, project fee, or revenue share for these roles. Applying is completely free. Please apply only if you understand and freely accept the voluntary arrangement. We will discuss the responsibilities and time commitment before you decide to join.</p>
      </aside>` + s.roles.map((r) => `
      <article class="role reveal ${r.open ? '' : 'role--closed'}">
        <div class="role__main">
          <div class="role__top"><span class="role__type">Remote · Volunteer · ${esc(r.level)}</span><span class="status status--${r.open ? 'ok' : 'muted'}">${r.open ? 'Open' : 'Closed'}</span></div>
          <h3>${esc(r.title)}</h3><p class="muted">${esc(r.summary)}</p>
          <ul class="skills">${(r.skills || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        </div>
        ${r.responsibilities ? `<details><summary>Role details ${icon('chev')}</summary><div class="role__more">
          ${list("What you'll do", r.responsibilities)}${list('What we need', r.requirements)}${list('Nice to have', r.niceToHave)}
        </div></details>` : ''}
        <div class="role__foot"><small class="muted">Voluntary · Credits where work is used</small>
          ${r.open ? `<button class="btn btn--ink btn--sm" data-apply="${esc(r.id)}">Apply ${icon('arrow')}</button>` : '<small class="muted">Not hiring right now</small>'}</div>
      </article>`).join('');
    $('#apRole').innerHTML = s.roles.filter((r) => r.open).map((r) => `<option value="${esc(r.id)}">${esc(r.title)}</option>`).join('');
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-apply]'); if (!b) return;
      $('#apRole').value = b.dataset.apply; $('#apTitle').textContent = 'Apply: ' + (s.roles.find((r) => r.id === b.dataset.apply)?.title || '');
      C.openModal('#applyModal');
    });
    C.wireForm($('#applyForm'), 'apply', () => 'Application sent. Gad will be in touch by email.', {
      validate: (d) => (d.portfolio && !/^https?:\/\/\S+\.\S+/.test(d.portfolio) ? { portfolio: 'Use a full link starting with https://' } : {}),
    });
  }

  /* ---------- devlog ---------- */
  function renderPosts(s) {
    const mins = (t) => Math.max(1, Math.round(String(t).split(/\s+/).length / 200));
    $('#postList').innerHTML = s.posts.slice(0, 6).map((p) => {
      const g = s.games.find((x) => x.slug === p.game); const d = new Date(p.date);
      const date = isNaN(d) ? '' : `<span class="post__date"><b>${d.getDate()}</b><small>${d.toLocaleDateString(undefined, { month: 'short' })}</small></span>`;
      return `<article class="post reveal">
        <a href="/devlog/${esc(p.slug || p.id)}" class="art ${g ? '' : 'post__art--studio'} post__art" tabindex="-1" aria-hidden="true">${g ? C.cover(g, '', p.id) : '<img src="/assets/logo-full-light.png" alt="">'}${date}</a>
        <div class="post__body"><div class="post__meta"><span class="tag">${esc(p.tag)}</span><time datetime="${esc(p.date)}">${C.fmtDate(p.date)}</time><span>${mins(p.body)} min read</span></div>
          <h3><a href="/devlog/${esc(p.id)}">${esc(p.title)}</a></h3><p>${esc(p.body)}</p>
          <a class="more" href="/devlog/${esc(p.id)}" aria-label="Read: ${esc(p.title)}">Read more ${icon('arrow')}</a></div>
      </article>`;
    }).join('') || '<p class="empty">No posts yet.</p>';
    C.paintArt($('#postList'));
  }

  /* ---------- report center ---------- */
  function renderReport(s) {
    const form = $('#rpForm'); const track = $('#rpTrack');
    $('#rpGame').innerHTML = s.games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('');
    const syncVer = () => { const g = s.games.find((x) => x.slug === $('#rpGame').value); $('#rpVersion').value = /^\d/.test(g?.currentVersion || '') ? g.currentVersion : ''; };
    $('#rpGame').addEventListener('change', syncVer); syncVer();
    if (C.OS) $('#rpPlatform').value = C.OS;
    if (C.state.me) form.elements.email.value = C.state.me.email;

    const setKind = (k) => {
      $$('[data-rtab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.rtab === k));
      form.hidden = k === 'track'; track.hidden = k !== 'track';
      if (k === 'track') return;
      form.elements.kind.value = k;
      $$('[data-only]', form).forEach((el) => { el.hidden = el.dataset.only !== k; $$('select,textarea,input', el).forEach((i) => (i.disabled = el.hidden)); });
      $('[data-label-desc]', form).textContent = k === 'crash' ? 'What were you doing when it crashed?' : 'What happened?';
    };
    $$('[data-rtab]').forEach((t) => t.addEventListener('click', () => setKind(t.dataset.rtab)));
    setKind('bug');

    // attachment: screenshot or log (read as base64, max 3 MB)
    let attachment = null; const file = $('#rpFile'); const info = $('#rpFileInfo'); const drop = $('#rpDrop');
    const take = async (f) => {
      if (!f) return;
      if (f.size > 3 * 1024 * 1024) { C.toast('That file is over 3 MB. Try a smaller screenshot.'); return; }
      if (!/^image\/(png|jpeg|webp)$/.test(f.type) && !/\.(txt|log)$/i.test(f.name)) { C.toast('Attach a PNG, JPG or WebP screenshot, or a .txt/.log file.'); return; }
      const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(f); });
      attachment = { name: f.name, mime: f.type || 'text/plain', data };
      info.hidden = false;
      info.innerHTML = `${f.type.startsWith('image/') ? `<img src="data:${f.type};base64,${data}" alt="">` : `<span class="detect__ic" style="background:var(--paper-2)">${icon('file')}</span>`}<span>${esc(f.name)} · ${C.fmtSize(f.size)}</span><button type="button" class="iconbtn" aria-label="Remove file">${icon('x')}</button>`;
      $('button', info).onclick = () => { attachment = null; info.hidden = true; file.value = ''; };
    };
    file.addEventListener('change', () => take(file.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => take(e.dataTransfer.files[0]));

    C.wireForm(form, 'tickets', (r) => {
      attachment = null; info.hidden = true; setTimeout(syncVer);
      $('.msg', form).className = 'msg msg--ok';
      $('.msg', form).innerHTML = `<span>Thanks! Your ticket is <b>${esc(r.ticket)}</b>. <button type="button" class="linkbtn" data-copy="${esc(r.ticket)}">Copy ID</button> and use “Track a ticket” any time.</span>`;
      form.reset(); syncVer(); if (C.OS) $('#rpPlatform').value = C.OS; setKind(form.elements.kind.value);
      return false;
    }, { transform: (d) => ({ ...d, attachment }), validate: (d) => (String(d.description || '').trim().length && d.description.trim().length < 10 ? { description: 'A little more detail please (at least a sentence).' } : {}) });

    track.addEventListener('submit', async (e) => {
      e.preventDefault(); const id = track.elements.id.value.trim().toUpperCase(); const out = $('#rpTrackOut');
      if (!/^CG-[A-Z0-9]{6}$/.test(id)) { C.setErrors(track, { id: 'Ticket IDs look like CG-1A2B3C.' }); return; }
      C.setErrors(track, {});
      try {
        const t = await C.api('tickets/' + encodeURIComponent(id));
        const cls = { open: 'muted', confirmed: 'warn', 'in-progress': 'dev', fixed: 'ok', closed: 'muted', 'wont-fix': 'muted', duplicate: 'muted' }[t.status] || 'muted';
        out.innerHTML = `<div class="issue"><div class="issue__top"><b>${esc(t.id)} · ${esc(t.title || (t.kind === 'crash' ? 'Crash report' : 'Bug report'))}</b><span class="status status--${cls}">${esc(t.status)}</span></div>
          <small>${esc(s.games.find((g) => g.slug === t.game)?.title || t.game)} · ${esc(t.platform || '')} ${esc(C.verLabel(t.version))} · reported ${C.fmtDate(t.created_at)} · updated ${C.fmtDate(t.updated_at)}</small>
          ${t.public_note ? `<p style="margin-top:8px"><b>From the developer:</b> ${esc(t.public_note)}</p>` : ''}</div>`;
      } catch (err) { out.innerHTML = `<div class="msg msg--err">${esc(err.message)}</div>`; }
    });

    C.api('known-issues').then((rows) => {
      $('#knownIssues').innerHTML = rows.length ? rows.map((t) => `<div class="issue"><div class="issue__top"><b>${esc(t.title || 'Known issue')}</b><span class="status status--${t.status === 'fixed' ? 'ok' : 'warn'}">${esc(t.status)}</span></div>
        <small>${esc(s.games.find((g) => g.slug === t.game)?.title || t.game)} ${esc(C.verLabel(t.version))}${t.public_note ? ' · ' + esc(t.public_note) : ''}</small></div>`).join('')
        : '<p class="muted">No known issues right now. If something breaks, tell us.</p>';
    }).catch(() => ($('#knownIssues').innerHTML = ''));

    $('#faqList').innerHTML = s.faq.map((f) => `<details><summary>${esc(f.q)}<span aria-hidden="true"></span></summary><p>${esc(f.a)}</p></details>`).join('');
    C.wireForm($('#newsForm'), 'newsletter', (r) => (r.needsConfirm ? (r.mailStatus === 'sent' ? 'Almost done: check your inbox (including spam) and confirm your subscription.' : 'Your confirmation email is queued. Check again shortly, including your spam folder.') : "You're subscribed."));
  }
})();
