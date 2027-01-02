import { expect, test } from '@playwright/test';
import {
  EARTH_HEADLINE,
  expectSceneRendered,
  HEADLINE,
  open,
  PICTURE_HEADLINE,
  SPACE_NOW,
  stubNasaPictures,
  trackErrors,
  trackOutsideRequests,
} from './helpers.ts';

const ISS_HOME_HEADLINE =
  'The International Space Station is circling the Earth once every 93 minutes. That is 15.5 laps a day.';
const ISS_FETCHED = 'Data as of Sat, Dec 12, 2:40 PM EST';

test('home shows this week’s headline over a live scene, with no console errors', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await open(page, '/');

  const card = page.locator('#card-asteroids');
  await expect(card.locator('[data-headline]')).toHaveText(HEADLINE);
  await expect(card.locator('[data-freshness]')).toContainText(
    'Data as of Sat, Dec 12, 3:10 AM EST',
  );
  await expect(page.locator('.home__footer')).toContainText('NASA/JPL-Caltech');
  await expectSceneRendered(page);
  expect(errors).toEqual([]);

  await card.click();
  await expect(page).toHaveURL(/\/asteroids$/);
  await expect(page.locator('h1')).toHaveText(HEADLINE);
});

test('home says so when it shows the copy saved on the device', async ({ page }) => {
  await open(page, '/');
  const freshness = page.locator('#card-asteroids [data-freshness]');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');

  await page.route('**/api/summary', (route) => route.abort());
  await page.reload();
  await expect(page.locator('#card-asteroids [data-headline]')).toHaveText(HEADLINE);
  await expect(freshness).toHaveAttribute('data-state', 'device');
  await expect(freshness).toContainText('the copy saved on your device');
});

test('home keeps the space station copy saved on the device when the API is unreachable', async ({
  page,
}) => {
  await open(page, '/', { now: SPACE_NOW });
  const freshness = page.locator('#card-iss [data-freshness]');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');

  await page.route('**/api/summary', (route) => route.abort());
  await page.reload();
  await expect(page.locator('#card-iss [data-headline]')).toHaveText(ISS_HOME_HEADLINE);
  await expect(freshness).toHaveAttribute('data-state', 'device');
  await expect(freshness).toContainText(
    'We could not reach our server just now, so this is the copy saved on your device.',
  );
});

test('home carries the Earth headline and links to the globe', async ({ page }) => {
  await open(page, '/');
  const card = page.locator('#card-earth');
  await expect(card.locator('[data-headline]')).toHaveText(EARTH_HEADLINE);
  await expect(card.locator('[data-freshness]')).toContainText(
    'Data as of Sat, Dec 12, 3:10 AM EST',
  );
  await expect(page.locator('.home__footer')).toContainText('NASA EONET');
  await card.click();
  await expect(page).toHaveURL(/\/earth$/);
  await expect(page.locator('h1')).toHaveText(EARTH_HEADLINE);
});

test('home carries the space weather headline and links to the page', async ({ page }) => {
  await open(page, '/');
  const card = page.locator('#card-space-weather');
  // Written by the Worker, which does not know the visitor's time zone: no day is named.
  await expect(card.locator('[data-headline]')).toHaveText(
    'The Sun launched 15 eruptions in 7 days. NASA’s model has 2 brushing past Earth in the next few days. Earth’s magnetic field is calm: Kp 1 out of 9.',
  );
  await expect(card.locator('[data-freshness]')).toContainText(
    'Data as of Sat, Dec 12, 2:40 PM EST',
  );
  await expect(page.locator('.home__footer')).toContainText('NOAA SWPC');
  await expect(page.getByRole('link', { name: 'Space weather', exact: true })).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(/\/space-weather$/);
  await expect(page.locator('h1')).toContainText('The Sun launched 15 eruptions in 7 days.');
});

test('home carries the picture headline and links to the gallery', async ({ page }) => {
  // The home page itself loads nothing from NASA: only the gallery does.
  const outside = trackOutsideRequests(page);
  await open(page, '/');
  const card = page.locator('#card-apod');
  await expect(card.locator('.eyebrow')).toHaveText('Picture of the day');
  await expect(card.locator('[data-headline]')).toHaveText(PICTURE_HEADLINE);
  await expect(card.locator('[data-freshness]')).toContainText(
    'Data as of Sat, Dec 12, 2:40 PM EST',
  );
  await expect(page.locator('.home__footer')).toContainText('NASA APOD');
  await expect(page.getByRole('link', { name: 'Picture of the day', exact: true })).toBeVisible();
  await expect(page.locator('.headlines')).not.toContainText('Coming next');
  expect(outside).toEqual([]);

  await stubNasaPictures(page);
  await card.click();
  await expect(page).toHaveURL(/\/apod$/);
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
});

test('home carries the space station headline and links to the globe', async ({ page }) => {
  const outside = trackOutsideRequests(page);
  await open(page, '/', { now: SPACE_NOW });
  const card = page.locator('#card-iss');
  await expect(card.locator('.eyebrow')).toHaveText('Space station');
  await expect(card.locator('[data-headline]')).toHaveText(ISS_HOME_HEADLINE);
  await expect(card.locator('[data-freshness]')).toContainText(
    'Data as of Sat, Dec 12, 2:40 PM EST',
  );
  await expect(page.locator('.home__footer')).toContainText('CelesTrak');
  await expect(
    page.getByRole('link', { name: 'ISS, the International Space Station', exact: true }),
  ).toBeVisible();
  expect(outside).toEqual([]);

  await card.click();
  await expect(page).toHaveURL(/\/iss$/);
  await expect(page.locator('h1')).toContainText('The International Space Station is 257 mi above');
});

