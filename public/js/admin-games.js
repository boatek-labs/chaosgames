/* Studio dashboard: the game details form, with "Paste game details" (Content > Games).
 * The pasted text is only ever read in the browser to fill this form. Saving sends the reviewed fields, never the pasted block. */
(() => {
  const C = window.Chaos; const { $, $$, esc } = C;
  const K = window.AdminKit; const GD = window.GameDetails; if (!K || !GD) return;
  const { A, toastErr } = K;

  const STATUS_LABEL = { 'in-development': 'In development', announced: 'Announced', 'early-access': 'Early access', released: 'Out now' };
  const PLAT_LABEL = { android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS', ios: 'iOS' };
  const PLACEHOLDER = '{\n  "schemaVersion": 1,\n  "title": "Game name",\n  "slug": "game-name",\n  "version": "1.0.0",\n  "status": "in-development",\n  "platforms": ["android"]\n}';

  const text = (v) => (v == null ? '' : String(v));
  const numOrNull = (v) => { const s = String(v ?? '').trim(); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? Math.trunc(n) : null; };
  const nul = (v) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s || null; };

  /** Blank values in pasted text keep what the game already has. Anything the paste does state wins. */
  const KV = new Set(['minimum', 'recommended', 'controls', 'requirements']);
  function overlay(base, over, key) {
    if (Array.isArray(over)) return over.length ? over : base;
    if (over && typeof over === 'object') {
      if (KV.has(key)) return Object.keys(over).length ? over : base;
      const out = { ...(base && typeof base === 'object' ? base : {}) };
      Object.keys(over).forEach((k) => { out[k] = overlay(base ? base[k] : undefined, over[k], k); });
      return out;
    }
    if (key === 'evidence') return over && over !== 'unknown' ? over : (base || 'unknown');
    if (key === 'schemaVersion') return over ?? base;
    return over === null || over === undefined ? (base === undefined ? null : base) : over;
  }

  // Each section lives in one tab pane (see PANES); all panes stay in the form so saving reads every field.
  const PANES = [['paste', 'Paste details'], ['basics', 'Basics'], ['page', 'Game page'], ['platforms', 'Platforms'], ['reqs', 'Requirements'], ['media', 'Pictures'], ['release', 'Release and testing'], ['tools', 'Tools']];
  const PANE_OF = { 'Basics': 'basics', 'Paste game details': 'paste', 'What players see on the game page': 'page', 'Platforms and builds': 'platforms', 'System requirements': 'reqs', 'Pictures and trailer': 'media', 'This version’s release notes': 'release', 'Testing': 'release', 'Checklist and tools': 'tools' };
  const sec = (title, hint, body) => `<fieldset class="gd-sec" data-pane="${PANE_OF[title]}"><legend>${title}</legend>${hint ? `<p class="fine">${hint}</p>` : ''}${body}</fieldset>`;
  const fld = (id, label, input, hint) => `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<small class="fine">${hint}</small>` : ''}</div>`;
  const inp = (id, ph = '', extra = '') => `<input id="${id}" name="${id}" placeholder="${esc(ph)}" autocomplete="off" ${extra}>`;
  const area = (id, ph = '', rows = 4) => `<textarea id="${id}" name="${id}" rows="${rows}" placeholder="${esc(ph)}"></textarea>`;

  function formHtml() {
    return `<form id="gdForm" class="form gd-form" novalidate>
      <fieldset class="gd-sec" data-pane="paste"><legend>Paste game details</legend>
        <p class="fine">Paste the details text from the game’s project (JSON as text). “Fill form” checks it and fills the other tabs. Nothing is saved until you review them and click Save. The pasted text itself is never stored.</p>
        <div class="gd-paste"><textarea id="gdPaste" class="json" spellcheck="false" rows="8" aria-label="Game details text" placeholder="${esc(PLACEHOLDER)}"></textarea>
          <div class="filters"><button class="btn btn--ink" type="button" id="gdFill">Fill form</button><button class="btn btn--outline" type="button" id="gdClear">Clear text</button><span class="gd-sp"></span><button class="btn btn--outline btn--sm" type="button" id="gdCopyJson">Copy example JSON</button><button class="btn btn--outline btn--sm" type="button" id="gdCopyPrompt">Copy prompt for the game project</button></div></div></fieldset>
      ${sec('Basics', '', `
        <div class="row2">${fld('gd_title', 'Title', inp('gd_title', 'Skyline Rush', 'maxlength="120"'))}${fld('gd_slug', 'Slug (unique game ID)', inp('gd_slug', 'skyline-rush', 'maxlength="60"'), '<span id="gd_slugNote"></span>')}</div>
        ${fld('gd_tagline', 'Tagline', inp('gd_tagline', 'One line that sells the game', 'maxlength="200"'))}
        ${fld('gd_description', 'Description (blank line = new paragraph)', area('gd_description', 'What the game is, in plain words', 6))}
        <div class="row2">${fld('gd_genre', 'Genre (comma separated)', inp('gd_genre', 'Runner, Arcade'))}${fld('gd_tags', 'Tags (comma separated)', inp('gd_tags', 'offline, singleplayer'))}</div>
        <div class="row2">${fld('gd_engine', 'Engine', `<select id="gd_engine" name="gd_engine"><option value="">Not specified</option><option>Godot</option><option>Unity</option><option>Other</option></select>`)}${fld('gd_engineVersion', 'Engine version', inp('gd_engineVersion', 'Only if known', 'maxlength="40"'))}</div>
        <div class="row2">${fld('gd_status', 'Status', `<select id="gd_status" name="gd_status"><option value="">Choose…</option>${GD.STATUSES.map((s) => `<option value="${s}">${STATUS_LABEL[s]}</option>`).join('')}</select>`)}
          ${fld('gd_version', 'Version', inp('gd_version', '1.0.0', 'maxlength="30"'), 'Saving a new version adds it to the update history. Earlier entries stay.')}</div>`)}
      ${sec('What players see on the game page', 'Leave a box empty if it is not established. The page then says “Not specified”.', `
        ${fld('gd_features', 'Features (one per line)', area('gd_features', 'Only features that exist in the build', 4))}
        ${fld('gd_controls', 'Controls (one per line, as Device: action)', area('gd_controls', 'Touch: Tap to jump\nKeyboard: Space to jump', 4))}
        ${fld('gd_installation', 'Installation steps (one per line)', area('gd_installation', 'Download the file\nOpen it and follow the prompts', 4))}
        ${fld('gd_knownIssues', 'Known issues (one per line)', area('gd_knownIssues', 'Leave empty if none are recorded', 4))}`)}
      ${sec('Platforms and builds', 'Details are saved separately for each platform. Uploading a build never overwrites another platform. Files are uploaded on the Releases tab and should be named <b>slug-version-android.apk</b>, <b>slug-version-windows.exe</b> or <b>slug-version-linux.x86_64</b>.', `
        <div class="gd-plats">${GD.KNOWN_PLATFORMS.map((p) => `<label class="chip-check"><input type="checkbox" name="gd_plat" value="${p}"><span>${PLAT_LABEL[p]}</span></label>`).join('')}</div>
        <div class="gd-build" data-plat="android"><b>Android</b><small class="fine" data-upload="android"></small>
          <div class="row2">${fld('gd_a_filename', 'Expected file name', inp('gd_a_filename', 'game-1.0.0-android.apk'))}${fld('gd_a_packageId', 'Package ID', inp('gd_a_packageId', 'com.studio.game'))}</div>
          <div class="row2">${fld('gd_a_versionCode', 'Version code', inp('gd_a_versionCode', '', 'inputmode="numeric"'))}${fld('gd_a_architectures', 'Architectures', inp('gd_a_architectures', 'arm64-v8a, armeabi-v7a'))}</div>
          <div class="row2">${fld('gd_a_minSdk', 'Minimum SDK', inp('gd_a_minSdk', '', 'inputmode="numeric"'))}${fld('gd_a_targetSdk', 'Target SDK', inp('gd_a_targetSdk', '', 'inputmode="numeric"'))}</div></div>
        ${['windows', 'linux'].map((p) => `<div class="gd-build" data-plat="${p}"><b>${PLAT_LABEL[p]}</b><small class="fine" data-upload="${p}"></small>
          <div class="row2">${fld(`gd_${p}_filename`, 'Expected file name', inp(`gd_${p}_filename`, p === 'windows' ? 'game-1.0.0-windows.exe' : 'game-1.0.0-linux.x86_64'))}${fld(`gd_${p}_architecture`, 'Architecture', inp(`gd_${p}_architecture`, 'x86_64'))}</div>
          ${fld(`gd_${p}_requirements`, `${PLAT_LABEL[p]}-specific requirements (one per line, as name: value)`, area(`gd_${p}_requirements`, 'Runtime: …', 3))}</div>`).join('')}`)}
      ${sec('System requirements', 'Only what is established. An unknown value stays unknown and is shown as “Not specified”.', `
        ${fld('gd_evidence', 'How reliable are these requirements?', `<select id="gd_evidence" name="gd_evidence">${GD.EVIDENCE.map((e) => `<option value="${e}">${GD.EVIDENCE_LABEL[e]}</option>`).join('')}</select>`, '<span id="gd_evidenceNote"></span>')}
        <div class="row2">${fld('gd_min', 'Minimum (one per line, as name: value)', area('gd_min', 'OS: Android 7.0\nRAM: 2 GB', 5))}${fld('gd_rec', 'Recommended (one per line)', area('gd_rec', '', 5))}</div>`)}
      ${sec('Pictures and trailer', 'Upload files or use https:// links. Files are stored in game storage and are never pasted into the details text.', '<div id="gdMedia" class="gdm"></div>')}
      ${sec('This version’s release notes', '', `
        <div class="row2">${fld('gd_relDate', 'Release date', '<input id="gd_relDate" name="gd_relDate" type="date">', 'Leave empty if the date is not set. The page then says “Date not specified”.')}
          ${fld('gd_channel', 'Release channel', `<select id="gd_channel" name="gd_channel"><option value="beta">Beta</option><option value="alpha">Alpha</option><option value="hotfix">Hotfix</option><option value="stable">Stable</option></select>`, 'Pick Stable only once you have confirmed the build is stable. A stable entry becomes the current version.')}</div>
        ${fld('gd_changes', 'What changed (one per line)', area('gd_changes', 'Only real changes', 4))}`)}
      ${sec('Testing', '', `
        <div class="gd-plats">${GD.DEVICES.map((p) => `<label class="chip-check"><input type="checkbox" name="gd_tested" value="${p}"><span>Tested on ${PLAT_LABEL[p]}</span></label>`).join('')}</div>
        ${fld('gd_testNotes', 'Testing notes (one per line)', area('gd_testNotes', 'Device, OS and date of each test', 3))}`)}
      ${sec('Checklist and tools', '', '<div id="gdTools" class="gd-tools"></div>')}
      <div class="gd-savebar"><button class="btn btn--ink" type="submit">Save game details</button><span class="fine">Saving does not publish the game.</span><div class="msg gd-msg" id="gdSaveMsg" role="status"></div></div>
    </form>`;
  }

  function mount(host, { game, onSaved }) {
    const hasSlot = !!$('#gdState');
    host.innerHTML = `<section class="item gd">
      ${hasSlot ? '' : '<div class="item__top"><b>Game details</b><span class="filters" id="gdState"></span></div>'}
      <div class="gd-result" id="gdResult" role="status" aria-live="polite"></div>
      ${formHtml()}</section>`;
    const f = $('#gdForm'); const g = (id) => $('#' + id, f);
    // Tabs: one pane at a time instead of one very long page.
    const nav = document.createElement('div'); nav.className = 'tabs gd-tabs'; nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Game details sections');
    nav.innerHTML = PANES.map(([k, label], i) => `<button type="button" role="tab" id="gdt_${k}" data-pane="${k}" aria-controls="gdp_${k}" aria-selected="false" tabindex="-1">${label}</button>`).join('');
    f.prepend(nav);
    PANES.forEach(([k]) => { const secs = $$(`.gd-sec[data-pane="${k}"]`, f); const pane = document.createElement('div'); pane.className = 'gd-pane'; pane.id = 'gdp_' + k; pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', 'gdt_' + k); secs[0].before(pane); secs.forEach((x) => pane.append(x)); });
    const showPane = (k, focus) => { $$('.gd-pane', f).forEach((p) => { p.hidden = p.id !== 'gdp_' + k; }); $$('[role=tab]', nav).forEach((b) => { const on = b.dataset.pane === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }); };
    nav.onclick = (e) => { const b = e.target.closest('[role=tab]'); if (b) showPane(b.dataset.pane); };
    nav.onkeydown = (e) => { const tabs = $$('[role=tab]', nav); const i = tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true'); const to = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1; if (to >= 0) { e.preventDefault(); showPane(tabs[to].dataset.pane, true); } };
    showPane(game ? 'basics' : 'paste');
    // dirty tracking: warn before leaving with unsaved changes
    let dirty = false; const markDirty = (e) => { if (e.target.closest('#gdTools, #gdMedia, #gdPaste')) return; dirty = true; };
    f.addEventListener('input', markDirty); f.addEventListener('change', markDirty);
    K.gdDirty = () => dirty && document.body.contains(f);
    if (!K.gdUnload) { K.gdUnload = true; window.addEventListener('beforeunload', (ev) => { if (K.gdDirty && K.gdDirty()) { ev.preventDefault(); ev.returnValue = ''; } }); }
    // tools tab (checklist, preview, update emails, saved versions, slug change)
    const tools = K.gameTools ? K.gameTools($('#gdTools'), { game, onSaved, goTab: (k) => showPane(k) }) : { count: 0 };
    if (tools.count) $('#gdt_tools').innerHTML = `Tools <span class="n">${tools.count}</span>`;
    const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); try { document.execCommand('copy'); } catch {} t.remove(); } C.toast(`${what} copied`); };
    $('#gdCopyJson').onclick = () => copy(GD.exampleText(), 'Example JSON');
    $('#gdCopyPrompt').onclick = () => copy(GD.promptText(), 'Prompt');
    const knownGame = (slug) => (K.site.games || []).find((x) => x.slug === slug);

    const upload = (p, slug) => {
      const b = knownGame(slug)?.builds?.[p]; const el = $(`[data-upload="${p}"]`, f); if (!el) return;
      el.textContent = b && b.status === 'available' ? `Uploaded: ${b.filename || 'file'}${b.version ? ' · v' + b.version : ''}${b.access === 'private' ? ' · private store build' : ''}` : 'No file uploaded yet.';
    };
    const slugNote = () => {
      const s = g('gd_slug').value.trim().toLowerCase(); const el = $('#gd_slugNote', f); if (!s) { el.textContent = ''; return; }
      const ex = knownGame(s);
      el.textContent = ex ? `Saving updates “${ex.title}”${ex.published === false ? ' (draft)' : ''} and keeps its release history.` : 'No game has this slug yet. Saving creates a new draft.';
      GD.DEVICES.forEach((p) => upload(p, s));
    };
    const evNote = () => { $('#gd_evidenceNote', f).textContent = GD.EVIDENCE_TEXT[g('gd_evidence').value] || ''; };


    /* ---- pictures, videos and trailer ---- */
    const ms = { cover: '', trailer: '', items: [], dirty: false };
    const mh = $('#gdMedia', f); const say = (t, kind) => { const o = $('.gdm__msg', mh); if (o) { o.textContent = t || ''; o.className = 'gdm__msg msg' + (kind ? ' msg--' + kind : ''); } };
    const isVid = (src) => /\.(mp4|webm)(\?|$)/i.test(src);
    function setMedia(media) {
      const manual = (game?.media || []).filter((x) => !x.d).map((x) => ({ ...x }));
      const pasted = (media.screenshots || []).map((src) => { const old = (game?.media || []).find((x) => x.d && x.src === src); return { type: 'image', src, caption: old?.caption || '', d: 1 }; });
      ms.cover = media.cover || ''; ms.trailer = media.trailer || ''; ms.items = [...manual, ...pasted]; ms.dirty = false; paintMedia();
    }
    function thumb(src, type) { return type === 'video' || isVid(src) ? `<span class="gdm__th gdm__th--vid" aria-hidden="true">▶</span>` : `<img class="gdm__th" src="${esc(src)}" alt="" loading="lazy" onerror="this.classList.add('is-broken')">`; }
    function paintMedia() {
      mh.innerHTML = `<div class="gdm__box"><h4 class="gdm__h">Cover image</h4><div class="gdm__row"><div class="gdm__thw gdm__thw--cover">${ms.cover ? thumb(ms.cover) : '<span class="gdm__th gdm__th--empty">No cover</span>'}</div>
          <div class="gdm__col"><input id="gdm_cover" type="text" placeholder="https://… or /assets/…" value="${esc(ms.cover)}" aria-label="Cover image link">
          <div class="gdm__btns"><label class="btn btn--outline btn--sm">Upload cover<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-up="cover" hidden></label>${ms.cover ? '<button type="button" class="btn btn--outline btn--sm" data-act="rmcover">Remove cover</button>' : ''}</div></div></div></div>
        <div class="gdm__box"><h4 class="gdm__h">Trailer</h4><input id="gdm_trailer" type="text" placeholder="YouTube link, e.g. https://www.youtube.com/watch?v=…" value="${esc(ms.trailer)}" aria-label="Trailer link"><small class="fine">Leave empty for no trailer. A video file can be added to the gallery below.</small></div>
        <div class="gdm__box"><h4 class="gdm__h">Screenshots and videos <span class="gdm__count">${ms.items.length}</span></h4>
          ${ms.items.length ? `<ol class="gdm__list">${ms.items.map((x, i) => `<li class="gdm__item"><div class="gdm__thw">${thumb(x.src, x.type)}${x.src === ms.cover ? '<span class="gdm__badge">Cover</span>' : ''}</div><div class="gdm__col"><input type="text" data-cap="${i}" maxlength="140" placeholder="Caption (optional)" value="${esc(x.caption || '')}" aria-label="Caption ${i + 1}"><small class="fine gdm__src">${esc(x.type)} · ${esc(x.src)}</small></div>
            <div class="gdm__btns"><button type="button" class="btn btn--outline btn--sm" data-act="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button type="button" class="btn btn--outline btn--sm" data-act="down" data-i="${i}" ${i < ms.items.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button>${x.type === 'image' ? `<button type="button" class="btn btn--outline btn--sm" data-act="cover" data-i="${i}">Use as cover</button>` : ''}<button type="button" class="btn btn--outline btn--sm" data-act="del" data-i="${i}">Remove</button></div></li>`).join('')}</ol>` : '<p class="gdm__empty">Nothing here yet. The game page will say pictures are coming.</p>'}
          <div class="gdm__add"><div class="gdm__ups"><label class="btn btn--outline btn--sm">Upload pictures<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple data-up="image" hidden></label>
            ${game ? '<label class="btn btn--outline btn--sm">Upload video<input type="file" accept="video/mp4,video/webm" data-up="video" hidden></label>' : ''}</div><div class="gdm__link">
            <input id="gdm_link" type="text" placeholder="Or paste an image${game ? ' or video' : ''} link (https://…)" aria-label="Add by link"><button type="button" class="btn btn--ink btn--sm" data-act="addlink">Add link</button></div></div>
          <progress class="gdm__bar" max="100" value="0" hidden></progress></div>
        <div class="gdm__foot">${game ? `<button type="button" class="btn btn--ink btn--sm" data-act="savemedia" ${ms.dirty ? '' : 'disabled'}>Save pictures</button>` : ''}<span class="gdm__msg msg" role="status">${ms.dirty ? (game ? 'Unsaved picture changes.' : '') : ''}</span></div>`;
      wireMedia();
    }
    const touch = () => { ms.dirty = true; const b = $('[data-act=savemedia]', mh); if (b) b.disabled = false; say(game ? 'Unsaved picture changes. Click “Save pictures” (or Save the form).' : '', 'warn'); };
    const okSrc = (v) => /^https:\/\/\S+$/.test(v) || /^\/[A-Za-z0-9_\-./%]+$/.test(v);
    async function saveMedia() {
      if (!game) return; say('Saving pictures…');
      const r = await A(`game/${encodeURIComponent(game.slug)}/media`, { method: 'POST', body: { cover: ms.cover, trailer: ms.trailer, media: ms.items } });
      ms.dirty = false; game.media = r.game.media; game.cover = r.game.cover; game.trailer = r.game.trailer; paintMedia(); say('Pictures saved.', 'ok'); C.toast('Pictures saved');
    }
    async function uploadFile(file, kind) {
      const slug = (g('gd_slug').value || '').trim().toLowerCase(); if (!/^[a-z0-9-]{1,60}$/.test(slug)) throw new Error('Enter the game slug first.');
      const limit = kind === 'video' ? 200 : 12; if (file.size > limit * 1024 * 1024) throw new Error(`${file.name} is larger than ${limit} MB.`);
      const bar = $('.gdm__bar', mh); bar.hidden = false; bar.value = 0;
      try {
        const mod = await import('https://esm.sh/@vercel/blob@2.4.0/client');
        const safe = file.name.replace(/[^A-Za-z0-9._-]/g, '_');
        const blob = await mod.upload(`game-media/${slug}/${safe}`, file, { access: 'public', handleUploadUrl: '/api/blob/media-upload', clientPayload: JSON.stringify({ slug, kind: kind === 'video' ? 'video' : 'image', adminKey: K.key }), onUploadProgress: (p) => { if (p.total) bar.value = p.percentage; } });
        return blob.url;
      } finally { bar.hidden = true; }
    }
    function wireMedia() {
      $('#gdm_cover', mh).onchange = (e) => { const v = e.target.value.trim(); if (v && !okSrc(v)) { say('Cover must be an https:// link or a path on this site.', 'err'); return; } ms.cover = v; touch(); paintMedia(); say(game ? 'Unsaved picture changes.' : '', 'warn'); };
      $('#gdm_trailer', mh).onchange = (e) => { const v = e.target.value.trim(); if (v && !okSrc(v)) { say('Trailer must be an https:// link.', 'err'); return; } ms.trailer = v; touch(); };
      $$('[data-cap]', mh).forEach((i) => (i.onchange = () => { ms.items[Number(i.dataset.cap)].caption = i.value.trim(); touch(); }));
      $$('[data-act]', mh).forEach((b) => (b.onclick = async () => {
        const i = Number(b.dataset.i); const act = b.dataset.act;
        try {
          if (act === 'rmcover') { ms.cover = ''; }
          else if (act === 'del') ms.items.splice(i, 1);
          else if (act === 'up' && i > 0) [ms.items[i - 1], ms.items[i]] = [ms.items[i], ms.items[i - 1]];
          else if (act === 'down' && i < ms.items.length - 1) [ms.items[i + 1], ms.items[i]] = [ms.items[i], ms.items[i + 1]];
          else if (act === 'cover') ms.cover = ms.items[i].src;
          else if (act === 'addlink') {
            const v = $('#gdm_link', mh).value.trim(); if (!v) return;
            if (!okSrc(v)) { say('Use an https:// link or a path on this site.', 'err'); return; }
            const type = game && isVid(v) ? 'video' : 'image'; ms.items.push({ type, src: v, caption: '', ...(game ? {} : { d: 1 }) });
          } else if (act === 'savemedia') { await saveMedia(); return; } else return;
          ms.dirty = true; paintMedia(); say(game ? 'Unsaved picture changes. Click “Save pictures” (or Save the form).' : '', 'warn');
        } catch (err) { say(err.message, 'err'); }
      }));
      $$('[data-up]', mh).forEach((inp) => (inp.onchange = async () => {
        const kind = inp.dataset.up; const files = [...inp.files]; inp.value = ''; let done = 0;
        try {
          for (const file of files) {
            say(`Uploading ${file.name}…`); const url = await uploadFile(file, kind);
            if (kind === 'cover') ms.cover = url; else ms.items.push({ type: kind === 'video' ? 'video' : 'image', src: url, caption: '', ...(game ? {} : { d: 1 }) });
            done++;
          }
          ms.dirty = true; paintMedia(); say(`${done} file${done === 1 ? '' : 's'} uploaded. ${game ? 'Click “Save pictures” to put ' + (done === 1 ? 'it' : 'them') + ' on the game page.' : 'Save the game to keep them.'}`, 'ok');
          if (game && done) await saveMedia();
        } catch (err) { if (done) { ms.dirty = true; paintMedia(); } say(err.message || 'Upload failed. Check your connection.', 'err'); }
      }));
    }

    function fill(m) {
      g('gd_title').value = text(m.title); g('gd_slug').value = text(m.slug); if (m.slug) slugEdited = true; g('gd_tagline').value = text(m.tagline); g('gd_description').value = text(m.description);
      g('gd_genre').value = m.genre.join(', '); g('gd_tags').value = m.tags.join(', ');
      const en = g('gd_engine'); const name = m.engine.name || '';
      if (name && ![...en.options].some((o) => o.value === name || o.text === name)) en.add(new Option(name, name)); en.value = name;
      g('gd_engineVersion').value = text(m.engine.version); g('gd_status').value = m.status || ''; g('gd_version').value = text(m.version);
      g('gd_features').value = m.features.join('\n'); g('gd_controls').value = GD.controlsToText(m.controls); g('gd_installation').value = m.installation.join('\n'); g('gd_knownIssues').value = m.knownIssues.join('\n');
      $$('[name=gd_plat]', f).forEach((c) => (c.checked = m.platforms.includes(c.value)));
      const a = m.builds.android; g('gd_a_filename').value = text(a.filename); g('gd_a_packageId').value = text(a.packageId); g('gd_a_versionCode').value = text(a.versionCode);
      g('gd_a_architectures').value = a.architectures.join(', '); g('gd_a_minSdk').value = text(a.minSdk); g('gd_a_targetSdk').value = text(a.targetSdk);
      ['windows', 'linux'].forEach((p) => { g(`gd_${p}_filename`).value = text(m.builds[p].filename); g(`gd_${p}_architecture`).value = text(m.builds[p].architecture); g(`gd_${p}_requirements`).value = GD.kvToText(m.builds[p].requirements); });
      g('gd_evidence').value = m.requirements.evidence; g('gd_min').value = GD.kvToText(m.requirements.minimum); g('gd_rec').value = GD.kvToText(m.requirements.recommended);
      setMedia(m.media);
      g('gd_relDate').value = text(m.release.date); g('gd_changes').value = m.release.changes.join('\n');
      $$('[name=gd_tested]', f).forEach((c) => (c.checked = m.testing.testedPlatforms.includes(c.value))); g('gd_testNotes').value = m.testing.notes.join('\n');
      slugNote(); evNote();
    }
    function read() {
      const m = GD.emptyModel();
      m.title = nul(g('gd_title').value); m.slug = nul(g('gd_slug').value)?.toLowerCase() || null; m.tagline = nul(g('gd_tagline').value);
      m.description = g('gd_description').value.trim() || null; m.genre = GD.csvToList(g('gd_genre').value); m.tags = GD.csvToList(g('gd_tags').value);
      m.engine = { name: nul(g('gd_engine').value), version: nul(g('gd_engineVersion').value) };
      m.status = g('gd_status').value || null; m.version = nul(g('gd_version').value);
      m.platforms = $$('[name=gd_plat]:checked', f).map((c) => c.value);
      m.features = GD.linesToList(g('gd_features').value); m.controls = GD.textToControls(g('gd_controls').value); m.installation = GD.linesToList(g('gd_installation').value); m.knownIssues = GD.linesToList(g('gd_knownIssues').value);
      m.builds.android = { filename: nul(g('gd_a_filename').value), packageId: nul(g('gd_a_packageId').value), versionCode: numOrNull(g('gd_a_versionCode').value), minSdk: numOrNull(g('gd_a_minSdk').value), targetSdk: numOrNull(g('gd_a_targetSdk').value), architectures: GD.csvToList(g('gd_a_architectures').value) };
      ['windows', 'linux'].forEach((p) => { m.builds[p] = { filename: nul(g(`gd_${p}_filename`).value), architecture: nul(g(`gd_${p}_architecture`).value), requirements: GD.textToKv(g(`gd_${p}_requirements`).value) }; });
      m.requirements = { minimum: GD.textToKv(g('gd_min').value), recommended: GD.textToKv(g('gd_rec').value), evidence: g('gd_evidence').value || 'unknown' };
      m.media = { cover: ms.cover || null, screenshots: ms.items.filter((x) => x.type === 'image' && (x.d || !game)).map((x) => x.src), trailer: ms.trailer || null };
      m.release = { date: nul(g('gd_relDate').value), changes: GD.linesToList(g('gd_changes').value) };
      m.testing = { testedPlatforms: $$('[name=gd_tested]:checked', f).map((c) => c.value), notes: GD.linesToList(g('gd_testNotes').value) };
      return m;
    }

    const show = (html, kind) => { const r = $('#gdResult'); r.className = 'gd-result' + (kind ? ' is-' + kind : ''); r.innerHTML = html; };

    $('#gdFill').onclick = () => {
      const parsed = GD.parseText($('#gdPaste').value);
      if (!parsed.ok) return show(`<b>Could not read the text.</b> ${esc(parsed.error.message)}<br><small>The form was not changed.</small>`, 'err');
      const checked = GD.validate(parsed.value);
      if (checked.errors.length) return show(`<b>The details have problems. The form was not changed.</b><ul>${checked.errors.map((e) => `<li>${esc(e.message)}</li>`).join('')}</ul>`, 'err');
      let m = checked.value; const existing = m.slug ? K.site.games.find((x) => x.slug === m.slug) : null;
      if (existing) m = overlay(GD.modelFromGame(existing), m);
      fill(m);
      const bits = [existing ? `<b>Form filled for “${esc(existing.title)}”.</b> Saving updates this game and keeps its release history. Values the text leaves blank keep what is already saved; clear a box by hand to remove it.`
        : m.slug ? `<b>Form filled.</b> No game uses the slug “${esc(m.slug)}”, so saving creates a new draft.` : '<b>Form filled.</b> Add the title and slug before saving.'];
      GD.DEVICES.forEach((p) => { const b = parsed.value?.builds?.[p]; if (b && b.available === true && knownGame(m.slug)?.builds?.[p]?.status !== 'available') checked.warnings.push(`${PLAT_LABEL[p]} is marked available, but no ${PLAT_LABEL[p]} build has been uploaded yet.`); });
      if (checked.warnings.length) bits.push(`<ul>${checked.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`);
      bits.push('<br><small>Review every section, then click Save. Nothing is public until you click Publish.</small>');
      show(bits.join(''), checked.warnings.length ? 'warn' : 'ok'); showPane('basics'); $('#gdResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    $('#gdClear').onclick = () => { $('#gdPaste').value = ''; show(''); };
    // New games: suggest the slug from the title until the admin edits the slug. Existing games keep their slug (it is the game's ID).
    const toSlug = (t) => String(t || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    let slugEdited = !!game;
    if (game) { g('gd_slug').readOnly = true; g('gd_slug').title = 'The slug is the game’s unique ID and cannot be changed here.'; }
    g('gd_slug').addEventListener('input', () => { slugEdited = true; });
    g('gd_title').addEventListener('input', () => { if (slugEdited) return; g('gd_slug').value = toSlug(g('gd_title').value); slugNote(); });
    g('gd_slug').addEventListener('input', slugNote); g('gd_evidence').addEventListener('change', evNote);

    f.onsubmit = async (e) => {
      e.preventDefault(); const m = read(); const out = $('#gdSaveMsg'); out.className = 'msg gd-msg';
      const checked = GD.validate(m); const problems = [...checked.errors, ...GD.saveProblems(checked.value)];
      if (problems.length) { showPane('basics'); out.className = 'msg gd-msg msg--err'; out.textContent = problems.map((p) => p.message).join(' '); return; }
      out.textContent = 'Saving…';
      try {
        if (game && ms.dirty) await saveMedia();
        if (game) { const mm = read(); mm.media = { cover: ms.cover || null, screenshots: ms.items.filter((x) => x.type === 'image' && x.d).map((x) => x.src), trailer: ms.trailer || null }; checked.value.media = mm.media; }
        const r = await A('game/details', { method: 'POST', body: { details: checked.value, channel: g('gd_channel').value } });
        C.toast(r.created ? 'Saved as a new draft' : 'Game details saved'); out.textContent = r.published ? 'Saved. The game is published, so the page is already updated.' : 'Saved as a draft. It is not public until you publish it.';
        out.className = 'msg gd-msg msg--ok'; K.gdFlash = out.textContent; dirty = false; await onSaved(r.game.slug);
      } catch (err) { out.className = 'msg gd-msg msg--err'; out.textContent = err.message; }
    };

    // publish control
    const state = $('#gdState');
    if (game) {
      const live = game.published !== false;
      state.innerHTML = `<span class="status ${live ? 'status--ok' : 'status--warn'}">${live ? 'Published' : 'Draft · not public'}</span><button class="btn ${live ? 'btn--outline' : 'btn--ink'} btn--sm" type="button" id="gdPub">${live ? 'Unpublish' : 'Publish game'}</button>`;
      $('#gdPub').onclick = async () => {
        const left = live ? [] : GD.readiness(game).filter((x) => x.level === 'warn').map((x) => x.text);
        const ok = await C.confirm(live ? `Hide ${game.title} from the public site?` : `Make ${game.title} visible to everyone on the site?${game.status === 'released' ? ' It is marked Out now, so people waiting for it will be emailed and the launch will be posted to Discord.' : ''}${left.length ? ' Still open: ' + left.slice(0, 5).join(' ') + (left.length > 5 ? ` (+${left.length - 5} more)` : '') : ''}`, live ? 'Unpublish game' : 'Publish game', { confirmLabel: live ? 'Unpublish' : 'Publish' });
        if (!ok) return;
        try { const r = await A(`game/${encodeURIComponent(game.slug)}/publish`, { method: 'POST', body: { published: !live } }); C.toast(live ? 'Game hidden' : (r.launch || r.discord) ? `Game published. ${r.launch?.queued ?? 0} launch emails queued; Discord: ${r.discord?.status || 'skipped'}.` : 'Game published'); await onSaved(game.slug); } catch (err) { toastErr(err); }
      };
    } else state.innerHTML = '<span class="status status--warn">New · saved as a draft</span>';

    fill(game ? GD.modelFromGame(game) : GD.emptyModel());
    if (K.gdFlash) { show(`<b>${esc(K.gdFlash)}</b>`, 'ok'); K.gdFlash = ''; }
    if (!game) g('gd_status').value = 'in-development';
  }

  K.gameForm = mount;
})();
