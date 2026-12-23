import { expect, test, type Page } from '@playwright/test';
import {
  expectSceneRendered,
  NASA_PICTURE_HOST,
  open,
  PICTURE_HEADLINE,
  SPACE_NOW,
  stubNasaPictures,
  trackErrors,
  trackOutsideRequests,
} from './helpers.ts';

const rows = '#archive-list .entry';
const html = (page: Page) => page.locator('html');
const scene = (page: Page) => page.locator('#scene');
const title = (page: Page) => page.locator('#detail-name');
/** The stars, then a picture and its outline for each of the seven days. */
const GALLERY_DRAW_CALLS = 15;
const VIDEO = /^https:\/\/assets\.science\.nasa\.gov\/content\/dam\/science\/cds\/apod\/.+\.mp4$/;
const noData = { json: { ok: false, reason: 'no-data-yet' } };

/** The picture feed was recorded with the space weather data, so it shares that "now". */
async function openPage(
  page: Page,
  path = '/apod',
  options: { tourSeen?: boolean; now?: string; pictures?: 'up' | 'down' } = {},
): Promise<string[]> {
  const asked = await stubNasaPictures(page, options.pictures ?? 'up');
  await open(page, path, { now: SPACE_NOW, ...options });
  return asked;
}

/** A point inside the picture whose label is highlighted: just under its top left corner. */
async function insideSelectedPicture(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator('.scene-label--select:visible').boundingBox();
  if (!box) throw new Error('the selected picture has no visible label');
  return { x: box.x + 24, y: box.y + box.height + 28 };
}

test('loads with a real headline, a rendered gallery, today’s picture and no console errors', async ({
  page,
}) => {
  const errors = trackErrors(page);
  const outside = trackOutsideRequests(page, [NASA_PICTURE_HOST]);
  const asked = await openPage(page);

  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await expect(page.locator(rows)).toHaveCount(30);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-pictures', '7');
  await expect(scene(page)).toHaveAttribute('data-failed', '0');
  // The list and the footer wait for the picture above them, so they never jump.
  await expect(page.locator('#archive')).toBeVisible();
  await expect(page.locator('#panel-footer')).toBeVisible();
  // A selected row keeps readable small print on its tint.
  await expect(page.locator(`${rows}[aria-pressed="true"] .entry__meta`)).toHaveCSS(
    'color',
    'rgb(242, 244, 248)',
  );

  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'fresh');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 2:40 PM EST');
  await expect(page.locator('#posted-note')).toHaveText(
    'The latest was posted Sat, Dec 12, 12:05 AM EST. A new one arrives each day.',
  );

  // The newest picture is in the panel straight away, with NASA's own words.
  await expect(page.locator('#detail .eyebrow').first()).toHaveText('Picture for Sat, Dec 12');
  await expect(title(page)).toHaveText("Phaethon's Brood");
  await expect(page.locator('#detail .tag--select')).toHaveText('Latest');
  const picture = page.locator('#detail .apod-media img');
  await expect(picture).toHaveAttribute(
    'alt',
    'A field of stars is in the background of the image, with a short bright streak from an asteroid and two meteors in the foreground.',
  );
  await expect(picture).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(picture).toHaveAttribute('crossorigin', 'anonymous');
  await expect(picture).toHaveJSProperty('complete', true);
  await expect(page.locator('#detail .apod-credit')).toHaveText(
    'Credit Mikiya Sato (Nippon Meteor Society)',
  );
  await expect(page.locator('#detail .apod-credit a')).toHaveAttribute(
    'href',
    'http://www.nms.gr.jp/en/',
  );
  await expect(page.locator('#detail .apod-text__body')).toContainText(
    'Based on its well-measured orbit, 3200 Phaethon (sounds like FAY-eh-thon)',
  );
  // The teaser for the next day is not part of an archive.
  await expect(page.locator('#detail .apod-text__body')).not.toContainText('Tomorrow');

  // Four numbers, each with something to picture.
  const stats = page.locator('#detail .stat');
  await expect(stats).toHaveCount(4);
  await expect(stats.nth(0)).toContainText('12:05 AM EST');
  await expect(stats.nth(0)).toContainText('15 hours ago. NASA files it under Dec 12');
  await expect(stats.nth(1)).toContainText('about 11,503');
  await expect(stats.nth(1)).toContainText('counting from June 16, 1995');
  await expect(stats.nth(1)).toContainText('would take about 8 days');
  await expect(stats.nth(2)).toContainText('1 of 7');
  await expect(stats.nth(3)).toContainText('9 links');

  await expect(page.locator('#credits')).toContainText('Astronomy Picture of the Day');
  await expect(page.locator('#credits')).toContainText(
    'each picture belongs to its credited author',
  );
  await expect(page.locator('.panel__footer')).toContainText('your browser loads them from NASA');
  await expect(page.locator('#legend > span')).toHaveText([
    'Newest in front, each one behind a day older.',
    'A gallery, not a map of the sky.',
  ]);
  await expect(page.locator('#scene-description')).toContainText(
    "Dec 12, Phaethon's Brood; Dec 11, Galaxies in the Furnace",
  );
  await expect(page.locator('#scene-description')).toContainText('(a video)');
  await expect(page.locator('#scene-description')).toContainText(
    'Page Up or [ brings a newer picture close, Page Down or ] brings an older one, and Enter opens the picture in front full size',
  );
  await expect(page.getByRole('link', { name: 'NASA’s archive' })).toHaveAttribute(
    'href',
    'https://science.nasa.gov/apod/archive/',
  );

  expect(errors).toEqual([]);
  // Besides our own Worker, the browser talks to NASA's image server and nobody else,
  // and only for pictures at a phone-friendly size: no originals, no video.
  expect(outside).toEqual([]);
  // One for each of the seven pictures in the gallery; the browser may reuse one for the panel.
  expect(new Set(asked).size).toBeGreaterThanOrEqual(7);
  for (const url of asked) {
    expect(url).toMatch(
      /^https:\/\/assets\.science\.nasa\.gov\/dynamicimage\/assets\/.+\?w=(400|1024)&h=\1&fit=clip$/,
    );
  }
});

