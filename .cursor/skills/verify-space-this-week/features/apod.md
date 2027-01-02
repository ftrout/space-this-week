# Picture of the day

Picture of the day lets a visitor walk the newest seven NASA pictures as a 3D gallery, read each explanation, open an older day from the 30-day list, and play a video only when asked.

## Sub-features

- `apod-load` shows the fixture headline, a rendered gallery, today's picture, and 30 archive rows.
- `apod-select` brings a picture close, then opens the full-size viewer on a second tap.
- `apod-archive` opens an older day from the list, including a day that is not in the 3D gallery.
- `apod-timeline` walks the week and returns with `Latest`. `See the whole week` steps back to the fan.
- `apod-gallery-keys` walks the week from the focused gallery with Page Up / `[` and Page Down / `]`, and opens the picture in front with Enter. Arrow keys still turn the view.
- `apod-video` shows a still frame; the video file is requested only after `Play video`.
- `apod-missing` keeps NASA's words and a link when a picture fails to load.
- `apod-tour` walks picture to picture and hands over.
- `apod-2d` shows the week as a row of pictures at `/apod?no3d`.

## How to get to it (user POV)

- Open `/apod`.
- Choose `Picture of the day` in the masthead (`Picture` on a narrow screen).
- Choose the `Picture of the day` card on `/`.

## Driving it with Playwright

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T20:00:00Z`.
- Tours are marked seen unless this journey is the tour.
- NASA's picture host is stubbed, unless picture loading is the change under test.
- Doctor reports `"ok": true`.

- **Open the page.** Go to `/apod`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive apod`. `h1` is `NASA’s latest astronomy picture is “Phaethon's Brood”. The past 7 days brought 5 pictures and 2 videos.` `#archive-list .entry` has 30 rows. `#detail-name` is `Phaethon's Brood`.
- **Wait for the gallery.** `#scene` gets `data-ready="true"`, `data-pictures="7"`, and `data-failed="0"` when the stub answers. `#archive` and `#panel-footer` are visible only after the picture card is drawn.
- **Open an older day.** Choose the archive row `Asteroids Didymos and Dimorphos After Impact`. `#detail-name` is that title. The eyebrow is `Picture for Tue, Dec 1`.
- **Open the viewer.** Choose `View this picture larger`. `#viewer` is visible. Escape closes it and focus returns.
- **Walk the week.** Focus the slider named `Day` and press `Home`. `#clock` is `Sun, Dec 6 · 1 of 7` and the title is `Parker: Sounds of the Solar Wind`. Choose `Latest` to return.
- **Walk the week from the gallery.** Focus `#scene`. Press `PageDown` or `]`. `#detail-name` is `Galaxies in the Furnace` and `#clock` is `Fri, Dec 11 · 6 of 7`. `#scene` stays focused. `PageUp` or `[` returns to a newer picture. `Enter` opens `#viewer` for the picture in front. Escape closes it and focus returns to the gallery. Arrow keys still turn the view and do not change the picture. `#scene-description` names these keys.
- **Video day.** Choose `Gaia Discovers Thousands of Potential Exoplanets`. The panel shows a still and `Play video`. No `<video>` exists until play is pressed. Never autoplay.
- **2D fallback.** Open `/apod?no3d`. `.strip__item` has 7 pictures. Choosing one updates the panel.
- **Phone layout.** Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive apod --viewport phone`. The masthead link is named `Picture of the day` and shows `Picture`. Every section link is reachable from the top of the page. The page is no wider than `visualViewport.width`.
- **Proof.** Capture the gallery with today's picture, then the older archive day. The helper writes `apod/desktop/01-gallery.png` and `apod/desktop/02-archive.png`, plus `apod/phone/` when driven at Pixel 7. For gallery keys, capture the gallery before stepping, after stepping, and the picture opened full size, on desktop and phone widths.

## Gotchas

- Pin `SPACE_NOW`. The picture feed was recorded with the space-weather data.
- Dates on this page are NASA's calendar days in UTC. Only "posted at" is local time.
- Feed HTML never becomes markup. Explanations are text and web links built with DOM calls.
- Every fixture explanation's "Tomorrow's picture" teaser is cut. The panel must not contain `Tomorrow`.
- Pictures load from `assets.science.nasa.gov`. Smoke tests and the helper stub that host. A live load is allowed in production and is the owner's choice.
- A failed picture is never a hole: the frame says `not loaded`, and the panel still shows NASA's description.
- `#archive` starts `hidden`. Waiting on the list before the picture card is drawn looks like a missing archive.
