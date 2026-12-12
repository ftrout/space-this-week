# Upstream fields we depend on

One recorded response per source lives next to this file; `manifest.json` has
the URL and time of each recording. Unit tests read these files and never call
the network. Re-record with `npm run fixtures:record` (see the script header
for what to update afterwards).

First recorded 2026-12-12. **Re-verify a source before building on it** — the
notes below are what was true on that day.

## JPL SBDB Close Approach Data (`cad/window.json`, `cad/window-pha.json`)

`GET https://ssd-api.jpl.nasa.gov/cad.api?date-min=YYYY-MM-DD&date-max=YYYY-MM-DD&dist-max=0.5&diameter=true&fullname=true`
(no key). Adding `pha=true` returns only potentially hazardous asteroids; that
second call is how we get the hazard flag, because rows carry no such field.

**This is the source of record for the asteroid tracker.** Docs:
https://ssd-api.jpl.nasa.gov/doc/cad.html

The body is `{ signature, count, fields: string[], data: (string|null)[][] }`.
Rows are positional, so we look columns up by name in `fields` and never by
index. Every value is a string or `null`.

| Field        | Example               | Used for                                                                                       |
| ------------ | --------------------- | ---------------------------------------------------------------------------------------------- |
| `signature.source` | `NASA/JPL SBDB Close Approach Data API` | Sanity check that we got the API, not an error page                          |
| `count`      | `73`                  | Must equal `data.length`                                                                       |
| `des`        | `2026 XT4`, `481457`  | Stable id; join key for the hazard and Sentry sets                                             |
| `fullname`   | `       (2026 XT4)`, `481457 (2006 XD2)` | Display name (left-padded with spaces; parentheses stripped for unnumbered) |
| `jd`         | `2461389.543…`        | Close-approach time as a Julian date **in TDB**; converted to UTC (TDB − UTC = 69.184 s)       |
| `dist`       | `0.00151…`            | Nominal miss distance from Earth's **centre**, in au                                           |
| `dist_min`, `dist_max` | au          | 3-sigma bounds on the miss distance                                                            |
| `v_rel`      | `7.41…`               | Speed relative to Earth at close approach, km/s                                                |
| `t_sigma_f`  | `< 00:01`, `01:20`, `2_22:53` | 3-sigma time uncertainty as `[D_]hh:mm`; `< 00:01` means under a minute                |
| `h`          | `27.633`              | Absolute magnitude; size is estimated from it when `diameter` is null                          |
| `diameter`, `diameter_sigma` | `0.912`, `0.419` or `null` | Measured diameter in km. Present for 1 of 73 rows in the fixture          |

| `v_inf`      | `7.38…`               | Speed far from Earth, km/s; only used for the hypothetical-impact energy estimate               |

Not used: `orbit_id`, `cd` (formatted TDB time; we use `jd`), `diameter_sigma`.

Size estimate when `diameter` is null: `D(km) = 1329 / sqrt(p) × 10^(−H/5)`,
evaluated at albedo `p = 0.25` (smaller) and `p = 0.05` (larger). This is the
same range NASA's NeoWs publishes. Source:
https://cneos.jpl.nasa.gov/tools/ast_size_est.html

## JPL Sentry (`sentry/summary-trimmed.json`)

`GET https://ssd-api.jpl.nasa.gov/sentry.api` (no key). About 600 KB and 2,271
rows live; **the fixture is trimmed** to 47 rows with `count` adjusted. Docs:
https://ssd-api.jpl.nasa.gov/doc/sentry.html

| Field              | Example                    | Used for                                   |
| ------------------ | -------------------------- | ------------------------------------------ |
| `signature.source` | `NASA/JPL Sentry Data API` | Sanity check                               |
| `count`            | `2271`                     | Must equal the number of `des` we extract  |
| `data[].des`       | `2026 XT4`                 | Whether a flyby object is on the watch list |

The Worker pulls `des` values out with a regular expression instead of parsing
600 KB of JSON, to stay inside the free plan's 10 ms CPU limit.

## NASA NeoWs feed (`neows/feed.json`) — recorded, NOT used

`GET https://api.nasa.gov/neo/rest/v1/feed?start_date=…&end_date=…&api_key=…`

On 2026-12-12 this feed had **no object designated after 2019**: 35 objects
for the week against JPL's 73, missing 11 of the 12 flybys inside 10 lunar
distances, including the closest (2026 XT4 at 0.59 LD). Its Sentry flag is
stale too (2010 VQ is flagged but is no longer on JPL's list). The fixture is
kept as evidence and so the comparison can be re-run; nothing depends on it.

## NASA EONET v3 (`eonet/events-open-30d.json`) — feature 2

`GET https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=200` (no key).

Always pass `days` and `limit`: the unfiltered open list was 5 MB (7,276
events, 7,203 of them wildfires). The `Content-Type` is `application/rss+xml`
although the body is JSON, so parse the text and ignore the header.

Expected to depend on: `events[].id`, `.title`, `.link`, `.closed`,
`.categories[].id` (`wildfires`, `severeStorms`, `volcanoes`, `seaLakeIce`),
`.sources[].url`, `.geometry[].date`, `.geometry[].type` (all `Point` so far),
`.geometry[].coordinates` (`[lon, lat]`), `.geometry[].magnitudeValue/Unit`.

## NASA EPIC (`epic/natural.json`) — feature 2

`GET https://epic.gsfc.nasa.gov/api/natural` (no key). Latest day only, about
3 days behind real time.

Expected to depend on: `[].image`, `[].date` (`YYYY-MM-DD HH:MM:SS`, UTC),
`[].caption`, `[].centroid_coordinates.lat/lon`. Image URL pattern:
`https://epic.gsfc.nasa.gov/archive/natural/YYYY/MM/DD/{png|jpg|thumbs}/<image>.{png|jpg}`.

## NASA DONKI CME (`donki/cme-7d.json`) — feature 3

`GET https://api.nasa.gov/DONKI/CME?startDate=…&endDate=…&api_key=…`

Expected to depend on: `[].activityID`, `.startTime`, `.sourceLocation`,
`.note`, `.link`, and from the `cmeAnalyses[]` entry with
`isMostAccurate: true`: `.speed` (km/s), `.halfAngle`, `.type`, `.latitude`,
`.longitude`. `cmeAnalyses` and `linkedEvents` can be `null`.

`DONKI/FLR` (solar flares) returned 404 on 2026-12-12 and is not used.

## NOAA SWPC planetary K index (`swpc/planetary-k-index.json`) — feature 3

`GET https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` (no key).

An array of objects, `{ time_tag, Kp, a_running, station_count }`, oldest
first, one per 3 hours. Older documentation describes a header row followed by
arrays; that is no longer the shape. `time_tag` is UTC without a `Z`.

## NASA APOD — feature 4, no fixture yet

`GET https://api.nasa.gov/planetary/apod?api_key=…` returned 503 ("upstream
connect error") three times on 2026-12-12. Record a fixture and fill this
section in before building feature 4.