test('explanations are NASA’s words and links, never markup', async ({ page }) => {
  await openPage(page);
  const links = page.locator('#detail .apod-text__body a');
  await expect(links).toHaveCount(9);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('href', /^https?:\/\//);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  await expect(links.first()).toHaveText('3200 Phaethon');
  await expect(links.first()).toHaveAttribute(
    'href',
    'https://en.wikipedia.org/wiki/3200_Phaethon',
  );
  // Nothing from the feed arrives as an element of its own.
  await expect(page.locator('#detail .apod-text__body :not(a)')).toHaveCount(0);
  await expect(page.locator('#detail script, #detail iframe, #detail [onerror]')).toHaveCount(0);
});

test('the tour walks from picture to picture and hands over', async ({ page }) => {
  await openPage(page, '/apod', { tourSeen: false });
  const label = page.locator('#tour-label');
  const caption = page.locator('#tour-caption');
  const next = page.getByRole('button', { name: 'Next' });
  await expect(page.locator('#tour')).toBeVisible();
  await expect(label).toHaveText('The last 7 days · 1 of 7');
  await expect(caption).toHaveText(
    'NASA has shown a different picture of the universe every day since June 16, 1995: about 11,503 so far. At one a minute, seeing them all would take about 8 days. Here are the newest 7.',
  );
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);

  await next.click();
  await expect(label).toHaveText('Latest · Saturday, Dec 12 · 2 of 7');
  await expect(caption).toContainText(
    'NASA’s astronomers begin: “Based on its well-measured orbit',
  );
  await expect(caption).toContainText('Picture: Mikiya Sato (Nippon Meteor Society).');
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-12');

  // Arrow keys work too.
  await page.keyboard.press('ArrowRight');
  await expect(label).toHaveText('A video day · Dec 9 · 3 of 7');
  await expect(caption).toContainText('it plays only when you press play');
  await expect(title(page)).toHaveText('Gaia Discovers Thousands of Potential Exoplanets');
  await expect(page.locator('#clock')).toHaveText('Wed, Dec 9 · 4 of 7');
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-09');
  await page.keyboard.press('ArrowLeft');
  await expect(label).toContainText('2 of 7');
  await page.keyboard.press('ArrowRight');

  await next.click();
  await expect(label).toHaveText('2 days earlier · Dec 10 · 4 of 7');
  await expect(title(page)).toHaveText('Toward the Galactic Center with Roman');
  await next.click();
  await expect(label).toHaveText('The back of the gallery · Dec 6 · 5 of 7');
  await expect(caption).toContainText('The oldest video hanging here');
  await next.click();
  await expect(label).toHaveText('Further back · 6 of 7');
  await expect(caption).toContainText('goes back 30 days, to Nov 13');
  await expect(scene(page)).toHaveAttribute('data-view', 'week');
  await next.click();
  await expect(label).toHaveText('Your turn · 7 of 7');
  await page.getByRole('button', { name: 'Explore' }).click();
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Replay the tour');

  // It does not come back on the next visit.
  await page.reload();
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await expect(page.locator('#tour')).toBeHidden();
});

