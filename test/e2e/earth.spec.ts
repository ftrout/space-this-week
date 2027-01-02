import { expect, test, type Page } from '@playwright/test';
import {
  EARTH_HEADLINE,
  expectSceneRendered,
  open,
  trackErrors,
  trackOutsideRequests,
} from './helpers.ts';

const rows = '#event-list .entry';
const html = (page: Page) => page.locator('html');
// The globe draws the sphere, its glow, stars, markers and tracks.
const GLOBE_DRAW_CALLS = 4;

/** The photo on screen has really loaded, from our own cache. */
async function expectPhotoShown(page: Page): Promise<void> {
  const img = page.locator('#photo-img');
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', /\/api\/earth\/photo\/epic_1b_\d{14}\.jpg$/);
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await expect(img).toHaveAttribute('alt', /photograph taken by NASA’s EPIC camera/);
}

test('loads with a real headline, a rendered globe and no console errors', async ({ page }) => {
  const errors = trackErrors(page);
  const outside = trackOutsideRequests(page);
  await open(page, '/earth');

  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expect(page.locator(rows)).toHaveCount(42);
  await expectSceneRendered(page, GLOBE_DRAW_CALLS);

  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 3:10 AM EST');
  const credits = page.locator('#credits');
  await expect(credits).toContainText('EONET');
  await expect(credits).toContainText('NASA EPIC Team');
  await expect(page.locator('#legend')).toContainText('planned burn');
  await expect(page.locator('#legend')).toContainText('daytime now');
  await expect(page.locator('#scene-description')).not.toBeEmpty();
  await expect(page.locator('footer')).toContainText('not warnings');
  expect(errors).toEqual([]);
  // The browser talks to our Worker only: no upstream API, no third party.
  expect(outside).toEqual([]);
});

test('the tour visits real events, shows the photo, and hands control over', async ({ page }) => {
  await open(page, '/earth', { tourSeen: false });
  const label = page.locator('#tour-label');
  const caption = page.locator('#tour-caption');
  const next = page.getByRole('button', { name: 'Next' });
  await expect(page.locator('#tour')).toBeVisible();
  await expect(label).toHaveText('Right now · 1 of 7');
  await expect(caption).toContainText('42 natural events');

  await next.click();
  await expect(label).toHaveText('Strongest storm right now · 2 of 7');
  await expect(caption).toContainText('Tropical Cyclone Bertrand has winds of 144 mph');
  await expect(caption).toContainText('Category 4 hurricane');
  await expect(page.locator('#detail-name')).toHaveText('Tropical Cyclone Bertrand');

  // Arrow keys move between stops.
  await next.press('ArrowRight');
  await expect(label).toContainText('3 of 7');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Largest iceberg tracked · 4 of 7');
  await expect(caption).toContainText('about the size of Luxembourg');
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Largest fire listed · 5 of 7');
  await expect(caption).toContainText('18 of the 25 fires listed were lit on purpose');

  // One stop is the real photograph.
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('The real thing · 6 of 7');
  await expect(caption).toContainText('This is one photograph, clouds and all.');
  await expect(html(page)).toHaveClass(/view-photo/);
  await expectPhotoShown(page);

  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('Your turn · 7 of 7');
  await expect(html(page)).not.toHaveClass(/view-photo/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Replay the tour');

  await page.reload();
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expect(page.locator('#tour')).toBeHidden();
});

test('does not start the tour or any motion when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/earth', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expectSceneRendered(page, GLOBE_DRAW_CALLS);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Take the tour');
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
});

test('keyboard: pick a storm from the list, read it, close it', async ({ page }) => {
  await open(page, '/earth');
  const row = page.getByRole('button', { name: /^Tropical Cyclone Bertrand/ });
  await expect(row).toContainText('Strongest storm right now');
  await expect(row.locator('.tag--hazard')).toHaveText('Hurricane strength');
  await row.focus();
  await page.keyboard.press('Enter');

  const name = page.locator('#detail-name');
  await expect(name).toHaveText('Tropical Cyclone Bertrand');
  await expect(name).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  const detail = page.locator('#detail');
  await expect(detail.locator('.stat')).toHaveCount(4);
  await expect(detail.locator('.stat').first()).toContainText('144 mph');
  await expect(detail.locator('.stat').first()).toContainText('Category 4 of 5');
  await expect(detail).toContainText('About half the distance from New York to Los Angeles');
  await expect(detail.getByRole('link', { name: /Joint Typhoon Warning Center/ })).toBeVisible();
  await detail.getByText('What do the hurricane categories mean?').click();
  await expect(detail).toContainText('Saffir-Simpson');
  await expect(detail).not.toContainText(/catastroph|devastat|doom|killer|monster/i);

  await page.getByRole('button', { name: 'Close details' }).press('Enter');
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
});

