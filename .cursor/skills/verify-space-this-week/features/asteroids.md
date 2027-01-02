# Asteroids

Asteroids lets a visitor see every object passing within 0.5 AU of Earth in the next 7 days, open one from the list or the scene, scrub the week, and read a calm "will not hit" answer.

## Sub-features

- `asteroids-load` shows the fixture headline, 73 flybys, a rendered 3D scene, and fresh data.
- `asteroids-select` opens one object from the list, focuses its name, and closes back to the row.
- `asteroids-share` puts the selected id in the address (`/asteroids?id=...`) and, on load, opens that flyby when it is in this week's data. An unknown id is ignored.
- `asteroids-sort` sorts by distance or size and labels the closest or largest this week.
- `asteroids-timeline` scrubs the week with the keyboard and returns with `Now`.
- `asteroids-units` switches miles and km and remembers the choice.
- `asteroids-tour` runs a 7-stop tour on first visit, skippable, and does not start with reduced motion or a shared `?id=` link.
- `asteroids-2d` shows the same week as a 2D strip at `/asteroids?no3d`.
- `asteroids-hazard` explains "potentially hazardous" and keeps "What if it did hit?" behind a disclosure that leads with "It will not".

## How to get to it (user POV)

- Open `/asteroids`.
- Open a shared link such as `/asteroids?id=2010%20VQ`.
- Choose `Asteroids` in the masthead.
- Choose the `Asteroid flybys` card on `/`.

## Driving it with Playwright

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T09:00:00Z`.
- Tours are marked seen unless this journey is the tour.
- Doctor reports `"ok": true`.

- **Open the page.** Go to `/asteroids`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids`. `h1` is `73 asteroids pass Earth this week. The closest, 2026 XT4, passes 0.6 Moon distances away, inside the Moon's orbit. None will hit.` `#flyby-list .entry` has 73 rows. `#freshness` has `data-state="fresh"` and `Data as of Sat, Dec 12, 3:10 AM EST`.
- **Wait for the scene.** `#scene` gets `data-ready="true"`. `data-draw-calls` is at least 6. A canvas screenshot is not a black rectangle.
- **Open one flyby.** Choose the row `2010 VQ`. The helper clicks `getByRole('button', { name: /^2010 VQ/ })`. `#detail-name` is `2010 VQ` and `#detail` contains `Will not hit Earth.` The address query `id` is `2010 VQ`.
- **Open a shared link.** Go to `/asteroids?id=2010%20VQ`. `#detail-name` is `2010 VQ`.
- **Ignore an unknown id.** Go to `/asteroids?id=not-this-week`. The headline still loads, `#detail` says `Pick an asteroid`, and there is no error.
- **Close details.** Choose `Close details`. The helper clicks `Close details`. `#detail-name` is gone and the `id` query is gone. Playwright: the `2010 VQ` row is focused again and `aria-pressed` is `false`.
- **Sort by distance.** Choose the `Distance` radio. The first row contains `2026 XT4` and `Closest this week`.
- **Scrub the week.** Focus the slider named `Time`, press `End`, then `Now`. `#clock` moves to `Fri, Dec 18, 7:00 PM` and back to `Sat, Dec 12, 4:00 AM`.
- **2D fallback.** Open `/asteroids?no3d`. There is no canvas. `#scene-fallback svg` is visible with 73 circles.
- **Phone layout.** Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids --viewport phone`. The same headline, 73 rows, and `2010 VQ` detail appear. The page is no wider than `visualViewport.width`. `.masthead__mark` is visible.
- **Proof.** Capture the list, then the open `2010 VQ` card, then the closed list, then the shared link, then the unknown-id page. The helper writes `asteroids/desktop/01-list.png`, `02-detail.png`, `03-closed.png`, `04-shared-link.png`, and `05-unknown-id.png`, plus `drive.webm`. Repeat under `asteroids/phone/` for Pixel 7.

## Gotchas

- Distances in the 3D view use a log scale. The UI says so. Do not treat ring spacing as linear.
- Approach direction is illustrative. The feed does not give it.
- `en-US` starts in miles. The first row contains `mph` until the `km` radio is chosen.
- The tour starts on first visit only, and never automatically with reduced motion. Mark `stw.tour.asteroids` as `seen` unless the tour is under test.
- Wait for `#scene[data-ready]`, not a fixed sleep. Startup is split on purpose.
- Hazardous-object copy must stay calm. The fixture object `481457` is the one the smoke tests open.
- Flyby ids can contain spaces (`2010 VQ`). Encode them in the address. Keep `no3d` when both flags are present.
- On Pixel 7 the list sits below the scene. Scroll the `2010 VQ` row into view before clicking if it is off screen. The helper uses Playwright's click, which scrolls.
- A first visit that arrives on a known `?id=` does not auto-start the tour, so the shared flyby stays selected.
