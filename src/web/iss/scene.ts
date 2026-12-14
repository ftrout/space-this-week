// The globe on the space station page: the Earth lit as it is at the time on
// the timeline, the station at its real height, its path for the lap before
// and the lap after, the edge of what the crew can see, and the visitor's
// place. Loaded on demand, after the headline and the panel are on screen.
//
// Rendering is on demand: a frame is drawn only when something changed (about
// once a second while the page keeps time with the clock), and never while
// the tab is hidden or the canvas is off screen.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Line,
  LineBasicMaterial,
  LineLoop,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Sphere,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EARTH_RADIUS_KM } from '../../shared/constants.ts';
import { circleAround, type LatLon } from '../../shared/geo.ts';
import { h } from '../lib/dom.ts';
import { createGlobe, globePoint } from '../lib/globe.ts';
import { siderealAngleDeg } from '../../shared/sky.ts';
import {
  createGlow,
  createSky,
  createStars,
  DEG,
  MAX_PIXEL_RATIO,
  placeLabel as besideMarker,
  readTokens,
} from '../lib/scene-parts.ts';

/** A point on the station's path. */
export interface TrackPoint extends LatLon {
  altKm: number;
}

/** Everything that changes with the time on the timeline. */
export interface IssFrame {
  /** The moment this frame shows, Unix ms. */
  ms: number;
  station: TrackPoint & { sunlit: boolean };
  /** The lap before, oldest first, ending at the station. */
  past: readonly TrackPoint[];
  /** The lap after, starting at the station. */
  next: readonly TrackPoint[];
  /** Where the Sun is overhead. */
  sun: LatLon;
  /** How far the crew can see, as an angle at Earth's centre. */
  horizonDeg: number;
}

export type IssTarget = 'station' | 'place';

export interface IssSceneOptions {
  container: HTMLElement;
  /** Layer for text labels. */
  labels: HTMLElement;
  frame: IssFrame;
  place: LatLon;
  placeName: string;
  reducedMotion: boolean;
  /** Keep the station in the middle as it moves (not with reduced motion). */
  follow: boolean;
  /** Pixels on the right covered by UI, so the globe centres in what is left. */
  insetRight?: () => number;
  /** Pixels at the top covered by the headline (phone layout). */
  insetTop?: () => number;
  /** Pixels at the bottom covered by the legend (phone layout). */
  insetBottom?: () => number;
  /** A tap on the globe: the visitor chose a new place. */
  onPickPlace?: (place: LatLon) => void;
}

export interface IssSceneApi {
  setFrame(frame: IssFrame): void;
  setPlace(place: LatLon, name: string): void;
  /** Keep the station in the middle from now on, or stop doing so. */
  setFollow(on: boolean): void;
  /** Fit the globe again after something that covers the scene came or went. */
  refit(): void;
  /** Turn the globe to the station or the place, from near or far. */
  lookAt(target: IssTarget, zoom: 'wide' | 'close', instant?: boolean): void;
  dispose(): void;
}

const FOV = 32;
/** The path and the ring float just above the surface (Earth's radius is 1). */
const RING_RADIUS = 1.004;
const GLOW_REACH = 1.045;
/** The globe, the station's height and a little air, for fitting it in the view. */
const FIT_RADIUS = 1.14;
const FLIGHT_MS = 1400;
/** The camera never looks straight down a pole: "up" must stay meaningful. */
const MAX_VIEW_LATITUDE = 62;
const TRACK_MAX_POINTS = 512;
const RING_POINTS = 96;
/** A label this close to the station's (CSS pixels) is hidden rather than overlap it. */
const LABEL_CLEARANCE = 44;

const vec = globePoint;
const orbitRadius = (altKm: number): number => 1 + altKm / EARTH_RADIUS_KM;

