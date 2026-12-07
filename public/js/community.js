/* Community widgets shared by game and devlog pages: comments and leaderboards. */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon, api } = C;
  const ago = (d) => {
    const s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return C.t('just now'); if (s < 3600) return `${Math.floor(s / 60)} min`; if (s < 86400) return `${Math.floor(s / 3600)} h`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)} d`; return C.fmtDate(d);
  };
  const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+[^\s<.,!?)])/g, '<a href="$1" target="_blank" rel="nofollow noopener ugc">$1</a>').replace(/\n/g, '<br>');

  /* ---------------- comments ---------------- */
  function comments(root, target, { dark = false } = {}) {
    let data = { comments: [], me: null }; let replyTo = null; let editing = null; let busy = false;
    root.classList.add('cm'); if (dark) root.classList.add('cm--dark');
    async function load() {
      try { data = await api('comments?target=' + encodeURIComponent(target)); } catch (e) { root.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
      paint();
    }
    function composer(parent = null, value = '', id = 'new') {
      const me = data.me;
      if (!me) return `<div class="cm__signin">${icon('chat')}<p>${C.t('Sign in with your email to join the conversation. No password needed.')}</p><a class="btn btn--ink btn--sm" href="/account?next=${encodeURIComponent(location.pathname + '#comments')}">${C.t('Sign in to comment')}</a></div>`;
      if (me.banned) return `<p class="msg msg--warn">${C.t('Your account can no longer post comments.')}</p>`;
      if (!me.emailVerified) return `<p class="msg msg--info">${C.t('Verify your email address to comment.')} <a href="/account" style="text-decoration:underline">${C.t('Go to your account')}</a></p>`;
      return `<form class="cm__form" data-form="${id}" ${parent ? `data-parent="${parent}"` : ''} novalidate>
        ${id === 'new' ? C.avatar(me.avatar, me.name, 'avatar--md') : ''}
        <div class="cm__box"><label class="sr" for="cm-${id}">${parent ? 'Your reply' : 'Your comment'}</label>
          <textarea id="cm-${id}" name="body" rows="${id === 'new' ? 2 : 3}" maxlength="2000" placeholder="${parent ? C.t('Write a reply…') : C.t('Share your thoughts, tips or questions…')}" required>${esc(value)}</textarea>
          <div class="cm__bar"><small class="fine">${C.t('Be kind. Links are limited to two.')}</small><span style="display:flex;gap:6px">
            ${id !== 'new' ? `<button type="button" class="btn btn--outline btn--sm" data-cancel>${C.t('Cancel')}</button>` : ''}
            <button class="btn btn--ink btn--sm" type="submit">${editing === Number(id) ? C.t('Save') : parent ? C.t('Reply') : C.t('Post')}</button></span></div>
          <div class="msg msg--err" role="alert"></div></div></form>`;
    }
    function item(c, kids) {
      const me = data.me;
      const body = editing === c.id ? composer(c.parent, c.body, String(c.id))
        : c.hidden ? `<p class="cm__hidden">${C.t('This comment was removed.')}</p>` : `<p class="cm__body">${linkify(c.body)}</p>`;
      return `<li class="cm__item" id="c${c.id}">${C.avatar(c.user.avatar, c.user.name, 'avatar--md')}
        <div class="cm__main"><div class="cm__head"><b>${esc(c.user.name)}</b>${c.user.staff ? `<span class="cm__staff">${esc(c.user.role || 'Team')}</span>` : ''}
          <time datetime="${esc(c.created)}" title="${esc(new Date(c.created).toLocaleString())}">${ago(c.created)}</time>${c.edited ? `<small class="fine">· ${C.t('edited')}</small>` : ''}</div>
          ${body}
          ${c.hidden || editing === c.id ? '' : `<div class="cm__acts">
            ${me && !c.parent ? `<button data-reply="${c.id}">${icon('chat')}${C.t('Reply')}</button>` : ''}
            ${c.canEdit ? `<button data-edit="${c.id}">${icon('edit')}${C.t('Edit')}</button>` : ''}
            ${c.mine || me?.role === 'admin' ? `<button data-del="${c.id}">${icon('trash')}${C.t('Delete')}</button>` : ''}
            ${me && !c.mine ? `<button data-report="${c.id}">${icon('flag')}${C.t('Report')}</button>` : ''}</div>`}
          ${replyTo === c.id ? composer(c.id, '', 'r' + c.id) : ''}
          ${kids.length ? `<ol class="cm__kids">${kids.map((k) => item(k, [])).join('')}</ol>` : ''}</div></li>`;
    }
    function paint() {
      const top = data.comments.filter((c) => !c.parent); const kids = (id) => data.comments.filter((c) => c.parent === id);
      const visible = data.comments.filter((c) => !c.hidden).length;
      root.innerHTML = `<div class="cm__top"><b>${visible} ${visible === 1 ? C.t('comment') : C.t('comments')}</b></div>
        ${composer()}
        ${top.length ? `<ol class="cm__list">${top.slice().reverse().map((c) => item(c, kids(c.id))).join('')}</ol>` : `<p class="cm__empty">${icon('chat')}${C.t('No comments yet. Start the conversation.')}</p>`}`;
    }
    root.addEventListener('submit', async (e) => {
      const f = e.target.closest('.cm__form'); if (!f) return; e.preventDefault(); if (busy) return;
      const body = f.elements.body.value.trim(); const err = $('.msg', f);
      if (body.length < 2) { err.textContent = C.t('Write a little more first.'); return; }
      busy = true; $('[type=submit]', f).disabled = true;
      try {
        const id = f.dataset.form;
        if (/^\d+$/.test(id)) await api('comments/' + id, { method: 'PATCH', body: { body } });
        else await api('comments', { method: 'POST', body: { target, body, parent: f.dataset.parent ? Number(f.dataset.parent) : null } });
        replyTo = null; editing = null; await load(); if (id === 'new') C.toast(C.t('Comment posted'));
      } catch (x) { err.textContent = Object.values(x.errors || {})[0] || x.message; $('[type=submit]', f).disabled = false; }
      busy = false;
    });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-cancel')) { replyTo = null; editing = null; return paint(); }
      if (b.dataset.reply) { replyTo = Number(b.dataset.reply); editing = null; paint(); $(`#cm-r${replyTo}`)?.focus(); return; }
      if (b.dataset.edit) { editing = Number(b.dataset.edit); replyTo = null; paint(); $(`#cm-${editing}`)?.focus(); return; }
      if (b.dataset.del) { if (!(await C.confirm(C.t('Delete this comment?'), 'Delete comment', { confirmLabel: 'Delete comment', danger: true }))) return; try { await api('comments/' + b.dataset.del, { method: 'DELETE' }); await load(); } catch (x) { C.toast(x.message); } return; }
      if (b.dataset.report) {
        const reason = await C.prompt(C.t('Why are you reporting this comment? (optional)'), '', 'Report comment', 'Reason (optional)'); if (reason === null) return;
        try { await api(`comments/${b.dataset.report}/report`, { method: 'POST', body: { reason } }); C.toast(C.t('Thanks. A moderator will take a look.')); await load(); } catch (x) { C.toast(x.message); }
      }
    });
    root.innerHTML = `<p class="fine">${C.t('Loading comments…')}</p>`;
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '400px' });
    io.observe(root);
    C.on?.(() => { if (Boolean(C.state.me) !== Boolean(data.me)) load(); });
  }

  /* ---------------- leaderboards ---------------- */
  function leaderboard(root, slug, { dark = true } = {}) {
    let period = 'weekly'; let board = null; let boards = [];
    root.classList.add('lb'); if (dark) root.classList.add('lb--dark');
    root.innerHTML = `<div class="lb__tools"><div class="tabs" role="tablist" aria-label="Time period">
        ${[['daily', 'Today'], ['weekly', 'This week'], ['all', 'All time']].map(([k, l]) => `<button role="tab" data-p="${k}" aria-selected="${k === period}">${C.t(l)}</button>`).join('')}</div>
        <div class="lb__boards" hidden></div></div><div class="lb__body" aria-live="polite"></div>`;
    async function load() {
      const body = $('.lb__body', root); body.style.opacity = .5;
      try {
        const r = await api(`leaderboard/${encodeURIComponent(slug)}?period=${period}&limit=25${board ? '&board=' + encodeURIComponent(board) : ''}`);
        boards = r.boards; board = r.board;
        const bx = $('.lb__boards', root); bx.hidden = boards.length < 2;
        bx.innerHTML = boards.map((b) => `<button class="chip ${dark ? 'chip--dark' : ''} ${b === board ? 'is-on' : ''}" data-b="${esc(b)}">${esc(b === 'main' ? 'Main' : b.replace(/[-_]/g, ' '))}</button>`).join('');
        if (!r.enabled && !r.rows.length) { body.innerHTML = `<div class="lb__empty">${icon('trophy')}<p>${C.t('Leaderboards open with the next update of the game.')}</p></div>`; }
        else if (!r.rows.length) { body.innerHTML = `<div class="lb__empty">${icon('trophy')}<p>${period === 'daily' ? C.t('No scores today yet. The top spot is yours to take.') : C.t('No scores yet. Play a run and claim first place.')}</p></div>`; }
        else {
          const podium = r.rows.slice(0, 3); const rest = r.rows.slice(3);
          body.innerHTML = `<ol class="lb__podium">${podium.map((x) => `<li class="lb__p lb__p--${x.rank}"><span class="lb__medal">${x.rank}</span><b>${esc(x.name)}</b><span class="lb__score">${Number(x.score).toLocaleString()}</span>${x.platform ? `<small>${icon(x.platform)}</small>` : ''}</li>`).join('')}</ol>
            ${rest.length ? `<ol class="lb__rows" start="4">${rest.map((x) => `<li><span class="lb__rank">${x.rank}</span><b>${esc(x.name)}</b>${x.platform ? `<span class="lb__plat" title="${esc(C.PLATFORM[x.platform]?.label || x.platform)}">${icon(x.platform)}</span>` : ''}<span class="lb__score">${Number(x.score).toLocaleString()}</span></li>`).join('')}</ol>` : ''}`;
        }
      } catch (e) { body.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
      body.style.opacity = 1;
    }
    root.addEventListener('click', (e) => {
      const p = e.target.closest('[data-p]'); if (p) { period = p.dataset.p; $$('[data-p]', root).forEach((x) => x.setAttribute('aria-selected', x === p)); return load(); }
      const b = e.target.closest('[data-b]'); if (b) { board = b.dataset.b; return load(); }
    });
    load();
  }

  window.ChaosCommunity = { comments, leaderboard, ago };
})();
