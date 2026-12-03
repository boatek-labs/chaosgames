# Chaos Games — studio website

**Dream / Create / Play.** The official website for Chaos Games.

## Project structure

```
api/
  [...path].js       Vercel serverless API entry
data/
  seed.json          Initial studio and game content
public/
  index.html         Main website
  admin.html         Admin interface
  assets/            Logos, artwork and app icons
  css/style.css
  js/                Front-end scripts
  data/site.json     Static fallback content
server.js            Shared API + local Node server
vercel.json          Vercel routes
package.json
```

## Run locally

Requires Node.js 20 or newer. No third-party npm packages are needed.

```bash
npm start
``

Open http://localhost:3000. Set `ADMIN_KEY` to a private value before using the local admin interface.

## Deploy on Vercel

The repository is structured so the repository root is the Vercel project root.

- Framework preset: **Other**
- Root Directory: **.** (repository root)
- Build Command: leave empty
- Output Directory: leave empty
- Install Command: leave empty

Pushes to `main` can then trigger deployments through the connected Git repository.

The homepage and its assets are served as static files. API routes run as a Node.js serverless function and persist application state in Neon PostgreSQL. On first API use, the server creates the `chaos_games_state` table and seeds it from `data/seed.json` only if the state row does not already exist. Local development continues to use `data/db.json` unless `DATABASE_URL` is supplied.

Uploaded game binaries should be hosted in durable object storage or release hosting, not written into a Vercel function filesystem.

## Neon PostgreSQL

1. Create a Neon project and database.
2. In Neon, open **Connect**, select the database and role, and copy the pooled connection string.
3. Add it to Vercel as the server-side environment variable `DATABASE_URL` for Production, Preview, and Development. Do not commit it or put it in browser JavaScript.
4. Redeploy. The application automatically creates `chaos_games_state` and seeds its initial JSONB state once. Existing database contents are never overwritten by the seed.
5. For local development, set `DATABASE_URL` in your local environment to use Neon; otherwise the app uses `data/db.json`.

The JSONB state row preserves the existing API data shape. Optimistic revision checks reject conflicting simultaneous writes with HTTP 409 instead of silently overwriting newer data. Build-file uploads still require object storage; Vercel function filesystems are not persistent.

## Local database

The first local run loads `data/seed.json` and creates `data/db.json` when a change is saved. Back up `data/db.json` before resetting it.

```bash
npm run reset
``


## Player accounts and launch notifications

Player accounts use scrypt password hashes and random, hashed server-side session tokens stored in the Neon state database. The browser receives an HttpOnly, SameSite=Lax session cookie. Accounts can keep a wishlist synced across devices and control launch-notification preferences. Signed-in users can change their password after confirming the current password, and can revoke other active sessions. Password changes automatically revoke other sessions while preserving the current session. Registration asks users to confirm their password; account screens show whether email verification is still pending.

Email delivery is intentionally not enabled yet. Game launch and version notification recipients are placed in the persistent admin notification queue. The admin panel's **Launch queue** tab shows pending deliveries. No email is sent until SMTP is configured and a delivery worker is added.

Planned Vercel environment variables for the SMTP integration:

- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS` (sensitive)
- `SMTP_FROM`

Do not add SMTP credentials to source control. Account email verification and password-reset delivery remain deferred until SMTP is configured. Do not treat an unverified address as verified; do not promise password recovery until the mail flow is implemented and tested.
