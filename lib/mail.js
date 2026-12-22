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
const smtpConfigured = () => {
  const c = cfg();
  // Do not report mail as ready until every credential and transport setting exists.
  return Boolean(
    c.host && c.user && typeof c.pass === 'string' && c.pass.trim() &&
    Number.isInteger(c.port) && c.port > 0 &&
    c.from && /<[^<>\s]+@[^<>\s]+>|^[^<>\s]+@[^<>\s]+$/.test(c.from)
  );
};
const LOGO = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'logo-full-light.png')); } catch { return null; } })();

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
      await cmd(`RCPT TO:<${to}>`, [250, 251]).catch((e) => { if (/^SMTP 5\d\d/.test(e.message)) e.permanent = true; throw e; });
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
  const site = process.env.SITE_URL || 'http://localhost:3000';
  const p = (value) => '<p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.7;color:#e8e8ef;mso-line-height-rule:exactly">' + esc(value) + '</p>';
  const bulletRows = bullets.map((item) => '<tr><td width="22" valign="top" style="width:22px;padding:0 10px 10px 0;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#ff45cf">&#8226;</td><td valign="top" style="padding:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#dedee8">' + esc(item) + '</td></tr>').join('');
  const action = button ? '<table role="presentation" border="0" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin:26px 0 22px"><tr><td align="center" bgcolor="#8b5cf6" style="background-color:#8b5cf6;border-radius:8px"><a href="' + esc(button.url) + '" style="display:inline-block;padding:15px 25px;border:1px solid #a78bfa;border-radius:8px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:18px;font-weight:bold;color:#ffffff;text-decoration:none">' + esc(button.label) + '</a></td></tr></table><p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#a5a5b5">If the button doesn\'t work, copy this link into your browser:</p><p style="margin:0 0 22px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;word-break:break-all"><a href="' + esc(button.url) + '" style="color:#c4b5fd;text-decoration:underline">' + esc(button.url) + '</a></p>' : '';
  const html = [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>', esc(title), '</title>',
    '<style>body,table,td,p,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:collapse!important}img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}',
    '@media screen and (max-width:600px){.email-shell{padding:0!important}.email-card{width:100%!important;max-width:100%!important;border-left:0!important;border-right:0!important;border-radius:0!important}.email-content{padding:26px 22px 24px!important}.email-brand{padding:20px 18px 18px!important}.email-logo{width:150px!important;max-width:58%!important;height:auto!important}.email-title{font-size:23px!important;line-height:1.25!important}.email-footer{padding:18px 22px 22px!important}}</style></head>',
    '<body style="margin:0;padding:0;background-color:#101015"><div style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden">',
    esc(preheader), '&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;</div>',
    '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#101015" style="width:100%;background-color:#101015"><tr><td align="center" class="email-shell" style="padding:18px 12px">',
    '<table role="presentation" width="640" border="0" cellpadding="0" cellspacing="0" bgcolor="#19191f" class="email-card" style="width:100%;max-width:640px;background-color:#19191f;border:1px solid #30303a;border-radius:14px;overflow:hidden">',
    '<tr><td align="center" class="email-brand" style="padding:30px 28px 24px;background-color:#19191f"><img class="email-logo" src="', logoSrc, '" width="190" height="76" alt="Chaos Games" style="display:block;width:190px;height:auto;max-width:65%;margin:0 auto">',
    '<p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.4;font-weight:bold;letter-spacing:3px;color:#a5a5b5;text-transform:uppercase">Dream / Create / Play</p></td></tr>',
    '<tr><td height="3" bgcolor="#d946ef" style="height:3px;background-color:#d946ef;font-size:0;line-height:0">&nbsp;</td></tr>',
    '<tr><td class="email-content" style="padding:34px 42px 30px;background-color:#19191f"><p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.4;font-weight:bold;letter-spacing:2px;color:#d8a4ff;text-transform:uppercase">CHAOS GAMES · STUDIO UPDATE</p>',
    '<h1 class="email-title" style="margin:0 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:27px;line-height:1.25;font-weight:bold;letter-spacing:-.4px;color:#ffffff">', esc(title), '</h1>',
    intro.map(p).join(''),
    bullets.length ? '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" style="width:100%;margin:2px 0 16px">' + bulletRows + '</table>' : '',
    action, outro.map(p).join(''),
    '</td></tr><tr><td class="email-footer" style="padding:22px 42px 26px;border-top:1px solid #34343d;background-color:#15151a">',
    '<p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;font-weight:bold;color:#e8e8ef">Chaos Games</p>',
    '<p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#a5a5b5">Independent games. Made with imagination.</p>',
    '<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6"><a href="', esc(site), '" style="color:#c4b5fd;text-decoration:none">', esc(site.replace(/^https?:\/\//, '')), '</a>',
    footer ? '<br><span style="color:#a5a5b5">' + footer + '</span>' : '', '</p></td></tr></table>',
    '<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.5;color:#777783;text-align:center">You\'re receiving this message from Chaos Games.</p>',
    '</td></tr></table></body></html>'
  ].join('');
  const text = [title, '', ...intro, ...bullets.map((item) => '- ' + item), button ? '\n' + button.label + ': ' + button.url + '\n' : '', ...outro, '', 'Chaos Games - Dream / Create / Play', site, footer.replace(/<[^>]+>/g, '')].join('\n');
  return { html, text };
}

/* ---------------- outbox ---------------- */
function createMailer(db) {
  async function queue({ to, subject, kind, headers, campaignId, defer = false, ...tpl }) {
    const { html, text } = renderEmail({ title: subject, ...tpl });
    const status = smtpConfigured() ? 'queued' : 'held';
    const saved = await db.query('insert into mail_outbox (to_email, subject, html, text, headers, kind, status, campaign_id) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id',
      [to, subject, html, text, headers || null, kind || null, status, campaignId || null]);
    if (status === 'held' && process.env.NODE_ENV !== 'production') {
      console.log(`  ✉  [SMTP not configured] "${subject}" → ${to}${tpl.button ? `\n     ${tpl.button.label}: ${tpl.button.url}` : ''}`);
    }
    if (status === 'queued' && !defer && saved.rows[0]?.id) await flush({ ids: [saved.rows[0].id] });
    const latest = status === 'queued' && saved.rows[0]?.id ? await db.query('select status from mail_outbox where id=$1', [saved.rows[0].id]) : null;
    return { id: saved.rows[0]?.id, status: latest?.rows[0]?.status || status };
  }
  async function flush({ limit = 10, campaignId = null, ids = null } = {}) {
    if (!smtpConfigured()) return { sent: 0, failed: 0, remaining: 0 };
    let sent = 0; let failed = 0;
    try {
      // A serverless function can be frozen mid-send; give those rows back to the queue.
      await db.query("update mail_outbox set status='queued', sending_at=null where status='sending' and sending_at < now() - interval '2 minutes'");
      const { rows } = await db.query(`
        with picked as (
          select id from mail_outbox
          where status = 'queued' and attempts < 5 and ($2::bigint is null or campaign_id=$2) and ($3::bigint[] is null or id = any($3))
          order by id
          for update skip locked
          limit $1
        )
        update mail_outbox m
        set status='sending', sending_at=now()
        from picked
        where m.id=picked.id
        returning m.*
      `, [Math.max(1, Math.min(25, Number(limit) || 10)), campaignId, ids ? require('./pg').pgArray(ids) : null]);
      for (const m of rows) {
        try {
          await smtpSend({ to: m.to_email, subject: m.subject, html: m.html, text: m.text, headers: m.headers || {} });
          // Nothing a user received is kept: once sent, the body and headers are blanked. Only who/when/status stays for the log.
          await db.query(`update mail_outbox set status='sent', sent_at=now(), attempts=attempts+1, error=null, sending_at=null, html='', text='', headers=null${m.kind === 'otp' ? ", subject='Sign-in code email'" : ''} where id=$1`, [m.id]);
          sent++;
        } catch (e) {
          await db.query("update mail_outbox set attempts=attempts+1, error=$2, status=case when attempts+1>=5 or $3 then 'failed' else 'queued' end, sending_at=null, html=case when attempts+1>=5 or $3 then '' else html end, text=case when attempts+1>=5 or $3 then '' else text end, headers=case when attempts+1>=5 or $3 then null else headers end where id=$1", [m.id, e.message.slice(0, 500), Boolean(e.permanent)]);
          failed++;
        }
        if (rows.length > 1) await new Promise((r) => setTimeout(r, 350));
      }
      const open = "not exists (select 1 from mail_outbox m where m.campaign_id=c.id and m.status in ('queued','sending','held'))";
      const scope = campaignId ? 'c.id=$1 and ' : '';
      const args = campaignId ? [campaignId] : [];
      // A campaign is only finished once nothing is left to send; one bad address must not stop the rest.
      await db.query(`update campaigns c set status='failed' where ${scope}c.status='queued' and ${open} and exists (select 1 from mail_outbox m where m.campaign_id=c.id and m.status='failed') and not exists (select 1 from mail_outbox m where m.campaign_id=c.id and m.status='sent')`, args);
      await db.query(`update campaigns c set status='sent', sent_at=now() where ${scope}c.status='queued' and ${open}`, args);
      const pending = campaignId
        ? await db.query("select count(*)::int as n from mail_outbox where campaign_id=$1 and status in ('queued','sending','held')", [campaignId])
        : await db.query("select count(*)::int as n from mail_outbox where status in ('queued','sending')");
      return { sent, failed, remaining: pending.rows[0]?.n || 0 };
    } finally { /* nothing to release: rows are claimed with skip locked */ }
  }
  setInterval(() => flush().catch((e) => console.error('mail flush', e.message)), 20_000).unref();
  return { queue, flush, configured: smtpConfigured };
}

module.exports = { createMailer, renderEmail, smtpSend, smtpConfigured };
