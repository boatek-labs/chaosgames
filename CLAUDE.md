# Project Instructions — Chaos Games

These instructions are persistent project context for any coding assistant working in this repository. Follow them on every task unless the developer explicitly overrides a rule.

## Product and publishing context
- This repository belongs to the Chaos Games website and its game publishing workflow.
- Website: https://chaos-games-two.vercel.app
- Studio: Chaos Games, an independent game studio based in Ghana.
- The site is the official destination for game pages, release history, downloads, system requirements, announcements and player support.
- Games are developed with Godot and Unity. Do not assume one engine for every title; check the specific project.
- The production website uses Node.js, vanilla HTML/CSS/JavaScript, Neon PostgreSQL and Vercel. Preserve the existing architecture and zero-build-step conventions unless a task explicitly requires a change.
- Existing site content is stored in Neon as JSON documents. Do not create a second competing source of truth in static JSON files.

## Important confidentiality and public-facing rules
- Do not mention internal coding assistants, AI coding tools, prompts, or development workflow in game files, player-facing copy, release notes, website content, metadata, support replies, announcements, commit messages, or public documentation.
- Never add credits, acknowledgements, hidden metadata, comments, or strings that disclose which coding assistant helped edit a game.
- Describe the work in terms of the game and its actual changes. Do not imply that a tool authored or tested the game.
- Internal project instructions may guide development, but must never be surfaced in the public website or bundled into a player-facing build.

## Game integration requirements
When editing or preparing any game that will be published on Chaos Games:
1. Preserve the game's identity, existing mechanics, art direction, controls, save data compatibility and platform-specific behaviour unless the task explicitly changes them.
2. Do not add placeholder, fabricated or guessed game facts.
3. Keep a clear version number and platform for every release. Never silently change a version or claim a build is stable without confirmation.
4. Add or update the game's integration metadata file described in `docs/GAME-BUILD-METADATA.md` when the project structure allows it.
5. Include a concise README in the distributable package where practical. It should explain the game, installation/launch steps, controls, supported platforms, known issues and verified system requirements.
6. Keep Android, Windows and Linux requirements separate. Do not copy requirements from one platform to another.
7. Include only features that exist in the actual build. Clearly label planned features as planned; do not describe them as available.
8. If a requested change affects controls, save formats, network services, permissions, performance, rendering, input, platform support or dependencies, record that in the release notes and integration metadata.
9. Do not include secrets, API keys, private endpoints, signing credentials, admin credentials, personal data or development-only files in a distributable build.
10. Do not run uploaded or third-party executables as a way to inspect them. Inspect source, project settings, manifests, archives and static binary metadata only.

## Metadata the website's publishing AI needs
For each game/build, provide as much of this as can be verified:
- Game title and stable slug.
- Short tagline and accurate player-facing description.
- Engine and engine version (Godot/Unity and exact version if known).
- Game version, release date, channel (stable/beta/alpha/hotfix) and target platform.
- Architecture and package identifiers (Android application ID; Windows/Linux architecture).
- Minimum and target operating-system versions where known.
- CPU, RAM, GPU/API and storage requirements only when supplied by the developer or verified through testing.
- Controls and input methods.
- Languages, accessibility options and supported display modes if present.
- Online/offline behaviour, network requirements and account requirements.
- Install/launch instructions and known issues.
- Changelog: actual additions, changes, fixes and removals for this build.
- Evidence/source for each technical requirement: project configuration, package metadata, developer confirmation or QA test.
- Test environment and test date for any QA-verified compatibility claim.

## Evidence and honesty rules
- Distinguish extracted facts, developer-reported facts, QA-tested facts and AI-generated suggestions.
- APK manifests can establish package ID, version and SDK declarations, but do not prove actual RAM/GPU performance requirements.
- PE/ELF metadata can establish binary architecture and some linked dependencies, but does not prove minimum system requirements.
- README claims are documentation, not proof that the build was tested.
- Never invent minimum RAM, GPU, CPU, storage, OS compatibility, frame rate, benchmark results or device support.
- If a value is unknown, leave it unknown and ask the developer. Do not fill it with a plausible guess.
- AI suggestions must remain drafts until a human developer/admin approves them.

## Release workflow
Before considering a game change ready for publishing:
1. Inspect the relevant project and identify the engine, target platform and existing release state.
2. Make only the requested changes; avoid unrelated refactors.
3. Run the available project checks and tests. If a game build cannot be launched or tested in the current environment, state that clearly.
4. Update the README and integration metadata where relevant.
5. Write player-facing release notes from actual changes only.
6. Report the exact changed files, version, platform, test results, and any remaining unknowns to the developer.
7. Do not upload, publish, change prices, revoke old builds or announce a release unless explicitly requested.

## Website integration contract
- The website is authoritative for published game pages, release history and download records.
- Build uploads are handled by the website's admin release workflow and Vercel Blob. Never hardcode a public download URL in a game or website source file.
- The backend calculates the SHA-256 fingerprint and actual uploaded size. Never invent or manually supply these values.
- A newly uploaded build must not overwrite another platform's build.
- Paid/private builds must remain private; never create public mirrors or expose private storage paths.
- Keep public-facing content free of internal implementation notes and development-tool references.
