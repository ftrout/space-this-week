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

/** Every request a page makes must go to our own Worker, never to NASA or anyone else. */
export function trackOutsideRequests(page: Page): string[] {
  const outside: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1')
      outside.push(request.url());
  });
  return outside;
}
