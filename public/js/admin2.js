/* Studio dashboard, part 2: media, AI mail, community, leaderboards, beta, roadmap, collaborators, donations, integrations. */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  const K = window.AdminKit; if (!K) return;
  const { A, VIEWS, when, toastErr } = K; const V = $('#view');
  const site = () => K.site; const gname = (s) => K.gameName(s); const gopts = (sel, all) => K.gameOpts(sel, all);
  const mine = () => K.me?.collab;           // set for collaborators, null for admins
  const gamesFor = () => (mine() && !mine().games.includes('*') ? site().games.filter((g) => mine().games.includes(g.slug)) : site().games);
  const opts = (list, sel) => list.map((g) => `<option value="${esc(g.slug)}" ${g.slug === sel ? 'selected' : ''}>${esc(g.title)}</option>`).join('');
  const msg = (f, t, k) => C.setMsg(f, t, k);

  /* ---------------- media & mirrors ---------------- */
  VIEWS.media = async () => {
    const gl = gamesFor(); if (!gl.length) { V.innerHTML = '<p class="muted">You have no games assigned yet.</p>'; return; }
    let slug = gl[0].slug;
    const paint = async () => {
      await K.reloadSite(); const g = site().games.find((x) => x.slug === slug); const media = g?.media || [];
      V.innerHTML = `<div class="ad-sec"><div class="field" style="max-width:320px"><label for="mdGame">Game</label><select id="mdGame">${opts(gl, slug)}</select></div>
        <div class="two">
          <div class="item"><b>Screenshots &amp; videos</b>
            ${media.length ? `<div class="ad-sec">${media.map((m, i) => `<div class="ad-row" style="align-items:center"><span class="detect__ic">${icon(m.type === 'video' ? 'play' : 'image')}</span><div style="flex:1;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.caption || m.src)}</b><small>${esc(m.type)}</small></div><button class="btn btn--outline btn--sm" data-del="${i}">Remove</button></div>`).join('')}</div>` : '<p class="muted">Nothing added yet.</p>'}
            <form class="form" id="mdForm" novalidate style="border-top:1px solid var(--line);padding-top:14px"><b>Add media</b>
              <div class="row2"><div class="field"><label>Type</label><select name="type"><option value="image">Image / GIF</option><option value="video">Video file</option></select></div>
              <div class="field"><label>Caption</label><input name="caption" maxlength="140"></div></div>
              <div class="field"><label>Link (https://… or /assets/…)</label><input name="src" required data-req="Add a link to the file."><span class="err"></span><span class="hint">Host the file anywhere (GitHub, Cloudinary, Drive direct link) and paste the link.</span></div>
              <button class="btn btn--ink btn--sm" type="submit">Add</button><div class="msg" role="status"></div></form></div>
          <form class="item form" id="mrForm" novalidate><b>Download mirrors</b><p class="fine">Add a second place players can fetch the same file, such as a GitHub release. The SHA-256 stays the same.</p>
            <div class="row2"><div class="field"><label>Platform</label><select name="platform">${Object.entries(C.PLATFORM).filter(([k]) => k !== 'web').map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></div>
            <div class="field"><label>Name</label><input name="name" value="GitHub" maxlength="30"></div></div>
            <div class="field"><label>Link to the same file</label><input name="url" placeholder="https://github.com/…/releases/download/…"><span class="err"></span></div>
            <label class="check"><input type="checkbox" name="beta"><span>This is the beta build</span></label><label class="check"><input type="checkbox" name="remove"><span>Remove this mirror instead</span></label>
            <button class="btn btn--ink btn--sm" type="submit">Save mirror</button><div class="msg" role="status"></div>
            ${Object.entries(g?.builds || {}).map(([p, b]) => (b.mirrors || []).map((m) => `<small>${esc(C.PLATFORM[p]?.label || p)}: <a href="${esc(m.url)}" target="_blank" rel="noopener" style="text-decoration:underline">${esc(m.name)}</a></small>`).join('')).join('')}</form>
        </div></div>`;
      $('#mdGame').onchange = (e) => { slug = e.target.value; paint(); };
      $$('[data-del]').forEach((b) => (b.onclick = async () => { try { await A(`media?slug=${encodeURIComponent(slug)}&i=${b.dataset.del}`, { method: 'DELETE' }); paint(); } catch (e) { toastErr(e); } }));
      $('#mdForm').onsubmit = async (e) => { e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)); if (!d.src.trim()) return C.setErrors(f, { src: 'Add a link to the file.' });
        try { await A('media', { method: 'POST', body: { ...d, slug } }); paint(); } catch (err) { msg(f, err.message, 'err'); } };
      $('#mrForm').onsubmit = async (e) => { e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f));
        try { await A('mirror', { method: 'POST', body: { slug, platform: d.platform, name: d.name, url: d.url, beta: Boolean(d.beta), remove: Boolean(d.remove) } }); msg(f, 'Saved.'); paint(); } catch (err) { C.setErrors(f, err.message.includes('https') ? { url: err.message } : {}); msg(f, err.message, 'err'); } };
    };
    await paint();
  };

  /* ---------------- AI mail composer ---------------- */
  VIEWS.mail = async () => {
    const [aud, hist, st] = await Promise.all([A('audiences'), A('campaigns'), A('ai/status')]);
    let draft = null; let width = 420;
    const audOpts = [['newsletter', 'Newsletter subscribers & opted-in players'], ...aud.games.flatMap((g) => [[`wishlist:${g.slug}`, `Wishlisted ${g.title}`], [`beta:${g.slug}`, `${g.title} beta testers`]]), ['collaborators', 'Collaborators']];
    V.innerHTML = `<div class="ad-sec">
      ${st.configured ? '' : `<div class="msg msg--warn">${icon('info')}<span>AI isn't set up. Add <code>OPENROUTER_KEYS</code> to your server settings to draft with AI. You can still write the email by hand below.</span></div>`}
      <div class="two"><form class="item form" id="mlBrief" novalidate><b>1 · Tell the AI what to say</b>
        <div class="field"><label>Who is it for?</label><select name="audience" id="mlAud">${audOpts.map(([k, l]) => `<option value="${esc(k)}">${esc(l)} (${aud.counts[k] ?? 0})</option>`).join('')}</select></div>
        <div class="field"><label>Topic</label><input name="topic" placeholder="Skyline Rush 1.2 is out" maxlength="200"></div>
        <div class="field"><label>Rough notes <small class="muted">(facts only, the AI won't invent any)</small></label><textarea name="notes" rows="5" placeholder="- three new runner animations&#10;- fixed the pause crash&#10;- leaderboard opens Friday"></textarea></div>
        <div class="row2"><div class="field"><label>Tone</label><select name="tone"><option>excited but honest</option><option>calm and professional</option><option>funny and casual</option><option>short and direct</option></select></div>
        <div class="field"><label>Button link</label><input name="link" value="${esc(location.origin)}" placeholder="https://"></div></div>
        <button class="btn btn--grad" type="submit">✨ Draft with AI</button><div class="msg" role="status"></div></form>
      <form class="item form" id="mlEdit" novalidate><b>2 · Edit</b><p class="fine" id="mlModel">Draft with AI first, or fill this in yourself.</p>
        <div class="field"><label>Subject</label><input name="subject" maxlength="90"></div><div class="field"><label>Preview text</label><input name="preheader" maxlength="140"></div>
        <div class="field"><label>Opening paragraphs (blank line between)</label><textarea name="intro" rows="4"></textarea></div>
        <div class="field"><label>Highlights (one per line)</label><textarea name="bullets" rows="3"></textarea></div>
        <div class="row2"><div class="field"><label>Button text</label><input name="blabel" maxlength="32"></div><div class="field"><label>Button link</label><input name="burl"></div></div>
        <div class="field"><label>Closing paragraphs</label><textarea name="outro" rows="2"></textarea></div></form></div>
      <div class="item"><div class="item__top"><b>3 · Preview (how Gmail will show it)</b><div class="filters"><button class="chip is-on" data-w="420">Phone</button><button class="chip" data-w="680">Desktop</button></div></div>
        <div style="display:grid;place-items:center;background:var(--paper);border-radius:14px;padding:12px;overflow:hidden"><iframe id="mlFrame" title="Email preview" sandbox="" style="width:420px;max-width:100%;height:640px;border:0;background:#fff;border-radius:10px"></iframe></div></div>
      <section class="item mail-send-panel" aria-labelledby="mlSendHeading">
        <div class="mail-send-heading"><b id="mlSendHeading">4 · Send</b><span class="mail-send-caption">Review the preview before sending.</span></div>
        <div class="mail-send-test">
          <div class="field mail-send-test__field"><label for="mlTest">Send a test to</label><input id="mlTest" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(K.me?.user?.email || '')}"></div>
          <button class="btn btn--outline mail-send-test__button" id="mlTestBtn" type="button">Send test</button>
        </div>
        <div class="mail-send-broadcast">
          <div class="mail-send-audience">
            <span class="mail-send-eyebrow">Selected audience</span>
            <b id="mlTo"></b>
            <small>Only confirmed, subscribed recipients are included. Every marketing email includes an unsubscribe link.</small>
          </div>
          <button class="btn btn--grad mail-send-broadcast__button" id="mlSend" type="button">Send to everyone</button>
        </div>
        <div class="msg mail-send-message" id="mlMsg" role="status" aria-live="polite"></div>
      </section>
      <div class="item"><b>Sent so far</b>${hist.length ? `<table class="tbl"><tbody>${hist.map((h) => `<tr><td style="white-space:normal">${esc(h.subject)}</td><td>${esc(h.audience)}</td><td>${h.recipients}</td><td>${when(h.sent_at)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No campaigns yet.</p>'}</div></div>`;
    const fe = $('#mlEdit'); const fb = $('#mlBrief');
    const read = () => { const f = fe.elements; const lines = (v) => v.split(/\n+/).map((x) => x.trim()).filter(Boolean);
      return { subject: f.subject.value, preheader: f.preheader.value, intro: lines(f.intro.value), bullets: lines(f.bullets.value), button: { label: f.blabel.value, url: f.burl.value || location.origin }, outro: lines(f.outro.value) }; };
    const fill = (d) => { const f = fe.elements; f.subject.value = d.subject; f.preheader.value = d.preheader; f.intro.value = d.intro.join('\n\n'); f.bullets.value = d.bullets.join('\n'); f.blabel.value = d.button.label; f.burl.value = d.button.url; f.outro.value = d.outro.join('\n\n'); };
    let t; const preview = async () => { const p = read(); if (!p.intro.length) { $('#mlFrame').srcdoc = '<p style="font:14px system-ui;padding:24px;color:#777">Your email preview appears here.</p>'; return; }
      try { const r = await A('campaigns/preview', { method: 'POST', body: { payload: p } }); $('#mlFrame').srcdoc = r.html; } catch (e) { toastErr(e); } };
    fe.addEventListener('input', () => { clearTimeout(t); t = setTimeout(preview, 450); });
    const count = () => aud.counts[$('#mlAud').value] ?? 0; const paintTo = () => { $('#mlTo').textContent = `Will go to ${count()} ${count() === 1 ? 'person' : 'people'}`; $('#mlSend').disabled = !count(); };
    $('#mlAud').onchange = paintTo; paintTo();
    $$('[data-w]').forEach((b) => (b.onclick = () => { $$('[data-w]').forEach((x) => x.classList.toggle('is-on', x === b)); $('#mlFrame').style.width = b.dataset.w + 'px'; }));
    fb.onsubmit = async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(fb)); const btn = $('[type=submit]', fb); btn.disabled = true; btn.textContent = 'Writing…'; msg(fb, '');
      try { const label = audOpts.find(([k]) => k === d.audience)?.[1] || d.audience; const r = await A('ai/email', { method: 'POST', body: { ...d, audienceLabel: label } }); draft = r.draft; fill(draft); $('#mlModel').textContent = `Drafted by ${r.model}. Read it, fix anything, then send a test to yourself first.`; preview(); }
      catch (err) { msg(fb, err.message, 'err'); } finally { btn.disabled = false; btn.textContent = '✨ Draft with AI'; } };
    $('#mlTestBtn').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; try { const r = await A('campaigns/send', { method: 'POST', body: { payload: read(), test: $('#mlTest').value } }); C.setMsg($('#mlMsg').parentElement, '', 'ok'); $('#mlMsg').className = 'msg msg--ok'; $('#mlMsg').textContent = r.mailStatus === 'sent' ? 'SMTP accepted the test email. Check your inbox and spam folder.' : r.mailEnabled ? 'Test email could not be confirmed as sent. Check the outbox for its status.' : 'Test queued. Email sending isn’t set up yet, so it will go out once SMTP is configured.'; } catch (err) { $('#mlMsg').className = 'msg msg--err'; $('#mlMsg').textContent = err.message; } b.disabled = false; };
    $('#mlSend').onclick = async (e) => { const b = e.currentTarget; const n = count(); const p = read(); if (!p.subject.trim() || !p.intro.length) { $('#mlMsg').className = 'msg msg--err'; $('#mlMsg').textContent = 'Write the subject and opening first.'; return; }
      if (!(await C.confirm(`Send “${p.subject}” to ${n} ${n === 1 ? 'person' : 'people'}? This can’t be undone.`, 'Send campaign', { confirmLabel: 'Send campaign' }))) return; b.disabled = true;
      try {
        const r = await A('campaigns/send', { method: 'POST', body: { payload: p, audience: $('#mlAud').value, confirm: n } });
        if (!r.mailEnabled) {
          $('#mlMsg').className = 'msg msg--warn';
          $('#mlMsg').textContent = `Campaign #${r.campaign} is saved and queued for ${r.recipients} people. SMTP is not ready, so nothing has been sent yet.`;
          b.disabled = false; return;
        }
        $('#mlMsg').className = 'msg msg--ok';
        $('#mlMsg').textContent = `Campaign queued: 0 of ${r.recipients} accepted by SMTP. Sending in batches…`;
        let progress = { remaining: r.remaining, sentTotal: 0, failedTotal: 0, status: 'queued' };
        let rounds = 0;
        while (progress.remaining > 0 && progress.status !== 'failed' && rounds < 1000) {
          progress = await A(`campaigns/${r.campaign}/process`, { method: 'POST', body: {} });
          rounds++;
          $('#mlMsg').textContent = `Sending campaign #${r.campaign}: ${progress.sentTotal || 0} of ${r.recipients} accepted · ${progress.remaining || 0} remaining.`;
        }
        if (progress.remaining > 0 && progress.status !== 'failed') {
          $('#mlMsg').className = 'msg msg--warn';
          $('#mlMsg').textContent = `Campaign #${r.campaign} is still queued with ${progress.remaining} remaining. Keep this page open and retry processing.`;
          b.disabled = false; return;
        }
        if (progress.failedTotal > 0 || progress.status === 'failed') {
          $('#mlMsg').className = 'msg msg--err';
          $('#mlMsg').textContent = `Campaign finished with delivery errors: ${progress.sentTotal || 0} accepted by SMTP, ${progress.failedTotal || 0} failed. Check Audience & email → Outbox for the reasons.`;
        } else {
          $('#mlMsg').className = 'msg msg--ok';
          $('#mlMsg').textContent = `Campaign complete: SMTP accepted ${progress.sentTotal || r.recipients} of ${r.recipients} messages.`;
        }
        b.disabled = false;
        const refreshed = await A('campaigns');
        const row = refreshed.find(x => Number(x.id) === Number(r.campaign));
        if (row) $('#mlMsg').textContent += ` Campaign status: ${row.status}.`;
      } catch (err) {
        $('#mlMsg').className = 'msg msg--err'; $('#mlMsg').textContent = err.message; b.disabled = false;
      }
    };
    preview();
  };

  /* ---------------- comments ---------------- */
  VIEWS.community = async () => {
    let f = 'reported';
    const load = async () => {
      const rows = await A('comments?filter=' + f);
      V.innerHTML = `<div class="ad-sec"><div class="filters">${[['reported', 'Reported'], ['hidden', 'Hidden'], ['all', 'Latest']].map(([k, l]) => `<button class="chip ${f === k ? 'is-on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
        ${rows.map((r) => `<article class="item" data-id="${r.id}" data-u="${r.user_id}"><div class="item__top"><b>${esc(r.name)} <small>${esc(r.email)}</small></b><span>${r.reports ? `<span class="status status--warn">${r.reports} report${r.reports > 1 ? 's' : ''}</span> ` : ''}<span class="status status--${r.status === 'hidden' ? 'muted' : 'ok'}">${r.status}</span></span></div>
          <small>${esc(r.target)} · ${when(r.created_at)}${r.banned_at ? ' · <b>banned</b>' : ''}</small><p>${esc(r.body)}</p>
          <div class="filters"><button class="btn btn--outline btn--sm" data-act="${r.status === 'hidden' ? 'show' : 'hide'}">${r.status === 'hidden' ? 'Restore' : 'Hide'}</button><button class="btn btn--outline btn--sm" data-act="del">Delete</button>
          <button class="btn btn--outline btn--sm" data-act="${r.banned_at ? 'unban' : 'ban'}">${r.banned_at ? 'Unban user' : 'Ban user &amp; hide all'}</button></div></article>`).join('') || '<p class="muted">Nothing here. Quiet is good.</p>'}</div>`;
    };
    V.onclick = async (e) => {
      const c = e.target.closest('[data-f]'); if (c) { f = c.dataset.f; return load(); }
      const b = e.target.closest('[data-act]'); if (!b) return; const art = b.closest('[data-id]'); const id = art.dataset.id; const act = b.dataset.act;
      try {
        if (act === 'hide' || act === 'show') await A('comments/' + id, { method: 'PATCH', body: { status: act === 'hide' ? 'hidden' : 'visible' } });
        else if (act === 'del') { if (!(await C.confirm('Delete this comment forever?', 'Delete comment', { confirmLabel: 'Delete comment', danger: true }))) return; await A('comments/' + id, { method: 'DELETE' }); }
        else { if (act === 'ban' && !(await C.confirm('Ban this player from commenting and hide all their comments?', 'Ban player', { confirmLabel: 'Ban player', danger: true }))) return; await A(`users/${art.dataset.u}/ban`, { method: 'POST', body: { banned: act === 'ban', hideComments: act === 'ban' } }); }
        load();
      } catch (err) { toastErr(err); }
    };
    await load();
  };

  /* ---------------- leaderboards ---------------- */
  VIEWS.boards = async () => {
    let slug = site().games[0]?.slug; if (!slug) { V.innerHTML = '<p class="muted">No games yet.</p>'; return; }
    const load = async () => {
      const [rows, sec] = await Promise.all([A('scores?slug=' + encodeURIComponent(slug)), A('game-secret/' + encodeURIComponent(slug))]);
      V.innerHTML = `<div class="ad-sec"><div class="field" style="max-width:320px"><label>Game</label><select id="bdGame">${gopts(slug)}</select></div>
        <div class="item"><b>Leaderboard key</b><p class="fine">The game signs every score with this secret (HMAC-SHA256), so nobody can post fake scores from outside the game. Keep it out of public repos. Setup steps are in docs/GAME-INTEGRATION.md.</p>
          ${sec.secret ? `<div class="cmd"><pre id="secTxt" style="filter:blur(6px);cursor:pointer" title="Click to reveal">${esc(sec.secret)}</pre><button class="iconbtn on-dark" data-copy="${esc(sec.secret)}" data-copy-msg="Key copied" aria-label="Copy key">${icon('copy')}</button></div>` : '<p class="muted">No key yet, so leaderboards are off for this game.</p>'}
          <div class="filters"><button class="btn btn--ink btn--sm" id="bdMake">${sec.secret ? 'Rotate key (old builds stop posting)' : 'Turn on leaderboards'}</button></div></div>
        <div class="item"><b>Recent scores</b>${rows.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Name</th><th>Score</th><th>Board</th><th>Platform</th><th>When</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.hidden ? 'muted' : ''}"><td>${esc(r.name)}</td><td>${Number(r.score).toLocaleString()}</td><td>${esc(r.board)}</td><td>${esc(r.platform || '')}</td><td>${when(r.created_at)}</td><td><button class="btn btn--outline btn--sm" data-hide="${r.id}" data-to="${!r.hidden}">${r.hidden ? 'Show' : 'Hide'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No scores yet.</p>'}</div></div>`;
      $('#bdGame').onchange = (e) => { slug = e.target.value; load(); };
      $('#secTxt')?.addEventListener('click', (e) => (e.currentTarget.style.filter = ''));
      $('#bdMake').onclick = async () => { if (sec.secret && !(await C.confirm('Rotating the key stops scores from builds that still use the old one. Continue?', 'Rotate game key', { confirmLabel: 'Rotate key' }))) return; try { await A('game-secret/' + encodeURIComponent(slug), { method: 'POST', body: {} }); load(); } catch (e) { toastErr(e); } };
      $$('[data-hide]').forEach((b) => (b.onclick = async () => { try { await A('scores/' + b.dataset.hide, { method: 'PATCH', body: { hidden: b.dataset.to === 'true' } }); load(); } catch (e) { toastErr(e); } }));
      C.enhanceScrollers();
    };
    await load();
  };

  /* ---------------- beta ---------------- */
  VIEWS.beta = async () => {
    const d = await A('beta'); const pending = d.apps.filter((a) => a.status === 'pending').length;
    V.innerHTML = `<div class="ad-sec"><div class="item"><b>Beta access by game</b>${d.games.map((g) => `<label class="switch"><span><b>${esc(g.title)}</b><small>${Object.keys(g.builds).length ? `${Object.keys(g.builds).length} beta build(s) uploaded` : 'No beta build yet. Upload one in Releases → “Approved beta testers only”.'}</small></span><input type="checkbox" data-open="${esc(g.slug)}" ${g.betaOpen ? 'checked' : ''}></label>`).join('')}</div>
      <div class="item"><b>Applications ${pending ? `<span class="n" style="background:var(--mag);color:#fff;border-radius:10px;padding:1px 7px;font-size:.75rem">${pending} pending</span>` : ''}</b>
        ${d.apps.map((a) => `<div class="ad-row" style="align-items:center;border-top:1px solid var(--line);padding-top:10px"><div style="flex:1 1 260px;min-width:0"><b>${esc(a.name)}</b> <small>${esc(a.email)}</small><br><small>${esc(gname(a.slug))} · ${esc(C.PLATFORM[a.platform]?.label || a.platform)} · ${esc(a.device)}</small>${a.reason ? `<p style="margin:4px 0 0;font-size:.88rem">${esc(a.reason)}</p>` : ''}</div>
          <span class="status status--${a.status === 'approved' ? 'ok' : a.status === 'pending' ? 'warn' : 'muted'}">${a.status}</span>
          <div class="filters">${a.status !== 'approved' ? `<button class="btn btn--ink btn--sm" data-set="approved" data-id="${a.id}">Approve</button>` : ''}${a.status !== 'declined' ? `<button class="btn btn--outline btn--sm" data-set="declined" data-id="${a.id}">Decline</button>` : ''}</div></div>`).join('') || '<p class="muted">No applications yet.</p>'}</div></div>`;
    $$('[data-open]').forEach((i) => (i.onchange = async () => { try { await A('beta-open/' + i.dataset.open, { method: 'POST', body: { open: i.checked } }); C.toast(i.checked ? 'Beta applications open' : 'Beta applications closed'); } catch (e) { i.checked = !i.checked; toastErr(e); } }));
    $$('[data-set]').forEach((b) => (b.onclick = async () => { try { await A('beta/' + b.dataset.id, { method: 'PATCH', body: { status: b.dataset.set } }); K.show('beta'); } catch (e) { toastErr(e); } }));
  };

  /* ---------------- roadmap ---------------- */
  VIEWS.roadmap = async () => {
    const r = await C.api('roadmap'); const items = r.items; let edit = null;
    const form = (i = {}) => `<form class="item form" id="rmForm" novalidate><b>${i.id ? 'Edit item' : 'Add to the roadmap'}</b><input type="hidden" name="id" value="${esc(i.id || '')}">
      <div class="field"><label>Title</label><input name="title" value="${esc(i.title || '')}" maxlength="120" required data-req="Add a title."><span class="err"></span></div>
      <div class="field"><label>Short description</label><textarea name="description" rows="2" maxlength="600">${esc(i.description || '')}</textarea></div>
      <div class="row2"><div class="field"><label>Stage</label><select name="status">${[['idea', 'Idea (open to votes)'], ['planned', 'Planned'], ['in-progress', 'In progress'], ['done', 'Shipped']].map(([k, l]) => `<option value="${k}" ${i.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>Game</label><select name="game"><option value="">Whole studio</option>${gopts(i.game)}</select></div></div>
      <div class="filters"><button class="btn btn--ink btn--sm" type="submit">Save</button>${i.id ? '<button class="btn btn--outline btn--sm" type="button" id="rmCancel">Cancel</button>' : ''}</div><div class="msg" role="status"></div></form>`;
    const paint = () => {
      V.innerHTML = `<div class="two">${form(edit || {})}<div class="item"><b>Items &amp; votes</b>${items.map((i) => `<div class="ad-row" style="align-items:center;border-top:1px solid var(--line);padding-top:8px"><div style="flex:1;min-width:0"><b>${esc(i.title)}</b><br><small>${esc(i.status)}${i.game ? ' · ' + esc(gname(i.game)) : ''} · ${i.votes} vote${i.votes === 1 ? '' : 's'}</small></div>
        <button class="btn btn--outline btn--sm" data-e="${esc(i.id)}">Edit</button><button class="btn btn--outline btn--sm" data-d="${esc(i.id)}">Delete</button></div>`).join('') || '<p class="muted">Empty. Add the first one.</p>'}</div></div>`;
      $('#rmForm').onsubmit = async (e) => { e.preventDefault(); const f = e.currentTarget; const d = Object.fromEntries(new FormData(f)); if (!d.title.trim()) return C.setErrors(f, { title: 'Add a title.' });
        try { await A('roadmap', { method: 'POST', body: { ...d, id: d.id || undefined, sort: items.find((x) => x.id === d.id)?.sort } }); K.show('roadmap'); } catch (err) { msg(f, err.message, 'err'); } };
      $('#rmCancel')?.addEventListener('click', () => { edit = null; paint(); });
      $$('[data-e]').forEach((b) => (b.onclick = () => { edit = items.find((x) => x.id === b.dataset.e); paint(); scrollTo({ top: 0, behavior: 'smooth' }); }));
      $$('[data-d]').forEach((b) => (b.onclick = async () => { if (!(await C.confirm('Delete this roadmap item and its votes?', 'Delete roadmap item', { confirmLabel: 'Delete item', danger: true }))) return; try { await A('roadmap/' + b.dataset.d, { method: 'DELETE' }); K.show('roadmap'); } catch (e) { toastErr(e); } }));
    };
    paint();
  };

  /* ---------------- idea board ---------------- */
  VIEWS.ideas = async () => {
    const stages = [['pending', 'Waiting for you (hidden)'], ['open', 'Open for sparks'], ['review', 'Under review'], ['planned', 'Planned'], ['building', 'Building'], ['shipped', 'Shipped'], ['declined', 'Not this time']];
    const load = async () => {
      const d = await A('ideas');
      V.innerHTML = `<div class="ad-sec">${d.items.map((i) => `<form class="item form" data-idea="${i.id}" novalidate><div class="item__top"><b>${esc(i.title)}</b><span class="status status--${i.status === 'pending' ? 'warn' : 'muted'}">${esc(i.status)}</span></div>
        <small>${esc(i.name)} · ${esc(i.email)} · ${esc(i.kind)}${i.game ? ' · ' + esc(gname(i.game)) : ''} · ${i.sparks} spark${i.sparks === 1 ? '' : 's'} · ${when(i.created_at)}</small>
        <p>${esc(i.what)}</p><p class="fine"><b>Why:</b> ${esc(i.why)}</p>
        ${d.notes.filter((n) => String(n.idea_id) === String(i.id)).map((n) => `<div class="ad-row" style="align-items:center"><small style="flex:1;min-width:0"><b>${n.kind === 'boost' ? 'Make it better' : 'Possible snag'}</b> · ${esc(n.name)}: ${esc(n.body)}</small><button type="button" class="btn btn--outline btn--sm" data-note="${n.id}">Remove</button></div>`).join('')}
        <div class="field"><label>Stage</label><select name="status">${stages.map(([k, l]) => `<option value="${k}" ${i.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label>Studio note (shown publicly)</label><textarea name="studioNote" rows="2" maxlength="400">${esc(i.studio_note)}</textarea></div>
        <div class="filters"><button class="btn btn--ink btn--sm" type="submit">Save</button><button class="btn btn--outline btn--sm" type="button" data-remove="${i.id}">Delete</button></div></form>`).join('') || '<p class="muted">No ideas yet.</p>'}</div>`;
      $$('[data-idea]').forEach((f) => (f.onsubmit = async (e) => { e.preventDefault(); try { await A('ideas/' + f.dataset.idea, { method: 'PATCH', body: Object.fromEntries(new FormData(f)) }); C.toast('Idea saved'); load(); } catch (err) { toastErr(err); } }));
      $$('[data-remove]').forEach((b) => (b.onclick = async () => { if (!(await C.confirm('Delete this idea, its sparks and its notes?', 'Delete idea', { confirmLabel: 'Delete idea', danger: true }))) return; try { await A('ideas/' + b.dataset.remove, { method: 'DELETE' }); load(); } catch (e) { toastErr(e); } }));
      $$('[data-note]').forEach((b) => (b.onclick = async () => { try { await A('idea-notes/' + b.dataset.note, { method: 'DELETE' }); load(); } catch (e) { toastErr(e); } }));
    };
    await load();
  };

  /* ---------------- collaborators ---------------- */
  const PERMS = [['builds', 'Upload builds & release notes'], ['devlog', 'Write devlog posts'], ['media', 'Add screenshots & videos'], ['tickets', 'Triage bug reports']];
  VIEWS.team = async () => {
    const d = await A('collaborators');
    V.innerHTML = `<div class="ad-sec"><form class="item form" id="tmForm" novalidate><b>Invite a collaborator</b><p class="fine">They sign in with the invited email and only see the parts of the dashboard you allow, for the games you pick. No access to players, email or settings.</p>
      <div class="row2"><div class="field"><label>Email</label><input name="email" type="email" required data-req="Enter their email."><span class="err"></span></div><div class="field"><label>Title on the Team page</label><input name="title" placeholder="3D Character Animator" maxlength="60"></div></div>
      <div class="field"><span>Games</span><div class="filters">${site().games.map((g) => `<label class="chip"><input type="checkbox" name="games" value="${esc(g.slug)}" style="margin-right:6px">${esc(g.title)}</label>`).join('')}<label class="chip"><input type="checkbox" name="games" value="*" style="margin-right:6px">All games</label></div></div>
      <div class="field"><span>Permissions</span><div class="filters">${PERMS.map(([k, l]) => `<label class="chip"><input type="checkbox" name="perms" value="${k}" style="margin-right:6px">${l}</label>`).join('')}</div></div>
      <button class="btn btn--grad btn--sm" type="submit">Send invite</button><div class="msg" role="status"></div><div id="tmLink"></div></form>
      ${d.invites.length ? `<div class="item" id="tmInv"><div class="item__top"><b>Waiting to accept (${d.invites.length})</b><button class="btn btn--outline btn--sm" data-clear-inv>Clear all links</button></div>${d.invites.map((i) => `<div class="item__top" data-inv="${esc(i.id)}"><small>${esc(i.email)} · ${esc(i.title)} · expires ${when(i.expires_at)}</small><span class="filters"><button class="btn btn--outline btn--sm" data-resend>Send new link</button><button class="btn btn--outline btn--sm" data-revoke>Revoke</button></span></div>`).join('')}<div id="tmInvLink"></div></div>` : ''}
      <div class="item"><b>Collaborators</b>${d.collaborators.map((c) => `<div class="ad-sec" style="border-top:1px solid var(--line);padding-top:12px" data-u="${c.user_id}"><div class="item__top"><span style="display:flex;gap:10px;align-items:center">${C.avatar(c.avatar, c.name, 'avatar--md')}<span><b>${esc(c.name)}</b><br><small>${esc(c.email)} · last in ${when(c.last_login_at)}</small></span></span><button class="btn btn--outline btn--sm" data-rm>Remove access</button></div>
        <div class="row2"><div class="field"><label>Title</label><input data-k="title" value="${esc(c.title)}"></div><div class="field"><label>Games (comma separated slugs, or *)</label><input data-k="games" value="${esc(c.games.join(', '))}"></div></div>
        <div class="field"><span>Permissions</span><div class="filters">${PERMS.map(([k, l]) => `<label class="chip"><input type="checkbox" data-p="${k}" ${c.perms.includes(k) ? 'checked' : ''} style="margin-right:6px">${l}</label>`).join('')}</div></div>
        <div class="field"><label>Short bio for the Team page</label><textarea data-k="bio" rows="2" maxlength="600">${esc(c.bio)}</textarea></div>
        <div class="row2"><div class="field"><label>Website / portfolio link</label><input data-k="site" value="${esc(c.links?.website || '')}" placeholder="https://"></div><label class="switch"><span><b>Show on Team page</b></span><input type="checkbox" data-k="public" ${c.public ? 'checked' : ''}></label></div>
        <div><button class="btn btn--ink btn--sm" data-save>Save</button></div></div>`).join('') || '<p class="muted">Nobody yet.</p>'}</div></div>`;
    $('#tmForm').onsubmit = async (e) => { e.preventDefault(); const f = e.currentTarget; const fd = new FormData(f); const body = { email: fd.get('email'), title: fd.get('title'), games: fd.getAll('games'), perms: fd.getAll('perms') };
      if (!String(body.email).trim()) return C.setErrors(f, { email: 'Enter their email.' });
      if (!body.games.length || !body.perms.length) return msg(f, 'Pick at least one game and one permission.', 'err');
      try { const r = await A('collaborators/invite', { method: 'POST', body }); msg(f, r.mailStatus === 'sent' ? 'Invite emailed. You can also share this link yourself:' : r.mailEnabled ? 'The invite email is queued and has not been delivered yet. You can share this link yourself now:' : 'Email sending is not switched on, so nothing was emailed. Share this link yourself:'); $('#tmLink').innerHTML = `<div class="cmd"><pre>${esc(r.link)}</pre><button class="iconbtn on-dark" data-copy="${esc(r.link)}" data-copy-msg="Link copied" aria-label="Copy link">${icon('copy')}</button></div>`; } catch (err) { msg(f, err.message, 'err'); } };
    const showLink = (r, where) => { $(where).innerHTML = `<div class="cmd"><pre>${esc(r.link)}</pre><button class="iconbtn on-dark" data-copy="${esc(r.link)}" data-copy-msg="Link copied" aria-label="Copy link">${icon('copy')}</button></div><small class="fine">${r.mailStatus === 'sent' ? 'Emailed too.' : 'Not emailed. Share this link yourself.'} Earlier links no longer work.</small>`; };
    $$('[data-revoke]').forEach((b) => (b.onclick = async () => { const el = b.closest('[data-inv]'); try { await A('collaborators/invites/' + el.dataset.inv, { method: 'DELETE' }); C.toast('Link revoked'); K.show('team'); } catch (err) { toastErr(err); } }));
    $$('[data-resend]').forEach((b) => (b.onclick = async () => { const el = b.closest('[data-inv]'); b.disabled = true; try { const r = await A('collaborators/invites/' + el.dataset.inv + '/resend', { method: 'POST', body: {} }); showLink(r, '#tmInvLink'); C.toast('New link created'); } catch (err) { toastErr(err); } b.disabled = false; }));
    $$('[data-clear-inv]').forEach((b) => (b.onclick = async () => { if (!(await C.confirm('Delete every invite link that has not been accepted yet? People who still have an old link will not be able to use it. Accepted collaborators keep their access.', 'Clear sent links', { confirmLabel: 'Clear all links', danger: true }))) return; try { const r = await A('collaborators/invites/clear', { method: 'POST', body: {} }); C.toast(`${r.cleared} link${r.cleared === 1 ? '' : 's'} cleared`); K.show('team'); } catch (err) { toastErr(err); } }));
    $$('[data-save]').forEach((b) => (b.onclick = async () => { const el = b.closest('[data-u]'); const g = (k) => $(`[data-k=${k}]`, el);
      try { await A('collaborators/' + el.dataset.u, { method: 'PATCH', body: { title: g('title').value, games: g('games').value.split(',').map((x) => x.trim()).filter(Boolean), perms: $$('[data-p]', el).filter((x) => x.checked).map((x) => x.dataset.p), bio: g('bio').value, links: g('site').value ? { website: g('site').value } : {}, public: g('public').checked } }); C.toast('Saved'); } catch (err) { toastErr(err); } }));
    $$('[data-rm]').forEach((b) => (b.onclick = async () => { const el = b.closest('[data-u]'); if (!(await C.confirm('Remove this person’s collaborator access?', 'Remove collaborator', { confirmLabel: 'Remove access', danger: true }))) return; try { await A('collaborators/' + el.dataset.u, { method: 'DELETE' }); K.show('team'); } catch (err) { toastErr(err); } }));
  };

  /* ---------------- game store ---------------- */
  VIEWS.store = async () => {
    const data = await A('store'); let ledger = await A('store/ledger');
    let slug = site().games[0]?.slug || '';
    const money = (amount) => 'GH₵' + (Number(amount || 0) / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const stat = (label, value, note = '') => `<div class="stat"><small>${label}</small><b>${value}</b>${note ? `<em>${note}</em>` : ''}</div>`;
    const dot = (ok, label) => `<span class="status status--${ok ? 'ok' : 'warn'}">${ok ? 'Connected' : 'Needs setup'} · ${label}</span>`;
    const ledgerHtml = () => {
      const max = Math.max(1, ...ledger.daily.map((d) => d.revenue));
      const gl = site().games;
      return `<div class="two">
        <div class="item"><div class="item__top"><b>Sales by game</b><button class="btn btn--outline btn--sm" data-csv>Download CSV</button></div>
          ${ledger.perGame.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Game</th><th>Sales</th><th>Revenue</th><th>Refunds</th><th>With promo</th></tr></thead><tbody>${ledger.perGame.map((r) => `<tr><td>${esc(gname(r.slug))}</td><td>${r.sales}</td><td>${money(r.revenue)}</td><td>${r.refunds}</td><td>${r.promo_sales}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No sales yet.</p>'}
          <small class="fine">Last 30 days</small><div class="bars" role="img" aria-label="Revenue per day, last 30 days">${ledger.daily.map((d) => `<i title="${esc(d.day)}: ${money(d.revenue)}" style="height:${Math.max(6, Math.round(d.revenue / max * 100))}%"></i>`).join('') || '<span class="fine">Nothing to chart yet.</span>'}</div></div>
        <form class="item form" id="gpForm" novalidate><b>Promo codes</b><p class="fine">Percent-off codes buyers type at checkout. Stackable with a running sale.</p>
          <div class="row2"><div class="field"><label>Code</label><input name="code" maxlength="30" placeholder="LAUNCH20" style="text-transform:uppercase"></div><div class="field"><label>Percent off (5 to 90)</label><input name="percent" type="number" min="5" max="90" value="20"></div></div>
          <div class="row2"><div class="field"><label>Game</label><select name="slug"><option value="">Any paid game</option>${gl.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')}</select></div><div class="field"><label>Max uses (optional)</label><input name="maxUses" type="number" min="1"></div></div>
          <div class="field"><label>Expires (optional)</label><input name="expiresAt" type="datetime-local"></div>
          <div class="filters"><button class="btn btn--ink btn--sm" type="submit">Save code</button><span class="msg" id="gpMsg" role="status"></span></div>
          ${ledger.promos.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Code</th><th>Off</th><th>Used</th><th>Game</th><th></th></tr></thead><tbody>${ledger.promos.map((p) => `<tr><td><b>${esc(p.code)}</b>${p.active ? '' : ' <small>(off)</small>'}</td><td>${p.percent}%</td><td>${p.used}${p.max_uses ? ' / ' + p.max_uses : ''}</td><td>${p.slug ? esc(gname(p.slug)) : 'Any'}</td><td>${p.active ? `<button type="button" class="btn btn--outline btn--sm" data-promo-off="${esc(p.code)}">Turn off</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}</form>
      </div>
      <form class="item form" id="ggForm" novalidate><b>Gift a game</b><p class="fine">Give a player a game for free, for giveaways, testers or press. They need an account. Event winners with “full game access” are unlocked automatically.</p>
        <div class="row2"><div class="field"><label>Player email</label><input name="email" type="email" placeholder="player@example.com"></div><div class="field"><label>Game</label><select name="slug">${gl.map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')}</select></div></div>
        <div class="field"><label>Note (optional)</label><input name="note" maxlength="200" placeholder="Why this was gifted"></div>
        <div class="filters"><button class="btn btn--ink btn--sm" type="submit">Gift game</button><span class="msg" id="ggMsg" role="status"></span></div>
        ${ledger.grants.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Player</th><th>Game</th><th>Note</th><th>Since</th><th></th></tr></thead><tbody>${ledger.grants.map((x) => `<tr><td>${esc(x.name || x.email)}<small style="display:block">${esc(x.email)}</small></td><td>${esc(gname(x.slug))}</td><td>${esc(x.note || '')}</td><td>${when(x.created_at)}</td><td><button type="button" class="btn btn--outline btn--sm" data-grant-off="${x.id}">Remove</button></td></tr>`).join('')}</tbody></table></div>` : ''}</form>`;
    };
    const paint = () => {
      const game = site().games.find((g) => g.slug === slug) || site().games[0];
      if (!game) { V.innerHTML = '<p class="muted">Add a game before configuring the store.</p>'; return; }
      slug = game.slug;
      const st = game.store || {};
      const available = Object.values(game.builds || {}).filter((b) => b.status === 'available');
      V.innerHTML = `<div class="ad-sec">
        <div class="ad-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))">
          ${stat('Gross game sales', money(data.summary.revenue), 'Confirmed Paystack payments')}
          ${stat('Purchases', Number(data.summary.sales || 0).toLocaleString(), 'Successful checkouts')}
          ${stat('Buyers', Number(data.summary.buyers || 0).toLocaleString(), 'Accounts with a purchase')}
        </div>
        <div class="ad-row" style="gap:10px;flex-wrap:wrap;margin:6px 0 16px">${dot(data.paystackReady, data.paystackMode === 'test' ? 'Paystack (TEST keys, no real money)' : data.paystackMode === 'live' ? 'Paystack (live)' : 'Paystack')}${dot(data.privateBlobReady, 'Private game storage')}</div>
        <div class="two">
          <form class="item form" id="gsForm" novalidate>
            <b>Game pricing</b>
            <p class="fine">Each game has its own one-time price. Buyers keep access on their Chaos Games account; they do not subscribe.</p>
            <div class="field"><label for="gsGame">Game</label><select id="gsGame" name="slug">${site().games.map((g) => `<option value="${esc(g.slug)}" ${g.slug === slug ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
            <label class="switch"><span><b>Paid download</b><small>When enabled, the game requires a successful purchase before any stable build can be downloaded.</small></span><input type="checkbox" name="enabled" ${st.enabled ? 'checked' : ''}></label>
            <fieldset class="field" style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:.9rem;margin-bottom:6px">Charge for these builds</legend>
              <div class="ad-row" style="gap:14px;flex-wrap:wrap">${[['windows', 'Windows (PC)'], ['android', 'Android'], ['linux', 'Linux'], ['macos', 'macOS']].map(([k, l]) => {
                const has = game.builds?.[k]?.status === 'available'; const on = !st.paidPlatforms?.length || st.paidPlatforms.includes(k);
                return `<label class="check"><input type="checkbox" name="pp_${k}" ${on ? 'checked' : ''}><span>${l}${has ? ' <small>(' + (game.builds[k].access === 'private' ? 'private' : 'public file') + ')</small>' : ''}</span></label>`; }).join('')}</div>
              <small class="fine">Tick only what buyers must pay for. An unticked platform stays a free download, so you can sell the PC version and leave Android free. Ticked builds must be uploaded as <b>Game store · private build</b>.</small></fieldset>
            <div class="row2">
              <div class="field"><label for="gsPrice">Price (GH₵)</label><input id="gsPrice" name="price" type="number" min="1" max="50000" step="0.01" value="${Number(st.price || 0) || ''}" placeholder="e.g. 25.00"></div>
              <div class="field"><label for="gsCompare">Original price (optional)</label><input id="gsCompare" name="compareAt" type="number" min="0" max="50000" step="0.01" value="${Number(st.compareAt || 0) || ''}" placeholder="e.g. 35.00"></div>
            </div>
            <div class="row2">
              <div class="field"><label for="gsPct">Discount (%)</label><input id="gsPct" type="number" min="0" max="95" step="1" placeholder="e.g. 50"><small class="fine">Type a percentage and the sale price below fills itself in, or type a sale price and the percentage updates.</small></div>
              <div class="field"><label>What buyers pay</label><output id="gsCalc" class="gs-calc" aria-live="polite">Enter a price</output></div>
            </div>
            <div class="row2">
              <div class="field"><label for="gsSale">Sale price (GH₵, optional)</label><input id="gsSale" name="salePrice" type="number" min="1" max="50000" step="0.01" value="${Number(st.salePrice || 0) || ''}" placeholder="e.g. 15.00"><small class="fine">Overrides the price while the sale runs. Shown as a discount.</small></div>
              <div class="field"><label for="gsSaleEnd">Sale ends (optional)</label><input id="gsSaleEnd" name="saleEndsAt" type="datetime-local" value="${st.saleEndsAt ? new Date(Date.parse(st.saleEndsAt) - new Date(st.saleEndsAt).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''}"><small class="fine">Leave empty to keep the sale on until you remove it.</small></div>
            </div>
            <div class="field"><label for="gsSummary">Store description</label><textarea id="gsSummary" name="summary" rows="2" maxlength="220" placeholder="A short reason to pick up this game.">${esc(st.summary || '')}</textarea></div>
            <div class="field"><label for="gsFeatures">What buyers receive (one per line, up to 6)</label><textarea id="gsFeatures" name="features" rows="4" placeholder="Full game download&#10;Future stable updates&#10;All supported platforms">${esc((st.features || []).join('\n'))}</textarea></div>
            <p class="fine">Every purchase includes all future versions of the game. Owners are checked against their account and never asked to pay again.</p>
            <div class="filters"><button class="btn btn--ink" type="submit">Save store settings</button><span class="msg" id="gsMsg" role="status"></span></div>
            <small class="fine">${available.length} available stable build(s) detected. ${available.filter((b) => b.access === 'private').length} are in private storage.</small>
          </form>
          <div class="item">
            <b>Before switching paid downloads on</b>
            <p class="fine">Paid files must be private. Public Blob URLs and external mirrors can be shared outside checkout, so revoke them before selling a game.</p>
            <ol style="margin:0;padding-left:20px;font-size:.9rem">
              <li>Create a separate <b>Private</b> Blob store in this Vercel project's Storage section.</li>
              <li>Set its custom environment prefix to <code>PAID_BLOB</code> and add a read-write token.</li>
              <li>Enable signed upload callbacks and add that store's webhook public key as <code>PAID_BLOB_WEBHOOK_PUBLIC_KEY</code>.</li>
              <li>Delete external mirror files at their hosting providers; removing a mirror entry from this site alone does not revoke an old link.</li>
              <li>Upload each stable platform again using <b>Game store · private build</b> in Releases. Previous public Blob files are revoked and the site enforces a one-minute CDN-clearance period.</li>
              <li>Connect Paystack and only then enable the price here.</li>
            </ol>
            <p class="fine">Existing public builds remain free until you replace them with private store builds. Only the builds you tick under <b>Charge for these builds</b> must be private; the others stay public and free. Private builds can also be used for free downloads while the store toggle is off.</p>
          </div>
        </div>
        <div class="item">
          <div class="item__top"><b>Recent game purchases</b><span class="fine">Latest 100 transactions</span></div>
          ${data.rows.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>When</th><th>Buyer</th><th>Game</th><th>Amount</th><th>Status</th><th>Reference</th><th></th></tr></thead><tbody>
            ${data.rows.map((r) => `<tr><td>${when(r.paid_at || r.created_at)}</td><td>${esc(r.name || r.email)}<small style="display:block">${esc(r.email)}</small></td><td>${esc(gname(r.slug))}</td><td>${money(r.amount)}</td><td><span class="status status--${r.status === 'success' ? 'ok' : r.status === 'pending' || r.status === 'review' ? 'warn' : 'muted'}">${esc(r.status === 'review' ? 'review: wrong amount paid' : r.status)}</span></td><td>${esc(r.reference)}</td><td>${r.status === 'success' ? `<button class="btn btn--outline btn--sm" data-refund="${esc(r.reference)}">Refund</button>` : ''}</td></tr>`).join('')}
          </tbody></table></div>` : '<p class="muted">No game purchases yet. Successful payments will appear here.</p>'}
        </div>
        ${ledgerHtml()}
      </div>`;
      $('#gsGame').onchange = (e) => { slug = e.target.value; paint(); };
      const again = async () => { ledger = await A('store/ledger'); K.show('store'); };
      $('[data-csv]').onclick = async () => { try { const blob = await (await A('store/export.csv', { raw: true })).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'chaos-games-sales.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (err) { toastErr(err); } };
      $$('[data-refund]').forEach((b) => (b.onclick = async () => {
        const ok = await C.confirm('Refund this purchase through Paystack? The buyer loses access to the game.', 'Refund purchase', { confirmLabel: 'Refund', danger: true }); if (!ok) return;
        try { await A('store/refund/' + encodeURIComponent(b.dataset.refund), { method: 'POST', body: {} }); C.toast('Refunded'); K.show('store'); } catch (err) { toastErr(err); }
      }));
      $$('[data-promo-off]').forEach((b) => (b.onclick = async () => { try { await A('store/promos/' + encodeURIComponent(b.dataset.promoOff), { method: 'DELETE' }); again(); } catch (err) { toastErr(err); } }));
      $$('[data-grant-off]').forEach((b) => (b.onclick = async () => { if (!(await C.confirm('Remove this player’s gifted access?', 'Remove access', { confirmLabel: 'Remove', danger: true }))) return; try { await A('store/grants/' + b.dataset.grantOff, { method: 'DELETE' }); again(); } catch (err) { toastErr(err); } }));
      $('#gpForm').onsubmit = async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)); const m = $('#gpMsg'); m.className = 'msg'; m.textContent = 'Saving…';
        try { await A('store/promos', { method: 'POST', body: { ...d, expiresAt: d.expiresAt ? new Date(d.expiresAt).toISOString() : '' } }); C.toast('Promo code saved'); again(); } catch (err) { m.textContent = err.message; m.className = 'msg msg--err'; } };
      $('#ggForm').onsubmit = async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.currentTarget)); const m = $('#ggMsg'); m.className = 'msg'; m.textContent = 'Gifting…';
        try { await A('store/grant', { method: 'POST', body: d }); C.toast('Game gifted'); again(); } catch (err) { m.textContent = err.message; m.className = 'msg msg--err'; } };
      /* Live price calculator: price, discount % and sale price stay in step and show what a buyer will pay. */
      const gsF = $('#gsForm'); const gsMoney = (n) => 'GH₵' + n.toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const calc = (from) => {
        const price = Number(gsF.elements.price.value) || 0; const pctEl = $('#gsPct'); const saleEl = gsF.elements.salePrice; const out = $('#gsCalc');
        if (from === 'pct' && price > 0 && Number(pctEl.value) > 0) saleEl.value = (Math.round(price * (100 - Math.min(95, Number(pctEl.value))) ) / 100).toFixed(2);
        if (from === 'pct' && !(Number(pctEl.value) > 0)) saleEl.value = '';
        if (from === 'sale' && price > 0) pctEl.value = Number(saleEl.value) > 0 && Number(saleEl.value) < price ? Math.round((1 - Number(saleEl.value) / price) * 1000) / 10 : '';
        if (from === 'price' && Number(pctEl.value) > 0 && price > 0) saleEl.value = (Math.round(price * (100 - Math.min(95, Number(pctEl.value)))) / 100).toFixed(2);
        const sale = Number(saleEl.value) || 0;
        if (!(price > 0)) out.textContent = 'Enter a price';
        else if (sale > 0 && sale >= price) out.textContent = 'The sale price must be lower than the normal price.';
        else if (sale > 0) out.innerHTML = `<b>${gsMoney(sale)}</b> <small>${gsMoney(price)} − ${Math.round((1 - sale / price) * 1000) / 10}% · saves ${gsMoney(price - sale)}</small>`;
        else out.innerHTML = `<b>${gsMoney(price)}</b> <small>no discount</small>`;
      };
      gsF.elements.price.addEventListener('input', () => calc('price')); $('#gsPct').addEventListener('input', () => calc('pct')); gsF.elements.salePrice.addEventListener('input', () => calc('sale'));
      calc('sale');
      /* Promo codes: show the result of the percentage on the selected game's current price. */
      const gpF = $('#gpForm'); const gpCalc = document.createElement('output'); gpCalc.className = 'gs-calc'; gpCalc.setAttribute('aria-live', 'polite'); gpF.querySelector('.filters').before(gpCalc);
      const promoCalc = () => {
        const g = site().games.find((x) => x.slug === (gpF.elements.slug.value || slug)); const s = g?.store; const pct = Number(gpF.elements.percent.value) || 0;
        const list = Number(s?.price) || 0; const sale = Number(s?.salePrice) || 0; const live = sale > 0 && sale < list && (!s.saleEndsAt || Date.parse(s.saleEndsAt) > Date.now());
        const now = live ? sale : list;
        gpCalc.innerHTML = now > 0 && pct > 0 ? `<small>${esc(g.title)} now costs ${gsMoney(now)}. With this code: </small><b>${gsMoney(Math.max(1, Math.round(now * (100 - pct)) / 100))}</b> <small>(saves ${gsMoney(now - Math.max(1, Math.round(now * (100 - pct)) / 100))})</small>` : '<small>Pick a game with a price to see the amount after the code.</small>';
      };
      gpF.elements.percent.addEventListener('input', promoCalc); gpF.elements.slug.addEventListener('change', promoCalc); promoCalc();
      $('#gsForm').onsubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget; const d = Object.fromEntries(new FormData(form));
        const chosen = ['windows', 'android', 'linux', 'macos'].filter((k) => form.elements['pp_' + k].checked);
        if (form.elements.enabled.checked && !chosen.length) { const m0 = $('#gsMsg'); m0.textContent = 'Tick at least one build to charge for, or switch Paid download off.'; m0.className = 'msg msg--err'; return; }
        const payload = {
          enabled: form.elements.enabled.checked,
          paidPlatforms: chosen.length === 4 ? [] : chosen, // all four ticked means "everything, including builds added later"

          price: Number(d.price) || 0,
          compareAt: Number(d.compareAt) || null,
          salePrice: Number(d.salePrice) || null,
          saleEndsAt: d.saleEndsAt ? new Date(d.saleEndsAt).toISOString() : null,
          summary: d.summary || '',
          features: String(d.features || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 6),
          includesUpdates: true,
        };
        const message = $('#gsMsg'); message.textContent = 'Saving…'; message.className = 'msg';
        try {
          await A('store/' + encodeURIComponent(slug), { method: 'POST', body: payload });
          await K.reloadSite();
          C.toast('Store settings saved');
          K.show('store');
        } catch (err) { message.textContent = err.message; message.className = 'msg msg--err'; }
      };
    };
    paint();
  };

  /* ---------------- donations ---------------- */
  VIEWS.support = async () => {
    const d = await A('donations');
    V.innerHTML = `<div class="ad-sec">${d.ready ? '' : '<div class="msg msg--warn">Paystack isn’t connected. Add <code>PAYSTACK_SECRET_KEY</code> to your server settings, and set the webhook URL in your Paystack dashboard to <code>' + esc(location.origin) + '/api/paystack/webhook</code>.</div>'}
      <div class="ad-grid"><div class="stat"><small>Received</small><b>GH₵${d.total.toLocaleString()}</b><em>${d.count} payment${d.count === 1 ? '' : 's'}</em></div></div>
      <div class="item"><b>Payments</b>${d.rows.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>Amount</th><th>Via</th><th>Status</th><th>Reference</th></tr></thead><tbody>${d.rows.map((r) => `<tr><td>${when(r.paid_at || r.created_at)}</td><td>${esc(r.name || r.email)}</td><td>GH₵${(Number(r.amount) / 100).toFixed(2)}</td><td>${esc(r.channel || '')}</td><td>${esc(r.status)}</td><td>${esc(r.reference)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No payments yet.</p>'}</div></div>`;
    C.enhanceScrollers();
  };

  /* ---------------- integrations & settings ---------------- */
  VIEWS.settings = async () => {
    const [s, ai, who] = await Promise.all([A('settings'), A('ai/status'), A('whoami')]);
    const dot = (ok) => `<span class="status status--${ok ? 'ok' : 'warn'}">${ok ? 'Connected' : 'Not set up'}</span>`;
    V.innerHTML = `<div class="ad-sec"><div class="ad-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))">
        <div class="stat"><small>AI drafting (OpenRouter)</small>${dot(ai.configured)}<em>${ai.configured ? `${ai.keys} key(s) · ${ai.models.length} models` : 'Add OPENROUTER_KEYS'}</em></div>
        <div class="stat"><small>Payments (Paystack)</small>${dot(who.paystack)}<em>Mobile Money &amp; cards</em></div>
        <div class="stat"><small>Email (SMTP)</small>${dot(who.mail)}<em>Needed for codes &amp; news</em></div>
        <div class="stat"><small>Discord</small>${dot(s.discordSet)}<em>Releases, devlogs &amp; events</em></div></div>
      <form class="item form" id="stForm" novalidate><b>Discord announcements</b><p class="fine">Create a webhook in Discord: Server settings → Integrations → Webhooks → New webhook → Copy link. Paste it here.</p>
        <div class="field"><label>Webhook link</label><input name="discordWebhook" placeholder="${s.discordSet ? esc(s.discordWebhook) + ' (saved)' : 'https://discord.com/api/webhooks/…'}" autocomplete="off"><span class="hint">Leave empty to keep the saved one. Type “remove” to delete it.</span></div>
        ${[['release', 'New releases'], ['devlog', 'New devlog posts'], ['launch', 'Game launches'], ['event', 'Event registrations']].map(([k, l]) => `<label class="switch"><span><b>${l}</b></span><input type="checkbox" name="d_${k}" ${s.discord?.[k] !== false ? 'checked' : ''}></label>`).join('')}
        <b style="margin-top:8px">Website</b>
        <label class="switch"><span><b>“What’s new” popup for returning visitors</b><small>Shows the newest release from the last 30 days.</small></span><input type="checkbox" name="whatsNew" ${s.whatsNew !== false ? 'checked' : ''}></label>
        <div class="row2"><div class="field"><label>Support amounts (GH₵, comma separated)</label><input name="amounts" value="${esc((s.supportAmounts || []).join(', '))}"></div><div class="field"><label>Support goal (GH₵, 0 hides it)</label><input name="goal" type="number" min="0" value="${s.supportGoal || 0}"></div></div>
        <div class="filters"><button class="btn btn--ink" type="submit">Save</button><button class="btn btn--outline" type="button" id="dcTest">Send a test to Discord</button></div><div class="msg" role="status"></div></form>
      <div class="item"><b>AI models in rotation</b><p class="fine">Free models can be withdrawn or rate-limited. When one fails, the next is tried automatically and the failed one rests for 10 minutes. Change the list with <code>OPENROUTER_MODELS</code>.</p>
        <ol style="margin:0;padding-left:20px;font-size:.9rem">${ai.models.map((m) => `<li>${esc(m)}${ai.lastGood?.model === m ? ' <span class="status status--ok">last worked</span>' : ''}</li>`).join('')}</ol>
        ${ai.log.length ? `<details><summary class="linkbtn" style="cursor:pointer">Recent AI calls</summary><table class="tbl"><tbody>${ai.log.map((l) => `<tr><td>${when(l.at)}</td><td>${esc(l.model)}</td><td>${esc(l.result)}</td><td>${l.ms} ms</td></tr>`).join('')}</tbody></table></details>` : ''}</div></div>`;
    const f = $('#stForm');
    f.onsubmit = async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)); const body = { discord: { release: Boolean(d.d_release), devlog: Boolean(d.d_devlog), launch: Boolean(d.d_launch), event: Boolean(d.d_event) }, whatsNew: Boolean(d.whatsNew), supportAmounts: String(d.amounts).split(',').map((x) => Number(x.trim())).filter(Boolean), supportGoal: Number(d.goal) || 0 };
      if (String(d.discordWebhook).trim()) body.discordWebhook = d.discordWebhook.trim().toLowerCase() === 'remove' ? '' : d.discordWebhook.trim();
      try { await A('settings', { method: 'POST', body }); msg(f, 'Saved.'); K.show('settings'); } catch (err) { msg(f, err.message, 'err'); } };
    $('#dcTest').onclick = async () => { try { await A('discord/test', { method: 'POST', body: {} }); C.toast('Test sent. Check Discord.'); } catch (err) { toastErr(err); } };
  };
})();
