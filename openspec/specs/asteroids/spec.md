# Asteroids Specification

## Purpose

Baseline acceptance checks for the live asteroid page at `/asteroids` on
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

### Requirement: AST-1 Asteroid list sorting

The asteroid list SHALL start on **Time** and re-sort by Distance, Size, and Speed, with
the matching "this week" tag on the first row, and the row count SHALL stay equal to
`/api/asteroids`.

#### Scenario: AST-1 Open `/asteroids` and change sort

- **WHEN** the tester opens `/asteroids`
- **THEN** the list starts on **Time** (earliest first)
- **WHEN** the tester chooses **Distance**, **Size**, **Speed**
- **THEN** rows run closest first, largest first, fastest first
- **AND** first rows are tagged "Closest this week", "Largest this week", "Fastest this
  week"
- **AND** the number of rows stays equal to `/api/asteroids`

### Requirement: AST-2 Select an asteroid in the 3D view

Selecting a row in the 3D view SHALL show that asteroid's details, highlight it, and put
`?id=…` in the address.

#### Scenario: AST-2 Select a row in the 3D view

- **WHEN** the tester selects a row in the 3D view
- **THEN** details show that asteroid's name, miss distance and closest approach
- **AND** it is highlighted in the scene
- **AND** the address gains `?id=…`

### Requirement: AST-3 Asteroid 2D view

`/asteroids?no3d` SHALL show a flat distance chart with no 3D canvas, and selecting a row
SHALL keep `no3d` and add `id`.

#### Scenario: AST-3 Open `/asteroids?no3d` and select a row

- **WHEN** the tester opens `/asteroids?no3d`
- **THEN** they see a flat distance chart, no 3D canvas
- **WHEN** the tester selects the same row
- **THEN** the same details appear, its dot turns cyan, and the address retains `no3d` and
  adds `id`

### Requirement: AST-4 Shared asteroid address

A copied AST-2 address SHALL reopen the same asteroid without an automatic tour when it is
still in this week's data, and **Close details** SHALL clear the selection.

#### Scenario: AST-4 Open the AST-2 address in a new private window

- **WHEN** the tester copies the AST-2 address and opens it in a new private window
- **THEN** the same asteroid opens without an automatic tour (if still in this week's data)
- **WHEN** the tester clicks **Close details**
- **THEN** they see "Pick an asteroid"
- **AND** `id` leaves the address

### Requirement: AST-5 Unknown asteroid id

An unknown `id` SHALL leave the list loaded, show "Pick an asteroid", and show no error.

#### Scenario: AST-5 Open `/asteroids?id=not-this-week`

- **WHEN** the tester opens `/asteroids?id=not-this-week`
- **THEN** the list loads and details say "Pick an asteroid"
- **AND** no error appears

### Requirement: AST-6 Asteroid loading, empty, and saved copy

The asteroid page SHALL show loading copy, empty-state copy, and the saved-copy fallback as
specified.

#### Scenario: AST-6 Loading, no data, and saved copy

- **WHEN** asteroids are **Loading**
- **THEN** the page shows "Checking this week's flybys…"
- **WHEN** asteroids have **No data**
- **THEN** the page shows "This week's flyby data has not arrived yet." with "Please check
  back shortly."
- **AND** scene and list are hidden
- **WHEN** the **Saved copy** procedure is used
- **THEN** previous content remains with "We could not reach our server just now, so this
  is the copy saved on your device. Data as of …"

### Requirement: AST-7 Asteroid display check

The asteroid page SHALL pass the display check (D) for sorting, opening a row, and **Close
details**.

#### Scenario: AST-7 (D) Check sorting, opening a row and Close details

- **WHEN** the tester views `/asteroids` with system light mode, then dark mode, then at
  200% browser zoom in a 1280 px window
- **THEN** both modes show black background and light text
- **AND** at 200%, sorting, opening a row and **Close details** are reachable by vertical
  scrolling and the main page does not scroll sideways
- **AND** every 200% zoom expectation above is unconfirmed and should be treated as a
  proposed check until run (see Unverified / not found in
  `openspec/baseline-acceptance-checks.md`)
