# Home

Home shows this week's headline for each shipped feature, a live asteroid scene behind the cards, and a path into every other page.

## Sub-features

- `home-headlines` shows a real headline and "Data as of …" on each of the five cards.
- `home-open-feature` opens a feature page from its card or from the masthead.
- `home-device-copy` keeps the last headlines when `/api/summary` is unreachable and says the copy is from the device.
- `home-empty` explains itself when no data has arrived yet, without a blank screen.
- `home-phone` keeps the five masthead links on one line and the page no wider than the screen.

## How to get to it (user POV)

- Open `/`.
- Choose `Space This Week, home` in the masthead from any feature page.
- Choose `See what's happening this week` on the 404 page.

## Driving it with the harness

Preconditions:

- The verification instance is healthy at `http://127.0.0.1:8789`.
- The clock is pinned to `2026-12-12T09:00:00Z`.
- Doctor reports `"ok": true`.

- **Open home.** Go to `/`. Run `node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive home`. `#card-asteroids [data-headline]` matches the fixture asteroid headline, and `#scene` reaches `data-ready="true"`.
- **Read the other cards.** The Earth card `#card-earth` carries the fixture Earth headline. `#card-space-weather` names 15 eruptions and does not name a weekday. `#card-apod` names Phaethon's Brood. `#card-iss` says the station circles once every 93 minutes.
- **Open asteroids from the card.** Choose the asteroid card. The helper clicks `#card-asteroids`. The address is `/asteroids` and `h1` is the same asteroid headline.
- **Open a section from the masthead.** Choose `Earth` in the `Sections` navigation. Playwright: `page.getByRole('link', { name: 'Earth', exact: true }).click()`. The address is `/earth`.
- **Proof.** Capture home with the five headlines, then the asteroids page after the card click. The helper writes `home/01-headlines.png` and `home/02-asteroids.png` under the evidence directory.

## Gotchas

- The home space-weather headline is written by the Worker and says "in the next few days". The space-weather page itself names a weekday in the browser. Do not expect those two strings to match.
- Home loads nothing from NASA's picture server. Only `/apod` does.
- A phone widens its layout to fit a page that spills. Compare overflow with `visualViewport.width`, not `innerWidth`.
- Freshness on the asteroid and Earth cards reads `Data as of Sat, Dec 12, 3:10 AM EST` at `FIXTURE_NOW`. Space weather, picture, and ISS cards read `2:40 PM EST` because those fixtures were recorded later.
