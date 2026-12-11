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

  const sec = (title, hint, body) => `<fieldset class="gd-sec"><legend>${title}</legend>${hint ? `<p class="fine">${hint}</p>` : ''}${body}</fieldset>`;
  const fld = (id, label, input, hint) => `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<small class="fine">${hint}</small>` : ''}</div>`;
  const inp = (id, ph = '', extra = '') => `<input id="${id}" name="${id}" placeholder="${esc(ph)}" autocomplete="off" ${extra}>`;
  const area = (id, ph = '', rows = 4) => `<textarea id="${id}" name="${id}" rows="${rows}" placeholder="${esc(ph)}"></textarea>`;

  function formHtml() {
    return `<form id="gdForm" class="form gd-form" novalidate>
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
        ${fld('gd_knownIssues', 'Known issues (one per line)', area('gd_knownIssues', 'Leave empty if none are recorded', 3))}`)}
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
      ${sec('Pictures and trailer', 'Use image links (https://…) or paths on this site. Images are never pasted into the details text.', `
        ${fld('gd_cover', 'Cover image link', inp('gd_cover', 'https://…'))}
        ${fld('gd_screens', 'Screenshot links (one per line)', area('gd_screens', 'https://…', 3))}
        ${fld('gd_trailer', 'Trailer link (YouTube)', inp('gd_trailer', 'https://…'))}`)}
      ${sec('This version’s release notes', '', `
        <div class="row2">${fld('gd_relDate', 'Release date', '<input id="gd_relDate" name="gd_relDate" type="date">', 'Leave empty if the date is not set. The page then says “Date not specified”.')}
          ${fld('gd_channel', 'Release channel', `<select id="gd_channel" name="gd_channel"><option value="beta">Beta</option><option value="alpha">Alpha</option><option value="hotfix">Hotfix</option><option value="stable">Stable</option></select>`, 'Pick Stable only once you have confirmed the build is stable. A stable entry becomes the current version.')}</div>
        ${fld('gd_changes', 'What changed (one per line)', area('gd_changes', 'Only real changes', 4))}`)}
      ${sec('Testing', '', `
        <div class="gd-plats">${GD.DEVICES.map((p) => `<label class="chip-check"><input type="checkbox" name="gd_tested" value="${p}"><span>Tested on ${PLAT_LABEL[p]}</span></label>`).join('')}</div>
        ${fld('gd_testNotes', 'Testing notes (one per line)', area('gd_testNotes', 'Device, OS and date of each test', 3))}`)}
      <div class="filters"><button class="btn btn--grad" type="submit">Save game details</button><span class="fine">Saving does not publish the game.</span></div>
      <div class="msg gd-msg" id="gdSaveMsg" role="status"></div>
    </form>`;
  }

  function mount(host, { game, onSaved }) {
    host.innerHTML = `<section class="item gd">
      <div class="item__top"><b>Game details</b><span class="filters" id="gdState"></span></div>
      <div class="gd-paste"><label for="gdPaste"><b>Paste game details</b></label>
        <p class="fine">Paste the details text from the game’s project (JSON as text). “Fill form” checks it and fills the form below. Nothing is saved until you review the form and click Save. The pasted text itself is never stored.</p>
        <textarea id="gdPaste" class="json" spellcheck="false" rows="9" placeholder="${esc(PLACEHOLDER)}"></textarea>
        <div class="filters"><button class="btn btn--ink" type="button" id="gdFill">Fill form</button><button class="btn btn--outline" type="button" id="gdClear">Clear text</button></div>
        <div class="gd-result" id="gdResult" role="status" aria-live="polite"></div></div>
      ${formHtml()}</section>`;
    const f = $('#gdForm'); const g = (id) => $('#' + id, f);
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

    function fill(m) {
      g('gd_title').value = text(m.title); g('gd_slug').value = text(m.slug); g('gd_tagline').value = text(m.tagline); g('gd_description').value = text(m.description);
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
      g('gd_cover').value = text(m.media.cover); g('gd_screens').value = m.media.screenshots.join('\n'); g('gd_trailer').value = text(m.media.trailer);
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
      m.media = { cover: nul(g('gd_cover').value), screenshots: GD.linesToList(g('gd_screens').value), trailer: nul(g('gd_trailer').value) };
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
      bits.push('<small>Review every section, then click Save. Nothing is public until you click Publish.</small>');
      show(bits.join(''), checked.warnings.length ? 'warn' : 'ok'); f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $('#gdClear').onclick = () => { $('#gdPaste').value = ''; show(''); };
    g('gd_slug').addEventListener('input', slugNote); g('gd_evidence').addEventListener('change', evNote);

    f.onsubmit = async (e) => {
      e.preventDefault(); const m = read(); const out = $('#gdSaveMsg'); out.className = 'msg gd-msg';
      const checked = GD.validate(m); const problems = [...checked.errors, ...GD.saveProblems(checked.value)];
      if (problems.length) { out.className = 'msg gd-msg msg--err'; out.textContent = problems.map((p) => p.message).join(' '); return; }
      out.textContent = 'Saving…';
      try {
        const r = await A('game/details', { method: 'POST', body: { details: checked.value, channel: g('gd_channel').value } });
        C.toast(r.created ? 'Saved as a new draft' : 'Game details saved'); out.textContent = r.published ? 'Saved. The game is published, so the page is already updated.' : 'Saved as a draft. It is not public until you publish it.';
        out.className = 'msg gd-msg msg--ok'; K.gdFlash = out.textContent; await onSaved(r.game.slug);
      } catch (err) { out.className = 'msg gd-msg msg--err'; out.textContent = err.message; }
    };

    // publish control
    const state = $('#gdState');
    if (game) {
      const live = game.published !== false;
      state.innerHTML = `<span class="status ${live ? 'status--ok' : 'status--warn'}">${live ? 'Published' : 'Draft · not public'}</span><button class="btn ${live ? 'btn--outline' : 'btn--grad'} btn--sm" type="button" id="gdPub">${live ? 'Unpublish' : 'Publish game'}</button>`;
      $('#gdPub').onclick = async () => {
        const ok = await C.confirm(live ? `Hide ${game.title} from the public site?` : `Make ${game.title} visible to everyone on the site?`, live ? 'Unpublish game' : 'Publish game', { confirmLabel: live ? 'Unpublish' : 'Publish' });
        if (!ok) return;
        try { await A(`game/${encodeURIComponent(game.slug)}/publish`, { method: 'POST', body: { published: !live } }); C.toast(live ? 'Game hidden' : 'Game published'); await onSaved(game.slug); } catch (err) { toastErr(err); }
      };
    } else state.innerHTML = '<span class="status status--warn">New · saved as a draft</span>';

    fill(game ? GD.modelFromGame(game) : GD.emptyModel());
    if (K.gdFlash) { show(`<b>${esc(K.gdFlash)}</b>`, 'ok'); K.gdFlash = ''; }
    if (!game) g('gd_status').value = 'in-development';
  }

  K.gameForm = mount;
})();
