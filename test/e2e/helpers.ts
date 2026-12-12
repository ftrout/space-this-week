import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

/** A moment inside the recorded fixture week, 50 minutes after "fetched at". */
export const FIXTURE_NOW = '2026-12-12T09:00:00Z';

/** Collects console errors and uncaught exceptions for a page. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** Open a page with the clock pinned, so "now" matches the fixtures. */
export async function open(
  page: Page,
  path: string,
  options: { now?: string; tourSeen?: boolean } = {},
): Promise<void> {
  await page.clock.setFixedTime(new Date(options.now ?? FIXTURE_NOW));
  if (options.tourSeen ?? true) {
    await page.addInitScript(() => {
      localStorage.setItem('stw.tour.asteroids', 'seen');
      localStorage.setItem('stw.tour.earth', 'seen');
      localStorage.setItem('stw.tour.space-weather', 'seen');
      localStorage.setItem('stw.tour.apod', 'seen');
      localStorage.setItem('stw.tour.iss', 'seen');
    });
  }
  await page.goto(path);
}

/** The WebGL canvas exists, issued draw calls, and is not a black rectangle. */
export async function expectSceneRendered(page: Page, minDrawCalls = 6): Promise<void> {
  const scene = page.locator('#scene');
  await expect(scene).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
  expect(Number(await scene.getAttribute('data-draw-calls'))).toBeGreaterThanOrEqual(minDrawCalls);
  // A solid black PNG of this size is about 1 KB; stars, rings and dots are not.
  const png = await scene.locator('canvas').screenshot();
  expect(png.byteLength).toBeGreaterThan(8_000);
}

export const HEADLINE =
  /^73 asteroids pass Earth this week\. The closest, 2026 XT4, passes 0\.6 Moon distances away, inside the Moon's orbit\. None will hit\.$/;

export const EARTH_HEADLINE =
  'NASA is tracking 42 natural events on Earth right now: 2 severe storms, 4 active volcanoes, 11 large icebergs and 25 fires in the US.';

/** Twenty minutes after the space weather fixtures were recorded: Saturday afternoon in New York. */
export const SPACE_NOW = '2026-12-12T20:00:00Z';

export const SPACE_HEADLINE =
  'The Sun launched 15 eruptions in 7 days. NASA’s model has 2 brushing past Earth, the first around Sunday. Earth’s magnetic field is calm: Kp 1 out of 9.';

/**
 * Every request a page makes must go to our own Worker, never to NASA or
 * anyone else. The picture page may also load from the hosts given.
 */
export function trackOutsideRequests(page: Page, allowed: string[] = []): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith('http') || url.hostname === '127.0.0.1') return;
    if (!allowed.includes(url.hostname)) outside.push(request.url());
  });
  return outside;
}

export const PICTURE_HEADLINE =
  "NASA’s latest astronomy picture is “Phaethon's Brood”. The past 7 days brought 5 pictures and 2 videos.";

export const NASA_PICTURE_HOST = 'assets.science.nasa.gov';
const SAMPLE_PICTURE = readFileSync(new URL('../fixtures/epic/sample-thumb.jpg', import.meta.url));

/**
 * Answers for NASA's image server, so the browser tests never touch it: a
 * small recorded JPEG for every picture, and an error for every video (or
 * for everything, with 'down'). Returns the addresses that were asked for.
 */
export async function stubNasaPictures(page: Page, mode: 'up' | 'down' = 'up'): Promise<string[]> {
  const asked: string[] = [];
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`https://${NASA_PICTURE_HOST}/**`, (route) => {
    const url = route.request().url();
    asked.push(url);
    const isVideo = /\.(mp4|webm)(\?|$)/i.test(url);
    return mode === 'down' || isVideo
      ? route.fulfill({ status: 503, headers, body: '' })
      : route.fulfill({ status: 200, headers, contentType: 'image/jpeg', body: SAMPLE_PICTURE });
  });
  return asked;
}
