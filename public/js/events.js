(() => {
  const root = document.getElementById('eventsList');
  const message = document.getElementById('eventsMessage');
  if (!root) return;

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  const parsedDate = (value) => {
    if (!value) return null;
    const time = new Date(value).getTime();
    return Number.isFinite(time) ? time : NaN;
  };
  const date = (value) => {
    if (!value) return 'To be announced';
    const time = parsedDate(value);
    return Number.isFinite(time) ? new Date(time).toLocaleString() : 'Schedule to be confirmed';
  };

  async function api(path, options) {
    const o = options || {};
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const headers = { Accept: 'application/json', 'x-cg': '1' };
      if (o.body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(path, {
        method: o.method || 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || 'Could not complete that request (HTTP ' + response.status + ').');
        error.status = response.status;
        throw error;
      }
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The request took too long. Please try again.');
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function note(text, error) {
    if (!message) return;
    message.textContent = text || '';
    message.classList.toggle('is-error', Boolean(error));
    message.setAttribute('role', error ? 'alert' : 'status');
  }

  function eventState(event, now) {
    const opens = parsedDate(event.registrationOpensAt);
    const closes = parsedDate(event.registrationClosesAt);
    const starts = parsedDate(event.startsAt);
    const ends = parsedDate(event.endsAt);
    const invalidSchedule = [opens, closes, starts, ends].some((v) => Number.isNaN(v));
    const full = Boolean(event.maxParticipants) && Number(event.participants || 0) >= Number(event.maxParticipants);

    if (event.status === 'completed' || (Number.isFinite(ends) && ends < now)) {
      return { label: 'Completed', canRegister: false, reason: 'This event has ended.', full };
    }
    if (event.status === 'draft') {
      return { label: 'Not published', canRegister: false, reason: 'This event is not open to the public yet.', full };
    }
    if (invalidSchedule) {
      return { label: 'Schedule unavailable', canRegister: false, reason: 'The event schedule needs to be checked by the organiser.', full };
    }
    if (event.status === 'closed') {
      return { label: 'Registration closed', canRegister: false, reason: 'Registration is closed for this event.', full };
    }
    if (event.status !== 'open') {
      return { label: 'Unavailable', canRegister: false, reason: 'Registration is not available right now.', full };
    }
    if (opens !== null && opens > now) {
      return { label: 'Opens soon', canRegister: false, reason: 'Registration has not opened yet.', full };
    }
    if (closes !== null && closes < now) {
      return { label: 'Registration closed', canRegister: false, reason: 'The registration deadline has passed.', full };
    }
    if (starts !== null && starts <= now) {
      return { label: 'Event started', canRegister: false, reason: 'This event has already started.', full };
    }
    if (full) {
      return { label: 'Full', canRegister: false, reason: 'The participant limit has been reached.', full };
    }
    return { label: 'Registration open', canRegister: true, reason: '', full };
  }

  function render(events, me) {
    const visible = (Array.isArray(events) ? events : []).filter((event) =>
      event && event.status !== 'draft'
    );
    if (!visible.length) {
      root.innerHTML = '<div class="eng-empty"><p>No public events are available right now.</p><p class="fine">Check again soon for new community events.</p></div>';
      return;
    }

    const now = Date.now();
    root.innerHTML = visible.map((event) => {
      const state = eventState(event, now);
      const participantCount = Number(event.participants || 0);
      const participantText = event.maxParticipants
        ? participantCount + ' / ' + esc(event.maxParticipants) + ' participants'
        : participantCount + ' participants';
      const statusClass = state.canRegister ? 'status--success' : '';
      const registration = event.registered
        ? '<span class="status status--success">Registered</span>' + (state.canRegister ? ' <button class="btn btn--outline btn--sm" type="button" data-cancel-reg="' + esc(event.slug) + '">Cancel my registration</button>' : '')
        : state.canRegister
          ? '<form class="eng-form" data-register="' + esc(event.slug) + '">' +
            '<label>In-game name<input name="inGameName" maxlength="40" value="' + esc(me && me.name || '') + '" required></label>' +
            '<label>Team name (optional)<input name="teamName" maxlength="60"></label>' +
            '<button class="btn btn--ink" type="submit">Register for free</button></form>'
          : '<span class="fine">' + esc(state.reason) + '</span>';

      const description = event.description && event.description !== event.summary
        ? '<div class="eng-event-description">' + esc(event.description).replace(/\n/g, '<br>') + '</div>' : '';
      return '<article class="eng-item">' +
        '<div class="eng-meta"><span class="status ' + statusClass + '">' + esc(state.label) + '</span><span>' + participantText + '</span></div>' +
        '<h2>' + esc(event.title || 'Community event') + '</h2>' +
        (event.summary ? '<p>' + esc(event.summary) + '</p>' : '') + description +
        '<div class="eng-meta"><span>Starts: ' + esc(date(event.startsAt)) + '</span><span>Registration closes: ' + esc(date(event.registrationClosesAt)) + '</span></div>' +
        '<p><strong>Reward:</strong> ' + esc(event.rewardTitle || 'Non-cash community reward') + '</p>' +
        (event.rewardDescription ? '<p>' + esc(event.rewardDescription) + '</p>' : '') +
        (Array.isArray(event.winners) && event.winners.length ? '<p class="eng-winners"><strong>Winners:</strong> ' + event.winners.map(esc).join(', ') + '</p>' : '') +
        registration + '</article>';
    }).join('');
  }

  async function load() {
    root.setAttribute('aria-busy', 'true');
    if (!root.dataset.loaded) root.innerHTML = '<p class="fine">Loading events…</p>';
    try {
      // Render event data immediately; profile lookup is optional and must not delay the page.
      const eventData = await api('/api/events');
      const events = eventData.events || [];
      render(events, null);
      root.dataset.loaded = '1';
      note('');
      api('/api/site').then((site) => {
        const name = site.me && site.me.name;
        if (!name) return;
        root.querySelectorAll('form[data-register] input[name="inGameName"]').forEach((input) => {
          if (!input.value && document.activeElement !== input) input.value = name;
        });
      }).catch((profileError) => {
        console.warn('[events] Could not load the signed-in profile:', profileError);
      });
    } catch (error) {
      if (!root.dataset.loaded) {
        root.innerHTML = '<div class="eng-load-error" role="alert"><p>Events could not be loaded.</p><p class="fine">' +
          esc(error.message) + '</p><button class="btn btn--outline btn--sm" type="button" data-events-retry>Try again</button></div>';
      } else {
        note('Could not refresh events. The last loaded information is still shown.', true);
      }
      console.error('[events] Load failed:', error);
    } finally {
      root.setAttribute('aria-busy', 'false');
    }
  }

  root.addEventListener('click', async (event) => {
    if (event.target.closest('[data-events-retry]')) { load(); return; }
    const cancel = event.target.closest('[data-cancel-reg]');
    if (!cancel || !(await C.confirm('Cancel your registration for this event?', 'Cancel event registration', { confirmLabel: 'Cancel registration', danger: true }))) return;
    cancel.disabled = true;
    api('/api/events/' + encodeURIComponent(cancel.dataset.cancelReg) + '/register', { method: 'DELETE' })
      .then(() => { note('Your registration was cancelled.'); return load(); })
      .catch((error) => { note(error.message, true); cancel.disabled = false; });
  });

  root.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-register]');
    if (!form) return;
    event.preventDefault();
    const slug = form.dataset.register;
    const submit = form.querySelector('button[type="submit"]');
    if (!submit || submit.disabled) return;
    submit.disabled = true;
    submit.textContent = 'Registering…';
    try {
      await api('/api/events/' + encodeURIComponent(slug) + '/register', {
        method: 'POST',
        body: {
          inGameName: form.elements.inGameName.value,
          teamName: form.elements.teamName.value
        }
      });
      note('Your free event registration is confirmed.');
      await load();
    } catch (error) {
      if (error.status === 401 || error.message.toLowerCase().includes('verify')) {
        note(error.status === 401
          ? 'Please sign in to register for this event.'
          : 'Please verify your email in your account before registering.', true);
        location.href = '/account?next=%2Fevents';
      } else {
        note(error.message, true);
        submit.disabled = false;
        submit.textContent = 'Register for free';
      }
    }
  });

  // Refresh date-based labels periodically, but never erase a registration form being edited.
  const hasUnsavedRegistration = () => Array.from(root.querySelectorAll('form[data-register]')).some((form) =>
    form.dataset.dirty === '1' || form.contains(document.activeElement)
  );
  root.addEventListener('input', (event) => {
    const form = event.target.closest('form[data-register]');
    if (form) form.dataset.dirty = '1';
  });
  load();
  window.setInterval(() => { if (!document.hidden && !hasUnsavedRegistration()) load(); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !hasUnsavedRegistration()) load();
  });
})();