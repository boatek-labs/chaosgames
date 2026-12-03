# Chaos Games — studio website

**Dream / Create / Play.** The official site for Chaos Games, the studio of **Gad Ackah**.

There are **no npm packages to install**. It runs on plain Node 18+, so it works on a laptop, a VPS or **Termux on Android**.

```bash
cd chaos-games
ADMIN_KEY=pick-a-long-secret node server.js
# Site:  http://localhost:3000
# Admin: http://localhost:3000/admin
```

## What's on the site

| Section | What it does |
|---|---|
| **Hero** | The Chaos Games logo with a live low-poly "plexus" network behind it that reacts to the cursor (same style as the logo art). Shows live stats and shortcut cards for the latest release, the next game and hiring. |
| **Library** | Dark, launcher-style game grid. Filter by status or platform. Each card shows its version, status and platforms, plus a wishlist heart. |
| **Download center** | One row per game with Windows / Android / Linux / macOS / Browser. **Detects the visitor's OS** and highlights their build. Every build shows its version, size and a **SHA-256** fingerprint the player can copy. Downloads support resume and are counted. |
| **Game page** (`#game/<slug>`) | Tabs for Overview, Downloads, Changelog (version timeline) and System requirements. |
| **Upcoming** | Live countdown to the target date, a development progress bar per discipline (Design/Code/Art/Animation/Audio), and wishlist + "notify me". |
| **Wishlist** | Heart any game. The list is saved on the visitor's device and counted on the server. The drawer can collect an email for launch notifications. |
| **Studio** | Gad's founder card and the Dream → Create → Play process. |
| **Careers** | Open roles: 3D Animator, Rigging Artist / Character TD, Modeler, Tech Artist/VFX and Concept Artist. The application form takes a portfolio link, tools and availability. |
| **Devlog** | News and patch notes. |
| **Support** | FAQ (APK install, SmartScreen, Linux chmod) and a **bug report form** that pre-fills the game version and the player's platform. |
| **Newsletter, Contact/Press** | Collected in admin. |
| **PWA** | Installable to a home screen, and works offline after the first visit. |
| **Search** | Press `/` anywhere and search across games, jobs, devlogs and the FAQ. |

## Admin (`/admin`)
Log in with your `ADMIN_KEY`. From there you can:
- **Publish a version**: the patch notes become the changelog and the game's current version updates everywhere.
- **Upload a build** (.apk/.exe/.AppImage/.dmg…) with a progress bar. The server stores it in `builds/<game>/<version>/` and computes the SHA-256.
- Or **link an external build** (Play Store, itch.io, GitHub Releases).
- Review **applications** (new → reviewing → interview → accepted/declined) and **bug reports**.
- Post to the devlog, read messages, copy subscriber emails, and **download a backup**.
- Edit or add **games** as JSON: status, release date, palette, features, progress, `"cover": "/assets/art.jpg"`.

## In-game update check
Games can ask the site whether a newer version exists:
```
GET /api/latest/skyline-rush?platform=android&current=1.0.0
→ { "latest":"1.1.0", "updateAvailable":true, "download":"/api/download/skyline-rush/android", "notes":[…] }
```

## Files
```
server.js          zero-dependency Node server + JSON API
data/seed.json     starting content (games, roles, posts, FAQ). Edit freely.
data/db.json       live database (created on first run). Back it up.
builds/            uploaded game files
public/            the website (vanilla HTML/CSS/JS, no build step)
  assets/          logo variants cut from the Chaos Games logo + app icons
  js/art.js        plexus background + generated low-poly cover art
  data/site.json   auto-exported snapshot, so the front-end also works on static hosts
```
`npm run reset` deletes `db.json` so the site starts again from the seed.

## Before going live
1. Replace the **placeholder content** in `data/seed.json`: *Shardfall* and *Project NEXUS* are made-up working titles, and the social links, email and Skyline Rush details need checking. Then run `npm run reset` once.
2. Add real key art: put images in `public/assets/` and set `"cover"` on each game. Until then, every game gets its own generated low-poly cover in its palette.
3. Upload the real Skyline Rush APK in admin.
4. Set a strong `ADMIN_KEY` and serve over HTTPS (for example Caddy or nginx in front, or Render/Railway/Fly). On Termux, keep it running with `termux-wake-lock`.

Static-only hosting (GitHub Pages/Netlify) also works for browsing: the front-end falls back to `data/site.json`. Downloads, forms and admin need the Node server, though.

## Ideas for later
- Email sending for launch notifications (Nodemailer + SMTP) and the newsletter
- Player accounts, comments and leaderboards fed by the games
- Press kit page (logo zip, screenshots, fact sheet)
- React migration: the API is already clean JSON, so a React front-end can drop straight in
