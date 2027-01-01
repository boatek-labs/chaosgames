# Chaos Games — Game Build Metadata Contract

This document defines the optional machine-readable manifest and README conventions for game builds uploaded to https://chaos-games-two.vercel.app.

## Recommended package contents

Include these files in a distributable archive when practical:

- `README.md` — player-facing installation, controls, compatibility and support information.
- `chaos-game.json` — machine-readable game/build metadata.
- Actual game binaries and required data/libraries.

For a single-file APK or EXE, the manifest may live in the source project or alongside the release archive. The website must still inspect the uploaded binary's own metadata where possible.

## Manifest example

All values below are examples/placeholders. Replace them with verified project facts; omit unknown fields rather than guessing.

```json
{
  "schemaVersion": 1,
  "game": {
    "slug": "game-slug",
    "title": "Game Title",
    "description": "Accurate short description of the game.",
    "engine": {
      "name": "Godot",
      "version": "4.x"
    }
  },
  "build": {
    "version": "1.0.0",
    "channel": "stable",
    "platform": "android",
    "architecture": ["arm64-v8a"],
    "packageId": "com.studio.game",
    "releaseDate": "YYYY-MM-DD"
  },
  "requirements": {
    "minimumOs": null,
    "targetOs": null,
    "cpu": null,
    "ram": null,
    "gpu": null,
    "graphicsApi": null,
    "storage": null,
    "evidence": {
      "minimumOs": "project-config",
      "targetOs": "project-config",
      "cpu": "unknown",
      "ram": "unknown",
      "gpu": "unknown",
      "graphicsApi": "project-config",
      "storage": "unknown"
    }
  },
  "playerInfo": {
    "controls": ["Describe actual controls"],
    "installSteps": ["Describe actual installation steps"],
    "network": "offline",
    "knownIssues": []
  },
  "changes": {
    "added": [],
    "changed": [],
    "fixed": [],
    "removed": []
  },
  "testing": {
    "status": "not-tested",
    "environments": [],
    "testedAt": null
  }
}
```

## Allowed evidence labels

- `binary-metadata` — extracted from the uploaded binary/package.
- `project-config` — read from Godot/Unity project/export settings.
- `readme` — documented in README; not independently verified.
- `developer-confirmed` — explicitly supplied or confirmed by the developer.
- `qa-tested` — verified by an actual test; include device/OS and date.
- `unknown` — no reliable evidence available.

Do not treat `readme` or `binary-metadata` as proof of performance requirements. Minimum RAM/GPU/CPU and practical compatibility claims require developer confirmation or QA testing.

## Platform-specific notes

### Android
Record package ID, version name/code, minSdk, targetSdk and supported ABIs when extractable from the APK. SDK declarations are compatibility metadata, not proof of performance.

### Windows
Record PE architecture, executable name, bundled runtime/dependency clues and documented OS requirements. Do not execute the EXE to inspect it.

### Linux
Record ELF architecture, required shared-library clues, package format and documented distribution/runtime requirements.

## Release notes
Only include changes that are explicitly recorded by the developer or supported by a trustworthy project diff. Do not infer gameplay changes from an opaque binary. The publishing AI may clean up wording, but it must not invent features or fixes.

## Pasting game details into the admin

The admin game page has a **Paste game details** box. Paste the metadata text (JSON, `schemaVersion` 1) and press **Fill form**. The text is parsed and validated, the form is filled, and you review, edit and save. Only the parsed fields are stored; the pasted text itself is not kept.

- Invalid text shows the line and column of the problem and leaves the form unchanged.
- Unknown extra fields are ignored. A newer `schemaVersion` is accepted with a warning.
- `null`, empty lists and `"unknown"` are valid and stay as given. They show as "Not specified" on the game page.
- `slug` is the unique game ID. Pasting the same slug with a new `version` updates the game and keeps earlier release history.
- Per-platform data is stored under each platform (`android`, `windows`, `linux`). Pasting one platform never overwrites another.
- Pasting never publishes. New games are saved as drafts and are hidden from the public site, sitemap and downloads until an admin presses **Publish**. The release channel defaults to `beta` unless chosen.
- Images are https links or site paths, never embedded data.
- Manual entry in the form works the same way.

### Evidence labels
`unknown`, `binary-metadata`, `project-config`, `readme`, `developer-confirmed`, `qa-tested`. The label is shown next to the system requirements.

### Build filenames
Uploads are matched to a platform by name: `<slug>-<version>-android.apk`, `<slug>-<version>-windows.exe`, `<slug>-<version>-linux.x86_64`. A name that follows this pattern must agree with the selected game, platform and version. Other names are still accepted. SHA-256 and size are always calculated by the backend.

### Pictures, trailer and videos
In the same game form, **Pictures and trailer** lets an admin upload or link a cover image, screenshots (JPEG, PNG, WebP or GIF, up to 12 MB each) and gallery videos (MP4 or WebM, up to 200 MB), add captions, reorder, set any screenshot as the cover, remove items, and set a YouTube trailer link. These changes are saved on their own with **Save pictures** and never touch builds, requirements or release history. Pasted details only replace screenshots that came from an earlier paste; pictures added by hand are kept.

## Game tools (admin, Content → Games → Checklist and tools)

