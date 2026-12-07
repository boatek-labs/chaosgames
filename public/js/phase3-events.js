(() => {
  const root = document.getElementById('eventsList');
  const message = document.getElementById('eventsMessage');
  if (!root) return;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = (v) => v ? new Date(v).toLocaleString() : 'To be announced';
  async function api(path, options) {
    const o = options || {};
    const r = await fetch(path, { method:o.method || 'GET', credentials:'same-origin',
      headers:o.body ? {'Content-Type':'application/json','x-cg':'1'} : {},
      body:o.body ? JSON.stringify(o.body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'Could not complete that request.'); e.status = r.status; throw e; }
    return j;
  }
  function note(text, error) {
    message.textContent = text;
    message.classList.toggle('is-error', Boolean(error));
  }
  function render(events, me) {
    if (!events.length) { root.innerHTML = '<p class="muted">No public events are available right now. Check again soon.</p>'; return; }
    root.innerHTML = events.map((e) => {
      const full = e.maxParticipants && e.participants >= e.maxParticipants;
      const now = Date.now();
      const open = e.status === 'open' && !full &&
        (!e.registrationOpensAt || new Date(e.registrationOpensAt).getTime() <= now) &&
        (!e.registrationClosesAt || new Date(e.registrationClosesAt).getTime() >= now) &&
        (!e.startsAt || new Date(e.startsAt).getTime() >= now);
      const button = e.registered ? '<span class="status status--success">Registered</span>'
        : open ? '<form class="phase3-form" data-register="' + esc(e.slug) + '"><label>In-game name<input name="inGameName" maxlength="40" value="' + esc(me && me.name || '') + '" required></label><label>Team name (optional)<input name="teamName" maxlength="60"></label><button class="btn btn--ink" type="submit">Register for free</button></form>'
        : '<span class="fine">' + (full ? 'Participant limit reached' : 'Registration closed') + '</span>';
      return '<article class="phase3-item"><div class="phase3-meta"><span>' + esc(e.status) + '</span><span>' + esc(e.participants) + (e.maxParticipants ? ' / ' + esc(e.maxParticipants) : '') + ' participants</span></div>' +
        '<h2>' + esc(e.title) + '</h2><p>' + esc(e.summary || e.description || '') + '</p><p class="phase3-meta"><span>Starts: ' + esc(date(e.startsAt)) + '</span>' +
        '<span>Registration closes: ' + esc(date(e.registrationClosesAt)) + '</span></p><p><strong>Reward:</strong> ' + esc(e.rewardTitle || 'Non-cash community reward') +
        '</p><p>' + esc(e.rewardDescription || '') + '</p>' + button + '</article>';
    }).join('');
  }
  async function load() {
    try {
      const [events, site] = await Promise.all([api('/api/events'), api('/api/site')]);
      render(events.events || [], site.me || null);
    } catch (e) { root.innerHTML = '<p class="muted">Events could not be loaded. Please refresh the page.</p>'; note(e.message, true); }
  }
  root.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-register]');
    if (!form) return;
    event.preventDefault();
    const slug = form.dataset.register;
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true; submit.textContent = 'Registering…';
    try {
      await api('/api/events/' + encodeURIComponent(slug) + '/register', {method:'POST',body:{
        inGameName:form.elements.inGameName.value, teamName:form.elements.teamName.value
      }});
      note('Your free event registration is confirmed.');
      await load();
    } catch (e) {
      if (e.status === 401) location.href = '/account?next=%2Fevents';
      else if (e.message.toLowerCase().includes('verify')) { note('Please verify your email in your account before registering.', true); location.href = '/account?next=%2Fevents'; }
      else { note(e.message, true); submit.disabled = false; submit.textContent = 'Register for free'; }
    }
  });
  load();
})();