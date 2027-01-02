#!/usr/bin/env node
/**
 * Drive Space This Week for verification.
 *
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs launch
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs doctor
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive <feature> [--viewport desktop|phone]
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-doctor
 *   node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive <feature> [--viewport desktop|phone]
 *
 * Features: home, asteroids, earth, space-weather, apod, iss
 * Viewports: desktop (1280x800, default) and phone (Playwright Pixel 7)
 * Local fixture commands are the default. live-* is read-only against https://spacethisweek.live.
 */
import { spawn, spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PORT = 8789;
const BASE = `http://127.0.0.1:${PORT}`;
const LIVE_BASE = 'https://spacethisweek.live';
const LIVE_GAP_MS = 750;
const STATE_DIR = join(tmpdir(), 'space-this-week-verify');
const STATE_FILE = join(STATE_DIR, 'current.json');
const LIVE_STATE_FILE = join(STATE_DIR, 'live-current.json');
const FIXTURE_NOW = '2026-12-12T09:00:00Z';
const SPACE_NOW = '2026-12-12T20:00:00Z';
const NASA_PICTURE_HOST = 'assets.science.nasa.gov';
const SAMPLE_PICTURE = readFileSync(join(ROOT, 'test/fixtures/epic/sample-thumb.jpg'));
const FEATURES = ['home', 'asteroids', 'earth', 'space-weather', 'apod', 'iss'];
const VIEWPORTS = ['desktop', 'phone'];
const PIXEL_7 = devices['Pixel 7'];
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
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs drive <${FEATURES.join('|')}> [--viewport desktop|phone]
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs cleanup
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-doctor
  node .cursor/skills/verify-space-this-week/helpers/verify-stw.mjs live-drive <${FEATURES.join('|')}> [--viewport desktop|phone]`);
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fetchJson = async (path, base = BASE) => {
  const response = await fetch(`${base}${path}`);
  const body = await response.json();
  return { status: response.status, body, headers: response.headers };
};

const headerCommit = (headers) => {
  const value = headers?.get?.('x-commit') ?? headers?.get?.('X-Commit') ?? null;
  return value && value.trim() ? value.trim() : null;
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

const descendantPids = (rootPid) => {
  const result = spawnSync('ps', ['-eo', 'pid=,ppid='], { encoding: 'utf8' });
  if (result.status !== 0) return new Set([rootPid]);
  const children = new Map();
  for (const line of result.stdout.split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;
    const pid = Number(parts[0]);
    const ppid = Number(parts[1]);
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }
  const found = new Set();
  const stack = [rootPid];
  while (stack.length) {
    const pid = stack.pop();
    if (found.has(pid)) continue;
    found.add(pid);
    for (const child of children.get(pid) ?? []) stack.push(child);
  }
  return found;
};

const listenPids = (port) => {
  const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
    encoding: 'utf8',
  });
  if (result.status !== 0 && !result.stdout) return [];
  return result.stdout
    .split('\n')
    .map((line) => Number(line.trim()))
    .filter((pid) => Number.isInteger(pid) && pid > 0);
};

const portOwnedBy = (rootPid, port) => {
  const owners = listenPids(port);
  if (owners.length === 0)
    return { owned: false, owners, reason: `nothing is listening on ${port}` };
  const tree = descendantPids(rootPid);
  const owned = owners.some((pid) => tree.has(pid));
  return {
    owned,
    owners,
    reason: owned
      ? null
      : `port ${port} is owned by pid ${owners.join(', ')}, not by verification pid ${rootPid}`,
  };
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
    portOwnedByUs: false,
    listenPids: [],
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

  const ownership = portOwnedBy(state.pid, PORT);
  report.listenPids = ownership.owners;
  report.portOwnedByUs = ownership.owned;
  if (!ownership.owned) {
    report.reason = ownership.reason;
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
    report.ok = apisOk && report.home.status === 200 && report.home.title && report.portOwnedByUs;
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

const waitForScene = async (page, minDrawCalls = 1) => {
  await page.locator('#scene').waitFor({ state: 'attached' });
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
  );
  const drawCalls = Number(await page.locator('#scene').getAttribute('data-draw-calls'));
  if (!(drawCalls >= minDrawCalls)) {
    throw new Error(`scene draw calls ${drawCalls}, expected at least ${minDrawCalls}`);
  }
};

const assertFitsScreen = async (page, viewport) => {
  const overflow = await page.evaluate(() => {
    const screen = Math.round(window.visualViewport?.width ?? window.innerWidth);
    return Math.max(document.documentElement.scrollWidth, window.innerWidth) - screen;
  });
  if (overflow > 0) throw new Error(`page is ${overflow}px wider than the screen`);
  const links = page.locator('.masthead nav a');
  if ((await links.count()) !== 5) throw new Error('masthead does not have five section links');
  if (viewport === 'phone') {
    const mark = page.locator('.masthead__mark');
    if (!(await mark.isVisible())) throw new Error('phone masthead mark is not visible');
  }
};

const capture = async (page, evidenceDir, feature, viewport, name) => {
  const dir = join(evidenceDir, feature, viewport);
  mkdirSync(dir, { recursive: true });
  const screenshot = join(dir, `${name}.png`);
  const aria = join(dir, `${name}.aria.txt`);
  await page.screenshot({ path: screenshot, fullPage: false });
  writeFileSync(aria, await page.locator('body').ariaSnapshot());
  return { screenshot, aria };
};

const driveHome = async (page, evidenceDir, viewport) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/`);
  await page.locator('#card-asteroids [data-headline]').waitFor();
  const headline = await page.locator('#card-asteroids [data-headline]').innerText();
  if (!HEADLINE.test(headline)) throw new Error(`unexpected asteroids headline: ${headline}`);
  const earth = await page.locator('#card-earth [data-headline]').innerText();
  if (earth !== EARTH_HEADLINE) throw new Error(`unexpected earth headline: ${earth}`);
  await waitForScene(page);
  await assertFitsScreen(page, viewport);
  const before = await capture(page, evidenceDir, 'home', viewport, '01-headlines');
  await page.locator('#card-asteroids').click();
  await page.waitForURL(/\/asteroids$/);
  await page.locator('h1').waitFor();
  const afterHeadline = await page.locator('h1').innerText();
  if (!HEADLINE.test(afterHeadline)) throw new Error(`asteroids page headline: ${afterHeadline}`);
  await assertFitsScreen(page, viewport);
  const after = await capture(page, evidenceDir, 'home', viewport, '02-asteroids');
  return { feature: 'home', viewport, before, after, headline };
};

