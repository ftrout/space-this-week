# Earth events Specification

## Purpose

Baseline acceptance checks for the live Earth page at `/earth` on
https://spacethisweek.live (`main` `e4420a6`). The tester runs these against the live site.
Original wording: `openspec/baseline-acceptance-checks.md`. **PASS** only if all stated
results appear; otherwise **FAIL**. Use **NOT TESTED** if a precondition is unavailable.
Start in en-US, America/New_York, with WebGL; click **Skip** if a tour opens. Compare with
current `/api/…` data.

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

### Requirement: EARTH-1 Earth event filters

On `/earth?no3d`, filters SHALL show **All** and only categories present, and choosing a
filter SHALL limit the list and flat map to that category.

#### Scenario: EARTH-1 Filter events on `/earth?no3d`

- **WHEN** the tester opens `/earth?no3d`
- **THEN** filters show **All** and only categories present among Storms, Volcanoes,
  Icebergs, Fires
- **WHEN** the tester chooses each category
- **THEN** list and flat map show only that category
- **WHEN** the tester chooses **All**
- **THEN** all events return
- **AND** with Fires present, **Fires** and **All** show "Fires are listed for the United
  States only."

### Requirement: EARTH-2 Select and close an Earth event

Selecting an event SHALL show its name, description and source, and **Close details** SHALL
restore "Pick an event" and return focus to the row.

#### Scenario: EARTH-2 Select an event from the list

- **WHEN** the tester is on `/earth` and selects an event from the list
- **THEN** details show its name, description and source
- **WHEN** the tester clicks **Close details**
- **THEN** "Pick an event" returns and focus returns to the row

### Requirement: EARTH-3 Latest Earth photo

**Latest photo** SHALL show a captioned whole-Earth photo, the timeline SHALL step frames,
and selecting an event SHALL return to the globe with that event open.

#### Scenario: EARTH-3 Choose Latest photo and step frames

- **WHEN** the tester chooses **Latest photo**
- **THEN** they see a whole-Earth photo captioned "Real photo · NASA EPIC · taken …"
- **WHEN** the tester focuses **Time**, presses **Home**, then **Right Arrow**, then clicks
  **Latest**
- **THEN** the counter reads 1 of N, 2 of N, N of N (N = photos in `/api/earth/photos`)
- **WHEN** the tester selects an event
- **THEN** the globe returns with that event open

### Requirement: EARTH-4 Earth loading, empty, and saved copy

The Earth page SHALL show loading copy, empty-state copy, and the saved-copy fallback as
specified.

#### Scenario: EARTH-4 Loading, no data, and saved copy

- **WHEN** Earth is **Loading**
- **THEN** the page shows "Checking what is happening on Earth…"
- **WHEN** Earth has **No data**
- **THEN** the page shows "The list of natural events has not arrived yet."
- **AND** scene, switch, timeline and panel are hidden
- **WHEN** the **Saved copy** procedure is used
- **THEN** previous content remains with "We could not reach our server just now, so this
  is the copy saved on your device. Data as of …"

### Requirement: EARTH-5 Missing or failed Earth photo

With no photo data, **Latest photo** SHALL be disabled; with a blocked photo image, the
page SHALL say the photo could not be loaded.

#### Scenario: EARTH-5 No photo data, and a blocked photo image

- **WHEN** there is no photo data
- **THEN** **Latest photo** is disabled (accessible name adds "no photo has arrived yet")
- **WHEN** a photo image is blocked
- **THEN** the page shows "This photo could not be loaded just now. Try another frame."

### Requirement: EARTH-6 Earth display check

The Earth page SHALL pass the display check (D) for every filter, an event row, and
**Latest photo**.

#### Scenario: EARTH-6 (D) Check every filter, an event row and Latest photo

- **WHEN** the tester views `/earth` with system light mode, then dark mode, then at 200%
  browser zoom in a 1280 px window
- **THEN** both modes show black background and light text
- **AND** at 200%, every filter, an event row and **Latest photo** are reachable by
  vertical scrolling and the main page does not scroll sideways
- **AND** every 200% zoom expectation above is unconfirmed and should be treated as a
  proposed check until run (see Unverified / not found in
  `openspec/baseline-acceptance-checks.md`)