test('home keeps the space station fresh for 24 hours, then calls it stale', async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === 'phone') {
    await page.setViewportSize({ width: 375, height: 667 });
  }
  const card = page.locator('#card-iss');
  const freshness = card.locator('[data-freshness]');

  for (const now of ['2026-12-13T07:40:00Z', '2026-12-13T12:00:00Z', '2026-12-13T19:40:00Z']) {
    await open(page, '/', { now });
    await expect(card.locator('[data-headline]')).toHaveText(ISS_HOME_HEADLINE);
    await expect(freshness).toBeVisible();
    await expect(freshness).toHaveAttribute('data-state', 'fresh');
    await expect(freshness).toHaveText(ISS_FETCHED + '.');
    await expect(freshness).not.toHaveClass(/freshness--stale/);
  }

  // Asteroids use their own 6.5-hour window, so that card is already stale here.
  await open(page, '/', { now: '2026-12-13T12:00:00Z' });
  await expect(page.locator('#card-asteroids [data-freshness]')).toHaveAttribute(
    'data-state',
    'stale',
  );
  await expect(page.locator('#card-asteroids [data-freshness]')).toContainText(
    'may be out of date',
  );

  for (const now of ['2026-12-13T19:40:01Z', '2026-12-13T20:40:00Z']) {
    await open(page, '/', { now });
    await expect(card.locator('[data-headline]')).toHaveText(ISS_HOME_HEADLINE);
    await expect(freshness).toHaveAttribute('data-state', 'stale');
    await expect(freshness).toContainText(
      'The latest refresh from CelesTrak has not come through, so these numbers may be out of date.',
    );
    await expect(freshness).toContainText(ISS_FETCHED);
    if (testInfo.project.name === 'phone') {
      const extra = await page.evaluate(() => {
        const screen = window.visualViewport?.width ?? window.innerWidth;
        return document.documentElement.scrollWidth - screen;
      });
      expect(extra).toBeLessThanOrEqual(0);
    }
  }
});

test('home explains itself when no data has arrived yet', async ({ page }) => {
  await page.route('**/api/summary', (route) => route.fulfill({ json: { ok: true, summary: {} } }));
  await page.route('**/api/asteroids', (route) =>
    route.fulfill({ json: { ok: false, reason: 'no-data-yet' } }),
  );
  await open(page, '/');
  await expect(page.locator('#card-asteroids [data-headline]')).toContainText(
    'has not arrived yet',
  );
  await expect(page.locator('#card-earth [data-headline]')).toContainText(
    'The list of natural events has not arrived yet',
  );
  await expect(page.locator('#card-space-weather [data-headline]')).toContainText(
    'Space weather data has not arrived yet',
  );
  await expect(page.locator('#card-apod [data-headline]')).toContainText(
    'The picture of the day has not arrived yet',
  );
  await expect(page.locator('#card-iss [data-headline]')).toContainText(
    'The space station’s orbit has not arrived yet',
  );
});

for (const path of ['/', '/asteroids', '/earth', '/space-weather', '/apod', '/iss']) {
  test(`${path} is no wider than the screen`, async ({ page }) => {
    await stubNasaPictures(page);
    await open(page, path);
    await expect(page.locator('h1')).not.toBeEmpty();
    await expect(page.locator('.masthead nav a')).toHaveCount(5);
    // A phone widens its layout to fit a page that spills, so compare with the screen itself.
    const overflow = (): Promise<number> =>
      page.evaluate(() => {
        const screen = Math.round(window.visualViewport?.width ?? window.innerWidth);
        return Math.max(document.documentElement.scrollWidth, window.innerWidth) - screen;
      });
    expect(await overflow()).toBeLessThanOrEqual(0);
    // Smaller phones, reached by narrowing the window: the Earth filter once
    // widened the page on a 360 px screen, and rows laid out on a wide screen
    // kept the panel wide after a resize.
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 640 });
      await expect.poll(overflow).toBeLessThanOrEqual(0);
    }
  });
}

for (const path of ['/asteroids', '/earth', '/space-weather', '/apod', '/iss']) {
  test(`${path}: the timeline's labels never run together`, async ({ page }) => {
    await stubNasaPictures(page);
    await open(page, path);
    await expect(page.locator('#timeline-days > span').first()).toBeVisible();
    // Shown labels, left to right, as [left, right] inside the track.
    const labels = (): Promise<number[][]> =>
      page.evaluate(() => {
        const days = document.querySelector('#timeline-days')!.getBoundingClientRect();
        return [...document.querySelectorAll('#timeline-days > span:not([data-hide]) > *')].map(
          (l) => {
            const r = l.getBoundingClientRect();
            return [r.left - days.left, r.right - days.left, days.width];
          },
        );
      });
    for (const width of [1280, 414, 360, 320]) {
      await page.setViewportSize({ width, height: 700 });
      await expect
        .poll(async () => {
          const shown = await labels();
          const inside = shown.every(([l, r, w]) => l! >= -0.5 && r! <= w! + 0.5);
          const apart = shown.every(([l], i) => i === 0 || l! >= shown[i - 1]![1]!);
          return shown.length > 0 && inside && apart;
        })
        .toBe(true);
    }
  });
}

test('unknown addresses get a friendly 404 page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Nothing at this address');
  await expect(page.locator('.masthead nav a')).toHaveCount(5);
  // The intro lets taps through to the scene; its own link must still work.
  await page.getByRole('link', { name: 'See what’s happening this week' }).click();
  await expect(page).toHaveURL(/\/$/);
});
