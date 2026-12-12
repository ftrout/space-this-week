import { expect, test } from '@playwright/test';
import { EARTH_HEADLINE, expectSceneRendered, HEADLINE, open, trackErrors } from './helpers.ts';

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
});

test('unknown addresses get a friendly 404 page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveText('Nothing at this address');
  await expect(page.getByRole('link', { name: 'See what’s happening this week' })).toBeVisible();
});
