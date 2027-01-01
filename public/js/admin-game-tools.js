/* Studio dashboard: checklist, preview, update emails, saved versions and slug rename for one game ("Tools" tab),
 * plus the "Downloads & play" statistics view. */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  const K = window.AdminKit; const GD = window.GameDetails; if (!K || !GD) return;
  const { A, toastErr } = K;
  const TAB_NAME = { basics: 'Basics', page: 'Game page', platforms: 'Platforms', reqs: 'Requirements', media: 'Pictures', release: 'Release and testing' };

  K.gameTools = (host, { game, onSaved, goTab }) => {
    if (!game) { host.innerHTML = '<p class="fine">Save the game once, then the checklist, preview, update emails and saved versions appear here.</p>'; return { count: 0 }; }
    const live = game.published !== false; const items = GD.readiness(game);
    const blocks = items.filter((x) => x.level === 'block'); const warns = items.filter((x) => x.level === 'warn');
    const versions = (game.versions || []).filter((v) => v.version);
    host.innerHTML = `
      <div class="gd-tool gd-tool--wide"><h4>Before you publish</h4>
        ${items.length ? `<p class="fine">${blocks.length ? `${blocks.length} thing${blocks.length === 1 ? '' : 's'} must be fixed. ` : ''}${warns.length} suggestion${warns.length === 1 ? '' : 's'}. Missing facts are shown to players as “Not specified”, so none of these invent anything.</p>
          <ul class="gd-check">${items.map((x) => `<li class="gd-check__${x.level}"><span>${esc(x.text)}</span>${x.tab ? `<button type="button" class="btn btn--outline btn--sm" data-go="${x.tab}">Open ${esc(TAB_NAME[x.tab] || x.tab)}</button>` : ''}</li>`).join('')}</ul>`
          : '<p class="gd-ok">Everything on the checklist is filled in.</p>'}</div>
      <div class="gd-tool"><h4>Preview as a player</h4><p class="fine">Opens the page exactly as the public would see it, even while it is a draft. The link works for 30 minutes and anyone who has it can view the draft.</p>
        <div class="gd-tool__act"><button type="button" class="btn btn--outline" id="gtPreview">Open preview</button></div></div>
      <div class="gd-tool"><h4>Email players about an update</h4>
        ${!live ? '<p class="fine">Publish the game first. Updates are only emailed for public games.</p>' : !versions.length ? '<p class="fine">No release has been recorded yet.</p>' : `
        <p class="fine">Sends to people who own or wishlisted this game and allow update emails. Nobody gets the same version twice.</p>
        <div class="field"><label for="gtVer">Version</label><select id="gtVer">${versions.map((v) => `<option value="${esc(v.version)}">${esc(v.version)}${v.channel ? ' · ' + esc(v.channel) : ''}</option>`).join('')}</select></div>
        <div class="gd-tool__act"><span class="fine" id="gtAud">Counting…</span><button type="button" class="btn btn--ink" id="gtSend" disabled>Send update email</button></div>`}</div>
      <div class="gd-tool"><h4>Saved versions</h4>
        <p class="fine">The last 10 versions of these details are kept, so a wrong paste can be undone. Restoring does not change release history, builds or pictures.</p>
        <div id="gtHist" class="gd-hist"><span class="fine">Loading…</span></div></div>
      <div class="gd-tool"><h4>Change the slug</h4>
        <p class="fine">Moves this game and its wishlists, purchases, downloads and scores to the new slug. The old page address redirects. Current slug: <b>${esc(game.slug)}</b>.</p>
        <div class="field"><label for="gtSlug">New slug</label><input id="gtSlug" maxlength="60" placeholder="new-slug" autocomplete="off"></div>
        <div class="gd-tool__act"><button type="button" class="btn btn--outline" id="gtRename">Change slug</button></div></div>
      <div class="gd-tool gd-tool--wide gd-tool--danger"><h4>Delete this ${game.status === 'announced' || game.status === 'in-development' ? 'project' : 'game'}</h4>
        <p class="fine">Removes the game page, its pictures, builds, release history, wishlists, scores, comments, beta requests, download counts and its devlog posts, and takes it out of the sitemap and footer. Old links to it will show “not found”. This cannot be undone, so use Backup content first. To hide it without deleting, unpublish it.</p>
        <div id="gtDelPlan" class="fine">Checking what would be removed…</div>
        <div class="field"><label for="gtDelConfirm">Type <b>${esc(game.slug)}</b> to confirm</label><input id="gtDelConfirm" autocomplete="off" placeholder="${esc(game.slug)}"></div>
        <div class="gd-tool__act"><button type="button" class="btn btn--outline" id="gtDelete" disabled>${icon('trash')}Delete everything</button></div></div>`;

    $$('[data-go]', host).forEach((b) => (b.onclick = () => goTab(b.dataset.go)));
    $('#gtPreview', host).onclick = async () => {
      const w = window.open('', '_blank'); // opened first so the browser allows it
      try { const r = await A(`game-tools/${encodeURIComponent(game.slug)}/preview`, { method: 'POST', body: {} }); if (w) w.location.href = r.url; else location.href = r.url; }
      catch (e) { if (w) w.close(); toastErr(e); }
    };
    const ver = $('#gtVer', host);
    if (ver) {
      const audience = async () => {
        $('#gtSend', host).disabled = true; $('#gtAud', host).textContent = 'Counting…';
        try { const r = await A(`game-tools/${encodeURIComponent(game.slug)}/update-audience?version=${encodeURIComponent(ver.value)}`);
          $('#gtAud', host).textContent = r.recipients ? `${r.recipients} player${r.recipients === 1 ? '' : 's'} will get it${r.delivery ? '' : ' (email is not configured, so messages are held)'}.` : 'Nobody left to email for this version.';
          $('#gtSend', host).disabled = !r.recipients;
        } catch (e) { $('#gtAud', host).textContent = e.message; }
      };
      ver.onchange = audience; audience();
      $('#gtSend', host).onclick = async () => {
        if (!(await C.confirm(`Email players that ${game.title} ${ver.value} is out? This cannot be undone.`, 'Send update email', { confirmLabel: 'Send' }))) return;
        try { const r = await A(`game-tools/${encodeURIComponent(game.slug)}/notify-update`, { method: 'POST', body: { version: ver.value } }); C.toast(`${r.queued} email${r.queued === 1 ? '' : 's'} queued`); audience(); } catch (e) { toastErr(e); }
      };
    }
    A(`game-tools/${encodeURIComponent(game.slug)}/history`).then((r) => {
      $('#gtHist', host).innerHTML = r.history.length ? `<ul class="gd-hist__list">${r.history.map((h) => `<li><span><b>${esc(h.title || game.title)}</b> · ${h.version ? 'v' + esc(h.version) + ' · ' : ''}${esc(C.fmtDate ? C.fmtDate(h.at) : new Date(h.at).toLocaleString())}</span><button type="button" class="btn btn--outline btn--sm" data-restore="${esc(h.at)}">Restore</button></li>`).join('')}</ul>` : '<span class="fine">No earlier versions yet. One is saved each time you save changed details.</span>';
      $$('[data-restore]', host).forEach((b) => (b.onclick = async () => {
        if (!(await C.confirm('Put the game details back to this saved version? Your current details are kept as a saved version too.', 'Restore details', { confirmLabel: 'Restore' }))) return;
        try { await A(`game-tools/${encodeURIComponent(game.slug)}/restore`, { method: 'POST', body: { at: b.dataset.restore } }); C.toast('Details restored'); await onSaved(game.slug); } catch (e) { toastErr(e); }
      }));
    }).catch((e) => { $('#gtHist', host).textContent = e.message; });
    let blocked = false;
    A(`game-tools/${encodeURIComponent(game.slug)}/delete-plan`).then((r) => {
      const c = r.counts; blocked = r.sold > 0;
      $('#gtDelPlan', host).innerHTML = blocked
        ? `<b>This game cannot be deleted:</b> ${r.sold} purchase or grant record${r.sold === 1 ? '' : 's'} exist and payment records are kept. Unpublish it instead.`
        : `Would remove: ${c.wishlists} wishlist entr${c.wishlists === 1 ? 'y' : 'ies'}, ${c.downloads} download record${c.downloads === 1 ? '' : 's'}, ${c.scores} score${c.scores === 1 ? '' : 's'}, ${c.comments} comment${c.comments === 1 ? '' : 's'}, ${c.devlogPosts} devlog post${c.devlogPosts === 1 ? '' : 's'}, ${c.betaRequests} beta request${c.betaRequests === 1 ? '' : 's'} and ${r.files} uploaded file${r.files === 1 ? '' : 's'}.`;
      sync();
    }).catch((e) => { $('#gtDelPlan', host).textContent = e.message; });
    const sync = () => { $('#gtDelete', host).disabled = blocked || $('#gtDelConfirm', host).value.trim() !== game.slug; };
    $('#gtDelConfirm', host).oninput = sync;
    $('#gtDelete', host).onclick = async () => {
      if (!(await C.confirm(`Delete ${game.title} and everything about it? This cannot be undone.`, 'Delete permanently', { confirmLabel: 'Delete everything', danger: true }))) return;
      try {
        const r = await A(`game-tools/${encodeURIComponent(game.slug)}/delete`, { method: 'POST', body: { confirm: game.slug } });
        C.toast(r.filesLeft ? `Deleted. ${r.filesLeft} uploaded file(s) could not be removed from storage and need deleting there.` : 'Deleted');
        setTimeout(() => location.reload(), r.filesLeft ? 2500 : 700);
      } catch (e) { toastErr(e); }
    };
    $('#gtRename', host).onclick = async () => {
      const to = $('#gtSlug', host).value.trim().toLowerCase(); if (!to) return;
      if (!(await C.confirm(`Change the slug from “${game.slug}” to “${to}”? Everything attached to this game moves with it.`, 'Change slug', { confirmLabel: 'Change slug' }))) return;
      try { const r = await A(`game-tools/${encodeURIComponent(game.slug)}/rename`, { method: 'POST', body: { to } }); C.toast('Slug changed'); await onSaved(r.slug); } catch (e) { toastErr(e); }
    };
    return { count: blocks.length + warns.length };
  };

  /* ---------- Downloads & play statistics ---------- */
  K.VIEWS.gamestats = async () => {
    let days = 30;
    const paint = async () => {
      const d = await A(`game-tools/stats?days=${days}`);
      const total = d.daily.reduce((n, x) => n + x.downloads, 0); const max = Math.max(1, ...d.daily.map((x) => x.downloads));
      const titleOf = (slug) => K.gameName ? K.gameName(slug) : slug;
      const play = {}; d.play.forEach((r) => { const k = `${r.slug}|${r.version}|${r.platform}`; (play[k] = play[k] || { slug: r.slug, version: r.version, platform: r.platform, launch: 0, crash: 0, install: 0, check: 0, session: 0, playtime: 0 })[r.event] = r.n; });
      const dur = (s) => (!s ? 'Not specified' : s >= 3600 ? (s / 3600).toFixed(1) + ' h' : Math.max(1, Math.round(s / 60)) + ' min');
      const inst = (r) => (play[`${r.slug}|${r.version}|${r.platform}`]?.install || 0);
      const installs = Object.values(play).reduce((n, x) => n + x.install, 0);
      $('#view').innerHTML = `<div class="ad-sec"><div class="filters">${[7, 30, 90].map((n) => `<button class="chip ${n === days ? 'is-on' : ''}" data-days="${n}" aria-pressed="${n === days}">Last ${n} days</button>`).join('')}</div>
        <div class="gs-cards"><div class="stat"><small>Downloads started</small><b>${total.toLocaleString()}</b></div><div class="stat"><small>Builds downloaded</small><b>${d.perBuild.length}</b></div><div class="stat"><small>Confirmed on a device</small><b>${installs.toLocaleString()}</b><em>first launches reported by the game</em></div><div class="stat"><small>Play time reported</small><b>${dur(Object.values(play).reduce((n, x) => n + x.playtime, 0))}</b></div><div class="stat"><small>Reported launches</small><b>${Object.values(play).reduce((n, x) => n + x.launch, 0).toLocaleString()}</b></div></div>
        <h3>Downloads per day</h3>
        ${d.daily.length ? `<div class="gs-bars" role="img" aria-label="Downloads per day">${d.daily.map((x) => `<span title="${esc(x.day)}: ${x.downloads}" style="height:${Math.max(4, Math.round((x.downloads / max) * 100))}%"></span>`).join('')}</div><p class="fine">${esc(d.daily[0].day)} to ${esc(d.daily[d.daily.length - 1].day)}</p>` : '<p class="fine">No downloads in this period.</p>'}
        <h3>By game, platform and version</h3>
        ${d.perBuild.length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Game</th><th>Platform</th><th>Version</th><th>Downloads started</th><th>Confirmed on a device</th><th>Confirmed share</th><th>Last</th></tr></thead><tbody>${d.perBuild.map((r) => `<tr><td>${esc(titleOf(r.slug))}</td><td>${esc(r.platform)}</td><td>${esc(r.version || 'Not specified')}</td><td>${r.downloads}</td><td>${inst(r)}</td><td>${r.downloads ? Math.min(100, Math.round(100 * inst(r) / r.downloads)) + '%' : 'Not specified'}</td><td>${esc(r.last_day)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fine">Nothing to show yet.</p>'}
        <h3>Play counts reported by games</h3>
        ${Object.keys(play).length ? `<div class="hwrap"><table class="tbl"><thead><tr><th>Game</th><th>Version</th><th>Platform</th><th>Launches</th><th>Crashes</th><th>Crash share</th><th>Sessions</th><th>Play time</th><th>Avg session</th><th>Update checks</th></tr></thead><tbody>${Object.values(play).map((r) => `<tr><td>${esc(titleOf(r.slug))}</td><td>${esc(r.version)}</td><td>${esc(r.platform)}</td><td>${r.launch}</td><td>${r.crash}</td><td>${r.launch ? (100 * r.crash / r.launch).toFixed(1) + '%' : 'Not specified'}</td><td>${r.session}</td><td>${dur(r.playtime)}</td><td>${r.session ? dur(r.playtime / r.session) : 'Not specified'}</td><td>${r.check}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fine">No games are reporting yet.</p>'}
        <h3>Download health</h3>${healthHtml(d, titleOf)}
        <p class="fine">Download counts are recorded when a download starts. “Confirmed on a device” counts the first launch that the game itself reports after it is installed, so it proves the file arrived and ran, but it only covers builds that include the report and players who allow it, so the share is a minimum, not an exact rate. The file itself is served by storage, so the site cannot see whether it finished. Instead it counts links that were refused (build missing or still being verified) and answers from players to “Did the download work?”. Those answers are voluntary, so treat them as a sample, not a total. Play counts are anonymous totals per day and only arrive when a game sends them with the player’s consent. No player, device or IP address is stored. See the integration notes in <b>docs/GAME-BUILD-METADATA.md</b> for how a game reports them.</p></div>`;
      $$('[data-days]').forEach((b) => (b.onclick = () => { days = Number(b.dataset.days); paint(); }));
    };
    await paint();
  };
  const at = K.TABS.findIndex(([k]) => k === 'analytics');
  const healthHtml = (d, titleOf) => {
    const rows = {}; (d.health || []).forEach((r) => { const k = r.slug + '|' + r.platform; (rows[k] = rows[k] || { slug: r.slug, platform: r.platform, dl_refused: 0, dl_worked: 0, dl_problem: 0 })[r.event] = r.n; });
    const list = Object.values(rows); if (!list.length) return '<p class="fine">No refused downloads or player answers in this period.</p>';
    return `<div class="hwrap"><table class="tbl"><thead><tr><th>Game</th><th>Platform</th><th>Refused links</th><th>Players: worked</th><th>Players: problem</th><th>Problem share</th></tr></thead><tbody>${list.map((r) => { const a = r.dl_worked + r.dl_problem; return `<tr><td>${esc(titleOf(r.slug))}</td><td>${esc(r.platform)}</td><td>${r.dl_refused}</td><td>${r.dl_worked}</td><td>${r.dl_problem}</td><td>${a ? (100 * r.dl_problem / a).toFixed(0) + '%' : 'Not specified'}</td></tr>`; }).join('')}</tbody></table></div>`;
  };
  if (!K.TABS.some(([k]) => k === 'gamestats')) K.TABS.splice(at >= 0 ? at + 1 : 1, 0, ['gamestats', 'Downloads & play']);
})();
