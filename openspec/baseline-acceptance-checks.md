# Space This Week: baseline acceptance checks — draft for approval

https://spacethisweek.live · `main` `e4420a6`. **PASS** only if all stated results appear; otherwise **FAIL**. Use **NOT TESTED** if a precondition is unavailable. Start in en-US, America/New_York, with WebGL; click **Skip** if a tour opens. Compare with current `/api/…` data.

**Simulated states** (local test copy preferred; otherwise browser DevTools): delay API responses for loading; block the page's API requests in a fresh window with cache disabled for **no data**; advance the browser clock past `staleAfter` for **stale**.

**Saved copy:** load the page, block its API, reload. Previous content must remain with "We could not reach our server just now, so this is the copy saved on your device. Data as of …".

**Display check** (D): view the journey's page with system light mode, then dark mode, then at 200% browser zoom in a 1280 px window. Both modes must show black background and light text. At 200%, the named controls must be reachable by vertical scrolling and the main page must not scroll sideways (see unverified note).

## 1. Home — `/`
- **HOME-1:** Open `/`. See "What's happening in space this week" and five cards: Asteroid flybys, Earth right now, Space weather, Picture of the day, Space station. Headlines match `/api/summary`; each fresh card shows "Data as of" and a date/time with time zone.
- **HOME-2:** Open `/` with stale data. Cards keep their headlines and show a boxed notice: "The latest refresh from [provider] has not come through, so these numbers may be out of date. Data as of …".
- **HOME-3:** Open each top link: Asteroids, Earth, Space weather, Picture, ISS. Each opens `/asteroids`, `/earth`, `/space-weather`, `/apod`, `/iss` respectively. Click the site name (planet icon on very narrow screens) to return to `/`. Then open each of the five cards: each opens the same corresponding section.
- **HOME-4:** **Loading:** five cards show messages including "Checking this week's flybys…" and "Finding the space station…", replaced by headlines. **No data:** each card says its data "has not arrived yet. Please check back shortly." and hides freshness. **Saved copy:** as above.
- **HOME-5 (D):** Check all five cards and the five section links.

