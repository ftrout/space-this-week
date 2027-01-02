# Earth

Earth lets a visitor see open storms, volcanoes, icebergs, and fires on a globe with real day and night, filter the list, and switch to the latest whole-Earth photo.

## Sub-features

- `earth-load` shows the fixture headline, 42 events, a rendered globe, and fresh data.
- `earth-select` opens one event from the list and returns focus on close.
- `earth-filter` filters by kind and says fires are listed for the United States only.
- `earth-photo` switches to `Latest photo`, steps frames, and returns to the globe when an event is chosen.
- `earth-timeline` replays the last 30 days of a selected storm.
- `earth-units` switches miles and km and remembers the choice.
- `earth-tour` visits real events and the photograph, then hands over.
- `earth-2d` shows the same events on a flat map at `/earth?no3d`. The photo view still works.

## How to get to it (user POV)

- Open `/earth`.
- Choose `Earth` in the masthead.
- Choose the `Earth right now` card on `/`.

## Driving it with Playwright

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T09:00:00Z`.
- Tours are marked seen unless this journey is the tour.
- Doctor reports `"ok": true`. Photos are in the seeded cache.

- **Open the page.** Go to `/earth`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive earth`. `h1` is `NASA is tracking 42 natural events on Earth right now: 2 severe storms, 4 active volcanoes, 11 large icebergs and 25 fires in the US.` `#event-list .entry` has 42 rows.
- **Wait for the globe.** `#scene` gets `data-ready="true"`. Draw calls are at least 4. `#legend` mentions `planned burn` and `daytime now`. The footer says the events are not warnings.
- **Open a storm.** Choose `Tropical Cyclone Bertrand`. `#detail-name` is `Tropical Cyclone Bertrand`. The first stat contains `144 mph` and `Category 4 of 5`.
- **Filter fires.** Choose the `Fires` radio. 25 rows remain, 18 of them titled `Planned burn, …`. `#list-note` says `Fires are listed for the United States only.`
- **Open the latest photo.** Choose `Latest photo`. `html` gets class `view-photo`. `#photo-img` loads from `/api/earth/photo/epic_1b_….jpg`. The caption is `Real photo · NASA EPIC · taken about 35 hours ago`.
- **Return to the globe.** Choose an event such as `Iceberg A81`. The photo view closes and `#detail-name` is `Iceberg A81`.
- **2D fallback.** Open `/earth?no3d`. There is no canvas. `#scene-fallback .flatmap__mark` has 42 marks. The globe timeline is hidden until the photo view.
- **Phone layout.** Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive earth --viewport phone`. The globe, storm card, and latest photo still work. The page is no wider than `visualViewport.width`.
- **Proof.** Capture the globe, the open storm, and the photo view. The helper writes `earth/desktop/01-globe.png`, `earth/desktop/02-storm.png`, and `earth/desktop/03-photo.png`, plus `earth/phone/` when driven at Pixel 7.

## Gotchas

- Day and night follow the Sun now. They do not follow the timeline. The legend says so.
- Photo age is given in hours under two days. Do not assert "yesterday".
- Fires are titled by place. Planned burns are always labelled. EONET's fire source is US only.
- On a wide screen the globe is fitted below the headline. `#scene[data-globe-top]` is where it begins.
- three.js sets `display` on the canvas, so the photo view hides it with `visibility`.
- If photos never arrived, the `Latest photo` radio is disabled and named `Latest photo (no photo has arrived yet)`.
