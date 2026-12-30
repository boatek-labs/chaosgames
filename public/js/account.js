/* Account: sign in / create account / reset password / dashboard */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon } = C;
  const qs = new URLSearchParams(location.search);
  const resetToken = location.pathname.startsWith('/reset-password') ? qs.get('token') : null;
  const next = /^\/[^/]/.test(qs.get('next') || '') ? qs.get('next') : null;
  let mailEnabled = true;

  C.ready.then(() => { $('#loading').hidden = true; route(); whyNote(); });
  /* Sent here from a paid download link: say why, and that the purchase belongs to the account. */
  function whyNote() {
    const why = qs.get('why'); if (!why) return;
    const text = why === 'verify'
      ? 'Confirm your email address to download your game. Your purchase is saved on this account, so every new version stays free.'
      : 'Sign in or create an account to download. Your purchase is saved on your Chaos Games account, so use the same email each time and you never pay again for new versions.';
    const note = document.createElement('p'); note.className = 'msg msg--warn'; note.setAttribute('role', 'status'); note.style.margin = '0 0 16px'; note.textContent = text;
    ($('#authView').hidden ? $('#dashView') : $('#authView')).before(note);
  }

  function route() {
    if (resetToken) return showAuth('reset');
    if (C.state.me) return showDash();
    showAuth(qs.get('mode') === 'signup' || location.hash === '#signup' ? 'signup' : qs.get('mode') === 'signin' ? 'signin' : 'otp');
  }

  /* ---------- auth views ---------- */
  const forms = { otp: '#otpForm', signin: '#signinForm', signup: '#signupForm', forgot: '#forgotForm', reset: '#resetForm' };
  const copy = {
    otp: ['Sign in or join', 'One code, no password. Sync your wishlist, comment on games and join beta tests.'],
    signin: ['Welcome back', 'Sign in to sync your wishlist across devices and get an email when games launch.'],
    signup: ['Create your account', 'Free. Keep one wishlist on every device and choose which emails you get.'],
    forgot: ['Reset your password', ''],
    reset: ['Choose a new password', 'Pick something you don’t use on other sites.'],
  };
  function showAuth(view) {
    $('#dashView').hidden = true; $('#authView').hidden = false;
    Object.entries(forms).forEach(([k, sel]) => ($(sel).hidden = k !== view));
    $('.tabs', $('#authView')).hidden = !['signin', 'signup'].includes(view);
    $('#inviteBox').hidden = view !== 'otp';
    $$('#authView [role=tab]').forEach((t) => t.setAttribute('aria-selected', t.dataset.view === view));
    $('#authTitle').textContent = copy[view][0]; $('#authLead').textContent = copy[view][1]; $('#authLead').hidden = !copy[view][1];
    document.title = `${copy[view][0]} · Chaos Games`;
    if (view === 'signup' || view === 'signin') history.replaceState(null, '', location.pathname + location.search + (view === 'signup' ? '#signup' : ''));
  }
  document.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]'); if (v) { showAuth(v.dataset.view); $(`${forms[v.dataset.view]} input`)?.focus(); }
    const p = e.target.closest('[data-pw]');
    if (p) { const i = $('input', p.parentElement); const show = i.type === 'password'; i.type = show ? 'text' : 'password';
      p.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); $('use', p).setAttribute('href', show ? '#i-eye-off' : '#i-eye'); }
  });
  // arrow keys between the two tabs
  $('#authView .tabs').addEventListener('keydown', (e) => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const t = $(`#authView [role=tab][aria-selected=false]`); t.focus(); t.click(); });

  /* ---------- live password feedback ---------- */
  const COMMON = /^(password|12345678|qwerty|letmein|iloveyou|chaosgames|football|welcome|admin)/i;
  function strength(pw) {
    let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[a-z]/i.test(pw) && /\d/.test(pw)) s++; if (/[^a-z0-9]/i.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s++;
    if (COMMON.test(pw)) s = 1; return pw ? Math.max(1, s) : 0;
  }
  function livePw(form, { pwName = 'password', extra = () => ({}) } = {}) {
    const pw = form.elements[pwName]; const conf = form.elements.confirm; const meter = $('.meter', form); const match = $('[data-match]', form);
    const upd = () => {
      const v = pw.value; const x = extra();
      meter.dataset.s = strength(v);
      const own = [x.name, (x.email || '').split('@')[0]].filter((s) => s && s.length >= 3).some((s) => v.toLowerCase().includes(s.toLowerCase()));
      const checks = { len: v.length >= 8, mix: /[a-z]/i.test(v) && /\d/.test(v), own: v && !own, diff: v && v !== x.current };
      $$('.reqs [data-r]', form).forEach((li) => li.classList.toggle('ok', Boolean(checks[li.dataset.r])));
      if (conf.value) { const same = conf.value === v; match.textContent = same ? '✓ Passwords match' : 'Passwords don’t match yet'; match.style.color = same ? 'var(--ok-d, #0f8a55)' : 'var(--err)'; }
      else match.textContent = '';
    };
    form.addEventListener('input', upd);
  }
  function pwErrors(d, x = {}) {
    const e = {}; const v = d.password || '';
    if (v.length < 8) e.password = 'Use at least 8 characters.';
    else if (!(/[a-z]/i.test(v) && /\d/.test(v))) e.password = 'Include at least one letter and one number.';
    else if (COMMON.test(v)) e.password = 'That password is too common. Try something more unique.';
    else if (x.current !== undefined && v === x.current) e.password = 'Choose a password different from your current one.';
    if (d.confirm && d.confirm !== v) e.confirm = "Passwords don't match.";
    return e;
  }
  livePw($('#signupForm'), { extra: () => ({ name: $('#suName').value, email: $('#suEmail').value }) });
  livePw($('#resetForm'));
  livePw($('#pwForm'), { extra: () => ({ current: $('#cpCur').value }) });

  /* ---------- submit handlers ---------- */
  const localWish = () => [];
  async function signedIn(me, message) {
    C.state.me = me;
    try { const r = await C.api('me'); C.state.wishlist = new Set(r.wishlist); mailEnabled = r.mailEnabled; } catch { /* keep local */ }
    C.renderAccountChip(); C.emit(); C.announceSessionChange?.();
    if (next) { location.href = next; return; }
    await showDash(message); scrollTo(0, 0);
    if (invite) inviteFlow(); // signed in just now: show the accept button
  }
  C.wireForm($('#signinForm'), 'auth/signin', (r) => { signedIn(r.me, `Welcome back, ${r.me.name.split(' ')[0]}.`); return false; }, { transform: (d) => ({ ...d, wishlist: localWish() }) });
  C.wireForm($('#signupForm'), 'auth/signup', (r) => { signedIn(r.me, r.emailStatus === 'sent' ? 'Your account is ready. We sent a confirmation link to your email.' : 'Your account is ready, but the confirmation email is still queued. Check your inbox and spam folder, then use Resend if needed.'); return false; }, {
    transform: (d) => ({ ...d, terms: Boolean(d.terms), newsletter: Boolean(d.newsletter), wishlist: localWish() }),
    validate: (d) => { const e = pwErrors(d); if (d.name && d.name.trim().length < 2) e.name = 'Enter at least 2 characters.'; return e; },
  });
  C.wireForm($('#forgotForm'), 'auth/forgot', (r) => r.message);
  C.wireForm($('#resetForm'), 'auth/reset', () => {
    C.toast('Password updated. You’re signed in.'); setTimeout(() => (location.href = '/account?reset=1'), 600); return 'Password updated. Signing you in…';
  }, { transform: (d) => ({ ...d, token: resetToken }), validate: (d) => pwErrors(d) });

  /* ---------- email code sign-in ---------- */
  let otAvatar = 'r' + (1 + Math.floor(Math.random() * 12)); let otNew = false;
  const avPick = (el, cur, on) => { el.innerHTML = Array.from({ length: 12 }, (_, i) => `<button type="button" data-av="r${i + 1}" aria-pressed="${cur === 'r' + (i + 1)}" aria-label="Avatar ${i + 1}">${C.avatar('r' + (i + 1), '')}</button>`).join(''); el.onclick = (e) => { const b = e.target.closest('[data-av]'); if (!b) return; $$('[data-av]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); on(b.dataset.av); }; };
  const otf = $('#otpForm'); const step = (n) => { const show = (el, on) => { el.hidden = !on; el.style.display = on ? 'grid' : 'none'; }; show($('[data-step=email]', otf), n === 'email'); show($('[data-step=code]', otf), n === 'code'); };
  avPick($('#otAv'), otAvatar, (a) => (otAvatar = a));
  async function otpSend() { const r = await C.api('auth/otp/request', { method: 'POST', body: { email: otf.elements.email.value } }); otNew = r.newAccount; return r; }
  let otBusy = false;
  otf.addEventListener('submit', async (e) => {
    e.preventDefault(); if (otBusy) return; otBusy = true; setTimeout(() => { otBusy = false; }, 15000); const msg = $('.msg', otf); C.setMsg(otf, ''); C.setErrors(otf, {});
    const email = otf.elements.email.value.trim(); const btn = $('[type=submit]:not([hidden])', otf.querySelector('[data-step]:not([style*="none"])') || otf);
    try {
      if ($('[data-step=email]', otf).style.display !== 'none') {
        if (!/^\S+@\S+\.\S+$/.test(email)) return C.setErrors(otf, { email: 'Enter a valid email address.' });
        const r = await otpSend(); step('code'); $('#otNew').hidden = !r.newAccount; $('#otNew').style.display = r.newAccount ? 'grid' : 'none';
        $('#otSent').innerHTML = `${r.mailStatus === 'sent' ? 'We sent a code to' : r.mailEnabled ? 'Your code is queued for delivery to' : 'Email sending isn’t switched on yet, so no email was sent. Address:'} <b>${esc(email)}</b>. ${r.newAccount ? 'You’re new here, so choose a name below and we’ll create your account.' : 'Welcome back!'}`;
        $('#otCode').focus(); return;
      }
      const code = otf.elements.code.value.replace(/\D/g, '');
      if (code.length !== 6) return C.setErrors(otf, { code: 'Enter the 6-digit code from the email.' });
      if (otNew) { const errs = {}; if (otf.elements.name.value.trim().length < 2) errs.name = 'Enter your name.'; if (!otf.elements.terms.checked) { $('[data-e=terms]', otf).textContent = 'Please accept to continue.'; errs.terms = 1; } else $('[data-e=terms]', otf).textContent = ''; if (errs.name) return C.setErrors(otf, { name: errs.name }); if (errs.terms) return; }
      const r = await C.api('auth/otp/verify', { method: 'POST', body: { email, code, name: otf.elements.name.value.trim(), terms: otf.elements.terms.checked, newsletter: otf.elements.newsletter.checked, avatar: otAvatar, wishlist: localWish() } });
      signedIn(r.me, otNew ? 'Welcome to Chaos Games! Your account is ready.' : `Welcome back, ${r.me.name.split(' ')[0]}.`);
    } catch (err) { if (err.errors?.terms) $('[data-e=terms]', otf).textContent = err.errors.terms; C.setErrors(otf, err.errors?.code ? { code: err.errors.code } : err.errors || {}); C.setMsg(otf, err.message, 'err'); } finally { otBusy = false; }
  });
  $('#otBack').onclick = () => { step('email'); otf.elements.email.focus(); };
  $('#otResend').onclick = async (e) => { e.currentTarget.disabled = true; try { await otpSend(); C.toast('New code sent'); } catch (err) { C.toast(err.message); } setTimeout(() => (e.target.disabled = false), 20000); };
  step('email'); $('[data-step=code]', otf).hidden = true;

  /* ---------- collaborator invite (?invite=TOKEN) ---------- */
  const invite = qs.get('invite');
  async function inviteFlow() {
    if (!invite) return; let inv;
    try { inv = await C.api('collab/invite?token=' + encodeURIComponent(invite), { raw: false }); } catch (e) { const m = `<div class="msg msg--err" style="margin-bottom:16px">${esc(e.message)}</div>`; if (C.state.me) { $('#inviteBox').innerHTML = ''; if (!document.getElementById('inviteErr')) $('#dashView').insertAdjacentHTML('afterbegin', m.replace('<div ', '<div id="inviteErr" ')); } else $('#inviteBox').innerHTML = m; return; }
    $('#inviteBox').innerHTML = `<div class="msg msg--info" style="display:grid;gap:4px"><b>You're invited to join Chaos Games as ${esc(inv.title)}</b><span>Sign in with <b>${esc(inv.email)}</b> to accept.</span></div>`;
    $('#otEmail').value = inv.email;
    const dash = () => document.getElementById('inviteDash') || $('#dashView').insertAdjacentElement('afterbegin', Object.assign(document.createElement('div'), { id: 'inviteDash' }));
    if (C.state.me) {
      if (C.state.me.email.toLowerCase() !== inv.email.toLowerCase()) { $('#dashView').hidden = false; $('#authView').hidden = true; return (dash().innerHTML = `<div class="msg msg--err" style="margin-bottom:16px">This invite is for <b>${esc(inv.email)}</b>, but you are signed in as ${esc(C.state.me.email)}. Sign out and use the invited address.</div>`); }
      $('#authView').hidden = true; $('#dashView').hidden = false; dash().innerHTML = `<div class="msg msg--info" style="display:grid;gap:10px;margin-bottom:16px"><b>Accept your invite as ${esc(inv.title)}?</b><div><button class="btn btn--ink btn--sm" id="accInv">Accept invite</button></div></div>`;
      $('#accInv').onclick = async () => { try { await C.api('collab/accept', { method: 'POST', body: { token: invite } }); C.toast('Welcome to the team!'); setTimeout(() => (location.href = '/admin'), 700); } catch (e) { C.toast(e.message); } };
    }
  }
  C.ready.then(() => inviteFlow());

  /* ---------- beta program ---------- */
  async function paintBeta() {
    let d; try { d = await C.api('beta'); } catch { return; }
    $$('[data-beta-nav]').forEach((a) => (a.hidden = !d.games.length)); $('#beta').hidden = !d.games.length; if (!d.games.length) return;
    const me = C.state.me; const pref = qs.get('beta');
    $('#betaBox').innerHTML = d.games.map((g) => {
      const mine = d.mine.find((x) => x.slug === g.slug);
      const apply = `<form class="form" data-beta="${esc(g.slug)}" novalidate>
        <div class="field"><label>Platform</label><select name="platform">${(g.platforms.length ? g.platforms : ['android', 'windows', 'linux']).map((p) => `<option value="${p}">${esc(C.PLATFORM[p]?.label || p)}</option>`).join('')}</select></div>
        <div class="field"><label>Your device</label><input name="device" placeholder="e.g. Tecno Spark 10, 4 GB RAM" maxlength="200"><span class="err"></span></div>
        <div class="field"><label>Why do you want to test? <small class="muted">(optional)</small></label><textarea name="reason" rows="2" maxlength="1000"></textarea></div>
        <div><button class="btn btn--ink btn--sm" type="submit">Apply for the beta</button></div><div class="msg" role="status"></div></form>`;
      const status = !mine ? (me.emailVerified ? apply : `<div class="msg msg--warn">Confirm your email address above to apply.</div>`)
        : mine.status === 'approved' ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><span class="status status--ok">Approved</span>${g.platforms.map((p) => `<a class="btn btn--grad btn--sm" href="/api/beta-download/${esc(g.slug)}/${p}">${icon('download')}${esc(C.PLATFORM[p]?.label || p)} beta${g.version ? ' ' + esc(C.verLabel(g.version)) : ''}</a>`).join('') || '<span class="muted">No beta builds are uploaded yet. You’ll get an email.</span>'}</div>`
        : mine.status === 'declined' ? `<span class="status status--muted">Not selected this time</span>` : `<span class="status status--warn">Pending review</span> <span class="muted">We’ll email you when you’re in.</span>`;
      return `<div class="wi" style="display:grid;gap:10px${pref === g.slug ? ';border-color:var(--violet)' : ''}"><b>${esc(g.title)}</b>${status}</div>`;
    }).join('');
    $$('[data-beta]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault(); const b = Object.fromEntries(new FormData(f)); C.setErrors(f, {});
      try { await C.api('beta', { method: 'POST', body: { slug: f.dataset.beta, ...b } }); C.toast('Application sent'); paintBeta(); } catch (err) { C.setErrors(f, err.errors); C.setMsg(f, err.message, 'err'); }
    }));
  }

  /* ---------- dashboard ---------- */
  async function showDash(message) {
    $('#authView').hidden = true; $('#dashView').hidden = false; document.title = 'Your account · Chaos Games';
    try { const r = await C.api('me'); C.state.me = r.me; C.state.wishlist = new Set(r.wishlist); mailEnabled = r.mailEnabled; C.emit(); }
    catch (e) { if (e.status === 401) { C.state.me = null; C.renderAccountChip(); return showAuth('signin'); } }
    const banners = [];
    if (message) banners.push(['ok', message]);
    if (qs.get('verified') === '1') banners.push(['ok', 'Email confirmed. Thanks! Launch alerts are ready to go.']);
    if (qs.get('reset') === '1') banners.push(['ok', 'Your new password is saved and other devices were signed out.']);
    $('#banner').innerHTML = banners.map(([k, t]) => `<div class="msg msg--${k}" role="status">${esc(t)}</div>`).join('');
    if (qs.has('verified') || qs.has('reset')) history.replaceState(null, '', '/account' + location.hash);
    paintProfile(); paintLibrary(); paintWishlist(); paintPrefs(); paintRewards(); loadSessions(); paintBeta(); inviteFlow();
    C.enhanceScrollers(); spy();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  async function paintLibrary() {
    const box = $('#libraryBox'); if (!box) return;
    const money = (n) => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' }).format(Number(n) || 0);
    const how = { purchase: 'Purchased', gift: 'Gift from the studio', event: 'Event reward' };
    try {
      const d = await C.api('me/library');
      if (!d.items.length) { box.innerHTML = '<div class="lib-empty"><b>No games here yet</b><p class="muted">Games you buy, win in events or receive as gifts show up here, ready to download on any device you sign in on.</p><a class="btn btn--ink btn--sm" href="/#games">Browse games</a></div>'; return; }
      box.innerHTML = '<div class="lib-grid">' + d.items.map((g) => `<article class="lib-card"><div class="lib-card__art">${C.cover(C.state.site?.games.find((x) => x.slug === g.slug) || { slug: g.slug })}</div>
        <div class="lib-card__body"><b>${esc(g.title)}</b><small>${esc(how[g.how] || 'In your library')}${g.since ? ' · ' + C.fmtDate(g.since) : ''}${g.version ? ' · ' + esc(C.verLabel(g.version)) : ''}</small>
        <div class="lib-card__dl">${g.platforms.length ? g.platforms.map((p) => `<a class="btn btn--outline btn--sm" href="/api/download/${esc(g.slug)}/${esc(p)}">${esc(C.PLATFORM[p]?.label || p)}</a>`).join('') : '<span class="fine">Downloads are not available yet.</span>'}</div>
        <a class="fine" href="/games/${esc(g.slug)}">Game page and updates</a></div></article>`).join('') + '</div>' +
        (d.orders.length ? '<details class="lib-orders"><summary>Order history</summary><div class="hwrap"><table class="tbl"><thead><tr><th>Date</th><th>Game</th><th>Paid</th><th>Status</th><th>Reference</th></tr></thead><tbody>' +
          d.orders.map((o) => `<tr><td>${C.fmtDate(o.paid_at || o.created_at)}</td><td>${esc(o.title)}</td><td>${money(o.amount)}${o.promo_code ? ' <small>(' + esc(o.promo_code) + ')</small>' : ''}</td><td>${esc(o.status)}</td><td>${esc(o.reference)}</td></tr>`).join('') + '</tbody></table></div></details>' : '');
      C.paintArt(box);
    } catch (e) { box.innerHTML = '<p class="muted">Your library could not be loaded right now.</p>'; }
  }
  async function paintRewards() {
    const box = $('#rewardList');
    if (!box) return;
    try {
      const data = await C.api('me/rewards');
      const rewards = data.rewards || [];
      box.innerHTML = rewards.length ? rewards.map((r) => {
        const status = r.status === 'granted' ? 'Granted' : r.status === 'revoked' ? 'Revoked' : 'Pending review';
        return '<div class="wi"><div style="min-width:0;flex:1"><b>' + esc(r.reward_title) + '</b>' +
          '<div class="fine">' + esc(r.event_slug) + ' · ' + esc(status) + '</div>' +
          '<p class="muted" style="margin:6px 0">' + esc(r.reward_description || '') + '</p>' +
          (r.claim_instructions ? '<p class="fine">' + esc(r.claim_instructions) + '</p>' : '') +
          (r.game_slug ? '<a href="/games/' + esc(r.game_slug) + '">Open game</a>' : '') +
          '</div></div>';
      }).join('') : '<p class="muted">You do not have any event rewards yet. <a href="/events">Explore free events</a>.</p>';
    } catch (e) { box.innerHTML = '<p class="muted">Rewards could not be loaded right now.</p>'; }
  }
  function paintProfile() {
    const me = C.state.me;
    $('#whoAv').outerHTML = C.avatar(me.avatar, me.name, 'avatar--lg').replace('class="', 'id="whoAv" class="');
    avPick($('#pfAv'), me.avatar, async (a) => { try { const r = await C.api('me', { method: 'PATCH', body: { avatar: a } }); C.state.me = r.me; C.renderAccountChip(); paintProfile(); C.toast('Avatar saved'); } catch (e) { C.toast(e.message); } });
    $('#cpCurBox').hidden = !me.hasPassword; if ($('#cpCur')) $('#cpCur').required = me.hasPassword; $('#pwTitle').textContent = me.hasPassword ? 'Change password' : 'Add a password (optional)';
    $('#delLabel').textContent = me.hasPassword ? 'Enter your password to confirm' : 'Type DELETE to confirm';
    $('#whoName').textContent = me.name; $('#whoEmail').textContent = me.email;
    $('#pfName').value = me.name; $('#pfEmail').value = me.email;
    const ver = me.emailVerified ? `<span class="status status--ok">Verified</span>` : `<span class="status status--warn">Not verified</span>`;
    $('#whoFacts').innerHTML = [['Email status', ver], ['Member since', C.fmtDate(me.memberSince)], ['Password last changed', me.passwordChangedAt ? C.fmtDate(me.passwordChangedAt) : 'Never'], ['Role', me.role === 'admin' ? 'Admin · <a class="linkbtn" href="/admin">Open dashboard</a>' : 'Player']]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    $('#verifyBox').innerHTML = me.emailVerified ? '' : `<div class="msg msg--warn" style="display:grid;gap:10px"><span>Confirm your email so we can send launch alerts and password resets.${mailEnabled ? '' : ' (Email sending isn’t switched on yet. Your link will be sent once it is.)'}</span>
      <div><button class="btn btn--sm btn--ink" id="resend">${icon('mail')}Resend confirmation email</button></div></div>`;
    $('#resend')?.addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await C.api('auth/resend-verification', { method: 'POST', body: {} }); C.toast(r.already ? 'Your email is already confirmed.' : r.mailStatus === 'sent' ? 'Sent! Check your inbox (and spam folder).' : r.mailEnabled ? 'Email is queued. Check again shortly.' : 'Queued. It will be sent once email is configured.'); }
      catch (err) { C.toast(err.message); } finally { setTimeout(() => (b.disabled = false), 15000); }
    });
  }
  function paintWishlist() {
    const games = C.state.site?.games || []; const list = games.filter((g) => C.state.wishlist.has(g.slug));
    $('#wlList').innerHTML = list.length ? list.map((g) => `<div class="wi"><a class="art art--clean wi__art" href="/games/${esc(g.slug)}" tabindex="-1" aria-hidden="true">${C.cover(g)}</a>
        <div style="min-width:0;flex:1"><a href="/games/${esc(g.slug)}"><b>${esc(g.title)}</b></a><div class="meta" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${C.statusPill(g)}<span class="ver">${esc(C.verLabel(g.currentVersion))}</span></div></div>
        ${C.heartBtn(g)}</div>`).join('')
      : `<div class="empty" style="text-align:left"><p>Nothing here yet. Tap the heart on any game to save it. We'll email you when it launches.</p><a class="btn btn--ink btn--sm" href="/#games" style="margin-top:10px">Browse games</a></div>`;
    C.paintArt($('#wlList'));
  }
  C.on(() => { if (!$('#dashView').hidden) paintWishlist(); });

  function paintPrefs() {
    const me = C.state.me;
    $$('[data-pref]').forEach((i) => (i.checked = Boolean(me.prefs?.[i.dataset.pref])));
    $('#prefsNote').innerHTML = !me.emailVerified ? `<div class="msg msg--info">These take effect once your email is confirmed.</div>` : '';
  }
  $$('[data-pref]').forEach((i) => i.addEventListener('change', async () => {
    try { const r = await C.api('me', { method: 'PATCH', body: { prefs: { [i.dataset.pref]: i.checked } } }); C.state.me = r.me; C.toast('Preferences saved'); }
    catch (e) { i.checked = !i.checked; C.toast(e.message); }
  }));

  // name (PATCH, so handled here rather than wireForm)
  $('#nameForm').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.currentTarget; const name = f.elements.name.value.trim();
    if (name.length < 2) return C.setErrors(f, { name: 'Enter at least 2 characters.' });
    C.setErrors(f, {});
    try { const r = await C.api('me', { method: 'PATCH', body: { name } }); C.state.me = r.me; paintProfile(); C.renderAccountChip(); C.setMsg(f, 'Saved.'); }
    catch (err) { C.setErrors(f, err.errors); C.setMsg(f, err.message, 'err'); }
  });

  C.wireForm($('#pwForm'), 'me/password', (r) => {
    C.state.me.passwordChangedAt = new Date().toISOString(); paintProfile(); loadSessions();
    return `Password updated.${r.signedOut ? ` Signed out ${r.signedOut} other device${r.signedOut === 1 ? '' : 's'}.` : ''}`;
  }, { validate: (d) => pwErrors(d, { current: d.current }) });

  /* sessions */
  function device(ua = '') {
    const os = /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone / iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Unknown device';
    const br = /edg\//i.test(ua) ? 'Edge' : /opr\//i.test(ua) ? 'Opera' : /samsungbrowser/i.test(ua) ? 'Samsung Internet' : /chrome\//i.test(ua) ? 'Chrome' : /firefox\//i.test(ua) ? 'Firefox' : /safari\//i.test(ua) ? 'Safari' : /curl|node/i.test(ua) ? 'Script' : 'Browser';
    return { label: `${br} on ${os}`, ic: /Android|iPhone/.test(os) ? (os === 'Android' ? 'android' : 'ios') : os === 'Windows' ? 'windows' : os === 'Mac' ? 'macos' : os === 'Linux' ? 'linux' : 'devices' };
  }
  const ago = (d) => { const s = (Date.now() - new Date(d)) / 1000; return s < 120 ? 'Active now' : s < 3600 ? `Active ${Math.round(s / 60)} min ago` : s < 86400 ? `Active ${Math.round(s / 3600)} h ago` : `Active ${C.fmtDate(d)}`; };
  async function loadSessions() {
    try {
      const rows = await C.api('auth/sessions');
      $('#sessList').innerHTML = rows.map((s) => { const d = device(s.device); return `<div class="session"><span class="detect__ic">${icon(d.ic)}</span><div style="flex:1;min-width:0"><b>${esc(d.label)}</b><small>${s.current ? 'This device' : ago(s.lastSeen)} · signed in ${C.fmtDate(s.created)}</small></div>${s.current ? '<span class="status status--ok">Current</span>' : ''}</div>`; }).join('');
      $('#outOthers').disabled = rows.length < 2; $('#outOthers').title = rows.length < 2 ? 'You’re only signed in here' : '';
    } catch { $('#sessList').innerHTML = ''; }
  }
  $('#outOthers').addEventListener('click', async () => {
    if (!(await C.confirm('Sign out everywhere except this device?', 'Sign out other devices'))) return;
    try { const r = await C.api('auth/signout-others', { method: 'POST', body: {} }); C.toast(r.signedOut ? `Signed out ${r.signedOut} other device${r.signedOut === 1 ? '' : 's'}.` : 'No other devices were signed in.'); loadSessions(); }
    catch (e) { C.toast(e.message); }
  });
  $('#signOut').addEventListener('click', async () => {
    await C.api('auth/signout', { method: 'POST', body: {} }).catch(() => {});
    C.state.me = null; C.state.wishlist = new Set(); C.renderAccountChip(); C.emit(); C.announceSessionChange?.();
    location.href = '/';
  });
  C.wireForm($('#delForm'), 'me/delete', () => { setTimeout(() => (location.href = '/'), 1200); return 'Your account was deleted. Goodbye for now.'; });

  function spy() {
    const links = $$('#dashNav a'); const ids = links.map((a) => a.getAttribute('href').slice(1));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-40% 0px -55% 0px' });
    ids.forEach((id) => document.getElementById(id) && io.observe(document.getElementById(id)));
  }
})();
