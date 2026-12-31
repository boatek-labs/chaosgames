# Chaos Games website: developer guide

The studio site for **Chaos Games** by Gad Ackah: games and versions, per-platform downloads with SHA-256 verification, player accounts with synced wishlists, launch emails, bug and crash reporting, careers for animators and riggers, a devlog, and a studio dashboard.

- **Stack:** Node.js 18+ (no npm packages at all), vanilla HTML/CSS/JS, Neon PostgreSQL.
- **Runs anywhere Node runs**, including Termux on Android.

## Quick start

```bash
cp .env.example .env        # then paste your Neon connection string into DATABASE_URL
node server.js              # or: npm start
```

Open http://localhost:3000. On first start the server creates its tables and loads the starter content from `data/seed.json`.

### Neon
1. Create a project at neon.tech, then **Connect** and copy the connection string.
2. Keep `?sslmode=require&channel_binding=require` on the end. The built-in client supports TLS, SCRAM-SHA-256 and channel binding.
3. The pooled connection string (host containing `-pooler`) works too.

### Becoming an admin
Either:
- create the first account on a fresh site; the server atomically promotes that account to the initial administrator. Later signups are regular player accounts.
- open `/admin` and enter `ADMIN_KEY`.

Admins can promote other players from the **Players** tab.

### Email (SMTP)
Until `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` are set, emails are **held** in the outbox and every verification or reset link is printed in the server log. That means you can test everything before email exists.

Once SMTP is configured, everything below works automatically:

| Email | Sent when |
|---|---|
| Email verification | Signup, or "Resend" on the account page |
| Password reset | "Forgot password" (links expire after 1 hour and work once) |
| Launch alerts | A game's status changes to `released` in the dashboard (or via **Send launch email**). Goes to wishlisters with launch alerts on and confirmed email-alert sign-ups, each person only once per game |
| Ticket updates | You tick "Email the reporter" when updating a ticket |
| Newsletter and alert confirmation | Double opt-in for people without an account |

Every marketing email has a one-click unsubscribe (RFC 8058 `List-Unsubscribe` headers plus a link). In the dashboard, **Audience & email** shows the outbox, sends a test email and releases held mail.

## What's on the site

| Page | What it does |
|---|---|
| `/` | Hero, game library with filters, download centre (auto-selects your OS), upcoming games with progress and countdowns, studio, careers, devlog, bug/crash reporting, FAQ, newsletter |
| `/games/:slug` | Screenshots and trailer (YouTube loads only on click), downloads, SHA-256 verification (commands per OS plus an in-browser checker), requirements, searchable update history, launch alerts, share |
| `/devlog/:id` | Devlog article |
| `/account` | Sign in / create account, profile, verification status, wishlist, email preferences, change password, devices list, sign out other devices, delete account |
| `/admin` | Overview, analytics (downloads by game, platform, country, version and date, with CSV export), bug and crash triage, job applications, players, email outbox, build upload and release notes, content editor |
| `/team` | Founder and public collaborators (with avatars, titles, links) |
| `/press` | Press kit page with logos, per-game facts and screenshots, plus `/press/kit.zip` (one-click download) |
| `/support` | Support the studio with Paystack (Mobile Money and cards), supporters wall, optional goal bar |
| `/roadmap` | Public roadmap where signed-in players vote on ideas |
| `/events` | Free community event registration and non-cash rewards |
| `/creator` | Private creator-owned analytics and referral statistics (enabled by an admin) |
| `/notifications` | Verify this browser's push subscription and manage daily challenge alerts |
| `/admin/engagement` | Admin tools for events, reward grants, creator profiles and daily challenges |
| Game page extras | 3D character viewer (three.js from a CDN, loads only when scrolled to), daily/weekly/all-time leaderboards, comments, beta sign-up, download mirrors |
| `/account` (also) | Email-code sign-in (no password needed), avatars, beta applications and private downloads, collaborator invite acceptance |
| Consent and language | Cookie banner on first visit with per-category choices, “What’s new” popup for returning visitors, English / French switch |
| `/privacy`, `/terms`, `/cookies` | Plain-language templates. **Have a lawyer review them before launch** |

