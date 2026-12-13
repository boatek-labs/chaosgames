(() => {
  const box = document.getElementById('creatorBox');
  if (!box) return;

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));

  const pause = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

  async function api(path) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(path, {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = new Error(data.error || 'Could not load creator data.');
          error.status = response.status;
          if (attempt === 0 && [502, 503, 504].includes(response.status)) {
            lastError = error;
            await pause(650);
            continue;
          }
          throw error;
        }
        return data;
      } catch (error) {
        lastError = error;
        if (attempt > 0 || (error.status && ![502, 503, 504].includes(error.status))) throw error;
        await pause(650);
      } finally {
        window.clearTimeout(timeout);
      }
    }
    throw lastError || new Error('Could not load creator data.');
  }

  const stat = (label, value) => `
    <div class="creator-stat">
      <strong>${esc(value ?? 0)}</strong>
      <span>${esc(label)}</span>
    </div>`;

  function renderError(error) {
    const signedOut = error.status === 401;
    const noAccess = error.status === 403;
    const title = signedOut ? 'Sign in to view your studio' : noAccess ? 'Creator access is not enabled' : 'Your dashboard could not load';
    const message = signedOut
      ? 'Sign in with the account connected to your creator profile.'
      : noAccess
        ? 'This account does not currently have an active creator profile. Contact the Chaos Games team if you think this is a mistake.'
        : 'The service may be temporarily unavailable. Your creator data has not been changed.';
    box.innerHTML = `
      <section class="creator-state" role="alert">
        <span class="creator-state__eyebrow">${signedOut || noAccess ? 'Account access' : 'Connection issue'}</span>
        <h2>${title}</h2>
        <p>${esc(message)}</p>
        <div class="creator-state__actions">
          ${signedOut ? '<a class="btn btn--ink" href="/account">Sign in</a>' : noAccess ? '' : '<button class="btn btn--ink" id="retryCreator" type="button">Try again</button>'}
        </div>
      </section>`;
    const retry = document.getElementById('retryCreator');
    if (retry) retry.addEventListener('click', boot);
  }

  async function copyReferral(url, button) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('Copy unavailable');
      }
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy unavailable';
    }
    window.setTimeout(() => { if (button.isConnected) button.textContent = 'Copy link'; }, 2200);
  }

  async function boot() {
    box.innerHTML = '<p class="creator-loading" role="status">Loading your creator studio…</p>';
    try {
      const data = await api('/api/creator/me');
      const profile = data.profile || {};
      const stats = data.stats || {};
      const referrals = data.referrals || {};
      const posts = Array.isArray(data.posts) ? data.posts : [];
      const referralUrl = String(referrals.url || '');

      box.innerHTML = `
        <section class="creator-overview" aria-label="Creator profile and referral link">
          <div class="creator-profile">
            <span class="creator-profile__handle">@${esc(profile.handle || 'creator')}</span>
            <h2>${esc(profile.display_name || 'Creator')}</h2>
            <p class="creator-profile__title">${esc(profile.title || 'Chaos Games creator')}</p>
            ${profile.bio ? `<p class="creator-profile__bio">${esc(profile.bio)}</p>` : ''}
          </div>
          <aside class="creator-referral">
            <span class="creator-referral__label">Your creator link</span>
            <h3>Bring your community in.</h3>
            <p>Share this link to attribute eligible new sign-ups to your creator account.</p>
            <div class="creator-referral__url">${esc(referralUrl || 'Referral link unavailable')}</div>
            <button class="btn btn--ink" id="copyReferral" type="button" ${referralUrl ? '' : 'disabled'}>Copy link</button>
          </aside>
        </section>

        <section class="creator-section creator-activity" aria-labelledby="creatorActivityTitle">
          <div class="creator-section__head">
            <div><span class="creator-section__eyebrow">Your numbers</span><h2 id="creatorActivityTitle">Activity overview</h2></div>
            <span class="fine">All-time creator activity</span>
          </div>
          <div class="creator-stats">
            ${stat('Published devlogs', stats.posts)}
            ${stat('Devlog views', stats.post_views)}
            ${stat('Comments', stats.comments)}
            ${stat('Event registrations', stats.event_entries)}
            ${stat('Event wins', stats.event_wins)}
            ${stat('Game downloads', stats.game_downloads)}
            ${stat('Referral visits', referrals.visits)}
            ${stat('Sign-ups', referrals.signups)}
            ${stat('Verified referrals', referrals.verifiedSignups)}
          </div>
        </section>

        <section class="creator-section creator-content" aria-labelledby="creatorContentTitle">
          <div class="creator-section__head">
            <div><span class="creator-section__eyebrow">Published work</span><h2 id="creatorContentTitle">Content you own</h2></div>
            <span class="fine">${posts.length} ${posts.length === 1 ? 'devlog' : 'devlogs'}</span>
          </div>
          <div class="creator-posts">
            ${posts.length ? posts.map((post) => `
              <article class="creator-post">
                <div><strong>${esc(post.title)}</strong><span class="fine">${esc(post.date || '')}</span></div>
                <a href="/devlog/${encodeURIComponent(post.slug || post.id)}">Read devlog <span aria-hidden="true">↗</span></a>
              </article>`).join('') : '<p class="creator-empty">Your published creator-owned devlogs will appear here.</p>'}
          </div>
        </section>`;

      const copyButton = document.getElementById('copyReferral');
      if (copyButton && referralUrl) {
        copyButton.addEventListener('click', () => copyReferral(referralUrl, copyButton));
      }
    } catch (error) {
      renderError(error);
    }
  }

  boot();
})();