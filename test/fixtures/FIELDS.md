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

## NASA EONET v3 (`eonet/events-open-30d.json`) — Earth right now

`GET https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=200` (no key).
Normalizer: `src/worker/sources/eonet.ts`.

Always pass `days` and `limit`: the unfiltered open list was 5 MB (7,276
events, 7,203 of them wildfires). The `Content-Type` is `application/rss+xml`
although the body is JSON, so parse the text and ignore the header.

| Field | Type in the fixture | Used for |
| --- | --- | --- |
| `title` (top level) | string containing "EONET" | proof we got the right document |
| `events[].id` | `"EONET_18012"` | our id |
| `events[].title` | string | shown as is; name and place are cut out of it (below) |
| `events[].closed` | `null` for open events | closed events are skipped |
| `events[].categories[0].id` | `wildfires`, `severeStorms`, `volcanoes`, `seaLakeIce` | our four categories; any other id is skipped |
| `events[].sources[0].id` | `IRWIN`, `JTWC`, `SIVolcano`, `NATICE` | "Reported by" name |
| `events[].sources[0].url` | URL | "Reported by" link |
| `events[].geometry[].type` | always `Point` | anything else is ignored |
| `events[].geometry[].date` | ISO UTC | first = started, last = latest report |
| `events[].geometry[].coordinates` | `[lon, lat]` | position and track |
| `events[].geometry[].magnitudeValue` | number or `null` | size or wind, by unit |
| `events[].geometry[].magnitudeUnit` | `acres`, `kts`, `NM^2` or `null` | see conversions |

What the recording shows, and what the normalizer assumes because of it:

- Every event has exactly one category and one source. We read the first of each.
- **All 25 fires are in the US** (source IRWIN), 500 to 2,700 acres, one point
  each. 18 are titled `Prescribed Fire <name>, <county>, <state>` and 7
  `Wildfire <name>, <county>, <state>`. The page calls the first kind planned
  burns and says the fire list covers the US only.
- Storms (source JTWC) carry a track: one point every 6 hours with sustained
  wind in knots. Titles look like `Tropical Cyclone <name>`.
- Volcanoes (Smithsonian) have one point, no magnitude, and titles like
  `<name> Volcano, <country>`.
- Icebergs (US National Ice Center) carry weekly positions going back years
  and an area in square nautical miles. Titles look like `Iceberg <name>`.
- `description` is `null` on every event; nothing depends on it.

Conversions: knots x 1.852 = km/h; acres x 0.0040468564224 = km²; square
nautical miles x 1.852² = km². A magnitude in a unit not listed here is
stored as "not reported", never guessed.

A refresh is rejected (the last good data stays) when the body is not this
shape, more than 10% of events are unreadable, or no event survives.

## NASA EPIC (`epic/natural.json`, `epic/natural-partial-day.json`, `epic/sample-thumb.jpg`) — Earth right now

`GET https://epic.gsfc.nasa.gov/api/natural` (no key). Normalizer:
`src/worker/sources/epic.ts`.

Returns the photos of the **latest published day only**, about 2 to 3 days
behind real time, and the list grows through the day: on 2026-12-12 it held 5
photos of 12-09 at 08:00 UTC and 13 photos of 12-10 at 16:00 UTC. Both
recordings are kept.

| Field | Type in the fixture | Used for |
| --- | --- | --- |
| `[].image` | `"epic_1b_20261210000831"` | our id, the KV key and the image address; must match `epic_<version>_<14 digits>` |
| `[].date` | `"2026-12-10 00:03:42"`, UTC | when the photo was taken |
| `[].centroid_coordinates.lat/.lon` | degrees | the point under the camera |
| `[].dscovr_j2000_position.x/.y/.z` | km from Earth's centre | camera distance (length of the vector) |

Image address: `https://epic.gsfc.nasa.gov/archive/natural/YYYY/MM/DD/jpg/<image>.jpg`
(1080 px JPEG, about 255 KB, `Content-Type: image/jpeg`). `/png/` holds the
2048 px original at 3.4 MB and `/thumbs/` a 7 KB thumbnail; the recorded
sample is a thumbnail so the repository stays small.

The archive sends **no `Access-Control-Allow-Origin` header**, and the browser
must not call upstream anyway, so the Worker copies each JPEG into KV
(`v1:earth:epic:img:<image>`) and serves it from `/api/earth/photo/<image>.jpg`.
A file is stored only if the download succeeded, is under 3 MB and starts
with the JPEG magic bytes.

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
