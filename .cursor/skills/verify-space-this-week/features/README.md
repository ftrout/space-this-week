# Space This Week verification map

This directory is the maintained source for verifying the user-facing behavior of Space This Week. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch the fixture-seeded Worker at `http://127.0.0.1:8789` with `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch`.
- Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor` and require `"ok": true`.
- Pin the clock: `2026-12-12T09:00:00Z` on `/`, `/asteroids`, and `/earth`; `2026-12-12T20:00:00Z` on `/space-weather`, `/apod`, and `/iss`.
- Use locale `en-US` and time zone `America/New_York`, matching `playwright.config.ts`. US English then starts in miles.
- Drive desktop (`1280×800`) by default. Drive `--viewport phone` (Playwright Pixel 7) when the feature file says the layout, masthead, or two-view switch matters.
- Mark tours seen (`stw.tour.asteroids`, `stw.tour.earth`, `stw.tour.space-weather`, `stw.tour.apod`, `stw.tour.iss`) unless the journey is the tour itself.
- Never drive an instance that was not started by this verification run.
- PR verification uses the local fixture Worker. To check the public deploy, follow **Live (read-only)** in [SKILL.md](../SKILL.md): `live-doctor`, then `live-drive`. Do not assert fixture headlines against the live site.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names over CSS selectors or DOM position. Ids listed here are the stable handles the pages already expose.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Drive with the helper, or with Playwright against the verification base URL. Existing smoke tests live in `test/e2e/`.
- Live checks are GET and navigation only, at a modest rate, against `https://spacethisweek.live`.
- On a phone, compare overflow with `visualViewport.width`, not `innerWidth`. Under 480 px the masthead site name is `.masthead__mark`.
- On `/apod`, stub NASA's picture host unless the change under test is picture loading.
- Restore nothing in KV: the verification persist dir is disposable. Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot and a screenshot with the masthead and headline visible. On a phone the site name is the mark.
- Record the feature id, route, clock pin, and viewport with every artifact. The helper writes `<feature>/<viewport>/`.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with Playwright` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Home](./home.md) covers this week's headlines, freshness, and links into each feature page.
- [Asteroids](./asteroids.md) covers the flyby list, 3D scene, timeline, units, tour, 2D fallback, and links to one asteroid.
- [Earth](./earth.md) covers the globe, event list, filters, latest photo, and 2D fallback.
- [Space weather](./space-weather.md) covers eruptions, the Kp index, aurora tonight, and the place picker.
- [Picture of the day](./apod.md) covers the 3D gallery, gallery keyboard stepping, archive list, video days, and NASA picture loading.
- [Space station](./iss.md) covers the live globe, passes, place picker, and timeline.
