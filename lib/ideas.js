'use strict';
/** Community idea board: studio-approved suggestions, limited "sparks" for backing, and short build-on notes. */
const fs = require('fs/promises');
const path = require('path');
const { clean, bad, send, readJson, HttpError } = require('./util');

const BUDGET = 5;
const PER_IDEA = 3;
const KINDS = ['game', 'feature', 'site', 'event'];
const NOTE_KINDS = ['boost', 'snag'];
const STATUSES = ['pending', 'open', 'review', 'planned', 'building', 'shipped', 'declined'];
const BACKABLE = ['open', 'review'];
const NOTABLE = ['open', 'review', 'planned'];

function validateIdea(input, games) {
  const b = input || {};
  const v = { kind: String(b.kind || ''), game: clean(b.game, 80), title: clean(b.title, 90).trim(), what: clean(b.what, 600).trim(), why: clean(b.why, 400).trim() };
  const errors = {};
  if (!KINDS.includes(v.kind)) errors.kind = 'Choose what kind of idea this is.';
  if (v.game && !games.includes(v.game)) errors.game = 'Choose a game from the list.';
  if (v.title.length < 6) errors.title = 'Give your idea a short title (at least 6 characters).';
  if (v.what.length < 30) errors.what = 'Describe the idea in a few sentences (at least 30 characters).';
  if (v.why.length < 15) errors.why = 'Say why it would make things better (at least 15 characters).';
  return { value: v, errors };
}

