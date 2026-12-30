# Selling a game: how paid downloads are protected

What the website does, what each game build still has to do itself, and what cannot be stopped.

## What the website already enforces

- **Per-platform payment.** In Admin → Game store, tick the builds buyers must pay for. Unticked builds stay free (for example Windows paid, Android free). Ticking all four means every platform, including builds added later.
- **Private storage.** A paid build is only accepted when it was uploaded as *Game store · private build*. It has no public address, and the public API never returns its location. Free builds keep a normal public download.
- **Checkout.** The price is calculated on the server (the browser never sends an amount). A purchase is confirmed only when Paystack reports the same amount and currency for that reference, through the signed webhook or a direct verification. Confirming twice does nothing the second time.
- **Lost returns.** If a buyer pays and closes the tab, the order is verified again with Paystack when they next open their library, so a delayed webhook never leaves a paying customer locked out.
- **Owners never pay again for a new version.** Ownership belongs to the account and the game, not to a version number. A new release is instantly available to every owner, the buy button is replaced by their library, and the update email tells owners it is included. Before any checkout starts, an earlier unfinished payment for the same game is settled first, so nobody is charged twice.
- **Account needed.** A person who clicks a paid download without being signed in, or without a verified email, is sent to sign-in with a message explaining that the purchase lives on the account and keeps new versions free. A suspended account cannot download.
- **Download any time.** Access is tied to the account, not to a link. A buyer can sign in on any device and download again; every download creates a fresh signed link that expires after 15 minutes.
- **Sharing guard.** Each paid download is logged against the account (hashed network address, country, build, time; deleted after 90 days). More than 20 downloads, or downloads from 6 or more different networks, within 24 hours pauses downloads for that account.
- **Refunds and gifts** change access immediately, because access is looked up at every download.
- **In-game licence check.** `GET /api/game/entitlements` with the player's game token returns `owned` (purchase, gift or event reward), `fullGameAccess` and `checkedAt`.

## What each paid build should do

None of these is unbreakable. Anything that runs on a player's device can eventually be read or patched. The goal is to make casual copying and quick cracks not worth the effort.

1. **Check ownership at start and for premium content.** Sign the player in with the game-auth flow, call `/api/game/entitlements`, and remember the result for a few days so the game still works offline. Never keep an "unlocked" flag in a save file or setting the player can edit.
2. **Keep the valuable parts on the server.** Content that is only delivered after the ownership check (extra levels, unlock data, online features) cannot be copied from the download. This is the one strong protection.
3. **Godot:** export with *Encrypt exported PCK* (and *Encrypt index*) turned on using your own encryption key, export from a release template (not debug), and strip debug symbols. The key is inside the executable, so this stops casual extraction only. Move sensitive logic into C# or a GDExtension.
4. **Unity:** build with IL2CPP, enable code stripping, switch off *Development Build*, and use an obfuscator for any C# that must stay in.
5. **Android:** sign every release with the studio key, turn on R8 minification, never put the keystore or its password in the repository, and have the game check its own signing certificate at start.
6. **Never put secrets in a build:** no API keys, no admin or signing credentials, no private endpoints. Anything in a build can be read.
7. **Version builds** so a leaked build can be identified and its version retired (set an older minimum version in the update check).

## Limits worth knowing

- A paid build can still be copied by someone who has legitimately bought it and then shares the file. The sharing guard and account checks make that slow and visible, not impossible.
- Per-buyer watermarking (a different file for every buyer) is possible later but needs a build step outside the website.
- The website cannot stop a determined person from reverse engineering a game they hold. It can make sure they cannot get the file without paying, and that paying customers can always get it back.
