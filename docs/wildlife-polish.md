# Wildlife polish verification

Open /wildlife.html with `npm run dev`. The gallery uses the actual game monkey, heron and pelican meshes and joint controllers on an isolated procedural stage. It loads no colony or save. Use the action menu, fixed cameras, orbit/zoom, pause, step, speed, lighting and uneven-ground controls. Pair grooming and neighbour landing are directly replayable.

Open /?benchmark=1 for full-island measurements. Press Play and choose jungle, coast or storm. Runs warm up for one second and measure ten seconds. Automatic quality, motion resolution and the battery frame cap are disabled during measurement. Restore view reinstates the settings. The stored settings value is preserved immediately after applying a test preset.

`npm run build` excludes the preview entry points. `npm run build:preview` type-checks them and emits preview-dist. No dependencies were added.

## File changes

| File | Change |
| --- | --- |
| wildlife.html | Separate wildlife preview entry |
| preview/gallery.ts | Real model/controller stage, replay, supports, photos and social/contact demonstrations |
| preview/gallery.css | Responsive stage and controls |
| preview/FrameMeter.ts | Ten-second frame reports and JSON export |
| preview/islandBenchmark.ts | Full-island framing, cosmetic storm, settings restoration and whole-frame render counts |
| vite.config.ts | Preview entry points only in development or preview mode |
| tsconfig.preview.json | Preview type checking |
| package.json | Preview build command |
| .gitignore | Ignore generated preview-dist |
| src/entities/Monkeys.ts | Terrain-aware supports, acceleration weight, branch contacts and visual social moments |
| src/entities/WaterBirds.ts | Planted pelican feet, contact settling and neighbour attention |
| src/render/FoliageReactions.ts | Reusable contacts, limited to two on low, four on medium, six on high/ultra |
| src/render/materials.ts | Local branch-load shader only on fine trees |
| src/Game.ts | Foliage contacts, grounded wildlife in existing grass slots and soft shadow budget |
| src/render/ShadowLayer.ts | Thirty-Hz low/medium shadows with navigation, lightning and warm-up overrides |
| tests/skeletal-wildlife.test.ts | Support, slope and social interruption regressions |
| tests/foliage-reactions.test.ts | Range, expiry, motion setting and preset budgets |
| tests/shadow-cadence.test.ts | Cadence and forced invalidation |
| .github/workflows/visual-checks.yml | Preview build check and downloadable artifact |

## Observed baseline

Desktop in-app browser, 1280 by 720 window, uncapped full island, midday, fixed framing. Single exploratory runs before the shadow cadence change. These are not physical iPhone results.

| Scene | Preset | FPS | p95 frame ms | Average draws | Average triangles |
| --- | --- | ---: | ---: | ---: | ---: |
| Jungle | medium | 68.9 | 20.7 | 640 | 2,334,735 |
| Jungle | low | 103.2 | 14.2 | 535 | 2,060,425 |
| Coast | low | 55.6 | 22.4 | 157 | 698,414 |

Counts include shadows, reflections and post-processing. The large shadow workload motivated the 30-Hz low/medium budget. The cadence regression checks the refresh count at 30, 60 and 120-Hz rendering. A final browser comparison and storm measurements were interrupted by loss of the Mac connection. No measured FPS uplift is claimed.

The gallery was visually checked for sitting, swinging and paired grooming monkeys and a walking pelican. The fine foliage shader compiled in that view. An early benchmark startup error was corrected by waiting for game settings and rendering systems. Measurement now samples actual Game.render calls and accumulates all passes rather than counting requestAnimationFrame callbacks.

Local TypeScript, release and preview builds passed before the final shadow-budget edit. The local suite then passed 694 tests with one skip. GitHub Actions checks the final branch again, including preview compilation.

## Remaining verification

Physical iPhone frame pacing, heat, battery drain and thermal throttling have not been measured. The simulator booted but its UI was unavailable to computer use. Safari verification was interrupted by the lost connection. No iOS or Mac wrapper files changed.

On a physical iPhone repeat low and medium jungle, coast and storm runs after a cold launch and after ten minutes. Pan through tree detail transitions, watch foot contact and compare shadows while moving. Record device model, OS, orientation and settings with exported reports. A desktop or simulator does not establish physical thermal or battery performance.

No visual improvement was rolled back. Before/after island screenshots were not completed before the connection dropped. The hosted preview has not been updated by this pass.
