/* Game detail page: /games/:slug */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || new URLSearchParams(location.search).get('slug') || '');
  let g = null; let media = []; let lbIndex = 0;

  C.ready.then(async ({ site }) => {
    g = site?.games.find((x) => x.slug === slug);
    if (!g) { try { g = await C.api('games/' + encodeURIComponent(slug)); } catch { return notFound(); } }
    document.title = `${g.title} · Chaos Games`;
    hero(); about(); gallery(); downloads(); verify(); requirements(); history(); alerts(); share(); characters(); community();
    C.paintArt(); C.enhanceScrollers(); C.observeReveal(); spy();
    C.on(() => { alerts(); heroActions(); });
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 60);
  });

  function notFound() {
    $('#gpTitle').textContent = 'Game not found';
    $('#gpTag').innerHTML = 'That game doesn’t exist or was renamed. <a href="/#games" style="text-decoration:underline">See all games</a>.';
    $('.subnav').hidden = true; $$('#main > .wrap').forEach((e) => (e.hidden = true));
  }

  /* ---------- hero ---------- */
  function hero() {
    $('#gpArt').innerHTML = C.cover(g, '', 'hero');
    $('#gpTitle').innerHTML = esc(g.title) + (g.codename ? ' <small style="display:block;font-size:.9rem;letter-spacing:.1em;color:var(--text-d2);margin-top:10px">Working title</small>' : '');
    $('#gpTag').textContent = g.tagline || '';
    $('#gpMeta').innerHTML = `${C.statusPill(g)}<span class="ver on-dark">${esc(C.verLabel(g.currentVersion))}</span>${(g.genre || []).map((x) => `<span class="tag tag--dark">${esc(x)}</span>`).join('')}`;
    heroActions();
  }
  function heroActions() {
    const on = C.state.wishlist.has(g.slug); const can = C.playable(g);
    $('#gpActions').innerHTML = `${can ? `<a class="btn btn--grad" href="#get">${icon('download')}Download ${C.OS && g.builds?.[C.OS]?.status === 'available' ? 'for ' + C.PLATFORM[C.OS].label : ''}</a>` : ''}
      <button class="btn ${on ? 'btn--white' : can ? 'btn--line on-dark' : 'btn--grad'}" data-wish="${esc(g.slug)}" data-wish-style="button" aria-pressed="${on}">${icon(on ? 'heart-fill' : 'heart')}${on ? 'Wishlisted' : 'Add to wishlist'}</button>
      ${g.trailer ? `<a class="btn btn--line on-dark" href="#media" data-play-trailer>${icon('play')}Watch trailer</a>` : ''}`;
  }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-play-trailer]')) setTimeout(() => $('#gMain [data-yt]')?.click(), 400); });

  /* ---------- about ---------- */
  function about() {
    const paras = String(g.longDescription || g.description || '').split(/\n{2,}/).filter(Boolean);
    $('#gpAbout').innerHTML = paras.map((p) => `<p>${esc(p)}</p>`).join('') +
      (g.characters?.length ? `<div class="chars chars--dark">${g.characters.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>` : '');
    const plats = Object.entries(g.builds || {}).map(([p, b]) => `${C.PLATFORM[p]?.label || p}${b.status === 'available' ? '' : ' (' + (C.BUILD[b.status] || b.status).toLowerCase() + ')'}`);
    const kv = [['Status', C.STATUS[g.status]?.label || g.status], ['Current version', C.verLabel(g.currentVersion)],
      ['Release', C.isDate(g.releaseDate) ? C.fmtDate(g.releaseDate) : g.releaseDate || 'TBA'], ['Engine', g.engine],
      ['Rating', g.rating], ['Developer', C.state.site?.studio?.name || 'Chaos Games'], ['Platforms', plats.join(', ')]].filter(([, v]) => v);
    $('#gpKv').innerHTML = kv.map(([k, v]) => `<div${k === 'Platforms' ? ' style="grid-column:1/-1"' : ''}><small>${k}</small><b>${esc(v)}</b></div>`).join('');
    $('#gpFeatures').innerHTML = (g.features || []).map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('');
  }

  /* ---------- media ---------- */
  const ytId = (u) => (String(u).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || [])[1];
  function gallery() {
    media = [...(g.trailer && ytId(g.trailer) ? [{ type: 'youtube', id: ytId(g.trailer), caption: `${g.title} trailer` }] : []), ...(g.media || [])];
    const box = $('#gpMedia');
    if (!media.length) {
      box.innerHTML = `<div class="soon-media">${[0, 1, 2].map((i) => `<div class="art">${C.cover(g, '', 's' + i)}</div>`).join('')}</div>
        <p class="fine soon-note" style="color:var(--text-d2)">Screenshots and a trailer are on the way. Wishlist ${esc(g.title)} to see them first.</p>`;
      return;
    }
    const thumb = (m) => m.type === 'youtube' ? `https://i.ytimg.com/vi/${m.id}/hqdefault.jpg` : m.poster || m.src;
    box.innerHTML = `<div class="gallery">
      <div class="gallery__main" id="gMain"></div>
      ${media.length > 1 ? `<div class="hwrap on-dark" style="--fade: var(--ink)"><div class="gallery__strip" role="tablist" aria-label="Media">${media.map((m, i) => `
        <button class="gallery__thumb" role="tab" data-i="${i}" aria-label="${esc(m.caption || (m.type === 'image' ? 'Screenshot' : 'Video') + ' ' + (i + 1))}"><img src="${esc(thumb(m))}" alt="" loading="lazy">${m.type !== 'image' ? '<span class="vid">VIDEO</span>' : ''}</button>`).join('')}</div></div>` : ''}
    </div>`;
    show(0);
    box.addEventListener('click', (e) => {
      const t = e.target.closest('.gallery__thumb'); if (t) return show(+t.dataset.i);
      const yt = e.target.closest('[data-yt]');
      if (yt && !C.consent()?.media) { C.openConsentPrefs(); C.toast(C.t('Turn on “Embedded media” to play YouTube trailers.')); return; }
      if (yt) { yt.outerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${yt.dataset.yt}?autoplay=1&rel=0" title="${esc(g.title)} trailer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>`; return; }
      if (e.target.closest('#gMain img')) openLb(lbIndex);
    });
  }
  function show(i) {
    lbIndex = i; const m = media[i];
    $$('.gallery__thumb').forEach((t) => t.setAttribute('aria-current', +t.dataset.i === i));
    $('#gMain').innerHTML = m.type === 'youtube'
      ? `<img src="https://i.ytimg.com/vi/${m.id}/maxresdefault.jpg" onerror="this.src='https://i.ytimg.com/vi/${m.id}/hqdefault.jpg'" alt=""><button class="play" data-yt="${m.id}" aria-label="Play trailer (loads YouTube)"><span>${icon('play')}</span></button>`
      : m.type === 'video' ? `<video src="${esc(m.src)}" ${m.poster ? `poster="${esc(m.poster)}"` : ''} controls playsinline preload="metadata"></video>`
      : `<img src="${esc(m.src)}" alt="${esc(m.caption || g.title + ' screenshot')}">`;
    $('.gallery__thumb[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  // lightbox: images only, swipe + arrow keys
  const lb = $('#lightbox'); const imgs = () => media.map((m, i) => ({ ...m, i })).filter((m) => m.type === 'image');
  function openLb(i) { const list = imgs(); if (!list.length) return; lbIndex = i; lb.hidden = false; requestAnimationFrame(() => lb.classList.add('is-open')); C.lockScroll(true); paintLb(); $('[data-lb=close]', lb).focus(); }
  function closeLb() { lb.classList.remove('is-open'); setTimeout(() => (lb.hidden = true), 250); C.lockScroll(false); }
  function step(d) { const list = imgs(); let k = list.findIndex((m) => m.i === lbIndex); k = (k + d + list.length) % list.length; lbIndex = list[k].i; paintLb(); }
  function paintLb() {
    const list = imgs(); const k = list.findIndex((m) => m.i === lbIndex); const m = list[k] || list[0];
    $('#lbStage').innerHTML = `<img src="${esc(m.src)}" alt="${esc(m.caption || '')}">`;
    $('#lbCap').textContent = m.caption || ''; $('#lbCount').textContent = `${k + 1} / ${list.length}`;
    $$('.lightbox__nav', lb).forEach((b) => (b.hidden = list.length < 2));
  }
  lb.addEventListener('click', (e) => { const a = e.target.closest('[data-lb]')?.dataset.lb; if (a === 'close' || e.target === $('#lbStage')) closeLb(); if (a === 'prev') step(-1); if (a === 'next') step(1); });
  addEventListener('keydown', (e) => { if (lb.hidden) return; if (e.key === 'Escape') closeLb(); if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  let sx = null; lb.addEventListener('touchstart', (e) => (sx = e.touches[0].clientX), { passive: true });
  lb.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); sx = null; });

  /* ---------- downloads ---------- */
  const stateOf = (b) => !b ? 'none' : b.status === 'available' ? 'available' : b.status === 'beta' ? 'beta' : b.status === 'coming-soon' ? 'soon' : 'planned';
  function downloads() {
    const plats = Object.keys(g.builds || {});
    const betaNote = g.hasBeta ? `<div class="beta-cta">${icon('spark')}<div><b>${C.t('Want to try builds before everyone else?')}</b><small>${C.t('Join the beta program for early test builds.')}</small></div><a class="btn btn--line on-dark btn--sm" href="/account?beta=${esc(g.slug)}#beta">${C.t('Apply for beta')}</a></div>` : '';
    if (!plats.length) { $('#gpDownloads').innerHTML = `<p class="muted" style="color:var(--text-d2)">No builds yet. ${esc(g.title)} is still in development.</p>`; return; }
    const order = ['available', 'beta', 'soon', 'planned'];
    plats.sort((a, b) => order.indexOf(stateOf(g.builds[a])) - order.indexOf(stateOf(g.builds[b])) || (b === C.OS) - (a === C.OS));
    $('#gpDownloads').innerHTML = plats.map((p) => {
      const b = g.builds[p]; const st = stateOf(b); const label = C.PLATFORM[p]?.label || p; const mine = p === C.OS;
      const live = st === 'available' || st === 'beta';
      const bits = [b.filename || C.PLATFORM[p]?.fmt, b.version && C.verLabel(b.version), C.fmtSize(b.size), b.uploadedAt && 'Updated ' + C.fmtDate(b.uploadedAt)].filter(Boolean).join(' · ');
      return `<div class="dl-state ${mine ? 'is-mine' : ''}" style="margin-bottom:10px"><div class="dl-state__row">
          <span class="detect__ic">${icon(p)}</span>
          <div class="dl-state__info"><b>${esc(label)}${st === 'beta' ? ' (beta)' : ''} ${mine ? '<span class="mine-tag">Your device</span>' : ''}</b>
            <small>${live ? esc(bits) : st === 'soon' ? 'Coming soon. This build is being prepared.' : 'Planned. On the roadmap, no date yet.'}</small></div>
          ${live ? `<a class="btn btn--grad" href="/api/download/${esc(g.slug)}/${p}" ${b.url ? 'target="_blank" rel="noopener"' : 'download'}>${icon('download')}Download</a>`
            : `<span class="status status--muted">${st === 'soon' ? 'Soon' : 'Planned'}</span>`}</div>
        ${live && b.mirrors?.length ? `<p class="fine mirrors">${C.t('Also on')}: ${b.mirrors.map((m) => `<a href="/api/download/${esc(g.slug)}/${p}?mirror=${encodeURIComponent(m.name)}" target="_blank" rel="noopener">${esc(m.name)}</a>`).join(' · ')} <span>${C.t('(same file, same SHA-256)')}</span></p>` : ''}
        ${live && b.sha256 ? `<button class="sha" data-copy="${esc(b.sha256)}" data-copy-msg="SHA-256 copied" aria-label="Copy ${esc(label)} SHA-256">${icon('shield')}<span>SHA-256 ${esc(b.sha256)}</span>${icon('copy')}</button>` : ''}
        ${p === 'android' && live ? '<p class="fine" style="margin-top:8px">Android may ask you to allow installs from your browser the first time. That’s normal for games not installed through a store.</p>' : ''}
      </div>`;
    }).join('') + betaNote;
  }

  /* ---------- 3D characters (three.js loads only when this section is near) ---------- */
  function characters() {
    const list = g.characters || []; if (!list.length) { $$('[data-only=characters]').forEach((a) => a.remove()); return; }
    $('#characters').hidden = false; let viewer = null; let cur = 0;
    const info = (i) => { const c = list[i]; $('#c3dInfo').innerHTML = `<span class="eyebrow" style="margin:0;color:var(--text-d2)">${C.t('Runner')} ${i + 1} / ${list.length}</span><h3>${esc(c.name)}</h3><p>${esc(c.trait)}</p>${c.bio ? `<p class="muted" style="color:var(--text-d2)">${esc(c.bio)}</p>` : ''}`; };
    $('#c3dTabs').innerHTML = list.map((c, i) => `<button role="tab" aria-selected="${i === 0}" data-ci="${i}">${C.avatar('r' + ((i * 4) % 12 + 1), c.name, 'avatar--sm')}${esc(c.name)}</button>`).join('');
    info(0);
    $('#c3dTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-ci]'); if (!b) return; cur = +b.dataset.ci; $$('#c3dTabs [role=tab]').forEach((x) => x.setAttribute('aria-selected', x === b)); info(cur); viewer?.show(cur); });
    const pp = $('#c3dPlay'); const paintPP = (on) => { pp.innerHTML = on ? '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>' : icon('play'); pp.setAttribute('aria-label', on ? 'Pause animation' : 'Play animation'); };
    pp.hidden = true;
    const fail = () => { $('#c3d').classList.add('is-fallback'); $('#c3dNote').textContent = C.t('3D preview needs WebGL. Here are the runners instead.'); $('.c3d__stage').innerHTML = `<div class="chars chars--dark">${list.map((c) => `<div class="char"><b>${esc(c.name)}</b><small>${esc(c.trait)}</small></div>`).join('')}</div>`; };
    const io = new IntersectionObserver(async (es) => {
      if (!es.some((x) => x.isIntersecting)) return; io.disconnect();
      $('#c3d').classList.add('is-loading');
      try {
        const mod = await import('/js/chars3d.js'); viewer = mod.mount($('#c3d'), list);
        pp.hidden = false; paintPP(viewer.playing); pp.onclick = () => paintPP(viewer.toggle());
      } catch (e) { console.warn('3D viewer unavailable', e); fail(); }
      $('#c3d').classList.remove('is-loading');
    }, { rootMargin: '300px' });
    io.observe($('#characters'));
  }

  /* ---------- leaderboard + comments ---------- */
  function community() {
    const CC = window.ChaosCommunity; if (!CC) return;
    if (C.playable(g) || g.leaderboard) { $('#leaderboard').hidden = false; CC.leaderboard($('#gpBoard'), g.slug, { dark: true }); }
    else $$('[data-only=leaderboard]').forEach((a) => a.remove());
    CC.comments($('#gpComments'), 'game:' + g.slug, { dark: true });
  }

  /* ---------- verify ---------- */
  const CMDS = {
    windows: { label: 'Windows', cmd: (f) => `Get-FileHash "$env:USERPROFILE\\Downloads\\${f}" -Algorithm SHA256`, help: 'Open PowerShell (Start → type “PowerShell”) and paste this. Compare the Hash value with the fingerprint above. On older systems: certutil -hashfile "%USERPROFILE%\\Downloads\\' },
    macos: { label: 'macOS', cmd: (f) => `shasum -a 256 ~/Downloads/${f}`, help: 'Open Terminal (Applications → Utilities) and paste this.' },
    linux: { label: 'Linux', cmd: (f, h) => h ? `echo "${h}  ${f}" | sha256sum -c` : `sha256sum ~/Downloads/${f}`, help: 'Run this in the folder you downloaded to. It prints “OK” when the file matches.' },
    android: { label: 'Android', cmd: (f) => `termux-setup-storage\nsha256sum ~/storage/downloads/${f}`, help: 'Install Termux from F-Droid, open it and run these two lines. Or use the in-browser checker below. It works on Android too.' },
  };
  let cmdOs = 'windows';
  function verify() {
    const avail = Object.entries(g.builds || {}).filter(([, b]) => b.sha256);
    $('#sumsLink').href = `/api/checksums/${encodeURIComponent(g.slug)}`;
    if (!avail.length) { $('#verify .verify').innerHTML = `<p class="muted" style="color:var(--text-d2)">Fingerprints will appear here as soon as the first build of ${esc(g.title)} is published.</p>`; return; }
    cmdOs = CMDS[C.OS] ? C.OS : avail.some(([p]) => p === 'android') && /android/i.test(navigator.userAgent) ? 'android' : 'windows';
    $('#cmdTabs').innerHTML = Object.entries(CMDS).map(([k, v]) => `<button role="tab" data-os="${k}" aria-selected="${k === cmdOs}">${icon(k)}${v.label}</button>`).join('');
    $('#cmdTabs').addEventListener('click', (e) => { const t = e.target.closest('[data-os]'); if (!t) return; cmdOs = t.dataset.os; $$('#cmdTabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', b === t)); paintCmd(); });
    $('#cmdCopy').addEventListener('click', () => navigator.clipboard?.writeText($('#cmdText').textContent).then(() => C.toast('Command copied')));
    paintCmd();
    const file = $('#ckFile'); const drop = $('#ckDrop');
    file.addEventListener('change', () => check(file.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => check(e.dataTransfer.files[0]));
  }
  function paintCmd() {
    const plat = cmdOs === 'macos' && !g.builds?.macos ? Object.keys(g.builds).find((p) => g.builds[p].sha256) : cmdOs;
    const b = g.builds?.[plat]?.sha256 ? g.builds[plat] : Object.values(g.builds).find((x) => x.sha256);
    const f = b.filename || 'the-file'; const c = CMDS[cmdOs];
    $('#cmdText').textContent = c.cmd(f, b.sha256);
    $('#cmdHelp').textContent = cmdOs === 'windows' ? c.help + f + '" SHA256' : c.help;
  }
  async function check(f) {
    if (!f) return; const out = $('#ckOut');
    if (!crypto?.subtle) { out.innerHTML = `<div class="verdict verdict--bad">${icon('info')}Your browser can only do this on a secure (https) page. Use the command above instead.</div>`; return; }
    if (f.size > 1.5 * 1024 ** 3) { out.innerHTML = `<div class="verdict verdict--bad">${icon('info')}That file is too large to check in the browser. Use the command above.</div>`; return; }
    out.innerHTML = `<p class="fine" style="color:var(--text-d2)">Checking ${esc(f.name)} (${C.fmtSize(f.size)})…</p>`;
    try {
      const buf = await f.arrayBuffer(); const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('');
      const hit = Object.entries(g.builds).find(([, b]) => b.sha256 && b.sha256.toLowerCase() === hex);
      out.innerHTML = hit
        ? `<div class="verdict verdict--ok">${icon('check')}Match. This is the genuine ${esc(C.PLATFORM[hit[0]]?.label || hit[0])} build${hit[1].version ? ' ' + esc(C.verLabel(hit[1].version)) : ''}.</div><p class="hashout">${hex}</p>`
        : `<div class="verdict verdict--bad">${icon('x')}No match. This file isn’t one of our current ${esc(g.title)} builds. Delete it and download again from this page. If it keeps happening, <a href="/#report" style="text-decoration:underline">tell us</a>.</div><p class="hashout">${hex}</p>`;
    } catch { out.innerHTML = `<div class="verdict verdict--bad">${icon('info')}Couldn’t read that file. Try the command above.</div>`; }
  }

  /* ---------- requirements ---------- */
  function requirements() {
    const r = Object.entries(g.requirements || {});
    $('#gpReq').innerHTML = r.length ? r.map(([p, txt]) => `<div><span class="detect__ic">${icon(p)}</span><div><b>${esc(C.PLATFORM[p]?.label || p)}</b><p>${esc(txt)}</p></div></div>`).join('')
      : `<p class="muted" style="color:var(--text-d2)">Requirements will be published closer to release.</p>`;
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
        <time datetime="${esc(v.date)}">${C.fmtDate(v.date)}</time></div>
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
    if (released) C.wireForm(f, 'newsletter', (r) => (r.needsConfirm ? 'Almost there: check your inbox to confirm.' : "You're subscribed."));
    else C.wireForm(f, 'launch-alert', (r) => (r.needsConfirm ? 'Check your inbox and confirm. Then you’re on the list.' : `You're on the list for ${g.title}.`), { transform: (d) => ({ ...d, slug: g.slug }) });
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