const driveAsteroids = async (page, evidenceDir, viewport) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/asteroids`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (!HEADLINE.test(headline)) throw new Error(`unexpected headline: ${headline}`);
  const freshness = page.locator('#freshness');
  if ((await freshness.getAttribute('data-state')) !== 'fresh') {
    throw new Error(`freshness state ${await freshness.getAttribute('data-state')}`);
  }
  const freshnessText = await freshness.innerText();
  if (!freshnessText.includes('Data as of Sat, Dec 12, 3:10 AM EST')) {
    throw new Error(`freshness copy ${freshnessText}`);
  }
  await waitForScene(page, 6);
  const rows = page.locator('#flyby-list .entry');
  if ((await rows.count()) !== 73) throw new Error(`expected 73 flybys, got ${await rows.count()}`);
  await assertFitsScreen(page, viewport);
  const list = await capture(page, evidenceDir, 'asteroids', viewport, '01-list');
  await page.getByRole('button', { name: /^2010 VQ/ }).click();
  await page.locator('#detail-name').waitFor();
  const name = await page.locator('#detail-name').innerText();
  if (name !== '2010 VQ') throw new Error(`detail name ${name}`);
  const detail = await page.locator('#detail').innerText();
  if (!detail.includes('Will not hit Earth.')) throw new Error('detail missing calm impact copy');
  const selectedId = new URL(page.url()).searchParams.get('id');
  if (selectedId !== '2010 VQ') throw new Error(`address id after select: ${selectedId}`);
  const selected = await capture(page, evidenceDir, 'asteroids', viewport, '02-detail');

  await page.getByRole('button', { name: 'Close details' }).click();
  await page.locator('#detail-name').waitFor({ state: 'detached' });
  if (new URL(page.url()).searchParams.has('id'))
    throw new Error('id stayed in the address after close');
  const closed = await capture(page, evidenceDir, 'asteroids', viewport, '03-closed');

  await page.goto(`${BASE}/asteroids?id=${encodeURIComponent('2010 VQ')}`);
  await page.locator('#detail-name').waitFor();
  await waitForScene(page, 6);
  const sharedName = await page.locator('#detail-name').innerText();
  if (sharedName !== '2010 VQ') throw new Error(`shared link detail name ${sharedName}`);
  const shared = await capture(page, evidenceDir, 'asteroids', viewport, '04-shared-link');

  await page.goto(`${BASE}/asteroids?id=not-this-week`);
  await page.locator('#flyby-list .entry').first().waitFor();
  await waitForScene(page, 6);
  const unknownHeadline = await page.locator('h1').innerText();
  if (!HEADLINE.test(unknownHeadline)) throw new Error(`unknown id headline: ${unknownHeadline}`);
  const emptyDetail = await page.locator('#detail').innerText();
  if (!emptyDetail.includes('Pick an asteroid')) {
    throw new Error(`unknown id opened a detail: ${emptyDetail}`);
  }
  if ((await page.locator('#detail-name').count()) !== 0) {
    throw new Error('unknown id selected an asteroid');
  }
  const unknown = await capture(page, evidenceDir, 'asteroids', viewport, '05-unknown-id');
  return {
    feature: 'asteroids',
    viewport,
    list,
    selected,
    closed,
    shared,
    unknown,
    headline,
    name,
    selectedId,
    sharedName,
  };
};

const driveEarth = async (page, evidenceDir, viewport) => {
  await page.clock.setFixedTime(new Date(FIXTURE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/earth`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== EARTH_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await waitForScene(page, 4);
  if ((await page.locator('#event-list .entry').count()) !== 42) {
    throw new Error(`expected 42 events, got ${await page.locator('#event-list .entry').count()}`);
  }
  await assertFitsScreen(page, viewport);
  const globe = await capture(page, evidenceDir, 'earth', viewport, '01-globe');
  await page.getByRole('button', { name: /^Tropical Cyclone Bertrand/ }).click();
  await page.locator('#detail-name').waitFor();
  const name = await page.locator('#detail-name').innerText();
  if (name !== 'Tropical Cyclone Bertrand') throw new Error(`detail name ${name}`);
  const selected = await capture(page, evidenceDir, 'earth', viewport, '02-storm');
  await page.getByText('Latest photo', { exact: true }).click();
  await page.locator('#photo-img').waitFor();
  const photo = await capture(page, evidenceDir, 'earth', viewport, '03-photo');
  return { feature: 'earth', viewport, globe, selected, photo, headline, name };
};

