# Space This Week

A site that shows what is happening in space this week from NASA, JPL and NOAA public data.
Audience: curious non-experts, students and teachers, mostly on phones. Open source, MIT.

The rules below are the parts of the original project brief that must keep holding.

## Commands

```sh
npm install && npm run dev      # Vite on :5173, Worker + API on :8787; fills an empty local cache from JPL
npm run preview                 # production build served by wrangler dev on :8787
npm run cron -- asteroids       # run one refresh job on the local Worker (asteroids | sentry)
npm run check                   # lint + typecheck + unit tests + build + bundle budget
npm test                        # Vitest, fixtures only
npm run test:e2e                # Playwright, desktop + phone, against a fixture-seeded Worker on :8788
npm run fixtures:record         # re-record upstream responses (calls live APIs; ask first)
```

Run `npm run check` and `npm run test:e2e` before calling anything done. Both run in CI on every PR.

## How to work here

- Features ship one at a time, in this order: asteroids (done), Earth right now (EONET + EPIC),
  space weather (DONKI CME + NOAA Kp), APOD. Stretch: ISS. **Each must pass every gate before the
  next starts, and the owner sees it before the next one begins.**
- **Before writing client code for a data source:** fetch it once, save the response under
  `test/fixtures/`, and write the fields you depend on into `test/fixtures/FIELDS.md`. If a source
  is down or its shape differs from the docs, stop and tell the owner. Do not guess.
- When unsure about a product or design choice, ask.
- Small commits with clear messages.
- Never handle the owner's API key. They put it in `.dev.vars` and run `wrangler secret put`.
- Pushing to GitHub and deploying to Cloudflare need the owner's go-ahead each time.

## Architecture rules

- One Cloudflare Worker with static assets. `run_worker_first` is `/api/*` only; pages are static
  and never invoke the Worker.
- The browser never calls an upstream API and never sees a key.
- Cron -> one job -> fetch -> zod-validate upstream -> normalize -> zod-validate result -> KV.
  `/api/*` only reads KV. A failed refresh logs and leaves KV untouched.
- **One cron trigger (`*/10 * * * *`) and one job per invocation.** The free plan allows 5 triggers
  per account and 10 ms CPU per cron run. `src/worker/schedule.ts` is the timetable; its test fails
  if two jobs share a slot. Slots for unbuilt features are reserved in comments there.
- Every KV value is the envelope in `src/shared/types.ts`:
  `{ schemaVersion, fetchedAt, staleAfter, source[], data }`. Keys are in `KV_KEYS` (`v1:` prefix).
- The UI always shows "Data as of ..." near the headline, promotes it to a notice after
  `staleAfter`, and falls back to the copy in localStorage if the API is unreachable. Never a blank
  screen or raw error.
- Free-tier budget today: 17 upstream calls and 17 KV writes a day; one KV read per API call at
  most (60 s in-isolate memo, `max-age=300`).

## Code conventions

- TypeScript ~6.0 (typescript-eslint does not support 7 yet). Strict, `erasableSyntaxOnly`,
  `verbatimModuleSyntax`. **Imports carry explicit `.ts` extensions**; Node runs `scripts/*.ts`
  directly.
- Two tsconfigs: `tsconfig.json` (web, shared, tests, scripts; DOM types) and
  `tsconfig.worker.json` (worker, shared; Workers types). `src/shared/` must compile under both, so
  no DOM and no Workers APIs there.
- The frontend imports from `src/shared/types.ts` with `import type` only. zod must not reach the
  browser bundle.
- No UI framework and no client-side router. One HTML entry per route, listed in `vite.config.ts`.
  Script tags use root-relative paths (`/asteroids/main.ts`) so pages work with or without a
  trailing slash.
- three.js is imported dynamically and sits in its own chunk. Budget: 250 KB gzipped JS per page
  excluding three.js (`scripts/check-size.ts`).
- **Design tokens only.** Every colour, size, radius, blur and duration is a custom property in
  `src/web/styles/tokens.css`; the 3D scene reads `--scene-*` from there too. The allowed
  exceptions are listed at the top of that file. Accents: selection cyan and hazard coral, nothing
  else. Numbers, dates and units use Geist Mono.