## Optional features: what each needs

| Feature | Needs | Notes |
|---|---|---|
| AI newsletter composer and release-notes helper | `OPENROUTER_KEYS` (and optionally `OPENROUTER_MODELS`) | Rotates across free models and keys; free tiers allow 20 requests/min and 50/day (1,000/day after buying $10 of credit). Free model ids change, so check openrouter.ai/models?q=free |
| Sending email (codes, newsletters, invites, beta approvals) | SMTP settings (see Email above) | Without SMTP, emails are held and sign-in codes print in the server console |
| Payments (donations and game purchases) | `PAYSTACK_SECRET_KEY` (only the secret key is used). The webhook `https://YOUR-SITE/api/paystack/webhook` is optional: payments are also confirmed when the buyer returns and when they open their library. Paid game builds also need `PAID_BLOB_READ_WRITE_TOKEN` and `PAID_BLOB_WEBHOOK_PUBLIC_KEY` from a private Blob store | Amounts are in Ghana cedis (GHS). Mobile Money availability depends on your Paystack account |
| Discord posts | A webhook link pasted in dashboard → Integrations | Posts releases, devlogs and launches |
| Leaderboards | A key per game from dashboard → Leaderboards | Signing rules in docs/GAME-INTEGRATION.md |
| Collaborators | Dashboard → Collaborators → invite by email | They only see the tabs and games you allow |
| 3D viewer | Internet access to cdn.jsdelivr.net for three.js | Add a `model` (.glb) to a character to replace the built-in figure |

Not included, as requested: playing games in the browser.

## Publishing a build
1. Go to **Dashboard → Releases → Upload a build**. Choose the game, platform and version, and pick the file. The server stores it in `builds/` and calculates its SHA-256.
2. Then **Publish release notes**. Stable releases become the game's current version.
3. To host files elsewhere instead (GitHub Releases, itch.io, a CDN), set `builds.<platform>.url` in the game's JSON plus `sha256`, `size` and `version`. Download counting still works because `/api/download/...` redirects.

> **Hosting note.** Many free hosts (Render, Railway, Fly) wipe the local disk on redeploy. Either attach a persistent disk/volume for `builds/`, or host builds externally with `url` as above. Everything else lives in Neon.

## Security
- **Passwords:** scrypt hashes; rules of 8+ characters with a letter and a number, not a common password, and not containing your name or email.
- **Sessions:** HttpOnly SameSite cookie; only a SHA-256 of the token is stored; 30-day sliding expiry. Changing or resetting a password signs out other devices.
- **Abuse protection:** CSRF protection on every write (custom header plus Origin check), and rate limits on sign-in, signup, reset, reports and forms.
- **Privacy:** no account enumeration on signup or reset. Analytics are cookieless (daily-rotating hash).
- **Production:** run behind HTTPS with `TRUST_PROXY=1`.

## Project layout
```
server.js            HTTP server, API, pages, SEO, email triggers
lib/pg.js            Postgres wire-protocol client (TLS, SCRAM, channel binding, pool)
lib/schema.sql       Tables (created automatically)
lib/auth.js          Passwords, sessions, one-time tokens
lib/mail.js          SMTP client, email template, outbox
lib/util.js          Helpers
data/seed.json       Starter content (used only when the database is empty)
public/              Pages, CSS, JS, assets, service worker
docs/GAME-INTEGRATION.md   Update checks and crash reports from inside the games
```

## Content to replace before launch
- Social links, contact emails, "Based in Ghana" and the founder bio/quote.
- Edit them in **Dashboard → Content**; changes are live immediately.


## Events, referrals, creators and push notifications

Read [`docs/ENGAGEMENT-OPERATIONS.md`](ENGAGEMENT-OPERATIONS.md) before enabling these features. Event entry is always free; event rewards are non-cash and are granted to accounts. Referral attribution starts from `/?ref=CODE` links. Creator statistics are private to the associated account. Push notifications remain disabled until VAPID keys and `CRON_SECRET` are configured in the deployment environment.