test('does not start the tour or any motion when reduced motion is requested', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPage(page, '/apod', { tourSeen: false });
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(page.locator('#tour')).toBeHidden();
  await expect(page.locator('#tour-start')).toHaveText('Take the tour');
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
  // The opening view is simply there: no settling move.
  await expect(scene(page)).toHaveAttribute('data-view', 'week');
});

test('the timeline walks through the week and comes back to the latest', async ({ page }) => {
  await openPage(page);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(page.locator('#clock')).toHaveText('Sat, Dec 12 · 7 of 7');
  await expect(page.locator('#timeline-days > span')).toHaveCount(7);

  await page.locator('#scrub').focus();
  await page.keyboard.press('Home');
  await expect(page.locator('#clock')).toHaveText('Sun, Dec 6 · 1 of 7');
  await expect(title(page)).toHaveText('Parker: Sounds of the Solar Wind');
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-06');
  await expect(page.locator(`${rows}[aria-pressed="true"]`)).toContainText('Parker');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#clock')).toHaveText('Mon, Dec 7 · 2 of 7');
  await expect(title(page)).toHaveText('Deep Andromeda');

  await page.locator('#now').click();
  await expect(title(page)).toHaveText("Phaethon's Brood");
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-12');

  // Stepping back to see them all.
  const wholeWeek = page.getByRole('button', { name: 'See the whole week' });
  await expect(wholeWeek).toBeEnabled();
  await wholeWeek.click();
  await expect(scene(page)).toHaveAttribute('data-view', 'week');
  await expect(wholeWeek).toBeDisabled();

  // Play is a slideshow from the oldest to the newest; it never starts by itself.
  await expect(page.locator('#play')).toHaveAttribute(
    'aria-label',
    'Play the week, oldest to newest',
  );
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#clock')).toHaveText('Sun, Dec 6 · 1 of 7');
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
});

test('a tap brings a picture close, and a second tap opens it full size with its explanation', async ({
  page,
}) => {
  await openPage(page);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-view', 'week');
  await expect(scene(page)).toHaveAttribute('data-pictures', '7');

  let at = await insideSelectedPicture(page);
  await page.mouse.click(at.x, at.y);
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-12');
  await expect(page.locator('#status')).toHaveText("Showing “Phaethon's Brood”, Sat, Dec 12.");
  await expect(page.locator('#viewer')).toBeHidden();

  at = await insideSelectedPicture(page);
  await page.mouse.click(at.x, at.y);
  const viewer = page.locator('#viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('#viewer-title')).toHaveText("Phaethon's Brood");
  await expect(viewer.locator('img')).toHaveAttribute('alt', /^A field of stars/);
  await expect(viewer.locator('.apod-text__body')).toContainText(
    'Based on its well-measured orbit',
  );
  await expect(viewer.getByRole('link', { name: 'Full-size original' })).toHaveAttribute(
    'href',
    'https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/december/MSato_Phaethon-and-Geminids-v1.jpg',
  );
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
});

test('opening a picture larger stops the week playing, so focus has somewhere to return', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator(rows)).toHaveCount(30);
  await page.getByRole('button', { name: /^Play the week/ }).click();
  // The panel follows the playing; its picture button is redrawn each day.
  const larger = page.getByRole('button', { name: 'View this picture larger' });
  await larger.press('Enter');
  await expect(page.locator('#viewer')).toBeVisible();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(larger).toBeFocused();
});

