/* Game details: parse, validate and apply the pasted text block (schemaVersion 1).
 * One file used by the admin page (browser) and by the server (require), so both check the same rules.
 * Null, empty lists and "unknown" are valid and mean "not established". Nothing is ever replaced with a guess. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameDetails = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUSES = ['in-development', 'announced', 'early-access', 'released'];
  const DEVICES = ['android', 'windows', 'linux'];                       // platforms that carry build details
  const KNOWN_PLATFORMS = ['android', 'windows', 'linux', 'macos', 'ios'];
  const EVIDENCE = ['unknown', 'binary-metadata', 'project-config', 'readme', 'developer-confirmed', 'qa-tested'];
  const EVIDENCE_TEXT = {
    unknown: 'Not established. The studio has not confirmed these figures.',
    'binary-metadata': 'Read from the build file itself. This shows what it targets, not how well it runs.',
    'project-config': 'Read from the game project settings. Not a performance test.',
    readme: 'Taken from documentation. It has not been tested.',
    'developer-confirmed': 'Confirmed by the developer.',
    'qa-tested': 'Verified by testing on real devices.',
  };
  const EVIDENCE_LABEL = {
    unknown: 'Unknown', 'binary-metadata': 'Binary metadata', 'project-config': 'Project configuration', readme: 'Documentation only',
    'developer-confirmed': 'Developer-confirmed', 'qa-tested': 'QA-tested',
  };
  const VERSION_RE = /^[0-9A-Za-z.+-]{1,30}$/;
  const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  const FILE_EXT = { android: 'apk', windows: 'exe', linux: 'x86_64' };

  /* ---------- reading the pasted text ---------- */
  function parseText(text) {
    let src = String(text == null ? '' : text).replace(/^﻿/, '').trim();
    if (!src) return { ok: false, error: { message: 'Paste the game details first.' } };
    const fence = /^```[a-z]*\s*\n([\s\S]*?)\n?```$/i.exec(src); // tolerate a pasted code block
    if (fence) src = fence[1];
    try { return { ok: true, value: JSON.parse(src) }; } catch (e) {
      const msg = String(e && e.message || 'Invalid JSON');
      let line = null; let column = null; let pos = null; let m;
      if ((m = /line (\d+) column (\d+)/.exec(msg))) { line = +m[1]; column = +m[2]; }
      else if ((m = /position (\d+)/.exec(msg))) { pos = +m[1]; const before = src.slice(0, pos); line = before.split('\n').length; column = pos - before.lastIndexOf('\n'); }
      const where = line ? ` at line ${line}, column ${column}` : '';
      const hint = /[“”‘’]/.test(src) ? ' The text contains curly quotes; JSON needs straight " quotes.' : '';
      const reason = msg.replace(/\s*\(line \d+ column \d+\)/, '').replace(/ in JSON at position \d+/, '').replace(/^JSON\.parse: /, '');
      return { ok: false, error: { message: `That is not valid JSON${where}. ${reason}.${hint}`.replace(/\.\./g, '.'), line, column } };
    }
  }

  /* ---------- field readers: each returns a clean value or records a problem ---------- */
  function reader(errors) {
    const bad = (path, message) => errors.push({ path, message });
    const str = (v, path, max = 400) => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
      if (typeof v !== 'string') { bad(path, `${path} must be text or null.`); return null; }
      const s = v.replace(/\s+/g, ' ').trim(); return s ? s.slice(0, max) : null;
    };
    const para = (v, path, max = 6000) => { // keeps paragraph breaks
      if (v === null || v === undefined) return null;
      if (typeof v !== 'string') { bad(path, `${path} must be text or null.`); return null; }
      const s = v.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); return s ? s.slice(0, max) : null;
    };
    const num = (v, path) => {
      if (v === null || v === undefined || v === '') return null;
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 1e9) { bad(path, `${path} must be a number or null.`); return null; }
      return Math.trunc(n);
    };
    const list = (v, path, { max = 40, len = 300 } = {}) => {
      if (v === null || v === undefined) return [];
      if (!Array.isArray(v)) { bad(path, `${path} must be a list.`); return []; }
      const out = [];
      v.forEach((x, i) => { const s = str(x, `${path}[${i}]`, len); if (s) out.push(s); });
      return out.slice(0, max);
    };
    const kv = (v, path) => { // { key: text|number|null|[text] } -> { key: text|null }
      if (v === null || v === undefined) return {};
      if (typeof v !== 'object' || Array.isArray(v)) { bad(path, `${path} must be an object like {"ram": "4 GB"}.`); return {}; }
      const out = {};
      Object.keys(v).slice(0, 24).forEach((k) => {
        const key = String(k).replace(/\s+/g, ' ').trim().slice(0, 40); if (!key) return;
        const val = v[k];
        out[key] = Array.isArray(val) ? (list(val, `${path}.${key}`, { len: 160 }).join(', ') || null) : str(val, `${path}.${key}`, 200);
      });
      return out;
    };
    const lists = (v, path) => { // { key: [text] } for controls
      if (v === null || v === undefined) return {};
      if (Array.isArray(v)) { const l = list(v, path); return l.length ? { Controls: l } : {}; }
      if (typeof v !== 'object') { bad(path, `${path} must be an object like {"keyboard": ["A/D to move"]}.`); return {}; }
      const out = {};
      Object.keys(v).slice(0, 12).forEach((k) => {
        const key = String(k).replace(/\s+/g, ' ').trim().slice(0, 40); if (!key) return;
        const val = Array.isArray(v[k]) ? list(v[k], `${path}.${key}`, { len: 200, max: 20 }) : [str(v[k], `${path}.${key}`, 200)].filter(Boolean);
        if (val.length) out[key] = val;
      });
      return out;
    };
    const url = (v, path) => {
      const s = str(v, path, 500); if (!s) return null;
      if (!/^https:\/\/[^\s<>"]{3,480}$/i.test(s) && !/^\/[^\s<>"/][^\s<>"]*$/.test(s)) { bad(path, `${path} must be an https:// link or a /path on this site.`); return null; }
      return s;
    };
    return { bad, str, para, num, list, kv, lists, url };
  }

  function normaliseEvidence(v) {
    if (v === null || v === undefined || v === '') return { value: 'unknown' };
    const k = String(v).toLowerCase().trim().replace(/[\s_]+/g, '-');
    const alias = { 'project-configuration': 'project-config', 'binary': 'binary-metadata', 'qa': 'qa-tested', 'qa-test': 'qa-tested', 'developer': 'developer-confirmed', 'dev-confirmed': 'developer-confirmed' };
    const val = EVIDENCE.includes(k) ? k : alias[k];
    return val ? { value: val } : { value: 'unknown', unrecognised: String(v).slice(0, 40) };
  }

  /* ---------- the model the form edits, and what validate() returns ---------- */
  function emptyModel() {
    return {
      schemaVersion: 1, title: null, slug: null, tagline: null, description: null, genre: [], tags: [], engine: { name: null, version: null },
      version: null, status: null, platforms: [],
      builds: { android: { filename: null, packageId: null, versionCode: null, minSdk: null, targetSdk: null, architectures: [] }, windows: { filename: null, architecture: null, requirements: {} }, linux: { filename: null, architecture: null, requirements: {} } },
      requirements: { minimum: {}, recommended: {}, evidence: 'unknown' }, features: [], controls: {}, installation: [], knownIssues: [],
      media: { cover: null, screenshots: [], trailer: null }, release: { date: null, changes: [] }, testing: { testedPlatforms: [], notes: [] },
    };
  }

  /** Check the parsed object. `errors` are type problems that block filling the form. `warnings` are advice. Unknown fields are ignored. */
  function validate(raw) {
    const errors = []; const warnings = []; const R = reader(errors); const m = emptyModel();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { value: m, errors: [{ path: '', message: 'The details must be one JSON object that starts with { and ends with }.' }], warnings };
    if (raw.schemaVersion === undefined) warnings.push('No schemaVersion found. Reading it as version 1.');
    else if (typeof raw.schemaVersion !== 'number' || !Number.isFinite(raw.schemaVersion) || raw.schemaVersion < 1) errors.push({ path: 'schemaVersion', message: 'schemaVersion must be a number, such as 1.' });
    else if (raw.schemaVersion > 1) warnings.push(`This text uses schemaVersion ${raw.schemaVersion}, which is newer than this site understands. Only the fields it knows were read.`);
    m.schemaVersion = typeof raw.schemaVersion === 'number' && raw.schemaVersion >= 1 ? raw.schemaVersion : 1;

    m.title = R.str(raw.title, 'title', 120);
    const slug = R.str(raw.slug, 'slug', 60);
    if (slug) { const s = slug.toLowerCase(); if (SLUG_RE.test(s)) m.slug = s; else { m.slug = null; errors.push({ path: 'slug', message: 'slug may only use lowercase letters, numbers and single hyphens, for example "skyline-rush".' }); } }
    m.tagline = R.str(raw.tagline, 'tagline', 200);
    m.description = R.para(raw.description, 'description');
    m.genre = R.list(raw.genre, 'genre', { max: 8, len: 40 });
    m.tags = R.list(raw.tags, 'tags', { max: 15, len: 40 });
    const eng = raw.engine;
    if (typeof eng === 'string') { m.engine.name = R.str(eng, 'engine', 60); } else if (eng && typeof eng === 'object' && !Array.isArray(eng)) { m.engine.name = R.str(eng.name, 'engine.name', 60); m.engine.version = R.str(eng.version, 'engine.version', 40); } else if (eng !== undefined && eng !== null) errors.push({ path: 'engine', message: 'engine must look like {"name": "Godot", "version": "4.2"}.' });
    const ver = R.str(raw.version, 'version', 30);
    if (ver) { if (VERSION_RE.test(ver)) m.version = ver; else errors.push({ path: 'version', message: 'version may only use letters, numbers and . + - (up to 30 characters), for example "1.0.0".' }); }
    const status = R.str(raw.status, 'status', 30);
    if (status) { const s = status.toLowerCase().replace(/[\s_]+/g, '-'); if (STATUSES.includes(s)) m.status = s; else errors.push({ path: 'status', message: `status must be one of: ${STATUSES.join(', ')}.` }); }
    const plats = R.list(raw.platforms, 'platforms', { max: 10, len: 20 });
    plats.forEach((p) => { const k = p.toLowerCase(); if (KNOWN_PLATFORMS.includes(k)) { if (!m.platforms.includes(k)) m.platforms.push(k); } else warnings.push(`Platform "${p}" is not one the site supports and was ignored.`); });

    const b = raw.builds;
    if (b !== undefined && b !== null && (typeof b !== 'object' || Array.isArray(b))) errors.push({ path: 'builds', message: 'builds must be an object with android, windows and linux.' });
    else if (b) {
      const a = b.android; if (a && typeof a === 'object' && !Array.isArray(a)) {
        const t = m.builds.android;
        t.filename = R.str(a.filename, 'builds.android.filename', 120); t.packageId = R.str(a.packageId, 'builds.android.packageId', 150);
        if (t.packageId && !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(t.packageId)) { errors.push({ path: 'builds.android.packageId', message: 'packageId should look like com.studio.game.' }); t.packageId = null; }
        t.versionCode = R.num(a.versionCode, 'builds.android.versionCode'); t.minSdk = R.num(a.minSdk, 'builds.android.minSdk'); t.targetSdk = R.num(a.targetSdk, 'builds.android.targetSdk');
        t.architectures = R.list(a.architectures, 'builds.android.architectures', { max: 8, len: 30 });
        if (a.available === true && !t.filename) warnings.push('Android is marked available but no filename is given.');
      } else if (a !== undefined && a !== null) errors.push({ path: 'builds.android', message: 'builds.android must be an object.' });
      ['windows', 'linux'].forEach((p) => {
        const x = b[p]; if (x && typeof x === 'object' && !Array.isArray(x)) {
          const t = m.builds[p]; t.filename = R.str(x.filename, `builds.${p}.filename`, 120); t.architecture = R.str(x.architecture, `builds.${p}.architecture`, 40); t.requirements = R.kv(x.requirements, `builds.${p}.requirements`);
          if (x.available === true && !t.filename) warnings.push(`${p[0].toUpperCase() + p.slice(1)} is marked available but no filename is given.`);
        } else if (x !== undefined && x !== null) errors.push({ path: `builds.${p}`, message: `builds.${p} must be an object.` });
      });
    }
    const rq = raw.requirements;
    if (rq !== undefined && rq !== null && (typeof rq !== 'object' || Array.isArray(rq))) errors.push({ path: 'requirements', message: 'requirements must look like {"minimum": {}, "recommended": {}, "evidence": "unknown"}.' });
    else if (rq) {
      m.requirements.minimum = R.kv(rq.minimum, 'requirements.minimum'); m.requirements.recommended = R.kv(rq.recommended, 'requirements.recommended');
      const ev = normaliseEvidence(rq.evidence); m.requirements.evidence = ev.value;
      if (ev.unrecognised) warnings.push(`requirements.evidence "${ev.unrecognised}" is not a known label, so it was read as unknown. Use: ${EVIDENCE.join(', ')}.`);
    }
    m.features = R.list(raw.features, 'features', { max: 20, len: 200 });
    m.controls = R.lists(raw.controls, 'controls');
    m.installation = R.list(raw.installation, 'installation', { max: 20, len: 400 });
    m.knownIssues = R.list(raw.knownIssues, 'knownIssues', { max: 30, len: 300 });
    const md = raw.media;
    if (md !== undefined && md !== null && (typeof md !== 'object' || Array.isArray(md))) errors.push({ path: 'media', message: 'media must look like {"cover": null, "screenshots": [], "trailer": null}.' });
    else if (md) {
      m.media.cover = R.url(md.cover, 'media.cover'); m.media.trailer = R.url(md.trailer, 'media.trailer');
      if (Array.isArray(md.screenshots)) md.screenshots.slice(0, 12).forEach((s, i) => { const u = R.url(s, `media.screenshots[${i}]`); if (u) m.media.screenshots.push(u); });
      else if (md.screenshots !== undefined && md.screenshots !== null) errors.push({ path: 'media.screenshots', message: 'media.screenshots must be a list of image links.' });
    }
    const rl = raw.release;
    if (rl !== undefined && rl !== null && (typeof rl !== 'object' || Array.isArray(rl))) errors.push({ path: 'release', message: 'release must look like {"date": null, "changes": []}.' });
    else if (rl) {
      const d = R.str(rl.date, 'release.date', 10);
      if (d) { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00Z'))) m.release.date = d; else errors.push({ path: 'release.date', message: 'release.date must look like 2026-12-31 or be null.' }); }
      m.release.changes = R.list(rl.changes, 'release.changes', { max: 40, len: 300 });
    }
    const ts = raw.testing;
    if (ts !== undefined && ts !== null && (typeof ts !== 'object' || Array.isArray(ts))) errors.push({ path: 'testing', message: 'testing must look like {"testedPlatforms": [], "notes": []}.' });
    else if (ts) {
      R.list(ts.testedPlatforms, 'testing.testedPlatforms', { max: 10, len: 20 }).forEach((p) => { const k = p.toLowerCase(); if (KNOWN_PLATFORMS.includes(k) && !m.testing.testedPlatforms.includes(k)) m.testing.testedPlatforms.push(k); });
      m.testing.notes = R.list(ts.notes, 'testing.notes', { max: 20, len: 300 });
    }
    return { value: m, errors, warnings };
  }

  /** Problems that stop a save (not a fill): the game needs a name and a slug. */
  function saveProblems(m) {
    const out = [];
    if (!m.title) out.push({ path: 'title', message: 'Add the game title.' });
    if (!m.slug) out.push({ path: 'slug', message: 'Add the slug (the unique game ID, for example "skyline-rush").' });
    if (!m.status) out.push({ path: 'status', message: 'Choose the game status.' });
    return out;
  }

  /* ---------- filename matching: <slug>-<version>-android.apk / -windows.exe / -linux.x86_64 ---------- */
  function matchBuildFilename(filename, knownSlugs) {
    const name = String(filename || '').trim().split(/[\\/]/).pop();
    const m = /^(.+)-(android|windows|linux)\.(apk|exe|x86_64)$/i.exec(name); if (!m) return null;
    const platform = m[2].toLowerCase(); const ext = m[3].toLowerCase();
    if (FILE_EXT[platform] !== ext) return { platform, mismatch: `A ${platform} build should end in .${FILE_EXT[platform]}, not .${ext}.` };
    const head = m[1]; const slugs = (knownSlugs || []).slice().sort((a, b) => b.length - a.length);
    for (const slug of slugs) {
      if (head.toLowerCase().startsWith(slug.toLowerCase() + '-')) { const version = head.slice(slug.length + 1); if (VERSION_RE.test(version)) return { slug, version, platform }; }
    }
    const g = /^(.+?)-(v?\d[0-9A-Za-z.+-]*)$/.exec(head); // no known slug: split at the first -<digit>
    return g ? { slug: g[1].toLowerCase(), version: g[2], platform, guessed: true } : { platform, unsplit: true };
  }

  /* ---------- text <-> form helpers ---------- */
  const kvToText = (o) => Object.entries(o || {}).map(([k, v]) => `${k}: ${v == null ? '' : v}`).join('\n');
  function textToKv(t) { const out = {}; String(t || '').split(/\r?\n/).forEach((line) => { const i = line.indexOf(':'); if (i < 0) { if (line.trim()) out[line.trim().slice(0, 40)] = null; return; } const k = line.slice(0, i).trim().slice(0, 40); const v = line.slice(i + 1).trim(); if (k) out[k] = v || null; }); return out; }
  const controlsToText = (o) => Object.entries(o || {}).flatMap(([k, arr]) => (arr || []).map((a) => `${k}: ${a}`)).join('\n');
  function textToControls(t) { const out = {}; String(t || '').split(/\r?\n/).forEach((line) => { const s = line.trim(); if (!s) return; const i = s.indexOf(':'); const k = i > 0 ? s.slice(0, i).trim().slice(0, 40) : 'Controls'; const v = i > 0 ? s.slice(i + 1).trim() : s; if (v) (out[k] = out[k] || []).push(v); }); return out; }
  const linesToList = (t) => String(t || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const csvToList = (t) => String(t || '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

  /** Make a model out of a stored game, so the form can edit an existing game. */
  function modelFromGame(g) {
    const m = emptyModel(); if (!g) return m;
    m.title = g.title || null; m.slug = g.slug || null; m.tagline = g.tagline || null; m.description = g.longDescription || g.description || null;
    m.genre = (g.genre || []).slice(); m.tags = (g.tags || []).slice();
    m.engine = { name: g.engine || null, version: g.engineVersion || null };
    m.version = g.currentVersion || g.versions?.[0]?.version || null; m.status = g.status || null;
    m.platforms = Object.keys(g.builds || {}).filter((p) => KNOWN_PLATFORMS.includes(p));
    DEVICES.forEach((p) => { const i = g.builds?.[p]?.info; if (i) Object.assign(m.builds[p], JSON.parse(JSON.stringify(i))); });
    if (g.requirementsInfo) m.requirements = { minimum: { ...(g.requirementsInfo.minimum || {}) }, recommended: { ...(g.requirementsInfo.recommended || {}) }, evidence: g.requirementsInfo.evidence || 'unknown' };
    m.features = (g.features || []).slice(); m.controls = JSON.parse(JSON.stringify(g.controls || {})); m.installation = (g.installation || []).slice(); m.knownIssues = (g.knownIssues || []).slice();
    m.media = { cover: g.cover || null, screenshots: (g.media || []).filter((x) => x.d && x.type === 'image').map((x) => x.src), trailer: g.trailer || null };
    const v = (g.versions || [])[0]; m.release = { date: v?.date || null, changes: (v?.notes || []).slice() };
    m.testing = { testedPlatforms: (g.testing?.testedPlatforms || []).slice(), notes: (g.testing?.notes || []).slice() };
    return m;
  }

  /** Turn the checked model into the game document. Touches only the fields the details own. Never changes `published`. */
  function applyToGame(prev, m, { channel = 'beta' } = {}) {
    const next = { ...(prev || { versions: [], builds: {}, media: [] }) }; const slug = m.slug;
    const put = (k, v) => { if (v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) delete next[k]; else next[k] = v; };
    next.slug = slug; next.title = m.title; put('tagline', m.tagline);
    if (m.description !== null) { if (next.longDescription) next.longDescription = m.description; else next.description = m.description; } else if (next.description === undefined) next.description = '';
    put('genre', m.genre); put('tags', m.tags); put('features', m.features); put('controls', m.controls); put('installation', m.installation); put('knownIssues', m.knownIssues);
    put('engine', m.engine.name); put('engineVersion', m.engine.version); next.status = m.status;
    put('requirementsInfo', (Object.keys(m.requirements.minimum).length || Object.keys(m.requirements.recommended).length || m.requirements.evidence !== 'unknown')
      ? { minimum: m.requirements.minimum, recommended: m.requirements.recommended, evidence: m.requirements.evidence } : null);
    put('testing', (m.testing.testedPlatforms.length || m.testing.notes.length) ? { testedPlatforms: m.testing.testedPlatforms, notes: m.testing.notes } : null);
    put('cover', m.media.cover); put('trailer', m.media.trailer);
    const manual = (next.media || []).filter((x) => !x.d);
    next.media = [...manual, ...m.media.screenshots.map((src, i) => ({ type: 'image', src, caption: `${m.title} screenshot ${i + 1}`, d: 1 }))];
    next.builds = { ...(next.builds || {}) };
    m.platforms.forEach((p) => { if (!next.builds[p]) next.builds[p] = { status: 'planned' }; });
    DEVICES.forEach((p) => {
      const info = m.builds[p]; const has = Object.values(info).some((v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : v !== null && v !== ''));
      if (has) { next.builds[p] = { ...(next.builds[p] || { status: 'planned' }), info }; } else if (next.builds[p]) { const { info: _gone, ...rest } = next.builds[p]; next.builds[p] = rest; }
    });
    // Release history: same version updates its entry, a new version is added, earlier entries stay.
    next.versions = (next.versions || []).slice();
    if (m.version) {
      const i = next.versions.findIndex((x) => x.version === m.version);
      if (i >= 0) { const old = next.versions[i]; next.versions[i] = { ...old, date: m.release.date || old.date || null, notes: m.release.changes.length ? m.release.changes : old.notes || [] }; if (channel && channel !== (old.channel || 'stable')) next.versions[i].channel = channel; }
      else next.versions.unshift({ version: m.version, date: m.release.date || null, channel: channel || 'beta', notes: m.release.changes });
    }
    return next;
  }


  /* ---------- saved versions of the details (last 10), so a bad paste can be undone ---------- */
  const SNAP_KEYS = ['title', 'tagline', 'description', 'longDescription', 'genre', 'tags', 'features', 'controls', 'installation', 'knownIssues', 'engine', 'engineVersion', 'status', 'requirementsInfo', 'testing', 'cover', 'trailer'];
  function snapshotOf(g) {
    const fields = {}; SNAP_KEYS.forEach((k) => { if (g[k] !== undefined) fields[k] = JSON.parse(JSON.stringify(g[k])); });
    fields.infos = {}; DEVICES.forEach((p) => { if (g.builds?.[p]?.info) fields.infos[p] = JSON.parse(JSON.stringify(g.builds[p].info)); });
    return { at: new Date().toISOString(), version: g.versions?.[0]?.version || null, fields };
  }
  /** Add a snapshot of `prev` to the history carried by `next`, skipping it when nothing changed since the last one. */
  function pushHistory(prev, next) {
    const list = (prev.detailsHistory || []).slice(); const snap = snapshotOf(prev);
    if (!list.length || JSON.stringify(list[0].fields) !== JSON.stringify(snap.fields)) list.unshift(snap);
    next.detailsHistory = list.slice(0, 10); return next;
  }
  function restoreSnapshot(g, f) {
    const next = { ...g, builds: { ...(g.builds || {}) } };
    SNAP_KEYS.forEach((k) => { if (f[k] === undefined) delete next[k]; else next[k] = JSON.parse(JSON.stringify(f[k])); });
    DEVICES.forEach((p) => {
      if (!next.builds[p]) { if (f.infos?.[p]) next.builds[p] = { status: 'planned', info: JSON.parse(JSON.stringify(f.infos[p])) }; return; }
      const { info: _drop, ...rest } = next.builds[p]; next.builds[p] = f.infos?.[p] ? { ...rest, info: JSON.parse(JSON.stringify(f.infos[p])) } : rest;
    });
    return next;
  }

  /* ---------- checklist before publishing. level "block" = the server will refuse; "warn" = worth fixing ---------- */
  function readiness(g) {
    const out = []; const add = (level, text, tab) => out.push({ level, text, tab });
    const empty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
    if (empty(g.title)) add('block', 'Add a title.', 'basics');
    if (empty(g.description) && empty(g.longDescription)) add('block', 'Add a description. The server will not publish without one.', 'basics');
    if (empty(g.tagline)) add('warn', 'Add a one-line tagline.', 'basics');
    if (empty(g.genre)) add('warn', 'Add at least one genre.', 'basics');
    if (!g.version && empty(g.versions)) add('warn', 'No version recorded yet.', 'basics');
    if (empty(g.cover)) add('warn', 'Add a cover image.', 'media');
    if (!(g.media || []).some((x) => x.type === 'image')) add('warn', 'Add at least one screenshot.', 'media');
    const builds = g.builds || {};
    const live = DEVICES.filter((p) => builds[p]?.status === 'available' || builds[p]?.status === 'beta');
    DEVICES.forEach((p) => { if (builds[p]?.info?.available === true && !live.includes(p)) add('warn', `${p[0].toUpperCase() + p.slice(1)} is marked available but no build has been uploaded.`, 'platforms'); });
    if (g.status === 'released' && !live.length) add('warn', 'The status says released, but no build has been uploaded.', 'platforms');
    if (empty(g.installation)) add('warn', 'Add installation steps.', 'page');
    if (empty(g.controls)) add('warn', 'Add controls.', 'page');
    if (empty(g.features)) add('warn', 'List the features that exist in this build.', 'page');
    const r = g.requirementsInfo; if (!r || (empty(r.minimum) && empty(r.recommended))) add('warn', 'System requirements are not specified. The page will say so.', 'reqs');
    else if (!r.evidence || r.evidence === 'unknown') add('warn', 'Say how reliable the requirements are (evidence).', 'reqs');
    const v = (g.versions || [])[0];
    if (v && !v.date) add('warn', 'The latest version has no release date.', 'release');
    if (v && !(v.notes || []).length) add('warn', 'The latest version has no release notes.', 'release');
    if (v && g.status === 'released' && v.channel && v.channel !== 'stable') add('warn', `The latest version is a ${v.channel} release but the status is released. Choose "stable" only once it is confirmed stable.`, 'release');
    return out;
  }

  const EXAMPLE = { schemaVersion: 1, title: '', slug: '', tagline: '', description: '', genre: [], tags: [], engine: { name: '', version: '' }, version: '1.0.0', status: 'in-development', platforms: [],
    builds: { android: { available: false, filename: null, packageId: null, versionCode: null, minSdk: null, targetSdk: null, architectures: [] }, windows: { available: false, filename: null, architecture: null, requirements: {} }, linux: { available: false, filename: null, architecture: null, requirements: {} } },
    requirements: { minimum: {}, recommended: {}, evidence: 'unknown' }, features: [], controls: {}, installation: [], knownIssues: [], media: { cover: null, screenshots: [], trailer: null }, release: { date: null, changes: [] }, testing: { testedPlatforms: [], notes: [] } };
  const exampleText = () => JSON.stringify(EXAMPLE, null, 2);
  const promptText = () => `Produce the "game details" text block (JSON, schemaVersion 1) for this game, for the Chaos Games admin "Paste game details" box.

Rules
- Output only valid JSON in one code block.
- "title" is the display name. "slug" is the unique game ID: lowercase letters, numbers and single hyphens, max 60 characters, derived from the title. Never change a published game's slug.
- "version" is this build's exact version. Do not change the project's version yourself; ask if it is unclear.
- Name builds <slug>-<version>-android.apk, <slug>-<version>-windows.exe and <slug>-<version>-linux.x86_64, and put the same name in builds.<platform>.filename.
- Only include facts you can read from the project (settings, export presets, manifests, source). Use null, [] or "unknown" for anything not established. Never guess RAM, CPU, GPU, storage, OS support or performance.
- requirements.evidence is one of: unknown, binary-metadata, project-config, readme, developer-confirmed, qa-tested.
- Keep each platform separate. Do not copy values between platforms.
- Only list features and controls that exist in this build. "testing" may only contain tests that were actually run.
- No API keys, secrets, private links or credentials.
- status is one of: in-development, announced, early-access, released.

Schema:
${exampleText()}`;

  return { snapshotOf, pushHistory, restoreSnapshot, readiness, exampleText, promptText, STATUSES, DEVICES, KNOWN_PLATFORMS, EVIDENCE, EVIDENCE_TEXT, EVIDENCE_LABEL, VERSION_RE, SLUG_RE, parseText, validate, saveProblems, emptyModel, modelFromGame, applyToGame, matchBuildFilename, kvToText, textToKv, controlsToText, textToControls, linesToList, csvToList };
});
