// Entry point for the home page: this week's headlines over a slow,
// non-interactive view of the asteroid scene.
import './styles/index.css';
import './styles/home.css';

import type { AsteroidsData, FeatureSummary } from '../shared/types.ts';
import { loadFeature, loadSummary } from './lib/api.ts';
import { linkRepo, renderFreshness } from './lib/chrome.ts';
import { byId } from './lib/dom.ts';
import { prefersReducedMotion } from './lib/prefs.ts';
import { afterPaint, hasWebGL } from './lib/webgl.ts';

function fillCard(
  card: HTMLElement,
  summary: FeatureSummary | undefined,
  provider: string,
  pending: string,
  fromDevice: boolean,
): void {
  const text = card.querySelector<HTMLElement>('[data-headline]')!;
  const freshness = card.querySelector<HTMLElement>('[data-freshness]')!;
  if (!summary) {
    text.textContent = pending;
    freshness.hidden = true;
    return;
  }
  text.textContent = summary.headline;
  // The copy saved on this device says so, as on the feature pages.
  renderFreshness(freshness, { ...summary, provider, fromDevice }, Date.now());
}

async function start(): Promise<void> {
  linkRepo();
  const { summary, fromDevice } = await loadSummary();
  fillCard(
    byId('card-asteroids'),
    summary.asteroids,
    'NASA/JPL',
    'This week’s flyby data has not arrived yet. Please check back shortly.',
    fromDevice,
  );
  fillCard(
    byId('card-earth'),
    summary.earth,
    'NASA',
    'The list of natural events has not arrived yet. Please check back shortly.',
    fromDevice,
  );

  fillCard(
    byId('card-space-weather'),
    summary.spaceWeather,
    'NOAA and NASA',
    'Space weather data has not arrived yet. Please check back shortly.',
    fromDevice,
  );

  fillCard(
    byId('card-apod'),
    summary.apod,
    'NASA',
    'The picture of the day has not arrived yet. Please check back shortly.',
    fromDevice,
  );

  fillCard(
    byId('card-iss'),
    summary.iss,
    'CelesTrak',
    'The space station’s orbit has not arrived yet. Please check back shortly.',
    fromDevice,
  );

  // The backdrop is decoration: load it last, and skip it without WebGL.
  if (!hasWebGL()) return;
  const loaded = await loadFeature<AsteroidsData>('/api/asteroids');
  if (!loaded.payload) return;
  try {
    await afterPaint();
    const { createAsteroidScene } = await import('./asteroids/scene.ts');
    await afterPaint();
    const { windowStart, windowEnd } = loaded.payload.data;
    createAsteroidScene({
      container: byId('scene'),
      labels: null,
      data: loaded.payload.data,
      timeMs: Math.min(Date.parse(windowEnd), Math.max(Date.parse(windowStart), Date.now())),
      interactive: false,
      reducedMotion: prefersReducedMotion(),
    });
  } catch (err) {
    console.warn('3D backdrop unavailable.', err);
  }
}

void start();
