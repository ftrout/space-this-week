import { expect, test, type Page } from '@playwright/test';
import {
  expectSceneRendered,
  open,
  SPACE_HEADLINE,
  SPACE_NOW,
  trackErrors,
  trackOutsideRequests,
} from './helpers.ts';

const rows = '#eruption-list .entry';
const html = (page: Page) => page.locator('html');
const scene = (page: Page) => page.locator('#scene');
/** The Sun view draws the stars, Sun, Earth, glow, orbits and the shells in flight. */
const SUN_DRAW_CALLS = 6;
const openPage = (page: Page, path = '/space-weather', options: { tourSeen?: boolean } = {}) =>
  open(page, path, { now: SPACE_NOW, ...options });
const noData = { json: { ok: false, reason: 'no-data-yet' } };

test('loads with a real headline, a rendered scene, an aurora answer and no console errors', async ({
  page,
}) => {
  const errors = trackErrors(page);
  const outside = trackOutsideRequests(page);
  await openPage(page);

  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);
  await expect(page.locator(rows)).toHaveCount(15);
  await expectSceneRendered(page, SUN_DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-view', 'sun');

  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 2:40 PM EST');
  await expect(page.locator('#kp-freshness')).toHaveAttribute('data-state', 'fresh');
  await expect(page.locator('#eruptions-freshness')).toHaveAttribute('data-state', 'fresh');

  // The place is guessed from the browser's time zone, with no permission prompt.
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · New York');
  await expect(page.locator('#aurora-title')).toHaveText('Unlikely');
  await expect(page.locator('#aurora-reason')).toHaveText(
    'The highest Kp expected in tonight’s dark hours is 2.7, from 4 AM to 7 AM. From New York you would need about Kp 7 or more.',
  );
  await expect(page.locator('#aurora-facts')).toContainText('Magnetic latitude 48.5° N');
  await expect(page.locator('#aurora-facts')).toContainText('Possible from Kp 7');
  await expect(page.locator('#aurora-caveat')).toContainText('clouds, moonlight or city lights');
  await expect(page.locator('#place-input')).toHaveValue('New York, United States');
  await expect(page.locator('#place-note')).toContainText('Guessed from your device’s time zone');

  await expect(page.locator('#kp-now')).toContainText('Earth’s magnetic field is calm');
  await expect(page.locator('#kp-now .kp__value')).toHaveText('1');

  const credits = page.locator('#credits');
  await expect(credits).toContainText('NOAA Space Weather Prediction Center');
  await expect(credits).toContainText('NASA Community Coordinated Modeling Center');
  await expect(page.locator('.panel__footer')).toContainText('not an official forecast');
  await expect(page.locator('#legend')).toContainText('expected at Earth');
  await expect(page.locator('#legend')).toContainText('larger than life');
  await expect(page.locator('#scene-description')).toContainText(
    '10 of this week’s 15 eruptions are drawn',
  );
  expect(errors).toEqual([]);
  // The browser talks to our Worker only: no upstream API, no third party.
  expect(outside).toEqual([]);
});

test('the tour visits real eruptions, then the globe and tonight’s sky, and hands over', async ({
  page,
}) => {
  await openPage(page, '/space-weather', { tourSeen: false });
  const label = page.locator('#tour-label');
  const caption = page.locator('#tour-caption');
  const next = page.getByRole('button', { name: 'Next' });
  await expect(page.locator('#tour')).toBeVisible();
  await expect(label).toHaveText('This week on the Sun · 1 of 7');
  await expect(caption).toContainText('15 clouds of hot gas');

  await next.click();
  await expect(label).toHaveText('Fastest this week · 2 of 7');
  await expect(caption).toContainText('The fastest left on Dec 5 at 2,090,000 mph');
  await expect(caption).toContainText('New York to London in 6 seconds');
  await expect(page.locator('#detail-name')).toHaveText('Sat, Dec 5, 9:36 AM');
  await expect(page.locator('#clock')).toContainText('Sun, Dec 6');

  // Arrow keys move between stops.
  await next.press('ArrowRight');
  await expect(label).toHaveText('Heading our way · 3 of 7');
  await expect(caption).toContainText('around Sunday, 3 days after it left the Sun');
  await expect(page.locator('#clock')).toHaveText('Sun, Dec 13, 11:00 AM');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Not aimed at us · 4 of 7');
  await expect(caption).toContainText('reaching Mars instead on Dec 17');

  // The tour changes view by itself.
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Earth right now · 5 of 7');
  await expect(caption).toContainText('Kp 1 on a scale of 0 to 9');
  await expect(html(page)).toHaveClass(/view-aurora/);
  await expect(page.getByRole('radio', { name: 'Aurora tonight' })).toBeChecked();
  await expect(scene(page)).toHaveAttribute('data-view', 'aurora');
  await expect(page.locator('#detail')).toBeEmpty();

  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Aurora tonight · New York · 6 of 7');
  await expect(caption).toContainText('Unlikely.');
  await expect(page.locator('#clock')).toHaveText('Sun, Dec 13, 4:00 AM · Kp 2.7');

  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Your turn · 7 of 7');
  await page.getByRole('button', { name: 'Explore' }).click();
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Replay the tour' })).toBeVisible();

  // It does not come back on the next visit.
  await page.reload();
  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);
  await expect(page.locator('#tour')).toBeHidden();
});

