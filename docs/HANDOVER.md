# Aztlan Isle: development handover

Last updated 15 December 2026. Use this file, together with [README.md](../README.md) and the other notes in `docs/`, to carry on development from a new machine, a new Claude account or another AI tool. The repository is the single source of truth. Nothing below depends on any chat history.

## 1. What it is

Aztlan Isle is a calm, tactile god game inspired by the feel of Godus. You guide an Aztec tribe settling a lush tropical island: sculpt stepped terrain, raise huts, homes and temples, farm maize, fish the shallows, and grow a hamlet into a city of stepped pyramids crowned by Tlatoani's Palace. It is rendered as a tilt-shift miniature diorama at golden hour. Almost every model, texture, piece of music and sound effect is generated in code. The exceptions are the splash art and the islander character models.

- **Audience:** relaxed builders and god-game fans on iPhone, iPad, iPhone Duo and Mac. Single player. No account, no ads, no tracking.
- **Studio:** Redhead Games (Ryan Mullen). Website: https://redhead.games/games/aztlan-isle/. Support and privacy pages are served from this repo's own GitHub Pages site at `/aztlan-isle/support.html` and `/aztlan-isle/privacy.html`.

## 2. Where it stands

| Item | State |
|---|---|
| App Store | Live on iPhone, iPad and Mac as one universal app. App Store Connect app ID `6819087430`, bundle ID `games.redhead.aztlanisle`. |
| Version | Marketing version 1.1, build 75 (`CURRENT_PROJECT_VERSION` in `ios/App` and `mac/`). |
| iPhone Duo | Supported folded and open. There are separate `appstore/duo` screenshots and a duo splash. |
| Web | Browser build at redhead.games/aztlan-isle/, password protected (`npm run build:web`, `scripts/protect-web.mjs`). |
| Test tools | `TEST_TOOLS = false` in `src/config.ts`, which is correct for App Store builds. Set it to `true` only for TestFlight and play-testing builds (god mode, instant build, fixed time, add islanders). `tests/settings-panel.test.ts` follows the flag. |

## 3. Business model

The game is free to start.
- **Full Island:** a one-off non-consumable purchase, `games.redhead.aztlanisle.fullisland`. It unlocks every settlement stage after Village.
- **Pearls:** three optional consumable packs, `games.redhead.aztlanisle.pearls.small`, `.medium` and `.large`. Pearls are also earned in play. Every pearl price has a Belief alternative, except rushing a build and buying rare goods at the Trade Dock.

The pearl shop appears shortly after launch and can be closed. It is also under Power → + and under Settings → Full Island. Restore Purchases is in Settings → Full Island. The App Store review notes are in `appstore/notes.txt`.

## 4. Architecture

- TypeScript + three.js + Vite. The layout is described under "Project structure" in the README, and every tuning value lives in `src/config.ts`.
- **iOS / iPadOS:** a Capacitor 8 wrapper in `ios/` (`npm run ios`).
- **Mac:** a hand-written AppKit + WKWebView wrapper in `mac/`, which serves `dist/` through an `app://game/` scheme handler. It uses the same bundle ID, so the app is a universal purchase. Mac Catalyst is not used because Capacitor's SPM xcframeworks have no Catalyst slice. Keep the Mac build number in step with iOS.
- **Saves:** stored on the device. Islands can be exported and imported as `.aztlan.json` files (Settings → Copy Island / Load Island).
- **Tests:** `npm test` (node:test with tsx). Performance checks: `npm run perf` and `npm run perf:paths`. Notes are in `docs/performance.md`, and the wildlife and shoreline validation notes are in `docs/`.

## 5. Building and releasing

```bash
npm install
npm run dev            # local play at http://localhost:5173
npm test
npm run ios            # build, sync and open Xcode
npm run ios:upload     # archive and upload the iOS build (only when a release is wanted)
npm run mac            # build and export the Mac app
npm run mac:upload     # upload the Mac build
```

Release checklist:
1. Bump `CURRENT_PROJECT_VERSION` in both `ios/App/App.xcodeproj` and the `mac/` project.
2. Make sure `TEST_TOOLS` is `false` for an App Store release.
3. Upload both builds.
4. Update the listing text from `appstore/*.txt` and the screenshots from `appstore/iphone-6.9`, `iphone-6.3`, `ipad`, `duo` and `mac`.

Signing and upload notes:
- Uploads can use an App Store Connect API key. It is kept outside the repo in `~/.appstoreconnect/` (`aztlan.env` plus `private_keys/AuthKey_*.p8`). **Never commit these.** `scripts/asc-auth.sh` adds the key to `xcodebuild` when it is present.
- The current key has the App Manager role, which Apple's cloud signing refuses. Until an Admin key exists, upload with `ASC_NO_KEY=1 npm run ios:upload` (or `mac:upload`), signed in under Xcode → Settings → Accounts. Xcode sometimes signs out, so check this first if an export fails.
- On a new machine, create a fresh API key in App Store Connect → Users and Access → Integrations, and sign in to Xcode with the developer account (team `82XX49T84C`).

## 6. Assets

| Asset | Where |
|---|---|
| Splash art (portrait, desktop, duo) | `public/splash*.webp`, title masks and figure crops in `public/ui/` |
| Islander models, ready for the game | `public/models/` |
| Islander source models (artist's full-detail files) | `art/*.glb`, **not in Git** (ignored on purpose; see section 9) |
| App icons | `ios/App/App/Assets.xcassets`, `mac/App/Assets.xcassets` |
| App Store screenshots and text | `appstore/` (older sets kept in `appstore/old-*`) |
| Trailer and logo reveal video | `trailer/` |
| Audio | generated at runtime (`src/audio/`), with any recorded files in `public/audio/` |

## 7. Design direction and feedback to keep

- Calm, warm, tactile: a miniature diorama at golden hour, not a busy strategy game.
- The islanders blink and pollen drifts on the title screen. These are visual only and must not slow the boot.
- The owner tests on real iPhones, iPhone Duo and Mac. Layouts must work folded and open, and in landscape on Mac.
- TestFlight builds and uploads happen only when the owner asks.
- Copy should be British English, plain and friendly.

## 8. Known limitations and ideas

These are listed under "Known limitations" and "Ideas for phase 2" in the README: no enemies yet, no crowd avoidance, one save per device, and multiplayer, rival tribes and volcano events as future ideas.

## 9. Branches, backups and items kept outside Git

- `main` is the released line and is the default branch.
- `visual-polish` is a development line (it matches main on GitHub).
- `backup/*`, `local-history` and `backup-before-sync-*` are older snapshots, kept for history. Don't merge them.
- `backup/stash-2026-build31-wip` and `backup/stash-old-local-roundup` hold two old stashes, saved as branches.
- `worktree-agent-*` branches hold small experiments made by agents: a healing centre and health system, boat spreading with visiting traders, and a humpback breach rework with sea stacks. Review them before merging anything.
- **Not in Git:**
  - `output/` holds Xcode archives and DerivedData. It's several GB and can be rebuilt.
  - `art/*.glb` holds the artist's source character files, about 108 MB. They are needed only to re-run `npm run islander:prepare`. This repository is public, so keep them in private storage (or a private repository) rather than here.
  - `~/.appstoreconnect` holds the API keys.
