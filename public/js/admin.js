/* Chaos Games admin panel */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let KEY = sessionStorage.getItem('cg-admin') || '';
  let STAFF_MODE=false, STAFF=null;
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
      [dl, 'Downloads'], [wl, 'Wishlists'], [INBOX.subscribers.length, 'Subscribers'], [INBOX.notificationQu¶»§q«^