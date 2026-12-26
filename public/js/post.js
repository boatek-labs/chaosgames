/* Devlog article: /devlog/:id */
(() => {
  const C = window.Chaos; const { $, esc, icon } = C;
  const routeKey = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  const mins = (t) => Math.max(1, Math.round(String(t).split(/\s+/).length / 200));
  C.ready.then(({ site }) => {
    const p = site?.posts.find((x) => x.slug === routeKey || x.id === routeKey);
    if (!p) { $('#comments').hidden = true; $('#post').innerHTML = `<div class="article__head"><h1>Post not found</h1><p class="muted">It may have been moved or removed.</p></div>`; return; }
    const g = site.games.find((x) => x.slug === p.game);
    document.title = `${p.title} | Chaos Games Ghana devlog`;
    const paras = String(p.body).split(/\n{2,}|\n/).filter(Boolean);
    $('#post').innerHTML = `
      <header class="article__head">
        <div class="article__meta"><span class="tag">${esc(p.tag)}</span>${g ? `<a href="/games/${esc(g.slug)}" style="text-decoration:underline">${esc(g.title)}</a>` : ''}</div>
        <h1>${esc(p.title)}</h1>
        <div class="article__meta">${p.author === 'Gad Ackah' ? '<img class="avatar avatar--photo" src="/assets/gad-ackah.jpg" alt="">' : `<span class="avatar" aria-hidden="true">${esc((p.author || 'Chaos Games').split(/\s+/).map((w) => w[0]).join('').slice(0, 2))}</span>`}
          <span><b style="color:var(--ink)">${esc(p.author || 'Chaos Games')}</b></span><span aria-hidden="true">·</span>
          <time datetime="${esc(p.date)}">${C.fmtDate(p.date)}</time><span aria-hidden="true">·</span><span>${mins(p.body)} min read</span></div>
      </header>
      <div class="art article__hero ${g ? '' : 'post__art--studio'}">${g ? C.cover(g, '', p.id) : '<img src="/assets/logo-full-light.png" alt="" style="width:60%;margin:auto;height:auto;object-fit:contain">'}</div>
      <div class="prose">${paras.map((x) => `<p>${esc(x)}</p>`).join('')}</div>
      <footer style="display:flex;flex-wrap:wrap;gap:10px;border-top:1px solid var(--line);padding-top:20px;margin-top:10px">
        <button class="btn btn--outline btn--sm" data-copy="${esc(location.href)}" data-copy-msg="Link copied">${icon('link')}Copy link</button>
        ${g ? `<a class="btn btn--ink btn--sm" href="/games/${esc(g.slug)}">${esc(g.title)} page ${icon('arrow')}</a>` : ''}
      </footer>`;
    const others = site.posts.filter((x) => x.id !== p.id).slice(0, 3);
    if (others.length) $('#more').innerHTML = `<h2 style="font-size:1.4rem;margin-bottom:14px">More from the devlog</h2><div style="display:grid;gap:10px">${others.map((o) =>
      `<a class="session" href="/devlog/${esc(o.slug || o.id)}" style="background:var(--card);border:1px solid var(--line)"><div style="flex:1;min-width:0"><b>${esc(o.title)}</b><small>${C.fmtDate(o.date)} · ${esc(o.tag)}</small></div>${icon('arrow')}</a>`).join('')}</div>`;
    C.paintArt();
    window.ChaosCommunity?.comments($('#postComments'), 'post:' + p.id);
  });
})();
