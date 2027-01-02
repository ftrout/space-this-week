# Home Specification

## Purpose

Baseline acceptance checks for the live home page at `/` on https://spacethisweek.live
(`main` `e4420a6`). The tester runs these against the live site. Original wording:
`openspec/baseline-acceptance-checks.md`. **PASS** only if all stated results appear;
otherwise **FAIL**. Use **NOT TESTED** if a precondition is unavailable. Start in en-US,
America/New_York, with WebGL; click **Skip** if a tour opens. Compare with current
`/api/…` data.

**Simulated states** (local test copy preferred; otherwise browser DevTools): delay API
responses for loading; block the page's API requests in a fresh window with cache disabled
for **no data**; advance the browser clock past `staleAfter` for **stale**.

**Saved copy:** load the page, block its API, reload. Previous content must remain with
"We could not reach our server just now, so this is the copy saved on your device. Data as
of …".

**Display check** (D): view the journey's page with system light mode, then dark mode, then
at 200% browser zoom in a 1280 px window. Both modes must show black background and light
text. At 200%, the named controls must be reachable by vertical scrolling and the main page
must not scroll sideways (see unverified note).

## Requirements

### Requirement: HOME-1 Home headlines

The home page SHALL show "What's happening in space this week" and five cards whose
headlines match `/api/summary`, with freshness on each fresh card.

#### Scenario: HOME-1 Open `/`

- **WHEN** the tester opens `/`
- **THEN** they see "What's happening in space this week" and five cards: Asteroid flybys,
  Earth right now, Space weather, Picture of the day, Space station
- **AND** headlines match `/api/summary`
- **AND** each fresh card shows "Data as of" and a date/time with time zone

### Requirement: HOME-2 Stale home data

When home data is stale, the cards SHALL keep their headlines and show the boxed stale
notice.

#### Scenario: HOME-2 Open `/` with stale data

- **WHEN** the tester opens `/` with stale data
- **THEN** cards keep their headlines and show a boxed notice: "The latest refresh from
  [provider] has not come through, so these numbers may be out of date. Data as of …"

### Requirement: HOME-3 Home navigation

The masthead links, site name, and five cards SHALL open the matching routes.

#### Scenario: HOME-3 Open section links, site name, and cards

- **WHEN** the tester opens each top link: Asteroids, Earth, Space weather, Picture, ISS
- **THEN** each opens `/asteroids`, `/earth`, `/space-weather`, `/apod`, `/iss` respectively
- **WHEN** the tester clicks the site name (planet icon on very narrow screens)
- **THEN** the site returns to `/`
- **WHEN** the tester then opens each of the five cards
- **THEN** each opens the same corresponding section

### Requirement: HOME-4 Home loading, empty, and saved copy

The home page SHALL show loading copy, empty-state copy, and the saved-copy fallback as
specified.

#### Scenario: HOME-4 Loading, no data, and saved copy

- **WHEN** home is **Loading**
- **THEN** five cards show messages including "Checking this week's flybys…" and "Finding
  the space station…", replaced by headlines
- **WHEN** home has **No data**
- **THEN** each card says its data "has not arrived yet. Please check back shortly." and
  hides freshness
- **WHEN** the **Saved copy** procedure is used
- **THEN** previous content remains with "We could not reach our server just now, so this
  is the copy saved on your device. Data as of …"

### Requirement: HOME-5 Home display check

The home page SHALL pass the display check (D) for all five cards and the five section
links.

#### Scenario: HOME-5 (D) Check all five cards and the five section links

- **WHEN** the tester views `/` with system light mode, then dark mode, then at 200%
  browser zoom in a 1280 px window
- **THEN** both modes show black background and light text
- **AND** at 200%, all five cards and the five section links are reachable by vertical
  scrolling and the main page does not scroll sideways
- **AND** every 200% zoom expectation above is unconfirmed and should be treated as a
  proposed check until run (see Unverified / not found in
  `openspec/baseline-acceptance-checks.md`)
