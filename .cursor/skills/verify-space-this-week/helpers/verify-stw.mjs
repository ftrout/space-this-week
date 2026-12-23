#!/usr/bin/env node
/**
 * Drive Space This Week for verification.
 *
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive <feature>
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
 *
 * Features: home, asteroids, earth, space-weather, apod, iss
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PORT = 8789;
const BASE = `http://127.0.0.1:${PORT}`;
const STATE_DIR = join(tmpdir(), 'space-this-week-verify');
const STATE_FILE = join(STATE_DIR, 'current.json');
const FIXTURE_NOW = '2026-12-12T09:00:00Z';
const SPACE_NOW = '2026-12-12T20:00:00Z';
const NASA_PICTURE_HOST = 'assets.science.nasa.gov';
const SAMPLE_PICTURE = readFileSync(join(ROOT, 'test/fixtures/epic/sample-thumb.jpg'));
const FEATURES = ['home', 'asteroids', 'earth', 'space-weather', 'apod', 'iss'];
const API_PATHS = [
  '/api/asteroids',
  '/api/earth/events',
  '/api/earth/photos',
  '/api/space-weather/kp',
  '/api/space-weather/eruptions',
  '/api/apod',
  '/api/iss',
];
const TOUR_KEYS = [
  'stw.tour.asteroids',
  'stw.tour.earth',
  'stw.tour.space-weather',
  'stw.tour.apod',
  'stw.tour.iss',
];

const HEADLINE =
  /^73 asteroids pass Earth this week\. The closest, 2026 XT4, passes 0\.6 Moon distances away, inside the Moon's orbit\. None will hit\.$/;
const EARTH_HEADLINE =
  'NASA is tracking 42 natural events on Earth right now: 2 severe storms, 4 active volcanoes, 11 large icebergs and 25 fires in the US.';
const SPACE_HEADLINE =
  'The Sun launched 15 eruptions in 7 days. NASA’s model has 2 brushing past Earth, the first around Sunday. Earth’s magnetic field is calm: Kp 1 out of 9.';
const PICTURE_HEADLINE =
  "NASA’s latest astronomy picture is “Phaethon's Brood”. The past 7 days brought 5 pictures and 2 videos.";
const ISS_HEADLINE =
  'The International Space Station is 257 mi above the Earth right now, 368 mi north of Cancun, moving at 17,200 mph.';

const usage = () => {
  console.error(`Usage:
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive <${FEATURES.join('|')}>
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup`);
  process.exit(2);
};

const readState = () => {
  if (!existsSync(STATE_FILE)) return null;
  return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
};

const writeState = (state) => {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
};

const pidAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const portOpen = (port) =>
  new Promise((resolvePort) => {
    const socket = createConnection({ host: '127.0.0.1', port }, () => {
      socket.end();
      resolvePort(true);
    });
    socket.on('error', () => resolvePort(false));
  });

const waitFor = async (label, predicate, timeoutMs) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      if (await predicate()) return;
    } catch {
      // The Worker is not ready yet: connection refused, empty body, and the like.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`timed out waiting for ${label}`);
};

const run = (command, args, extra = {}) => {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: process.env,
    ...extra,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with exit ${result.status}`);
  }
};

const fetchJson = async (path) => {
  const response = await fetch(`${BASE}${path}`);
  const body = await response.json();
  return { status: response.status, body };
};

const usable = async () => {
  try {
    const summary = await fetchJson('/api/summary');
    if (summary.status !== 200 || summary.body?.ok !== true) return false;
    const keys = Object.keys(summary.body.summary ?? {});
    if (keys.length === 0) return false;
    for (const path of API_PATHS) {
      const answer = await fetchJson(path);
      if (answer.status !== 200 || answer.body?.ok !== true) return false;
    }
    const home = await fetch(`${BASE}/`);
    if (home.status !== 200) return false;
    const html = await home.text();
    return html.includes('Space This Week');
  } catch {
    return false;
  }
};

const killTree = (pid) => {
  if (!pidAlive(pid)) return;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Already gone.
    }
  }
};

const launch = async () => {
  const existing = readState();
  if (existing?.pid && pidAlive(existing.pid)) {
    throw new Error(
      `a verification instance is already running (pid ${existing.pid} on ${existing.base}). Run cleanup first.`,
    );
  }
  if (await portOpen(PORT)) {
    throw new Error(
      `port ${PORT} is already in use by a process this run did not start. Refusing to drive a shared instance.`,
    );
  }
  if (!existsSync(join(ROOT, 'node_modules'))) {
    throw new Error('node_modules is missing. Run npm install first.');
  }

  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const persistTo = join(ROOT, '.wrangler', `verify-${runId}`);
  const evidenceDir = join(STATE_DIR, runId);
  const logFile = join(evidenceDir, 'launch.log');
  mkdirSync(evidenceDir, { recursive: true });
  mkdirSync(persistTo, { recursive: true });

  console.log(`Building the site and seeding fixture KV into ${persistTo}`);
  run('npm', ['run', 'build']);
  run(process.execPath, ['scripts/seed-local-kv.ts', '--persist-to', persistTo]);

  const logFd = openSync(logFile, 'a');
  const child = spawn(
    process.execPath,
    [
      join(ROOT, 'node_modules/wrangler/bin/wrangler.js'),
      'dev',
      '--port',
      String(PORT),
      '--persist-to',
      persistTo,
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', logFd, logFd],
      env: process.env,
    },
  );
  closeSync(logFd);
  child.unref();

  const state = {
    runId,
    pid: child.pid,
    port: PORT,
    base: BASE,
    persistTo,
    evidenceDir,
    logFile,
    startedAt: new Date().toISOString(),
  };
  writeState(state);

  try {
    await waitFor('the fixture-seeded Worker to become usable', usable, 120_000);
  } catch (error) {
    killTree(child.pid);
    if (existsSync(persistTo)) rmSync(persistTo, { recursive: true, force: true });
    rmSync(STATE_FILE, { force: true });
    throw new Error(`${error.message}. See ${logFile}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        base: BASE,
        pid: child.pid,
        evidenceDir,
        persistTo,
        logFile,
      },
      null,
      2,
    ),
  );
};

const doctor = async () => {
  const state = readState();
  const report = {
    ok: false,
    base: BASE,
    pid: state?.pid ?? null,
    pidAlive: Boolean(state?.pid && pidAlive(state.pid)),
    portOpen: await portOpen(PORT),
    persistTo: state?.persistTo ?? null,
    evidenceDir: state?.evidenceDir ?? null,
    apis: {},
    home: null,
    reason: null,
  };

  if (!state) {
    report.reason = 'no verification instance is recorded. Run launch first.';
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }
  if (!report.pidAlive) {
    report.reason = `recorded pid ${state.pid} is not running. See ${state.logFile}`;
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }
  if (!report.portOpen) {
    report.reason = `nothing is listening on ${PORT}`;
    console.log(JSON.stringify(report, null, 2));
    process.exit(1);
  }

  try {
    const summary = await fetchJson('/api/summary');
    report.apis['/api/summary'] = {
      status: summary.status,
      ok: summary.body?.ok === true,
      features: Object.keys(summary.body?.summary ?? {}),
    };
    for (const path of API_PATHS) {
      const answer = await fetchJson(path);
      report.apis[path] = {
        status: answer.status,
        ok: answer.body?.ok === true,
        fetchedAt: answer.body?.payload?.fetchedAt ?? null,
      };
    }
    const home = await fetch(`${BASE}/`);
    const html = await home.text();
    report.home = {
      status: home.status,
      title: html.includes('<title>Space This Week</title>'),
    };
    const apisOk = Object.values(report.apis).every((entry) => entry.ok);
    report.ok = apisOk && report.home.status === 200 && report.home.title;
    if (!report.ok) report.reason = 'the instance is up but the fixture cache is not usable';
  } catch (error) {
    report.reason = String(error);
  }

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
};

const skipTours = async (page) => {
  await page.addInitScript((keys) => {
    for (const key of keys) localStorage.setItem(key, 'seen');
  }, TOUR_KEYS);
};

const stubNasaPictures = async (page) => {
  const headers = { 'access-control-allow-origin': '*' };
  await page.route(`https://${NASA_PICTURE_HOST}/**`, (route) => {
    const url = route.request().url();
    const isVideo = /\.(mp4|webm)(\?|$)/i.test(url);
    return isVideo
      ? route.fulfill({ status: 503, headers, body: '' })
      : route.fulfill({ status: 200, headers, contentType: 'image/jpeg', body: SAMPLE_PICTURE });
  });
};

const capture = async (page, evidenceDir, feature, name) => {
  const dir = join(evidenceDir, feature);
  mkdirSync(dir, { recursive: true });
  const screenshot = join(dir, `${name}.png`);
  const aria = join(dir, `${name}.aria.txt`);
  await page.screenshot({ path: screenshot, fullPage: true });
  writeFileSync(aria, await page.locator('body').ariaSnapshot());
  return { screenshot, aria };
};

const driveHome = async (page, evidenceDir) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/`);
  await page.locator('#card-asteroids [data-headline]').waitFor();
  const headline = await page.locator('#card-asteroids [data-headline]').innerText();
  if (!HEADLINE.test(headline)) throw new Error(`unexpected asteroids headline: ${headline}`);
  const before = await capture(page, evidenceDir, 'home', '01-headlines');
  await page.locator('#card-asteroids').click();
  await page.waitForURL(/\/asteroids$/);
  await page.locator('h1').waitFor();
  const afterHeadline = await page.locator('h1').innerText();
  if (!HEADLINE.test(afterHeadline)) throw new Error(`asteroids page headline: ${afterHeadline}`);
  const after = await capture(page, evidenceDir, 'home', '02-asteroids');
  return { feature: 'home', before, after, headline };
};

const driveAsteroids = async (page, evidenceDir) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/asteroids`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (!HEADLINE.test(headline)) throw new Error(`unexpected headline: ${headline}`);
  await page.locator('#scene').waitFor({ state: 'attached' });
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const rows = page.locator('#flyby-list .entry');
  if ((await rows.count()) !== 73) throw new Error(`expected 73 flybys, got ${await rows.count()}`);
  const list = await capture(page, evidenceDir, 'asteroids', '01-list');
  await page.getByRole('button', { name: /^2010 VQ/ }).click();
  await page.locator('#detail-name').waitFor();
  const name = await page.locator('#detail-name').innerText();
  if (name !== '2010 VQ') throw new Error(`detail name ${name}`);
  const detail = await page.locator('#detail').innerText();
  if (!detail.includes('Will not hit Earth.')) throw new Error('detail missing calm impact copy');
  const selectedId = new URL(page.url()).searchParams.get('id');
  if (selectedId !== '2010 VQ') throw new Error(`address id after select: ${selectedId}`);
  const selected = await capture(page, evidenceDir, 'asteroids', '02-detail');

  await page.goto(`${BASE}/asteroids?id=${encodeURIComponent('2010 VQ')}`);
  await page.locator('#detail-name').waitFor();
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const sharedName = await page.locator('#detail-name').innerText();
  if (sharedName !== '2010 VQ') throw new Error(`shared link detail name ${sharedName}`);
  const shared = await capture(page, evidenceDir, 'asteroids', '03-shared-link');

  await page.goto(`${BASE}/asteroids?id=not-this-week`);
  await page.locator('#flyby-list .entry').first().waitFor();
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const unknownHeadline = await page.locator('h1').innerText();
  if (!HEADLINE.test(unknownHeadline)) throw new Error(`unknown id headline: ${unknownHeadline}`);
  const emptyDetail = await page.locator('#detail').innerText();
  if (!emptyDetail.includes('Pick an asteroid')) {
    throw new Error(`unknown id opened a detail: ${emptyDetail}`);
  }
  if ((await page.locator('#detail-name').count()) !== 0) {
    throw new Error('unknown id selected an asteroid');
  }
  const unknown = await capture(page, evidenceDir, 'asteroids', '04-unknown-id');
  return {
    feature: 'asteroids',
    list,
    selected,
    shared,
    unknown,
    headline,
    name,
    selectedId,
    sharedName,
  };
};

const driveEarth = async (page, evidenceDir) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/earth`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== EARTH_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const globe = await capture(page, evidenceDir, 'earth', '01-globe');
  await page.getByRole('button', { name: /^Tropical Cyclone Bertrand/ }).click();
  await page.locator('#detail-name').waitFor();
  const name = await page.locator('#detail-name').innerText();
  if (name !== 'Tropical Cyclone Bertrand') throw new Error(`detail name ${name}`);
  const selected = await capture(page, evidenceDir, 'earth', '02-storm');
  await page.getByText('Latest photo', { exact: true }).click();
  await page.locator('#photo-img').waitFor();
  const photo = await capture(page, evidenceDir, 'earth', '03-photo');
  return { feature: 'earth', globe, selected, photo, headline, name };
};

const driveSpaceWeather = async (page, evidenceDir) => {
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/space-weather`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== SPACE_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const sun = await capture(page, evidenceDir, 'space-weather', '01-sun');
  await page.getByText('Aurora tonight', { exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-view') === 'aurora',
  );
  const aurora = await page.locator('#aurora-title').innerText();
  if (aurora !== 'Unlikely') throw new Error(`aurora answer ${aurora}`);
  const auroraShot = await capture(page, evidenceDir, 'space-weather', '02-aurora');
  return { feature: 'space-weather', sun, auroraShot, headline, aurora };
};

const driveApod = async (page, evidenceDir) => {
  await stubNasaPictures(page);
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/apod`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== PICTURE_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  await page.locator('#detail-name').waitFor();
  const title = await page.locator('#detail-name').innerText();
  if (title !== "Phaethon's Brood") throw new Error(`picture title ${title}`);
  const gallery = await capture(page, evidenceDir, 'apod', '01-gallery');
  await page
    .locator('#archive-list .entry')
    .filter({ hasText: 'Asteroids Didymos and Dimorphos After Impact' })
    .click();
  await page.locator('#detail-name').waitFor();
  const older = await page.locator('#detail-name').innerText();
  if (older !== 'Asteroids Didymos and Dimorphos After Impact') {
    throw new Error(`older picture ${older}`);
  }
  const archive = await capture(page, evidenceDir, 'apod', '02-archive');
  return { feature: 'apod', gallery, archive, headline, title, older };
};

const driveIss = async (page, evidenceDir) => {
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/iss`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== ISS_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const live = await capture(page, evidenceDir, 'iss', '01-live');
  await page.locator('#pass-list button.entry').click();
  await page.locator('#station-title').waitFor();
  const where = await page.locator('#station-title').innerText();
  if (where !== 'Over New York') throw new Error(`pass view ${where}`);
  const pass = await capture(page, evidenceDir, 'iss', '02-pass');
  return { feature: 'iss', live, pass, headline, where };
};

const DRIVERS = {
  home: driveHome,
  asteroids: driveAsteroids,
  earth: driveEarth,
  'space-weather': driveSpaceWeather,
  apod: driveApod,
  iss: driveIss,
};

const drive = async (feature) => {
  if (!DRIVERS[feature]) usage();
  const state = readState();
  if (!state) throw new Error('no verification instance is recorded. Run launch first.');
  if (!(await usable())) throw new Error('doctor would fail: the instance is not usable');

  mkdirSync(state.evidenceDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: 'en-US',
    timezoneId: 'America/New_York',
    viewport: { width: 1280, height: 800 },
    baseURL: BASE,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  try {
    const result = await DRIVERS[feature](page, state.evidenceDir);
    if (errors.length) throw new Error(`console errors: ${errors.join(' | ')}`);
    const reportPath = join(state.evidenceDir, feature, 'result.json');
    writeFileSync(reportPath, `${JSON.stringify({ ...result, errors, base: BASE }, null, 2)}\n`);
    console.log(
      JSON.stringify({ ok: true, evidenceDir: state.evidenceDir, reportPath, result }, null, 2),
    );
  } finally {
    await browser.close();
  }
};

const cleanup = async () => {
  const state = readState();
  if (!state) {
    console.log(JSON.stringify({ ok: true, cleaned: false, reason: 'nothing to clean' }, null, 2));
    return;
  }
  if (state.pid) {
    killTree(state.pid);
    const start = Date.now();
    while (pidAlive(state.pid) && Date.now() - start < 10_000) {
      await new Promise((r) => setTimeout(r, 200));
    }
    if (pidAlive(state.pid)) {
      try {
        process.kill(-state.pid, 'SIGKILL');
      } catch {
        try {
          process.kill(state.pid, 'SIGKILL');
        } catch {
          // Already gone.
        }
      }
    }
  }
  await waitFor(`port ${PORT} to close`, async () => !(await portOpen(PORT)), 15_000).catch(
    () => {},
  );
  if (state.persistTo && existsSync(state.persistTo)) {
    rmSync(state.persistTo, { recursive: true, force: true });
  }
  rmSync(STATE_FILE, { force: true });
  const evidenceStillThere = Boolean(state.evidenceDir && existsSync(state.evidenceDir));
  console.log(
    JSON.stringify(
      {
        ok: true,
        cleaned: true,
        pid: state.pid,
        persistRemoved: state.persistTo,
        evidenceDir: state.evidenceDir,
        evidenceStillThere,
      },
      null,
      2,
    ),
  );
  if (!evidenceStillThere) process.exit(1);
};

const main = async () => {
  const [command, arg] = process.argv.slice(2);
  if (command === 'launch') return launch();
  if (command === 'doctor') return doctor();
  if (command === 'drive') return drive(arg);
  if (command === 'cleanup') return cleanup();
  usage();
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