- **Checklist before publishing.** Lists what is missing (title, description, cover, a screenshot, a build for every platform marked available, installation, controls, requirements with evidence, release date and notes). Items marked *must fix* are blockers; the rest are suggestions. Publishing is never automatic.
- **Preview as a player.** Creates a link that shows a draft game exactly as players would see it. The link works for 30 minutes and anyone holding it can view that draft.
- **Saved versions.** The last 10 versions of the game details are kept. Restoring does not change release history, builds or pictures, and the restore itself can be undone.
- **Change the slug.** Moves the game, its wishlists, purchases, grants, downloads, scores, beta requests and comments to the new slug. The old page address redirects (301) to the new one. Build metadata and download records are not rewritten except for the slug.
- **Email players about an update.** Only sends when an admin clicks send. Recipients are verified accounts that allow update emails and own or wishlisted the game; nobody receives the same version twice. The version must exist in the release history.
- **Unsaved changes warning.** Switching game or leaving the page asks first when the form has unsaved edits.

## Android build details from the APK

When an `.apk` is chosen in Releases, the browser reads `AndroidManifest.xml` (never runs the file) and shows package ID, version name and code, minimum and target API and the CPU folders found in `lib/`. "Save these" stores them as the game's Android details with source `apk-manifest`. RAM, GPU and storage requirements cannot come from an APK and are left unchanged. If the version in the file name differs from the APK's version name, a warning is shown.

## Play counts (optional, consent only)

A game may report anonymous launches and crashes: `POST /api/telemetry` with `{ "slug": "skyline-rush", "version": "1.2.0", "platform": "android", "event": "launch", "consent": true }` (`event` is `launch`, `crash`, `install` or `session`; a `session` event also needs `"seconds"`, the length of the play session, 5 to 43200). Requests without `consent: true` are rejected. Only daily totals per game, version, platform and event are stored; no player, device or IP identifier. Download counts record download starts. Files are served by storage, so the site cannot see whether a download finished; it instead counts refused links (build missing or still being verified) and optional anonymous "Did the download work?" answers from players (`POST /api/download-report`), shown as Download health in the admin. Those answers are a sample, not a total.

## Player page

Screenshots and trailers show as one compact scrolling row; selecting an item opens a viewer with thumbnails, zoom, swipe and keyboard controls. "New since you last downloaded" appears when this browser downloaded an older stable version. "Check my device" compares typed memory against the published minimum and says it cannot tell when no minimum is published.

## Deleting a game or upcoming project

Content → Games → Checklist and tools → "Delete this game". The panel first lists what would be removed; the admin must type the slug to confirm. Removed: the game record and redirects, devlog posts tagged to it, wishlists, download records and counts, scores, comments, beta requests, event rewards, access codes, collaborator links, and uploaded files (storage failures are reported so they can be removed manually). A game with successful purchases or grants cannot be deleted because payment records are kept; unpublish it instead. New live games appear automatically in the sitemap, the footer Games list and the page-link band above the footer.

## Confirming a download reached a device

The site can only see that a download was started. To confirm that the file arrived and ran, the game reports its first launch of each version. The admin shows this as "Confirmed on a device" next to "Downloads started".

Rules for the game:
- Send it only after the player has agreed (a one-time "Share anonymous play statistics?" choice in the game, remembered locally). With no agreement, send nothing.
- Send `install` once per installed version, on the first launch after install or update. Remember that you sent it (for example a saved flag named after the version).
- Send the exact `version` and `platform` (`android`, `windows`, `linux`) that match the uploaded build. No player ID, device ID or IP is stored.
- Failure to send must never affect gameplay: fire and forget, short timeout.

Request: `POST /api/telemetry` with `{ "slug": "null-run", "version": "4.1.0", "platform": "android", "event": "install", "consent": true }`. The reply is `204`.

Godot (GDScript):
```gdscript
func report_first_launch(slug: String, version: String, platform: String) -> void:
	if not Settings.share_stats: return          # the player's saved choice
	var flag := "reported_install_" + version
	if Settings.get_flag(flag): return
	var http := HTTPRequest.new(); add_child(http); http.timeout = 8.0
	http.request("https://YOUR-SITE/api/telemetry", ["Content-Type: application/json", "x-cg: 1"], HTTPClient.METHOD_POST,
		JSON.stringify({"slug": slug, "version": version, "platform": platform, "event": "install", "consent": true}))
	Settings.set_flag(flag, true)
```

Unity (C#):
```csharp
IEnumerator ReportFirstLaunch(string slug, string version, string platform) {
    if (PlayerPrefs.GetInt("share_stats", 0) != 1 || PlayerPrefs.GetInt("reported_install_" + version, 0) == 1) yield break;
    var body = JsonUtility.ToJson(new Report { slug = slug, version = version, platform = platform, eventName = "install", consent = true }).Replace("eventName", "event");
    using var req = new UnityWebRequest("https://YOUR-SITE/api/telemetry", "POST") { uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(body)), timeout = 8 };
    req.SetRequestHeader("Content-Type", "application/json"); req.SetRequestHeader("x-cg", "1");
    yield return req.SendWebRequest();
    PlayerPrefs.SetInt("reported_install_" + version, 1);
}
[System.Serializable] class Report { public string slug, version, platform, eventName; public bool consent; }
```
Replace `YOUR-SITE` with the site address from the game's own configuration; do not hardcode it in shared documentation.
