'use strict';
/**
 * AI drafting through OpenRouter, rotating across free models and API keys.
 * - OPENROUTER_API_KEY: primary key; OPENROUTER_KEYS: second key (or optional comma-separated additional keys)
 * - OPENROUTER_API_KEY_2, OPENROUTER_API_KEY_3, ...: optional additional independent keys; OPENROUTER_KEY remains supported
 * - OPENROUTER_MODELS: comma separated model ids; defaults to a list of free models
 * When a model errors, rate-limits (429), runs out of credit (402) or times out, the next model/key is tried.
 * A model that failed is rested for 10 minutes; the last model that worked is tried first next time.
 * Free model ids change over time: check https://openrouter.ai/models?q=free and update OPENROUTER_MODELS.
 */
const DEFAULT_MODELS = [
  // Checked against OpenRouter's live model list on 2026-12-06. Free ids change often, so override with OPENROUTER_MODELS.
  'baidu/ernie-5.5-flash-preview:free',        // JSON mode + structured outputs, 1M context
  'nvidia/nemotron-3-ultra-550b-a55b:free',    // large MoE, strongest free writer listed
  'google/gemma-4-31b-it:free',                // dense 31B, good at following style rules
  'nvidia/nemotron-3.5-super-vl:free',         // backup
  'liquid/lfm-3-1.7b:free',                    // tiny last resort
];
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
// Accept both a comma-separated list and independently stored Vercel variables.
// Numbered variables use OPENROUTER_API_KEY_2, OPENROUTER_API_KEY_3, etc.
const keys = () => {
  const found = [
    // Keep the primary key first, then the independently configured second key.
    process.env.OPENROUTER_API_KEY,
    ...list(process.env.OPENROUTER_KEYS),
    ...Object.keys(process.env)
      .filter((name) => /^OPENROUTER_API_KEY_\d+$/.test(name))
      .sort((a, b) => Number(a.slice('OPENROUTER_API_KEY_'.length)) - Number(b.slice('OPENROUTER_API_KEY_'.length)))
      .map((name) => process.env[name]),
    process.env.OPENROUTER_KEY,
    ...Object.keys(process.env)
      .filter((name) => /^OPENROUTER_KEY_\d+$/.test(name))
      .sort((a, b) => Number(a.slice('OPENROUTER_KEY_'.length)) - Number(b.slice('OPENROUTER_KEY_'.length)))
      .map((name) => process.env[name]),
  ].map((key) => String(key || '').trim()).filter(Boolean);
  return [...new Set(found)];
};
const models = () => (list(process.env.OPENROUTER_MODELS).length ? list(process.env.OPENROUTER_MODELS) : DEFAULT_MODELS);
const noJson = new Set(); // models that rejected response_format; prompts still demand JSON and parseJson copes
const resting = new Map(); // "model|keyIndex" -> until timestamp
let lastGood = null; // { model, key }
const log = [];      // recent attempts, for the admin status panel

const configured = () => keys().length > 0;

async function chat(messages, { json = true, maxTokens = 1400, temperature = 0.7, fetchImpl = globalThis.fetch } = {}) {
  const ks = keys(); if (!ks.length) throw Object.assign(new Error('AI is not set up. Add OPENROUTER_API_KEY (or OPENROUTER_KEYS) to your server environment.'), { status: 400 });
  const ms = models();
  let combos = [];
  for (const m of ms) for (let k = 0; k < ks.length; k++) combos.push({ model: m, key: k });
  if (lastGood) combos = [lastGood, ...combos.filter((c) => !(c.model === lastGood.model && c.key === lastGood.key))];
  const now = Date.now(); const fresh = combos.filter((c) => (resting.get(`${c.model}|${c.key}`) || 0) < now);
  const tryList = fresh.length ? fresh : combos; // if everything is resting, try anyway
  let lastErr = null;
  for (const c of tryList.slice(0, 8)) {
    const t0 = Date.now(); const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 35_000);
    try {
      const wantJson = json && !noJson.has(c.model);
      const r = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal,
        headers: { Authorization: `Bearer ${ks[c.key]}`, 'Content-Type': 'application/json', 'HTTP-Referer': process.env.SITE_URL || 'https://chaosgames.dev', 'X-Title': 'Chaos Games' },
        body: JSON.stringify({ model: c.model, messages, temperature, max_tokens: maxTokens, ...(wantJson ? { response_format: { type: 'json_object' } } : {}) }),
      });
      const j = await r.json().catch(() => ({}));
      if ((r.status === 400 || r.status === 422) && wantJson && /response_format|json/i.test(JSON.stringify(j))) { noJson.add(c.model); throw new Error('model has no JSON mode; will retry without it'); }
      if (!r.ok || j.error) throw new Error(`${r.status} ${j.error?.message || r.statusText}`);
      const text = j.choices?.[0]?.message?.content || '';
      if (!text.trim()) throw new Error('empty reply');
      const out = json ? parseJson(text) : text.trim();
      lastGood = c; note(c, 'ok', Date.now() - t0);
      return { result: out, model: c.model };
    } catch (e) {
      lastErr = e; if (!noJson.has(c.model) || !/no JSON mode/.test(e.message)) resting.set(`${c.model}|${c.key}`, Date.now() + 10 * 60_000); note(c, e.name === 'AbortError' ? 'timeout' : String(e.message).slice(0, 120), Date.now() - t0);
    } finally { clearTimeout(timer); }
  }
  throw Object.assign(new Error(`All AI models are busy or unavailable right now (${lastErr?.message || 'no reply'}). Try again in a few minutes.`), { status: 503 });
}
function note(c, result, ms) { log.unshift({ at: new Date().toISOString(), model: c.model, key: c.key + 1, result, ms }); log.length = Math.min(log.length, 20); }
function parseJson(text) {
  const t = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const m = t.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]);
  throw new Error('reply was not JSON');
}
const status = () => ({ configured: configured(), keys: keys().length, models: models(), lastGood: lastGood && { model: lastGood.model, key: lastGood.key + 1 }, log });

