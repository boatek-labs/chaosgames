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

The homepage and its assets are served as static files. API GET routes run as a Node.js serverless function. Vercel's function filesystem is read-only and temporary, so this deployment deliberately returns HTTP 503 for data-changing form/admin requests until durable database storage is configured. It does not pretend that in-memory writes are saved. Local development continues to use `data/db.json`.

Uploaded game binaries should be hosted in durable object storage or release hosting, not written into a Vercel function filesystem.

## Local database

The first local run loads `data/seed.json` and creates `data/db.json` when the first change is saved. Back up `data/db.json` before resetting it.

```bash
npm run reset
``
