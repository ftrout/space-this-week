---
name: verify-space-this-week
description: Drive the Space This Week web app (home, asteroids, Earth, space weather, picture of the day, and ISS) in a local fixture-seeded Worker with Playwright, and capture proof that a change works. Use when verifying UI or page behavior before claiming a change is done.
---

# Verify Space This Week

Space This Week is a Vite frontend plus one Cloudflare Worker. A visitor uses six pages: `/`, `/asteroids`, `/earth`, `/space-weather`, `/apod`, and `/iss`. This skill launches a fixture-seeded production build, drives those pages the way a user would, and keeps the proof after teardown.

Read [features/README.md](features/README.md) before driving. Then open the matching feature file.

The helper is `.cursor/skills/verify-space-this-week/helpers/verify-stw.mjs`. Run every command from the repository root. Node 24 or newer is required (`package.json` `engines`).

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
```

Features the helper can drive: `home`, `asteroids`, `earth`, `space-weather`, `apod`, `iss`.

## Launch

Verification uses a production build and fixture KV, the same stack as `npm run test:e2e`, on a port that does not collide with `npm run dev` (`:5173` / `:8787`) or Playwright (`:8788`).

1. From the repository root, with Node 24+:

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
```

That command:

- refuses to start if port `8789` is already taken, or if a previous verification pid is still alive
- runs `npm run build`
- seeds local KV from `test/fixtures/` with `node scripts/seed-local-kv.ts --persist-to .wrangler/verify-<runId>`
- starts `wrangler dev --port 8789 --persist-to .wrangler/verify-<runId> --show-interactive-dev-session=false`
- waits until the instance is usable, not merely listening

2. Ready means usable:

- `GET http://127.0.0.1:8789/api/summary` returns `ok: true` with a non-empty `summary`
- each of `/api/asteroids`, `/api/earth/events`, `/api/earth/photos`, `/api/space-weather/kp`, `/api/space-weather/eruptions`, `/api/apod`, and `/api/iss` returns `ok: true`
- `GET http://127.0.0.1:8789/` returns the home page titled Space This Week

Launch prints JSON with `base`, `pid`, `evidenceDir`, `persistTo`, and `logFile`. The helper records the run in `/tmp/space-this-week-verify/current.json`.

Do not drive `https://spacethisweek.live`. Do not drive a developer's `npm run dev` session. `npm run dev` fills an empty cache from live JPL, EONET, EPIC, NOAA, NASA, and CelesTrak; fixture headlines will not match that data. Use `npm run dev` only when the change under test is the live refresh path, and say so in the proof.

Two verification instances cannot share port `8789`. A verification run can sit beside `npm run dev` and `npm run test:e2e`.

If launch fails, run cleanup before retrying. Wrangler logs go to the evidence directory as `launch.log`.

First-time browser install, if Chromium is missing: `npx playwright install chromium`.

## Doctor

One read-only check. Run it after launch, whenever a drive looks wrong, and before driving a fresh page if the last action failed.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
```

Doctor does not start, seed, or stop anything. It answers "is this instance worth driving?":

- a verification run is recorded
- the recorded pid is alive
- port `8789` is open
- the seven feature APIs and `/api/summary` return `ok: true`
- the home page is Space This Week

Exit code `0` and `"ok": true` means drive. Any other result means stop and read `reason` plus `launch.log`. Do not drive an instance this run did not start.

## Drive

Drive with Playwright against `http://127.0.0.1:8789`. Prefer the helper: it pins the clock to the fixture week, marks tours as seen, uses the same locale and time zone as `playwright.config.ts` (`en-US`, `America/New_York`), and asserts the fixture copy.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive home
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive earth
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive space-weather
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive apod
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive iss
```

Clock pins, matching `test/e2e/helpers.ts`:

- `/`, `/asteroids`, `/earth`: `2026-12-12T09:00:00Z` (`FIXTURE_NOW`)
- `/space-weather`, `/apod`, `/iss`: `2026-12-12T20:00:00Z` (`SPACE_NOW`)

Stable handles:

- Masthead: `nav` named `Sections`, links `Asteroids`, `Earth`, `Space weather`, `Picture of the day`, `ISS, the International Space Station`
- Home cards: `#card-asteroids`, `#card-earth`, `#card-space-weather`, `#card-apod`, `#card-iss`
- Headline: `h1`. Freshness: `#freshness` with `data-state` `fresh`, `stale`, or `device`
- Scene: `#scene` with `data-ready="true"` after the first 3D frame. 2D fallback: add `?no3d`
- Timeline: slider named `Time` (picture page: `Day`), `#clock`, `#play`, `#now`
- Tours: `#tour`, `#tour-label`, `#tour-next`, `#tour-skip`. First visit only unless `localStorage` `stw.tour.<feature>` is `seen`
- Lists: `#flyby-list .entry`, `#event-list .entry`, `#eruption-list .entry`, `#archive-list .entry`, `#pass-list .entry`
- Detail: `#detail`, `#detail-name`, button `Close details`
- Place picker on space weather and ISS: `#place-input`, button `Use my location`