const STYLE = 'You write for Chaos Games, an independent game studio in Ghana run by developer Gad Ackah. Voice: energetic, friendly, clear, never cringe. Plain English, short sentences, no emojis, no hashtags, no made-up facts, features, dates or prices: use only what the notes say.';

/** Newsletter / update email draft: returns {subject, preheader, intro[], bullets[], button{label,url}, outro[]} */
async function draftEmail({ topic, notes, audience, tone, link, games }) {
  const { result, model } = await chat([
    { role: 'system', content: `${STYLE} You draft marketing emails. Reply with JSON only, shape: {"subject": string (max 70 chars), "preheader": string (max 110 chars), "intro": [1-3 short paragraphs], "bullets": [0-5 short highlights], "button": {"label": string (max 28 chars), "url": string}, "outro": [0-2 short paragraphs]}. Do not include greetings like "Dear subscriber"; start with "Hi," then the paragraphs. Do not include a sign-off name other than "Gad from Chaos Games".` },
    { role: 'user', content: `Audience: ${audience}\nTone: ${tone || 'excited but honest'}\nTopic: ${topic}\nNotes from the developer:\n${notes}\nGames we make: ${games}\nMain link for the button: ${link}` },
  ]);
  return { draft: sanitizeEmail(result, link), model };
}
function sanitizeEmail(d, link) {
  const s = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const arr = (v, n, len) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => s(x, len)).filter(Boolean).slice(0, n);
  return { subject: s(d.subject, 90) || 'News from Chaos Games', preheader: s(d.preheader, 140), intro: arr(d.intro, 4, 700), bullets: arr(d.bullets, 6, 200),
    button: { label: s(d.button?.label, 32) || 'Open Chaos Games', url: /^https?:\/\//.test(d.button?.url || '') ? d.button.url : link }, outro: arr(d.outro, 3, 500) };
}

/** Patch notes: turn rough dev notes into clean bullet points. */
async function releaseNotes({ game, version, rough }) {
  const { result, model } = await chat([
    { role: 'system', content: `${STYLE} You turn a developer's rough notes into player-facing patch notes. Reply JSON only: {"notes": ["...", "..."]}. Each note: one line, max 110 characters, starts with a verb or noun (e.g. "New:", "Fixed", "Improved"), no internal jargon or file names, keep every real change, never invent changes. Order: new stuff, improvements, fixes.` },
    { role: 'user', content: `Game: ${game}\nVersion: ${version}\nRough notes:\n${rough}` },
  ], { temperature: 0.4, maxTokens: 700 });
  const notes = (Array.isArray(result.notes) ? result.notes : []).map((n) => String(n).replace(/^[-*•\s]+/, '').trim().slice(0, 160)).filter(Boolean).slice(0, 20);
  if (!notes.length) throw Object.assign(new Error('The AI reply had no notes. Try again.'), { status: 503 });
  return { notes, model };
}

module.exports = { chat, configured, status, draftEmail, releaseNotes, parseJson, sanitizeEmail };
