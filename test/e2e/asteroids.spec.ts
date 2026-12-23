import { expect, test } from '@playwright/test';
import { expectSceneRendered, HEADLINE, open, trackErrors } from './helpers.ts';

const rows = '#flyby-list .entry';

test('loads with a real headline, a rendered 3D scene and no console errors', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/asteroids');

  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(page.locator(rows)).toHaveCount(73);
  await expectSceneRendered(page);

  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 3:10 AM EST');
  await expect(page.locator('#credits')).toContainText('NASA/JPL-Caltech');
  await expect(page.locator('#timezone-note')).toContainText('your time zone (EST)');
  expect(errors).toEqual([]);
});

test('opens the guided tour on a first visit and hands control over', async ({ page }) => {
  await open(page, '/asteroids', { tourSeen: false });
  const tour = page.locator('#tour');
  await expect(tour).toBeVisible();
  await expect(page.locator('#tour-label')).toHaveText('This week · 1 of 7');

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#tour-label')).toHaveText('Closest this week · 2 of 7');
  await expect(page.locator('#tour-caption')).toContainText(
    '2026 XT4 comes closest: 0.6 Moon distances',
  );
  await expect(page.locator('#detail-name')).toHaveText('2026 XT4');
  await expect(page.locator('#clock')).toHaveText('Sun, Dec 13, 8:00 PM');

  // Arrow keys move between stops; Escape skips the rest.
  await page.getByRole('button', { name: 'Next' }).press('ArrowRight');
  await expect(page.locator('#tour-label')).toContainText('3 of 7');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#tour-label')).toContainText('2 of 7');
  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Replay the tour');

  await page.reload();
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(tour).toBeHidden();
});

test('the tour follows a change of units in place, and keeps focus on its buttons', async ({
  page,
}) => {
  await open(page, '/asteroids', { tourSeen: false });
  const label = page.locator('#tour-label');
  const caption = page.locator('#tour-caption');
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  await expect(caption).toContainText(' mi)');

  // The units control rebuilds the tour; the one on screen carries on.
  await page.getByRole('radio', { name: 'km' }).check();
  await expect(label).toHaveText('Closest this week · 2 of 7');
  await expect(caption).toContainText(' km)');
  await next.click();
  await expect(label).toContainText('3 of 7');
  await expect(caption).not.toContainText(' mi');

  // Back disables itself on the first stop; focus moves to Next, not the page.
  await page.getByRole('button', { name: 'Back' }).press('Enter');
  await page.getByRole('button', { name: 'Back' }).press('Enter');
  await expect(label).toContainText('1 of 7');
  await expect(next).toBeFocused();
});

