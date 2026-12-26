/* Team, press kit, support and roadmap pages. */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon, api } = C; const page = document.body.dataset.page;
  const t = C.t;
  const linkIcons = { website: 'link', github: 'link', x: 'xsocial', twitter: 'xsocial', instagram: 'ig', youtube: 'yt', discord: 'discord', tiktok: 'tiktok' };

  async function team() {
    const box = $('#teamBox'); let d;
    try { d = await api('team'); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    const f = d.founder || {};
    const card = (p) => `<article class="tm"><div class="tm__top">${C.avatar(p.avatar, p.name, 'avatar--lg')}<div><h3>${esc(p.name)}</h3><span class="tag">${esc(p.title)}</span></div></div>
      ${p.bio ? `<p>${esc(p.bio)}</p>` : ''}${p.games?.length ? `<div class="tm__games">${p.games.slice(0, 4).map((s) => { const g = C.state.site?.games.find((x) => x.slug === s); return g ? `<a class="tag" href="/games/${esc(s)}">${esc(g.title)}</a>` : ''; }).join('')}</div>` : ''}
      ${p.links && Object.keys(p.links).length ? `<div class="tm__links">${Object.entries(p.links).filter(([, u]) => /^https?:\/\//.test(u)).map(([k, u]) => `<a class="iconbtn" href="${esc(u)}" target="_blank" rel="noopener" aria-label="${esc(k)}">${icon(linkIcons[k.toLowerCase()] || 'link')}</a>`).join('')}</div>` : ''}</article>`;
    box.innerHTML = `<article class="tm tm--founder"><div class="tm__top"><img class="avatar avatar--lg avatar--photo" src="/assets/gad-ackah.jpg" alt=""><div><h3>${esc(f.name)}</h3><span class="tag">${esc(f.title || 'Founder')}</span></div></div>
        ${f.bio ? `<p>${esc(f.bio)}</p>` : ''}${f.quote ? `<blockquote>${esc(f.quote)}</blockquote>` : ''}</article>
      ${d.crew.length ? `<h2 class="pg__h2">${t('Collaborators')}</h2><div class="tm__grid">${d.crew.map(card).join('')}</div>` : ''}
      <div class="pg__cta">${icon('users')}<div><b>${t('Want to build with us?')}</b><small>${d.roles ? `${d.roles} ${t('open roles right now.')}` : t('We take portfolios any time.')}</small></div><a class="btn btn--ink" href="/#careers">${t('See careers')}</a></div>`;
  }

  async function press() {
    const box = $('#pressBox'); let d;
    try { d = await api('press'); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    const s = d.studio || {}; const mail = s.pressEmail || s.email;
    box.innerHTML = `<div class="pr__top"><a class="btn btn--grad" href="/press/kit.zip" download>${icon('download')}${t('Download press kit (.zip)')}</a>${mail ? `<a class="btn btn--outline" href="mailto:${esc(mail)}">${icon('mail')}${esc(mail)}</a>` : ''}</div>
      <section class="pr__sec"><h2 class="pg__h2">${t('About')}</h2><p>${esc(s.name || 'Chaos Games')} ${t('is an independent game studio in Ghana')}${s.founder ? `, ${t('founded by')} ${esc(s.founder)}` : ''}. ${esc(s.tagline || '')}</p></section>
      <section class="pr__sec"><h2 class="pg__h2">${t('Logos')}</h2><div class="pr__logos">
        <figure class="pr__logo"><img src="/assets/logo-full-light.png" alt="Chaos Games logo, light background"></figure>
        <figure class="pr__logo pr__logo--dark"><img src="/assets/logo-full.png" alt="Chaos Games logo, dark background"></figure></div>
        <p class="fine">${t('Please do not stretch, recolor or add effects to the logo.')}</p></section>
      <section class="pr__sec"><h2 class="pg__h2">${t('Games')}</h2><div class="pr__games">${d.games.map((g) => `<article class="pr__game"><div><h3><a href="/games/${esc(g.slug)}">${esc(g.title)}</a></h3><p class="muted">${esc(g.tagline || '')}</p>
        <dl><dt>${t('Status')}</dt><dd>${esc(C.STATUS[g.status]?.label || g.status)}</dd><dt>${t('Version')}</dt><dd>${esc(C.verLabel(g.currentVersion))}</dd><dt>${t('Release')}</dt><dd>${esc(C.isDate(g.releaseDate) ? C.fmtDate(g.releaseDate) : g.releaseDate || 'TBA')}</dd>
        ${g.platforms.length ? `<dt>${t('Platforms')}</dt><dd>${g.platforms.map((p) => esc(C.PLATFORM[p]?.label || p)).join(', ')}</dd>` : ''}</dl>
        <button class="btn btn--outline btn--sm" data-copy="${esc(g.description || g.tagline || '')}" data-copy-msg="Description copied">${icon('copy')}${t('Copy description')}</button></div>
        ${g.screenshots.length ? `<div class="pr__shots">${g.screenshots.slice(0, 4).map((u) => `<a href="${esc(u)}" download><img src="${esc(u)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}</article>`).join('')}</div></section>`;
  }

  async function support() {
    const box = $('#supportBox'); let d;
    try { d = await api('support'); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    const ref = new URLSearchParams(location.search).get('reference') || new URLSearchParams(location.search).get('trxref');
    if (/\/thanks/.test(location.pathname)) return thanks(box, ref);
    const me = C.state.me; let amount = d.amounts[1] || d.amounts[0] || 20;
    box.innerHTML = `<div class="sp">
      <form class="card form sp__form" novalidate>
        ${d.ready ? '' : `<div class="msg msg--warn">${icon('info')}<span>${t('Online payments are not switched on yet. Please check back soon.')}</span></div>`}
        <div class="field"><span>${t('Choose an amount (GH₵)')}</span><div class="sp__amts" role="group">${d.amounts.map((a) => `<button type="button" class="chip" data-a="${a}" aria-pressed="${a === amount}">GH₵${a}</button>`).join('')}<input class="sp__other" type="number" inputmode="decimal" min="1" max="50000" placeholder="${t('Other')}" aria-label="${t('Other amount')}"></div><div class="err" data-err="amount"></div></div>
        <div class="field"><label for="spName">${t('Name (optional)')}</label><input id="spName" name="name" autocomplete="name" maxlength="60" value="${esc(me?.name || '')}"></div>
        <div class="field"><label for="spEmail">${t('Email for your receipt')}</label><input id="spEmail" name="email" type="email" inputmode="email" autocomplete="email" required value="${esc(me?.email || '')}"><div class="err" data-err="email"></div></div>
        <div class="field"><label for="spMsg">${t('Message (optional)')}</label><textarea id="spMsg" name="message" rows="2" maxlength="280" style="min-height:70px"></textarea></div>
        <label class="switch"><span><b>${t('Show me on the supporters wall')}</b><small>${t('Your name and message, never your email or amount.')}</small></span><input type="checkbox" name="public" checked></label>
        <button class="btn btn--grad" type="submit" ${d.ready ? '' : 'disabled'}>${icon('gift')}<span id="spGo">${t('Support with')} GH₵${amount}</span></button>
        <div class="msg msg--err" role="alert"></div>
        <p class="fine">${t('You will pay on Paystack with Mobile Money (MTN, Telecel, AirtelTigo) or card. We never see your payment details.')}</p>
      </form>
      <aside class="sp__side">
        ${d.goal ? `<div class="card"><b>${t('Current goal')}</b><div class="sp__bar"><span style="width:${Math.min(100, Math.round(((d.total || 0) / 100 / d.goal) * 100))}%"></span></div><small class="muted">GH₵${Math.round((d.total || 0) / 100).toLocaleString()} / GH₵${Number(d.goal).toLocaleString()}</small></div>` : ''}
        <div class="card"><b>${t('Supporters wall')}</b>${d.supporters.length ? `<ul class="sp__wall">${d.supporters.map((s) => `<li><b>${esc(s.name)}</b>${s.message ? `<span>${esc(s.message)}</span>` : ''}</li>`).join('')}</ul>` : `<p class="muted">${t('Be the first name on the wall.')}</p>`}</div>
      </aside></div>`;
    const f = $('form', box); const other = $('.sp__other', f);
    const paint = () => { $('#spGo').textContent = `${t('Support with')} GH₵${amount}`; $$('[data-a]', f).forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.a) === amount && !other.value)); };
    f.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) { amount = Number(b.dataset.a); other.value = ''; paint(); } });
    other.addEventListener('input', () => { if (Number(other.value) > 0) amount = Number(other.value); paint(); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const msg = $('.msg', f); msg.textContent = ''; $$('[data-err]', f).forEach((x) => (x.textContent = ''));
      const btn = $('[type=submit]', f); btn.disabled = true;
      try { const r = await api('support/init', { method: 'POST', body: { amount, name: f.name.value, email: f.email.value, message: f.message.value, public: f.public.checked } }); location.href = r.url; }
      catch (x) { Object.entries(x.errors || {}).forEach(([k, v]) => { const el = $(`[data-err=${k}]`, f); if (el) el.textContent = v; }); msg.textContent = x.message; btn.disabled = false; }
    });
  }
  async function thanks(box, ref) {
    box.innerHTML = `<div class="card sp__thanks"><p class="fine">${t('Confirming your payment…')}</p></div>`;
    const set = (h) => ($('.sp__thanks', box).innerHTML = h);
    if (!ref) return set(`<h2>${t('Thank you!')}</h2><p>${t('We could not find a payment reference, but if you paid you will get a receipt by email.')}</p><a class="btn btn--ink" href="/">${t('Back home')}</a>`);
    for (let i = 0; i < 4; i++) {
      try {
        const r = await api('support/verify?reference=' + encodeURIComponent(ref));
        if (r.status === 'success') return set(`<span class="sp__ok">${icon('check')}</span><h2>${t('Thank you')}${r.name ? ', ' + esc(r.name.split(' ')[0]) : ''}!</h2><p>${t('Your GH₵')}${r.amount} ${t('support is confirmed. A receipt is on its way to your email.')}</p><a class="btn btn--ink" href="/roadmap">${t('See what we are building')}</a>`);
        if (r.status === 'failed' || r.status === 'abandoned') return set(`<h2>${t('Payment not completed')}</h2><p>${t('No money was taken. You can try again any time.')}</p><a class="btn btn--ink" href="/support">${t('Try again')}</a>`);
      } catch { /* retry */ }
      await new Promise((r) => setTimeout(r, 2500));
    }
    set(`<h2>${t('Still confirming…')}</h2><p>${t('Mobile Money approvals can take a minute. If you approved the payment, you will get an email shortly.')}</p><button class="btn btn--ink" onclick="location.reload()">${t('Check again')}</button>`);
  }

  async function roadmap() {
    const box = $('#roadBox'); let d; let filter = 'all';
    const COLS = [['idea', 'Ideas'], ['planned', 'Planned'], ['in-progress', 'In progress'], ['done', 'Shipped']];
    async function load() { try { d = await api('roadmap'); } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; } paint(); }
    function paint() {
      const games = [...new Set(d.items.map((i) => i.game).filter(Boolean))];
      const items = d.items.filter((i) => filter === 'all' || i.game === filter);
      box.innerHTML = `${games.length > 1 ? `<div class="hscroll chips" style="margin-bottom:18px"><button class="chip ${filter === 'all' ? 'is-on' : ''}" data-f="all">${t('All')}</button>${games.map((s) => `<button class="chip ${filter === s ? 'is-on' : ''}" data-f="${esc(s)}">${esc(C.state.site?.games.find((g) => g.slug === s)?.title || s)}</button>`).join('')}</div>` : ''}
        ${!d.signedIn ? `<div class="msg msg--info" style="margin-bottom:16px">${icon('info')}<span><a href="/account?next=/roadmap" style="text-decoration:underline">${t('Sign in')}</a> ${t('to vote. One vote per idea, tap again to take it back.')}</span></div>` : ''}
        ${items.length ? `<div class="rm">${COLS.map(([k, l]) => { const col = items.filter((i) => i.status === k).sort((a, b) => b.votes - a.votes); return col.length || k !== 'done' ? `<section class="rm__col" aria-label="${t(l)}"><h2>${t(l)} <span class="pill">${col.length}</span></h2>
          ${col.map((i) => `<article class="rm__card"><div><b>${esc(i.title)}</b>${i.description ? `<p>${esc(i.description)}</p>` : ''}${i.game ? `<span class="tag">${esc(C.state.site?.games.find((g) => g.slug === i.game)?.title || i.game)}</span>` : ''}</div>
            ${k === 'done' ? `<span class="status status--ok">${icon('check')}</span>` : `<button class="rm__vote" data-v="${esc(i.id)}" aria-pressed="${i.voted}" aria-label="${t('Vote')}: ${esc(i.title)}">${icon('up')}<b>${i.votes}</b></button>`}</article>`).join('') || `<p class="fine">${t('Nothing here yet.')}</p>`}</section>` : ''; }).join('')}</div>`
        : `<div class="empty">${icon('map')}<p>${t('The roadmap is being written. Check back soon.')}</p></div>`}`;
    }
    box.addEventListener('click', async (e) => {
      const f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; return paint(); }
      const v = e.target.closest('[data-v]'); if (!v) return;
      if (!d.signedIn) { location.href = '/account?next=/roadmap'; return; }
      v.disabled = true;
      try { const r = await api(`roadmap/${encodeURIComponent(v.dataset.v)}/vote`, { method: 'POST' }); const it = d.items.find((i) => i.id === v.dataset.v); it.votes = r.votes; it.voted = r.voted; paint(); } catch (x) { C.toast(x.message); v.disabled = false; }
    });
    load();
  }

  C.ready.then(() => ({ team, press, support, roadmap })[page]?.());
})();
