// The space weather scene, two views on one canvas:
//
//   "Sun to Earth": the Sun in the middle, Earth out on its orbit, and each
//   eruption of the week as a shell moving outward in its measured direction.
//   The picture turns with Earth, so Earth stays put.
//
//   "Aurora tonight": the globe, the aurora zone for the Kp index at the
//   timeline's moment as a band around each magnetic pole, and the visitor's
//   place. Day and night follow the timeline.
//
// Loaded on demand, after the headline and the aurora answer are on screen.
// Rendering is on demand too: a frame is drawn only when something changed,
// and never while the tab is hidden or the canvas is off screen.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  ShaderMaterial,
  Sphere,
  SphereGeometry,
  Spherical,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  AURORA_BAND_DEG,
  auroraEdgeDeg,
  HORIZON_REACH_DEG,
  magneticLatitudeLine,
  subsolarPoint,
} from '../../shared/aurora.ts';
import { canDraw, directionVector, eruptionDistanceAu } from '../../shared/cme-motion.ts';
import { ORBITS } from '../../shared/compare.ts';
import type { LatLon } from '../../shared/geo.ts';
import { reachesEarth } from '../../shared/space-weather.ts';
import type { Eruption } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { createGlobe, globePoint } from '../lib/globe.ts';
import {
  createGlow,
  createSky,
  createStars,
  DEG,
  MAX_PIXEL_RATIO,
  placeLabel as besideMarker,
  readTokens,
} from '../lib/scene-parts.ts';

export type SpaceView = 'sun' | 'aurora';

export interface SpaceSceneOptions {
  container: HTMLElement;
  /** Layer for text labels. */
  labels: HTMLElement;
  eruptions: Eruption[];
  view: SpaceView;
  sunMs: number;
  auroraMs: number;
  /** Kp at the aurora timeline's moment, or null when there is no value for it. */
  kp: number | null;
  place: LatLon;
  placeName: string;
  /** Short label for an eruption: "Dec 10 · 673 km/s". */
  label: (e: Eruption) => string;
  reducedMotion: boolean;
  /** Pixels on the right covered by UI, so the picture centres in what is left. */
  insetRight?: () => number;
  /** Pixels at the top covered by the headline (phone layout). */
  insetTop?: () => number;
  /** Pixels at the bottom covered by the legend (phone layout). */
  insetBottom?: () => number;
  /** The headline’s box, when it lies over the picture: ring names give way to it. */
  keepClear?: () => DOMRect | null;
  onPick?: (id: string) => void;
  /** A tap on the globe: the visitor chose a new place. */
  onPickPlace?: (place: LatLon) => void;
}

export interface SpaceSceneApi {
  setView(view: SpaceView): void;
  setSunTime(ms: number): void;
  setAuroraTime(ms: number, kp: number | null): void;
  setSelected(id: string | null): void;
  /** Turn the Sun view to show an eruption side-on, or back to the wide view for null. */
  focus(id: string | null, instant?: boolean): void;
  setPlace(place: LatLon, name: string, instant?: boolean): void;
  stopAutoRotate(): void;
  dispose(): void;
}

const FOV = 32;
const FLIGHT_MS = 1400;

// --- Sun to Earth ------------------------------------------------------------
/** Scene units per astronomical unit (Earth's distance from the Sun). */
const AU = 10;
/** The Sun and Earth are drawn far larger than life, or they would be specks. */
const SUN_DRAWN = 0.42;
const EARTH_DRAWN = 0.13;
/** The opening view takes in Earth's orbit and a little more. */
const SUN_FIT_RADIUS = 1.22 * AU;
/** Shells fade out between these distances from the Sun (AU). */
const FADE_FROM_AU = 1.05;
const FADE_TO_AU = 1.5;
const CAP_RINGS = 14;
const CAP_SEGMENTS = 64;
/** Camera height above the plane of the planets in the opening view, degrees. */
const SUN_VIEW_ELEVATION = 38;
/** And how far round from the Sun-Earth line it stands. */
const SUN_VIEW_AZIMUTH = 24;

