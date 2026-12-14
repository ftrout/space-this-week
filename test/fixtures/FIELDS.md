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

## NASA DONKI CME (`donki/cme-7d.json`) — space weather

`GET https://api.nasa.gov/DONKI/CME?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&api_key=…`

Needs an api.nasa.gov key (`DEMO_KEY` allows about 10 calls an hour per address).
An array of eruptions (coronal mass ejections), oldest first. 15 in the recorded week.

| Field                                 | Example                         | Use                                                    |
| ------------------------------------- | ------------------------------- | ------------------------------------------------------ |
| `[].activityID`                       | `"2026-12-12T00:48:00-CME-001"` | id                                                     |
| `[].startTime`                        | `"2026-12-12T00:48Z"`           | first seen leaving the Sun (UTC, minutes, with `Z`)    |
| `[].sourceLocation`                   | `"N15W74"` or `""`              | where on the Sun's face it came from, when known       |
| `[].activeRegionNum`                  | `14590` or `null`               | sunspot region number                                  |
| `[].note`                             | free text                       | shown as "What NASA's forecasters wrote"               |
| `[].link`                             | DONKI page URL                  | source link                                            |
| `[].cmeAnalyses[]`                    | may be `null`                   | measurements; we take the one with `isMostAccurate`    |
| `…cmeAnalyses[].speed`                | `673`                           | km/s                                                   |
| `…cmeAnalyses[].halfAngle`            | `37`                            | half the width of the cone, degrees                    |
| `…cmeAnalyses[].latitude/.longitude`  | `33`, `74` (longitude may be `null`) | direction, degrees (see below)                    |
| `…cmeAnalyses[].type`                 | `"C"`                           | speed class S, C, O, R or ER                           |
| `…cmeAnalyses[].time21_5`             | `"2026-12-12T06:06Z"`           | when the front passed 21.5 solar radii                 |
| `…cmeAnalyses[].enlilList[]`          | may be `null` or empty          | runs of NASA's WSA-ENLIL solar wind model              |
| `…enlilList[].modelCompletionTime`    | `"2026-12-12T02:53Z"`           | we take the newest run                                 |
| `…enlilList[].estimatedShockArrivalTime` | `"2026-12-14T18:00Z"` or `null` | predicted arrival at Earth; `null` = not expected   |
| `…enlilList[].isEarthGB`              | `true`                          | "glancing blow" at Earth                               |
| `…enlilList[].isEarthMinorImpact`     | `true`                          | "minor impact" at Earth                                |
| `…enlilList[].impactList[]`           | `{location, arrivalTime, isGlancingBlow, isMinorImpact}` | other places it reaches (Mars, spacecraft); may be `null` |

Notes:

- **Direction.** Longitude 0 points at Earth and positive is west, as seen from Earth: the
  fixture has `sourceLocation: "N15W74"` with `longitude: 74`, and `"N16E43"` with `-46`. CCMC
  notifications call this "Heliocentric Earth Equatorial coordinates". So Earth never moves in
  this frame. `longitude` is `null` for 5 of 15 (direction not measured); those are listed but
  not drawn.
