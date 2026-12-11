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
