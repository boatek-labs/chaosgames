/* Chaos Games admin panel */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let KEY = sessionStorage.getItem('cg-admin') || '';
  let INBOX = null, SITE = null, tab = 'apps';
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('is-on'); setTimeout(() => t.classList.remove('is-on'), 2600); };
  const when = (d) => new Date(d).toLocaleString();

  async function api(path, opts = {}) {
    const r = await fetch('/api/' + path, { ...opts, headers: { 'Content-Type': 'application/json', 'x-admin-key': KEY, ...(opts.headers || {}) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  }
  async function refresh() {
    [INBOX, SITE] = await Promise.all([api('admin/inbox'), api('site')]);
    const dl = SITE.games.reduce((a, g) => a + (g.downloads || 0), 0);
    const wl = SITE.games.reduce((a, g) => a + (g.wishlists || 0), 0);
    $('#stats').innerHTML = [
      [INBOX.applications.filter((a) => a.status === 'new').length, 'New applications'],
      [INBOX.bugs.filter((b) => b.status === 'open').length, 'Open bugs'],
      [dl, 'Downloads'], [wl, 'Wishlists'], [INBOX.subscribers.length, 'Subscribers'], [INBOX.notificationQueue.filter((n)=>n.status==='pending').length, 'Launch emails queued'],
    ].map(([n, l]) => `<div><b>${n}</b><small>${l}</small></div>`).join('');
    render();
  }

  const statusSel = (kind, item, opts) => `<select class="inline" data-status="${kind}" data-id="${item.id}">${opts.map((o) => `<option ${o === item.status ? 'selected' : ''}>${o}</option>`).join('')}</select>`;

  function render() {
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    const v = $('#view');
    if (tab === 'analytics') {
      v.innerHTML = '<div class="a-card"><h3>Download analytics</h3><p>Choose a window to review download activity.</p><label>Reporting period<select id="analyticsDays"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select></label><div id="analyticsView" class="a-grid"></div></div>';
      const loadAnalytics = () => api('admin/analytics?days='+$('#analyticsDays').value).then((data) => {
        const daily=Object.entries(data.daily||{}).sort((a,b)=>a[0].localeCompare(b[0])).reverse();
        const games=Object.entries(data.byGame||{}).map(([slug,n])=>({slug,n,title:SITE.games.find(g=>g.slug===slug)?.title||slug})).sort((a,b)=>b.n-a.n);
        const platforms=Object.entries(data.byPlatform||{}).sort((a,b)=>b[1]-a[1]);
        $('#analyticsView').innerHTML='<div class="a-card"><h3>'+data.total+' downloads in '+data.days+' days</h3><p>By game</p>'+games.map(g=>'<p>'+esc(g.title)+' <b>'+g.n+'</b></p>').join('')+'</div><div class="a-card"><h3>Platforms</h3>'+platforms.map(p=>'<p>'+esc(p[0])+' <b>'+p[1]+'</b></p>').join('')+'</div><div class="a-card"><h3>Daily activity</h3><div class="analytics-days">'+daily.map(d=>'<div><time>'+esc(d[0])+'</time><b>'+d[1]+'</b></div>').join('')+'</div></div>';
      }).catch((err)=>toast(err.message));
      $('#analyticsDays').onchange=loadAnalytics; loadAnalytics();
    }
    if (tab === 'notifications') {
      const queue=INBOX.notificationQueue||[];
      const pending=queue.filter(n=>n.status==='pending').length;
      v.innerHTML='<div class="a-card"><h3>Launch notification queue ('+pending+' pending)</h3><p>Notifications are stored in the database. Delivery is paused until SMTP environment variables are configured; nothing is sent yet.</p><div class="analytics-days">'+queue.map(n=>'<div><span><b>'+esc(n.gameTitle||n.slug)+'</b><small>'+esc(n.email)+' · '+esc(n.version||'launch')+'</small></span><span class="tag">'+esc(n.status)+'</span></div>').join('')+'</div></div>';
    }
    if (tab === 'apps') {
      v.innerHTML = INBOX.applications.length ? `<div class="a-grid">${INBOX.applications.map((a) => `
        <div class="a-card"><div class="a-meta"><span class="status status--${a.status === 'new' ? 'dev' : a.status === 'accepted' ? 'ok' : 'muted'}">${esc(a.status)}</span><small>${when(a.at)}</small></div>
        <h3>${esc(a.name)} · ${esc(a.roleTitle)}</h3>
        <p><a href="mailto:${esc(a.email)}">${esc(a.email)}</a>${a.location ? ' · ' + esc(a.location) : ''} · ${esc(a.availability)}</p>
        ${a.portfolio ? `<p><a href="${esc(a.portfolio)}" target="_blank" rel="noopener noreferrer">Portfolio ↗</a></p>` : ''}
        ${a.tools ? `<p>Tools: ${esc(a.tools)}</p>` : ''}
        <p style="margin:10px 0;color:#ddd">${esc(a.message)}</p>
        ${statusSel('applications', a, ['new', 'reviewing', 'interview', 'accepted', 'declined'])}</div>`).join('')}</div>` : '<p class="muted">No applications yet.</p>';
    }
    if (tab === 'bugs') {
      v.innerHTML = INBOX.bugs.length ? `<div class="a-grid">${INBOX.bugs.map((b) => `
        <div class="a-card"><div class="a-meta"><span class="status status--${b.severity === 'crash' ? 'warn' : 'muted'}">${esc(b.severity)}</span><small>#${b.id} · ${when(b.at)}</small></div>
        <h3>${esc(b.game)} · ${esc(b.platform)} v${esc(b.version)}</h3>
        <p>${esc(b.device)}</p><p style="margin:10px 0;color:#ddd;white-space:pre-wrap">${esc(b.description)}</p>
        ${b.email ? `<p><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></p>` : ''}
        ${statusSel('bugs', b, ['open', 'confirmed', 'fixed', 'wont-fix', 'duplicate'])}</div>`).join('')}</div>` : '<p class="muted">No bug reports. Nice.</p>';
    }
    if (tab === 'msgs') {
      v.innerHTML = INBOX.messages.length ? `<div class="a-grid">${INBOX.messages.map((m) => `<div class="a-card"><div class="a-meta"><span class="tag">${esc(m.topic)}</span><small>${when(m.at)}</small></div><h3>${esc(m.name)}</h3><p><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p><p style="margin-top:10px;color:#ddd;white-space:pre-wrap">${esc(m.message)}</p></div>`).join('')}</div>` : '<p class="muted">No messages.</p>';
    }
    if (tab === 'subs') {
      const emails = INBOX.subscribers.map((s) => s.email).join(', ');
      v.innerHTML = `<div class="a-grid">
        <div class="a-card"><h3>Newsletter (${INBOX.subscribers.length})</h3><p style="margin:8px 0">Copy into your mail tool's BCC field.</p><textarea class="form" style="width:100%;min-height:120px;background:var(--ink-2);color:#fff;border:1px solid var(--line-d);border-radius:12px;padding:10px">${esc(emails)}</textarea></div>
        <div class="a-card"><h3>Launch notifications</h3><table><tr><th>Game</th><th>Email</th></tr>${INBOX.wishlistEmails.map((w) => `<tr><td>${esc(w.slug)}</td><td>${esc(w.email)}</td></tr>`).join('') || '<tr><td colspan=2 class="muted">None yet</td></tr>'}</table></div>
        <div class="a-card"><h3>Backup</h3><p style="margin:8px 0">Download the whole database as JSON.</p><button class="btn btn--line btn--sm" id="backup">Download backup</button></div></div>`;
      $('#backup').onclick = async () => { const d = await api('admin/export'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = `chaos-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
    }
    if (tab === 'release') {
      const opts = SITE.games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)} (now ${esc(g.currentVersion)})</option>`).join('');
      v.innerHTML = `<div class="a-grid">
        <form class="a-card form" id="relForm"><h3>1 · Publish a version</h3><p>Adds a changelog entry and sets the game's current version.</p>
          <label>Game<select name="slug">${opts}</select></label>
          <div class="row2"><label>Version<input name="version" placeholder="1.2.0" required></label><label>Channel<select name="channel"><option>stable</option><option>beta</option><option>internal</option></select></label></div>
          <label>Patch notes (one per line)<textarea name="notes" rows="5" placeholder="Added…&#10;Fixed…"></textarea></label>
          <button class="btn btn--grad">Publish version</button></form>
        <form class="a-card form" id="upForm"><h3>2 · Upload a build</h3><p>Streams the file to the server, computes SHA-256 and lists it on the download page.</p>
          <label>Game<select name="slug">${opts}</select></label>
          <div class="row2"><label>Platform<select name="platform"><option value="android">Android (.apk)</option><option value="windows">Windows (.exe/.zip)</option><option value="linux">Linux (.AppImage/.tar.gz)</option><option value="macos">macOS (.dmg)</option><option value="web">Web (.zip)</option></select></label><label>Version<input name="version" placeholder="1.2.0" required></label></div>
          <label>File<input type="file" name="file" required></label>
          <div class="prog"><i id="bar"></i></div><p id="upMsg" class="form__msg"></p>
          <button class="btn btn--grad">Upload build</button></form>
        <form class="a-card form" id="extForm"><h3>Or link an external build</h3><p>Hosting the file on Play Store, itch.io or GitHub Releases? Paste the link.</p>
          <label>Game<select name="slug">${opts}</select></label>
          <div class="row2"><label>Platform<select name="platform"><option>android</option><option>windows</option><option>linux</option><option>macos</option><option>web</option></select></label><label>Version<input name="version" placeholder="1.2.0"></label></div>
          <label>URL<input name="url" type="url" placeholder="https://…" required></label>
          <label>Status<select name="status"><option>available</option><option>beta</option><option>coming-soon</option><option>planned</option></select></label>
          <button class="btn btn--line">Save link</button></form></div>`;
      $('#relForm').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await api('admin/release', { method: 'POST', body: JSON.stringify(f) }); toast('Version published'); e.target.reset(); refresh(); } catch (err) { toast(err.message); } };
      $('#upForm').onsubmit = (e) => {
        e.preventDefault(); const f = e.target; const file = f.file.files[0]; if (!file) return;
        const q = new URLSearchParams({ slug: f.slug.value, platform: f.platform.value, version: f.version.value, filename: file.name });
        const x = new XMLHttpRequest(); x.open('PUT', '/api/admin/upload?' + q); x.setRequestHeader('x-admin-key', KEY);
        x.upload.onprogress = (ev) => { if (ev.lengthComputable) { $('#bar').style.width = (ev.loaded / ev.total * 100) + '%'; $('#upMsg').textContent = `${(ev.loaded / 1e6).toFixed(1)} / ${(ev.total / 1e6).toFixed(1)} MB`; } };
        x.onload = () => { const j = JSON.parse(x.responseText || '{}'); if (x.status === 200) { $('#upMsg').textContent = 'Uploaded ✓ SHA-256 ' + j.build.sha256.slice(0, 16) + '…'; toast('Build is live'); refresh(); } else $('#upMsg').textContent = j.error || 'Upload failed'; };
        x.onerror = () => ($('#upMsg').textContent = 'Network error');
        x.send(file);
      };
      $('#extForm').onsubmit = async (e) => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const g = SITE.games.find((x) => x.slug === f.slug);
        const builds = { ...(g.builds || {}), [f.platform]: { ...(g.builds?.[f.platform] || {}), status: f.status, url: f.url, version: f.version || g.currentVersion } };
        try { await api('admin/game', { method: 'POST', body: JSON.stringify({ slug: g.slug, builds }) }); toast('Saved'); refresh(); } catch (err) { toast(err.message); }
      };
    }
    if (tab === 'post') {
      v.innerHTML = `<form class="a-card form" id="postForm" style="max-width:640px"><h3>New devlog post</h3>
        <div class="row2"><label>Tag<select name="tag"><option>Update</option><option>Devlog</option><option>Studio</option><option>Event</option></select></label>
        <label>Game<select name="game"><option value="">Studio-wide</option>${SITE.games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')}</select></label></div>
        <label>Title<input name="title" required></label><label>Body<textarea name="body" rows="6" required></textarea></label>
        <button class="btn btn--grad">Publish post</button></form>`;
      $('#postForm').onsubmit = async (e) => { e.preventDefault(); try { await api('admin/post', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); toast('Posted'); e.target.reset(); } catch (err) { toast(err.message); } };
    }
    if (tab === 'games') {
      v.innerHTML = `<div class="a-card form"><h3>Games data</h3><p>Edit any game: title, status, release date, palette, features, cover image path (<code>"cover": "/assets/my-art.jpg"</code>), trailer URL (<code>"trailer": "https://…"</code>) and screenshot paths (<code>"screenshots": ["/assets/shot-1.webp"]</code>). Save one game at a time.</p>
        <label>Game<select id="gSel">${SITE.games.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')}<option value="__new">+ New game</option></select></label>
        <textarea class="code" id="gJson"></textarea>
        <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn--grad" id="gSave">Save game</button><button class="btn btn--line" id="gDel">Delete game</button></div></div>`;
      const tpl = { title: 'New Game', tagline: '', description: '', status: 'announced', genre: [], palette: ['#14142a', '#ff2fd0', '#1fe3ff'], currentVersion: 'concept', releaseDate: 'TBA', progress: { Design: 0, Code: 0, Art: 0, Animation: 0, Audio: 0 }, features: [], builds: { windows: { status: 'planned' }, android: { status: 'planned' }, linux: { status: 'planned' } } };
      const fill = () => { const s = $('#gSel').value; $('#gJson').value = JSON.stringify(s === '__new' ? tpl : SITE.games.find((g) => g.slug === s), null, 2); };
      $('#gSel').onchange = fill; fill();
      $('#gSave').onclick = async () => { try { const obj = JSON.parse($('#gJson').value); await api('admin/game', { method: 'POST', body: JSON.stringify(obj) }); toast('Game saved'); refresh(); } catch (err) { toast('Error: ' + err.message); } };
      $('#gDel').onclick = async () => { const s = $('#gSel').value; if (s === '__new' || !confirm(`Delete ${s}? This removes it from the site.`)) return; await api('admin/game/' + s, { method: 'DELETE' }); toast('Deleted'); refresh(); };
    }
  }

  document.addEventListener('change', async (e) => {
    const s = e.target.closest('[data-status]'); if (!s) return;
    try { await api(`admin/${s.dataset.status}/${s.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ status: s.value }) }); toast('Updated'); refresh(); } catch (err) { toast(err.message); }
  });
  $('#tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; render(); } };
  $('#logout').onclick = () => { sessionStorage.removeItem('cg-admin'); location.reload(); };
  $('#login').onsubmit = async (e) => { e.preventDefault(); KEY = e.target.key.value; await start(true); };

  async function start(manual) {
    if (!KEY) return;
    try { await refresh(); sessionStorage.setItem('cg-admin', KEY); $('#login').hidden = true; $('#app').hidden = false; $('#logout').hidden = false; }
    catch (err) { if (manual) $('#login .form__msg').textContent = err.message; KEY = ''; }
  }
  start();
})();
