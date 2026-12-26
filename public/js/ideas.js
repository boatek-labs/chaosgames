/* Idea board: pitch, back with a limited number of sparks, and build on ideas. */
(() => {
  const C = window.Chaos; const { $, $$, esc, icon, api, t } = C;
  const STAGES = [['open', 'Open'], ['review', 'Under review'], ['planned', 'Planned'], ['building', 'Building'], ['shipped', 'Shipped'], ['declined', 'Not this time']];
  const KINDS = { game: 'New game', feature: 'Game feature', site: 'Website', event: 'Community event' };
  let d; let stage = 'open'; let kind = 'all'; let writing = false; const expanded = new Set();
  const box = () => $('#ideaBox');
  const signIn = () => { location.href = '/account?next=/ideas'; };
  const gameTitle = (slug) => C.state.site?.games.find((g) => g.slug === slug)?.title || slug;
  const dots = (n, total) => Array.from({ length: total }, (_, i) => `<i class="${i < n ? 'is-on' : ''}"></i>`).join('');

  const form = () => `<form class="idea idea--form form" id="ideaForm" novalidate>
    <h2>${t('Pitch an idea')}</h2>
    <div class="row2"><div class="field"><label for="idKind">${t('What is it?')}</label><select id="idKind" name="kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}">${t(l)}</option>`).join('')}</select><span class="err"></span></div>
    <div class="field"><label for="idGame">${t('Which game?')}</label><select id="idGame" name="game"><option value="">${t('Not about one game')}</option>${(C.state.site?.games || []).map((g) => `<option value="${esc(g.slug)}">${esc(g.title)}</option>`).join('')}</select><span class="err"></span></div></div>
    <div class="field"><label for="idTitle">${t('Title')}</label><input id="idTitle" name="title" maxlength="90"><span class="err"></span></div>
    <div class="field"><label for="idWhat">${t('The idea')}</label><textarea id="idWhat" name="what" rows="4" maxlength="600"></textarea><span class="err"></span></div>
    <div class="field"><label for="idWhy">${t('Why would it make things better?')}</label><textarea id="idWhy" name="why" rows="2" maxlength="400"></textarea><span class="err"></span></div>
    <div class="idea__row"><button class="btn btn--ink" type="submit">${t('Send to the studio')}</button><button class="btn btn--line" type="button" data-cancel>${t('Cancel')}</button></div><div class="msg" role="status"></div></form>`;

  function notes(i, k, label, prompt) {
    const list = i.notes.filter((n) => n.kind === k); const own = list.find((n) => n.mine);
    const open = ['open', 'review', 'planned'].includes(i.status);
    return `<div class="idea__notes idea__notes--${k}"><h4>${t(label)} <span class="pill">${list.length}</span></h4>
      ${list.map((n) => `<p><b>${esc(n.by)}</b> ${esc(n.body)}</p>`).join('')}
      ${open ? `<form data-note="${k}" data-id="${i.id}"><input class="input" name="body" maxlength="280" value="${esc(own?.body || '')}" placeholder="${esc(t(prompt))}" aria-label="${esc(t(label))}"><button class="btn btn--outline btn--sm" type="submit">${t(own ? 'Update' : 'Add')}</button></form>` : ''}</div>`;
  }

  function card(i) {
    const canBack = ['open', 'review'].includes(i.status);
    return `<article class="idea">
      <div class="idea__tags"><span class="tag">${t(KINDS[i.kind])}</span>${i.game ? `<span class="tag">${esc(gameTitle(i.game))}</span>` : ''}${i.status === 'pending' ? `<span class="status status--warn">${t('Waiting for the studio')}</span>` : ''}</div>
      <h3>${esc(i.title)}</h3><p>${esc(i.what)}</p>
      <p class="idea__why"><b>${t('Why it matters')}</b>${esc(i.why)}</p>
      <small class="idea__by">${t('Pitched by')} ${esc(i.by)}</small>
      ${i.studioNote ? `<div class="idea__studio"><b>${t('Studio note')}</b><p>${esc(i.studioNote)}</p></div>` : ''}
      ${i.status === 'pending' ? '' : `<div class="idea__back">
        <div><b>${i.sparks}</b> <small>${t(i.sparks === 1 ? 'spark' : 'sparks')} · ${i.backers} ${t(i.backers === 1 ? 'backer' : 'backers')}</small></div>
        ${canBack ? `<div class="idea__give" role="group" aria-label="${t('Your sparks on this idea')}">${[1, 2, 3].map((n) => `<button type="button" class="${n <= i.mine ? 'is-on' : ''}" data-spark="${n}" data-id="${i.id}" aria-pressed="${n === i.mine}" aria-label="${n} ${t(n === 1 ? 'spark' : 'sparks')}">${icon('spark')}</button>`).join('')}</div>` : ''}</div>
      <details data-open="${i.id}" ${expanded.has(i.id) ? 'open' : ''}><summary>${t('Build on this')} <span class="pill">${i.notes.length}</span></summary>
        ${notes(i, 'boost', 'Make it better', 'One thing that would improve it')}${notes(i, 'snag', 'Possible snag', 'One thing that could go wrong')}</details>`}
    </article>`;
  }

  function paint() {
    const inStage = (s) => d.items.filter((i) => i.status === s || (s === 'open' && i.status === 'pending'));
    const items = inStage(stage).filter((i) => kind === 'all' || i.kind === kind);
    box().innerHTML = `<div class="idea-top">
        <div class="idea-top__sparks">${d.signedIn ? `<span class="sparkmeter" aria-hidden="true">${dots(d.left, d.budget)}</span><b>${d.left} / ${d.budget}</b><small>${t('sparks left to give')}</small>` : `<small><a href="/account?next=/ideas">${t('Sign in')}</a> ${t('to pitch ideas and give sparks.')}</small>`}</div>
        <button class="btn btn--grad" type="button" data-write>${icon('edit')}${t('Pitch an idea')}</button></div>
      ${writing ? form() : ''}
      <div class="hscroll chips idea-stages">${STAGES.map(([k, l]) => `<button type="button" class="chip ${stage === k ? 'is-on' : ''}" aria-pressed="${stage === k}" data-stage="${k}">${t(l)} ${inStage(k).length}</button>`).join('')}</div>
      <div class="idea-kind"><label for="idFilter">${t('Show')}</label><select id="idFilter" class="input"><option value="all">${t('Every kind of idea')}</option>${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></div>
      ${items.length ? `<div class="idea-grid">${items.map(card).join('')}</div>` : `<div class="empty">${icon('spark')}<p>${t(stage === 'open' ? 'No open ideas yet. Yours could be the first.' : 'Nothing here yet.')}</p></div>`}`;
    $('#idFilter').onchange = (e) => { kind = e.target.value; paint(); };
    $$('details[data-open]', box()).forEach((el) => el.addEventListener('toggle', () => expanded[el.open ? 'add' : 'delete'](Number(el.dataset.open))));
    C.enhanceScrollers?.();
  }

  async function load() {
    try { d = await api('ideas'); } catch (e) { box().innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    paint();
  }

  function bind() {
    box().addEventListener('click', async (e) => {
      if (e.target.closest('[data-write]')) { if (!d.signedIn) return signIn(); writing = true; paint(); return $('#idTitle')?.focus(); }
      if (e.target.closest('[data-cancel]')) { writing = false; return paint(); }
      const s = e.target.closest('[data-stage]'); if (s) { stage = s.dataset.stage; return paint(); }
      const k = e.target.closest('[data-spark]'); if (!k) return;
      if (!d.signedIn) return signIn();
      const idea = d.items.find((i) => i.id === Number(k.dataset.id)); const n = Number(k.dataset.spark);
      k.disabled = true;
      try { await api(`ideas/${idea.id}/sparks`, { method: 'POST', body: { sparks: n === idea.mine ? 0 : n } }); await load(); } catch (x) { C.toast(x.message); k.disabled = false; }
    });
    box().addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target;
      if (f.id === 'ideaForm') {
        const btn = $('[type=submit]', f); btn.disabled = true;
        try { await api('ideas', { method: 'POST', body: Object.fromEntries(new FormData(f)) }); writing = false; stage = 'open'; await load(); C.toast(t('Sent. It appears on the board once the studio approves it.')); }
        catch (x) { if (x.errors) C.setErrors(f, x.errors); C.setMsg(f, x.message, 'err'); btn.disabled = false; }
        return;
      }
      if (!f.dataset.note) return;
      if (!d.signedIn) return signIn();
      try { await api(`ideas/${f.dataset.id}/notes`, { method: 'POST', body: { kind: f.dataset.note, body: f.elements.body.value } }); await load(); } catch (x) { C.toast(x.message); }
    });
  }

  C.ready.then(() => { bind(); load(); });
})();
