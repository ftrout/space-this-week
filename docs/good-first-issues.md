# Good first issues

Ideas that are small, self-contained and useful. Each lists the files involved and what "done"
looks like. If you pick one, open an issue saying so, so two people do not do the same work.

Before starting, read [CONTRIBUTING.md](../CONTRIBUTING.md) and run `npm install && npm run dev`.

## 1. Check every reference value against its source

`src/shared/compare.ts` holds the heights, lengths, speeds and energies we compare asteroids to
(a city bus, the Eiffel Tower, the Chelyabinsk meteor and so on), each with a `source` link. The
values were entered by hand. The ones added for the Earth page (`AREA_LANDMARKS`, `JOURNEYS`,
`STORM_SCALE`, `continuingEruptions`) were opened and checked in December 2026; the asteroid
ones have not been checked one by one.

- **Do:** open each link, confirm the page really states the value we use, and fix any value or
  link that does not hold up. Prefer primary sources (the operator, NASA, a national mapping agency).
- **Done when:** every entry has been checked, the pull request lists what changed, and
  `npm test` passes.
- **Skills:** careful reading. No code experience needed beyond editing numbers.

## 2. Link straight to one asteroid

Selecting an asteroid does not change the address, so you cannot share "look at this one".

- **Do:** when an asteroid is selected, put its id in the address (`/asteroids?id=...`) with
  `history.replaceState`; on load, select that asteroid if it is in this week's data, and ignore the
  parameter quietly if it is not.
- **Files:** `src/web/asteroids/main.ts`.
- **Done when:** a Playwright test opens a link with `?id=` and sees that asteroid's details.

## 3. Add a landmark to the size comparisons

Sizes are compared with landmarks drawn to scale. More landmarks from more parts of the world make
the comparisons mean something to more people.

- **Do:** add one landmark (for example the Sydney Opera House, the Great Pyramid of Giza or the
  Tokyo Skytree) to `LANDMARKS` in `src/shared/compare.ts` with its height and a source link, and
  draw its silhouette in `src/web/asteroids/silhouettes.ts`. Silhouettes are simple SVG paths in the
  secondary ink colour.
- **Done when:** a unit test in `test/unit/compare.test.ts` shows an asteroid of the right size
  being compared with it, and the drawing looks right next to a neighbour in the list.

## 4. Remember the sort order

The list forgets how you sorted it when you reload. Units are already remembered.

- **Do:** store the sort key the same way `src/web/lib/prefs.ts` stores units, and read it on load.
- **Files:** `src/web/lib/prefs.ts`, `src/web/asteroids/main.ts`.
- **Done when:** the "units are remembered" Playwright test has a twin for sorting.

## 5. Test the time helpers in several time zones

`src/web/lib/time.ts` formats every date on the site in the visitor's time zone, and has no unit
tests of its own.

- **Do:** add `test/unit/time.test.ts` covering `formatDateTime`, `relativeTime` and
  `formatUncertainty` for a few zones (for example `Asia/Kolkata`, which is offset by a half hour,
  and a date either side of a daylight-saving change). Vitest can set the zone with
  `process.env.TZ` before the module loads.
- **Done when:** the tests pass on Windows, macOS and Linux (CI runs Linux).

## 6. Automated accessibility check

We test keyboard access by hand-written Playwright steps, but nothing checks contrast or missing
labels automatically.

- **Do:** add `@axe-core/playwright` as a dev dependency and one spec that runs it on `/` and
  `/asteroids` (including with the detail panel open), failing on serious or critical findings.
- **Done when:** the spec passes in CI, or it finds real problems and the pull request fixes them.

## 7. Record the README demo

The README shows a still screenshot where a short GIF of the guided tour should be.

- **Do:** write `scripts/record-demo.ts` that uses Playwright to open `/asteroids` at phone width
  against the fixture-seeded server (`npm run e2e:serve`), steps through the tour, and saves a
  video; document how to turn it into `docs/demo.gif` under 3 MB.
- **Done when:** the README shows the GIF and the script reproduces it.

## 8. Download the list as CSV

A table that teachers and students can open in a spreadsheet.