test('keyboard: walk the week from the gallery and open the picture in front', async ({ page }) => {
  await openPage(page);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-view', 'week');

  await scene(page).focus();
  await expect(scene(page)).toBeFocused();

  // Arrow keys still turn the view; they do not change the picture.
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText("Phaethon's Brood");
  await expect(scene(page)).toBeFocused();

  // Newest is already in front: Page Up stays there.
  await page.keyboard.press('PageUp');
  await expect(title(page)).toHaveText("Phaethon's Brood");
  await expect(scene(page)).toBeFocused();

  const week = [
    {
      key: 'PageDown',
      title: 'Galaxies in the Furnace',
      date: '2026-12-11',
      clock: 'Fri, Dec 11 · 6 of 7',
    },
    {
      key: ']',
      title: 'Toward the Galactic Center with Roman',
      date: '2026-12-10',
      clock: 'Thu, Dec 10 · 5 of 7',
    },
    {
      key: 'PageDown',
      title: 'Gaia Discovers Thousands of Potential Exoplanets',
      date: '2026-12-09',
      clock: 'Wed, Dec 9 · 4 of 7',
    },
    {
      key: ']',
      title: 'Carina Nebula Complex from Roman Space Telescope',
      date: '2026-12-08',
      clock: 'Tue, Dec 8 · 3 of 7',
    },
    { key: 'PageDown', title: 'Deep Andromeda', date: '2026-12-07', clock: 'Mon, Dec 7 · 2 of 7' },
    {
      key: ']',
      title: 'Parker: Sounds of the Solar Wind',
      date: '2026-12-06',
      clock: 'Sun, Dec 6 · 1 of 7',
    },
  ] as const;

  for (const day of week) {
    await page.keyboard.press(day.key);
    await expect(title(page)).toHaveText(day.title);
    await expect(page.locator('#clock')).toHaveText(day.clock);
    await expect(scene(page)).toHaveAttribute('data-view', day.date);
    await expect(scene(page)).toBeFocused();
  }

  // Oldest is at the back: Page Down stays there.
  await page.keyboard.press('PageDown');
  await expect(title(page)).toHaveText('Parker: Sounds of the Solar Wind');
  await expect(scene(page)).toBeFocused();

  await page.keyboard.press('[');
  await expect(title(page)).toHaveText('Deep Andromeda');
  await expect(scene(page)).toHaveAttribute('data-view', '2026-12-07');
  await page.keyboard.press('PageUp');
  await expect(title(page)).toHaveText('Carina Nebula Complex from Roman Space Telescope');
  await expect(scene(page)).toBeFocused();

  await page.keyboard.press('Enter');
  const viewer = page.locator('#viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer.locator('#viewer-title')).toHaveText(
    'Carina Nebula Complex from Roman Space Telescope',
  );
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(scene(page)).toBeFocused();
});

