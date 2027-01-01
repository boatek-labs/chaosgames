/* Studio dashboard */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  let KEY = sessionStorage.getItem('cg-admin') || '';
  let site = null; let overview = null; let ME = null; const ALLOWED_COLLAB = ['releases', 'tickets', 'media'];
  let tabOrder = null;  let tab = location.hash.slice(1) || 'overview';

  async function A(path, { method = 'GET', body, raw, headers = {} } = {}) {
    const h = { ...headers, 'x-cg': '1' }; if (KEY) h['x-admin-key'] = KEY;
    if (body !== undefined && !(body instanceof Blob)) h['Content-Type'] = 'application/json';
    const r = await fetch('/api/admin/' + path, { method, headers: h, credentials: 'same-origin', body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body) });
    if (raw) { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
    return j;
  }
  const toastErr = (e) => C.toast(e.message || String(e));
  // The dashboard loads the site with its admin credentials so draft games (saved but not published) are included.
  const reloadSite = async () => { site = await (await fetch('/api/site', { headers: { 'x-cg': '1', ...(KEY ? { 'x-admin-key': KEY } : {}) }, credentials: 'same-origin' })).json(); };

  /* ---------- gate ---------- */
  async function boot() {
    try {
      ME = await A('whoami'); await reloadSite();
      if (ME.admin) overview = await A('overview'); else { overview = { tickets: { open: 0 }, apps: { n: 0 }, mail: { held: 0, failed: 0 } }; TABS.splice(0, TABS.length, ...TABS.filter(([k]) => ALLOWED_COLLAB.includes(k))); if (!TABS.some(([k]) => k === tab)) tab = 'releases'; }
      $('#gate').hidden = true; $('#app').hidden = false; $('#lock').hidden = !KEY; $('#exportBtn').hidden = !ME.admin; tabs(); show(tab);
    }
    catch (e) { if (e.status === 401) { KEY = ''; sessionStorage.removeItem('cg-admin'); $('#gate').hidden = false; $('#app').hidden = true; } else toastErr(e); }
  }
  $('#keyForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.currentTarget; KEY = f.elements.key.value.trim();
    if (!KEY) return C.setErrors(f, { key: 'Enter the admin key.' });
    try { await A('whoami'); sessionStorage.setItem('cg-admin', KEY); boot(); }
    catch { KEY = ''; C.setErrors(f, { key: 'That key was not accepted.' }); }
  });
  document.addEventListener('click', (e) => { const p = e.target.closest('[data-pw]'); if (p) { const i = $('input', p.parentElement); i.type = i.type === 'password' ? 'text' : 'password'; } });
  $('#lock').onclick = () => { sessionStorage.removeItem('cg-admin'); location.reload(); };
  $('#exportBtn').addEventListener('click', async (e) => { e.preventDefault(); try { download(await (await A('export', { raw: true })).blob(), 'chaos-content-backup.json'); } catch (err) { toastErr(err); } });
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  /* ---------- tabs ---------- */
  const TABS = [['overview', 'Overview'], ['analytics', 'Analytics'], ['tickets', 'Bugs & crashes'], ['inbox', 'Applications'], ['users', 'Players'], ['audience', 'Audience & email'], ['releases', 'Releases'], ['store', 'Game store'], ['media', 'Media & mirrors'], ['mail', 'AI mail'], ['community', 'Comments'], ['boards', 'Leaderboards'], ['beta', 'Beta'], ['roadmap', 'Roadmap'], ['ideas', 'Ideas'], ['team', 'Collaborators'], ['admins', 'Administrators'], ['support', 'Donations'], ['settings', 'Integrations'], ['content', 'Content']];
  function tabs() {
    const badge = { tickets: overview.tickets.open, inbox: overview.apps.n, audience: overview.mail.held + overview.mail.failed, community: overview.reported || 0, beta: overview.betaPending || 0 };
    $('#tabs').innerHTML = TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}">${l}${badge[k] ? ` <span class="n">${badge[k]}</span>` : ''}</button>`).join('');
    C.enhanceScrollers();
  }
  $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  async function show(k) {
    tab = TABS.some(([x]) => x === k) ? k : 'overview'; history.replaceState(null, '', '#' + tab);
    $$('#tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
    $(`#tabs [data-tab=${tab}]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('#view').innerHTML = '<p class="muted">Loading…</p>';
    try { await VIEWS[tab](); } catch (e) { $('#view').innerHTML = `<div class="msg msg--err">${esc(e.message)}</div>`; }
  }
  const gameName = (slug) => site.games.find((g) => g.slug === slug)?.title || slug;
  const gameOpts = (sel, all) => (all ? `<option value="">All games</option>` : '') + site.games.map((g) => `<option value="${esc(g.slug)}" ${g.slug === sel ? 'selected' : ''}>${esc(g.title)}</option>`).join('');
  const when = (d) => d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  /* ---------- views ---------- */
  const VIEWS = {
    async overview() {
      overview = await A('overview'); tabs();
      const o = overview; const m = o.mail;
      const stats = [['Players', o.users.n, `${o.users.week} new this week · ${o.users.verified} verified`], ['Downloads', o.downloadsAll ?? o.downloads7, `${C.fmtNum(o.downloads7)} in the last 7 days · ${C.fmtNum(o.downloadsToday ?? 0)} today · all games`],
        ['Open tickets', o.tickets.open, `${o.tickets.crashes} crash${o.tickets.crashes === 1 ? '' : 'es'}`], ['New applications', o.apps.n, 'Animators, riggers and more'],
        ['Newsletter', o.subscribers, 'Confirmed subscribers'], ['Email', m.configured ? 'On' : 'Off', m.configured ? `${m.sent} sent · ${m.queued} queued` : `${m.held} waiting for SMTP`]];
      $('#view').innerHTML = `<div class="ad-sec">
        ${m.configured ? '' : `<div class="msg msg--warn">Email sending is off. Set SMTP_HOST, SMTP_USER, SMTP_PASS and MAIL_FROM in your server environment. ${m.held} email${m.held === 1 ? ' is' : 's are'} held until then.</div>`}
        <div class="ad-grid">${stats.map(([l, v, s]) => `<div class="stat"><small>${l}</small><b>${typeof v === 'number' ? C.fmtNum(v) : v}</b><em>${s}</em></div>`).join('')}</div>
        <div class="two">
          <div class="item"><b>Games</b>${site.games.map((g) => `<div class="item__top"><span>${esc(g.title)} <span class="ver">${esc(C.verLabel(g.currentVersion))}</span></span><span>${C.statusPill(g)} <small>${C.fmtNum(g.downloads || 0)} download${g.downloads === 1 ? '' : 's'} · ${C.fmtNum(g.wishlists || 0)} wishlist${g.wishlists === 1 ? '' : 's'}</small></span></div>`).join('')}</div>
          <div class="item"><b>Quick actions</b><div class="filters">
            <button class="btn btn--ink btn--sm" data-go="releases">Publish a build</button><button class="btn btn--outline btn--sm" data-go="content">Write a devlog post</button>
            <button class="btn btn--outline btn--sm" data-go="tickets">Triage bugs</button><button class="btn btn--outline btn--sm" data-go="analytics">See downloads</button></div></div>
        </div></div>`;
    },

    async analytics() {
      const today = new Date().toISOString().slice(0, 10); const d30 = new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
      $('#view').innerHTML = `<div class="ad-sec">
        <form class="form ad-row card" id="anForm" style="padding:16px">
          <div class="field"><label for="anFrom">From</label><input type="date" id="anFrom" name="from" value="${d30}" max="${today}"></div>
          <div class="field"><label for="anTo">To</label><input type="date" id="anTo" name="to" value="${today}" max="${today}"></div>
          <div class="field"><label for="anGame">Game</label><select id="anGame" name="game">${gameOpts('', true)}</select></div>
          <div class="filters"><button type="button" class="chip" data-range="7">7 days</button><button type="button" class="chip" data-range="30">30 days</button><button type="button" class="chip" data-range="90">90 days</button></div>
          <div class="filters"><button class="btn btn--ink btn--sm" type="submit">Update</button><button type="button" class="btn btn--outline btn--sm" id="csv">Export CSV</button></div>
        </form>
        <div id="anOut"></div></div>`;
      const f = $('#anForm');
      const run = async () => {
        const p = new URLSearchParams(Object.fromEntries(new FormData(f))); if (!p.get('game')) p.delete('game');
        const a = await A('analytics?' + p); const sum = (r) => r.reduce((x, y) => x + y.n, 0);
        $('#anOut').innerHTML = `<div class="ad-sec">
          <div class="ad-grid">
            <div class="stat"><small>Downloads</small><b>${C.fmtNum(a.total)}</b><em>${a.from} → ${a.to}</em></div>
            <div class="stat"><small>Page views</small><b>${C.fmtNum(sum(a.views))}</b><em>All pages</em></div>
            <div class="stat"><small>Unique visitors</small><b>${C.fmtNum(sum(a.uniques))}</b><em>Daily, cookieless</em></div>
            <div class="stat"><small>Top platform</small><b style="font-size:1.3rem">${esc(C.PLATFORM[a.byPlatform[0]?.k]?.label || a.byPlatform[0]?.k || '—')}</b><em>${a.byPlatform[0] ? Math.round(a.byPlatform[0].n / a.total * 100) + '% of downloads' : ''}</em></div>
          </div>
          <div class="item"><b>Downloads per day</b>${lineChart(a.byDay, 'Downloads')}</div>
          <div class="item"><b>Visitors per day</b>${lineChart(a.uniques, 'Unique visitors', 'var(--cyan, #1fe3ff)')}</div>
          <div class="two">
            <div class="item"><b>By platform</b>${hbars(a.byPlatform, (k) => C.PLATFORM[k]?.label || k)}</div>
            <div class="item"><b>By game</b>${hbars(a.byGame, gameName)}</div>
            <div class="item"><b>Most wishlisted</b>${hbars(a.wishTop || [], gameName)}</div>
            <div class="item"><b>By country</b>${hbars(a.byCountry)}</div>
            <div class="item"><b>By version</b>${hbars(a.byVersion, (k) => { const [s, v] = k.split(' '); return `${gameName(s)} ${C.verLabel(v)}`; })}</div>
            <div class="item" style="grid-column:1/-1"><b>Top pages</b>${hbars(a.pages)}</div>
          </div></div>`;
        const inspectPoint = (point) => {
          if (!point) return;
          const wrap = point.closest('.chart-wrap');
          wrap.querySelectorAll('.chart-point.is-selected').forEach((n) => n.classList.remove('is-selected'));
          point.classList.add('is-selected');
          const detail = wrap.querySelector('.chart-detail');
          detail.innerHTML = `<span>Selected day</span><strong>${esc(point.dataset.day)} · ${C.fmtNum(point.dataset.value)}</strong><small>${esc(point.dataset.label)} recorded on this date</small>`;
        };
        const output = $('#anOut');
        output.onclick = (e) => inspectPoint(e.target.closest('.chart-point'));
        output.onkeydown = (e) => {
          const point = e.target.closest('.chart-point');
          if (point && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inspectPoint(point); }
        };
      };
      f.addEventListener('submit', (e) => { e.preventDefault(); run().catch(toastErr); });
      f.addEventListener('click', (e) => { const r = e.target.closest('[data-range]'); if (!r) return; f.elements.from.value = new Date(Date.now() - (r.dataset.range - 1) * 864e5).toISOString().slice(0, 10); f.elements.to.value = today; run().catch(toastErr); });
      $('#csv').onclick = async () => { const p = new URLSearchParams(Object.fromEntries(new FormData(f))); if (!p.get('game')) p.delete('game'); p.set('format', 'csv');
        try { download(await (await A('analytics?' + p, { raw: true })).blob(), `chaos-downloads-${p.get('from')}-to-${p.get('to')}.csv`); } catch (e) { toastErr(e); } };
      await run();
    },

    async tickets() {
      const rows = await A('tickets'); let k = 'open';
      const paint = () => {
        const list = rows.filter((t) => k === 'all' ? true : k === 'open' ? ['open', 'confirmed', 'in-progress'].includes(t.status) : t.kind === k);
        $('#tkList').innerHTML = list.map((t) => `<article class="item" data-id="${esc(t.id)}">
          <div class="item__top"><b>${esc(t.id)} · ${esc(t.title || '(no title)')}</b><span class="status status--${t.kind === 'crash' ? 'err' : 'warn'}">${t.kind}${t.severity ? ' · ' + esc(t.severity) : ''}</span></div>
          <small>${esc(gameName(t.game))} · ${esc(t.platform || '?')} ${esc(C.verLabel(t.version))} · ${esc(t.device || 'device not given')} · ${when(t.created_at)}${t.email ? ' · ' + esc(t.email) : ''}</small>
          <p>${esc(t.description || '')}</p>${t.steps ? `<p><b>Steps:</b> ${esc(t.steps)}</p>` : ''}${t.log ? `<pre>${esc(t.log)}</pre>` : ''}
          ${t.files?.length ? `<div class="thumbs">${t.files.map((f) => `<a href="#" data-att="${f.id}" data-mime="${esc(f.mime)}">${f.mime.startsWith('image/') ? `<img data-src="${f.id}" alt="${esc(f.name)}">` : `${icon('file')} ${esc(f.name)}`}</a>`).join('')}</div>` : ''}
          <div class="ad-row">
            <div class="field"><label>Status</label><select data-f="status">${['open', 'confirmed', 'in-progress', 'fixed', 'closed', 'wont-fix', 'duplicate'].map((s) => `<option ${s === t.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="field" style="flex:3 1 240px"><label>Public note (shown when the player tracks this ticket)</label><input data-f="public_note" value="${esc(t.public_note || '')}" maxlength="2000"></div>
          </div>
          <div class="ad-row"><label class="check" style="min-height:0;padding:0"><input type="checkbox" data-f="is_public" ${t.is_public ? 'checked' : ''}><span>Show in Known issues</span></label>
            ${t.email ? `<label class="check" style="min-height:0;padding:0"><input type="checkbox" data-f="notify"><span>Email the reporter</span></label>` : ''}
            <button class="btn btn--ink btn--sm" data-save>Save</button></div>
        </article>`).join('') || '<p class="muted">Nothing here. Nice.</p>';
        $$('#tkList img[data-src]').forEach(async (img) => { try { img.src = URL.createObjectURL(await (await A('attachments/' + img.dataset.src, { raw: true })).blob()); } catch { /* ignore */ } });
      };
      $('#view').innerHTML = `<div class="ad-sec"><div class="filters">${[['open', 'Needs attention'], ['bug', 'Bugs'], ['crash', 'Crashes'], ['all', 'Everything']].map(([v, l]) => `<button class="chip ${v === k ? 'is-on' : ''}" data-k="${v}" aria-pressed="${v === k}">${l}</button>`).join('')}</div><div id="tkList" class="ad-sec"></div></div>`;
      $('#view').onclick = async (e) => {
        const c = e.target.closest('[data-k]'); if (c) { k = c.dataset.k; $$('[data-k]').forEach((x) => { x.classList.toggle('is-on', x === c); x.setAttribute('aria-pressed', x === c); }); return paint(); }
        const a = e.target.closest('[data-att]'); if (a) { e.preventDefault(); const w = window.open(); try { const b = await (await A('attachments/' + a.dataset.att, { raw: true })).blob(); w.location = URL.createObjectURL(b); } catch (err) { w?.close(); toastErr(err); } return; }
        const s = e.target.closest('[data-save]'); if (!s) return;
        const art = s.closest('[data-id]'); const v = (f) => $(`[data-f=${f}]`, art);
        try { const r = await A('tickets/' + art.dataset.id, { method: 'PATCH', body: { status: v('status').value, public_note: v('public_note').value, is_public: v('is_public').checked, notify: Boolean(v('notify')?.checked) } });
          Object.assign(rows.find((t) => t.id === art.dataset.id), r.ticket); C.toast('Ticket saved' + (v('notify')?.checked ? ' and reporter emailed' : '')); }
        catch (err) { toastErr(err); }
      };
      paint();
    },

    async inbox() {
      let kind = 'application'; let rows = [];
      $('#view').innerHTML = `<div class="ad-sec"><div class="filters"><button class="chip is-on" data-kind="application" aria-pressed="true">Job applications</button><button class="chip" data-kind="message" aria-pressed="false">Messages</button></div><div id="ibList" class="ad-sec"></div></div>`;
      const DEFAULT_BRIEF = 'Create one original character concept for a fast, colourful mobile runner game: a full-body turnaround (front, side, back) or a short idle animation loop (2 to 4 seconds). Keep it playful and readable at small sizes. Use any tools you like. Do not use AI-generated images or copy existing characters.';
      const artTest = (r) => { const t = r.data?.artTest; return `<details class="item" style="background:var(--paper)"${t ? ' open' : ''}><summary style="cursor:pointer;font-weight:600">Art test ${t ? `· sent, due ${esc(t.dueAt)}${t.submission ? ' · <span class="status status--ok">received</span>' : ''}` : '· not sent'}</summary>
        ${t ? `<p class="fine" style="white-space:pre-wrap">${esc(t.brief)}</p>` : ''}
        <div class="ad-row"><div class="field" style="flex:3 1 260px"><label>Brief</label><textarea data-f="brief" rows="3">${esc(t?.brief || DEFAULT_BRIEF)}</textarea></div><div class="field" style="flex:0 1 90px"><label>Days</label><input data-f="days" type="number" min="1" max="30" value="${t?.days || 7}"></div><button class="btn btn--grad btn--sm" data-send-test>${t ? 'Resend' : 'Email the test'}</button></div>
        <div class="ad-row"><div class="field" style="flex:3 1 260px"><label>Submission link</label><input data-f="sub" placeholder="https://" value="${esc(t?.submission || '')}"></div><div class="field" style="flex:0 1 90px"><label>Score /10</label><input data-f="score" type="number" min="0" max="10" value="${t?.score ?? ''}"></div><button class="btn btn--outline btn--sm" data-save-sub>Save result</button></div></details>`; };
      const load = async () => { rows = await A('inbox?kind=' + kind); paint(); };
      const paint = () => {
        $('#ibList').innerHTML = rows.map((r) => { const d = r.data || {};
          const fields = Object.entries(d).filter(([k]) => !['name', 'email', 'message'].includes(k));
          return `<article class="item" data-id="${r.id}"><div class="item__top"><b>${esc(d.name || 'Unknown')} ${d.email ? `· <a href="mailto:${esc(d.email)}" style="text-decoration:underline">${esc(d.email)}</a>` : ''}</b><span class="status status--${r.status === 'new' ? 'warn' : 'muted'}">${esc(r.status)}</span></div>
            <small>${when(r.created_at)}</small>
            ${fields.map(([k, v]) => `<p><b>${esc(k)}:</b> ${/^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline">${esc(v)}</a>` : esc(String(v))}</p>`).join('')}
            ${d.message ? `<p>${esc(d.message)}</p>` : ''}
            ${kind === 'application' ? artTest(r) : ''}
            <div class="ad-row"><div class="field"><label>Status</label><select data-f="status">${(kind === 'application' ? ['new', 'reviewing', 'test task', 'test received', 'interview', 'hired', 'declined'] : ['new', 'replied', 'archived']).map((s) => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
              <div class="field" style="flex:3 1 240px"><label>Private note</label><input data-f="note" value="${esc(r.note || '')}"></div><button class="btn btn--ink btn--sm" data-save>Save</button></div></article>`; }).join('') || '<p class="muted">Nothing yet.</p>';
      };
      $('#view').onclick = async (e) => {
        const c = e.target.closest('[data-kind]'); if (c) { kind = c.dataset.kind; $$('[data-kind]').forEach((x) => { x.classList.toggle('is-on', x === c); x.setAttribute('aria-pressed', x === c); }); return load(); }
        const st = e.target.closest('[data-send-test]'); if (st) { const art = st.closest('[data-id]'); st.disabled = true;
          try { const r = await A(`applications/${art.dataset.id}/art-test`, { method: 'POST', body: { brief: $('[data-f=brief]', art).value, days: $('[data-f=days]', art).value } }); C.toast(r.mailEnabled ? `Art test emailed. Due ${r.dueAt}.` : 'Saved. Email will send once SMTP is set up.'); await load(); } catch (err) { toastErr(err); st.disabled = false; } return; }
        const sv = e.target.closest('[data-save-sub]'); if (sv) { const art = sv.closest('[data-id]');
          try { await A(`applications/${art.dataset.id}/submission`, { method: 'POST', body: { url: $('[data-f=sub]', art).value.trim(), score: $('[data-f=score]', art).value } }); C.toast('Result saved'); await load(); } catch (err) { toastErr(err); } return; }
        const s = e.target.closest('[data-save]'); if (!s) return; const art = s.closest('[data-id]');
        try { await A('inbox/' + art.dataset.id, { method: 'PATCH', body: { status: $('[data-f=status]', art).value, note: $('[data-f=note]', art).value } }); C.toast('Saved'); } catch (err) { toastErr(err); }
      };
      await load();
    },

    async users() {
      const rows = await A('users');
      const meId = ME?.user?.id;
      const renderRows = (list) => list.map((u) => `<tr class="player-row">
        <td class="player-identity"><span class="player-avatar">${esc((u.name || u.email || '?').slice(0,1).toUpperCase())}</span><span class="player-person"><b>${esc(u.name || 'Unnamed')}</b><small>${esc(u.email)}</small></span></td>
        <td><span class="player-verification ${u.email_verified_at ? 'is-verified' : 'is-pending'}"><i></i>${u.email_verified_at ? 'Verified' : 'Pending'}</span></td>
        <td class="player-number">${C.fmtNum(Number(u.wishlist || 0))}</td>
        <td><span class="player-date">${C.fmtDate(u.created_at)}</span></td>
        <td><span class="player-date">${u.last_login_at ? C.fmtDate(u.last_login_at) : 'No sign-in yet'}</span></td>
        <td><label class="player-role-wrap"><span class="sr-only">Account role</span><select class="player-role-select" data-uid="${esc(u.id)}" data-current-role="${esc(u.role)}" aria-label="Role for ${esc(u.name || u.email)}">${['player', 'admin'].map((r) => `<option value="${r}" ${r === u.role ? 'selected' : ''}>${r === 'admin' ? 'Administrator' : 'Player'}</option>`).join('')}</select></label></td>
        <td class="player-actions">${u.role === 'admin' ? '<span class="player-protected">Managed in Admins</span>' : u.id === meId ? '<span class="player-protected">Your account</span>' : '<button class="player-delete" type="button" data-delete-user="' + esc(u.id) + '">Delete account</button>'}</td>
      </tr>`).join('');
      $('#view').innerHTML = `<div class="ad-sec players-view">
        <section class="players-heading">
          <div><p class="eyebrow">Account management</p><h2>Players</h2><p class="muted">Search registered accounts, review activity and manage access.</p></div>
          <div class="players-total"><strong id="userCount">${rows.length}</strong><span>registered accounts</span></div>
        </section>
        <section class="players-panel">
          <div class="players-toolbar">
            <label class="players-search"><span>Search players</span><input id="userSearch" type="search" placeholder="Name or email address" autocomplete="off"></label>
            <p>Newest accounts first</p>
          </div>
          <div class="players-table-wrap"><table class="players-table"><thead><tr><th>Player</th><th>Email status</th><th>Wishlists</th><th>Joined</th><th>Last active</th><th>Access role</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody id="userRows">${renderRows(rows)}</tbody></table></div>
          <p class="players-empty" id="userEmpty" hidden>No players match your search.</p>
          <div class="players-mobile-hint">Swipe horizontally to view all account details.</div>
        </section>
        <p class="players-footnote">Deleting an account permanently removes its profile and associated account data, and signs it out of active sessions. Administrator accounts are managed separately.</p>
      </div>`;
      const search = $('#userSearch');
      search.oninput = () => {
        const q = search.value.trim().toLowerCase();
        const filtered = rows.filter((u) => `${u.name || ''} ${u.email || ''}`.toLowerCase().includes(q));
        $('#userRows').innerHTML = renderRows(filtered);
        $('#userCount').textContent = filtered.length;
        $('#userEmpty').hidden = filtered.length > 0;
      };
      $('#view').onchange = async (e) => {
        const select = e.target.closest('[data-uid]'); if (!select) return;
        const previous = select.dataset.currentRole;
        if (select.value === 'admin' && !(await C.confirm('Give this person full access to the studio dashboard?', 'Grant administrator access'))) { select.value = previous; return; }
        if (select.value !== 'admin' && previous === 'admin' && !(await C.confirm('Remove administrator access from this account?', 'Remove administrator access'))) { select.value = previous; return; }
        select.disabled = true;
        try {
          await A('users/' + encodeURIComponent(select.dataset.uid), { method: 'PATCH', body: { role: select.value } });
          select.dataset.currentRole = select.value; C.toast('Role updated');
          await VIEWS.users();
        } catch (err) { toastErr(err); select.value = previous; select.disabled = false; }
      };
      $('#view').onclick = async (e) => {
        const button = e.target.closest('[data-delete-user]'); if (!button) return;
        const user = rows.find((u) => u.id === button.dataset.deleteUser); if (!user) return;
        if (!(await C.confirm(`Delete the account for ${user.name || user.email}? A notice will be emailed to ${user.email}. This action cannot be undone.`, 'Delete player account', { confirmLabel: 'Delete account', danger: true }))) return;
        button.disabled = true;
        try {
          const result = await A('users/' + encodeURIComponent(user.id), { method: 'DELETE' });
          C.toast(result.noticeStatus === 'queued' ? 'Account deleted. Email notice queued.' : 'Account deleted. Email notice is held until SMTP is configured.');
          await VIEWS.users();
        } catch (err) { toastErr(err); button.disabled = false; }
      };
      C.enhanceScrollers();
    },

    async admins() {
      const rows = await A('admins');
      const meId = ME?.user?.id;
      $('#view').innerHTML = `<div class="ad-sec">
        <section class="admin-intro">
          <div><p class="eyebrow">Access control</p><h2>Administrator accounts</h2><p class="muted">Manage who has full control of the Chaos Games studio. Keep at least two trusted administrators so the site is not locked to one person.</p></div>
          <span class="admin-count">${rows.length} active ${rows.length === 1 ? 'administrator' : 'administrators'}</span>
        </section>
        <form class="admin-add form" id="adminAdd" novalidate>
          <div><b>Add an administrator</b><p class="fine">They must already have a Chaos Games account. Enter the same email address they use to sign in.</p></div>
          <div class="admin-add__fields"><div class="field"><label for="adminEmail">Account email</label><input id="adminEmail" name="email" type="email" autocomplete="email" placeholder="name@example.com" required><span class="err"></span></div><button class="btn btn--ink" type="submit">Grant admin access</button></div>
          <div class="msg" role="status"></div>
        </form>
        <section class="admin-list">
          <div class="admin-list__head"><div><b>Current administrators</b><p class="fine">Admin access gives full control over content, accounts and studio settings.</p></div></div>
          ${rows.length ? rows.map((u) => `<article class="admin-person">
            <div class="admin-person__identity"><span class="admin-avatar">${esc((u.name || '?').slice(0,1).toUpperCase())}</span><div><b>${esc(u.name)}</b><span>${esc(u.email)}</span></div></div>
            <div class="admin-person__meta"><span class="admin-status">Administrator</span><small>Added ${C.fmtDate(u.created_at)} · Last sign-in: ${u.last_login_at ? C.fmtDate(u.last_login_at) : 'Not yet'}</small></div>
            <div class="admin-person__action">${u.id === meId ? '<span class="fine">You</span>' : '<button class="btn btn--danger btn--sm" type="button" data-remove-admin="' + esc(u.id) + '">Delete account</button>'}</div>
          </article>`).join('') : '<p class="muted">No administrator accounts were found.</p>'}
        </section>
        <p class="admin-note">Safety rule: the last administrator cannot be deleted, and you cannot delete the account currently signed in. Add another administrator before removing an old one.</p>
      </div>`;
      $('#adminAdd').onsubmit = async (e) => {
        e.preventDefault(); const form = e.currentTarget; const email = form.elements.email.value.trim();
        if (!email) return C.setErrors(form, { email: 'Enter the account email address.' });
        const submit = form.querySelector('button[type=submit]'); submit.disabled = true;
        try { await A('admins', { method: 'POST', body: { email } }); C.toast('Administrator access granted'); await VIEWS.admins(); }
        catch (err) { C.setMsg(form, err.message, 'err'); }
        finally { submit.disabled = false; }
      };
      $('#view').querySelectorAll('[data-remove-admin]').forEach((button) => {
        button.onclick = async () => {
          if (!(await C.confirm('Permanently delete this administrator account? Their sign-in sessions and account data will also be removed.', 'Delete administrator', { confirmLabel: 'Delete account', danger: true }))) return;
          button.disabled = true;
          try { await A('admins/' + encodeURIComponent(button.dataset.removeAdmin), { method: 'DELETE' }); C.toast('Administrator account deleted'); await VIEWS.admins(); }
          catch (err) { toastErr(err); button.disabled = false; }
        };
      });
    },

    async audience() {
      const [aud, mail] = await Promise.all([A('audience'), A('mail')]);
      const reach = (slug) => { const w = aud.wishlists.find((x) => x.slug === slug); const a = aud.alerts.find((x) => x.slug === slug); return { wl: w?.n || 0, reachable: (w?.reachable || 0) + (a?.confirmed || 0) - (a?.notified || 0), alerts: a?.confirmed || 0 }; };
      const held = mail.items.filter((m) => m.status === 'held').length;
      $('#view').innerHTML = `<div class="ad-sec">
        <div class="item"><b>Launch alerts</b><p class="muted">When you set a game to <b>Released</b> in Content, these emails go out automatically. You can also send them by hand. Nobody is emailed twice for the same game.</p>
          ${site.games.map((g) => { const r = reach(g.slug); return `<div class="item__top" style="border-top:1px solid var(--line);padding-top:10px"><span><b>${esc(g.title)}</b> ${C.statusPill(g)}<br><small>${r.wl} wishlists · ${r.alerts} email alerts · ~${Math.max(0, r.reachable)} to notify</small></span>
            <button class="btn btn--outline btn--sm" data-launch="${esc(g.slug)}">${icon('mail')}Send launch email</button></div>`; }).join('')}</div>
        <div class="item"><div class="item__top"><b>Email outbox</b><span class="status status--${mail.configured ? 'ok' : 'warn'}">SMTP ${mail.configured ? 'connected' : 'not configured'}</span></div>
          <div class="ad-row"><div class="field"><label for="testTo">Send a test email</label><input id="testTo" type="email" placeholder="you@example.com" value="${esc(C.state.me?.email || '')}"></div><button class="btn btn--ink btn--sm" id="testBtn">Send test</button>
            ${held ? `<button class="btn btn--grad btn--sm" id="releaseBtn">Send ${held} held email${held === 1 ? '' : 's'}</button>` : ''}${mail.items.some((m) => m.status === 'failed') ? `<button class="btn btn--outline btn--sm" id="clearFailedBtn">Clear failed logs (${mail.items.filter((m) => m.status === 'failed').length})</button>` : ''}</div>
          ${held && !mail.configured ? `<p class="fine">Held launch and ticket emails will send once SMTP is configured. Account emails (verification, password reset) that waited too long are dropped. People can request new ones.</p>` : ''}
          <div class="admin-scroll" style="overflow-x:auto"><table class="tbl"><thead><tr><th>To</th><th>Subject</th><th>Type</th><th>Status</th><th>Created</th></tr></thead><tbody>
            ${mail.items.map((m) => `<tr><td>${esc(m.to_email)}</td><td>${esc(m.subject)}</td><td>${esc(m.kind)}</td><td><span class="status status--${{ sent: 'ok', failed: 'err', held: 'warn' }[m.status] || 'muted'}">${esc(m.status)}</span>${m.error ? `<small class="mail-error" style="display:block;max-width:280px;margin-top:5px;color:var(--muted);white-space:normal;overflow-wrap:anywhere">${esc(m.error)}</small>` : ''} </td><td>${when(m.created_at)}</td></tr>`).join('') || '<tr><td colspan="5">No emails yet.</td></tr>'}
          </tbody></table></div></div>
        <div class="item"><b>Newsletter subscribers (${aud.subscribers.filter((s) => s.confirmed_at && !s.unsubscribed_at).length} confirmed)</b>
          <div class="admin-scroll" style="overflow-x:auto;max-height:340px"><table class="tbl"><thead><tr><th>Email</th><th>Status</th><th>Since</th></tr></thead><tbody>
          ${aud.subscribers.map((s) => `<tr><td>${esc(s.email)}</td><td>${s.unsubscribed_at ? 'Unsubscribed' : s.confirmed_at ? 'Confirmed' : 'Pending'}</td><td>${C.fmtDate(s.created_at)}</td></tr>`).join('') || '<tr><td colspan="3">None yet.</td></tr>'}</tbody></table></div></div>
      </div>`;
      $('#view').onclick = async (e) => {
        const l = e.target.closest('[data-launch]');
        if (l) { if (!(await C.confirm(`Email everyone waiting for ${gameName(l.dataset.launch)} now?`, 'Send launch emails'))) return; try { const r = await A('launch/' + l.dataset.launch, { method: 'POST', body: {} }); C.toast(`${r.queued ?? 0} launch email${r.queued === 1 ? '' : 's'} queued`); VIEWS.audience(); } catch (err) { toastErr(err); } }
        if (e.target.closest('#testBtn')) { try { const r = await A('mail/test', { method: 'POST', body: { to: $('#testTo').value } }); C.toast(r.configured ? 'Test email sent' : 'Queued. SMTP isn’t configured, so it is held.'); VIEWS.audience(); } catch (err) { toastErr(err); } }
        if (e.target.closest('#releaseBtn')) { try { const r = await A('mail/release-held', { method: 'POST', body: {} }); C.toast(`${r.released} emails sending`); VIEWS.audience(); } catch (err) { toastErr(err); } }
        if (e.target.closest('#clearFailedBtn')) { if (!(await C.confirm('Delete all failed email log entries? Sent and queued emails will be kept.', 'Clear failed email logs', { confirmLabel: 'Clear logs', danger: true }))) return; try { const r = await A('mail/clear-failed', { method: 'POST', body: {} }); C.toast(`Deleted ${r.deleted} failed email log${r.deleted === 1 ? '' : 's'}`); VIEWS.audience(); } catch (err) { toastErr(err); } }
      };
    },

    async releases() {
      $('#view').innerHTML = `<div class="two">
        <form class="item form" id="upForm" novalidate><b>1 · Upload a build</b><p class="fine">The file is uploaded to Vercel Blob and checked automatically before it is published.</p>
          <div class="field"><label for="upGame">Game</label><select id="upGame" name="slug" required><option value="">Choose a game…</option>${gameOpts()}</select></div>
          <div class="row2"><div class="field"><label for="upPlat">Platform</label><select id="upPlat" name="platform">${Object.entries(C.PLATFORM).filter(([k]) => k !== 'web').map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></div>
          <div class="field"><label for="upVer">Version</label><input id="upVer" name="version" placeholder="Current game version" required data-req="Enter the version number."><span class="err"></span></div></div>
          <div class="field"><label for="upCh">Build access</label><select id="upCh" name="channel"><option value="stable">Free download · public</option><option value="paid">Game store · private build</option><option value="beta">Approved beta testers only</option></select><small class="fine">Private store builds are required before enabling a price for a game.</small></div>
          <label class="drop"><input type="file" id="upFile" name="file"><span id="upName">Choose the build file (.exe, .zip, .apk, .AppImage…)</span></label>
          <label class="drop drop--folder"><input type="file" id="upDir" webkitdirectory multiple><span id="upDirName">Or choose a whole game folder. It is zipped for you before upload.</span></label>
          <progress id="zipProg" max="100" value="0" hidden style="width:100%"></progress>
          <div id="apkInfo" class="gd-ok" hidden></div>
          <progress id="upProg" max="100" value="0" hidden style="width:100%"></progress>
          <button class="btn btn--ink" type="submit">${icon('download')}Upload build</button><div class="msg" role="status"></div></form>
        <form class="item form" id="relForm" novalidate><b>2 · Publish release notes</b><p class="fine">Adds an entry to the game's update history. Stable releases also become the current version.</p>
          <div class="field"><label for="rlGame">Game</label><select id="rlGame" name="slug" required><option value="">Choose a game…</option>${gameOpts()}</select></div>
          <div class="row2"><div class="field"><label for="rlVer">Version</label><input id="rlVer" name="version" placeholder="Current game version" required data-req="Enter the version number."><span class="err"></span></div>
          <div class="field"><label for="rlCh">Channel</label><select id="rlCh" name="channel"><option>stable</option><option>beta</option><option>hotfix</option><option>alpha</option></select></div></div>
          <div class="field"><label for="rlNotes">What changed (one per line) <button type="button" class="linkbtn" id="aiNotes" style="margin-left:6px">✨ Tidy with AI</button></label><textarea id="rlNotes" name="notes" required data-req="Add at least one change." placeholder="New runner animations&#10;Fixed a rare crash when pausing"></textarea><span class="err"></span></div>
          <button class="btn btn--grad" type="submit">Publish release</button><div class="msg" role="status"></div></form>
        <form class="item form" id="upolForm" novalidate><b>3 · Update policy</b><p class="fine">Tells installed copies of the game what to do when they check for updates. Raising the minimum version makes older copies show a required update screen. Leave it empty for optional updates only.</p>
          <div class="field"><label for="upGameSel">Game</label><select id="upGameSel" name="slug" required><option value="">Choose a game…</option>${gameOpts()}</select></div>
          <div id="upolBody" hidden>
            <p class="fine" id="upolInfo"></p>
            <div class="row2"><div class="field"><label for="upMin">Minimum supported version</label><input id="upMin" name="minVersion" placeholder="Empty means no forced update" maxlength="30"></div>
            <div class="field"><label for="upMinAnd">Android minimum (optional)</label><input id="upMinAnd" name="min_android" maxlength="30"></div></div>
            <div class="row2"><div class="field"><label for="upMinWin">Windows minimum (optional)</label><input id="upMinWin" name="min_windows" maxlength="30"></div>
            <div class="field"><label for="upMinLin">Linux minimum (optional)</label><input id="upMinLin" name="min_linux" maxlength="30"></div></div>
            <div class="field"><label for="upTitle">Update title (optional)</label><input id="upTitle" name="title" maxlength="80"></div>
            <div class="field"><label for="upMsg">Update message (optional)</label><textarea id="upMsg" name="message" rows="3" maxlength="600"></textarea></div>
            <label class="check"><input type="checkbox" name="mOn"><span>Maintenance mode: players see the message below and cannot start the game</span></label>
            <div class="field"><label for="upMaint">Maintenance message</label><input id="upMaint" name="mMsg" maxlength="300"></div>
            <button class="btn btn--ink" type="submit">Save update policy</button><div class="msg" role="status"></div>
          </div></form>
      </div>`;
      const currentVersion = (slug) => site.games.find((g) => g.slug === slug)?.currentVersion || '';
      const syncVersions = () => {
        const uploadVersion = currentVersion($('#upGame').value);
        const releaseVersion = currentVersion($('#rlGame').value);
        if (!$('#upVer').value.trim() || $('#upVer').dataset.auto === 'true') {
          $('#upVer').value = uploadVersion; $('#upVer').dataset.auto = 'true';
        }
        if (!$('#rlVer').value.trim() || $('#rlVer').dataset.auto === 'true') {
          $('#rlVer').value = releaseVersion; $('#rlVer').dataset.auto = 'true';
        }
      };
      $('#upVer').addEventListener('input', () => { $('#upVer').dataset.auto = 'false'; });
      $('#rlVer').addEventListener('input', () => { $('#rlVer').dataset.auto = 'false'; });
      $('#upGame').addEventListener('change', () => { $('#upVer').value = currentVersion($('#upGame').value); $('#upVer').dataset.auto = 'true'; });
      $('#rlGame').addEventListener('change', () => { $('#rlVer').value = currentVersion($('#rlGame').value); $('#rlVer').dataset.auto = 'true'; });
      syncVersions();
      // Static read of the APK's manifest in the browser; the file is never run.
      const readApkInto = async (f, box, form) => {
        try {
          const i = await window.ApkInfo.readApk(f);
          const rows = [['Package ID', i.packageId], ['Version name', i.versionName], ['Version code', i.versionCode], ['Min Android API', i.minSdk], ['Target API', i.targetSdk], ['Architectures', (i.architectures || []).join(', ')]].filter((r) => r[1] !== undefined && r[1] !== '' && r[1] !== null);
          const fnVer = window.GameDetails?.matchBuildFilename(f.name, site.games.map((g) => g.slug))?.version;
          const warn = fnVer && i.versionName && fnVer !== i.versionName ? `<p class="fine" style="color:#a15c00">The file name says ${esc(fnVer)} but the APK says ${esc(i.versionName)}. Check the version before uploading.</p>` : '';
          box.hidden = false;
          box.innerHTML = `<b>Read from the APK manifest</b><ul class="fine">${rows.map((r) => `<li>${esc(r[0])}: <b>${esc(r[1])}</b></li>`).join('')}</ul>${warn}<button type="button" class="btn btn--outline btn--sm" id="apkSave">Save these as the game's Android details</button>`;
          $('#apkSave').onclick = async () => {
            const slug = form.elements.slug.value;
            try { await A(`game-tools/${slug}/build-info`, { method: 'POST', body: { ...i, platform: 'android' } }); C.setMsg(form, 'Saved to the game\'s Android details (source: APK manifest). Requirements such as RAM and GPU are not in an APK and stay as they were.', 'ok'); }
            catch (err) { toastErr(err); }
          };
        } catch { box.hidden = false; box.innerHTML = '<span class="fine">Could not read this APK\'s manifest here. You can still upload it.</span>'; }
      };
      $('#upFile').onchange = (e) => {
        const f = e.target.files[0]; $('#upName').textContent = f ? `${f.name} · ${C.fmtSize(f.size)}` : 'Choose the build file';
        const form = $('#upForm'); const box = $('#apkInfo'); box.hidden = true; box.innerHTML = '';
        if (f && /\.apk$/i.test(f.name) && window.ApkInfo) readApkInto(f, box, form);
        if (!f || !window.GameDetails) return;
        // <slug>-<version>-android.apk, -windows.exe or -linux.x86_64 picks the game, platform and version for you
        const hit = window.GameDetails.matchBuildFilename(f.name, site.games.map((g) => g.slug));
        if (!hit) return C.setMsg(form, 'This file name does not follow slug-version-platform (for example skyline-rush-1.2.0-android.apk), so choose the game, platform and version yourself.', 'warn');
        if (hit.mismatch) return C.setMsg(form, hit.mismatch, 'err');
        if (!hit.slug || !site.games.some((g) => g.slug === hit.slug)) return C.setMsg(form, `The file name says ${hit.platform}, but no game matches it. Choose the game yourself.`, 'warn');
        form.elements.slug.value = hit.slug; form.elements.platform.value = hit.platform; form.elements.version.value = hit.version; form.elements.version.dataset.auto = 'false';
        C.setMsg(form, `Matched from the file name: ${site.games.find((g) => g.slug === hit.slug).title}, ${C.PLATFORM[hit.platform].label}, version ${hit.version}. Other platforms are not touched.`, 'ok');
      };
      let folderPick = null; // { files: [{ file, path }], root, bytes } once a folder has been chosen
      $('#upDir').addEventListener('change', (e) => {
        const f = $('#upForm');
        try {
          const picked = window.FolderZip.listFolder(e.target.files);
          if (!picked.files.length) { folderPick = null; return C.setMsg(f, 'That folder has no files in it.', 'err'); }
          folderPick = picked; $('#upFile').value = ''; $('#upName').textContent = 'Choose the build file (.exe, .zip, .apk, .AppImage…)';
          $('#upDirName').textContent = `${picked.root}: ${picked.files.length} files, ${C.fmtSize(picked.bytes)}${picked.skipped ? ` (${picked.skipped} system files left out)` : ''}`;
          C.setMsg(f, 'Folder ready. It is packed into one .zip when you press Upload build.', 'ok');
        } catch (err) { folderPick = null; C.setMsg(f, err.message, 'err'); }
      });
      $('#upFile').addEventListener('change', () => { if ($('#upFile').files[0]) { folderPick = null; $('#upDir').value = ''; $('#upDirName').textContent = 'Or choose a whole game folder. It is zipped for you before upload.'; } });
      $('#upForm').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.currentTarget; let file = $('#upFile').files[0];
        if (!f.elements.version.value.trim()) return C.setErrors(f, { version: 'Enter the version number.' });
        if (!file && !(folderPick && folderPick.files.length)) return C.setMsg(f, 'Choose a file or a game folder first.', 'err');
        if (!file) { // a folder: pack it into one zip named after the game, version and platform
          const zbar = $('#zipProg'); zbar.hidden = false; zbar.value = 0;
          try {
            C.setMsg(f, `Zipping ${folderPick.files.length} files…`);
            const blob = await window.FolderZip.zipFolder(folderPick.files, (r) => { zbar.value = Math.round(r * 100); });
            file = new File([blob], `${f.elements.slug.value}-${f.elements.version.value.trim()}-${f.elements.platform.value}.zip`, { type: 'application/zip' });
          } catch (err) { zbar.hidden = true; return C.setMsg(f, err.message || 'Could not zip that folder.', 'err'); }
          zbar.hidden = true;
        }
        const bar = $('#upProg'); bar.hidden = false; bar.value = 0;
        try {
          const slug = f.elements.slug.value;
          const platform = f.elements.platform.value;
          const version = f.elements.version.value.trim();
          const channel = f.elements.channel?.value || 'stable';
          const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
          const privateBuild = channel === 'paid';
          const pathname = `${privateBuild ? 'paid-game-builds' : 'game-builds'}/${slug}/${platform}/${version}/${safeName}`;
          const options = {
            handleUploadUrl: privateBuild ? '/api/blob/paid-upload' : '/api/blob/upload',
            clientPayload: JSON.stringify({ slug, platform, version, channel, filename: file.name, adminKey: KEY }),
            onUploadProgress: (progress) => { if (progress.total) bar.value = progress.percentage; },
          };
          const blob = privateBuild
            ? await (await import('https://esm.sh/@vercel/blob@2.4.0/client')).uploadPresigned(pathname, file, { ...options, access: 'private' })
            : await (await import('https://esm.sh/@vercel/blob@2.4.0/client')).upload(pathname, file, { ...options, access: 'public' });
          bar.hidden = true;
          C.setMsg(f, 'Uploaded to game storage. Updating the game record…');
          await reloadSite();
          C.setMsg(f, `Uploaded successfully: ${blob.pathname}`);
        } catch (err) {
          bar.hidden = true;
          C.setMsg(f, err.message || 'Upload failed. Check your connection.', 'err');
        }
      });
      $('#aiNotes').onclick = async (e) => {
        const f = $('#relForm'); const rough = f.elements.notes.value.trim(); if (!rough) return C.setMsg(f, 'Type your rough notes first, then tap Tidy with AI.', 'err');
        const b = e.currentTarget; b.disabled = true; b.textContent = 'Thinking…';
        try { const r = await A('ai/release-notes', { method: 'POST', body: { slug: f.elements.slug.value, version: f.elements.version.value || 'next', rough } }); f.elements.notes.value = r.notes.join('\n'); C.setMsg(f, `Cleaned up by ${r.model.split('/').pop()}. Edit anything you like, then publish.`); }
        catch (err) { C.setMsg(f, err.message, 'err'); } finally { b.disabled = false; b.textContent = '✨ Tidy with AI'; }
      };
      const upolFill = async () => {
        const f = $('#upolForm'); const slug = $('#upGameSel').value; $('#upolBody').hidden = !slug; if (!slug) return;
        try {
          const r = await A('update-policy?slug=' + encodeURIComponent(slug)); const u = r.update || {}; const per = u.minVersionByPlatform || {};
          f.elements.minVersion.value = u.minVersion || ''; f.elements.min_android.value = per.android || ''; f.elements.min_windows.value = per.windows || ''; f.elements.min_linux.value = per.linux || '';
          f.elements.title.value = u.title || ''; f.elements.message.value = u.message || ''; f.elements.mOn.checked = Boolean(u.maintenance?.on); f.elements.mMsg.value = u.maintenance?.message || '';
          $('#upolInfo').textContent = 'Latest: ' + (r.latest || 'not set') + '. Builds: ' + (Object.entries(r.builds).map(([p, b]) => p + ' ' + (b.status === 'available' ? b.version || 'uploaded' : b.status || 'none')).join(', ') || 'none') + '.';
        } catch (error) { C.setMsg(f, error.message, 'err'); }
      };
      $('#upGameSel').addEventListener('change', upolFill);
      $('#upolForm').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.currentTarget; const v = (n) => f.elements[n].value.trim();
        const update = { minVersion: v('minVersion'), minVersionByPlatform: { android: v('min_android'), windows: v('min_windows'), linux: v('min_linux') }, title: v('title'), message: v('message'), maintenance: { on: f.elements.mOn.checked, message: v('mMsg') } };
        try { await A('update-policy', { method: 'POST', body: { slug: v('slug'), update } }); C.setMsg(f, 'Update policy saved. Installed games pick it up on their next check.', 'ok'); }
        catch (error) { C.setMsg(f, error.message, 'err'); }
      });
      $('#relForm').addEventListener('submit', async (e) => {
        e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)); const errs = {};
        if (!d.version.trim()) errs.version = 'Enter the version number.'; if (!d.notes.trim()) errs.notes = 'Add at least one change.';
        if (Object.keys(errs).length) return C.setErrors(f, errs); C.setErrors(f, {});
        try { const r = await A('release', { method: 'POST', body: d }); const delivery = r.discord?.status === 'sent' ? ' Discord announcement delivered.' : r.discord?.status === 'failed' ? ` Release saved, but Discord failed: ${r.discord.error || 'check webhook settings'}.` : ''; C.setMsg(f, `${gameName(d.slug)} ${C.verLabel(d.version)} published.${delivery}`, r.discord?.status === 'failed' ? 'err' : ''); f.reset(); await reloadSite(); $('#rlVer').value = currentVersion($('#rlGame').value); $('#rlVer').dataset.auto = 'true'; $('#upVer').value = currentVersion($('#upGame').value); $('#upVer').dataset.auto = 'true'; } catch (err) { C.setMsg(f, err.message, 'err'); }
      });
    },

    async content() {
      let kind = 'games';
      const raw = await A('export'); const by = (k) => raw.filter((r) => r.kind === k).map((r) => r.data);
      const paint = () => {
        const tpl = {
          games: { slug: 'new-game', title: 'New game', tagline: '', description: '', status: 'announced', genre: [], palette: ['#0c0c11', '#7b5cff', '#ff2fd0'], currentVersion: 'TBA', releaseDate: 'TBA', engine: '', features: [], requirements: {}, builds: {}, versions: [], media: [], trailer: '', progress: { Design: 0, Art: 0, Code: 0 } },
          roles: { id: 'new-role', title: 'New role', type: 'Freelance', level: 'Mid', open: true, summary: '', skills: [], responsibilities: [], requirements: [], niceToHave: [] },
        };
        if (kind === 'posts') {
          const posts = by('post');
          $('#ctBody').innerHTML = `<div class="two"><form class="item form" id="postForm" novalidate><b>Write a devlog post</b>
              <div class="field"><label for="pTitle">Title</label><input id="pTitle" name="title" required data-req="Add a title." maxlength="160"><span class="err"></span></div>
              <div class="row2"><div class="field"><label for="pTag">Tag</label><input id="pTag" name="tag" placeholder="Update, Behind the scenes…"></div><div class="field"><label for="pGame">Game</label><select id="pGame" name="game"><option value="">Studio post</option>${gameOpts()}</select></div></div>
              <div class="row2"><div class="field"><label for="pDate">Date</label><input type="date" id="pDate" name="date" value="${new Date().toISOString().slice(0, 10)}"></div><div class="field"><label for="pAuthor">Author</label><input id="pAuthor" name="author" value="${esc(site.studio.founder)}"></div></div>
              <div class="field"><label for="pBody">Post (blank line = new paragraph)</label><textarea id="pBody" name="body" style="min-height:220px" required data-req="Write something."></textarea><span class="err"></span></div>
              <input type="hidden" name="id"><div class="filters"><button class="btn btn--grad" type="submit">Publish post</button><button class="btn btn--outline" type="reset">Clear</button></div><div class="msg" role="status"></div></form>
            <div class="item"><b>Published (${posts.length})</b>${posts.map((p) => `<div class="item__top" style="border-top:1px solid var(--line);padding-top:10px"><span><b>${esc(p.title)}</b><br><small>${C.fmtDate(p.date)} · ${esc(p.tag || '')}</small></span><span class="filters"><button class="btn btn--outline btn--sm" data-edit-post="${esc(p.id)}">Edit</button><button class="btn btn--outline btn--sm" data-del="post/${esc(p.id)}" aria-label="Delete ${esc(p.title)}">${icon('trash')}</button></span></div>`).join('')}</div></div>`;
          $('#postForm').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)); const errs = {};
            if (!d.title.trim()) errs.title = 'Add a title.'; if (!d.body.trim()) errs.body = 'Write something.'; if (Object.keys(errs).length) return C.setErrors(f, errs); C.setErrors(f, {});
            try { const r = await A('post', { method: 'POST', body: d }); if (r.discord?.status === 'failed') C.toast(`Post published, but Discord failed: ${r.discord.error || 'check webhook settings'}`); else if (r.discord?.status === 'sent') C.toast('Post published and Discord notified'); else C.toast('Post published'); refresh(); window.open('/devlog/' + (r.slug || r.id), '_blank'); } catch (err) { C.setMsg(f, err.message, 'err'); } });
          return;
        }
        if (kind === 'studio') {
          $('#ctBody').innerHTML = editor(by('studio')[0] || site.studio, 'Studio profile', 'Name, founder, bio, quote, facts, social links and contact emails.');
          return;
        }
        const list = kind === 'games' ? by('game') : by('role'); const idk = kind === 'games' ? 'slug' : 'id';
        $('#ctBody').innerHTML = `<div class="ad-row"><div class="field"><label for="ctPick">${kind === 'games' ? 'Game' : 'Role'}</label><select id="ctPick">${list.map((x) => `<option value="${esc(x[idk])}">${esc(x.title)}${kind === 'games' && x.published === false ? ' (draft)' : ''}</option>`).join('')}<option value="__new">+ New ${kind === 'games' ? 'game' : 'role'}</option></select></div>
          ${kind === 'games' ? '<span class="filters ad-row__state" id="gdState"></span>' : ''}
          <button class="btn btn--outline btn--sm" id="ctDel">${icon('trash')}Delete</button></div><div id="ctEd"></div>`;
        const pick = () => { const v = $('#ctPick').value; const obj = v === '__new' ? tpl[kind] : list.find((x) => x[idk] === v); $('#ctDel').hidden = v === '__new';
          const adv = kind === 'games' && window.AdminKit.gameForm;
          if (adv) $('#ctEd').innerHTML = '<div id="gfHost"></div><details class="item gd-adv"><summary><b>Advanced: edit all game data as JSON</b></summary><div id="gfJson"></div></details>';
          const target = adv ? $('#gfJson') : $('#ctEd');
          if (adv) window.AdminKit.gameForm($('#gfHost'), { game: v === '__new' ? null : obj, onSaved: async (slug) => { await refresh(); const pk = $('#ctPick'); if (pk && [...pk.options].some((o) => o.value === slug)) { pk.value = slug; pick(); } } });
          target.innerHTML = editor(obj, kind === 'games' ? 'Game data' : 'Role data', kind === 'games'
            ? 'status: announced · in-development · early-access · released. builds.<platform>.status: available · beta · coming-soon · planned. media: [{"type":"image","src":"https://…","caption":"…"}] or {"type":"video","src":"…","poster":"…"}. trailer: a YouTube link. Setting status to "released" emails everyone waiting.'
            : 'Use the switch above to open or close a role. You can also edit open in the JSON.');
          if (kind === 'roles' && v !== '__new') {
            const on = obj.open !== false;
            $('#ctEd').insertAdjacentHTML('afterbegin', `<div class="item role-switch"><label class="switch-row"><input type="checkbox" id="roleOpen" ${on ? 'checked' : ''}><b id="roleOpenLbl">${on ? 'Open: people can apply' : 'Closed: hidden from the apply form'}</b></label><p class="fine">Closing a role keeps it on the careers page as "Closed". Applications never close a role by themselves.</p></div>`);
            $('#roleOpen').onchange = async (ev) => { const box = ev.target; box.disabled = true;
              try { await A('role', { method: 'POST', body: { ...obj, open: box.checked } }); C.toast(box.checked ? 'Role opened' : 'Role closed'); await refresh(); const pk = $('#ctPick'); if (pk) { pk.value = v; pick(); } }
              catch (err) { box.checked = !box.checked; C.toast(err.message); } finally { box.disabled = false; } };
          } };
        let shown = $('#ctPick').value;
        $('#ctPick').onchange = () => {
          if (window.AdminKit.gdDirty?.() && !confirm('You have unsaved changes to this game. Leave without saving?')) { $('#ctPick').value = shown; return; }
          shown = $('#ctPick').value; pick();
        };
        pick();
      };
      const editor = (obj, title, help) => `<form class="item form" id="jsonForm" novalidate><b>${title}</b><p class="fine">${help}</p>
        ${title === 'Studio profile' ? `<div class="field"><label for="studioWhatsApp">WhatsApp channel URL</label><input id="studioWhatsApp" name="whatsapp" type="url" inputmode="url" placeholder="https://whatsapp.com/channel/…" value="${esc(obj.socials?.whatsapp || '')}"><small class="fine">Shown as a WhatsApp icon in the site footer when saved.</small></div>` : ''}
        <textarea class="json" name="json" spellcheck="false">${esc(JSON.stringify(obj, null, 2))}</textarea>
        <div class="filters"><button class="btn btn--grad" type="submit">Save</button><button class="btn btn--outline" type="button" id="fmt">Tidy JSON</button></div><div class="msg" role="status"></div></form>`;
      const refresh = async () => { raw.splice(0, raw.length, ...(await A('export'))); await reloadSite(); paint(); };
      $('#view').innerHTML = `<div class="ad-sec"><div class="filters">${[['games', 'Games'], ['roles', 'Job roles'], ['posts', 'Devlog'], ['studio', 'Studio']].map(([v, l]) => `<button class="chip ${v === kind ? 'is-on' : ''}" data-ct="${v}" aria-pressed="${v === kind}">${l}</button>`).join('')}</div><div id="ctBody"></div></div>`;
      $('#view').onclick = async (e) => {
        const c = e.target.closest('[data-ct]'); if (c) { kind = c.dataset.ct; $$('[data-ct]').forEach((x) => { x.classList.toggle('is-on', x === c); x.setAttribute('aria-pressed', x === c); }); return paint(); }
        if (e.target.closest('#fmt')) { const t = $('#jsonForm textarea'); try { t.value = JSON.stringify(JSON.parse(t.value), null, 2); } catch (err) { C.setMsg($('#jsonForm'), 'Not valid JSON: ' + err.message, 'err'); } }
        const ep = e.target.closest('[data-edit-post]'); if (ep) { const p = by('post').find((x) => x.id === ep.dataset.editPost); const f = $('#postForm'); ['title', 'tag', 'game', 'date', 'author', 'body', 'id'].forEach((k) => (f.elements[k].value = p[k] || '')); f.scrollIntoView({ behavior: 'smooth' }); }
        const d = e.target.closest('[data-del]') || (e.target.closest('#ctDel') && { dataset: { del: `${kind === 'games' ? 'game' : 'role'}/${$('#ctPick').value}` } });
        if (d) { if (!(await C.confirm((kind === 'games' && e.target.closest('#ctDel') ? 'Delete this game and everything about it (pictures, builds, wishlists, scores, comments, devlog posts)? Use “Checklist and tools” to see exactly what is removed. Games with purchases cannot be deleted. (Tip: “Backup content” first.)' : 'Delete this permanently? (Tip: “Backup content” first.)'), 'Delete item', { confirmLabel: 'Delete permanently', danger: true }))) return; try { await A(d.dataset.del, { method: 'DELETE' }); C.toast('Deleted'); refresh(); } catch (err) { toastErr(err); } }
      };
      $('#view').onsubmit = async (e) => {
        if (e.target.id !== 'jsonForm') return; e.preventDefault(); const f = e.target; let obj;
        try { obj = JSON.parse(f.elements.json.value); } catch (err) { return C.setMsg(f, 'Not valid JSON: ' + err.message, 'err'); }
        if (kind === 'studio') {
          const whatsapp = String(f.elements.whatsapp?.value || '').trim();
          if (whatsapp) {
            try {
              const parsed = new URL(whatsapp);
              if (parsed.protocol !== 'https:' || !/(^|\\.)whatsapp\\.com$|(^|\\.)wa\\.me$/i.test(parsed.hostname)) throw new Error();
            } catch { return C.setMsg(f, 'Use a valid HTTPS WhatsApp channel or invite link.', 'err'); }
          }
          obj.socials = obj.socials && typeof obj.socials === 'object' ? obj.socials : {};
          if (whatsapp) obj.socials.whatsapp = whatsapp; else delete obj.socials.whatsapp;
        }
        const ep = kind === 'games' ? 'game' : kind === 'roles' ? 'role' : 'studio';
        try { const r = await A(ep, { method: 'POST', body: obj }); C.toast(r.launch ? `Saved. ${r.launch.queued ?? 0} launch emails queued.` : 'Saved'); await refresh(); } catch (err) { C.setMsg(f, err.message, 'err'); }
      };
      paint();
    },
  };
  $('#view').addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) show(g.dataset.go); });

  /* ---------- tiny SVG charts ---------- */
  function lineChart(rows, label, color = 'var(--violet)') {
    if (!rows.length) return '<p class="muted">No data.</p>';
    const W = 760, H = 280, P = { l: 52, r: 18, t: 18, b: 42 };
    const peak = Math.max(0, ...rows.map((r) => Number(r.n) || 0));
    const step = peak <= 4 ? 1 : Math.pow(10, Math.floor(Math.log10(Math.max(1, peak)))) / 2;
    const ceiling = Math.max(step * 4, Math.ceil(peak / step) * step);
    const x = (i) => P.l + (rows.length === 1 ? (W - P.l - P.r) / 2 : i * (W - P.l - P.r) / (rows.length - 1));
    const y = (v) => H - P.b - (v / ceiling) * (H - P.t - P.b);
    const points = rows.map((r, i) => ({ x: x(i), y: y(Number(r.n) || 0), ...r }));
    const path = points.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
    const area = `${path} L ${points[points.length - 1].x} ${H - P.b} L ${points[0].x} ${H - P.b} Z`;
    const tickCount = 4, every = Math.max(1, Math.ceil(rows.length / 6));
    const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => Math.round(ceiling * i / tickCount));
    const xLabels = points.map((p, i) => i % every === 0 || i === points.length - 1
      ? `<text x="${p.x}" y="${H - 13}" text-anchor="middle">${esc(String(p.day).slice(5))}</text>` : '').join('');
    const nodes = points.map((p, i) => `<g class="chart-point" data-point="${i}" data-day="${esc(p.day)}" data-value="${Number(p.n) || 0}" data-label="${esc(label)}" tabindex="0" role="button" aria-label="${esc(p.day)}: ${C.fmtNum(p.n)} ${esc(label.toLowerCase())}">
      <line class="chart-guide" x1="${p.x}" x2="${p.x}" y1="${P.t}" y2="${H - P.b}"/>
      <circle class="chart-hit" cx="${p.x}" cy="${p.y}" r="13"/>
      <circle class="chart-dot" cx="${p.x}" cy="${p.y}" r="4.5"><title>${esc(p.day)}: ${C.fmtNum(p.n)} ${esc(label.toLowerCase())}</title></circle>
    </g>`).join('');
    return `<div class="chart-wrap">
      <p class="chart-hint">Tap or select any point to inspect that day's data.</p>
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="Interactive ${esc(label)} chart" preserveAspectRatio="xMidYMid meet">
        ${yTicks.map((v) => `<g><line class="chart-grid" x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/><text class="chart-y" x="${P.l - 10}" y="${y(v) + 4}" text-anchor="end">${C.fmtNum(v)}</text></g>`).join('')}
        <path d="${area}" fill="${color}" opacity=".10"/>
        <path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        ${nodes}${xLabels}
      </svg>
      <div class="chart-detail" aria-live="polite"><span>Selected day</span><strong>Choose a point on the graph</strong><small>Daily ${esc(label.toLowerCase())} will appear here.</small></div>
    </div>`;
  }
  function hbars(rows, fmt = (k) => k) {
    if (!rows.length) return '<p class="muted">No data in this range.</p>';
    const max = Math.max(...rows.map((r) => r.n));
    return `<div class="hbars">${rows.map((r) => `<div class="hbar"><span title="${esc(fmt(r.k))}">${esc(fmt(r.k))}</span><i style="--w:${(r.n / max * 100).toFixed(1)}%"></i><b>${C.fmtNum(r.n)}</b></div>`).join('')}</div>`;
  }

  C.ready.then(boot);
  window.AdminKit = { A, VIEWS, TABS, get site() { return site; }, get me() { return ME; }, get key() { return KEY; }, show, tabs, gameName, gameOpts, when, reloadSite, toastErr, download };
})();