- **Do:** add a "Download CSV" button under the list that builds the file in the browser from the
  data already loaded (name, time in UTC, distance in km and LD, speed, size range, hazardous flag),
  with a header row that includes units and a last line crediting NASA/JPL-Caltech.
- **Files:** `src/web/asteroids/list.ts`, a small pure `toCsv` function in `src/shared/` with a unit test.
- **Done when:** the file opens cleanly in a spreadsheet and the function is tested, including a
  name that contains a comma.

## 9. Pin down two of NASA's arrival flags

The eruption list reads two yes/no fields from NASA's model results, `isEarthGB` ("glancing blow")
and `isEarthMinorImpact`. We could not find a page that defines them, so what we show rests on
their names and on how they line up with the arrival times in the data
(see `test/fixtures/FIELDS.md`).

- **Do:** find where NASA's CCMC documents these fields (or ask them), add the link to
  `FIELDS.md`, and adjust the wording in `src/shared/space-weather.ts` and
  `src/web/space-weather/detail.ts` if it turns out to be off.
- **Done when:** each flag has a cited definition, and the tests still pass.

## 10. More places for the aurora answer

The place picker offers one city per time zone (about 420), which leaves out a lot of good aurora
towns: Tromsø, Fairbanks, Yellowknife, Kiruna, Dunedin.

- **Do:** add a short hand-kept list of extra places (name, country code, latitude, longitude,
  each with a source) next to the generated one, and merge the two in `allPlaces()`.
- **Files:** `src/shared/places.ts`, `scripts/build-places.ts` (leave the generated file
  generated), `test/unit/space-story.test.ts`.
- **Done when:** the new places can be typed into the picker, the list stays sorted and free of
  duplicates, and the time-zone guess still picks the zone's own city.

## 11. Step between pictures from inside the gallery

On the picture page the arrow keys turn the 3D view, and choosing another day by keyboard means
going to the timeline or the list.

- **Do:** while the gallery has focus, make Page Up and Page Down (or `[` and `]`) move to the
  newer and the older picture, and Enter open the one in front full size. Say so in the scene's
  description for screen readers.
- **Files:** `src/web/apod/scene.ts` (keys), `src/web/apod/main.ts` (what a key does),
  `test/e2e/apod.spec.ts`.
- **Done when:** a keyboard-only visitor can walk the whole week and open a picture without leaving
  the gallery, and a browser test proves it.

## 12. How long does an explanation take to read?

The detail card gives each explanation's length in words. A reading time would be easier to
picture, but it needs a reading speed we can cite, and we could not open a source for one.

- **Do:** find a citable figure for adult silent reading speed, add it to `REFERENCE` in
  `src/shared/compare.ts` with its link, add a small pure function and a unit test, and show
  "about a minute to read" beside the word count.
- **Files:** `src/shared/compare.ts`, `test/unit/apod-story.test.ts`, `src/web/apod/detail.ts`.
- **Done when:** the number on the page traces back to a source anyone can open.

## 13. Who is on board?

The space station page says how long people have lived there, but not who is there now. We left
it out because we have no source for it that is official, current and readable by a program.

- **Do:** look for one (start with NASA's own pages and APIs). Follow the rule for every new
  source: fetch it once, save the response under `test/fixtures/`, and write the fields into
  `test/fixtures/FIELDS.md`. If nothing qualifies, say so in the issue; that is a useful answer.
- **Files:** `test/fixtures/`, `scripts/record-fixtures.ts`, `test/fixtures/FIELDS.md` first; a
  normalizer and a place on the page only once the source is agreed.
- **Done when:** `FIELDS.md` documents a source the maintainers accept, or the issue explains why
  none does.

## 14. A small compass for each pass

A pass is described in words: "Look south-west ... crosses to the north-east". A small drawing
would be quicker to read.

- **Do:** beside each pass, draw a compass circle with an arc from where the station appears to
  where it leaves, using `startAzimuthDeg` and `endAzimuthDeg` from `findPasses`. SVG, colours
  and sizes from `tokens.css` only, hidden from screen readers because the words already say it.
- **Files:** `src/web/iss/main.ts`, `src/web/styles/iss.css`, `src/web/styles/tokens.css`,
  `test/e2e/iss.spec.ts`.
- **Done when:** each listed pass shows its arc, the list still fits a phone, and a browser test
  checks that the arc is there.
