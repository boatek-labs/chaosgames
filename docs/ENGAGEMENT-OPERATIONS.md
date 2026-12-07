# Engagement operations: events, rewards, referrals, creators and push

This release adds the workflows to the existing Node.js + Neon application. The schema is applied idempotently during the normal server startup through \`lib/schema3.sql\`.

## Events and account rewards

- Public event list: \`GET /api/events\`
- Free registration: \`POST /api/events/:slug/register\`
- Account rewards: \`GET /api/me/rewards\`
- Cookie-authenticated game entitlement lookup: \`GET /api/me/entitlements/:gameSlug\`
- Admin dashboard: \`/admin/engagement\`

Registrations require a signed-in account with a verified email. A unique event/account constraint prevents duplicate entries. The event row is locked while registrations are checked so the participant limit is not exceeded by concurrent registrations.

Events have only draft/open/closed/completed states. There is no event payment, event pass, refund or cash-payout flow. A creator/admin chooses the winner; that creates a **Pending** reward. An administrator must separately grant it. A grant is recorded with the administrator and date, and queues a winner email. Admins can revoke a granted reward; the entitlement API stops returning it immediately.

Reward types:
- \`premium_feature\`: requires a game slug and a feature code.
- \`full_game_access\`: requires a game slug.
- \`custom\`: a text-described non-cash reward.

### Desktop-game authorization

Do not send a user ID from the game and trust it. The account page/app must first authenticate the player and call \`POST /api/game-auth/code\` with \`{ "game": "your-game-slug" }\`. The server returns a one-use code valid for five minutes. The game exchanges it with \`POST /api/game-auth/exchange\` and receives a scoped bearer token. It then calls \`GET /api/game/entitlements\` with that bearer token. Tokens are stored hashed in Neon, are restricted to one game and expire after 30 days. The game should store them in its platform secure storage and refresh by asking the player to sign in again when they expire.

For a web game already using the Chaos Games account cookie, \`GET /api/me/entitlements/:gameSlug\` is sufficient. Never expose database IDs or trust entitlement claims supplied by a client.

## Referral attribution

The account's referral link is returned by \`GET /api/referrals/me\`; it looks like \`https://your-site/?ref=CODE\`. The home-page script captures the code and the server stores it in a 30-day HttpOnly, SameSite=Lax cookie. A sign-up from the same browser is attributed to that referral owner. Self-referrals are ignored, an account can be attributed only once, and a successful email verification marks the sign-up as verified. Visit records store a salted daily HMAC rather than a raw IP address. The creator dashboard separates visits, sign-ups and verified sign-ups.

## Creator-owned analytics

An administrator opens \`/admin/engagement\` and assigns a creator profile to an existing account. The creator sees their own profile at \`/creator\`. Statistics are scoped to the authenticated creator account: devlogs explicitly attributed to that account, views for those devlogs, comments, event entries/wins, downloads for the games assigned to the profile and that account's referral performance. Existing devlogs created before attribution was added are not automatically claimed by a creator.

Creators need the existing content permissions to publish devlogs. Creator analytics do not grant administrator permissions.

## Push notification setup

Push is deliberately disabled until all four Vercel Production environment variables are configured:

- \`VAPID_PUBLIC_KEY\`
- \`VAPID_PRIVATE_KEY\`
- \`VAPID_SUBJECT\` (a valid \`mailto:\` contact or HTTPS contact URI)
- \`CRON_SECRET\` (a long random secret)

Generate a VAPID key pair locally after installing dependencies:

\`\`\`bash
node -e "console.log(require('web-push').generateVAPIDKeys())"
\`\`\`

Put the public and private key values into the corresponding Vercel environment variables. Keep the private key and cron secret out of Git, browser code, and chat. Set \`VAPID_SUBJECT\` to a contact address you monitor. Generate a separate random cron secret, for example with \`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"\`.

The user visits \`/notifications\`, grants browser permission and subscribes. The server checks the endpoint and keys, then sends a test notification. A subscription is recorded as verified only after the push provider accepts that test send. This confirms provider acceptance, not that the device displayed the notification or that the user opened it. Users can disable push for their account on the same page.

Vercel Cron calls \`GET /api/cron/daily-challenge\` daily at 12:00 UTC. Vercel sends the \`Authorization: Bearer $CRON_SECRET\` header when that environment variable is present. The job only sends when an active challenge is scheduled for the database's current date. Vercel Cron delivery is best effort; monitor its run logs and do not treat a scheduled time as a guaranteed delivery time. Admins schedule or update a challenge in \`/admin/engagement\`. Per-device/date delivery records prevent a successful notification from being sent twice. Expired push endpoints are removed; failed attempts are recorded for retry on the next run.

After adding or changing Vercel environment variables, redeploy Production. Check the Push notification stats section and Vercel Cron execution logs. If VAPID values are absent or invalid, the system fails closed and does not pretend notifications are enabled.

## Verification checklist

1. Create an account, verify its email and register for an open event. Try registering twice and confirm the second attempt is rejected.
2. Select a registered participant as a winner. Confirm the award is Pending, grant it, and check the account's Event rewards section.
3. For a game reward, use the game authorization flow and verify that the feature appears only for the right game/account. Revoke the award and verify it disappears.
4. Open a referral link in a new browser session, create a different account and verify its email. Confirm the creator's verified referral count changes; confirm self-referrals do not count.
5. Assign a creator profile to an account and create a new devlog while authenticated as that account. Confirm only that creator's dashboard shows it.
6. Configure VAPID/cron secrets, enable browser notifications, confirm the verification notice, schedule a test challenge for the next date, and inspect the next cron execution.

The push-provider and email delivery portions require valid production environment settings. The application does not claim a push was delivered to the user's device solely because a provider returned success.
