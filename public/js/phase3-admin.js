(() => {
  const gate = document.getElementById('phaseGate');
  const app = document.getElementById('phaseAdmin');
  if (!gate || !app) return;

  const KEY = sessionStorage.getItem('cg-admin') || '';
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const pause = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
  const formData = (form) => Object.fromEntries(new FormData(form).entries());

  async function A(path, method = 'GET', body) {
    const verb = method.toUpperCase();
    const retryable = verb === 'GET';
    let lastError;
    for (let attempt = 0; attempt < (retryable ? 2 : 1); attempt++) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      const headers = { 'x-cg': '1', 'Accept': 'application/json' };
      if (KEY) headers['x-admin-key'] = KEY;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      try {
        const response = await fetch('/api/admin/' + path, {
          method: verb, credentials: 'same-origin', cache: 'no-store',
          headers, body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(data.error || 'Request failed (' + response.status + ').');
          error.status = response.status;
          if (retryable && attempt === 0 && [502, 503, 504].includes(response.status)) {
            lastError = error;
            await pause(500);
            continue;
          }
          throw error;
        }
        return data;
      } catch (error) {
        lastError = error;
        if (!retryable || attempt > 0 || (error.status && ![502, 503, 504].includes(error.status))) throw error;
        await pause(500);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    throw lastError || new Error('The request could not be completed.');
  }

  function flash(form, message, error = false) {
    const output = form.querySelector('.msg');
    if (!output) return;
    output.textContent = message;
    output.classList.toggle('is-error', Boolean(error));
    output.setAttribute('role', error ? 'alert' : 'status');
  }
  function setLoadError(id, error) {
    const box = document.getElementById(id);
    if (!box) return;
    const message = esc(error.message || 'This section could not load.');
    if (id === 'creatorContentForm') {
      const output = box.querySelector('.msg');
      if (output) output.innerHTML = message + ' <button class="btn btn--outline btn--sm" type="button" data-reload="' + esc(id) + '">Retry</button>';
      return;
    }
    box.innerHTML = '<p class="phase-load-error" role="alert">' + message +
      ' <button class="btn btn--outline btn--sm" type="button" data-reload="' + esc(id) + '">Retry</button></p>';
  }
  function iso(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('Enter a valid date and time.');
    return date.toISOString();
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function busy(button, state) {
    if (!button) return;
    if (state) {
      button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.textContent = 'Working…';
    } else {
      button.disabled = false;
      if (button.dataset.originalText) button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }

  async function loadEvents() {
    const box = document.getElementById('adminEvents');
    const data = await A('events');
    box.innerHTML = (data.events || []).map((event) => {
      const slug = esc(event.slug);
      const status = String(event.status || 'draft');
      return '<article class="phase-row"><div class="phase-row__head"><div><strong>' + esc(event.title) +
        '</strong><div class="phase-help">' + esc(status) + ' · ' + esc(event.participants) +
        ' participants · ' + esc(event.winners) + ' winners</div></div><div class="phase-row__actions">' +
        '<button class="btn btn--outline btn--sm" type="button" data-event="' + slug + '">Registrations</button>' +
        (status === 'completed' ? '' : '<button class="btn btn--outline btn--sm" type="button" data-event-status="' + slug +
          '" data-next-status="' + (status === 'open' ? 'closed' : 'open') + '">' +
          (status === 'open' ? 'Close registration' : 'Open registration') + '</button>') +
        '</div></div><div id="event-' + slug + '" class="phase-detail"></div></article>';
    }).join('') || '<p class="muted">No events have been created yet.</p>';
  }

  async function showRegistrations(slug) {
    const box = document.getElementById('event-' + slug);
    if (!box) return;
    box.innerHTML = '<p class="phase-help" role="status">Loading registrations…</p>';
    try {
      const data = await A('events/' + encodeURIComponent(slug) + '/registrations');
      const registrations = data.registrations || [];
      const awards = data.awards || [];
      box.innerHTML = '<h3>Participants <span class="phase-count">' + registrations.length + '</span></h3>' +
        (registrations.map((registration) => '<div class="phase-row"><strong>' + esc(registration.name) +
          '</strong><div class="phase-help">' + esc(registration.email) + ' · In-game: ' +
          esc(registration.in_game_name) + (registration.team_name ? ' · Team: ' + esc(registration.team_name) : '') +
          ' · ' + esc(registration.status) + (registration.email_verified_at ? ' · Email verified' : ' · Email not verified') +
          '</div>' + (registration.status === 'winner' ? '<span class="phase-help">Winner selected</span>' :
            '<button class="btn btn--outline btn--sm" type="button" data-winner="' + esc(slug) +
            '" data-user="' + esc(registration.user_id) + '">Select as winner</button>') + '</div>').join('') ||
          '<p class="phase-help">No registrations yet.</p>') +
        '<h3 class="phase-detail__heading">Draw winners</h3>' +
        '<div class="phase-row"><div class="phase-help">Fill the remaining winner places automatically. Only email-verified, non-banned players are eligible. Every draw is saved in an audit log.</div>' +
        '<button class="btn btn--ink btn--sm" type="button" data-draw="' + esc(slug) + '" data-mode="random">Random draw</button> ' +
        '<button class="btn btn--outline btn--sm" type="button" data-draw="' + esc(slug) + '" data-mode="leaderboard">Top scores</button></div>' +
        ((data.draws || []).map((d) => '<p class="phase-help">' + esc(new Date(d.created_at).toLocaleString()) + ' · ' + esc(d.mode) + ': ' + (d.picked || []).map((p) => esc(p.inGameName) + (p.score ? ' (' + esc(p.score) + ')' : '')).join(', ') + '</p>').join('')) +
        '<h3 class="phase-detail__heading">Non-cash rewards</h3>' +
        (awards.map((award) => '<div class="phase-row"><strong>' + esc(award.reward_title) +
          '</strong><div class="phase-help">' + esc(award.name) + ' · ' + esc(award.status) +
          ' · ' + esc(award.reward_type) + '</div>' +
          (award.status === 'pending' ? '<button class="btn btn--ink btn--sm" type="button" data-grant="' + esc(slug) +
            '" data-award="' + esc(award.id) + '">Grant reward</button>' : '') +
          (award.status === 'granted' ? '<button class="btn btn--outline btn--sm" type="button" data-revoke="' + esc(slug) +
            '" data-award="' + esc(award.id) + '">Revoke</button>' : '') + '</div>').join('') ||
          '<p class="phase-help">No rewards have been generated yet.</p>');
    } catch (error) {
      box.innerHTML = '<p class="phase-load-error" role="alert">' + esc(error.message) +
        ' <button class="btn btn--outline btn--sm" type="button" data-event="' + esc(slug) + '">Retry</button></p>';
    }
  }

  async function loadCreators() {
    const data = await A('creators');
    const box = document.getElementById('adminCreators');
    box.innerHTML = (data.creators || []).map((creator) => '<article class="phase-row"><strong>' +
      esc(creator.display_name) + '</strong> · @' + esc(creator.handle) +
      '<div class="phase-help">' + esc(creator.email) + ' · ' + (creator.active ? 'Active' : 'Disabled') +
      '</div><div class="phase-row__actions"><button class="btn btn--outline btn--sm" type="button" data-creator="' +
      esc(creator.user_id) + '" data-active="' + (!creator.active) + '">' +
      (creator.active ? 'Disable profile' : 'Enable profile') + '</button> <a href="/creator">Creator dashboard</a></div></article>').join('') ||
      '<p class="phase-empty">No creator profiles yet. Add one using the form above.</p>';
  }

  async function loadCreatorContent() {
    const data = await A('creator-content');
    const creator = document.getElementById('creatorPostUser');
    const post = document.getElementById('creatorPostId');
    creator.innerHTML = '<option value="">Not assigned</option>' + (data.creators || []).map((item) =>
      '<option value="' + esc(item.user_id) + '">' + esc(item.display_name) + ' (@' + esc(item.handle) + ')</option>').join('');
    const status = document.querySelector('#creatorContentForm .msg');
    if (status) { status.textContent = ''; status.classList.remove('is-error'); }
    post.innerHTML = '<option value="">Choose a devlog</option>' + (data.posts || []).map((item) =>
      '<option value="' + esc(item.id) + '" data-owner="' + esc(item.owner_id || '') + '">' +
      esc(item.title || item.id) + '</option>').join('');
    if (!post.dataset.bound) {
      post.dataset.bound = '1';
      post.addEventListener('change', () => {
        const selected = post.selectedOptions[0];
        creator.value = selected && selected.dataset.owner || '';
      });
    }
  }

  async function loadChallenges() {
    const data = await A('challenges');
    const box = document.getElementById('adminChallenges');
    box.innerHTML = (data.challenges || []).map((challenge) => '<article class="phase-row"><strong>' +
      esc(challenge.challenge_date) + '</strong> · ' + esc(challenge.title) +
      '<div class="phase-help">' + (challenge.active ? 'Active' : 'Paused') + ' · ' + esc(challenge.body) +
      ' · Delivery at 12:00 UTC</div><button class="btn btn--outline btn--sm" type="button" data-del-challenge="' +
      esc(challenge.challenge_date) + '">Delete</button></article>').join('') ||
      '<p class="phase-empty">No challenges scheduled yet.</p>';
  }

  async function loadPush() {
    const data = await A('push/stats');
    const stats = data.stats || {};
    document.getElementById('pushStats').innerHTML =
      '<div class="phase-metrics"><div><strong>' + esc(stats.verified_devices || 0) +
      '</strong><span>Verified devices</span></div><div><strong>' + esc(stats.verified_users || 0) +
      '</strong><span>Verified accounts</span></div><div><strong>' + esc(stats.delivered_today || 0) +
      '</strong><span>Accepted today</span></div></div><p class="phase-help phase-note">Accepted by the push service; this does not confirm that an alert was opened.</p>';
  }

  const reloaders = {
    adminEvents: loadEvents, adminCreators: loadCreators, creatorContentForm: loadCreatorContent,
    adminChallenges: loadChallenges, pushStats: loadPush
  };

  async function loadSection(id, loader) {
    try { await loader(); }
    catch (error) { setLoadError(id, error); }
  }

  async function boot() {
    try {
      const who = await A('whoami');
      if (!who.admin) throw new Error('Full administrator access is required.');
      gate.hidden = true;
      app.hidden = false;

      const dateInput = document.querySelector('#challengeForm [name="date"]');
      if (dateInput && !dateInput.value) dateInput.value = today();

      try {
        const response = await fetch('/api/site', { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) throw new Error('Could not load the game list.');
        const site = await response.json();
        const gameSelect = document.getElementById('rewardGame');
        gameSelect.innerHTML = '<option value="">Choose a game</option>' +
          (site.games || []).map((game) => '<option value="' + esc(game.slug) + '">' + esc(game.title) + '</option>').join('');
      } catch (error) {
        const select = document.getElementById('rewardGame');
        select.innerHTML = '<option value="">Game list unavailable — retry the page</option>';
        select.disabled = true;
        const status = document.getElementById('rewardGameStatus');
        if (status) status.textContent = error.message || 'The game list could not load.';
      }

      await Promise.all([
        loadSection('adminEvents', loadEvents),
        loadSection('adminCreators', loadCreators),
        loadSection('creatorContentForm', loadCreatorContent),
        loadSection('adminChallenges', loadChallenges),
        loadSection('pushStats', loadPush)
      ]);
    } catch (error) {
      gate.innerHTML = '<p role="alert">' + esc(error.message) +
        '</p><a class="btn btn--ink" href="/admin">Open the studio dashboard and sign in</a>';
    }
  }

  function syncRewardFields() {
    const form = document.getElementById('eventForm');
    const type = form.elements.rewardType.value;
    const gameLabel = form.elements.rewardGame.closest('label');
    const featureLabel = form.elements.rewardFeature.closest('label');
    const needsGame = type !== 'custom';
    const needsFeature = type === 'premium_feature';
    gameLabel.hidden = !needsGame;
    featureLabel.hidden = !needsFeature;
    form.elements.rewardGame.required = needsGame;
    form.elements.rewardFeature.required = needsFeature;
  }

  document.getElementById('eventForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const data = formData(form);
    try {
      ['registrationOpensAt', 'registrationClosesAt', 'startsAt', 'endsAt'].forEach((key) => { data[key] = iso(data[key]); });
      data.maxParticipants = data.maxParticipants ? Number(data.maxParticipants) : null;
      data.winnerCount = Number(data.winnerCount || 1);
      busy(button, true);
      await A('events', 'POST', data);
      form.reset();
      form.elements.status.value = 'draft';
      form.elements.winnerCount.value = '1';
      syncRewardFields();
      flash(form, 'Event created as a draft. Open registration when you are ready.');
      await loadEvents();
    } catch (error) { flash(form, error.message, true); }
    finally { busy(button, false); }
  });

  document.getElementById('creatorForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const data = formData(form);
    data.games = data.games ? data.games.split(',').map((value) => value.trim()).filter(Boolean) : [];
    try {
      busy(button, true);
      await A('creators', 'POST', data);
      form.reset();
      flash(form, 'Creator profile saved.');
      await Promise.all([loadCreators(), loadCreatorContent()]);
    } catch (error) { flash(form, error.message, true); }
    finally { busy(button, false); }
  });

  document.getElementById('creatorContentForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const postId = document.getElementById('creatorPostId').value;
    const creatorId = document.getElementById('creatorPostUser').value;
    if (!postId) { flash(form, 'Choose a devlog first.', true); return; }
    try {
      busy(button, true);
      await A('creator-content/' + encodeURIComponent(postId), 'PATCH', { userId: creatorId || null });
      flash(form, 'Devlog ownership updated.');
      await loadCreatorContent();
    } catch (error) { flash(form, error.message, true); }
    finally { busy(button, false); }
  });

  document.getElementById('challengeForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const data = formData(form);
    data.active = form.elements.active.checked;
    try {
      busy(button, true);
      await A('challenges', 'POST', data);
      flash(form, 'Daily challenge scheduled. Verified devices receive it at 12:00 UTC on that date.');
      await loadChallenges();
    } catch (error) { flash(form, error.message, true); }
    finally { busy(button, false); }
  });

  document.addEventListener('click', async (event) => {
    const target = event.target.closest('button');
    if (!target || target.disabled) return;
    const reload = target.dataset.reload;
    if (reload && reloaders[reload]) { await loadSection(reload, reloaders[reload]); return; }

    const eventButton = target.closest('[data-event]');
    const eventStatus = target.closest('[data-event-status]');
    const draw = target.closest('[data-draw]');
    const winner = target.closest('[data-winner]');
    const grant = target.closest('[data-grant]');
    const revoke = target.closest('[data-revoke]');
    const creator = target.closest('[data-creator]');
    const removeChallenge = target.closest('[data-del-challenge]');
    try {
      if (eventButton) await showRegistrations(eventButton.dataset.event);
      if (eventStatus) {
        busy(eventStatus, true);
        await A('events/' + encodeURIComponent(eventStatus.dataset.eventStatus), 'PATCH', { status: eventStatus.dataset.nextStatus });
        await loadEvents();
      }
      if (draw) {
        let body = { mode: draw.dataset.mode };
        if (draw.dataset.mode === 'leaderboard') {
          const game = window.prompt('Game slug whose leaderboard decides the winners (scores during the event window count):', '');
          if (!game) return;
          body.game = game.trim();
        }
        if (!window.confirm('Run the ' + (draw.dataset.mode === 'random' ? 'random draw' : 'top-scores draw') + ' and create pending rewards for the winners?')) return;
        busy(draw, true);
        const result = await A('events/' + encodeURIComponent(draw.dataset.draw) + '/draw', 'POST', body);
        window.alert('Winners: ' + (result.picked || []).map((p) => p.inGameName).join(', '));
        await loadEvents();
        await showRegistrations(draw.dataset.draw);
      }
      if (winner) {
        if (!window.confirm('Select this participant as a winner and create their pending reward?')) return;
        busy(winner, true);
        await A('events/' + encodeURIComponent(winner.dataset.winner) + '/registrations/' +
          encodeURIComponent(winner.dataset.user), 'PATCH', { status: 'winner' });
        await loadEvents();
        await showRegistrations(winner.dataset.winner);
      }
      if (grant) {
        if (!window.confirm('Grant this non-cash reward to the account?')) return;
        busy(grant, true);
        const result = await A('events/' + encodeURIComponent(grant.dataset.grant) + '/rewards/' +
          encodeURIComponent(grant.dataset.award) + '/grant', 'POST', {});
        await showRegistrations(grant.dataset.grant);
        if (result.emailStatus === 'held') window.alert('Reward granted. Email delivery is not configured, so no email was queued.');
      }
      if (revoke) {
        if (!window.confirm('Revoke this granted reward? The account will lose this entitlement.')) return;
        busy(revoke, true);
        await A('events/' + encodeURIComponent(revoke.dataset.revoke) + '/rewards/' +
          encodeURIComponent(revoke.dataset.award) + '/revoke', 'POST', { note: 'Revoked by administrator' });
        await showRegistrations(revoke.dataset.revoke);
      }
      if (creator) {
        busy(creator, true);
        await A('creators/' + encodeURIComponent(creator.dataset.creator), 'PATCH', { active: creator.dataset.active === 'true' });
        await Promise.all([loadCreators(), loadCreatorContent()]);
      }
      if (removeChallenge) {
        if (!window.confirm('Delete this scheduled daily challenge?')) return;
        busy(removeChallenge, true);
        await A('challenges/' + encodeURIComponent(removeChallenge.dataset.delChallenge), 'DELETE');
        await loadChallenges();
      }
    } catch (error) {
      window.alert(error.message || 'The action could not be completed.');
    } finally {
      busy(target, false);
    }
  });

  const rewardType = document.querySelector('#eventForm [name="rewardType"]');
  rewardType.addEventListener('change', syncRewardFields);
  syncRewardFields();
  boot();
})();