test('closing an event the filter has hidden puts focus on the list, not the page', async ({
  page,
}) => {
  await open(page, '/earth');
  await page.getByRole('button', { name: /^Tropical Cyclone Bertrand/ }).press('Enter');
  await expect(page.locator('#detail-name')).toHaveText('Tropical Cyclone Bertrand');
  await page.getByRole('radio', { name: 'Volcanoes' }).check();
  await page.getByRole('button', { name: 'Close details' }).press('Enter');
  await expect(page.locator('#event-list [data-id]').first()).toBeFocused();
});

test('a photo that fails says so, also when the timeline comes back to it', async ({ page }) => {
  const list = (await (await page.request.get('/api/earth/photos')).json()) as {
    payload: { data: { photos: { id: string }[] } };
  };
  const first = list.payload.data.photos[0]!.id;
  await page.route(`**/api/earth/photo/${first}.jpg`, (route) => route.fulfill({ status: 500 }));
  await open(page, '/earth');
  await expectSceneRendered(page, GLOBE_DRAW_CALLS);
  await page.getByText('Latest photo', { exact: true }).click();
  await expectPhotoShown(page);

  const photo = page.locator('#photo');
  const caption = page.locator('#photo-caption');
  const scrub = page.getByRole('slider', { name: 'Time' });
  for (let visit = 0; visit < 2; visit++) {
    await scrub.press('Home');
    await expect(photo).toHaveAttribute('data-state', 'error');
    await expect(caption).toHaveText('This photo could not be loaded just now. Try another frame.');
    // The last good frame, of another moment, is not left on screen.
    await expect(page.locator('#photo-img')).toHaveCSS('opacity', '0');
    await scrub.press('End');
    await expect(photo).toHaveAttribute('data-state', 'ready');
    await expect(caption).toHaveText('Real photo · NASA EPIC · taken about 35 hours ago');
  }
});

test('switches to the latest real photo and steps through the frames', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/earth');
  await expectSceneRendered(page, GLOBE_DRAW_CALLS);
  await page.getByText('Latest photo', { exact: true }).click();

  await expect(html(page)).toHaveClass(/view-photo/);
  await expectPhotoShown(page);
  await expect(page.locator('#photo-caption')).toHaveText(
    'Real photo · NASA EPIC · taken about 35 hours ago',
  );
  await expect(page.locator('#clock')).toHaveText('Thu, Dec 10, 4:40 PM · 13 of 13');
  const detail = page.locator('#detail');
  await expect(detail.locator('#detail-name')).toHaveText('The whole Earth, photographed');
  await expect(detail).toContainText('times as far as the Moon');
  await expect(detail.locator('.stat')).toHaveCount(4);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play the photos');

  const scrub = page.getByRole('slider', { name: 'Time' });
  await scrub.press('Home');
  await expect(page.locator('#clock')).toHaveText('Wed, Dec 9, 7:03 PM · 1 of 13');
  await expect(detail).toContainText('Photo 1 of 13');
  await expect(page.locator('#photo')).toHaveAttribute('data-frame', '0');
  await page.getByRole('button', { name: 'Latest', exact: true }).click();
  await expect(page.locator('#clock')).toContainText('13 of 13');

  // Picking an event goes back to the globe, where events live.
  await page.getByRole('button', { name: /^Iceberg A81/ }).click();
  await expect(html(page)).not.toHaveClass(/view-photo/);
  await expect(page.locator('#detail-name')).toHaveText('Iceberg A81');
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play the last 30 days');
  expect(errors).toEqual([]);
});