- **Speed classes** (CCMC's SCORE scale, checked 2026-12-12 at
  <https://ccmc.gsfc.nasa.gov/DONKI/guide/data-reference/>): S under 500 km/s, C (common)
  500–999, O (occasional) 1,000–1,999, R (rare) 2,000–2,999, ER (extremely rare) above 3,000.
- **Earth impact.** In the fixture, a non-null `estimatedShockArrivalTime` always comes with
  `isEarthGB` or `isEarthMinorImpact`; both false always comes with a `null` arrival. We read:
  arrival time and neither flag = direct, `isEarthGB` = glancing, `isEarthMinorImpact` = minor,
  no arrival = not expected at Earth, no model run = not modelled. No official field reference
  for these was reachable on 2026-12-12 (the record pages refused connections), so this reading
  rests on the field names and the recorded data.
- **Not used:** `kp_18`, `kp_90`, `kp_135`, `kp_180` (model Kp estimates; their exact meaning
  could not be confirmed from documentation), `linkedEvents`, `instruments`, keyword lists.
- CCMC states that DONKI is research-quality and that NOAA SWPC is the official source of US
  space weather forecasts (<https://ccmc.gsfc.nasa.gov/tools/DONKI/>). The page says so.
- `DONKI/FLR` (solar flares) returned 404 again on 2026-12-12 (19:36 UTC) and is not used.

## NOAA SWPC planetary K index (`swpc/planetary-k-index.json`, `swpc/planetary-k-index-forecast.json`) — space weather

No key. Both recorded in the same minute, 2026-12-12 19:40 UTC.

`GET https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json`

An array of objects, oldest first, one per 3 hours, about 7 days:
`{ time_tag, Kp, a_running, station_count }`. Older documentation describes a header row
followed by arrays; that is no longer the shape. `time_tag` is the **start** of the 3-hour
window, UTC, without a `Z` (`"2026-12-12T15:00:00"`). `Kp` is a number in thirds (0.33, 2.67).
We use `time_tag` and `Kp`.

`GET https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json`

An array of objects, oldest first: `{ time_tag, kp, observed, noaa_scale }` (note the lower-case
`kp`). `observed` is `"observed"`, `"estimated"` or `"predicted"`; in the fixture 62, 2 and 17
rows, reaching 2026-12-15 00:00 UTC. `noaa_scale` is `null` or a storm level such as `"G1"`
(not used; we derive the level from Kp). The 62 observed rows equal the first product's rows
exactly. We use `time_tag`, `kp` and `observed`.

The job fetches both. Measured values come from the first product when it answers, and
everything later from the forecast. Either one alone is enough to refresh; if the forecast is
missing, the predictions already stored are kept.

Reference facts used with these numbers (each opened and checked on 2026-12-12; the values and
links live in `src/shared/compare.ts`): Kp 5 = G1 … Kp 9 = G5; the aurora zone's edge sits near
66° magnetic latitude at Kp 0 and moves about 2° towards the equator per Kp step; with a clear
view aurora can be seen from about 1,000 km away; the geomagnetic north pole is at 80.85°N,
72.76°W (IGRF-14, 2025).

## NASA APOD — feature 4, no fixture yet (and the API has changed)

`GET https://api.nasa.gov/planetary/apod?api_key=…` returned 503 ("upstream
connect error") three times on 2026-12-12. Record a fixture and fill this
section in before building feature 4.

Checked again on 2026-12-12, evening: `DEMO_KEY` answered 429 (limit 10 an hour, used up), so
there is still no real response to read. Do not build on the notes below until a fixture exists.

What NASA's own README (<https://github.com/nasa/apod-api>) says now, which differs from the API
this project was planned around:

- A notice dated 2026-09-10 says the API now passes calls to a new WordPress endpoint, and that
  the repository would be archived on 2026-12-01.
- Listed fields: `date`, `post_id`, `title`, `permalink`, `media_type` ("image, video, or
  iframe"), `explanation`, `url` ("This matches the permalink", so perhaps no longer the picture
  itself), `hdurl` ("Full-size featured image URL when available"), `basic_html`,
  `basic_html_url`. Its samples also show `alt`, `copyright` and `credit`.
- Parameters: `date`, `start_date` and `end_date` (a JSON array comes back), `count` (at most
  25, random). `thumbs` was not found in the part that was read.

Rights, from <https://science.nasa.gov/apod/apod-about> (read 2026-12-12): NASA's own pictures are
in the public domain; for the others "to use these pictures publicly or commercially one must
write to the owners for permission", and "Neither NASA nor APOD can grant permission to use
copyrighted images". This decides whether we may copy a picture into our cache.

To record: put a key in `.dev.vars`, then `npm run fixtures:record -- apod` (2 requests).

Tried with the owner's key on 2026-12-12 at about 21:35 and 21:37 UTC: both requests failed both
times (HTTP 503 "upstream connect error", and one timeout after 30 s). The key is fine: the same
key refreshed DONKI a minute later. So the fault is behind NASA's gateway, as it was that morning.
The repository's open issues report the same error since 2026-09-30 (#180), timeouts (#163), and
since the move: `date` and `count` ignored (#181), a NASA logo returned in place of the picture
(#184), and recompressed or missing full-size images (#183).

NASA's notice links its full guide at a Notion address that could not be read by our tools.
The APOD site itself (<https://science.nasa.gov/apod/>) links an RSS feed,
<https://science.nasa.gov/feed/apod-basic/>, which has not been fetched or assessed yet.

## NASA APOD RSS feed — `apod/feed.xml`

`GET https://science.nasa.gov/feed/apod-basic/` (no key). Recorded 2026-12-12: HTTP 200, 406 KB,
RSS 2.0 with an `apod:` namespace, **30 items, one per day, newest first** (12 Dec back to 13 Nov).
Linked from the APOD site's own menu as "RSS". We found no documentation for it, so everything
below is read from the recording, and a parameter for older days is not known.

| Field (per `<item>`)                   | Example                                             | Notes                                                                          |
| -------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------ |
| `title`                                | `Phaethon&#039;s Brood`                             | Entity-encoded                                                                 |
| `link`, `guid`, `apod:url`             | `https://science.nasa.gov/image-article/apod-2026…` | All three are the day's page at NASA. None is the picture. The address names the APOD date (`apod-2026-december-12-…`), as `pubDate` does on all 30; we read the date from here                      |
| `pubDate`                              | `Sat, 12 Dec 2026 05:05:00 +0000`                   | 05:05 UTC on 29 of the 30 days (08:16 on one). The date is used only when `link` does not name one      |
| `apod:hdurl`                           | `https://assets.science.nasa.gov/content/dam/…jpg`  | Full-size picture: 29 JPEG, 1 PNG. On a video day it is a still frame          |
| `apod:credit`                          | `<a href="mailto:…">Mikiya Sato</a> ( <a …>…</a> )` | HTML in CDATA, with links and sometimes `mailto:`. Must be sanitized           |
| `apod:copyright`                       | same as `apod:credit`                               | **Identical to the credit in all 30 items**, NASA's own pictures included      |
| `apod:alt`                             | `A field of stars is in the background…`            | Plain text, in all 30. `apod:primary_image_alt` is the same, in 27             |
| `apod:explanation`, `description`      | `<strong>Explanation:</strong> Based on its…`       | The same HTML in both; 700 to 1,200 characters of text, with links             |
| `content:encoded`                      | a whole HTML page                                   | Holds `<video><source src="…mp4" type="video/mp4">` on video days (3 of 30)    |
| `apod:discussion`                      | `https://asterisk.apod.com/discuss_apod.php?date=…` | Not used                                                                       |

What this means for us:

- **The feed cannot tell us which pictures are in the public domain.** Every page says "Image
  Credit & Copyright", and the copyright field repeats the credit even for NASA's own pictures.
- A video day is known only by the `<video>` element in `content:encoded`; there is no media-type
  field. The three in the recording are MP4 files on NASA's server, not YouTube or Vimeo embeds.
- NASA's page for a day loads the picture through a resizer on the same server:
  `https://assets.science.nasa.gov/dynamicimage/assets/<path after /content/dam/>?w=1024&h=1024&fit=clip`
  (seen with widths from 50 to 1590). The feed's own `content:encoded` uses that address without
  parameters.
- Headers seen on the picture, the resized picture, a video and a still (HEAD, 2026-12-12):
  `Access-Control-Allow-Origin: *`, `Cache-Control: max-age=43200`. Sizes: the day's full picture
  657 KB, a video 1.1 MB, its still 10 KB.

What we keep, per day (`ApodEntrySchema` in `src/shared/types.ts`): the date and time from
`pubDate`; `title`; `link` (must be on `science.nasa.gov`); `apod:hdurl` (must be a picture on
`assets.science.nasa.gov/content/dam/`); `apod:alt`; `apod:credit` and `apod:explanation` as
plain words plus web links; and from `content:encoded` only whether there is a video and, if it is
a file on the same server, its address.

- **No HTML from the feed is kept.** Tags are dropped, entities decoded once, `mailto:` and any
  other non-web link become plain text, and the page builds everything with DOM calls.
- The explanation's leading "Explanation:" is removed, and so is its last line: **all 30 end with a
  teaser for the next day** ("Tomorrow's picture: open space", twice "Tomorrow's image:", once
  just "Tomorrow:"), which would be wrong in an archive.
- An item without a usable date, picture address or page address is skipped; if more than a tenth
  are unusable, or none is left, the whole refresh is refused.
- The resizer was checked at the two sizes the page uses, `w=400&h=400` and `w=1024&h=1024`
  (HEAD, 2026-12-12: 200, `image/jpeg`, `Access-Control-Allow-Origin: *`). The 400 form is the
  one the feed's own HTML points at, for all 27 pictures; a unit test checks that ours match.

## CelesTrak, the space station's orbit — `celestrak/iss.tle`, `celestrak/iss.json`

`GET https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE` (no key). Recorded
2026-12-12T22:3xZ: HTTP 200, `text/plain`, three lines, 0.2 KB. `FORMAT=JSON` gives the same
orbit as one object in an array (the OMM field names), 0.4 KB.
Documented at <https://celestrak.org/NORAD/documentation/gp-data-formats.php>; the recording
matches it. 25544 is the catalogue number of the International Space Station.

**The refresh job fetches the JSON form** and stores that object as it is, once it has passed the
checks below. The TLE recording is the same orbit in the older two-line form, kept so that a unit
test can work out the station's position from both and see that they agree.

| Field                   | TLE (line, columns) | JSON                | Recorded value               | Notes                                                    |
| ----------------------- | ------------------- | ------------------- | ---------------------------- | -------------------------------------------------------- |
| Name                    | line 0              | `OBJECT_NAME`       | `ISS (ZARYA)`                | Padded with spaces in the TLE                            |
| Catalogue number        | 1 and 2, 3-7        | `NORAD_CAT_ID`      | `25544`                      | Must be 25544, or the refresh is refused                 |
| Epoch                   | 1, 19-32            | `EPOCH`             | `2026-12-12T10:05:20.064768` | UTC. TLE form is 2-digit year + day of year `26346.42…`  |
| Inclination             | 2, 9-16             | `INCLINATION`       | `51.6310` degrees            | Sets how far north and south the ground track reaches    |
| Mean motion             | 2, 53-63            | `MEAN_MOTION`       | `15.49849155` orbits a day   | One orbit is 92.9 minutes                                |
| Eccentricity            | 2, 27-33            | `ECCENTRICITY`      | `0.0007195`                  | Leading "0." is implied in the TLE                       |
| Orbit number at epoch   | 2, 64-68            | `REV_AT_EPOCH`      | `59938`                      | Five digits in the TLE; it wraps at 100,000              |
| Drag term               | 1, 54-61            | `BSTAR`             | `0.00012695`                 | Used by the model, not shown                             |
| Checksum                | 1 and 2, 69         | (none)              | `6`, `6`                     | Sum of digits, minus signs count 1, modulo 10            |

What this means for us:

- **The feed is an orbit, not a position.** Where the station is at any moment is worked out
  from these numbers with the standard SGP4 model (the `satellite.js` package, 7.2.0), in the
  browser, once a second. With the recorded orbit, at 2026-12-12T20:00:00Z that gives 26.20° N,
  88.39° W (over the Gulf of Mexico), 413.6 km up, 7.669 km/s. The TLE and the JSON give the
  same position to the metre.
- **The elements were 12.5 hours old when recorded.** A position worked out from them gets less
  exact as they age, and is wrong by more after the station fires its engines until new elements
  arrive. We did not find a figure for that drift that we could cite, so the page states none: it
  gives the age of the orbit data beside the time we fetched it, and after 72 hours
  (`ISS_ELEMENTS_OLD_AFTER_HOURS`, our choice) says the positions may be off by more than usual.
- **What is refused** (`IssElementsSchema` and `normalizeIssElements`): anything but an array
  holding exactly one object for catalogue number 25544; an inclination outside 51 to 52.5
  degrees, a mean motion outside 15.2 to 15.9 laps a day or an eccentricity of 0.01 or more
  (so, an orbit that is not the station's); an epoch more than a day ahead or more than 30 days
  old; a missing or mistyped field.
- **CelesTrak looks for new data every 2 hours, asks clients to fetch no more often than that,
  and answers repeats with HTTP 403.** The job runs every 3 hours (8 fetches a day) and, unlike
  the other jobs, is not run early to fill an empty cache.
- **Passes were checked against another predictor.** On 2026-12-12 the three visible passes this
  orbit gives for New York in the following 72 hours were compared with Heavens-Above's table
  for the same spot: start, highest point and end agree to within 5 seconds, and the greatest
  height to within 1 degree. A unit test keeps that comparison.