const SHELL_VERTEX = /* glsl */ `
  attribute float aEdge;
  varying float vEdge;
  void main() {
    vEdge = aEdge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// A faint dish with a crisp rim about two pixels wide at any size.
const SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vEdge;
  void main() {
    float w = fwidth(vEdge);
    float rim = smoothstep(1.0 - 3.0 * w, 1.0 - w, vEdge);
    float body = 0.025 + 0.11 * vEdge * vEdge * vEdge;
    float alpha = uOpacity * max(rim, body);
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <colorspace_fragment>
  }
`;

// --- Aurora tonight ------------------------------------------------------------
const GLOBE_FIT_RADIUS = 1.1;
const GLOW_REACH = 1.045;
const BAND_RADIUS = 1.014;
const LINE_RADIUS = 1.01;
const PLACE_RADIUS = 1.012;
/** Points per line of magnetic latitude: one every 3 degrees of longitude. */
const LINE_STEP_DEG = 3;
/** The camera looks from this much nearer the pole than the place, so both are in view. */
const VIEW_POLEWARD_DEG = 16;
const MAX_VIEW_LATITUDE = 62;

const BAND_VERTEX = /* glsl */ `
  attribute float aAcross;
  varying float vAcross;
  varying vec3 vNormal;
  void main() {
    vAcross = aAcross;
    vNormal = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// Brightest just inside the edge nearer the equator, fading towards the pole,
// and dimmed where it is daytime: the aurora is there but cannot be seen.
const BAND_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSun;
  uniform float uOpacity;
  uniform float uDayDim;
  varying float vAcross;
  varying vec3 vNormal;
  void main() {
    float glow = smoothstep(0.0, 0.12, vAcross) * (1.0 - smoothstep(0.3, 1.0, vAcross));
    float night = 1.0 - smoothstep(-0.2, 0.1, dot(normalize(vNormal), uSun));
    float alpha = uOpacity * glow * mix(uDayDim, 1.0, night);
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <colorspace_fragment>
  }
`;

/** A cap of a unit sphere around +Z, `halfAngleDeg` from centre to rim. */
function capGeometry(halfAngleDeg: number): BufferGeometry {
  const half = Math.min(89, Math.max(4, halfAngleDeg)) * DEG;
  const positions: number[] = [];
  const edge: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= CAP_RINGS; r++) {
    const theta = (half * r) / CAP_RINGS;
    for (let s = 0; s < CAP_SEGMENTS; s++) {
      const phi = (2 * Math.PI * s) / CAP_SEGMENTS;
      positions.push(
        Math.sin(theta) * Math.cos(phi),
        Math.sin(theta) * Math.sin(phi),
        Math.cos(theta),
      );
      edge.push(r / CAP_RINGS);
    }
  }
  for (let r = 0; r < CAP_RINGS; r++) {
    for (let s = 0; s < CAP_SEGMENTS; s++) {
      const a = r * CAP_SEGMENTS + s;
      const b = r * CAP_SEGMENTS + ((s + 1) % CAP_SEGMENTS);
      const c = a + CAP_SEGMENTS;
      const d = b + CAP_SEGMENTS;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 1));
  geometry.setIndex(index);
  return geometry;
}