test('keyboard: pick an older day from the list, read it, open it larger and close it', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator(rows)).toHaveCount(30);
  await expect(page.locator('#archive-list .listing__group')).toHaveText([
    'In the gallery',
    'Earlier',
  ]);

  const row = page
    .locator(rows)
    .filter({ hasText: 'Asteroids Didymos and Dimorphos After Impact' });
  await expect(row).toContainText('Dec 1');
  await expect(row).toContainText('ESA, Hera mission');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveText('Asteroids Didymos and Dimorphos After Impact');
  await expect(page.locator('#detail .eyebrow').first()).toHaveText('Picture for Tue, Dec 1');
  await expect(page.locator('#detail .tag--select')).toHaveCount(0);
  const stats = page.locator('#detail .stat');
  await expect(stats.nth(1)).toContainText('about 11,492');
  await expect(stats.nth(2)).toContainText('Before the latest');
  await expect(stats.nth(2)).toContainText('11 days');
  await expect(stats.nth(2)).toContainText('shown here and not in the 3D view');

  // The picture is a button: it opens the full-size view, and Escape gives focus back.
  const larger = page.getByRole('button', { name: 'View this picture larger' });
  await larger.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#viewer')).toBeVisible();
  await expect(page.locator('#viewer-close')).toBeFocused();
  await expect(page.locator('#viewer-title')).toHaveText(
    'Asteroids Didymos and Dimorphos After Impact',
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('#viewer')).toBeHidden();
  await expect(larger).toBeFocused();

  // Jargon and rights are explained where they appear.
  await page
    .locator('#detail .explain summary')
    .filter({ hasText: 'Can I use this picture?' })
    .click();
  await expect(page.locator('#detail .explain[open]')).toContainText(
    'Credit for this one goes to ESA, Hera mission.',
  );
  await page
    .locator('#glossary summary')
    .filter({ hasText: 'What is real in the gallery' })
    .click();
  await expect(page.locator('#glossary .explain[open]')).toContainText('not a map of the sky');
});

test('a video day shows a still frame; the video is fetched only when play is pressed', async ({
  page,
}) => {
  const asked = await openPage(page);
  await page.locator(rows).filter({ hasText: 'Gaia Discovers Thousands' }).click();
  await expect(title(page)).toHaveText('Gaia Discovers Thousands of Potential Exoplanets');
  await expect(page.locator('#detail .eyebrow').first()).toHaveText('Video for Wed, Dec 9');
  await expect(page.locator('#detail .tags')).toContainText('Video');
  await expect(page.locator('#detail .apod-media img')).toHaveAttribute(
    'alt',
    /^Still frame from the video\. /,
  );
  await expect(page.locator('#detail .apod-media__note')).toHaveText(
    'A still frame. The video loads from NASA only when you press play.',
  );
  await expect(page.locator('video')).toHaveCount(0);
  await expect(page.locator(rows).filter({ hasText: 'Gaia Discovers' })).toContainText('Video ·');
  expect(asked.filter((url) => VIDEO.test(url))).toEqual([]);

  const request = page.waitForRequest((r) => VIDEO.test(r.url()));
  await page.getByRole('button', { name: 'Play video' }).click();
  expect((await request).url()).toBe(
    'https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2026/december/aurora_variable_planetary_transits_offset_4K.mp4',
  );
  // In this test NASA's server answers with an error, so the page says so and offers a way on.
  await expect(page.locator('#detail .apod-media__missing')).toContainText(
    'This video could not be loaded from NASA just now.',
  );
  await expect(
    page.locator('#detail').getByRole('link', { name: 'Watch it on NASA’s site' }),
  ).toHaveAttribute('href', /^https:\/\/science\.nasa\.gov\/image-article\/apod-2026-december-9/);
});

test('still tells the whole story when NASA’s pictures will not load', async ({ page }) => {
  await openPage(page, '/apod', { pictures: 'down' });
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await expect(page.locator(rows)).toHaveCount(30);
  await expectSceneRendered(page, GALLERY_DRAW_CALLS);
  await expect(scene(page)).toHaveAttribute('data-failed', '7');
  await expect(scene(page)).toHaveAttribute('data-pictures', '0');
  await expect(page.locator('.scene-label--select')).toContainText('not loaded');

  const missing = page.locator('#detail .apod-media__missing');
  await expect(missing).toContainText('This picture could not be loaded from NASA just now.');
  await expect(missing).toContainText('What it shows: A field of stars is in the background');
  await expect(missing.getByRole('link', { name: 'See it on NASA’s site' })).toHaveAttribute(
    'href',
    'https://science.nasa.gov/image-article/apod-2026-december-12-phaethons-brood/',
  );
  await expect(page.locator('#detail .apod-text__body')).toContainText(
    'Based on its well-measured orbit',
  );
});

