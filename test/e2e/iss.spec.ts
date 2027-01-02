import { expect, test, type Page } from '@playwright/test';
import {
  expectSceneRendered,
  open,
  SPACE_NOW,
  trackErrors,
  trackOutsideRequests,
} from './helpers.ts';

// The orbit was recorded on 2026-12-12; the clock is pinned to 20:00 UTC that
// day (3 PM in New York, where the browser says it is, in US units).
const ISS_HEADLINE =
  'The International Space Station is 257 mi above the Earth right now, 368 mi north of Cancun, moving at 17,200 mph.';
const html = (page: Page) => page.locator('html');
const scene = (page: Page) => page.locator('#scene');
const passes = '#pass-list .entry';
/** Stars, globe, glow, two laps of path, the ring and the line down to the ground. */
const DRAW_CALLS = 6;
const openPage = (page: Page, path = '/iss', options: { tourSeen?: boolean } = {}) =>
  open(page, path, { now: SPACE_NOW, ...options });
const noData = { json: { ok: false, reason: 'no-data-yet' } };

test('loads with a live headline, a rendered globe, the next sighting and no console errors', async ({
  page,
}) => {
  const errors = trackErrors(page);
  const outside = trackOutsideRequests(page);
  await openPage(page);

  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await expectSceneRendered(page, DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-station', 'in-view');
  await expect(scene(page)).toHaveAttribute('data-follow', 'on');
  await expect(page.locator('.station-dot')).toBeVisible();
  await expect(page.locator('.station-dot')).toHaveAttribute('data-light', 'sun');
  await expect(html(page)).toHaveClass(/is-live/);

  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 2:40 PM EST');
  const age = page.locator('#orbit-age');
  await expect(age).toHaveAttribute('data-state', 'recent');
  await expect(age).toHaveText('Orbit measured Sat, Dec 12, 5:05 AM EST (10 hours ago).');

  // Every number has a unit and something to picture it by.
  await expect(page.locator('#station-eyebrow')).toHaveText('Right now');
  await expect(page.locator('#station-title')).toHaveText('368 mi north of Cancun');
  const stats = page.locator('#station-stats .stat');
  await expect(stats).toHaveCount(4);
  await expect(stats.nth(0)).toContainText('257 mi');
  await expect(stats.nth(0)).toContainText('26.2°N, 88.4°W');
  await expect(stats.nth(0)).toContainText('About the distance from London to Paris, straight up');
  await expect(stats.nth(1)).toContainText('17,200 mph');
  await expect(stats.nth(1)).toContainText('4.77 mi/s');
  await expect(stats.nth(1)).toContainText('New York to London in 12 minutes');
  await expect(stats.nth(2)).toContainText('92.9 min');
  await expect(stats.nth(2)).toContainText('15.5 laps of the Earth a day');
  await expect(stats.nth(3)).toContainText('Sunlight');
  await expect(stats.nth(3)).toContainText('until 3:37 PM');
  await expect(page.locator('#station-view')).toHaveText(
    'The crew can see about 1,390 mi in every direction: about 3% of the Earth at once.',
  );
  await expect(page.locator('#station-size')).toContainText(
    'The station is 358 ft from end to end, about the size of a soccer field',
  );

  // The place is guessed from the browser's time zone, with no permission prompt.
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · New York');
  await expect(page.locator('#sightings-title')).toHaveText('Tomorrow at 6:01 AM');
  await expect(page.locator('#sightings-reason')).toHaveText(
    'Look south-west. It climbs almost straight overhead (82°) and crosses to the north-east in about 7 minutes. It looks like a very bright star moving steadily across the sky, with no flashing lights.',
  );
  await expect(page.locator(passes)).toHaveCount(3);
  await expect(page.locator(passes).nth(0)).toContainText('Tomorrow at 6:01 AM');
  await expect(page.locator(passes).nth(0)).toContainText('7 min');
  await expect(page.locator(passes).nth(0)).toContainText('Up to 82° · south-west to north-east');
  await expect(page.locator(passes).nth(1)).toContainText('Monday at 5:16 AM');
  await expect(page.locator(passes).nth(1)).toContainText('comes out of Earth’s shadow');
  await expect(page.locator('#pass-note')).toContainText(
    'It also passes over 14 more times in these 3 days, in daylight or while it is in Earth’s shadow, when it cannot be seen.',
  );
  const caveat = page.locator('#sightings-caveat');
  await expect(caveat).toContainText('An estimate from the station’s latest orbit');
  await expect(caveat).toContainText('at least 10° above the horizon');
  await expect(caveat.getByRole('link', { name: 'NASA’s Spot the Station' })).toHaveAttribute(
    'href',
    'https://www.nasa.gov/spot-the-station',
  );
  await expect(page.locator('#place-input')).toHaveValue('New York, United States');
  await expect(page.locator('#place-note')).toContainText('Guessed from your device’s time zone');

  await expect(page.locator('#credits')).toContainText('CelesTrak');
  await expect(page.locator('.panel__footer')).toContainText('treat them as estimates');
  await expect(page.locator('.panel__footer')).toContainText('satellite.js');
  await expect(page.locator('#legend')).toContainText('crew’s view');
  await expect(page.locator('#legend')).toContainText('Height to scale');
  await expect(page.locator('#scene-description')).toContainText(
    'The space station is 368 mi north of Cancun, 257 mi up, in sunlight.',
  );
  await expect(page.locator('#clock')).toHaveText('Live · 3:00 PM');
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('keeps time with the clock: the headline and the panel move on by themselves', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await page.clock.setFixedTime(new Date('2026-12-12T20:10:00Z'));
  await expect(page.locator('#clock')).toHaveText('Live · 3:10 PM');
  await expect(page.locator('h1')).not.toHaveText(ISS_HEADLINE);
  await expect(page.locator('h1')).toContainText(
    /^The International Space Station is 2\d\d mi above/,
  );
  await expect(page.locator('#station-title')).not.toHaveText('368 mi north of Cancun');
  await expect(page.locator('#station-eyebrow')).toHaveText('Right now');
});

test('the timeline looks ahead, and Now comes back to the present', async ({ page }) => {
  await openPage(page);
  await expect(scene(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const scrub = page.locator('#scrub');
  await expect(scrub).toHaveAttribute('aria-valuetext', 'Live · 3:00 PM');
  await expect(page.locator('.timeline')).toHaveAttribute(
    'aria-label',
    'Timeline: from 3 hours ago to 24 hours ahead',
  );

  // Arrow keys move a minute at a time.
  await scrub.focus();
  for (let i = 0; i < 38; i++) await page.keyboard.press('ArrowRight');
  await expect(page.locator('#clock')).toHaveText('Sat 3:38 PM');
  await expect(html(page)).not.toHaveClass(/is-live/);
  await expect(scene(page)).toHaveAttribute('data-follow', 'off');
  await expect(page.locator('#station-eyebrow')).toHaveText('Sat 3:38 PM · in 38 minutes');
  // By then it has crossed into Earth's shadow.
  await expect(page.locator('#station-stats .stat').nth(3)).toContainText('Shadow');
  await expect(page.locator('.station-dot')).toHaveAttribute('data-light', 'shadow');
  // The headline is about the present whatever the timeline shows.
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);

  // Back three hours is as far as it goes.
  await page.keyboard.press('Home');
  await expect(page.locator('#clock')).toHaveText('Sat 12:00 PM');
  await page.keyboard.press('End');
  await expect(page.locator('#clock')).toHaveText('Sun 3:00 PM');

  await page.getByRole('button', { name: 'Now', exact: true }).click();
  await expect(page.locator('#clock')).toHaveText('Live · 3:00 PM');
  await expect(html(page)).toHaveClass(/is-live/);
  await expect(scene(page)).toHaveAttribute('data-follow', 'on');
  await expect(page.locator('#status')).toContainText('Back to the present');

  // Playing runs ahead; pausing leaves the page off the clock.
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'true');
  await expect(html(page)).not.toHaveClass(/is-live/);
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#clock')).not.toHaveText('Live · 3:00 PM');
});

test('a pass on the timeline can be shown on the globe; later ones are listed', async ({
  page,
}) => {
  await openPage(page);
  await expect(scene(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  // Tomorrow's pass is inside the next 24 hours; Monday's and Tuesday's are not.
  await expect(page.locator('#pass-list button.entry')).toHaveCount(1);
  await expect(page.locator('#pass-list .entry--static')).toHaveCount(2);
  await expect(page.locator('#pass-note')).toContainText(
    'Press a pass in the next 24 hours to see it on the globe.',
  );

  const first = page.locator('#pass-list button.entry');
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#clock')).toHaveText('Sun 6:05 AM');
  await expect(page.locator('#station-title')).toHaveText('Over New York');
  await expect(page.locator('#station-eyebrow')).toHaveText('Sun 6:05 AM · in 15 hours');
  await expect(page.locator('#status')).toHaveText(
    'Showing the station at its highest over New York, tomorrow at 6:05 AM. Press Now to come back to the present.',
  );
  await expect(page.locator('.station-dot')).toHaveAttribute('data-light', 'sun');
  await expect(page.locator('.scene-marker')).toBeVisible();

  await page.getByRole('button', { name: 'Now', exact: true }).click();
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#station-title')).toHaveText('368 mi north of Cancun');
});

test('the tour is built from the orbit, moves the timeline, and hands over', async ({ page }) => {
  await openPage(page, '/iss', { tourSeen: false });
  const label = page.locator('#tour-label');
  const caption = page.locator('#tour-caption');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(page.locator('#tour')).toBeVisible();
  await expect(label).toHaveText('Right now · 1 of 7');
  await expect(caption).toContainText('368 mi north of Cancun, 257 mi up');
  await expect(caption).toContainText('drawn to scale');

  await next.click();
  await expect(label).toHaveText('How fast · 2 of 7');
  await expect(caption).toContainText('17,200 mph: New York to London in 12 minutes');
  await expect(caption).toContainText('15.5 times a day');

  // Arrow keys move between stops.
  await next.press('ArrowRight');
  await expect(label).toHaveText('The next lap · 3 of 7');
  await expect(caption).toContainText('about 1,610 mi further west');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('What the crew can see · 4 of 7');
  await expect(caption).toContainText('about 1,390 mi away in every direction');
  await expect(page.locator('#clock')).toHaveText('Live · 3:00 PM');

  // Two stops look ahead: to the edge of night, then to the next pass.
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Into the shadow · 5 of 7');
  await expect(caption).toContainText(
    'At 3:37 PM it crosses into Earth’s shadow and comes out 26 minutes later',
  );
  await expect(page.locator('#clock')).toHaveText('Sat 3:37 PM');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('From New York · 6 of 7');
  await expect(caption).toContainText('from New York: tomorrow at 6:01 AM. Look south-west.');
  await expect(page.locator('#clock')).toHaveText('Sun 6:05 AM');
  await expect(page.locator('#station-title')).toHaveText('Over New York');

  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Over to you · 7 of 7');
  await expect(page.locator('#clock')).toHaveText('Live · 3:00 PM');
  await page.getByRole('button', { name: 'Explore' }).click();
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Replay the tour' })).toBeVisible();

  // It does not come back on the next visit.
  await page.reload();
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await expect(page.locator('#tour')).toBeHidden();
});

test('does not start the tour or follow the station when reduced motion is requested', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPage(page, '/iss', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await expectSceneRendered(page, DRAW_CALLS);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Take the tour' })).toBeVisible();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
  // The globe does not turn by itself; a button brings the station back to the middle.
  await expect(scene(page)).toHaveAttribute('data-follow', 'off');
  await page.getByRole('button', { name: 'Center on the station' }).click();
  await expect(page.locator('#status')).toHaveText('The space station is 368 mi north of Cancun.');
  await expect(scene(page)).toHaveAttribute('data-station', 'in-view');
});

test('the place can be typed, is remembered on the device, and can go back to the guess', async ({
  page,
}) => {
  await openPage(page);
  const input = page.locator('#place-input');
  const title = page.locator('#sightings-title');
  await input.fill('Tokyo, Japan');
  await input.press('Enter');
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · Tokyo');
  // Times are on the clocks of the place itself, and say so.
  await expect(title).toHaveText('Today at 6:05 AM, Tokyo time');
  await expect(title).toHaveAttribute('data-level', 'soon');
  await expect(page.locator(passes)).toHaveCount(4);
  await expect(page.locator('#status')).toHaveText(
    'Place set to Tokyo. Next time you could see the station: Today at 6:05 AM, Tokyo time.',
  );
  await expect(page.locator('#place-note')).toContainText('remembered on this device only');
  await expect(page.locator('#legend')).toContainText('Tokyo');

  await page.reload();
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · Tokyo');
  await expect(input).toHaveValue('Tokyo, Japan');

  // A week with passes only in daylight or in shadow says so instead of listing nothing.
  await input.fill('sydney');
  await input.press('Enter');
  await expect(title).toHaveText('Not in the next 3 days');
  await expect(title).toHaveAttribute('data-level', 'none');
  await expect(page.locator('#sightings-reason')).toHaveText(
    'The station passes over Sydney 12 times in the next 3 days, but 6 in daylight and 6 while it is in Earth’s shadow, when it cannot be seen. That changes from week to week.',
  );
  await expect(page.locator('#pass-list')).toBeHidden();

  // Too far north for the station ever to climb high.
  await input.fill('Reykjavik');
  await input.press('Enter');
  await expect(title).toHaveText('Too far north to see it well');
  await expect(page.locator('#sightings-reason')).toContainText(
    'never climbs more than about 10° above the horizon',
  );

  // A name that is not in the list changes nothing and says why.
  await input.fill('Atlantis');
  await input.press('Enter');
  await expect(page.locator('#place-note')).toContainText('not in the list');
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · Reykjavík');

  // Typing without accents works.
  await input.fill('sao paulo');
  await input.press('Enter');
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · São Paulo');

  await page.getByRole('button', { name: 'Back to the guess' }).click();
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · New York');
  await expect(title).toHaveText('Tomorrow at 6:01 AM');
  await expect(page.locator('#place-note')).toContainText('Guessed from your device’s time zone');
});

test('the place is shared with the aurora page', async ({ page }) => {
  await openPage(page);
  await page.locator('#place-input').fill('Tokyo, Japan');
  await page.locator('#place-input').press('Enter');
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · Tokyo');
  await page.goto('/space-weather');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · Tokyo');
});

test('a tap on the globe moves the place there', async ({ page }) => {
  await openPage(page);
  await expect(scene(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  const dot = page.locator('.station-dot');
  await expect(dot).toBeVisible();
  const box = (await dot.boundingBox())!;
  // A little below the station on the globe: the Gulf of Mexico.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 30);
  await expect(page.locator('#sightings-eyebrow')).not.toHaveText(
    'When you could see it · New York',
  );
  await expect(page.locator('#status')).toContainText('Place set to');
  await expect(page.locator('#place-note')).toContainText('remembered on this device only');
  const saved = JSON.parse((await page.evaluate(() => localStorage.getItem('stw.place')))!) as {
    lat: number;
    lon: number;
  };
  // Rounded to a tenth of a degree before it is kept.
  expect(Math.round(saved.lat * 10)).toBeCloseTo(saved.lat * 10, 6);
  expect(saved.lat).toBeGreaterThan(10);
  expect(saved.lat).toBeLessThan(30);
});

test('asks the browser for a location only when the button is pressed', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  // An address-level position in Chicago that must not be kept as one.
  await context.setGeolocation({ latitude: 41.88142, longitude: -87.62944 });
  await openPage(page);
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · New York');

  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('#sightings-eyebrow')).toHaveText(
    'When you could see it · Near Chicago',
  );
  await expect(page.locator('#place-note')).toContainText('rounded to about 10 km');
  const saved = await page.evaluate(() => localStorage.getItem('stw.place'));
  expect(JSON.parse(saved!)).toEqual({
    lat: 41.9,
    lon: -87.6,
    name: 'Near Chicago',
    origin: 'device',
  });
});

test('says so plainly when the browser will not share a location', async ({ page, context }) => {
  await context.clearPermissions();
  await openPage(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('#place-note')).toContainText('did not share a location');
  await expect(page.locator('#sightings-eyebrow')).toHaveText('When you could see it · New York');
});

test('keyboard: turn the globe, and it stops following the station', async ({ page }) => {
  await openPage(page);
  await expect(scene(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(scene(page)).toHaveAttribute('data-follow', 'on');
  await scene(page).focus();
  for (let i = 0; i < 26; i++) await page.keyboard.press('ArrowLeft');
  await expect(scene(page)).toHaveAttribute('data-follow', 'off');
  // Half a turn away, the station is behind the Earth and is not drawn through it.
  await expect(scene(page)).toHaveAttribute('data-station', 'behind');
  await expect(page.locator('.station-dot')).toBeHidden();

  await page.getByRole('button', { name: 'Center on the station' }).click();
  await expect(scene(page)).toHaveAttribute('data-station', 'in-view');
  await expect(scene(page)).toHaveAttribute('data-follow', 'on');
});

test('units switch between miles and km and are remembered', async ({ page }) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await page.getByText('km', { exact: true }).click();
  const metric =
    'The International Space Station is 414 km above the Earth right now, 593 km north of Cancun, moving at 27,600 km/h.';
  await expect(page.locator('h1')).toHaveText(metric);
  await expect(page.locator('#station-stats .stat').nth(1)).toContainText('7.67 km/s');
  await expect(page.locator('#station-size')).toContainText('109 m from end to end');
  await page.reload();
  await expect(page.locator('h1')).toHaveText(metric);
});

test('explains its jargon where it appears', async ({ page }) => {
  await openPage(page);
  await page.getByText('Where do these positions come from?').click();
  await expect(page.locator('#orbit-explain')).toContainText('nothing here is a live signal');
  await page.getByText('Why can it only be seen near dawn and dusk?').click();
  await expect(page.locator('#sightings-explain')).toContainText('sunlight bouncing off it');
  await page.getByText('What is real in this view').click();
  await expect(page.locator('#glossary')).toContainText('drawn as a dot far larger than life');
});

test('the flat map ends on the latest time even when it is moved while the map loads', async ({
  page,
}) => {
  // Hold back the land outlines, so the first drawing is still under way.
  await page.route('**/assets/flat-land-*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });
  await openPage(page, '/iss?no3d');
  const title = page.locator('#station-title');
  await expect(title).not.toBeEmpty();
  const before = await title.textContent();
  await page.locator('#scrub').press('End');
  await expect(title).not.toHaveText(before!);
  const where = (await title.textContent())!;
  await expect(page.locator('#scene-fallback svg')).toHaveAttribute(
    'aria-label',
    new RegExp(`The space station is ${where.charAt(0).toLowerCase()}${where.slice(1)}, `),
  );
});

test('shows a flat map with the same things on it without WebGL', async ({ page }) => {
  const errors = trackErrors(page);
  await openPage(page, '/iss?no3d');
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await expect(html(page)).toHaveClass(/no-webgl/);
  await expect(page.locator('#scene canvas')).toHaveCount(0);
  const picture = page.locator('#scene-fallback svg');
  await expect(picture).toHaveAttribute(
    'aria-label',
    /World map with night shaded\. The space station is 368 mi north of Cancun, in sunlight\./,
  );
  await expect(page.locator('#scene-fallback')).toContainText('3D globe is not available');
  await expect(page.locator('.issmap__track')).toHaveCount(2);
  await expect(page.locator('.issmap__night')).toHaveCount(1);
  await expect(page.locator('.issmap__place')).toHaveCount(1);
  await expect(page.locator('.issmap__station')).toHaveAttribute('data-light', 'sun');
  await expect(page.getByRole('button', { name: 'Center on the station' })).toBeHidden();
  await expect(page.locator('#place-note')).not.toContainText('tap the globe');
  await expect(page.locator('#pass-note')).toContainText('to see it on the map');

  // The map follows the timeline too.
  await page.locator('#pass-list button.entry').click();
  await expect(picture).toHaveAttribute('aria-label', /The space station is over New York/);
  await expect(page.locator('.timeline')).toBeVisible();
  expect(errors).toEqual([]);
});

const ISS_FETCHED = 'Data as of Sat, Dec 12, 2:40 PM EST';
const ISS_STALE =
  'The latest refresh from CelesTrak has not come through, so these numbers may be out of date.';

async function expectIssContent(page: Page): Promise<void> {
  await expect(page.locator('h1')).toContainText('The International Space Station is');
  await expect(page.locator('#station-stats')).toBeVisible();
  await expect(page.locator('#sightings-title')).not.toHaveText('Working it out…');
}

async function expectPhoneFits(page: Page): Promise<void> {
  const extra = await page.evaluate(() => {
    const screen = window.visualViewport?.width ?? window.innerWidth;
    return document.documentElement.scrollWidth - screen;
  });
  expect(extra).toBeLessThanOrEqual(0);
}

test('calls out stale data, and an orbit that is getting old', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'phone') {
    await page.setViewportSize({ width: 375, height: 667 });
  }

  // 16 hours 20 minutes after the last successful refresh: still inside the 24-hour window.
  await open(page, '/iss', { now: '2026-12-13T12:00:00Z' });
  await expectIssContent(page);
  const freshness = page.locator('#freshness');
  await expect(freshness).toBeVisible();
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toHaveText(ISS_FETCHED + '.');
  await expect(freshness).not.toHaveClass(/freshness--stale/);
  await expect(page.locator('#orbit-age')).toHaveAttribute('data-state', 'recent');

  // Through 24 hours the refresh warning stays off.
  for (const now of ['2026-12-13T07:40:00Z', '2026-12-13T19:40:00Z']) {
    await open(page, '/iss', { now });
    await expectIssContent(page);
    await expect(freshness).toBeVisible();
    await expect(freshness).toHaveAttribute('data-state', 'fresh');
    await expect(freshness).toHaveText(ISS_FETCHED + '.');
    await expect(freshness).not.toHaveClass(/freshness--stale/);
  }

  // After 24 hours the warning appears and the cached orbit is still shown.
  for (const now of ['2026-12-13T19:40:01Z', '2026-12-13T20:40:00Z']) {
    await open(page, '/iss', { now });
    await expectIssContent(page);
    await expect(freshness).toHaveAttribute('data-state', 'stale');
    await expect(freshness).toContainText(ISS_STALE);
    await expect(freshness).toContainText(ISS_FETCHED);
    await expect(freshness).toBeInViewport();
    if (testInfo.project.name === 'phone') await expectPhoneFits(page);
  }

  // The orbit itself is still trusted at 72 hours, and called old at 73.
  await open(page, '/iss', { now: '2026-12-15T10:05:20.064Z' });
  await expect(page.locator('#orbit-age')).toHaveAttribute('data-state', 'recent');
  await open(page, '/iss', { now: '2026-12-15T11:05:20.064Z' });
  await expect(page.locator('#orbit-age')).toHaveAttribute('data-state', 'old');
  await expect(page.locator('#orbit-age')).toContainText(
    'so positions and times here may be off by more than usual.',
  );

  // Four days on, the orbit itself is too old to trust to the minute.
  await open(page, '/iss', { now: '2026-12-16T12:00:00Z' });
  const age = page.locator('#orbit-age');
  await expect(age).toHaveAttribute('data-state', 'old');
  await expect(age).toContainText(
    'This orbit was measured 4 days ago, so positions and times here may be off by more than usual.',
  );
  await expect(page.locator('h1')).toContainText('The International Space Station is');
});

test('falls back to the copy saved on this device when the API is unreachable', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);

  await page.route('**/api/iss', (route) => route.abort());
  await page.reload();
  await expect(page.locator('h1')).toHaveText(ISS_HEADLINE);
  await expect(page.locator('#freshness')).toHaveAttribute('data-state', 'device');
  await expect(page.locator('#freshness')).toContainText(
    'We could not reach our server just now, so this is the copy saved on your device.',
  );
  await expect(page.locator('#freshness')).toContainText('Data as of');
  await expect(page.locator('#sightings-title')).toHaveText('Tomorrow at 6:01 AM');
});

test('never shows a blank page or a raw error when there is no data at all', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/iss', (route) => route.fulfill(noData));
  await openPage(page);
  await expect(page.locator('h1')).toHaveText('The space station’s orbit has not arrived yet.');
  await expect(page.locator('#timezone-note')).toContainText('check back shortly');
  await expect(page.locator('.panel')).toBeHidden();
  await expect(page.locator('.timeline')).toBeHidden();
  expect(errors).toEqual([]);
});