const driveSpaceWeather = async (page, evidenceDir, viewport) => {
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/space-weather`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== SPACE_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await waitForScene(page);
  if ((await page.locator('#eruption-list .entry').count()) !== 15) {
    throw new Error(
      `expected 15 eruptions, got ${await page.locator('#eruption-list .entry').count()}`,
    );
  }
  await assertFitsScreen(page, viewport);
  const sun = await capture(page, evidenceDir, 'space-weather', viewport, '01-sun');
  await page.getByText('Aurora tonight', { exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-view') === 'aurora',
  );
  const aurora = await page.locator('#aurora-title').innerText();
  if (aurora !== 'Unlikely') throw new Error(`aurora answer ${aurora}`);
  const auroraShot = await capture(page, evidenceDir, 'space-weather', viewport, '02-aurora');
  return { feature: 'space-weather', viewport, sun, auroraShot, headline, aurora };
};

const driveApod = async (page, evidenceDir, viewport) => {
  await stubNasaPictures(page);
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/apod`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== PICTURE_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await waitForScene(page);
  await page.locator('#detail-name').waitFor();
  const title = await page.locator('#detail-name').innerText();
  if (title !== "Phaethon's Brood") throw new Error(`picture title ${title}`);
  if ((await page.locator('#archive-list .entry').count()) !== 30) {
    throw new Error(
      `expected 30 archive rows, got ${await page.locator('#archive-list .entry').count()}`,
    );
  }
  await assertFitsScreen(page, viewport);
  const gallery = await capture(page, evidenceDir, 'apod', viewport, '01-gallery');
  await page
    .locator('#archive-list .entry')
    .filter({ hasText: 'Asteroids Didymos and Dimorphos After Impact' })
    .click();
  await page.locator('#detail-name').waitFor();
  const older = await page.locator('#detail-name').innerText();
  if (older !== 'Asteroids Didymos and Dimorphos After Impact') {
    throw new Error(`older picture ${older}`);
  }
  const archive = await capture(page, evidenceDir, 'apod', viewport, '02-archive');
  return { feature: 'apod', viewport, gallery, archive, headline, title, older };
};