test('the play button is a toggle with one name, and the readout is not read out each frame', async ({
  page,
}) => {
  await open(page, '/asteroids');
  await expect(page.locator('#clock')).toHaveAttribute('aria-live', 'off');
  const play = page.getByRole('button', { name: 'Play the week' });
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

test('does not start the tour or any motion when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/asteroids', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expectSceneRendered(page);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Take the tour');
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
});

test('keyboard: pick an asteroid from the list, read it, close it', async ({ page }) => {
  await open(page, '/asteroids');
  const row = page.getByRole('button', { name: /^2010 VQ/ });
  await row.focus();
  await page.keyboard.press('Enter');

  const name = page.locator('#detail-name');
  await expect(name).toHaveText('2010 VQ');
  await expect(name).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  expect(new URL(page.url()).searchParams.get('id')).toBe('2010 VQ');
  const detail = page.locator('#detail');
  await expect(detail).toContainText('Will not hit Earth.');
  await expect(detail.locator('.stat').first()).toContainText('4.6 LD');
  await expect(detail.locator('.stat')).toHaveCount(4);
  await expect(detail.locator('.scale svg')).toBeVisible();

  await page.getByRole('button', { name: 'Close details' }).press('Enter');
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-pressed', 'false');
  expect(new URL(page.url()).searchParams.has('id')).toBe(false);
});

test('units switch between miles and km and are remembered', async ({ page }) => {
  await open(page, '/asteroids');
  const first = page.locator(rows).first();
  await expect(first).toContainText('mph'); // en-US starts in miles
  await page.getByRole('radio', { name: 'km' }).check();
  await expect(first).toContainText('km/s');
  await page.reload();
  await expect(page.locator(rows).first()).toContainText('km/s');
});

test('sorting by distance puts the closest first, labelled', async ({ page }) => {
  await open(page, '/asteroids');
  await page.getByRole('radio', { name: 'Distance' }).check();
  const first = page.locator(rows).first();
  await expect(first).toContainText('2026 XT4');
  await expect(first).toContainText('Closest this week');
  await expect(first).toContainText('0.6 LD');
  await page.getByRole('radio', { name: 'Size' }).check();
  await expect(page.locator(rows).first()).toContainText('Largest this week');
});

test('the timeline can be scrubbed with the keyboard', async ({ page }) => {
  await open(page, '/asteroids');
  const scrub = page.getByRole('slider', { name: 'Time' });
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 4:00 AM');
  await scrub.press('End');
  await expect(page.locator('#clock')).toHaveText('Fri, Dec 18, 7:00 PM');
  await expect(scrub).toHaveAttribute('aria-valuetext', 'Fri, Dec 18, 7:00 PM');
  await scrub.press('Home');
  await expect(page.locator('#clock')).toHaveText('Fri, Dec 11, 7:00 PM');
  await page.getByRole('button', { name: 'Now' }).click();
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12, 4:00 AM');
});

test('explains hazardous objects and hypothetical impacts calmly', async ({ page }) => {
  await open(page, '/asteroids');
  await page.getByRole('button', { name: /^481457/ }).click();
  const detail = page.locator('#detail');
  await expect(detail.locator('.tag--hazard')).toHaveText('Potentially hazardous');

  await detail.getByText('What does “potentially hazardous” mean?').click();
  await expect(detail).toContainText('A catalog label, not a forecast.');

  await detail.getByText('What if it did hit?').click();
  await expect(detail).toContainText('It will not. This pass stays');
  await expect(detail).toContainText('Assumptions: a solid sphere');
  await expect(detail).not.toContainText(/catastroph|devastat|doom|killer/i);
});

test('a link with ?id= opens that asteroid, and selecting one writes the address', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await open(page, `/asteroids?id=${encodeURIComponent('2010 VQ')}`);
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(page.locator('#detail-name')).toHaveText('2010 VQ');
  await expect(page.locator('#detail')).toContainText('Will not hit Earth.');
  await expect(page.getByRole('button', { name: /^2010 VQ/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(new URL(page.url()).searchParams.get('id')).toBe('2010 VQ');

  await page.getByRole('button', { name: 'Close details' }).click();
  await expect(page.locator('#detail')).toContainText('Pick an asteroid');
  expect(new URL(page.url()).searchParams.has('id')).toBe(false);

  await page.getByRole('button', { name: /^2010 VQ/ }).click();
  await expect(page.locator('#detail-name')).toHaveText('2010 VQ');
  expect(new URL(page.url()).searchParams.get('id')).toBe('2010 VQ');
  expect(errors).toEqual([]);
});

test('a shared link on a first visit keeps that asteroid selected and does not start the tour', async ({
  page,
}) => {
  await open(page, `/asteroids?id=${encodeURIComponent('2010 VQ')}`, { tourSeen: false });
  await expect(page.locator('#detail-name')).toHaveText('2010 VQ');
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Take the tour');
});

test('an unknown ?id= is ignored and the week still loads', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/asteroids?id=not-this-week');
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(page.locator('#flyby-list .entry')).toHaveCount(73);
  await expect(page.locator('#detail')).toContainText('Pick an asteroid');
  await expect(page.locator('#detail-name')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a shared id still opens in the 2D view', async ({ page }) => {
  await open(page, `/asteroids?no3d&id=${encodeURIComponent('2010 VQ')}`);
  await expect(page.locator('#detail-name')).toHaveText('2010 VQ');
  await expect(page.locator('#scene-fallback .strip__dot--select')).toHaveCount(1);
  expect(new URL(page.url()).searchParams.get('id')).toBe('2010 VQ');
  expect(new URL(page.url()).searchParams.has('no3d')).toBe(true);
});

test('shows the same data as a 2D view without WebGL', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/asteroids?no3d');
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.locator('#scene-fallback svg')).toBeVisible();
  await expect(page.locator('#scene-fallback circle')).toHaveCount(73);
  await expect(page.locator(rows)).toHaveCount(73);

  await page.getByRole('button', { name: /^2010 VQ/ }).click();
  await expect(page.locator('#detail-name')).toHaveText('2010 VQ');
  await expect(page.locator('#scene-fallback .strip__dot--select')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('calls out stale data instead of hiding it', async ({ page }) => {
  // More than a day after the last successful refresh.
  await open(page, '/asteroids', { now: '2026-12-13T12:00:00Z' });
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'stale');
  await expect(freshness).toContainText('may be out of date');
  // The notice sits by the headline, not at the bottom of a long list.
  await expect(freshness).toBeInViewport();
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 3:10 AM EST');
  await expect(page.locator(rows)).toHaveCount(73);
});

test('falls back to the copy saved on this device when the API is unreachable', async ({
  page,
}) => {
  await open(page, '/asteroids');
  await expect(page.locator('h1')).toHaveText(HEADLINE);

  await page.route('**/api/asteroids', (route) => route.abort());
  await page.reload();
  await expect(page.locator('h1')).toHaveText(HEADLINE);
  await expect(page.locator('#freshness')).toHaveAttribute('data-state', 'device');
  await expect(page.locator('#freshness')).toContainText('Data as of');
  await expect(page.locator(rows)).toHaveCount(73);
});

test('never shows a blank page or a raw error when there is no data at all', async ({ page }) => {
  const errors = trackErrors(page);
  await page.route('**/api/asteroids', (route) =>
    route.fulfill({ json: { ok: false, reason: 'no-data-yet' } }),
  );
  await open(page, '/asteroids');
  await expect(page.locator('h1')).toHaveText('This week’s flyby data has not arrived yet.');
  await expect(page.locator('#timezone-note')).toContainText('check back shortly');
  await expect(page.locator('.panel')).toBeHidden();
  expect(errors).toEqual([]);
});
