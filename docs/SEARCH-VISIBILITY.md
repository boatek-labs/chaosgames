# Search visibility and indexing

Production website: https://chaos-games-two.vercel.app

## Current SEO implementation

- The homepage receives server-rendered title, description, canonical URL, robots directive, Open Graph metadata, Twitter cards, and Organization + WebSite structured data.
- Game pages receive server-rendered game-specific metadata and VideoGame structured data.
- Devlog pages receive server-rendered metadata and BlogPosting structured data.
- Public static pages use page-specific titles, descriptions, and canonical URLs.
- The XML sitemap lists canonical public routes and only includes last-modified dates when content supplies a meaningful date.
- The robots file allows the read-only public APIs used to render crawlable site content: /api/site, /api/games/, /api/events, and /api/known-issues. Other API routes remain blocked.
- Private account, creator and notification views use noindex directives.

## Production configuration

Set SITE_URL to https://chaos-games-two.vercel.app in Vercel Production. Keep this value consistent across canonical tags, structured data, sitemap entries, Open Graph metadata and application referer headers.

Use the real studio name, its Ghana location and founder information accurately. Avoid keyword stuffing and unrelated alternative brand names.

## Google Search Console checks

The repository includes a Google site-verification HTML file at /googlee17e6c0bca8fbb78.html. The file is reachable in production, but its presence alone does not confirm that the property is verified in the correct Search Console account.

1. Open the verified URL-prefix property for https://chaos-games-two.vercel.app.
2. Inspect the homepage and an important game page.
3. Confirm that crawling is allowed, page fetch succeeds, indexing is allowed and Google-selected canonical matches the Vercel URL.
4. Submit https://chaos-games-two.vercel.app/sitemap.xml in the Sitemaps report.
5. Request indexing for the homepage and the most important game pages after the live URL test succeeds.

A sitemap and indexing request help discovery but do not guarantee indexing or a particular position in Search results. Use the Page indexing report to identify the exact exclusion reason when Google reports one.


## Favicon and brand identity (December 2026)

- The root paths `/favicon.ico` and `/favicon.png` are served from the actual square Chaos Games icon at `/assets/icon-512.png`; neither path returns a Vercel placeholder or an HTML 404.
- Every server-rendered SEO page declares the root favicon and Apple touch icon.
- Organization and publisher structured data use the same square Chaos Games icon as an ImageObject.
- The homepage server-renders links and excerpts for the latest six public devlog posts as well as its game directory. Search crawlers can discover those article URLs without executing the client-side renderer.
- Game and devlog pages include BreadcrumbList structured data.
- The robots file blocks private admin and API endpoints only; it does not block public HTML pages. Account, creator and notification pages remain crawlable so their existing noindex directives can be read.
- The production `SITE_URL` environment variable is confirmed as `https://chaos-games-two.vercel.app`.

## Mobile search visibility

Google generally uses mobile-first indexing: the mobile-rendered version is the primary version used for indexing. This application serves the same server-rendered HTML and metadata regardless of user-agent and includes a viewport meta tag. Search positions can still vary between desktop and mobile because of query context, location, personalization, ranking changes and Search Console's indexing state.

After deploying favicon changes, inspect the homepage and priority game URLs in Search Console's URL Inspection. Check the Google-selected canonical, crawl status and mobile-rendered HTML, then request indexing where appropriate. A favicon refresh and a ranking change are controlled by Google and are not guaranteed by deployment.