test('Escape in the place field is the field’s own; elsewhere it ends the tour', async ({
  page,
}) => {
  await openPage(page, '/space-weather', { tourSeen: false });
  const tour = page.locator('#tour');
  await expect(tour).toBeVisible();
  await page.locator('#place-input').focus();
  await page.keyboard.press('Escape');
  await expect(tour).toBeVisible();
  await page.locator('#scene').focus();
  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();
});

test('does not start the tour or any motion when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPage(page, '/space-weather', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);
  await expectSceneRendered(page, SUN_DRAW_CALLS);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Take the tour' })).toBeVisible();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
});

test('switches to the globe, shows the aurora zone, and the timeline follows the Kp index', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await openPage(page);
  await expectSceneRendered(page, SUN_DRAW_CALLS);

  await page.getByText('Aurora tonight', { exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-view', 'aurora');
  await expect(scene(page)).toHaveAttribute('aria-label', /globe showing the aurora zone/);
  await expect(page.locator('#legend')).toContainText('Band: aurora zone at Kp 1.7, forecast');
  await expect(page.locator('#legend')).toContainText('Day and night follow the timeline');
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 3:00 PM · Kp 1.7');
  await expect(page.locator('.scene-label--select:visible')).toHaveText(['New York']);
  // The globe is not a black rectangle.
  const png = await page.locator('#scene canvas').screenshot();
  expect(png.byteLength).toBeGreaterThan(20_000);

  // Back in time to a measured value: the key says so, and the chart follows.
  const scrub = page.locator('#scrub');
  await scrub.focus();
  for (let i = 0; i < 40; i++) await scrub.press('ArrowLeft');
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 8:20 AM · Kp 0.3');
  await expect(page.locator('#legend')).toContainText('measured');
  await expect(page.locator('.kpchart__cursor')).toHaveAttribute('visibility', 'visible');

  await page.getByRole('button', { name: 'Now' }).click();
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 3:00 PM · Kp 1.7');

  await page.getByText('Sun to Earth', { exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-view', 'sun');
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 3:00 PM');
  await expect(page.locator('.kpchart__cursor')).toHaveAttribute('visibility', 'hidden');
  expect(errors).toEqual([]);
});

test('the place can be typed, is remembered on the device, and can go back to the guess', async ({
  page,
}) => {
  await openPage(page);
  const input = page.locator('#place-input');
  await input.fill('Reykjavík, Iceland');
  await input.press('Enter');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · Reykjavík');
  await expect(page.locator('#aurora-title')).toHaveText('Good chance');
  // Hours are given in that place's own time when it is in another zone.
  await expect(page.locator('#aurora-reason')).toHaveText(
    'The highest Kp expected in tonight’s dark hours is 1.7, from 6 PM to 9 PM, Reykjavík time. At that level the aurora zone reaches as far as Reykjavík.',
  );
  await expect(page.locator('#status')).toHaveText(
    'Place set to Reykjavík. Aurora chance tonight: Good chance.',
  );
  await expect(page.locator('#place-note')).toContainText('remembered on this device only');
  // Nothing needs the line on the chart when any Kp will do.
  await expect(page.locator('.kpchart__need-label')).toHaveText('aurora possible from Kp 0');

  await page.reload();
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · Reykjavík');
  await expect(input).toHaveValue('Reykjavík, Iceland');

  // A name that is not in the list changes nothing and says why.
  await input.fill('Atlantis');
  await input.press('Enter');
  await expect(page.locator('#place-note')).toContainText('not in the list');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · Reykjavík');

  // Typing without accents works.
  await input.fill('sao paulo');
  await input.press('Enter');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · São Paulo');
  await expect(page.locator('#aurora-reason')).toContainText('a long way from the magnetic poles');
  await expect(page.locator('.kpchart__need')).toHaveCount(0);

  await page.getByRole('button', { name: 'Back to the guess' }).press('Enter');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · New York');
  await expect(page.locator('#place-note')).toBeFocused();
  await expect(page.locator('#aurora-title')).toHaveText('Unlikely');
  await expect(page.locator('#place-note')).toContainText('Guessed from your device’s time zone');
});

test('a tap on the globe moves the place there', async ({ page }) => {
  await openPage(page);
  await page.getByText('Aurora tonight', { exact: true }).click();
  await expect(scene(page)).toHaveAttribute('data-view', 'aurora');
  const marker = page.locator('.scene-marker');
  await expect(marker).toBeVisible();
  const box = (await marker.boundingBox())!;
  // A little north of New York on the globe.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 45);
  await expect(page.locator('#aurora-eyebrow')).not.toHaveText('Aurora chance tonight · New York');
  await expect(page.locator('#status')).toContainText('Place set to');
  await expect(page.locator('#place-note')).toContainText('remembered on this device only');
  await expect(page.locator('#aurora-facts')).toContainText(/Magnetic latitude \d\d\.\d° N/);
});

test('asks the browser for a location only when the button is pressed', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  // Wasilla, Alaska: an address-level position that must not be kept as one.
  await context.setGeolocation({ latitude: 61.58142, longitude: -149.43944 });
  await openPage(page);
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · New York');

  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('#aurora-eyebrow')).toHaveText(
    'Aurora chance tonight · Near Anchorage',
  );
  await expect(page.locator('#aurora-title')).toHaveText('Good chance');
  await expect(page.locator('#place-note')).toContainText('rounded to about 10 km');
  const saved = await page.evaluate(() => localStorage.getItem('stw.place'));
  expect(JSON.parse(saved!)).toEqual({
    lat: 61.6,
    lon: -149.4,
    name: 'Near Anchorage',
    origin: 'device',
  });
});

test('says so plainly when the browser will not share a location', async ({ page, context }) => {
  await context.clearPermissions();
  await openPage(page);
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('#place-note')).toContainText('did not share a location');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · New York');
});