const driveIss = async (page, evidenceDir, viewport) => {
  await page.clock.setFixedTime(new Date(SPACE_NOW));
  await skipTours(page);
  await page.goto(`${BASE}/iss`);
  await page.locator('h1').waitFor();
  const headline = await page.locator('h1').innerText();
  if (headline !== ISS_HEADLINE) throw new Error(`unexpected headline: ${headline}`);
  await waitForScene(page, 6);
  const station = await page.locator('#scene').getAttribute('data-station');
  const follow = await page.locator('#scene').getAttribute('data-follow');
  if (station !== 'in-view') throw new Error(`station ${station}`);
  if (follow !== 'on') throw new Error(`follow ${follow}`);
  await assertFitsScreen(page, viewport);
  const live = await capture(page, evidenceDir, 'iss', viewport, '01-live');
  await page.locator('#pass-list button.entry').click();
  await page.locator('#station-title').waitFor();
  const where = await page.locator('#station-title').innerText();
  if (where !== 'Over New York') throw new Error(`pass view ${where}`);
  const pass = await capture(page, evidenceDir, 'iss', viewport, '02-pass');
  return { feature: 'iss', viewport, live, pass, headline, where };
};

const DRIVERS = {
  home: driveHome,
  asteroids: driveAsteroids,
  earth: driveEarth,
  'space-weather': driveSpaceWeather,
  apod: driveApod,
  iss: driveIss,
};

const parseDriveArgs = (argv) => {
  const feature = argv[0];
  let viewport = 'desktop';
  for (let i = 1; i < argv.length; i += 1) {
    if (argv[i] === '--viewport') {
      viewport = argv[i + 1];
      i += 1;
      continue;
    }
    usage();
  }
  if (!DRIVERS[feature] || !VIEWPORTS.includes(viewport)) usage();
  return { feature, viewport };
};

const contextOptions = (viewport, videoDir, baseURL = BASE) => {
  const size = viewport === 'phone' ? PIXEL_7.viewport : { width: 1280, height: 800 };
  const common = {
    locale: 'en-US',
    timezoneId: 'America/New_York',
    baseURL,
    recordVideo: { dir: videoDir, size },
  };
  if (viewport === 'phone') {
    return {
      ...common,
      userAgent: PIXEL_7.userAgent,
      viewport: PIXEL_7.viewport,
      deviceScaleFactor: PIXEL_7.deviceScaleFactor,
      isMobile: PIXEL_7.isMobile,
      hasTouch: PIXEL_7.hasTouch,
      screen: PIXEL_7.screen,
    };
  }
  return { ...common, viewport: size };
};

const resetVideoDir = (videoDir) => {
  rmSync(videoDir, { recursive: true, force: true });
  mkdirSync(videoDir, { recursive: true });
};

