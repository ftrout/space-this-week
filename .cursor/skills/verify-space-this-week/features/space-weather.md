# Space weather

Space weather lets a visitor see this week's eruptions leaving the Sun, read the Kp index, and get a plain aurora chance for a place, without treating that chance as a promise.

## Sub-features

- `weather-load` shows the fixture headline, 15 eruptions, a rendered Sun-to-Earth scene, and an aurora answer for New York.
- `weather-select` opens one eruption from the list, including one whose direction was not measured.
- `weather-aurora-view` switches to `Aurora tonight`, draws the zone, and lets the timeline follow Kp.
- `weather-place` types a city, remembers it on the device, rejects an unknown name, and can go back to the time-zone guess.
- `weather-locate` asks for geolocation only when `Use my location` is pressed, and rounds the saved spot to 0.1°.
- `weather-kp-table` shows the Kp chart's numbers as a table.
- `weather-tour` walks eruptions, then the globe and tonight's sky.
- `weather-2d` shows both views as 2D pictures at `/space-weather?no3d`.
- `weather-partial` still works with Kp alone or eruptions alone.

## How to get to it (user POV)

- Open `/space-weather`.
- Choose `Space weather` in the masthead (`Weather` on a narrow screen).
- Choose the `Space weather` card on `/`.

## Driving it with Playwright

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T20:00:00Z`.
- Tours are marked seen unless this journey is the tour.
- Doctor reports `"ok": true`.
- Time zone `America/New_York`, so the guessed place is New York.

- **Open the page.** Go to `/space-weather`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive space-weather`. `h1` is `The Sun launched 15 eruptions in 7 days. NASA’s model has 2 brushing past Earth, the first around Sunday. Earth’s magnetic field is calm: Kp 1 out of 9.` `#eruption-list .entry` has 15 rows. `#scene` has `data-view="sun"`.
- **Read tonight's answer.** `#aurora-eyebrow` is `Aurora chance tonight · New York`. `#aurora-title` is `Unlikely`. `#place-input` is `New York, United States`. `#place-note` says the place was guessed from the device's time zone. The footer says this is not an official forecast.
- **Switch to the aurora globe.** Choose `Aurora tonight`. `#scene` gets `data-view="aurora"`. `#clock` reads `Sat, Dec 12, 3:00 PM · Kp 1.7`.
- **Change place.** Fill `#place-input` with `Reykjavík, Iceland` and press Enter. `#aurora-title` becomes `Good chance`. Reload: the place is still Reykjavík. Choose `Back to the guess` to restore New York.
- **Open an eruption.** Choose the first eruption row. `#detail` contains `NASA’s model has this cloud missing Earth.` Close with `Close details`.
- **2D fallback.** Open `/space-weather?no3d`. `#scene-fallback svg` is a diagram from above. Switching to `Aurora tonight` draws a world map with the aurora zone.
- **Phone layout.** Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive space-weather --viewport phone`. The masthead link is named `Space weather` and shows `Weather`. Both views still switch. The page is no wider than `visualViewport.width`.
- **Proof.** Capture the Sun view, then the aurora view. The helper writes `space-weather/desktop/01-sun.png` and `space-weather/desktop/02-aurora.png`, plus `space-weather/phone/` when driven at Pixel 7.

## Gotchas

- Pin `SPACE_NOW`, not `FIXTURE_NOW`. The space-weather fixtures were recorded later on 12 December.
- The starting place is the city of the device's time zone. Nothing about the place is sent anywhere.
- Escape in `#place-input` belongs to the field. Elsewhere it ends the tour.
- 10 of the 15 fixture eruptions have a measured direction. The rest are listed and say why they are not drawn.
- Without `NASA_API_KEY`, a live `cme` refresh often gets HTTP 429. The fixture instance already has eruptions. A live empty eruption cache is a tested state: the Sun view turns off and the aurora view still works.
- Aurora wording is a rule of thumb. Never treat `Good chance` as a promise.