export function createSpaceScene(o: SpaceSceneOptions): SpaceSceneApi {
  const { container } = o;
  const eruptions = o.eruptions.filter(canDraw);
  const indexOf = new Map(eruptions.map((e, i) => [e.id, i]));
  const tokens = readTokens();
  const { token, number } = tokens;
  const plasma = new Color(token('--scene-plasma'));
  const ink2 = new Color(token('--color-ink-2'));
  const select = new Color(token('--color-select'));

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
  // The Milky Way is placed for looks here: neither view is fixed to the stars.
  const sky = createSky(track, tokens);
  scene.add(createStars(track, tokens), sky.mesh);

  // ===========================================================================
  // Sun to Earth
  // ===========================================================================
  const sunGroup = new Group();
  scene.add(sunGroup);
  const earthPosition = new Vector3(AU, 0, 0);
  {
    const sun = new Mesh(
      track(new SphereGeometry(SUN_DRAWN, 40, 28)),
      track(new MeshBasicMaterial({ color: new Color(token('--scene-sun')) })),
    );
    const earth = new Mesh(
      track(new SphereGeometry(EARTH_DRAWN, 24, 16)),
      track(new MeshBasicMaterial({ color: new Color(token('--scene-earth-dot')) })),
    );
    earth.position.copy(earthPosition);
    sunGroup.add(
      sun,
      earth,
      createGlow(
        track,
        SUN_DRAWN,
        new Color(token('--scene-sun-glow')),
        number('--scene-sun-glow-opacity'),
        2.6,
      ),
    );

    // Orbits and the Sun-Earth line: one draw call.
    const positions: number[] = [];
    const STEPS = 160;
    for (const ring of ORBITS.rings) {
      for (let i = 0; i < STEPS; i++) {
        const a = (2 * Math.PI * i) / STEPS;
        const b = (2 * Math.PI * (i + 1)) / STEPS;
        positions.push(
          Math.cos(a) * ring.au * AU,
          0,
          Math.sin(a) * ring.au * AU,
          Math.cos(b) * ring.au * AU,
          0,
          Math.sin(b) * ring.au * AU,
        );
      }
    }
    positions.push(SUN_DRAWN, 0, 0, AU - EARTH_DRAWN, 0, 0);
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    sunGroup.add(
      new LineSegments(
        geometry,
        track(
          new LineBasicMaterial({
            color: ink2,
            transparent: true,
            opacity: number('--scene-ring-opacity'),
            depthWrite: false,
          }),
        ),
      ),
    );
  }

  // One shell per eruption. They share a shader and differ in size and color.
  interface Shell {
    mesh: Mesh;
    material: ShaderMaterial;
    direction: Vector3;
    /** Distance from the Sun now, in AU; null while it is not in the picture. */
    au: number | null;
    reaches: boolean;
  }
  const shellOpacity = {
    reaches: number('--scene-shell-opacity'),
    misses: number('--scene-shell-dim-opacity'),
  };
  const shells: Shell[] = eruptions.map((e) => {
    const material = track(
      new ShaderMaterial({
        vertexShader: SHELL_VERTEX,
        fragmentShader: SHELL_FRAGMENT,
        uniforms: { uColor: { value: plasma.clone() }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    const direction = new Vector3(...directionVector(e.latDeg!, e.lonDeg!));
    const mesh = new Mesh(track(capGeometry(e.halfAngleDeg ?? 20)), material);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), direction);
    mesh.visible = false;
    mesh.frustumCulled = false;
    sunGroup.add(mesh);
    return { mesh, material, direction, au: null, reaches: reachesEarth(e) };
  });

  // ===========================================================================
  // Aurora tonight
  // ===========================================================================
  const auroraGroup = new Group();
  auroraGroup.visible = false;
  scene.add(auroraGroup);
  const globe = createGlobe(track, tokens, renderer);
  auroraGroup.add(
    globe.mesh,
    createGlow(
      track,
      1,
      new Color(token('--scene-atmosphere')),
      number('--scene-globe-glow-opacity'),
      GLOW_REACH,
    ),
  );

  const columns = Math.round(360 / LINE_STEP_DEG);
  interface Zone {
    south: boolean;
    band: Mesh;
    bandPositions: Float32Array;
    line: LineLoop;
    linePositions: Float32Array;
  }
  const bandMaterial = track(
    new ShaderMaterial({
      vertexShader: BAND_VERTEX,
      fragmentShader: BAND_FRAGMENT,
      uniforms: {
        uColor: { value: new Color(token('--scene-aurora')) },
        uSun: { value: globe.sunDirection },
        uOpacity: { value: number('--scene-aurora-opacity') },
        uDayDim: { value: number('--scene-aurora-day') },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const lineMaterial = track(
    new LineBasicMaterial({
      color: ink2,
      transparent: true,
      opacity: number('--scene-aurora-line-opacity'),
      depthWrite: false,
    }),
  );
  const zones: Zone[] = [false, true].map((south) => {
    // Two rows of points: the edge nearer the equator, then the one nearer the pole.
    const bandPositions = new Float32Array(columns * 2 * 3);
    const across = new Float32Array(columns * 2);
    const index: number[] = [];
    for (let i = 0; i < columns; i++) {
      across[columns + i] = 1;
      const j = (i + 1) % columns;
      index.push(i, j, columns + i, j, columns + j, columns + i);
    }
    const bandGeometry = track(new BufferGeometry());
    bandGeometry.setAttribute('position', new BufferAttribute(bandPositions, 3));
    bandGeometry.setAttribute('aAcross', new BufferAttribute(across, 1));
    bandGeometry.setIndex(index);
    const band = new Mesh(bandGeometry, bandMaterial);
    band.frustumCulled = false;

    const linePositions = new Float32Array(columns * 3);
    const lineGeometry = track(new BufferGeometry());
    lineGeometry.setAttribute('position', new BufferAttribute(linePositions, 3));
    const line = new LineLoop(lineGeometry, lineMaterial);
    line.frustumCulled = false;
    auroraGroup.add(band, line);
    return { south, band, bandPositions, line, linePositions };
  });

  // --- Camera and controls ----------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minPolarAngle = (90 - 80) * DEG;
  controls.maxPolarAngle = (90 + 80) * DEG;
  controls.autoRotateSpeed = 0.25;

  const LIMITS: Record<SpaceView, { min: number; max: number }> = {
    sun: { min: 0.6 * AU, max: 9 * AU },
    aurora: { min: 1.5, max: 9 },
  };

  let width = 1;
  let height = 1;
  let inset = 0;
  let insetTop = 0;
  /** The headline’s box in the picture’s own pixels, or null when it is not over it. */
  let clear: { left: number; right: number; top: number; bottom: number } | null = null;
  let insetBottom = 0;

  // --- State ------------------------------------------------------------------
  let view: SpaceView = o.view;
  let sunMs = o.sunMs;
  let auroraMs = o.auroraMs;
  let kp = o.kp;
  let drawnKp: number | null | undefined;
  let place = o.place;
  let selected = -1;
  let hovered = -1;
  let raf = 0;
  let pageVisible = !document.hidden;
  let onScreen = true;
  let disposed = false;
  let firstFrame = true;
  let globeDrawn = false;
  let wantAutoRotate = !o.reducedMotion;
  const prepared: Record<SpaceView, boolean> = { sun: false, aurora: false };
  const preparing: Record<SpaceView, boolean> = { sun: false, aurora: false };
  /** Where each view's camera was left, so switching back returns to it. */
  const pose: Record<SpaceView, { position: Vector3 | null; userMoved: boolean }> = {
    sun: { position: null, userMoved: false },
    aurora: { position: null, userMoved: false },
  };
  let flight: {
    start: number;
    from: Vector3;
    turn: Quaternion;
    fromDistance: number;
    toDistance: number;
  } | null = null;
  const tmp = new Vector3();
  const identity = new Quaternion();
  const partial = new Quaternion();

  /** Camera distance at which a sphere of this radius fits the free part of the view. */
  function fitDistance(v: SpaceView = view): number {
    const tanV = Math.tan((FOV / 2) * DEG);
    const freeV = Math.max(0.2, (height - insetTop - insetBottom) / height);
    const freeH = Math.max(0.2, (width - inset) / width);
    const half = Math.atan(Math.min(tanV * freeV, tanV * (width / height) * freeH));
    const radius = v === 'sun' ? SUN_FIT_RADIUS : GLOBE_FIT_RADIUS;
    return Math.min(LIMITS[v].max, radius / Math.sin(half));
  }
  const sunHome = (): Vector3 => {
    const el = SUN_VIEW_ELEVATION * DEG;
    const az = SUN_VIEW_AZIMUTH * DEG;
    return new Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
  };
  /** From where the place and the aurora zone nearest to it are both in view. */
  const placeView = (): Vector3 => {
    const towardsPole = place.lat >= 0 ? VIEW_POLEWARD_DEG : -VIEW_POLEWARD_DEG;
    const lat = Math.min(MAX_VIEW_LATITUDE, Math.max(-MAX_VIEW_LATITUDE, place.lat + towardsPole));
    return globePoint({ lat, lon: place.lon }, 1);
  };
  const home = (v: SpaceView): Vector3 => (v === 'sun' ? sunHome() : placeView());

  // --- What moves with time ---------------------------------------------------
  function applySunTime(): void {
    shells.forEach((shell, i) => {
      const au = eruptionDistanceAu(eruptions[i]!, sunMs);
      shell.au = au;
      shell.mesh.visible = au !== null;
      if (au === null) return;
      shell.mesh.scale.setScalar(au * AU);
      const fade = Math.min(1, Math.max(0, (FADE_TO_AU - au) / (FADE_TO_AU - FADE_FROM_AU)));
      const base = i === selected ? 1 : shell.reaches ? shellOpacity.reaches : shellOpacity.misses;
      shell.material.uniforms['uOpacity']!.value = base * fade;
    });
  }
  function paintShell(i: number): void {
    if (i < 0) return;
    const shell = shells[i]!;
    (shell.material.uniforms['uColor']!.value as Color).copy(
      i === selected ? select : shell.reaches ? plasma : ink2,
    );
    // The selected shell is drawn last, over the others.
    shell.mesh.renderOrder = i === selected ? 2 : shell.reaches ? 1 : 0;
  }
  shells.forEach((_, i) => paintShell(i));

  function applyAuroraTime(): void {
    globePoint(subsolarPoint(auroraMs), 1, globe.sunDirection);
    if (kp === drawnKp) return;
    drawnKp = kp;
    for (const zone of zones) {
      zone.band.visible = zone.line.visible = kp !== null;
      if (kp === null) continue;
      const edge = auroraEdgeDeg(kp);
      const outer = magneticLatitudeLine(edge, zone.south, LINE_STEP_DEG);
      const inner = magneticLatitudeLine(edge + AURORA_BAND_DEG, zone.south, LINE_STEP_DEG);
      const reach = magneticLatitudeLine(edge - HORIZON_REACH_DEG, zone.south, LINE_STEP_DEG);
      for (let i = 0; i < columns; i++) {
        zone.bandPositions.set(globePoint(outer[i]!, BAND_RADIUS, tmp).toArray(), i * 3);
        zone.bandPositions.set(
          globePoint(inner[i]!, BAND_RADIUS, tmp).toArray(),
          (columns + i) * 3,
        );
        zone.linePositions.set(globePoint(reach[i]!, LINE_RADIUS, tmp).toArray(), i * 3);
      }
      zone.band.geometry.attributes['position']!.needsUpdate = true;
      zone.line.geometry.attributes['position']!.needsUpdate = true;
    }
  }

  // --- Labels (DOM, so text stays crisp) --------------------------------------
  interface Label {
    el: HTMLElement;
    view: SpaceView;
    /** Scene position, or null to hide. */
    at: (out: Vector3) => Vector3 | null;
    /**
     * 'body' names the Sun or Earth and never moves. 'ring' is a name the
     * picture can do without: it hides rather than sit under the headline or
     * a body. 'pick' follows a shell and steps down a line to stay readable.
     */
    role: 'body' | 'ring' | 'pick';
    /** The middle of the body a 'body' label names. */
    centre?: Vector3;
    /** Size in pixels, measured when the words change. */
    size: { text: string; w: number; h: number };
  }
  interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
  }
  const overlap = (a: Box, b: Box): boolean =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const labels: Label[] = [];
  const addLabel = (
    text: string,
    cls: string,
    v: SpaceView,
    at: Label['at'],
    role: Label['role'] = 'pick',
    centre?: Vector3,
  ): HTMLElement => {
    const el = h('span', { class: `scene-label ${cls}`, hidden: true }, text);
    o.labels.append(el);
    labels.push({ el, view: v, at, role, centre, size: { text: '', w: 0, h: 0 } });
    return el;
  };
  const apex = (i: number, out: Vector3): Vector3 | null => {
    const shell = i >= 0 ? shells[i] : undefined;
    return shell && shell.au !== null
      ? out.copy(shell.direction).multiplyScalar(shell.au * AU)
      : null;
  };
  // Names sit just clear of the right-hand edge of each body, whichever way the view is turned.
  const beside = (centre: Vector3, radius: number, out: Vector3): Vector3 =>
    out.set(radius, 0, 0).applyQuaternion(camera.quaternion).add(centre);
  const origin = new Vector3();
  addLabel(
    'Sun',
    'scene-label--body',
    'sun',
    (out) => beside(origin, SUN_DRAWN, out),
    'body',
    origin,
  );
  addLabel(
    'Earth',
    'scene-label--body',
    'sun',
    (out) => beside(earthPosition, EARTH_DRAWN, out),
    'body',
    earthPosition,
  );
  for (const ring of ORBITS.rings) {
    if (ring.name === 'Earth') continue;
    // On the far side from Earth, fanned out a little so the names do not collide.
    const angle = (150 + 35 * ring.au) * DEG;
    addLabel(
      `${ring.name}’s orbit`,
      '',
      'sun',
      (out) => out.set(Math.cos(angle) * ring.au * AU, 0, Math.sin(angle) * ring.au * AU),
      'ring',
    );
  }
  const hoverLabel = addLabel('', '', 'sun', (out) =>
    hovered !== selected ? apex(hovered, out) : null,
  );
  const selectedLabel = addLabel('', 'scene-label--select', 'sun', (out) => apex(selected, out));
  /** A point on the globe, or null when it is round the back. */
  const onNearSide = (p: LatLon, out: Vector3): Vector3 | null =>
    globePoint(p, PLACE_RADIUS, out).dot(camera.position) / PLACE_RADIUS > 1.02 ? out : null;
  const placeLabel = addLabel(o.placeName, 'scene-label--select', 'aurora', (out) =>
    onNearSide(place, out),
  );
  const marker = h('span', { class: 'scene-marker', hidden: true });
  o.labels.append(marker);

  /** Scene position -> pixel position, or null when out of view. */
  function toScreen(v: Vector3 | null): { x: number; y: number } | null {
    if (!v) return null;
    v.project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  }
  const translate = (p: { x: number; y: number }): string =>
    `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;

  function placeLabels(): void {
    // First where each label wants to be, and how big it is.
    const spots = labels.map((label) => {
      const p = label.view === view ? toScreen(label.at(tmp)) : null;
      label.el.hidden = !p;
      if (p && label.size.text !== label.el.textContent) {
        label.size = {
          text: label.el.textContent,
          w: label.el.offsetWidth,
          h: label.el.offsetHeight,
        };
      }
      return p;
    });
    // On the left of the point when it would run off the right (as placeLabel does).
    const leftOf = (label: Label, p: { x: number; y: number }): number =>
      p.x + label.size.w > width && p.x - label.size.w >= 0 ? p.x - label.size.w : p.x;
    const boxAt = (label: Label, p: { x: number; y: number }): Box => ({
      left: leftOf(label, p),
      right: leftOf(label, p) + label.size.w,
      top: p.y - label.size.h / 2,
      bottom: p.y + label.size.h / 2,
    });
    // The Sun and Earth with their names: each box takes in the body itself.
    const bodies: Box[] = [];
    labels.forEach((label, i) => {
      const p = spots[i];
      const c = label.role === 'body' && p ? toScreen(tmp.copy(label.centre!)) : null;
      if (!p || !c) return;
      const box = boxAt(label, p);
      const r = Math.abs(p.x - c.x);
      bodies.push({
        left: c.x - r,
        right: box.right,
        top: Math.min(box.top, c.y - r),
        bottom: Math.max(box.bottom, c.y + r),
      });
    });
    labels.forEach((label, i) => {
      const p = spots[i];
      if (!p) return;
      const box = boxAt(label, p);
      let drop = 0;
      if (label.role === 'ring') {
        if ((clear && overlap(box, clear)) || bodies.some((b) => overlap(box, b))) {
          label.el.hidden = true;
          return;
        }
      } else if (label.role === 'pick' && bodies.some((b) => overlap(box, b))) {
        drop = label.size.h;
      }
      besideMarker(label.el, { x: p.x, y: p.y + drop }, width);
    });
    // The ring marks the visitor's place on the globe, or the selected shell.
    const p = toScreen(view === 'aurora' ? onNearSide(place, tmp) : apex(selected, tmp));
    marker.hidden = !p;
    if (p) marker.style.transform = translate(p);
  }

  // --- Render loop --------------------------------------------------------------
  const ease = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

  function frame(now: number): void {
    raf = 0;
    if (disposed || !prepared[view]) return;
    if (flight) {
      const k = Math.min(1, (now - flight.start) / FLIGHT_MS);
      const e = ease(k);
      // Swing round along the shortest arc, never through the middle.
      camera.position
        .copy(flight.from)
        .applyQuaternion(partial.slerpQuaternions(identity, flight.turn, e))
        .setLength(flight.fromDistance + (flight.toDistance - flight.fromDistance) * e);
      if (k === 1) {
        flight = null;
        controls.enabled = true;
      }
    }
    if (view === 'aurora') {
      // Turning feels the same at any zoom: slower when close to the surface.
      controls.rotateSpeed = Math.min(0.7, Math.max(0.12, (camera.position.length() - 1) / 5));
    } else controls.rotateSpeed = 0.7;
    const moving = controls.update();
    if (view === 'aurora' && !globeDrawn) {
      // The first time a shader is used, three.js asks the graphics process
      // about it and waits for the answer. Asked after a globe that fills the
      // screen has been drawn, that wait is half a second on slow graphics. So
      // the small things go first; this pass is drawn over before anyone sees it.
      globe.mesh.visible = false;
      renderer.render(scene, camera);
      globe.mesh.visible = true;
      globeDrawn = true;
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
    container.dataset['view'] = view;
    if (moving || flight || controls.autoRotate) schedule();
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
    const covered = o.keepClear?.() ?? null;
    clear = covered && {
      left: covered.left - rect.left,
      right: covered.right - rect.left,
      top: covered.top - rect.top,
      bottom: covered.bottom - rect.top,
    };
    renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Shift the picture so it is centred in the part of the view that the
    // panel, headline and legend do not cover.
    const shiftY = (insetBottom - insetTop) / 2;
    if (inset > 0 || shiftY !== 0) {
      camera.setViewOffset(width, height, inset / 2, shiftY, width, height);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (!pose[view].userMoved && !flight) camera.position.setLength(fitDistance());
    schedule();
  }

  // --- Moving the camera ----------------------------------------------------------
  function flyCamera(to: Vector3, toDistance: number, instant: boolean): void {
    if (instant) {
      flight = null;
      camera.position.copy(to).setLength(toDistance);
      controls.enabled = true;
    } else {
      const from = camera.position.clone();
      flight = {
        start: performance.now(),
        from,
        turn: new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()),
        fromDistance: from.length(),
        toDistance,
      };
      controls.enabled = false;
    }
    schedule();
  }

  function stopAutoRotate(): void {
    wantAutoRotate = false;
    controls.autoRotate = false;
  }

  /** Start-up work for a view, in short steps so the page keeps responding. */
  const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
  async function prepare(v: SpaceView): Promise<void> {
    if (prepared[v] || preparing[v]) return;
    preparing[v] = true;
    await pause();
    if (disposed) return;
    if (v === 'aurora') {
      await globe.prepareMap(container.clientWidth, schedule);
      await pause();
      if (disposed) return;
    }
    // Shaders are compiled off the main thread where the browser supports it.
    // Only this view's group is visible while compiling, so only its shaders
    // are built. The view may change during the wait, so afterwards the
    // groups follow the view shown now, not the one shown before.
    sunGroup.visible = v === 'sun';
    auroraGroup.visible = v === 'aurora';
    await renderer.compileAsync(scene, camera).catch(() => undefined);
    sunGroup.visible = view === 'sun';
    auroraGroup.visible = view === 'aurora';
    prepared[v] = true;
    schedule();
  }

  function showView(v: SpaceView): void {
    view = v;
    sunGroup.visible = v === 'sun';
    auroraGroup.visible = v === 'aurora';
    controls.minDistance = LIMITS[v].min;
    controls.maxDistance = LIMITS[v].max;
    // The globe is for finding your place on, so it does not turn by itself.
    controls.autoRotate = v === 'sun' && wantAutoRotate;
    flight = null;
    controls.enabled = true;
    const saved = pose[v].position;
    if (saved) camera.position.copy(saved);
    else camera.position.copy(home(v)).setLength(fitDistance(v));
    if (v === 'sun') applySunTime();
    else applyAuroraTime();
    void prepare(v);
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

  // --- Input ----------------------------------------------------------------------
  controls.addEventListener('start', () => {
    pose[view].userMoved = true;
    stopAutoRotate();
  });
  controls.addEventListener('change', schedule);

  /** The shell whose leading point is nearest a pixel position, within `reach` pixels. */
  function nearestShell(x: number, y: number, reach: number): number {
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < shells.length; i++) {
      const p = toScreen(apex(i, tmp));
      if (!p) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }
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
      if (view === 'sun') {
        const hit = nearestShell(p.x, p.y, e.pointerType === 'mouse' ? 20 : 34);
        if (hit >= 0) o.onPick?.(eruptions[hit]!.id);
      } else {
        const at = placeAt(p.x, p.y);
        if (at) o.onPickPlace?.(at);
      }
    }
    down = null;
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const p = local(e);
    if (view === 'aurora') {
      canvas.style.cursor = placeAt(p.x, p.y) ? 'crosshair' : '';
      return;
    }
    const hit = nearestShell(p.x, p.y, 16);
    if (hit === hovered) return;
    hovered = hit;
    canvas.style.cursor = hit >= 0 ? 'pointer' : '';
    hoverLabel.textContent = hit >= 0 ? o.label(eruptions[hit]!) : '';
    schedule();
  };
  const onLeave = (): void => {
    canvas.style.cursor = '';
    if (hovered < 0) return;
    hovered = -1;
    schedule();
  };

  // Keyboard: arrows turn the view, plus and minus zoom.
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
    pose[view].userMoved = true;
    stopAutoRotate();
    offset.phi = Math.min(controls.maxPolarAngle, Math.max(controls.minPolarAngle, offset.phi));
    offset.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.radius));
    camera.position.setFromSpherical(offset);
    schedule();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  container.addEventListener('keydown', onKey);
  const onLost = (e: Event): void => e.preventDefault();
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', schedule);

  // --- First frame ----------------------------------------------------------------
  resize();
  showView(view);

  return {
    setView(next) {
      if (next === view) return;
      pose[view].position = camera.position.clone();
      hovered = -1;
      canvas.style.cursor = '';
      showView(next);
    },

    setSunTime(ms) {
      sunMs = ms;
      if (view !== 'sun') return;
      applySunTime();
      schedule();
    },

    setAuroraTime(ms, value) {
      auroraMs = ms;
      kp = value;
      if (view !== 'aurora') return;
      applyAuroraTime();
      schedule();
    },

    setSelected(id) {
      const next = id === null ? -1 : (indexOf.get(id) ?? -1);
      if (next === selected) return;
      const previous = selected;
      selected = next;
      paintShell(previous);
      paintShell(selected);
      if (selected >= 0) selectedLabel.textContent = o.label(eruptions[selected]!);
      if (view === 'sun') applySunTime();
      schedule();
    },

    focus(id, instant = o.reducedMotion) {
      if (view !== 'sun') return;
      stopAutoRotate();
      const i = id === null ? -1 : (indexOf.get(id) ?? -1);
      if (i < 0) {
        pose.sun.userMoved = false;
        flyCamera(sunHome(), fitDistance('sun'), instant);
        return;
      }
      // Stand to one side of the shell's path and above it, so it crosses the view.
      const d = shells[i]!.direction;
      const flat = new Vector3(d.x, 0, d.z);
      if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
      flat.normalize();
      const side = new Vector3(-flat.z, 0, flat.x);
      const to = side.multiplyScalar(0.62).addScaledVector(flat, 0.3).setY(0.72).normalize();
      pose.sun.userMoved = false;
      flyCamera(to, fitDistance('sun'), instant);
    },

    setPlace(next, name, instant = o.reducedMotion) {
      place = next;
      placeLabel.textContent = name;
      if (view === 'aurora') {
        const distance = pose.aurora.userMoved ? camera.position.length() : fitDistance('aurora');
        flyCamera(placeView(), distance, instant);
      } else {
        // Seen next time the globe is shown.
        pose.aurora.position = null;
      }
      schedule();
    },

    stopAutoRotate,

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
      for (const label of labels) label.el.remove();
      marker.remove();
      canvas.remove();
    },
  };
}
