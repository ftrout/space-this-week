---
name: verify-space-this-week
description: Drive the Space This Week web app (home, asteroids, Earth, space weather, picture of the day, and ISS) in a local fixture-seeded Worker with Playwright on desktop and Pixel 7, and capture proof that a change works. Use when verifying UI or page behavior before claiming a change is done.
---

# Verify Space This Week

Space This Week is a Vite frontend plus one Cloudflare Worker. A visitor uses six pages: `/`, `/asteroids`, `/earth`, `/space-weather`, `/apod`, and `/iss`. This skill launches a fixture-seeded production build, drives those pages the way a user would, on desktop and on a Pixel 7 phone, and keeps the proof after teardown. PR verification uses that local fixture procedure. A separate **Live (read-only)** procedure checks the running deploy at `https://spacethisweek.live`.

Read [features/README.md](features/README.md) before driving. Then open the matching feature file.

The helper is `.cursor/skills/verify-space-this-week/helpers/verify-stw.mjs`. Run every command from the repository root. Node 24 or newer is required (`package.json` `engines`).

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids --viewport phone
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
```

Features the helper can drive: `home`, `asteroids`, `earth`, `space-weather`, `apod`, `iss`.

Viewports: `desktop` (1280×800, the default) and `phone` (Playwright `Pixel 7`, 412×839, touch). Drive both when the change can affect layout, the masthead, or a two-view switch.

## Launch

Verification uses a production build and fixture KV, the same stack as `npm run test:e2e`, on a port that does not collide with `npm run dev` (`:5173` / `:8787`) or Playwright (`:8788`). The seed reads recorded responses under `test/fixtures/` and never calls a live API. No NASA key is required; a live refresh would fall back to `DEMO_KEY`, and this skill does not run that path.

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

Do not drive a developer's `npm run dev` session. `npm run dev` fills an empty cache from live JPL, EONET, EPIC, NOAA, NASA, and CelesTrak; fixture headlines will not match that data. Use `npm run dev` only when the change under test is the live refresh path, and say so in the proof. To check the public deploy, use **Live (read-only)** below. Do not mix live copy with fixture assertions.

Two verification instances cannot share port `8789`. A verification run can sit beside `npm run dev` and `npm run test:e2e`.

If launch fails, run cleanup before retrying. Wrangler logs go to the evidence directory as `launch.log`.

First-time setup, if packages or Chromium are missing: `npm install` and `npx playwright install chromium`. `lsof` must be on `PATH` so doctor can see who owns port `8789`.

## Doctor

One read-only check. Run it after launch, whenever a drive looks wrong, and before driving a fresh page if the last action failed.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
```

Doctor does not start, seed, or stop anything. It answers "is this instance worth driving?":

- a verification run is recorded
- the recorded pid is alive
- port `8789` is open
- every pid listening on `8789` is the recorded pid or one of its children (`lsof`)
- the seven feature APIs and `/api/summary` return `ok: true`
- the home page is Space This Week

Exit code `0` and `"ok": true` means drive. Any other result means stop and read `reason` plus `launch.log`. Do not drive an instance this run did not start.

## Drive

Drive with Playwright against `http://127.0.0.1:8789`. Prefer the helper: it pins the clock to the fixture week, marks tours as seen, uses the same locale and time zone as `playwright.config.ts` (`en-US`, `America/New_York`), records a short video of the journey, and asserts the fixture copy.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive home
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive earth
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive space-weather
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive apod
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive iss
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive asteroids --viewport phone
```

`--viewport desktop` is the default. `--viewport phone` uses Playwright's Pixel 7 device.

Clock pins, matching `test/e2e/helpers.ts`:

- `/`, `/asteroids`, `/earth`: `2026-12-12T09:00:00Z` (`FIXTURE_NOW`)
- `/space-weather`, `/apod`, `/iss`: `2026-12-12T20:00:00Z` (`SPACE_NOW`)

Stable handles:

- Masthead: `nav` named `Sections`, links `Asteroids`, `Earth`, `Space weather`, `Picture of the day`, `ISS, the International Space Station`. Under 480 px the site name is `.masthead__mark`, and the weather and picture links show `Weather` and `Picture` while keeping those accessible names.
- Home cards: `#card-asteroids`, `#card-earth`, `#card-space-weather`, `#card-apod`, `#card-iss`
- Headline: `h1`. Freshness: `#freshness` with `data-state` `fresh`, `stale`, or `device`
- Scene: `#scene` with `data-ready="true"` after the first 3D frame. 2D fallback: add `?no3d`
- Timeline: slider named `Time` (picture page: `Day`), `#clock`, `#play`, `#now`
- Tours: `#tour`, `#tour-label`, `#tour-next`, `#tour-skip`. First visit only unless `localStorage` `stw.tour.<feature>` is `seen`
- Lists: `#flyby-list .entry`, `#event-list .entry`, `#eruption-list .entry`, `#archive-list .entry`, `#pass-list .entry`
- Detail: `#detail`, `#detail-name`, button `Close details`
- Place picker on space weather and ISS: `#place-input`, button `Use my location`

