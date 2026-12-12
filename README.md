# Space This Week

What is happening in space right now, from NASA, JPL and NOAA public data, in plain English.
Built for curious people on phones: a live 3D scene and one headline within seconds of landing.

**Live site:** not deployed yet. See [Deploy](#deploy).

![The asteroid flyby tracker: Earth, the Moon, and this week's asteroids on log-scale rings](docs/screenshot-desktop.png)

![Earth right now: a globe with this month's storms, volcanoes, icebergs and fires, and one storm selected](docs/screenshot-earth.png)

<!-- TODO: replace the screenshots with a short GIF of the guided tour (docs/demo.gif). -->

## What it shows

| Page             | Status  | What you get                                                                                                                           |
| ---------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `/asteroids`     | Shipped | Every asteroid passing within 0.5 AU of Earth in the next 7 days, in 3D, with a timeline, a guided tour, a sortable list and a 2D view |
| `/`              | Shipped | This week's headline for each feature                                                                                                  |
| `/earth`         | Shipped | Open storms, volcanoes, icebergs and fires (NASA EONET) on a globe with real day and night, plus the latest whole-Earth photos (EPIC)  |
| `/space-weather` | Planned | Solar eruptions (DONKI) and the Kp index (NOAA), as a plain "chance of aurora"                                                         |
| `/apod`          | Planned | Astronomy Picture of the Day                                                                                                           |

House rules for everything on the site:

- Every number has a unit, a comparison you can picture, and a source.
- Calm and accurate, never alarmist. Asteroid pages lead with "Will not hit Earth" when that is what the data says.
  The Earth page is general information, not a warning service, and says so.
- The 3D view is never the only way in. Everything works from the keyboard, in a screen reader, with reduced motion, and without WebGL (add `?no3d` to any page to see the 2D view).

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm install && npm run dev
```

Then open <http://localhost:5173>.

The first run fills a local cache with this week's asteroids from JPL, the open natural events
from EONET and the latest Earth photos from EPIC (11 requests, no API key needed), so the pages
have real numbers straight away. `npm run dev` runs two things side by side:
the Vite dev server for the frontend and `wrangler dev` for the Worker and its local KV store.

## Commands

| Command                     | What it does                                                                    |
| --------------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`               | Frontend on :5173 with hot reload, Worker and API on :8787                      |
| `npm run preview`           | Production build served by the Worker on :8787, exactly as deployed             |
| `npm run cron -- asteroids` | Run one refresh job on the local Worker: `asteroids`, `sentry`, `eonet`, `epic` |
| `npm run check`             | Lint, typecheck, unit tests, build and the bundle-size budget                   |
| `npm test`                  | Unit tests (Vitest), against recorded fixtures only                             |
| `npm run test:e2e`          | Browser smoke tests (Playwright) at desktop and phone widths                    |
| `npm run fixtures:record`   | Re-record upstream responses into `test/fixtures/` (this calls live APIs)       |
| `npm run format`            | Format everything with Prettier                                                 |

The first time you run the browser tests, install the browser: `npx playwright install chromium`.

## API key

The asteroid tracker and the Earth page need **no key**: JPL, EONET and EPIC are open. The
upcoming space weather and picture-of-the-day features use `api.nasa.gov`, which does need one.

1. Get a free key at <https://api.nasa.gov> (it takes a minute; 1,000 requests an hour).
2. For local development, copy `.dev.vars.example` to `.dev.vars` and put your key in it.
   `.dev.vars` is git-ignored. Never commit a key.
3. For production, store it as a Worker secret: `npx wrangler secret put NASA_API_KEY`.

`DEMO_KEY` is only good for a first look. It allows about 10 requests an hour per IP address, which
the scheduled refresh would use up almost at once.

The key lives only in the Worker. The browser never sees it and never calls NASA, JPL or NOAA
directly.

## How it works

```mermaid
flowchart LR
  subgraph upstream["Public data"]
    CAD["JPL close-approach data"]
    SENTRY["JPL Sentry watch list"]
    EONET["NASA EONET natural events"]
    EPIC["NASA EPIC Earth photos"]
    LATER["DONKI, NOAA, APOD (planned)"]
  end

  subgraph cf["One Cloudflare Worker"]
    CRON["Cron trigger, every 10 minutes"]
    SLOTS["schedule.ts picks this slot's one job"]
    JOB["Fetch, validate with zod, normalize, validate again"]
    KV[("Workers KV: last good data")]
    API["/api/* reads KV only"]
    ASSETS["Static assets: HTML, CSS, JS"]
  end

  BROWSER["Browser"]

  CRON --> SLOTS --> JOB
  CAD --> JOB
  SENTRY --> JOB
  EONET --> JOB
  EPIC --> JOB
  LATER -.-> JOB
  JOB -- "only if valid" --> KV
  KV --> API
  BROWSER -- "pages" --> ASSETS
  BROWSER -- "GET /api/asteroids, /api/earth/..." --> API
```

- **Visitors never reach upstream.** A cron trigger refreshes each source on a fixed timetable and
  stores small, normalized JSON in KV. `/api/*` only reads KV. Upstream calls per day are the same
  with one visitor or a million (85 a day at most today; a unit test pins the number).
- **Bad data never reaches the cache.** Upstream responses are parsed with zod, normalized into the
  shapes in [`src/shared/types.ts`](src/shared/types.ts), and parsed again. If anything fails
  (timeout, HTTP error, changed shape, empty list), the refresh logs it and leaves KV alone.
- **Old data is labelled, not hidden.** Every cached payload carries `fetchedAt`, `staleAfter` and
  its `source`. The page always shows "Data as of ...", turns that into a notice once the data is
  stale, and falls back to the copy saved on your device if the API cannot be reached. There is no
  blank screen and no raw error.
- **Photos come from our cache too.** The Earth photos are copied into KV by the cron (a few per
  run, the newest 24 kept, about 6 MB) and served from `/api/earth/photo/<id>.jpg` with a one-year
  cache header. A photo is listed only once its bytes are stored.
- **It fits Cloudflare's free plan.** One cron trigger (of 5 per account), one source per run
  (10 ms CPU per run), about 70 KV writes a day and never more than 97 (of 1,000), and one KV read
  per API call at most, with a 60-second in-memory copy and a 5-minute cache header in front of it.

### Refresh timetable

One cron expression, `*/10 * * * *`, gives 144 slots a day (UTC). Each job owns some slots; the
rest do nothing. See [`src/worker/schedule.ts`](src/worker/schedule.ts).

| Job         | Runs                          | Upstream calls per run  | Writes                                    |
| ----------- | ----------------------------- | ----------------------- | ----------------------------------------- |
| `asteroids` | Every 3 hours, from 00:00 UTC | 2                       | `v1:asteroids`, `v1:summary`              |
| `sentry`    | Daily at 23:50 UTC            | 1                       | `v1:asteroids:sentry`                     |
| `eonet`     | Every 2 hours, from 00:20 UTC | 1                       | `v1:earth:events`, `v1:summary`           |
| `epic`      | Every 3 hours, from 00:50 UTC | 1 list + up to 6 photos | `v1:earth:epic`, `v1:earth:epic:img:<id>` |

Slots for the planned features are reserved in comments in that file.

### Honest pictures

- Distances in the 3D view are on a **log scale** (each ring is 10 times farther than the last), and
  the page says so. On a true scale the Moon would be a speck 30 Earth-widths away and everything
  else would be off the screen.
- An asteroid's distance, speed and timing are real. The **direction** it is drawn coming from is
  illustrative, because the close-approach feed does not include it. The page says that too.
- Most sizes are **estimates from brightness**, shown as a range.
- "What if it did hit?" is behind a tap, starts by saying the object will not hit, and lists its
  assumptions.
- On the Earth page the globe is a drawing and the photo is a photograph, and each is labelled.
  **Day and night on the globe are where they really are right now**; they do not move when you
  scrub the timeline, and the page says so.
- **The fire list covers the United States only**, because that is all EONET's fire source reports.
  Most of those fires are planned burns, lit on purpose; they are drawn with their own symbol and
  named as such.
- **The newest photo is one to two days old.** That is how long NASA takes to publish them. The page
  gives its age in hours.
- An event being "open" means its source has not closed it, not that it is at its worst. A fire's
  size is the size when it was reported.

## Try the "data as of" fallback

1. Run `npm run dev` and load the page once, so the local cache has data.
2. Copy `.dev.vars.example` to `.dev.vars` and uncomment `JPL_SSD_BASE=http://127.0.0.1:9`
   (an address where nothing is listening). `EONET_BASE` and `EPIC_BASE` do the same for the Earth
   page. Restart `npm run dev`.
3. Run `npm run cron -- asteroids` (or `eonet`, `epic`). The `[api]` output shows
   `{"event":"refresh","job":"asteroids","ok":false,...}`.
4. Reload the page. The numbers are still there, with the time they were fetched. Once that time is
   more than two missed refreshes old (six and a half hours for asteroids and photos, four and a
   half for Earth events), the line becomes a notice that the numbers may be out of date.

## Deploy

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account.

1. Sign in: `npx wrangler login`
2. Create the KV namespace: `npx wrangler kv namespace create STW_CACHE`
3. Copy the `id` it prints into `wrangler.jsonc`, replacing `REPLACE_WITH_KV_NAMESPACE_ID`.
4. (Needed from the space weather feature onward) `npx wrangler secret put NASA_API_KEY`
5. Build and deploy: `npm run build && npx wrangler deploy`

The cron trigger starts by itself. The first run that finds an empty cache fills it, so allow up to
half an hour for the first data to appear; until then the site says the data has not arrived yet.

## Project layout

```
src/shared/    Types (zod), units, comparisons, headline, tour stops, glossary. Used by both sides.
src/worker/    The Worker: cron schedule, refresh jobs, one file per upstream source, /api routes.
src/web/       The site: one HTML entry per route, design tokens, the 3D scene, the 2D views.
test/fixtures/ Recorded upstream responses, plus FIELDS.md: every upstream field we depend on.
test/unit/     Vitest. Normalizers, the schedule, the Worker's failure handling, comparisons.
test/e2e/      Playwright smoke tests for each route, desktop and phone.
scripts/       Record fixtures, seed local KV, trigger the cron, check the bundle budget.
```

## Data and credits

- Asteroid close approaches and the Sentry watch list:
  [JPL Center for Near-Earth Object Studies](https://cneos.jpl.nasa.gov/) via the
  [SSD/CNEOS API](https://ssd-api.jpl.nasa.gov/). Courtesy NASA/JPL-Caltech.
- Natural events: [NASA EONET](https://eonet.gsfc.nasa.gov/), the Earth Observatory Natural Event
  Tracker, which gathers reports from the Joint Typhoon Warning Center, the Smithsonian Global
  Volcanism Program, the US National Ice Center and IRWIN, the US interagency wildfire system.
- Photos of Earth: [EPIC](https://epic.gsfc.nasa.gov/), the camera on the DSCOVR spacecraft.
  Courtesy NASA EPIC Team / NOAA DSCOVR.
- Land outlines on the globe: [Natural Earth](https://www.naturalearthdata.com/) (public domain),
  via [world-atlas](https://github.com/topojson/world-atlas).
- Typeface: [Geist](https://vercel.com/font) (SIL Open Font License).
- Planned features will credit NASA (DONKI, APOD) and NOAA SWPC on their pages.

This project is not affiliated with or endorsed by NASA, JPL or NOAA.

## Contributing

New contributors are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the
[good first issues](docs/good-first-issues.md).

## License

[MIT](LICENSE)