test('keyboard: pick an eruption from the list, read it, close it', async ({ page }) => {
  await openPage(page);
  const first = page.locator(rows).first();
  await first.focus();
  await expect(first).toContainText('Fri, Dec 11, 7:48 PM');
  await page.keyboard.press('Enter');

  const name = page.locator('#detail-name');
  await expect(name).toHaveText('Fri, Dec 11, 7:48 PM');
  await expect(name).toBeFocused();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  const detail = page.locator('#detail');
  await expect(detail).toContainText('NASA’s model has this cloud missing Earth.');
  await expect(detail.locator('.stat')).toHaveCount(4);
  await expect(detail).toContainText('C class: common');
  await expect(detail).toContainText('Earths side by side');
  await expect(detail).toContainText(
    'The model also has it reaching: Solar Orbiter on Dec 14 (glancing blow), STEREO A on Dec 14, Mars on Dec 17 (glancing blow)',
  );
  await expect(page.locator('#detail-live')).toContainText('33% of Earth’s distance');
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 3:00 PM');
  await expect(
    detail.getByRole('link', { name: 'This eruption’s record at NASA' }),
  ).toHaveAttribute(
    'href',
    /^https:\/\/(webtools\.)?ccmc\.gsfc\.nasa\.gov\/DONKI\/view\/CME\/\d+\/-1$/,
  );

  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(detail).toBeEmpty();
  await expect(first).toBeFocused();

  // One that left a week ago is no longer in the picture, so the timeline goes to when it was.
  const old = page.locator(rows).filter({ hasText: 'Sat, Dec 5, 9:36 AM' });
  await old.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail-live')).toContainText('55% of Earth’s distance');
  await expect(page.locator('#clock')).toContainText('Sun, Dec 6');
});