Open a page the way a user does: `page.goto` the route, or click the masthead / home card. Do not call internal setters. `/api/*` is for doctor and for reading what the page already fetched, not for faking a user journey.

On a phone, compare overflow with `visualViewport.width`, not `innerWidth`. The helper does that check on every drive.

For `/apod`, stub `https://assets.science.nasa.gov/**` the way `stubNasaPictures` in `test/e2e/helpers.ts` does, unless the change under test is picture loading. The helper does that stub. The rest of the site must not load third-party hosts.

A full mapped pass drives every feature file on desktop, and on phone where the feature file says the layout matters. One feature is enough to prove a narrow change; say which entry points you did not drive.

Existing smoke coverage: `npm run test:e2e` (Playwright, desktop and phone, fixture Worker on `:8788`). That suite is the regression harness. This skill is the interactive proof path for a change. Do not weaken those tests.

## Evidence

Put proof under the run's evidence directory, printed by launch:

`/tmp/space-this-week-verify/<runId>/`

The helper writes, for each driven feature and viewport:

- `<feature>/<viewport>/01-….png` and later viewport screenshots of the action and the resulting state
- matching `.aria.txt` snapshots
- `<feature>/<viewport>/drive.webm` of the journey
- `<feature>/<viewport>/result.json` with the observed headline, names, and viewport
- `launch.log` from Wrangler

Proof standards:

- Exercise the real user path: open the route, click the control a visitor would click, read the visible result
- Capture the action and the resulting state, not only the last screen
- Keep the app identity visible: masthead and the page headline. On a phone the site name is the mark, not the words `Space This Week`
- Record the feature id, route, clock pin, and viewport with the artifacts
- Fixture copy is the oracle when the clock is pinned. Live `npm run dev` data is a different week
- Side effects that matter here are local: KV seed, `localStorage` (`stw.tour.*`, `stw.place`, units). Confirm those from the page, not from Worker internals
- Do not treat a passing `npm run check` as UI proof

Copy the artifacts you will attach to a PR into the location that PR body can cite. Leave the originals in the evidence directory. Cleanup must not delete that directory.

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

## Live (read-only)

Use this only when the tester needs the running deploy at `https://spacethisweek.live`. PR verification still uses Launch, Doctor, Drive, and Cleanup against the local fixture Worker.

This path is GET and navigation only. It needs no secrets, starts no local server, and writes nothing to the live site: no form posts, no cache purges, no `/cdn-cgi/` or cron endpoints, no auth. The helper itself issues only GET and page navigation, and waits about 750 ms between live HTTP calls. A visitor's browser may still send Cloudflare's own telemetry; the skill does not call those endpoints.

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-doctor
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive asteroids
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive asteroids --viewport phone
```

### Live doctor

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-doctor
```

Live doctor is read-only. It answers "is the public deploy worth driving?":

- `GET https://spacethisweek.live/` returns 200 and the home page titled Space This Week
- `GET /api/summary` and the seven feature APIs return `ok: true`
- the `X-Commit` response header is reported when present. A separate change may add that header; if it is absent, doctor sets `"commit": null` and `"commitHeader": "absent"` and still succeeds when the site is usable

Exit code `0` and `"ok": true` means the live pages can be opened. Live headlines are this week's real data, not the fixture week.

### Live drive

```sh
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive home
node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive asteroids
```

Live drive opens the route on `https://spacethisweek.live`, waits for a real headline, checks the page fits the viewport, and captures a screenshot plus ARIA snapshot. When a list has a row, it opens the first entry the way a visitor would. It does not pin the fixture clock, does not stub NASA pictures, and does not assert fixture copy. Tours are marked seen in the local browser only.

Evidence goes under `/tmp/space-this-week-verify/live-<runId>/`, with the same `<feature>/<viewport>/` layout as a local run. Live drive starts no process. There is nothing to kill afterwards. Leave that evidence directory in place.

Do not use live drive to prove an unreleased PR. The public site is whatever `main` last deployed.

## Helpers

The helper is executable documentation of Launch, Doctor, Drive, and Cleanup. Invoke it with Node from the repository root, as shown at the top of this file.

| Command                                            | What it does                                                                                  |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `launch`                                           | Build, seed fixtures, start Wrangler on `:8789`, wait until usable                            |
| `doctor`                                           | Read-only health check of the recorded instance, including who owns the port                  |
| `drive <feature> [--viewport desktop\|phone]`      | Playwright journey for one mapped feature; writes screenshots, ARIA, video, and `result.json` |
| `cleanup`                                          | Stop the recorded pid, remove that run's persist dir, keep evidence                           |
| `live-doctor`                                      | Read-only check of `https://spacethisweek.live`, including `X-Commit` when the header exists  |
| `live-drive <feature> [--viewport desktop\|phone]` | Read-only live journey; writes screenshots, ARIA, video, and `result.json`                    |

`drive` requires a successful launch. It re-checks usability and port ownership before opening Chromium. It fails on console errors or page errors.

State file: `/tmp/space-this-week-verify/current.json`. Evidence: `/tmp/space-this-week-verify/<runId>/`.

The helper is verification scaffolding. It is not part of the site, and `npm run check` does not run it.

Keep this map honest as the app changes with `/maintain-verification-skill`.