## 2. Asteroids — `/asteroids`
- **AST-1:** Open `/asteroids`. The list starts on **Time** (earliest first). Choose **Distance**, **Size**, **Speed**: rows run closest first, largest first, fastest first; first rows are tagged "Closest this week", "Largest this week", "Fastest this week". The number of rows stays equal to `/api/asteroids`.
- **AST-2:** Select a row in the 3D view. Details show that asteroid's name, miss distance and closest approach; it is highlighted in the scene; the address gains `?id=…`.
- **AST-3:** Open `/asteroids?no3d`. See a flat distance chart, no 3D canvas. Select the same row: the same details appear, its dot turns cyan, and the address retains `no3d` and adds `id`.
- **AST-4:** Copy the AST-2 address; open it in a new private window. The same asteroid opens without an automatic tour (if still in this week's data). Click **Close details**: see "Pick an asteroid"; `id` leaves the address.
- **AST-5:** Open `/asteroids?id=not-this-week`. The list loads and details say "Pick an asteroid"; no error appears.
- **AST-6:** **Loading:** "Checking this week's flybys…". **No data:** "This week's flyby data has not arrived yet." with "Please check back shortly."; scene and list hidden. **Saved copy:** as above.
- **AST-7 (D):** Check sorting, opening a row and **Close details**.

## 3. Earth events — `/earth`
- **EARTH-1:** Open `/earth?no3d`. Filters show **All** and only categories present among Storms, Volcanoes, Icebergs, Fires. Choose each: list and flat map show only that category. Choose **All**: all events return. With Fires present, **Fires** and **All** show "Fires are listed for the United States only."
- **EARTH-2:** On `/earth`, select an event from the list. Details show its name, description and source. Click **Close details**: "Pick an event" returns and focus returns to the row.
- **EARTH-3:** Choose **Latest photo**. See a whole-Earth photo captioned "Real photo · NASA EPIC · taken …". Focus **Time**, press **Home**, then **Right Arrow**, then click **Latest**: counter reads 1 of N, 2 of N, N of N (N = photos in `/api/earth/photos`). Select an event: the globe returns with that event open.
- **EARTH-4:** **Loading:** "Checking what is happening on Earth…". **No data:** "The list of natural events has not arrived yet."; scene, switch, timeline and panel hidden. **Saved copy:** as above.
- **EARTH-5:** With no photo data, **Latest photo** is disabled (accessible name adds "no photo has arrived yet"). With a photo image blocked, see "This photo could not be loaded just now. Try another frame."
- **EARTH-6 (D):** Check every filter, an event row and **Latest photo**.

## 4. Location — `/space-weather`, `/iss`
- **LOC-1:** In a fresh profile, open `/space-weather`. **Place** is "New York, United States"; see "Aurora chance tonight · New York" and "Guessed from your device's time zone…". No location permission prompt appears.
- **LOC-2:** Enter "Reykjavík, Iceland" and press Enter. See "Aurora chance tonight · Reykjavík", an answer, and "This is a rule of thumb…". Reload: Reykjavík remains.
- **LOC-3:** Open `/iss` in the same profile: Place and "When you could see it · Reykjavík" match. Enter "Tokyo, Japan", press Enter: the heading names Tokyo. Passes show "Tokyo time" and duration, or the panel explains why there is no sighting. Open `/space-weather`: it also shows Tokyo.
- **LOC-4:** On each page, allow a browser test location at Reykjavík, then click **Use my location**. See "Near Reykjavík" in the aurora/sightings area and "From your device's location, rounded to about 10 km and kept on this device only." While waiting, the page says "Asking your browser where you are…".
- **LOC-5:** On each page, deny permission and click **Use my location**: "Your browser did not share a location. That is fine: type a city instead…". Enter "zzzzzz" and press Enter: "That place is not in the list…". Previous results remain after both. Click **Back to the guess**: New York returns.
- **LOC-6:** **Loading:** pages show "Checking the Sun and Earth's magnetic field…" / "Finding the space station…", and "Working it out…". **No data:** "Space weather data has not arrived yet." / "The space station's orbit has not arrived yet." If only Kp is missing, aurora says "No answer yet". **Saved copy:** as above.
- **LOC-7 (D):** On both pages, check Place, **Use my location**, and the aurora answer or sightings.

## 5. Picture of the day — `/apod`
- **APOD-1:** Open `/apod`. See the newest `/api/apod` entry's title, date, picture or video still, credit and explanation, and a 3D gallery of the newest seven.
- **APOD-2:** Focus **Day** and press **Home**: the oldest of the seven appears as "1 of 7". Click **See the whole week**: the gallery shows the whole week. Click **Latest**: the newest picture returns.
- **APOD-3:** Open **The last 30 days**: see the entries from `/api/apod` (30 when a full archive is available). Choose one older than the newest seven: its title, image and explanation appear, with "Older than the gallery's week, so it is shown here and not in the 3D view".
- **APOD-4:** On a picture, click **View this picture larger**; press Escape. The larger view opens, then closes. Open `/apod?no3d`: see a row of seven pictures, newest first; choosing one updates the details.
- **APOD-5:** **Loading:** "Fetching NASA's picture of the day…"; archive hidden until data arrives. **No data:** "The picture of the day has not arrived yet." and a link to NASA. **Saved copy:** as above. Block `assets.science.nasa.gov` and reload: "This picture could not be loaded from NASA just now.", a link "See it on NASA's site", and NASA's explanation remain.
- **APOD-6 (D):** Check the Day control, an archive entry, and the larger-picture viewer.

## Unverified / not found
- Live inspection used read-only HTTP (HTML, CSS, public APIs); interactions were checked in code, not run in a browser. No dedicated large-text mode exists; **every 200% zoom expectation above is unconfirmed** and should be treated as a proposed check until run.
- No light theme or theme switch; no asteroid Share/Copy button (copy the address); no on-page 3D/2D toggle (2D uses `?no3d` or lack of WebGL).
- At about 8:24 PM ET on Jan 1, 2027, live ISS data was stale: fetched 9:40 AM ET, stale after 4:10 PM ET. The rendered warning was not observed.