function createIdeas({ db, auth, site, rate, tidy }) {
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const all = async (sql, p) => (await db.query(sql, p)).rows;
  const ok = (res, data = {}) => send(res, 200, { ok: true, ...data });

  async function member(req) {
    const u = await auth.load(req);
    if (!u) throw new HttpError(401, 'Please sign in first.');
    if (u.banned_at) throw new HttpError(403, 'This account has been suspended.');
    if (!u.email_verified_at) throw bad('Confirm your email first.');
    return u;
  }
  const sparksUsed = async (q, userId) => (await q(`select coalesce(sum(s.sparks),0)::int n from idea_sparks s join ideas i on i.id=s.idea_id
    where s.user_id=$1 and i.status in ('open','review')`, [userId])).rows[0].n;

  async function board(u) {
    const me = u?.id || null;
    const ideas = await all(`select i.*, u.name,
        (select coalesce(sum(s.sparks),0)::int from idea_sparks s where s.idea_id=i.id) sparks,
        (select count(*)::int from idea_sparks s where s.idea_id=i.id) backers,
        (select coalesce(max(s.sparks),0)::int from idea_sparks s where s.idea_id=i.id and s.user_id=$1) mine
      from ideas i join users u on u.id=i.user_id
      where u.banned_at is null and (i.status <> 'pending' or i.user_id=$1)
      order by sparks desc, i.created_at desc limit 300`, [me]);
    const notes = await all(`select n.id, n.idea_id, n.kind, n.body, n.user_id, u.name from idea_notes n join users u on u.id=n.user_id
      where u.banned_at is null order by n.created_at limit 3000`);
    return {
      signedIn: Boolean(u), budget: BUDGET, perIdea: PER_IDEA, left: u ? Math.max(0, BUDGET - await sparksUsed((s, p) => db.query(s, p), u.id)) : 0,
      items: ideas.map((i) => ({
        id: Number(i.id), kind: i.kind, game: i.game, title: i.title, what: i.what, why: i.why, status: i.status, studioNote: i.studio_note,
        by: i.name, own: i.user_id === me, sparks: i.sparks, backers: i.backers, mine: i.mine,
        notes: notes.filter((n) => String(n.idea_id) === String(i.id)).map((n) => ({ kind: n.kind, body: n.body, by: n.name, mine: n.user_id === me })),
      })),
    };
  }

  async function api(req, res, m, seg) {
    if (seg[0] !== 'ideas') return false;
    if (m === 'GET' && !seg[1]) { send(res, 200, await board(await auth.load(req))); return true; }
    if (m === 'POST' && !seg[1]) {
      const u = await member(req); rate(req, 'idea', 5, 60 * 60_000);
      const { value: v, errors } = validateIdea(await readJson(req), (await site()).games.map((g) => g.slug));
      if (Object.keys(errors).length) throw bad(Object.values(errors)[0], { errors });
      const { n } = await one("select count(*)::int n from ideas where user_id=$1 and status='pending'", [u.id]);
      if (n >= 3) throw bad('You already have 3 ideas waiting for review. Please wait for those first.');
      await db.query('insert into ideas (user_id, kind, game, title, what, why) values ($1,$2,$3,$4,$5,$6)', [u.id, v.kind, v.game, tidy(v.title), tidy(v.what), tidy(v.why)]);
      ok(res); return true;
    }
    const id = /^\d+$/.test(seg[1] || '') ? Number(seg[1]) : 0;
    if (!id) return false;
    if (m === 'POST' && seg[2] === 'sparks') {
      const u = await member(req); rate(req, 'spark', 40);
      const want = Number((await readJson(req)).sparks);
      if (!Number.isInteger(want) || want < 0 || want > PER_IDEA) throw bad(`Give between 0 and ${PER_IDEA} sparks.`);
      await db.tx(async (q) => {
        await q('select pg_advisory_xact_lock(hashtext($1))', ['sparks:' + u.id]); // one change at a time, so the budget holds
        const idea = (await q('select status from ideas where id=$1', [id])).rows[0];
        if (!idea || idea.status === 'pending') throw new HttpError(404, 'Idea not found.');
        if (!BACKABLE.includes(idea.status)) throw bad('This idea has already been decided.');
        const current = (await q('select sparks from idea_sparks where idea_id=$1 and user_id=$2', [id, u.id])).rows[0]?.sparks || 0;
        if (await sparksUsed(q, u.id) - current + want > BUDGET) throw bad(`You only have ${BUDGET} sparks. Take some back from another idea first.`);
        if (!want) await q('delete from idea_sparks where idea_id=$1 and user_id=$2', [id, u.id]);
        else await q('insert into idea_sparks (idea_id, user_id, sparks) values ($1,$2,$3) on conflict (idea_id, user_id) do update set sparks=$3', [id, u.id, want]);
      });
      ok(res); return true;
    }
    if (m === 'POST' && seg[2] === 'notes') {
      const u = await member(req); rate(req, 'idea-note', 20, 10 * 60_000);
      const b = await readJson(req); const kind = String(b.kind || ''); const body = clean(b.body, 280).trim();
      if (!NOTE_KINDS.includes(kind)) throw bad('Choose a note type.');
      const idea = await one('select status from ideas where id=$1', [id]);
      if (!idea || idea.status === 'pending') throw new HttpError(404, 'Idea not found.');
      if (!NOTABLE.includes(idea.status)) throw bad('This idea is closed to new notes.');
      if (!body) await db.query('delete from idea_notes where idea_id=$1 and user_id=$2 and kind=$3', [id, u.id, kind]);
      else if (body.length < 8) throw bad('Write a little more.');
      else await db.query('insert into idea_notes (idea_id, user_id, kind, body) values ($1,$2,$3,$4) on conflict (idea_id, user_id, kind) do update set body=$4', [id, u.id, kind, tidy(body)]);
      ok(res); return true;
    }
    return false;
  }

  /* Studio review. The caller has already confirmed this is a full admin. */
  async function adminApi(req, res, m, seg) {
    if (m === 'GET' && seg[1] === 'ideas' && !seg[2]) {
      const items = await all(`select i.*, u.name, u.email, (select coalesce(sum(s.sparks),0)::int from idea_sparks s where s.idea_id=i.id) sparks
        from ideas i join users u on u.id=i.user_id order by (i.status='pending') desc, i.created_at desc limit 500`);
      const notes = await all('select n.id, n.idea_id, n.kind, n.body, u.name from idea_notes n join users u on u.id=n.user_id order by n.created_at limit 3000');
      send(res, 200, { items, notes }); return true;
    }
    if (m === 'PATCH' && seg[1] === 'ideas' && seg[2]) {
      const b = await readJson(req);
      if (!STATUSES.includes(b.status)) throw bad('Choose a stage.');
      const r = await one('update ideas set status=$2, studio_note=$3, updated_at=now() where id=$1 returning id', [Number(seg[2]), b.status, clean(b.studioNote, 400).trim()]);
      if (!r) throw new HttpError(404, 'Idea not found.');
      ok(res); return true;
    }
    if (m === 'DELETE' && seg[1] === 'ideas' && seg[2]) { await db.query('delete from ideas where id=$1', [Number(seg[2])]); ok(res); return true; }
    if (m === 'DELETE' && seg[1] === 'idea-notes' && seg[2]) { await db.query('delete from idea_notes where id=$1', [Number(seg[2])]); ok(res); return true; }
    return false;
  }

  const init = async () => db.simple(await fs.readFile(path.join(__dirname, 'ideas.sql'), 'utf8'));
  return { init, api, adminApi };
}

module.exports = { createIdeas, validateIdea, BUDGET, PER_IDEA };