test('filters by kind and says plainly what the fire list covers', async ({ page }) => {
  await open(page, '/earth');
  const note = page.locator('#list-note');
  await expect(note).toHaveText('Fires are listed for the United States only.');

  await page.getByRole('radio', { name: 'Fires' }).check();
  await expect(page.locator(rows)).toHaveCount(25);
  await expect(page.locator(rows).filter({ hasText: /^Planned burn, / })).toHaveCount(18);
  await expect(note).toBeVisible();

  await page.getByRole('button', { name: /^Planned burn, Leslie, Kentucky/ }).click();
  const detail = page.locator('#detail');
  await expect(detail).toContainText('crews lit this fire on purpose');
  await expect(detail.locator('.tags')).toContainText('Lit on purpose');
  await expect(detail.locator('.stat').first()).toContainText('acres');

  await page.getByRole('radio', { name: 'Volcanoes' }).check();
  await expect(page.locator(rows)).toHaveCount(4);
  await expect(note).toBeHidden();
  await page.getByRole('radio', { name: 'All' }).check();
  await expect(page.locator(rows)).toHaveCount(42);
});

test('units switch between miles and km and are remembered', async ({ page }) => {
  await open(page, '/earth');
  const first = page.locator(rows).first();
  await expect(first).toContainText('144 mph'); // en-US starts in miles
  await page.getByRole('radio', { name: 'km' }).check();
  await expect(first).toContainText('232 km/h');
  await expect(page.getByRole('button', { name: /^Iceberg A81/ })).toContainText('2,400 km²');
  await page.reload();
  await expect(page.locator(rows).first()).toContainText('232 km/h');
});

test('the timeline replays the last 30 days of a storm', async ({ page }) => {
  await open(page, '/earth');
  await page.getByRole('button', { name: /^Tropical Cyclone Bertrand/ }).click();
  const live = page.locator('#detail-live');
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 3:10 AM');
  await expect(live).toHaveText('winds of 144 mph at 11.4°S, 73.3°E');

  const scrub = page.getByRole('slider', { name: 'Time' });
  await scrub.press('Home');
  await expect(page.locator('#clock')).toHaveText('Thu, Nov 12, 3:10 AM');
  await expect(scrub).toHaveAttribute('aria-valuetext', 'Thu, Nov 12, 3:10 AM');
  await expect(live).toHaveText('not yet reported');
  await page.getByRole('button', { name: 'Latest', exact: true }).click();
  await expect(live).toHaveText('winds of 144 mph at 11.4°S, 73.3°E');
});

test('shows the same events on a flat map without WebGL', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/earth?no3d');
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.locator('#scene-fallback svg')).toBeVisible();
  await expect(page.locator('#scene-fallback .flatmap__mark')).toHaveCount(42);
  await expect(page.locator(rows)).toHaveCount(42);
  // Nothing moves on the flat map, so the timeline is not offered.
  await expect(page.locator('.timeline')).toBeHidden();

  await page.getByRole('button', { name: /^Krakatau Volcano/ }).click();
  await expect(page.locator('#detail-name')).toHaveText('Krakatau Volcano, Indonesia');
  await expect(page.locator('#scene-fallback .flatmap__mark--select')).toHaveCount(1);

  // The photo needs no WebGL.
  await page.getByText('Latest photo', { exact: true }).click();
  await expectPhotoShown(page);
  await expect(page.locator('.timeline')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the photo view has its own name and description, and the arrow keys leave the hidden globe alone', async ({
  page,
}) => {
  await open(page, '/earth');
  const sceneEl = page.locator('#scene');
  await expectSceneRendered(page);
  await page.getByText('Latest photo', { exact: true }).click();
  await expectPhotoShown(page);
  await expect(sceneEl).toHaveAccessibleName('The latest photo of Earth from NASA’s EPIC camera');
  await expect(sceneEl).toHaveAccessibleDescription(/^Earth seen from space: a photograph/);
  // An arrow key the globe acts on is marked as handled; here it must not be.
  await page.evaluate(() => {
    window.addEventListener('keydown', (e) => {
      (window as unknown as { handled: boolean }).handled = e.defaultPrevented;
    });
  });
  await sceneEl.focus();
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => (window as unknown as { handled: boolean }).handled)).toBe(
    false,
  );
  await page.getByText('Live globe', { exact: true }).click();
  await expect(sceneEl).toHaveAccessibleName('3D globe of natural events on Earth right now');
  await expect(sceneEl).toHaveAccessibleDescription(/^A 3D globe of Earth/);
  await sceneEl.focus();
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => (window as unknown as { handled: boolean }).handled)).toBe(true);
});