export function createIssScene(o: IssSceneOptions): IssSceneApi {
  const { container } = o;
  const tokens = readTokens();
  const { token, number } = tokens;
  const ink = new Color(token('--color-ink'));

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setClearColor(new Color(token('--color-bg')));
  // Asking the GPU "did that shader compile?" makes the page wait for the
  // answer. Worth it while developing, not on a visitor's phone.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  container.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 400);
  const disposables: { dispose(): void }[] = [renderer];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Earth ------------------------------------------------------------------
  // The map is drawn in its own step during start-up (see "First frame").
  const globe = createGlobe(track, tokens, renderer);
  const earth = globe.mesh;
  // The Milky Way where it really is behind the globe, turned with the timeline.
  const sky = createSky(track, tokens);
  scene.add(
    earth,
    createGlow(
      track,
      1,
      new Color(token('--scene-atmosphere')),
      number('--scene-globe-glow-opacity'),
      GLOW_REACH,
    ),
    createStars(track, tokens),
    sky.mesh,
  );

  // --- The station's path, the ring and the line down to the ground ------------
  // All four lines use the same small shader; only their brightness differs.
  const lineMaterial = (color: Color, opacity: number): LineBasicMaterial =>
    track(new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  function makeLine(points: number, material: LineBasicMaterial, loop = false): Line {
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points * 3), 3));
    geometry.setDrawRange(0, 0);
    const line = loop ? new LineLoop(geometry, material) : new Line(geometry, material);
    line.frustumCulled = false;
    return line;
  }
  const nextLine = makeLine(TRACK_MAX_POINTS, lineMaterial(ink, number('--scene-orbit-opacity')));
  const pastLine = makeLine(
    TRACK_MAX_POINTS,
    lineMaterial(ink, number('--scene-orbit-past-opacity')),
  );
  const ring = makeLine(RING_POINTS, lineMaterial(ink, number('--scene-footprint-opacity')), true);
  const plumb = makeLine(2, lineMaterial(ink, number('--scene-orbit-past-opacity')));
  scene.add(pastLine, nextLine, ring, plumb);

  const tmp = new Vector3();
  function fill(line: Line, points: readonly Vector3[]): void {
    const attribute = line.geometry.attributes['position'] as BufferAttribute;
    const count = Math.min(points.length, attribute.count);
    for (let i = 0; i < count; i++) attribute.setXYZ(i, points[i]!.x, points[i]!.y, points[i]!.z);
    attribute.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
  }

  // --- Camera and controls ----------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.6;
  controls.maxDistance = 9;
  controls.minPolarAngle = (90 - 80) * DEG;
  controls.maxPolarAngle = (90 + 80) * DEG;

  let width = 1;
  let height = 1;
  let inset = 0;
  let insetTop = 0;
  let insetBottom = 0;

  /** Camera distance at which the whole globe fits the free part of the view. */
  function fitDistance(): number {
    const tanV = Math.tan((FOV / 2) * DEG);
    const freeV = Math.max(0.2, (height - insetTop - insetBottom) / height);
    const freeH = Math.max(0.2, (width - inset) / width);
    const half = Math.atan(Math.min(tanV * freeV, tanV * (width / height) * freeH));
    return Math.min(controls.maxDistance, FIT_RADIUS / Math.sin(half));
  }
  const closeDistance = (): number => Math.min(5, Math.max(2.3, fitDistance() * 0.6));

  // --- State ------------------------------------------------------------------
  let frameData = o.frame;
  let place = o.place;
  let follow = o.follow && !o.reducedMotion;
  let zoom: 'wide' | 'close' = 'wide';
  let raf = 0;
  let pageVisible = !document.hidden;
  let onScreen = true;
  let disposed = false;
  let firstFrame = true;
  let prepared = false;
  /** The visitor has zoomed by hand, so resizing must not undo it. */
  let userZoomed = false;
  let flight: {
    start: number;
    from: Vector3;
    turn: Quaternion;
    fromDistance: number;
    toDistance: number;
  } | null = null;
  const identity = new Quaternion();
  const partial = new Quaternion();
  const stationAt = new Vector3();

  /** The direction to look from to have a place in the middle of the view. */
  const viewOf = (p: LatLon, out: Vector3): Vector3 =>
    vec(
      { lat: Math.min(MAX_VIEW_LATITUDE, Math.max(-MAX_VIEW_LATITUDE, p.lat)), lon: p.lon },
      1,
      out,
    );

  camera.position.copy(viewOf(frameData.station, tmp)).multiplyScalar(6);

  function applyFrame(): void {
    const { ms, station, past, next, sun, horizonDeg } = frameData;
    vec(sun, 1, globe.sunDirection);
    sky.alignWithEarth(siderealAngleDeg(ms));
    vec(station, orbitRadius(station.altKm), stationAt);
    fill(
      nextLine,
      next.map((p) => vec(p, orbitRadius(p.altKm))),
    );
    fill(
      pastLine,
      past.map((p) => vec(p, orbitRadius(p.altKm))),
    );
    fill(
      ring,
      circleAround(station, horizonDeg, RING_POINTS).map((p) => vec(p, RING_RADIUS)),
    );
    fill(plumb, [vec(station, 1), stationAt.clone()]);
    if (follow && !flight) {
      // Measured first: copying the direction in would make the length 1.
      const distance = camera.position.length();
      camera.position.copy(viewOf(station, tmp)).setLength(distance);
    }
  }

  // --- Labels and markers (DOM, so they stay crisp) ---------------------------
  const stationDot = h('span', { class: 'station-dot', hidden: true });
  const stationLabel = h('span', { class: 'scene-label scene-label--body', hidden: true }, 'ISS');
  const placeMarker = h('span', { class: 'scene-marker', hidden: true });
  const placeLabel = h(
    'span',
    { class: 'scene-label scene-label--select', hidden: true },
    o.placeName,
  );
  o.labels.append(placeMarker, placeLabel, stationDot, stationLabel);

  /** Scene position -> pixel position, or null when out of view. */
  function toScreen(v: Vector3): { x: number; y: number } | null {
    v.project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  }
  /** True when the globe is between the camera and a point above its surface. */
  function behindEarth(point: Vector3): boolean {
    const c = camera.position;
    const dx = point.x - c.x;
    const dy = point.y - c.y;
    const dz = point.z - c.z;
    const t = -(c.x * dx + c.y * dy + c.z * dz) / (dx * dx + dy * dy + dz * dz);
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(c.x + t * dx, c.y + t * dy, c.z + t * dz) < 1;
  }
  /** Labels sit beside their marker; the station's sits above its path instead. */
  const move = (el: HTMLElement, p: { x: number; y: number }, shift = ''): void => {
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)${shift}`;
  };

  function placeLabels(): void {
    const station = behindEarth(stationAt) ? null : toScreen(tmp.copy(stationAt));
    stationDot.hidden = stationLabel.hidden = !station;
    stationDot.dataset['light'] = frameData.station.sunlit ? 'sun' : 'shadow';
    if (station) {
      move(stationDot, station);
      besideMarker(stationLabel, station, width, ' translateY(-160%)');
    }
    // A point on the surface faces the camera when (point . camera) > 1.
    const facing = vec(place, 1, tmp).dot(camera.position) > 1.02;
    const spot = facing ? toScreen(tmp) : null;
    placeMarker.hidden = !spot;
    placeLabel.hidden =
      !spot ||
      (!!station &&
        Math.abs(spot.y - station.y) < 14 &&
        spot.x - station.x > -LABEL_CLEARANCE * 2 &&
        spot.x - station.x < LABEL_CLEARANCE);
    if (spot) {
      move(placeMarker, spot);
      besideMarker(placeLabel, spot, width);
    }
    // Read by the browser tests: is the station on the side facing the visitor?
    container.dataset['station'] = station ? 'in-view' : 'behind';
  }

  // --- Render loop --------------------------------------------------------------
  const ease = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

  function frame(now: number): void {
    raf = 0;
    if (disposed || !prepared) return;
    if (flight) {
      const k = Math.min(1, (now - flight.start) / FLIGHT_MS);
      const e = ease(k);
      // Swing around the globe along the shortest arc, never through it.
      camera.position
        .copy(flight.from)
        .applyQuaternion(partial.slerpQuaternions(identity, flight.turn, e))
        .setLength(flight.fromDistance + (flight.toDistance - flight.fromDistance) * e);
      if (k === 1) {
        flight = null;
        controls.enabled = true;
      }
    }
    // Turning feels the same at any zoom: slower when close to the surface.
    controls.rotateSpeed = Math.min(0.7, Math.max(0.12, (camera.position.length() - 1) / 5));
    const moving = controls.update();
    if (firstFrame) {
      // The first time a shader is used, three.js asks the graphics process
      // about it and waits for the answer. Asked after the globe is drawn,
      // that wait is as long as drawing a globe that fills the screen for the
      // first time. So the small things go first, on their own; this pass is
      // drawn over before anyone sees it.
      earth.visible = false;
      renderer.render(scene, camera);
      earth.visible = true;
    }
    renderer.render(scene, camera);
    placeLabels();
    if (firstFrame) {
      firstFrame = false;
      // Read by the browser tests to confirm something was actually drawn.
      container.dataset['drawCalls'] = String(renderer.info.render.calls);
      container.dataset['ready'] = 'true';
      void sky.load().then(schedule);
    }
    if (moving || flight) schedule();
  }
  function schedule(): void {
    if (!raf && pageVisible && onScreen && !disposed) raf = requestAnimationFrame(frame);
  }

  // --- Size ---------------------------------------------------------------------
  function resize(): void {
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    inset = Math.min(width * 0.6, o.insetRight?.() ?? 0);
    insetTop = Math.min(height * 0.5, o.insetTop?.() ?? 0);
    insetBottom = Math.min(height * 0.3, o.insetBottom?.() ?? 0);
    renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Shift the picture so the globe is centred in the part of the view that
    // the panel, headline and legend do not cover.
    const shiftY = (insetBottom - insetTop) / 2;
    if (inset > 0 || shiftY !== 0) {
      camera.setViewOffset(width, height, inset / 2, shiftY, width, height);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (!userZoomed && !flight) {
      camera.position.setLength(zoom === 'wide' ? fitDistance() : closeDistance());
    }
    schedule();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  const visibility = (): void => {
    pageVisible = !document.hidden;
    schedule();
  };
  document.addEventListener('visibilitychange', visibility);
  const intersection = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    schedule();
  });
  intersection.observe(container);

  // --- Moving the camera ----------------------------------------------------------
  function fly(to: Vector3, toDistance: number, instant: boolean): void {
    if (instant) {
      flight = null;
      camera.position.copy(to).setLength(toDistance);
      controls.enabled = true;
    } else {
      const from = camera.position.clone();
      flight = {
        start: performance.now(),
        from,
        turn: new Quaternion().setFromUnitVectors(from.clone().normalize(), to),
        fromDistance: from.length(),
        toDistance,
      };
      controls.enabled = false;
    }
    schedule();
  }

  // --- Input ----------------------------------------------------------------------
  // Once the visitor turns the globe themselves, it stops following the station.
  controls.addEventListener('start', () => {
    follow = false;
    userZoomed = true;
    container.dataset['follow'] = 'off';
  });
  controls.addEventListener('change', schedule);

  const raycaster = new Raycaster();
  const unitSphere = new Sphere(new Vector3(), 1);
  /** The place on the globe under a pixel position, or null for the sky. */
  function placeAt(x: number, y: number): LatLon | null {
    raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), camera);
    const hit = raycaster.ray.intersectSphere(unitSphere, tmp);
    if (!hit) return null;
    return {
      lat: Math.asin(Math.min(1, Math.max(-1, hit.y))) / DEG,
      lon: Math.atan2(hit.x, hit.z) / DEG,
    };
  }
  const local = (e: PointerEvent): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent): void => {
    down = local(e);
  };
  const onUp = (e: PointerEvent): void => {
    const p = local(e);
    // A press that did not move is a tap; anything else was a drag.
    if (down && Math.hypot(p.x - down.x, p.y - down.y) < 6 && !flight) {
      const spot = placeAt(p.x, p.y);
      if (spot) o.onPickPlace?.(spot);
    }
    down = null;
  };

  // Keyboard: arrows turn the globe, plus and minus zoom.
  const onKey = (e: KeyboardEvent): void => {
    if (e.target !== container || flight) return;
    const offset = new Spherical().setFromVector3(camera.position);
    switch (e.key) {
      case 'ArrowLeft':
        offset.theta -= 0.12;
        break;
      case 'ArrowRight':
        offset.theta += 0.12;
        break;
      case 'ArrowUp':
        offset.phi -= 0.08;
        break;
      case 'ArrowDown':
        offset.phi += 0.08;
        break;
      case '+':
      case '=':
        offset.radius *= 0.88;
        break;
      case '-':
      case '_':
        offset.radius /= 0.88;
        break;
      default:
        return;
    }
    e.preventDefault();
    follow = false;
    userZoomed = true;
    container.dataset['follow'] = 'off';
    offset.phi = Math.min(controls.maxPolarAngle, Math.max(controls.minPolarAngle, offset.phi));
    offset.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.radius));
    camera.position.setFromSpherical(offset);
    schedule();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  container.addEventListener('keydown', onKey);
  const onLost = (e: Event): void => e.preventDefault();
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', schedule);

  // --- First frame ----------------------------------------------------------------
  // Start-up runs as a few short steps with a pause between them, so the page
  // keeps responding to taps and scrolls while the map is drawn and the
  // shaders compile (off the main thread where the browser supports it).
  container.dataset['follow'] = follow ? 'on' : 'off';
  applyFrame();
  resize();
  const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
  void (async () => {
    await pause();
    if (disposed) return;
    await globe.prepareMap(container.clientWidth, schedule);
    await pause();
    if (disposed) return;
    await renderer.compileAsync(scene, camera).catch(() => undefined);
    prepared = true;
    schedule();
  })();

  return {
    setFrame(next) {
      frameData = next;
      applyFrame();
      schedule();
    },

    setPlace(next, name) {
      place = next;
      placeLabel.textContent = name;
      schedule();
    },

    setFollow(on) {
      follow = on && !o.reducedMotion;
      container.dataset['follow'] = follow ? 'on' : 'off';
      if (follow) applyFrame();
      schedule();
    },

    refit: resize,

    lookAt(target, nextZoom, instant = o.reducedMotion) {
      zoom = nextZoom;
      userZoomed = false;
      const to = viewOf(target === 'station' ? frameData.station : place, new Vector3());
      fly(to, nextZoom === 'wide' ? fitDistance() : closeDistance(), instant);
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      container.removeEventListener('keydown', onKey);
      canvas.removeEventListener('webglcontextlost', onLost);
      controls.dispose();
      for (const item of disposables) item.dispose();
      for (const el of [stationDot, stationLabel, placeMarker, placeLabel]) el.remove();
      canvas.remove();
    },
  };
}
