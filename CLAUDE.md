# Space This Week

A site that shows what is happening in space this week from NASA, JPL and NOAA public data.
Audience: curious non-experts, students and teachers, mostly on phones. Open source, MIT.

The rules below are the parts of the original project brief that must keep holding.

## Commands

```sh
npm install && npm run dev      # Vite on :5173, Worker + API on :8787; fills an empty local cache from JPL
npm run preview                 # production build served by wrangler dev on :8787
npm run cron -- asteroids       # run one refresh job on the local Worker (asteroids | sentry | eonet | epic | kp | cme | apod | iss)
npm run check                   # lint + typecheck + unit tests + build + bundle budget
npm test                        # Vitest, fixtures only
npm run test:e2e                # Playwright, desktop + phone, against a fixture-seeded Worker on :8788
npm run fixtures:record         # re-record upstream responses (calls live APIs; ask first)
```

Run `npm run check` and `npm run test:e2e` before calling anything done. Both run in CI on every PR.

## How to work here

- Features ship one at a time, in this order: asteroids (done), Earth right now (EONET + EPIC;
  done), space weather (DONKI CME + NOAA Kp; done), picture of the day (NASA's APOD feed; done),
  and the stretch feature, the space station (CelesTrak orbit + satellite.js; shipped).
  **Each must pass every gate before the next starts, and the owner sees it before the next one
  begins.**
- **Before writing client code for a data source:** fetch it once, save the response under
  `test/fixtures/`, and write the fields you depend on into `test/fixtures/FIELDS.md`. If a source
  is down or its shape differs from the docs, stop and tell the owner. Do not guess.
- When unsure about a product or design choice, ask.
- New features, new screens, or changes across 3 or more files are written as OpenSpec
  changes (`openspec/`) and opened as draft PRs. Specs always describe the real, shipped
  app; archive a change only after release. Project context is in `openspec/config.yaml`.
- Small commits with clear messages.
- Never handle the owner's API key. They put it in `.dev.vars` and run `wrangler secret put`.
- Pushing to GitHub and deploying to Cloudflare need the owner's go-ahead each time.

## Architecture rules

- One Cloudflare Worker with static assets. `run_worker_first` is `/api/*` only; pages are static
  and never invoke the Worker.
- The browser never calls an upstream API and never sees a key. The one thing it loads from NASA
  is the pictures and videos on `/apod` (owner's choice; see the picture page notes).
- Cron -> one job -> fetch -> zod-validate upstream -> normalize -> zod-validate result -> KV.
  `/api/*` only reads KV. A failed refresh logs and leaves KV untouched.
- **One cron trigger (`*/10 * * * *`) and one job per invocation.** The free plan allows 5 triggers
  per account and 10 ms CPU per cron run. Measured on the live site on 2026-12-13: asteroids 15
  and 23 ms, Kp 9 ms. Each run usually starts in a fresh isolate, so first-use costs dominate:
  zod setting itself up (about 4 ms in Node, more on Workers) and, before it was removed,
  `localeCompare` building its collator (about 5 ms). Worker code sorts timestamps and ids with
  `src/shared/order.ts`, never `localeCompare`. `src/worker/schedule.ts` is the timetable; its test fails
  if two jobs share a slot. Slots for unbuilt features are reserved in comments there.
  Idle slots fill an empty cache by turns (`BOOTSTRAP_ORDER` in `jobs.ts`): each idle slot belongs
  to one job, so a job that keeps failing is retried at most 9 times a day and blocks no other.
- Every KV value is the envelope in `src/shared/types.ts`:
  `{ schemaVersion, fetchedAt, staleAfter, source[], data }`. Keys are in `KV_KEYS` (`v1:` prefix).
- The UI always shows "Data as of ..." near the headline, promotes it to a notice after
  `staleAfter`, and falls back to the copy in localStorage if the API is unreachable. Never a blank
  screen or raw error.
- Free-tier budget today: at most 165 upstream calls and 209 KV writes a day (about 180 in practice);
  one KV read per API call at most (60 s in-isolate memo, `max-age=300`).
- Earth photos are binary KV values (`v1:earth:epic:img:<id>`, newest 24 kept, about 265 KB each),
  served by `/api/earth/photo/<id>.jpg` as immutable. The id is checked against a pattern before
  any KV read. The list only names photos whose bytes are stored. A photo that drops off the list
  is named in its `retired` field and deleted by the next run, so pages holding the older list
  can still load it.

## Code conventions

- TypeScript ~6.0 (typescript-eslint does not support 7 yet; `.github/dependabot.yml` skips
  TypeScript majors until it does). Strict, `erasableSyntaxOnly`,
  `verbatimModuleSyntax`. **Imports carry explicit `.ts` extensions**; Node runs `scripts/*.ts`
  directly.
- Two tsconfigs: `tsconfig.json` (web, shared, tests, scripts; DOM types) and
  `tsconfig.worker.json` (worker, shared; Workers types). `src/shared/` must compile under both, so
  no DOM and no Workers APIs there.
- The frontend imports from `src/shared/types.ts` with `import type` only. zod must not reach the
  browser bundle. `test/unit/web.test.ts` fails on a value import; helpers the browser needs
  (such as `earthPhotoPath`) live in other `src/shared/` files.
- Shared by every feature page: `lib/timeline.ts` (one control, swappable modes),
  `lib/scene-parts.ts` (stars, glow, tokens), `styles/feature.css` (layout, the two-view switch,
  flat-map colours), `styles/panel.css` (detail card, tags, stats, list). Shared by the pages that
  show the Earth: `lib/globe.ts` (the sphere, its day/night shader and the map drawn onto it) and
  `lib/flat-land.ts` (land outline for the 2D maps). Shared by the pages that ask for a place
  (aurora, space station): `lib/place.ts` (the picker and the saved place, `stw.place`);
  `zonedClock` in `lib/time.ts` gives clock times in the place's own time zone.
- Anything drawn on a flat map goes through `splitAtMapEdge` (`lib/topo.ts`) first. An outline or
  path that crosses 180° otherwise draws a line right across the map.
- The masthead is the same on every page: five links on one line. Under 480 px the site name
  becomes a small mark (`.masthead__mark`) so they fit, and the menu scrolls sideways inside
  itself if it still must. A grid that holds the masthead needs `minmax(0, 1fr)` columns, or the
  one-line menu widens the whole page on a phone (`home.spec.ts` checks every route).
- `createTourUi` is called again whenever captions change (units, place). The new tour retires
  the earlier one (its listeners are removed) and, if that one was showing, carries on from the
  same stop with the new captions.
- No UI framework and no client-side router. One HTML entry per route, listed in `vite.config.ts`.
  Script tags use root-relative paths (`/asteroids/main.ts`) so pages work with or without a
  trailing slash.
- three.js is imported dynamically and sits in its own chunk. Budget: 250 KB gzipped JS per page
  excluding three.js (`scripts/check-size.ts`).
- **Design tokens only.** Every colour, size, radius, blur and duration is a custom property in
  `src/web/styles/tokens.css`; the 3D scene reads `--scene-*` from there too. The allowed
  exceptions are listed at the top of that file. Only two colours carry meaning: selection cyan
  and hazard coral. Everything else with colour is decoration (the nebula, glows, the starlit
  headlines) or the real colour of the thing drawn (Earth, Sun, aurora, stars), never a signal.
  Numbers, dates and units use Geist Mono.
- Comparison maths and reference values live only in `src/shared/compare.ts`, each value with a
  source link, all unit tested. Units formatting lives in `src/shared/units.ts`.
- Visible text is US English (owner's choice, 2026-12-14): "center", "meters", "a soccer field".
  Stored ids keep their old spelling (`not-modelled` is in KV), and code comments are not changed.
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

## Earth page notes (`src/web/earth/`)

- The globe is Earth-fixed: longitude 0 faces +Z, 90 E faces +X (`toUnitVector` in
  `src/shared/geo.ts`). Day and night come from the Sun's real position now and do **not** follow
  the timeline; the UI says so.
- Markers are one `Points` draw call with a shape per kind (ring storm, triangle volcano, diamond
  iceberg, square fire, outlined square planned burn). Far-side markers are faded on the CPU, with
  no depth test, so a marker at the edge of the disc is never cut in half.
- The globe has its own small day/night shader. The first frame draws everything except the globe
  first: three.js waits on the graphics process the first time each shader is used, and behind a
  full-screen globe that wait was about 500 ms on software graphics. Do not remove that pass.
- three.js sets `display` on the canvas itself, so the photo view hides it with `visibility`.
- On a wide screen the globe is fitted below the headline (owner's choice, 2026-12-14): bright cloud
  behind it made it hard to read. The small print under it may overlap the globe; it has a plate.
  `#scene[data-globe-top]` is where the fitted globe begins, for the browser test.
- Two views, one switch: "Live globe" and "Latest photo". The timeline swaps mode with the view
  (30 days of events, or photo frames). Selecting an event returns to the globe.
- Fires are titled by place ("Planned burn, Leslie, Kentucky") because IRWIN names are internal
  codes. Planned burns are always labelled. EONET's fire source is US only; the page says so.
- Photo age is given in hours under two days ("about 34 hours ago"): "yesterday" can be wrong.

## Space weather page notes (`src/web/space-weather/`)

- Two views, one switch: "Sun to Earth" (the week's eruptions) and "Aurora tonight" (a globe with
  the aurora zone). Each view has its own timeline mode and camera pose. The globe is prepared
  (map drawn, shaders compiled) only when that view is first shown.
- **Aurora rule** (`src/shared/aurora.ts`): the zone's edge is at 66° magnetic latitude for Kp 0
  and 2° lower per Kp step (NOAA's guide). "Good chance" when the edge reaches the place,
  "possible" within 500 km, dark means the Sun is more than 12° down. "Tonight" uses the highest
  Kp NOAA forecasts for the dark hours that come next at that place. Never worded as a promise.
- **Magnetic latitude is a generated table** (`src/shared/magnetic-grid.ts`, from
  `scripts/build-magnetic-grid.ts`: IGRF-14 field lines traced to their apex, epoch 2027, 5° by
  10° grid, bilinear). A tilted bar magnet is wrong by 3 to 5° over Europe; do not swap it in.
  Rebuild every few years. `src/shared/places-data.ts` is generated too
  (`scripts/build-places.ts`, one city per IANA time zone). Both scripts call the network.
- **Privacy:** the starting place is the city of the device's time zone. Nothing about the place
  is sent anywhere. Geolocation is asked for only by the "Use my location" button; tapped and
  shared spots are rounded to 0.1° before they are used or stored (`stw.place`).
- **Eruption motion** (`src/shared/cme-motion.ts`): steady pace from the Sun's surface to 21.5
  solar radii at NASA's measured time, then to 1 AU at the model's arrival time when there is one,
  else at the measured speed. Scene axes: Earth on +X, solar north +Y, solar west on -Z. Sun and
  Earth are drawn larger than life and the legend says so. 10 of the 15 fixture eruptions have a
  measured direction; the rest are listed, not drawn, and say why.
- The headline names a weekday only in the browser ("around Sunday"); the Worker's copy for the
  home page says "in the next few days" because it does not know the visitor's time zone.
- Scene labels avoid each other: ring names hide under the headline or a body, and a shell's label
  steps down a line rather than cover "Sun" or "Earth".
- NOAA is the official source and NASA's DONKI is research data; the footer says both.
- Without `NASA_API_KEY` the eruption job uses `DEMO_KEY` and often gets HTTP 429. The page then
  runs on the Kp index alone (aurora view only), which is a tested state.

## Picture page notes (`src/web/apod/`)

- **Source:** the RSS feed of NASA's APOD site (`science.nasa.gov/feed/apod-basic/`, no key,
  30 days, undocumented; `FIELDS.md` has what we read from it). The APOD API is not used.
- **We store words and addresses only.** Most pictures belong to their photographers, so nothing
  is copied: the browser loads each from `assets.science.nasa.gov` through NASA's resizer
  (`apodImageUrl`, 400 px for the gallery and lists, 1024 px close up and in the panel), with
  `crossorigin="anonymous"` and `referrerpolicy="no-referrer"`. The schema accepts picture and
  video addresses under `https://assets.science.nasa.gov/content/dam/` and nothing else.
- **Feed HTML never becomes markup.** The normalizer turns credits and explanations into runs of
  `{ text, href? }` (web links only) and the page builds them with DOM calls. Do not add
  `innerHTML` for anything from the feed.
- Every explanation in the feed ends with a "Tomorrow's picture: ..." teaser; `dropTeaser` cuts
  it, because it is wrong in an archive.
- The gallery is the newest 7 days, newest in front, fanned back and to the right. Where a
  picture hangs means nothing and the legend says so. The camera is fitted to the free part of
  the view (below the headline, above the legend or tour card) and is refitted when that changes.
  Pictures newer than the one in focus fade out so they do not block it.
- One placeholder texture is shared by every frame, so one shader serves all seven; pictures are
  swapped in as they arrive, after the first frame. `#scene` carries `data-pictures`,
  `data-failed` and `data-view` (`week`, a date, or `moving`) for the browser tests.
- On a wide screen with the tour card open, the pictures sit beside the card rather than above it
  when that leaves them more room (`around()` in `main.ts`); above it, a laptop left them a strip
  150 px high.
- The list of days and the panel footer are `hidden` until the picture card above them is drawn.
  Shown empty, they sat on screen and then jumped down (layout shift 0.12 in Lighthouse).
- A picture that fails to load is never a hole: the frame keeps its outline and label ("not
  loaded"), and the panel shows NASA's description of it and a link to NASA's page.
- A video day shows its still frame. The video element is created, and the file requested, only
  when "Play video" is pressed. Never autoplay.
- Dates are NASA's calendar days (`formatCalendar*` in `lib/time.ts`, UTC) and are the same for
  every visitor; only "posted at" is local time. More than 36 hours without a new picture and the
  page says so (`apodIsLate`).
- A first tap brings a picture close; a tap on the picture already in front opens the full-size
  viewer (a `<dialog>`), as does the picture in the panel.
- The detail card states a word count, not a reading time: a reading speed needs a source we can
  open, and we could not (good first issue 12).
- Browser tests answer for NASA's image server themselves (`stubNasaPictures` in
  `test/e2e/helpers.ts`); no test loads a real picture.

## Space station page notes (`src/web/iss/`)

- **The feed is an orbit, not a position.** The Worker stores CelesTrak's elements; the browser
  works out where the station is with SGP4 (`src/shared/orbit.ts`), once a second. Nothing on the
  page is a live signal, and the page says so.
- **satellite.js is imported file by file** through `src/shared/sgp4.ts`. The package's entry
  point pulls in a WebAssembly build with worker threads that breaks the Vite build. Import SGP4
  from `sgp4.ts`, never from `'satellite.js'`.
- **Pass rule** (`findPasses`): a pass is listed when the station is 10° or more above the horizon
  (our choice, stated on the page), in sunlight, and the Sun is 6° or more below the horizon at the
  place (end of civil twilight, USNO), for at least 60 seconds, in the next 72 hours. Passes lost
  to daylight or to Earth's shadow are counted and the page says how many. Never worded as a
  promise; NASA's Spot the Station is linked as the official source.
- The place works as on the aurora page (same picker, same saved place, same privacy rules).
  Pass times are on the clocks of the place, and say so when that is not the device's zone.
- **The headline is always the present.** The panel card follows the timeline. The timeline runs
  from 3 hours before the page loaded to 24 hours after; "Now" returns to live, where the page
  keeps time with the clock.
- The camera follows the station only while live, and never with reduced motion ("Center on the
  station" does it on request). Turning the globe by hand stops the following until "Now".
- Passes inside the 24 hours on the timeline are buttons that show the pass on the globe; later
  ones are plain rows.
- Height is drawn to scale (`1 + altKm / 6371`), the dot is far larger than life, and the ring is
  the crew's horizon. The legend says all three. The dot is hollow while the station is in shadow.
- "Nearest city" skips Antarctic research stations: "north of Troll" helps nobody.
- `#scene` carries `data-follow` (`on`, `off`) and `data-station` (`in-view`, `behind`) for the
  browser tests.
- **Not claimed, because no source we could open says it:** how many sunrises the crew sees a day,
  that the station is the third brightest thing in the sky, a figure for how fast predictions
  drift. There is no crew list: we have no source for one (good first issue 13).
- The `iss` job is the one job an idle cron slot never runs early to fill an empty cache:
  CelesTrak answers repeated requests with HTTP 403. After a first deploy the page says the orbit
  has not arrived yet for up to 3 hours.
- **The station job waits 60 s for CelesTrak** (`CELESTRAK_TIMEOUT_MS`), not the usual 12. From
  Cloudflare's network it took longer than 12 s on every run from 2026-12-13 to 12-15, so the live
  site never stored an orbit (the log said `TimeoutError`). A timeout now logs how long it waited.

## Testing notes

- Unit tests use recorded fixtures and a fake fetch and KV. Never live APIs.
- Playwright starts `npm run e2e:serve`: build, seed `.wrangler/e2e` from fixtures
  (`scripts/seed-local-kv.ts`), `wrangler dev` on :8788. Tests pin the clock to the fixture week
  with `page.clock.setFixedTime` (see `test/e2e/helpers.ts`).
- Trigger the scheduled handler locally through `/cdn-cgi/handler/scheduled?cron=job:<name>`
  (what `npm run cron` does). `/__scheduled` does not work here: static assets answer it.
- On Windows, stopping `wrangler dev` from a tool can leave `workerd.exe` (and wrangler's node
  processes, which restart it) running and holding the port. Check the port before starting another.
- To prove the stale-data fallback without touching `.dev.vars`: `wrangler dev --port 8788
--persist-to .wrangler/e2e --var EONET_BASE:http://127.0.0.1:9`, then
  `node scripts/trigger-cron.ts eonet --port 8788`. For space weather the variables are
  `SWPC_BASE` and `NASA_API_BASE`, and the jobs `kp` and `cme`. For the picture of the day:
  `NASA_SCIENCE_BASE` and the job `apod`. For the space station: `CELESTRAK_BASE` and the job
  `iss`. Do not pipe `wrangler dev` through `grep` when you need its log: the pipe holds the
  lines back until the server stops.
- Space weather and picture fixtures were recorded at 2026-12-12T19:40Z, later than the others
  (08:10Z), so their browser tests pin the clock to `SPACE_NOW` (20:00Z) instead of `FIXTURE_NOW`.
  The space station's tests use `SPACE_NOW` too.
- A phone test that compares `scrollWidth` with `innerWidth` proves nothing: a phone widens its
  layout to fit a page that spills. Compare with `visualViewport.width`.
- Lighthouse: serve with `npm run e2e:serve`, start Playwright's `chrome-headless-shell` with
  `--remote-debugging-port` and `--use-angle=swiftshader`, and run `npx lighthouse <url> --port=<n>
--form-factor=mobile --screenEmulation.mobile`. The first page loaded in a fresh browser scores
  20 to 30 points lower on any route (cold graphics start-up), so load one page first and take the
  median of three. Warm, the four older routes score 98 to 100 for performance and the picture page
  94 to 100 (it also loads seven pictures from NASA, so its score moves with their server). The space station page scores 98 to 99.

## Decisions and why

- **JPL is the source of record for asteroids, not NeoWs.** On 2026-12-12 NeoWs returned 35
  objects for a week where JPL's close-approach API returned 73, had no designations newer than
  2019, missed the closest object of the week, and had stale Sentry flags. The asteroid tracker
  uses JPL `cad.api` (all flybys, plus a second call with `pha=true` for the hazard flag) and JPL
  `sentry.api` (watch list). Consequence: feature 1 needs no NASA API key. Details in `FIELDS.md`.
- **Flybys within 0.5 AU (about 195 lunar distances)** are shown.
- **Plain Vite + Wrangler, not `@cloudflare/vite-plugin`.** Version 2 of the plugin no longer reads
  `wrangler.jsonc`. `npm run dev` runs both with `concurrently`; Vite proxies `/api` to :8787.
- **The look is "Cosmos" (owner's choice, 2026-12-13).** A faint nebula over every page
  (`html::after`, screen blend, under the panels), starlit headlines (gradient text; the glow that
  keeps them readable is a `drop-shadow` filter, because a text shadow is drawn over the light),
  glass with a soft lit edge. Scenes use NASA pictures: Blue Marble (December 2004) on every Earth,
  NASA SVS's Milky Way behind every scene, stars coloured by temperature, a golden Sun, a green
  aurora. The pictures are served with the site from `src/web/public/textures/` (about 300 KB),
  resized from NASA's files; credits are in each footer (`PICTURE_CREDITS` in `lib/site.ts`).
  NASA's city-lights map was not used: the page that lists it could not be read from here.
- **Pictures never hold up the first frame for long.** `prepareMap` (`lib/globe.ts`, and the
  same in the asteroid scene) waits up to 1.2 s for the Earth picture, then draws the land map and
  swaps the picture in when it arrives. The Milky Way loads after the first frame. On the Earth and
  space station pages it is turned with the Earth (`alignWithEarth(siderealAngleDeg)`) so it sits
  where it really is; elsewhere it is placed for looks, and the README says which.
- **Built from the written brief.** `reference/asteroids.html` (the prototype named as the source
  of truth for look and feel) was not available. If it appears, it wins over the current styling.
- Tour starts automatically on first visit only. Units: metric by default with a remembered toggle;
  US locale starts in miles.
- **Earth photos are copied into our cache** (owner's choice), so the browser never loads from
  NASA. Events shown: storms, volcanoes, icebergs and fires, each labelled honestly.
- **The CIA World Factbook has been discontinued**, so country areas in `compare.ts` cite Wikipedia.
  The Earth reference values (areas, journeys, hurricane scale, eruption counts) were each opened
  and checked on 2026-12-12; the asteroid ones still have not been (good first issue 1).
- **DONKI FLR (solar flares) is dropped:** it returned 404 on 2026-12-12 and again when space
  weather was built. **The APOD API is not used:** it returned 503 or
  timed out on every try on 2026-12-12, with the demo key and with the owner's key (which works
  for DONKI), after NASA moved it to a new backend in September 2026.
- **Picture of the day choices (owner's):** use the APOD site's RSS feed instead of the API (the
  API can be added later if it comes back, for days older than the feed's 30); pictures load from
  NASA's server and are not re-hosted; the page is the past week as a 3D gallery with older days
  in a list; a video shows a still and plays in place only when asked. Consequence: only the
  eruption list needs `NASA_API_KEY`.
- **The first APOD is dated June 16, 1995** (`REFERENCE.apodFirstDay`, checked against NASA's page
  for that day on 2026-12-12). "Day 11,503 of the series" counts calendar days from then, so the
  page says "about": NASA's archive is paginated and the exact number of entries was not counted.
- **Space weather choices (owner's):** "tonight" uses NOAA's Kp forecast for the dark hours, with
  the latest measured Kp beside it; the place is guessed from the time zone and can be changed,
  with no permission prompt unless the visitor presses "Use my location"; two views, one switch.
- **What NASA's `isEarthGB` and `isEarthMinorImpact` mean rests on their names and the data**, not
  on a definition we could cite (`FIELDS.md`, good first issue 9). The page words them as "glancing
  blow" and "minor brush", and attributes them to NASA's model.
- **Space station choices (owner's):** a globe with real day and night, the station moving in
  real time, its path for the last lap and the next, and a ring for what the crew can see; a list
  of the next visible passes for a place chosen as on the aurora page, worded as an estimate; a
  timeline that opens live and reaches 3 hours back and 24 hours ahead.
- **The station's orbit is fetched as JSON (OMM), not as the two TLE lines:** same numbers, no
  column parsing or checksums, and satellite.js reads it directly. It is fetched every 3 hours
  because CelesTrak updates every 2 and asks for no more than one fetch per update.
- **Pass predictions were compared with Heavens-Above on 2026-12-12** (New York, three visible
  passes): times within 5 seconds, greatest height within 1°. A unit test keeps the comparison.
  They were not compared with NASA's Spot the Station.
- **Do not use the Mars Rover Photos API.** Its backend is gone.
- `REPO_URL` in `src/web/lib/site.ts` is `https://github.com/ftrout/space-this-week`, this
  repository.
- The asteroid reference-value source links in `compare.ts` were written from memory and have not
  each been opened and checked (good first issue 1).