test('calls out stale data instead of hiding it', async ({ page }) => {
  // More than a day after the last successful refresh.
  await open(page, '/earth', { now: '2026-12-13T12:00:00Z' });
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'stale');
  await expect(freshness).toContainText('The latest refresh from NASA has not come through');
  await expect(freshness).toBeInViewport();
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 3:10 AM EST');
  await expect(page.locator(rows)).toHaveCount(42);

  // The photo list says so too.
  await page.getByText('Latest photo', { exact: true }).click();
  await expect(page.locator('#photo-freshness')).toContainText('newer ones may exist');
});

const overflowPx = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const screen = Math.round(window.visualViewport?.width ?? window.innerWidth);
    return Math.max(document.documentElement.scrollWidth, window.innerWidth) - screen;
  });

test('Earth events freshness at 1280 px and 390 px, with photos still loading (AC-6)', async ({
  page,
}) => {
  const errors = trackErrors(page);
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);

    await open(page, '/earth', { now: '2026-12-13T12:00:00Z' });
    const stale = page.locator('#freshness');
    await expect(stale).toHaveAttribute('data-state', 'stale');
    await expect(stale).toContainText('The latest refresh from NASA has not come through');
    if (viewport.width === 390) expect(await overflowPx(page)).toBeLessThanOrEqual(0);

    await open(page, '/earth');
    const fresh = page.locator('#freshness');
    await expect(fresh).toHaveAttribute('data-state', 'fresh');
    await expect(fresh).toContainText('Data as of Sat, Dec 12, 3:10 AM EST');
    await expect(fresh).not.toContainText('has not come through');
    if (viewport.width === 390) expect(await overflowPx(page)).toBeLessThanOrEqual(0);

    await page.getByText('Latest photo', { exact: true }).click();
    await expectPhotoShown(page);
  }
  expect(errors).toEqual([]);
});

test('falls back to the copy saved on this device when the API is unreachable', async ({
  page,
}) => {
  await open(page, '/earth');
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);

  await page.route('**/api/earth/events', (route) => route.abort());
  await page.route('**/api/earth/photos', (route) => route.abort());
  await page.reload();
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expect(page.locator('#freshness')).toHaveAttribute('data-state', 'device');
  await expect(page.locator('#freshness')).toContainText('Data as of');
  await expect(page.locator(rows)).toHaveCount(42);
  await expect(page.getByRole('radio', { name: 'Latest photo' })).toBeEnabled();
});

test('an empty list of events gets a calm headline, a globe and no tour', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/earth/events', async (route) => {
    const body = (await (await route.fetch()).json()) as { payload: { data: { events: [] } } };
    body.payload.data.events = [];
    await route.fulfill({ json: body });
  });
  await open(page, '/earth', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(
    'NASA is not tracking any storms, volcanoes, icebergs or fires right now.',
  );
  await expectSceneRendered(page);
  await expect(page.locator(rows)).toHaveCount(0);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toBeHidden();
  expect(errors).toEqual([]);
});

test('works without photos: the globe stays, the photo switch is off', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/earth/photos', (route) =>
    route.fulfill({ json: { ok: false, reason: 'no-data-yet' } }),
  );
  await open(page, '/earth');
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
  await expect(page.locator(rows)).toHaveCount(42);
  const photo = page.getByRole('radio', { name: 'Latest photo' });
  await expect(photo).toBeDisabled();
  await expect(photo).toHaveAccessibleName('Latest photo (no photo has arrived yet)');
  await expect(page.locator('#credits')).not.toContainText('EPIC');
  expect(errors).toEqual([]);
});

test('never shows a blank page or a raw error when there is no data at all', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/earth/*', (route) =>
    route.fulfill({ json: { ok: false, reason: 'no-data-yet' } }),
  );
  await open(page, '/earth');
  await expect(page.locator('h1')).toHaveText('The list of natural events has not arrived yet.');
  await expect(page.locator('#timezone-note')).toContainText('check back shortly');
  await expect(page.locator('.panel')).toBeHidden();
  await expect(page.locator('.timeline')).toBeHidden();
  expect(errors).toEqual([]);
});

test('on a wide screen the globe sits below the headline, so cloud never runs behind it', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'the phone layout keeps its own inset');
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page, '/earth');
    await expectSceneRendered(page);
    const { globeTop, headlineBottom } = await page.evaluate(() => ({
      globeTop: Number(document.getElementById('scene')!.dataset['globeTop']),
      headlineBottom: document.getElementById('headline')!.getBoundingClientRect().bottom,
    }));
    expect(globeTop, `${width}x${height}`).toBeGreaterThanOrEqual(headlineBottom);
  }
});
