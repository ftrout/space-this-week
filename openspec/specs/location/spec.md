# Location Specification

## Purpose

Baseline acceptance checks for place, aurora, and ISS sightings on `/space-weather` and
`/iss` on https://spacethisweek.live (`main` `e4420a6`). The tester runs these against the
live site. Original wording: `openspec/baseline-acceptance-checks.md`. **PASS** only if all
stated results appear; otherwise **FAIL**. Use **NOT TESTED** if a precondition is
unavailable. Start in en-US, America/New_York, with WebGL; click **Skip** if a tour opens.
Compare with current `/api/…` data.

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

### Requirement: LOC-1 Guessed starting place

In a fresh profile, `/space-weather` SHALL start at New York from the device time zone and
SHALL NOT show a location permission prompt.

#### Scenario: LOC-1 Open `/space-weather` in a fresh profile

- **WHEN** the tester, in a fresh profile, opens `/space-weather`
- **THEN** **Place** is "New York, United States"
- **AND** they see "Aurora chance tonight · New York" and "Guessed from your device's time
  zone…"
- **AND** no location permission prompt appears

### Requirement: LOC-2 Choose a typed place

Entering a listed city SHALL update the aurora answer and SHALL keep that place after
reload.

#### Scenario: LOC-2 Enter Reykjavík, Iceland

- **WHEN** the tester enters "Reykjavík, Iceland" and presses Enter
- **THEN** they see "Aurora chance tonight · Reykjavík", an answer, and "This is a rule of
  thumb…"
- **WHEN** the tester reloads
- **THEN** Reykjavík remains

### Requirement: LOC-3 Shared place across aurora and ISS

The saved place SHALL be shared by `/iss` and `/space-weather`, and ISS pass times SHALL
use the chosen place.

#### Scenario: LOC-3 Open `/iss` and change the place to Tokyo

- **WHEN** the tester opens `/iss` in the same profile
- **THEN** Place and "When you could see it · Reykjavík" match
- **WHEN** the tester enters "Tokyo, Japan" and presses Enter
- **THEN** the heading names Tokyo
- **AND** passes show "Tokyo time" and duration, or the panel explains why there is no
  sighting
- **WHEN** the tester opens `/space-weather`
- **THEN** it also shows Tokyo

### Requirement: LOC-4 Use my location

**Use my location** SHALL ask the browser, then show a rounded nearby place and the privacy
note.

#### Scenario: LOC-4 Allow a test location at Reykjavík

- **WHEN** on each page the tester allows a browser test location at Reykjavík, then clicks
  **Use my location**
- **THEN** they see "Near Reykjavík" in the aurora/sightings area and "From your device's
  location, rounded to about 10 km and kept on this device only."
- **AND** while waiting, the page says "Asking your browser where you are…"

### Requirement: LOC-5 Denied location, unknown place, and back to the guess

Denied location and an unknown typed place SHALL keep previous results, and **Back to the
guess** SHALL restore New York.

#### Scenario: LOC-5 Deny permission, enter zzzzzz, then Back to the guess

- **WHEN** on each page the tester denies permission and clicks **Use my location**
- **THEN** the page shows "Your browser did not share a location. That is fine: type a city
  instead…"
- **WHEN** the tester enters "zzzzzz" and presses Enter
- **THEN** the page shows "That place is not in the list…"
- **AND** previous results remain after both
- **WHEN** the tester clicks **Back to the guess**
- **THEN** New York returns

### Requirement: LOC-6 Location pages loading, empty, and saved copy

`/space-weather` and `/iss` SHALL show loading copy, empty-state copy, and the saved-copy
fallback as specified.

#### Scenario: LOC-6 Loading, no data, and saved copy

- **WHEN** the pages are **Loading**
- **THEN** they show "Checking the Sun and Earth's magnetic field…" / "Finding the space
  station…", and "Working it out…"
- **WHEN** the pages have **No data**
- **THEN** they show "Space weather data has not arrived yet." / "The space station's orbit
  has not arrived yet."
- **AND** if only Kp is missing, aurora says "No answer yet"
- **WHEN** the **Saved copy** procedure is used
- **THEN** previous content remains with "We could not reach our server just now, so this
  is the copy saved on your device. Data as of …"

### Requirement: LOC-7 Location display check

Both location pages SHALL pass the display check (D) for Place, **Use my location**, and
the aurora answer or sightings.

#### Scenario: LOC-7 (D) On both pages, check Place, Use my location, and the aurora answer or sightings

- **WHEN** the tester views `/space-weather` and `/iss` with system light mode, then dark
  mode, then at 200% browser zoom in a 1280 px window
- **THEN** both modes show black background and light text
- **AND** at 200%, Place, **Use my location**, and the aurora answer or sightings are
  reachable by vertical scrolling and the main page does not scroll sideways
- **AND** every 200% zoom expectation above is unconfirmed and should be treated as a
  proposed check until run (see Unverified / not found in
  `openspec/baseline-acceptance-checks.md`)