test('an eruption heading for Earth says when, and how sure that is', async ({ page }) => {
  await openPage(page);
  await page.locator(rows).filter({ hasText: 'Thu, Dec 10, 12:53 AM' }).click();
  const detail = page.locator('#detail');
  await expect(detail).toContainText(
    'NASA’s model has this cloud giving Earth a minor brush on Sunday at about 11:00 AM, give or take about 7 hours.',
  );
  await expect(detail.locator('.tag', { hasText: 'Minor brush with Earth' })).toBeVisible();
  await detail.getByText('How sure is the arrival time?').click();
  await expect(detail).toContainText(
    'NOAA’s Space Weather Prediction Center issues the official ones',
  );

  // One whose direction was not measured is listed, and says why it is not drawn.
  await page.locator(rows).filter({ hasText: 'Tue, Dec 8, 8:48 PM' }).click();
  await expect(detail).toContainText('Its direction was not measured');
  await expect(detail.locator('#detail-live')).toHaveCount(0);
});

test('units switch between miles and km and are remembered', async ({ page }) => {
  await openPage(page);
  const first = page.locator(rows).first();
  await expect(first).toContainText('1,510,000 mph');
  await page.locator('#units').getByText('km', { exact: true }).click();
  await expect(first).toContainText('673 km/s');
  await page.reload();
  await expect(page.locator(rows).first()).toContainText('673 km/s');
});

test('the Kp chart has a text alternative: a table of the same numbers', async ({ page }) => {
  await openPage(page);
  const chart = page.locator('#kp-chart svg');
  await expect(chart).toHaveAttribute('role', 'img');
  await expect(chart).toHaveAttribute(
    'aria-label',
    /Bar chart of the Kp index from .* measured values/,
  );
  const bars = await page.locator('.kpchart__bar').count();
  expect(bars).toBeGreaterThan(60);
  expect(await page.locator('.kpchart__bar--forecast').count()).toBeGreaterThan(10);
  await expect(page.locator('.kpchart__need-label')).toHaveText('aurora possible from Kp 7');

  await page.getByText('Show these numbers as a table').click();
  const table = page.locator('#kp-chart table');
  await expect(table.locator('tbody tr')).toHaveCount(bars);
  await expect(table.locator('tbody tr').first()).toContainText('Forecast');
  await expect(table).toContainText('Measured');
  // A new place redraws the chart; the open table stays open.
  const input = page.locator('#place-input');
  await input.fill('Reykjavík, Iceland');
  await input.press('Enter');
  await expect(page.locator('#aurora-eyebrow')).toHaveText('Aurora chance tonight · Reykjavík');
  await expect(table).toBeVisible();
  await page.getByText('What is the Kp index?').click();
  await expect(page.locator('#kp-explain')).toContainText(
    '5 and above is called a geomagnetic storm',
  );
});

test('without WebGL, a map still loading never covers the Sun diagram asked for after it', async ({
  page,
}) => {
  // Hold back the land outlines, so the aurora map is still loading.
  await page.route('**/assets/flat-land-*.js', async (route) => {
    await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });
  await openPage(page, '/space-weather?no3d');
  const picture = page.locator('#scene-fallback svg');
  await expect(picture).toHaveAttribute('aria-label', /Diagram from above/);
  await page.getByText('Aurora tonight', { exact: true }).click();
  await page.getByText('Sun to Earth', { exact: true }).click();
  await page.waitForTimeout(2_000);
  await expect(picture).toHaveAttribute('aria-label', /Diagram from above/);
});

test('shows both views as 2D pictures without WebGL', async ({ page }) => {
  const errors = trackErrors(page);
  await openPage(page, '/space-weather?no3d');
  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);
  await expect(html(page)).toHaveClass(/no-webgl/);
  await expect(page.locator('#scene canvas')).toHaveCount(0);
  const picture = page.locator('#scene-fallback svg');
  await expect(picture).toHaveAttribute('aria-label', /Diagram from above: the Sun in the middle/);
  await expect(page.locator('#scene-fallback')).toContainText('3D view is not available');
  await expect(page.locator(rows)).toHaveCount(15);

  // Picking an eruption draws its arc in the selection color at a moment it was in flight.
  await page.locator(rows).filter({ hasText: 'Sat, Dec 5, 9:36 AM' }).click();
  await expect(page.locator('.flat__shell--select')).toHaveCount(1);
  await expect(page.locator('#detail')).toContainText('Fastest this week');

  await page.getByText('Aurora tonight', { exact: true }).click();
  await expect(picture).toHaveAttribute(
    'aria-label',
    /World map showing the aurora zone .* Kp 1\.7/,
  );
  await expect(page.locator('.flat__band')).toHaveCount(2);
  await expect(page.locator('.flat__place')).toHaveCount(1);
  await expect(page.locator('.timeline')).toBeVisible();
  expect(errors).toEqual([]);
});

