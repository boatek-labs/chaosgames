# Chaos Games events and non-cash rewards

## Confirmed event rules

- Every event is free to enter. Do not charge an event pass or use Paystack checkout for event registration.
- Paystack remains available for unrelated existing site features, such as optional studio support.
- Event prizes are non-cash rewards, not cash amounts or Mobile Money payouts.

## Reward types

1. **Game-specific premium access** — unlock selected premium features for one named game.
2. **Full game access** — grant a winner access to a full game or a designated full-game edition.
3. **Custom reward** — an administrator-defined reward with a clear description and claim instructions.

## Granting rewards

- A reward is attached to the winner's Chaos Games account and scoped to the relevant game.
- The default entitlement mechanism is an account flag checked by the game through a server-side entitlement API.
- The dashboard tracks each reward as **Pending** or **Granted**, with grant date, administrator and optional note.
- Winners receive an email describing the reward and how to access it.
- Administrators can revoke an entitlement with an audit note. Do not expose private entitlement tokens or account identifiers publicly.

## Event operations

- Registration is free and tied to a signed-in, email-verified account.
- Team events, rounds, schedules, standings and score review can remain.
- Do not show Mobile Money number, payout method, cash prize amount, or a “marked paid” state in the event reward workflow.
- Before an entitlement is granted, administrators should verify the result and the winner's account.

## Integration contract

Games should ask the Chaos Games API whether the authenticated player has a specific entitlement for that game. The site must validate the session or short-lived signed token server-side; a client-supplied user ID is not sufficient. The response should expose only the entitlement code, active state and expiry (if any), not other account information.

## Not yet implemented

This document records the agreed design. It does not mean the event module, entitlement API, dashboard grant flow, or winner emails are already live. These require implementation and testing before being advertised.

## Winner draws, cancelling and editing (added)

- **Draw winners** (dashboard, Engagement tools, Events, Registrations panel): *Random draw* picks from email-verified, non-banned registrations with a cryptographic shuffle. *Top scores* ranks registrations by their best leaderboard score for the chosen game during the event window (`starts_at` to `ends_at`), matching the leaderboard name to the player's in-game name. Both fill only the remaining winner places and create pending rewards you then grant. Each draw is stored in `event_draws` (audit log shown under the draw buttons).
- **In-game names are unique per event** (case-insensitive), so a score cannot be claimed by two players.
- **Players can cancel** a registration (`DELETE /api/events/:slug/register`) until the event starts.
- **Event editing**: `PATCH /api/admin/events/:slug` now accepts dates, participant limit, winner count and reward text, with the same validation as creation.
- **Public winners**: completed events list the winners' in-game names on `/events`.
