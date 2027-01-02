# Space This Week

What is happening in space right now, from NASA, JPL, NOAA and CelesTrak public data, in plain English.
Built for curious people on phones: a live 3D scene and one headline within seconds of landing.

**Live site:** <https://spacethisweek.live> and <https://www.spacethisweek.live>, published by
a push to `main`, or by a manual run of the CI workflow from `main`.
<https://space-this-week.arcade-web.workers.dev> stays up as well. See
[Deploy](#deploy).

![The asteroid flyby tracker: Earth, the Moon, and this week's asteroids on log-scale rings](docs/screenshot-desktop.png)

![Earth right now: a globe with this month's storms, volcanoes, icebergs and fires, and one storm selected](docs/screenshot-earth.png)

![Space weather: this week's eruptions leaving the Sun, the Kp index, and a plain answer about aurora tonight](docs/screenshot-space-weather.png)

![The space station: where it is right now, its path over the Earth, and when you could next see it](docs/screenshot-iss.png)

There is no screenshot of the picture page here on purpose: most pictures of the day belong to
their photographers, and this repository does not copy them.

## What it shows

| Page             | Status  | What you get                                                                                                                            |
| ---------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `/asteroids`     | Shipped | Every asteroid passing within 0.5 AU of Earth in the next 7 days, in 3D, with a timeline, a guided tour, a sortable list and a 2D view  |
| `/`              | Shipped | This week's headline for each feature                                                                                                   |
| `/earth`         | Shipped | Open storms, volcanoes, icebergs and fires (NASA EONET) on a globe with real day and night, plus the latest whole-Earth photos (EPIC)   |
| `/space-weather` | Shipped | This week's eruptions on the Sun (NASA DONKI) on their way out, the Kp index (NOAA), and a plain "aurora chance tonight" for your place |
| `/apod`          | Shipped | NASA's Astronomy Picture of the Day and the six before it as a 3D gallery, each with its explanation, plus a list of the last 30 days   |
| `/iss`           | Shipped | Where the International Space Station is this second, its path over the Earth, what the crew can see, and when you could next see it    |

House rules for everything on the site:

- Every number has a unit, a comparison you can picture, and a source.
- Calm and accurate, never alarmist. Asteroid pages lead with "Will not hit Earth" when that is what the data says.
  The Earth page is general information, not a warning service, and says so. The aurora answer is a
  rule of thumb, not an official forecast, and says that too. So are the times you could see the
  space station: estimates, with NASA's Spot the Station linked as the official source.
- The 3D view is never the only way in. Everything works from the keyboard, in a screen reader, with reduced motion, and without WebGL (add `?no3d` to any page to see the 2D view).

## Quick start

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm install && npm run dev
```

Then open <http://localhost:5173>.

The first run fills an empty local cache by running each refresh job once: this week's asteroids
and the Sentry watch list from JPL, the open natural events from EONET, the latest Earth photos
from EPIC, the Kp index from NOAA, the picture of the day from NASA's feed, and the space
station's orbit from CelesTrak (none of these need an API key), so the pages have real numbers
straight away. It also asks NASA once for the week's eruptions on the Sun; that one needs a key
(see [API key](#api-key)). If the space station's orbit fails to arrive, a repeat within two hours
can be refused by CelesTrak, so wait before retrying with `npm run cron -- iss`. `npm run dev`
runs three things side by side: the Vite dev server for the frontend, `wrangler dev` for the
Worker and its local KV store, and the first-run data script
([`scripts/dev-first-data.ts`](scripts/dev-first-data.ts)).

## Commands

| Command                     | What it does                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `npm run dev`               | Frontend on :5173 with hot reload, Worker and API on :8787                                                  |
| `npm run preview`           | Production build served by the Worker on :8787, exactly as deployed                                         |
| `npm run cron -- asteroids` | Run one refresh job on the local Worker: `asteroids`, `sentry`, `eonet`, `epic`, `kp`, `cme`, `apod`, `iss` |
| `npm run check`             | Lint, typecheck, unit tests, build and the bundle-size budget                                               |
| `npm test`                  | Unit tests (Vitest), against recorded fixtures only                                                         |
| `npm run test:e2e`          | Browser smoke tests (Playwright) at desktop and phone widths                                                |
| `npm run fixtures:record`   | Re-record upstream responses into `test/fixtures/` (this calls live APIs)                                   |
| `npm run format`            | Format everything with Prettier                                                                             |

The first time you run the browser tests, install the browser: `npx playwright install chromium`.

## API key

The asteroid tracker, the Earth page, the Kp index, the picture of the day and the space station
need **no key**: JPL, EONET, EPIC, NOAA, the feed of NASA's picture-of-the-day site and CelesTrak
are open. Only the list of
eruptions on the space weather page comes from `api.nasa.gov`, which does need one.

1. Get a free key at <https://api.nasa.gov> (it takes a minute; 1,000 requests an hour).
2. For local development, copy `.dev.vars.example` to `.dev.vars` and put your key in it.
   `.dev.vars` is git-ignored. Never commit a key.
3. For production, add the same key as the repository secret `NASA_API_KEY`. Merging to `main`
   syncs it onto the Worker when it is non-empty, and the log never prints the value. Setting it
   by hand still works: `npx wrangler secret put NASA_API_KEY`.

`DEMO_KEY` is only good for a first look. It allows about 10 requests an hour per IP address,
shared with everyone else on that address, and it runs out. Without a key the Worker falls back to it, so
the space weather page still opens: you get the aurora answer and the Kp index, and the list of
eruptions fills in if NASA accepts the request and says "has not arrived yet" if it does not.

The key lives only in the Worker. The browser never sees it and never calls NASA, JPL, NOAA or
CelesTrak directly.

## How it works

```mermaid
flowchart LR
  subgraph upstream["Public data"]
    CAD["JPL close-approach data"]
    SENTRY["JPL Sentry watch list"]
    EONET["NASA EONET natural events"]
    EPIC["NASA EPIC Earth photos"]
    SWPC["NOAA SWPC Kp index and forecast"]
    DONKI["NASA DONKI eruptions on the Sun"]
    APOD["NASA picture-of-the-day feed"]
    CELES["CelesTrak: the space station's orbit"]
  end

  IMG["NASA image server"]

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
  SWPC --> JOB
  DONKI --> JOB
  APOD -- "words and addresses only" --> JOB
  CELES --> JOB
  JOB -- "only if valid" --> KV
  KV --> API
  BROWSER -- "pages" --> ASSETS
  BROWSER -- "GET /api/asteroids, /api/earth/..., /api/space-weather/..., /api/apod, /api/iss" --> API
  BROWSER -. "pictures, on /apod only" .-> IMG
```

- **Visitors never reach upstream.** A cron trigger refreshes each source on a fixed timetable and
  stores small, normalized JSON in KV. `/api/*` only reads KV. Upstream calls per day are the same
  with one visitor or a million (165 a day at most today; a unit test pins the number).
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
- **The pictures of the day are the one thing the browser loads from NASA.** Most of them belong
  to their photographers, so we store only the words about them and their addresses, and the page
  shows each one straight from NASA's image server, at a size its resizer makes for a phone. No API
  is called, no key is involved, and no cookie or referrer is sent. A video is fetched only when
  you press play.
- **The space station's position is worked out, not fetched.** The cache holds the station's orbit
  (a dozen numbers from CelesTrak, refreshed every 3 hours). The page turns that into a position
  once a second with the standard SGP4 model, on your device, so "live" costs no requests at all.
- **It fits Cloudflare's free plan.** One cron trigger (of 5 per account), one source per run
  (10 ms CPU per run), about 180 KV writes a day and never more than 209 (of 1,000), and one KV read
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
| `kp`        | Every hour, from 00:10 UTC    | 2                       | `v1:space-weather:kp`, `v1:summary`       |
| `cme`       | Every 2 hours, from 01:20 UTC | 1                       | `v1:space-weather:cme`, `v1:summary`      |
| `apod`      | Every 2 hours, from 00:30 UTC | 1                       | `v1:apod`, `v1:summary`                   |
| `iss`       | Every 3 hours, from 02:40 UTC | 1                       | `v1:iss`, `v1:summary`                    |

### Honest pictures

- Distances in the 3D view are on a **log scale** (each ring is 10 times farther than the last), and
  the page says so. On a true scale the Moon would be a speck 30 Earth-widths away and everything
  else would be off the screen.
- An asteroid's distance, speed and timing are real. The **direction** it is drawn coming from is
  illustrative, because the close-approach feed does not include it. The page says that too.
- Most sizes are **estimates from brightness**, shown as a range.
- "What if it did hit?" is behind a tap, starts by saying the object will not hit, and lists its
  assumptions.
- The globes are **NASA's Blue Marble**, a cloud-free mosaic of satellite pictures from December
  2004, so they never show today's clouds or snow; the latest photo is the one that does. The
  night side is the same picture, dimmed and tinted blue.
- The Milky Way is NASA's map of the sky. **Behind the Earth and space station globes it is
  turned with the Earth, so it sits where it really is**; on the other pages it is placed for
  looks. The small stars are placed for looks everywhere, coloured as real stars are.
  **Day and night on the globe are where they really are right now**; they do not move when you
  scrub the timeline, and the page says so.
- **The fire list covers the United States only**, because that is all EONET's fire source reports.
  Most of those fires are planned burns, lit on purpose; they are drawn with their own symbol and
  named as such.
- **The newest photo is one to two days old.** That is how long NASA takes to publish them. The page
  gives its age in hours.
- An event being "open" means its source has not closed it, not that it is at its worst. A fire's
  size is the size when it was reported.
- **"Aurora chance tonight" is a rule of thumb from one number.** It takes the highest Kp that NOAA
  forecasts for the dark hours at your place and NOAA's guide to how far the aurora zone reaches
  at each Kp, measured in magnetic latitude (worked out from the real magnetic field, IGRF-14).
  It knows nothing about clouds, moonlight or city lights. NOAA issues the official forecasts.
- **Your place never leaves your device.** The page starts from the city of your device's time
  zone; you can type another, tap the globe, or press "Use my location", which is the only thing
  that asks the browser where you are. A spot you tap or share is rounded to about 10 km, and the
  choice is kept in the browser's own storage.
- In the Sun to Earth view each eruption's **direction, width, speed and timing are NASA's**. The
  shells move at a steady pace, to the model's arrival time when there is one. The Sun and Earth
  are drawn far larger than life. Eruptions whose direction was not measured are listed, not drawn.
- **Arrival times come from NASA's research model** (WSA-ENLIL), give or take about 7 hours, and
  the page says so beside each one.
- On the aurora globe the band follows the real magnetic field, but its width is illustrative and
  the real aurora is patchier. **Day and night there do follow the timeline**, unlike the Earth
  page, and both pages say which they do.
- **The picture gallery is a gallery, not a map of the sky.** The pictures, their dates and their
  order are real; where they hang means nothing, and the page says so. The explanation beside each
  one is NASA's, word for word, with its links (only the "Tomorrow's picture" teaser is left out).
- **Each picture belongs to whoever is credited beside it.** NASA's feed does not say which are in
  the public domain, so the page does not guess: it shows the credit and says to ask the owner.
- Dates on the picture page are **NASA's calendar days**, the same for everyone; the time a picture
  was posted is shown in your own time zone. If more than a day and a half passes without a new
  picture, the page says so.
- **The space station's position is a calculation from its latest measured orbit**, not a signal
  from the station. The orbit is some hours old (12 when this was written) and the page gives its age; after an
  engine firing the position is off until new numbers arrive. Its height above the globe is drawn
  to scale. The dot is far larger than life, and the ring is how far the crew can see.
- **"When you could see it" is an estimate.** A pass is listed when the station climbs at least
  10° above the horizon, is in sunlight, and the sky at your place is dark (the Sun at least 6°
  down). It knows nothing about clouds, hills or buildings. For one orbit and one city the times
  were compared with Heavens-Above and agreed to within 5 seconds, which says the arithmetic is
  right, not that every prediction will be. NASA's
  [Spot the Station](https://www.nasa.gov/spot-the-station) is the official source.
- Pass times are given **on the clocks of the place you chose**, and the page says so when that is
  not your own time zone.

## Try the "data as of" fallback

1. Run `npm run dev` and load the page once, so the local cache has data.
2. Copy `.dev.vars.example` to `.dev.vars` and uncomment `JPL_SSD_BASE=http://127.0.0.1:9`
   (an address where nothing is listening). `EONET_BASE` and `EPIC_BASE` do the same for the Earth
   page, `SWPC_BASE` and `NASA_API_BASE` for space weather, `NASA_SCIENCE_BASE` for the picture of
   the day, `CELESTRAK_BASE` for the space station. Restart `npm run dev`.
3. Run `npm run cron -- asteroids` (or `eonet`, `epic`, `kp`, `cme`, `apod`, `iss`). The `[api]` output shows
   `{"event":"refresh","job":"asteroids","ok":false,...}`.
4. Reload the page. The numbers are still there, with the time they were fetched. Once that time is
   more than two missed refreshes old (six and a half hours for asteroids, photos and the space station's orbit, four and a
   half for Earth events, eruptions and the picture of the day, two and a half for the Kp index),
   the line becomes a notice that the numbers may be out of date.

## Deploy

**Merging to `main` deploys.** The `deploy` job in
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs only after lint, typecheck, unit tests,
the build, the bundle-size budget, the browser smoke tests and the gitleaks secret scan of the
full git history have passed, and only on `main`.
A pull request runs the checks, including the secret scan.
Publishing happens when that commit is on `main`. The site is
served at <https://spacethisweek.live> and at <https://www.spacethisweek.live>. Both names
serve the same Worker, and a visit to `www` stays on `www`. `workers_dev` stays on, so
<https://space-this-week.arcade-web.workers.dev> keeps working too. Every page names its address on
<https://spacethisweek.live> as its canonical address, and `robots.txt` points to `sitemap.xml`, so
search engines index the bare domain and treat the other two as copies. Sending `www` visitors to
the bare domain needs a redirect rule in the Cloudflare dashboard: the pages are static assets and
never run the Worker. Every response still carries an `X-Commit` header with the git commit of the
deployed build (`dev` when run locally). To publish again without a new commit, run the CI workflow
by hand from the Actions tab (choose `main`).

The job reads three repository secrets (Settings → Secrets and variables → Actions):

| Secret                  | Required | What it is                                                                                                                                                                                                           |
| ----------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | yes      | An API token from the "Edit Cloudflare Workers" template, scoped to this account, plus Zone / Workers Routes / Edit on `spacethisweek.live`. The token already stored for this repository includes that zone access. |
| `CLOUDFLARE_ACCOUNT_ID` | yes      | The Cloudflare account id (`npx wrangler whoami` prints it).                                                                                                                                                         |
| `NASA_API_KEY`          | no       | The key for the eruption list. When it is non-empty, every deploy syncs it to the Worker and does not print it. When it is empty, that sync is skipped and the Worker uses `DEMO_KEY`.                               |

If `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID` is missing, the job fails before it publishes
and names the missing secret. The KV namespace already exists; its id is the `STW_CACHE` binding in
`wrangler.jsonc`. Do not create a second one.

The cron trigger starts by itself. The first run that finds an empty cache fills it, so allow up to
half an hour for the first data to appear; until then the site says the data has not arrived yet.
The space station's orbit comes with its own slot, up to three hours after the deploy.

Publishing from your own machine still works. Export `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`, then:

```sh
npm run check
SHA=$(git rev-parse HEAD) && COMMIT_SHA=$SHA npm run build && npx wrangler deploy --var "COMMIT_SHA:$SHA"
```

## Project layout

```
src/shared/    Types (zod), units, comparisons, headline, tour stops, glossary. Used by both sides.
src/worker/    The Worker: cron schedule, refresh jobs, one file per upstream source, /api routes.
src/web/       The site: one HTML entry per route, design tokens, the 3D scene, the 2D views.
test/fixtures/ Recorded upstream responses, plus FIELDS.md: every upstream field we depend on.
test/unit/     Vitest. Normalizers, the schedule, the Worker's failure handling, comparisons.
test/e2e/      Playwright smoke tests for each route, desktop and phone.
scripts/       Record fixtures, seed local KV, trigger the cron, check the bundle budget, and
               rebuild the two generated tables (places by time zone, magnetic latitude).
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
- The Earth on the globes: [Blue Marble: Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/)
  (December 2004, with topography and bathymetry), by Reto Stöckli, NASA Earth Observatory. NASA asks
  that it be credited to NASA Earth Observatory. Resized to 2048 and 1024 pixels wide, in
  `src/web/public/textures/`.
- The Milky Way: [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), NASA/Goddard Space Flight
  Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC (open, with credit).
- Land outlines on the flat maps, and on the globe if the picture is slow to load:
  [Natural Earth](https://www.naturalearthdata.com/) (public domain), via
  [world-atlas](https://github.com/topojson/world-atlas).
- Typeface: [Geist](https://vercel.com/font) (SIL Open Font License).
- The Kp index and its 3-day forecast: [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/),
  the official US source for space weather forecasts and alerts.
- Eruptions on the Sun and their modelled arrivals: [DONKI](https://ccmc.gsfc.nasa.gov/tools/DONKI/),
  from the NASA Community Coordinated Modeling Center. These are research products, not forecasts.
- Magnetic latitude: worked out from the
  [International Geomagnetic Reference Field](https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field)
  (IGRF-14, IAGA), using the coefficients NOAA publishes.
- Places to pick from: one city per time zone, from the
  [IANA time zone database](https://www.iana.org/time-zones) (public domain).
- Pictures of the day, their explanations and credits:
  [Astronomy Picture of the Day](https://science.nasa.gov/apod/), written by Robert Nemiroff and
  Jerry Bonnell for NASA and Michigan Technological University. Each picture belongs to the author
  credited beside it; the pictures are shown from NASA's server and are not part of this
  repository.
- The space station's orbit: [CelesTrak](https://celestrak.org/) (Dr. T.S. Kelso), from the US
  Space Force satellite catalogue. Positions are worked out with
  [satellite.js](https://github.com/shashwatak/satellite-js) (MIT), an implementation of the
  standard SGP4 model. Facts about the station are NASA's.

This project is not affiliated with or endorsed by NASA, JPL, NOAA or CelesTrak.

## Contributing

New contributors are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the
[good first issues](docs/good-first-issues.md).

## License

[MIT](LICENSE)
