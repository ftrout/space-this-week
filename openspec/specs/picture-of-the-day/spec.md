# Picture of the day Specification

## Purpose

Baseline acceptance checks for the live picture page at `/apod` on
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

### Requirement: APOD-1 Newest picture of the day

`/apod` SHALL show the newest `/api/apod` entry and a 3D gallery of the newest seven.

#### Scenario: APOD-1 Open `/apod`

- **WHEN** the tester opens `/apod`
- **THEN** they see the newest `/api/apod` entry's title, date, picture or video still,
  credit and explanation, and a 3D gallery of the newest seven

### Requirement: APOD-2 Day control and whole week

The Day control SHALL reach the oldest of the seven, **See the whole week** SHALL show the
gallery week, and **Latest** SHALL return the newest picture.

#### Scenario: APOD-2 Focus Day, see the whole week, then Latest

- **WHEN** the tester focuses **Day** and presses **Home**
- **THEN** the oldest of the seven appears as "1 of 7"
- **WHEN** the tester clicks **See the whole week**
- **THEN** the gallery shows the whole week
- **WHEN** the tester clicks **Latest**
- **THEN** the newest picture returns

### Requirement: APOD-3 Last 30 days archive

**The last 30 days** SHALL list `/api/apod` entries, and an older entry SHALL open with the
gallery-week note.

#### Scenario: APOD-3 Open The last 30 days and choose an older entry

- **WHEN** the tester opens **The last 30 days**
- **THEN** they see the entries from `/api/apod` (30 when a full archive is available)
- **WHEN** the tester chooses one older than the newest seven
- **THEN** its title, image and explanation appear, with "Older than the gallery's week, so
  it is shown here and not in the 3D view"

### Requirement: APOD-4 Larger picture and 2D row

**View this picture larger** SHALL open and Escape SHALL close it; `/apod?no3d` SHALL show
a row of seven pictures, newest first.

#### Scenario: APOD-4 View larger, Escape, and open `/apod?no3d`

- **WHEN** on a picture the tester clicks **View this picture larger**, then presses Escape
- **THEN** the larger view opens, then closes
- **WHEN** the tester opens `/apod?no3d`
- **THEN** they see a row of seven pictures, newest first
- **AND** choosing one updates the details

### Requirement: APOD-5 Picture loading, empty, saved copy, and NASA image failure

The picture page SHALL show loading copy, empty-state copy, the saved-copy fallback, and
the NASA image-failure message as specified.

#### Scenario: APOD-5 Loading, no data, saved copy, and blocked NASA pictures

- **WHEN** the picture page is **Loading**
- **THEN** it shows "Fetching NASA's picture of the day…"
- **AND** the archive is hidden until data arrives
- **WHEN** the picture page has **No data**
- **THEN** it shows "The picture of the day has not arrived yet." and a link to NASA
- **WHEN** the **Saved copy** procedure is used
- **THEN** previous content remains with "We could not reach our server just now, so this
  is the copy saved on your device. Data as of …"
- **WHEN** the tester blocks `assets.science.nasa.gov` and reloads
- **THEN** they see "This picture could not be loaded from NASA just now.", a link "See it
  on NASA's site", and NASA's explanation remain

### Requirement: APOD-6 Picture display check

The picture page SHALL pass the display check (D) for the Day control, an archive entry,
and the larger-picture viewer.

#### Scenario: APOD-6 (D) Check the Day control, an archive entry, and the larger-picture viewer

- **WHEN** the tester views `/apod` with system light mode, then dark mode, then at 200%
  browser zoom in a 1280 px window
- **THEN** both modes show black background and light text
- **AND** at 200%, the Day control, an archive entry, and the larger-picture viewer are
  reachable by vertical scrolling and the main page does not scroll sideways
- **AND** every 200% zoom expectation above is unconfirmed and should be treated as a
  proposed check until run (see Unverified / not found in
  `openspec/baseline-acceptance-checks.md`)