Open a page the way a user does: `page.goto` the route, or click the masthead / home card. Do not call internal setters. `/api/*` is for doctor and for reading what the page already fetched, not for faking a user journey.

For `/apod`, stub `https://assets.science.nasa.gov/**` the way `stubNasaPictures` in `test/e2e/helpers.ts` does, unless the change under test is picture loading. The helper does that stub. The rest of the site must not load third-party hosts.

A full mapped pass drives every feature file. One feature is enough to prove a narrow change; say which entry points you did not drive.

Existing smoke coverage: `npm run test:e2e` (Playwright, desktop and phone, fixture Worker on `:8788`). That suite is the regression harness. This skill is the interactive proof path for a change. Do not weaken those tests.

## Evidence

Put proof under the run's evidence directory, printed by launch:

`/tmp/space-this-week-verify/<runId>/`

The helper writes, for each driven feature:

- `<feature>/01-….png` and later screenshots of the action and the resulting state
- matching `.aria.txt` snapshots
- `<feature>/result.json` with the observed headline and names
- `launch.log` from Wrangler

Proof standards:

- Exercise the real user path: open the route, click the control a visitor would click, read the visible result
- Capture the action and the resulting state, not only the last screen
- Keep the app identity visible: masthead `Space This Week` and the page headline
- Record the feature id, route, clock pin, and viewport with the artifacts
- Fixture copy is the oracle when the clock is pinned. Live `npm run dev` data is a different week
- Side effects that matter here are local: KV seed, `localStorage` (`stw.tour.*`, `stw.place`, units). Confirm those from the page, not from Worker internals
- Do not treat a passing `npm run check` as UI proof

Copy the artifacts you will attach to a PR into the location that PR body can cite. Leave the originals in the evidence directory.

## Cleanup

Tear down only what this verification run started. Never kill by process name (`workerd`, `wrangler`, `node`). Never delete the evidence directory.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
```

Cleanup:

- sends `SIGTERM` to the recorded process group, then `SIGKILL` if that pid is still alive
- waits for port `8789` to close
- removes `.wrangler/verify-<runId>`
- deletes `/tmp/space-this-week-verify/current.json`
- leaves `/tmp/space-this-week-verify/<runId>/` in place

After cleanup, confirm the evidence files still exist. A cleanup that eats the proof has failed.

If launch never wrote state, cleanup prints that there is nothing to clean. If a failed launch left a pid, cleanup still uses the recorded pid.

Do not stop `npm run dev` or a Playwright `e2e:serve` on `:8788` unless this run started them.

## Helpers

The helper is executable documentation of Launch, Doctor, Drive, and Cleanup. Invoke it with Node from the repository root, as shown at the top of this file.

| Command           | What it does                                                        |
| ----------------- | ------------------------------------------------------------------- |
| `launch`          | Build, seed fixtures, start Wrangler on `:8789`, wait until usable  |
| `doctor`          | Read-only health check of the recorded instance                     |
| `drive <feature>` | Playwright journey for one mapped feature; writes evidence          |
| `cleanup`         | Stop the recorded pid, remove that run's persist dir, keep evidence |

`drive` requires a successful launch. It re-checks usability before opening Chromium. It fails on console errors or page errors.

State file: `/tmp/space-this-week-verify/current.json`. Evidence: `/tmp/space-this-week-verify/<runId>/`.

The helper is verification scaffolding. It is not part of the site, and `npm run check` does not run it.
