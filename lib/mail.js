/**
 * Email: a small SMTP client (implicit TLS on 465 or STARTTLS on 587), Gmail-safe
 * HTML templates with the Chaos Games logo embedded inline, and an outbox queue in Postgres.
 *
 * Until SMTP_HOST is set, emails are stored as "held" in mail_outbox and the links are
 * printed to the server console so you can still test sign-up, verification and resets.
 */
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { esc } = require('./util');

const cfg = () => ({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 465,
  user: process.env.SMTP_USER,
  pass: process.env.SMTP_PASS,
  from: process.env.MAIL_FROM || (process.env.SMTP_USER ? `Chaos Games <${process.env.SMTP_USER}>` : 'Chaos Games <no-reply@localhost>'),
  secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === '1' : (Number(process.env.SMTP_PORT) || 465) === 465,
});
const smtpConfigured = () => Boolean(process.env.SMTP_HOST);
const LOGO = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'email-logo.png')); } catch { return null; } })();

/* ---------------- SMTP client ---------------- */
function smtpSend({ to, subject, html, text, headers = {} }) {
  const c = cfg();
  return new Promise((resolve, reject) => {
    let sock; let buf = ''; let pending = null;
    const fail = (e) => { try { sock?.destroy(); } catch { /* */ } reject(e); };
    const timer = setTimeout(() => fail(new Error('SMTP timeout')), 30_000);
    const onData = (d) => {
      buf += d.toString('utf8');
      // a complete reply ends with a line "NNN text" (space, not dash)
      const lines = buf.split('\r\n'); if (lines[lines.length - 1] !== '') return;
      const last = lines[lines.length - 2]; if (!/^\d{3} /.test(last)) return;
      const code = Number(last.slice(0, 3)); const reply = buf; buf = '';
      const p = pending; pending = null; p?.(code, reply);
    };
    const expect = (ok) => new Promise((res, rej) => { pending = (code, reply) => (ok.includes(code) ? res(reply) : rej(new Error(`SMTP ${code}: ${reply.trim().slice(0, 200)}`))); });
    const cmd = (line, ok) => { const p = expect(ok); sock.write(line + '\r\n'); return p; };
    const attach = (s) => { sock = s; s.on('data', onData); s.on('error', fail); };

    (async () => {
      const opts = { host: c.host, port: c.port, servername: c.host };
      if (c.secure) { attach(tls.connect(opts)); } else { attach(net.connect(opts)); }
      await expect([220]);
      const ehlo = await cmd('EHLO chaos-games', [250]);
      if (!c.secure) {
        if (!/STARTTLS/i.test(ehlo)) throw new Error('SMTP server does not offer STARTTLS');
        await cmd('STARTTLS', [220]);
        sock.removeAllListeners('data');
        await new Promise((res, rej) => { const t = tls.connect({ socket: sock, servername: c.host }, res); t.on('error', rej); attach(t); });
        await cmd('EHLO chaos-games', [250]);
      }
      if (c.user) {
        await cmd('AUTH LOGIN', [334]);
        await cmd(Buffer.from(c.user).toString('base64'), [334]);
        await cmd(Buffer.from(c.pass || '').toString('base64'), [235]);
      }
      const fromAddr = /<([^>]+)>/.exec(c.from)?.[1] || c.from;
      await cmd(`MAIL FROM:<${fromAddr}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      const raw = buildMime({ from: c.from, to, subject, html, text, headers, domain: fromAddr.split('@')[1] || 'localhost' });
      await cmd(raw + '\r\n.', [250]);
      await cmd('QUIT', [221]).catch(() => {});
      clearTimeout(timer); sock.end(); resolve(true);
    })().catch((e) => { clearTimeout(timer); fail(e); });
  });
}

const b64lines = (buf) => buf.toString('base64').replace(/.{76}/g, '$&\r\n');
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);
function buildMime({ from, to, subject, html, text, headers, domain }) {
  const b1 = 'rel_' + crypto.randomBytes(8).toString('hex');
  const b2 = 'alt_' + crypto.randomBytes(8).toString('hex');
  const h = {
    From: from, To: to, Subject: encWord(subject), Date: new Date().toUTCString(),
    'Message-ID': `<${crypto.randomBytes(12).toString('hex')}@${domain}>`, 'MIME-Version': '1.0',
    'Content-Type': `multipart/related; boundary="${b1}"`, ...headers,
  };
  const parts = [
    Object.entries(h).map(([k, v]) => `${k}: ${v}`).join('\r\n'), '',
    `--${b1}`, `Content-Type: multipart/alternative; boundary="${b2}"`, '',
    `--${b2}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(Buffer.from(text)),
    `--${b2}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64lines(Buffer.from(html)),
    `--${b2}--`,
  ];
  if (LOGO) parts.push(`--${b1}`, 'Content-Type: image/png; name="chaos-games.png"', 'Content-Transfer-Encoding: base64',
    'Content-ID: <logo@chaosgames>', 'Content-Disposition: inline; filename="chaos-games.png"', '', b64lines(LOGO));
  parts.push(`--${b1}--`);
  return parts.join('\r\n');
}

/* ---------------- templates (table layout + inline styles = renders in Gmail/Outlook) ---------------- */
function renderEmail({ title, preheader = '', intro = [], button, bullets = [], outro = [], footer = '', logoSrc = 'cid:logo@chaosgames' }) {
  const p = (t) => `<p style="margin:0 0 16px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3a3a48">${esc(t)}</p>`;
  const site = process.env.SITE_URL || 'http://localhost:3000';
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light only"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f1f1f4">
<span style="display:none!important;opacity:0;color:transparent;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f1f4"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td align="center" style="padding:32px 24px 8px"><img src="${logoSrc}" width="240" alt="Chaos Games" style="display:block;width:240px;max-width:70%;height:auto;border:0"></td></tr>
<tr><td style="padding:0 24px"><table role="presentation" width="100%"><tr><td style="height:3px;background:#ff2fd0;background-image:linear-gradient(90deg,#ff2fd0,#7b5cff,#1fe3ff);font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>
<tr><td style="padding:28px 32px 8px">
<h1 style="margin:0 0 18px;font:bold 24px/1.25 Arial,Helvetica,sans-serif;color:#0c0c11">${esc(title)}</h1>
${intro.map(p).join('')}
${bullets.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px">${bullets.map((b) => `<tr><td valign="top" style="padding:0 10px 8px 0;font:bold 16px Arial;color:#ff2fd0">&#8226;</td><td style="padding:0 0 8px;font:15px/1.5 Arial,Helvetica,sans-serif;color:#3a3a48">${esc(b)}</td></tr>`).join('')}</table>` : ''}
${button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:999px;background:#0c0c11"><a href="${esc(button.url)}" style="display:inline-block;padding:14px 26px;font:bold 15px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none;border-radius:999px">${esc(button.label)}</a></td></tr></table>
<p style="margin:0 0 16px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#7a7a8c">Button not working? Paste this link into your browser:<br><a href="${esc(button.url)}" style="color:#7b5cff;word-break:break-all">${esc(button.url)}</a></p>` : ''}
${outro.map(p).join('')}
</td></tr>
<tr><td style="padding:18px 32px 28px;border-top:1px solid #ececf0;font:12px/1.6 Arial,Helvetica,sans-serif;color:#8a8a9a">
Chaos Games &middot; Dream / Create / Play<br><a href="${site}" style="color:#8a8a9a">${esc(site.replace(/^https?:\/\//, ''))}</a>${footer ? `<br>${footer}` : ''}
</td></tr></table></td></tr></table></body></html>`;
  const text = [title, '', ...intro, ...bullets.map((b) => '- ' + b), button ? `\n${button.label}: ${button.url}\n` : '', ...outro, '', 'Chaos Games - Dream / Create / Play', site, footer.replace(/<[^>]+>/g, '')].join('\n');
  return { html, text };
}

/* ---------------- outbox ---------------- */
function createMailer(db) {
  async function queue({ to, subject, kind, headers, ...tpl }) {
    const { html, text } = renderEmail({ title: subject, ...tpl });
    const status = smtpConfigured() ? 'queued' : 'held';
    await db.query('insert into mail_outbox (to_email, subject, html, text, headers, kind, status) values ($1,$2,$3,$4,$5,$6,$7)',
      [to, subject, html, text, headers || null, kind || null, status]);
    if (status === 'held' && process.env.NODE_ENV !== 'production') {
      console.log(`  ✉  [SMTP not configured] "${subject}" → ${to}${tpl.button ? `\n     ${tpl.button.label}: ${tpl.button.url}` : ''}`);
    }
    if (status === 'queued') setImmediate(flush);
  }
  let running = false;
  async function flush() {
    if (running || !smtpConfigured()) return; running = true;
    try {
      const { rows } = await db.query("select * from mail_outbox where status = 'queued' and attempts < 5 order by id limit 20");
      for (const m of rows) {
        try {
          await smtpSend({ to: m.to_email, subject: m.subject, html: m.html, text: m.text, headers: m.headers || {} });
          await db.query("update mail_outbox set status='sent', sent_at=now(), attempts=attempts+1, error=null where id=$1", [m.id]);
        } catch (e) {
          await db.query("update mail_outbox set attempts=attempts+1, error=$2, status=case when attempts+1>=5 then 'failed' else 'queued' end where id=$1", [m.id, e.message.slice(0, 500)]);
        }
        await new Promise((r) => setTimeout(r, 400)); // be gentle with Gmail limits
      }
    } finally { running = false; }
  }
  setInterval(() => flush().catch((e) => console.error('mail flush', e.message)), 20_000).unref();
  return { queue, flush, configured: smtpConfigured };
}

module.exports = { createMailer, renderEmail, smtpSend, smtpConfigured };