test('shows the week as a row of pictures without WebGL', async ({ page }) => {
  const errors = trackErrors(page);
  await openPage(page, '/apod?no3d');
  await expect(html(page)).toHaveClass(/no-webgl/);
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await expect(page.locator('#scene canvas')).toHaveCount(0);
  const strip = page.locator('.strip__item');
  await expect(strip).toHaveCount(7);
  await expect(strip.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.first()).toContainText('Latest · Sat, Dec 12');
  await expect(strip.first().locator('img')).toHaveAttribute('alt', /^A field of stars/);
  await expect(page.getByRole('button', { name: 'See the whole week' })).toBeHidden();

  await strip.nth(2).click();
  await expect(strip.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(strip.first()).toHaveAttribute('aria-pressed', 'false');
  await expect(title(page)).toHaveText('Toward the Galactic Center with Roman');
  await expect(title(page)).toBeFocused();
  await expect(page.locator('#clock')).toHaveText('Thu, Dec 10 · 5 of 7');

  // The timeline still steps through the same week.
  await page.locator('#scrub').focus();
  await page.keyboard.press('End');
  await expect(strip.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(title(page)).toHaveText("Phaethon's Brood");
  expect(errors).toEqual([]);
});

test('calls out stale data instead of hiding it', async ({ page }) => {
  // Three hours past "stale after": two refreshes in a row have failed.
  await openPage(page, '/apod', { now: '2026-12-13T03:10:00Z' });
  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'stale');
  await expect(freshness).toContainText('The latest refresh from NASA has not come through');
  await expect(freshness).toContainText('Data as of Sat, Dec 12, 2:40 PM EST');
  await expect(title(page)).toHaveText("Phaethon's Brood");
  // The picture itself is not yet overdue: one a day is the rule.
  await expect(page.locator('#posted-note')).toContainText('A new one arrives each day.');
});

test('says so when no new picture has appeared for more than a day and a half', async ({
  page,
}) => {
  await openPage(page, '/apod', { now: '2026-12-14T15:00:00Z' });
  await expect(page.locator('#posted-note')).toHaveText(
    'NASA usually posts a new one every day, but the latest we have was posted Sat, Dec 12, 12:05 AM EST (2 days ago).',
  );
  await expect(page.locator('#freshness')).toHaveAttribute('data-state', 'stale');
});

test('falls back to the copy saved on this device when the API is unreachable', async ({
  page,
}) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  await page.route('**/api/apod', (route) => route.abort());
  await page.reload();
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  const freshness = page.locator('#freshness');
  await expect(freshness).toHaveAttribute('data-state', 'device');
  await expect(freshness).toContainText('the copy saved on your device');
  await expect(page.locator(rows)).toHaveCount(30);
  await expect(title(page)).toHaveText("Phaethon's Brood");
});

test('never shows a blank page or a raw error when there is no data at all', async ({ page }) => {
  await page.route('**/api/apod', (route) => route.fulfill(noData));
  await openPage(page);
  await expect(page.locator('h1')).toHaveText('The picture of the day has not arrived yet.');
  await expect(page.locator('#posted-note')).toContainText('checks NASA every two hours');
  const nasa = page.getByRole('link', { name: 'see it on NASA’s site' });
  await expect(nasa).toHaveAttribute('href', 'https://science.nasa.gov/apod/');
  // The headline lets taps through to the scene; its link must still take them.
  await nasa.click({ trial: true, timeout: 2_000 });
  await expect(page.locator('.panel')).toBeHidden();
  await expect(page.locator('.timeline')).toBeHidden();
  await expect(scene(page)).toBeHidden();
});

test('on a phone every section link can be reached from the top of the page', async ({ page }) => {
  await openPage(page);
  await expect(page.locator('h1')).toHaveText(PICTURE_HEADLINE);
  for (const name of ['Asteroids', 'Earth', 'Space weather', 'Picture of the day']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole('link', { name: 'Space This Week, home' })).toBeInViewport();
  await expect(page.getByRole('link', { name: 'Picture of the day', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
