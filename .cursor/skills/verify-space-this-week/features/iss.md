# Space station

The space station page lets a visitor see where the ISS is this second, follow its path, and read estimated times it could next be seen from a chosen place.

## Sub-features

- `iss-load` shows the live headline, a rendered globe, the station in view, and the next New York sighting.
- `iss-live` keeps time with the clock: the headline and panel move on by themselves.
- `iss-timeline` looks 3 hours back and 24 hours ahead. `Now` returns to live. The headline stays about the present.
- `iss-pass` shows a pass inside the next 24 hours on the globe. Later passes are plain rows.
- `iss-place` types a city, shares the saved place with the aurora page, and can go back to the guess.
- `iss-locate` asks for geolocation only when `Use my location` is pressed, and rounds the saved spot to 0.1°.
- `iss-follow` follows the station only while live. Turning the globe stops following until `Now` or `Center on the station`.
- `iss-tour` is built from the orbit, moves the timeline, and hands over.
- `iss-2d` shows a flat map at `/iss?no3d`.

## How to get to it (user POV)

- Open `/iss`.
- Choose `ISS, the International Space Station` in the masthead.
- Choose the `Space station` card on `/`.

## Driving it with Playwright

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T20:00:00Z`.
- Tours are marked seen unless this journey is the tour.
- Doctor reports `"ok": true`.
- Time zone `America/New_York`, so the guessed place is New York.

- **Open the page.** Go to `/iss`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive iss`. `h1` is `The International Space Station is 257 mi above the Earth right now, 368 mi north of Cancun, moving at 17,200 mph.` `#clock` is `Live · 3:00 PM`. `#scene` has `data-station="in-view"` and `data-follow="on"`.
- **Read the panel.** `#station-title` is `368 mi north of Cancun`. `#sightings-title` is `Tomorrow at 6:01 AM`. `#pass-list .entry` has 3 rows. The caveat links NASA's Spot the Station and says the times are estimates.
- **Show a pass.** Choose the first `#pass-list button.entry`. `#station-title` becomes `Over New York` and `#clock` is `Sun 6:05 AM`. The headline is still the live sentence. Choose `Now` to return.
- **Change place.** Fill `#place-input` with `Tokyo, Japan` and press Enter. Sightings switch to Tokyo time. Open `/space-weather`: the aurora place is Tokyo too, because both pages share `stw.place`.
- **Turn the globe.** Focus `#scene` and press `ArrowLeft` until `data-follow` is `off`. Choose `Center on the station` to bring it back.
- **2D fallback.** Open `/iss?no3d`. `#scene-fallback svg` is a world map with night shaded. `Center on the station` is hidden.
- **Phone layout.** Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive iss --viewport phone`. The live headline, globe, and New York pass still work. The page is no wider than `visualViewport.width`.
- **Proof.** Capture the live globe, then the pass over New York. The helper writes `iss/desktop/01-live.png` and `iss/desktop/02-pass.png`, plus `iss/phone/` when driven at Pixel 7.

## Gotchas

- Pin `SPACE_NOW`. The orbit fixture was recorded on 12 December; the ISS tests use 20:00Z.
- Nothing on the page is a live signal. The browser computes position from stored orbital elements, once a second. The page says so.
- The headline is always the present. The panel follows the timeline.
- Reduced motion turns following off. The tour does not start by itself.
- Pass times are on the clocks of the chosen place, and say so when that is not the device's zone.
- A pass is listed only when the station is at least 10° up, in sunlight, and the Sun is at least 6° down, for at least 60 seconds, in the next 72 hours. Never word a pass as a promise.
- After a first live deploy the orbit can be missing for up to 3 hours. The fixture instance already has an orbit. Do not hammer CelesTrak from a verification run.
- `#scene` carries `data-follow` (`on`, `off`) and `data-station` (`in-view`, `behind`) for the harness.