test('calls out stale data instead of hiding it', async ({ page }) => {
  // The day after the last successful refreshes.
  await open(page, '/space-weather', { now: '2026-12-13T12:00:00Z' });
  await expect(page.locator('h1')).toContainText('The Sun launched 15 eruptions');
  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'stale');
  await expect(freshness).toContainText('The latest refresh from NOAA has not come through');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 2:40 PM EST');
  await expect(freshness).toBeInViewport();
  const eruptions = page.locator('#eruptions-freshness');
  await expect(eruptions).toHaveAttribute('data-state', 'stale');
  await expect(eruptions).toContainText('The latest refresh from NASA has not come through');
  await expect(page.locator(rows)).toHaveCount(15);
});

test('falls back to the copy saved on this device when the API is unreachable', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);

  await page.route('**/api/space-weather/*', (route) => route.abort());
  await page.reload();
  await expect(page.locator('h1')).toHaveText(SPACE_HEADLINE);
  await expect(page.locator('#freshness')).toHaveAttribute('data-state', 'device');
  await expect(page.locator('#freshness')).toContainText('Data as of');
  await expect(page.locator('#aurora-title')).toHaveText('Unlikely');
  await expect(page.locator(rows)).toHaveCount(15);
});

test('works with the Kp index alone: the globe opens, the Sun view is off', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/space-weather/eruptions', (route) => route.fulfill(noData));
  await openPage(page);
  await expect(page.locator('h1')).toHaveText('Earth’s magnetic field is calm: Kp 1 out of 9.');
  const sun = page.getByRole('radio', { name: 'Sun to Earth' });
  await expect(sun).toBeDisabled();
  await expect(sun).toHaveAccessibleName(
    'Sun to Earth (the list of eruptions has not arrived yet)',
  );
  await expect(page.getByRole('radio', { name: 'Aurora tonight' })).toBeChecked();
  await expect(scene(page)).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  await expect(scene(page)).toHaveAttribute('data-view', 'aurora');
  await expect(page.locator('#aurora-title')).toHaveText('Unlikely');
  await expect(page.locator('#eruptions-freshness')).toContainText(
    'The list of eruptions from NASA has not arrived yet',
  );
  await expect(page.locator(rows)).toHaveCount(0);
  await expect(page.locator('#credits')).not.toContainText('DONKI');
  expect(errors).toEqual([]);
});

test('works with the eruptions alone: no aurora answer is made up', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/space-weather/kp', (route) => route.fulfill(noData));
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(
    'The Sun launched 15 eruptions in 7 days. NASA’s model has 2 brushing past Earth, the first around Sunday.',
  );
  await expect(page.getByRole('radio', { name: 'Aurora tonight' })).toBeDisabled();
  await expect(page.locator('#aurora-title')).toHaveText('No answer yet');
  await expect(page.locator('#aurora-reason')).toContainText('has not arrived yet');
  await expect(page.locator('#kp-freshness')).toContainText('has not arrived yet');
  await expect(page.locator('#kp-chart')).toBeEmpty();
  await expect(page.locator(rows)).toHaveCount(15);
  await expectSceneRendered(page, SUN_DRAW_CALLS);
  expect(errors).toEqual([]);
});

test('never shows a blank page or a raw error when there is no data at all', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/space-weather/*', (route) => route.fulfill(noData));
  await openPage(page);
  await expect(page.locator('h1')).toHaveText('Space weather data has not arrived yet.');
  await expect(page.locator('#timezone-note')).toContainText('check back shortly');
  await expect(page.locator('.panel')).toBeHidden();
  await expect(page.locator('.timeline')).toBeHidden();
  expect(errors).toEqual([]);
});