- Comparison maths and reference values live only in `src/shared/compare.ts`, each value with a
  source link, all unit tested. Units formatting lives in `src/shared/units.ts`.
- Tone: calm and accurate, never alarmist. Superlatives are labelled ("Closest this week").
  Jargon is explained where it appears (`src/shared/glossary.ts`). Impact estimates sit behind a
  "What if it did hit?" disclosure, lead with "It will not", and state their assumptions.
- Every feature opens with a guided tour of 4 to 7 stops built from live data
  (`src/shared/tour.ts`, `src/web/lib/tour-ui.ts`): first visit only, always skippable, arrow keys
  and swipe, never automatic with reduced motion, ends by handing over control.
- Accessibility is a gate, not a nice-to-have: everything reachable by keyboard, visible focus,
  reduced motion respected, a text description for each 3D view, a 2D view without WebGL (`?no3d`).

## 3D scene notes (`src/web/asteroids/scene.ts`)

- Distances use one log scale: `logRadius(km) = 4.6 + 2 * log10(km / LD)`. Rings at 1, 10 and
  100 lunar distances. The UI says it is a log scale.
- Distance, speed and timing of each flyby are real. The approach **direction is illustrative**
  (seeded from the object id) because the feed does not give it; the UI says so.
- Renders on demand, not in a loop: pauses when the tab is hidden or the canvas is off screen;
  device pixel ratio capped at 2.
- Start-up is deliberately split into short steps (words painted first, then the Earth map, then
  `compileAsync`, then the first frame) and no throwaway WebGL context is created to detect support.
  This took Lighthouse mobile performance from 78 to 100. Do not merge the steps back together.
- `#scene[data-ready]` and `data-draw-calls` are set after the first frame; the browser tests wait
  on them.

## Testing notes

- Unit tests use recorded fixtures and a fake fetch and KV. Never live APIs.
- Playwright starts `npm run e2e:serve`: build, seed `.wrangler/e2e` from fixtures
  (`scripts/seed-local-kv.ts`), `wrangler dev` on :8788. Tests pin the clock to the fixture week
  with `page.clock.setFixedTime` (see `test/e2e/helpers.ts`).
- Trigger the scheduled handler locally through `/cdn-cgi/handler/scheduled?cron=job:<name>`
  (what `npm run cron` does). `/__scheduled` does not work here: static assets answer it.
- On Windows, stopping `wrangler dev` from a tool can leave `workerd.exe` running and holding the
  port. Check the port before starting another.

## Decisions and why

- **JPL is the source of record for asteroids, not NeoWs.** On 2026-12-12 NeoWs returned 35
  objects for a week where JPL's close-approach API returned 73, had no designations newer than
  2019, missed the closest object of the week, and had stale Sentry flags. The asteroid tracker
  uses JPL `cad.api` (all flybys, plus a second call with `pha=true` for the hazard flag) and JPL
  `sentry.api` (watch list). Consequence: feature 1 needs no NASA API key. Details in `FIELDS.md`.
- **Flybys within 0.5 AU (about 195 lunar distances)** are shown.
- **Plain Vite + Wrangler, not `@cloudflare/vite-plugin`.** Version 2 of the plugin no longer reads
  `wrangler.jsonc`. `npm run dev` runs both with `concurrently`; Vite proxies `/api` to :8787.
- **Built from the written brief.** `reference/asteroids.html` (the prototype named as the source
  of truth for look and feel) was not available. If it appears, it wins over the current styling.
- Tour starts automatically on first visit only. Units: metric by default with a remembered toggle;
  US locale starts in miles.
- **DONKI FLR returned 404 and APOD returned 503** when checked on 2026-12-12. Re-check both
  before building on them, and tell the owner what you find.
- **Do not use the Mars Rover Photos API.** Its backend is gone.
- `REPO_URL` in `src/web/lib/site.ts` assumes `github.com/ftrout/space-this-week`. The repo has not
  been created or pushed yet; confirm the address when it is.
- Reference-value source links in `compare.ts` were written from memory and have not each been
  opened and checked (good first issue 1).