const collectVideo = (videoDir, dest) => {
  if (!existsSync(videoDir)) return null;
  const files = readdirSync(videoDir)
    .filter((name) => name.endsWith('.webm'))
    .map((name) => ({ name, mtime: statSync(join(videoDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (files.length === 0) return null;
  renameSync(join(videoDir, files[0].name), dest);
  rmSync(videoDir, { recursive: true, force: true });
  return dest;
};

const isHandledNasaPictureError = (message) => {
  const text = message.text();
  const url = message.location()?.url ?? '';
  return text.includes('Failed to load resource') && url.includes('assets.science.nasa.gov');
};

const drive = async (argv) => {
  const { feature, viewport } = parseDriveArgs(argv);
  const state = readState();
  if (!state) throw new Error('no verification instance is recorded. Run launch first.');
  if (!(await usable())) throw new Error('doctor would fail: the instance is not usable');
  const ownership = portOwnedBy(state.pid, PORT);
  if (!ownership.owned) throw new Error(ownership.reason);

  mkdirSync(state.evidenceDir, { recursive: true });
  const shotDir = join(state.evidenceDir, feature, viewport);
  mkdirSync(shotDir, { recursive: true });
  const videoTmp = join(shotDir, 'video-tmp');
  resetVideoDir(videoTmp);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext(contextOptions(viewport, videoTmp));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  try {
    const result = await DRIVERS[feature](page, state.evidenceDir, viewport);
    if (errors.length) throw new Error(`console errors: ${errors.join(' | ')}`);
    await context.close();
    const video = collectVideo(videoTmp, join(shotDir, 'drive.webm'));
    const reportPath = join(shotDir, 'result.json');
    writeFileSync(
      reportPath,
      `${JSON.stringify({ ...result, errors, base: BASE, viewport, video }, null, 2)}\n`,
    );
    console.log(
      JSON.stringify(
        { ok: true, evidenceDir: state.evidenceDir, reportPath, video, result },
        null,
        2,
      ),
    );
  } catch (error) {
    await context.close().catch(() => {});
    collectVideo(videoTmp, join(shotDir, 'drive-failed.webm'));
    throw error;
  } finally {
    await browser.close();
  }
};

const liveGet = async (path) => {
  const response = await fetch(`${LIVE_BASE}${path}`, { method: 'GET', redirect: 'follow' });
  const commit = headerCommit(response.headers);
  const contentType = response.headers.get('content-type') ?? '';
  let body = null;
  if (contentType.includes('application/json')) {
    body = await response.json();
  } else {
    body = await response.text();
  }
  return { status: response.status, body, commit, url: response.url };
};

const liveDoctor = async () => {
  const report = {
    ok: false,
    mode: 'live-read-only',
    base: LIVE_BASE,
    commit: null,
    commitHeader: 'absent',
    home: null,
    apis: {},
    reason: null,
  };

  try {
    const home = await liveGet('/');
    report.home = {
      status: home.status,
      title: typeof home.body === 'string' && home.body.includes('<title>Space This Week</title>'),
    };
    if (home.commit) {
      report.commit = home.commit;
      report.commitHeader = 'present';
    }
    await sleep(LIVE_GAP_MS);

    const summary = await liveGet('/api/summary');
    report.apis['/api/summary'] = {
      status: summary.status,
      ok: summary.body?.ok === true,
      features: Object.keys(summary.body?.summary ?? {}),
    };
    if (summary.commit && !report.commit) {
      report.commit = summary.commit;
      report.commitHeader = 'present';
    }

    for (const path of API_PATHS) {
      await sleep(LIVE_GAP_MS);
      const answer = await liveGet(path);
      report.apis[path] = {
        status: answer.status,
        ok: answer.body?.ok === true,
        fetchedAt: answer.body?.payload?.fetchedAt ?? null,
        reason: answer.body?.ok === true ? null : (answer.body?.reason ?? null),
      };
      if (answer.commit && !report.commit) {
        report.commit = answer.commit;
        report.commitHeader = 'present';
      }
    }

    const apisOk = Object.values(report.apis).every((entry) => entry.ok);
    report.ok = report.home.status === 200 && report.home.title && apisOk;
    if (!report.ok) report.reason = 'the live site responded but a page or API was not usable';
  } catch (error) {
    report.reason = String(error);
  }

  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
};

const LIVE_ROUTES = {
  home: '/',
  asteroids: '/asteroids',
  earth: '/earth',
  'space-weather': '/space-weather',
  apod: '/apod',
  iss: '/iss',
};

const LIVE_LIST = {
  asteroids: '#flyby-list .entry',
  earth: '#event-list .entry',
  'space-weather': '#eruption-list .entry',
  apod: '#archive-list .entry',
  iss: '#pass-list .entry',
};

const isLoadingCopy = (text) => /^(Checking|Finding|Fetching)\b/i.test(text.trim());

const waitForLiveHeadline = async (page) => {
  await page.locator('h1').waitFor();
  await page.waitForFunction(() => {
    const text = document.querySelector('h1')?.textContent?.trim() ?? '';
    return text.length > 0 && !/^(Checking|Finding|Fetching)\b/i.test(text);
  });
  const headline = await page.locator('h1').innerText();
  if (isLoadingCopy(headline)) throw new Error(`headline still loading: ${headline}`);
  return headline;
};

const waitForLiveHomeCards = async (page) => {
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll('[data-headline]')];
    return (
      cards.length === 5 &&
      cards.every((card) => {
        const text = card.textContent?.trim() ?? '';
        return text.length > 0 && !/^(Checking|Finding|Fetching)\b/i.test(text);
      })
    );
  });
};

const waitForLiveScene = async (page, feature) => {
  try {
    await page.waitForFunction(
      () => document.querySelector('#scene')?.getAttribute('data-ready') === 'true',
      null,
      { timeout: 20_000 },
    );
  } catch (error) {
    const homeWithoutCanvas =
      feature === 'home' && (await page.locator('#scene canvas').count()) === 0;
    if (homeWithoutCanvas) return;
    const fallback = page.locator('#scene-fallback');
    const fallbackKids =
      (await fallback.count()) > 0 ? await fallback.evaluate((el) => el.childElementCount) : 0;
    if (fallbackKids === 0) throw error;
  }
};

const liveDriveFeature = async (page, evidenceDir, feature, viewport) => {
  await skipTours(page);
  const route = LIVE_ROUTES[feature];
  await page.goto(`${LIVE_BASE}${route}`);
  const headline = await waitForLiveHeadline(page);
  if (feature === 'home') {
    await waitForLiveHomeCards(page);
    await waitForLiveScene(page, feature);
  } else {
    await waitForLiveScene(page, feature);
  }
  if (feature === 'iss') {
    await page.waitForFunction(() => {
      const text = document.querySelector('#sightings-title')?.textContent?.trim() ?? '';
      return text.length > 0 && text !== 'Working it out…';
    });
  }
  await assertFitsScreen(page, viewport);
  const opened = await capture(page, evidenceDir, feature, viewport, '01-open');

  let selected = null;
  const list = LIVE_LIST[feature];
  if (list && (await page.locator(list).count()) > 0) {
    await sleep(LIVE_GAP_MS);
    const rows = page.locator(list);
    const count = await rows.count();
    const index = feature === 'apod' && count > 1 ? 1 : 0;
    const row = rows.nth(index);
    const clickable =
      feature === 'iss'
        ? page.locator('#pass-list button.entry').first()
        : (await row.evaluate((el) => el.tagName === 'BUTTON'))
          ? row
          : row.locator('button').first();
    if ((await clickable.count()) === 0) {
      if (feature === 'iss') {
        selected = null;
      } else {
        throw new Error(`no clickable live row for ${feature}`);
      }
    } else {
      const before =
        (await page.locator('#detail-name').count()) > 0
          ? await page.locator('#detail-name').innerText()
          : '';
      await clickable.click();
      if (feature === 'iss') {
        await page.waitForFunction(() => {
          const pressed = document.querySelector('#pass-list button.entry[aria-pressed="true"]');
          const clock = document.querySelector('#clock')?.textContent?.trim() ?? '';
          return Boolean(pressed) && clock.length > 0 && !/^Live\b/.test(clock);
        });
      } else {
        await page.locator('#detail-name').waitFor({ timeout: 10_000 });
        if (before && !(feature === 'apod' && count === 1)) {
          await page.waitForFunction(
            (previous) => {
              const text = document.querySelector('#detail-name')?.textContent?.trim() ?? '';
              return text.length > 0 && text !== previous;
            },
            before,
            { timeout: 10_000 },
          );
        }
      }
      selected = await capture(page, evidenceDir, feature, viewport, '02-select');
    }
  } else if (feature === 'home') {
    await sleep(LIVE_GAP_MS);
    await page.locator('#card-asteroids').click();
    await page.waitForURL(/\/asteroids\/?$/);
    await waitForLiveHeadline(page);
    selected = await capture(page, evidenceDir, feature, viewport, '02-asteroids');
  }

  return { feature, viewport, mode: 'live-read-only', route, headline, opened, selected };
};

const liveDrive = async (argv) => {
  const { feature, viewport } = parseDriveArgs(argv);
  const runId = `live-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const evidenceDir = join(STATE_DIR, runId);
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(
    LIVE_STATE_FILE,
    `${JSON.stringify({ runId, evidenceDir, base: LIVE_BASE, startedAt: new Date().toISOString() }, null, 2)}\n`,
  );

  const shotDir = join(evidenceDir, feature, viewport);
  mkdirSync(shotDir, { recursive: true });
  const videoTmp = join(shotDir, 'video-tmp');
  resetVideoDir(videoTmp);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext(contextOptions(viewport, videoTmp, LIVE_BASE));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (feature === 'apod' && isHandledNasaPictureError(message)) return;
    errors.push(message.text());
  });

  try {
    const result = await liveDriveFeature(page, evidenceDir, feature, viewport);
    if (errors.length) throw new Error(`console errors: ${errors.join(' | ')}`);
    await context.close();
    const video = collectVideo(videoTmp, join(shotDir, 'drive.webm'));
    const reportPath = join(shotDir, 'result.json');
    writeFileSync(
      reportPath,
      `${JSON.stringify({ ...result, errors, base: LIVE_BASE, viewport, video }, null, 2)}\n`,
    );
    console.log(JSON.stringify({ ok: true, evidenceDir, reportPath, video, result }, null, 2));
  } catch (error) {
    await context.close().catch(() => {});
    collectVideo(videoTmp, join(shotDir, 'drive-failed.webm'));
    throw error;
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
  const evidenceStillThere = Boolean(state.evidenceDir && existsSync(state.evidenceDir));
  const portClosed = !(await portOpen(PORT));
  if (portClosed) {
    if (state.persistTo && existsSync(state.persistTo)) {
      rmSync(state.persistTo, { recursive: true, force: true });
    }
    rmSync(STATE_FILE, { force: true });
  }
  console.log(
    JSON.stringify(
      {
        ok: evidenceStillThere && portClosed,
        cleaned: portClosed,
        pid: state.pid,
        persistRemoved: portClosed ? state.persistTo : null,
        evidenceDir: state.evidenceDir,
        evidenceStillThere,
        portClosed,
        stateKept: !portClosed,
      },
      null,
      2,
    ),
  );
  if (!evidenceStillThere || !portClosed) process.exit(1);
};

const main = async () => {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'launch') return launch();
  if (command === 'doctor') return doctor();
  if (command === 'drive') return drive(rest);
  if (command === 'cleanup') return cleanup();
  if (command === 'live-doctor') return liveDoctor();
  if (command === 'live-drive') return liveDrive(rest);
  usage();
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
