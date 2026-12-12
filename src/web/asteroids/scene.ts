// The 3D view: Earth, the Moon, log-scale distance rings and every flyby.
// Loaded on demand (this file is the only one that imports three.js), after
// the headline and list are already on screen.
//
// Rendering is on demand: a frame is drawn only when something changed, and
// never while the tab is hidden or the canvas is scrolled out of view.
import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Spherical,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AU_KM, FLYBY_MAX_DISTANCE_AU, LUNAR_DISTANCE_KM } from '../../shared/constants.ts';
import { earthPole, moonDirection, subsolarLongitudeDeg } from '../../shared/sky.ts';
import { typicalDiameterM } from '../../shared/superlatives.ts';
import {
  EARTH_SCENE_RADIUS,
  flybyFrame,
  logRadius,
  pathPoints,
  RING_LD,
  scenePosition,
} from '../../shared/trajectory.ts';
import type { AsteroidsData, Flyby } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { drawEarthTexture } from '../lib/earth-texture.ts';

export interface SceneOptions {
  container: HTMLElement;
  /** Layer for text labels, or null for a scene without labels. */
  labels: HTMLElement | null;
  data: AsteroidsData;
  timeMs: number;
  /** False for the home page's ambient backdrop: no input, just a slow turn. */
  interactive: boolean;
  reducedMotion: boolean;
  /** Pixels on the right covered by UI, so the scene centres in what is left. */
  insetRight?: () => number;
  /** Pixels at the top covered by the headline (phone layout). */
  insetTop?: () => number;
  onPick?: (id: string) => void;
}

export interface SceneApi {
  setTime(ms: number): void;
  setSelected(id: string | null): void;
  /** Move the camera to an asteroid, or to the wide view for null. */
  flyTo(id: string | null, instant?: boolean): void;
  stopAutoRotate(): void;
  dispose(): void;
}

const DEG = Math.PI / 180;
const FOV = 45;
const MAX_PIXEL_RATIO = 2;
/** Scenes narrower than this get the smaller Earth map. */
const EARTH_MAP_WIDE_PX = 960;
/** Degrees the outermost ring label is turned away from the camera line. */
const RING_LABEL_SWING = -38;
/** Everything we draw fits inside this radius (the farthest flyby, plus air). */
const WORLD_RADIUS = logRadius(FLYBY_MAX_DISTANCE_AU * AU_KM) + 0.4;
const MOON_SCENE_RADIUS = 0.2;
const PATH_DAYS = 4.5;
const WIDE_DIRECTION = new Vector3().setFromSpherical(new Spherical(1, 60 * DEG, 28 * DEG));
const FLIGHT_MS = 1400;
const Y_AXIS = new Vector3(0, 1, 0);

/** Small seeded generator so the star field is the same on every load. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const POINT_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio;
  }
`;
const POINT_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float alpha = smoothstep(0.5, 0.36, d);
    if (alpha <= 0.0) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;
const GLOW_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  void main() {
    float rim = pow(clamp(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 2.4);
    gl_FragColor = vec4(uColor * rim * uOpacity, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createAsteroidScene(o: SceneOptions): SceneApi {
  const { container, data } = o;
  const flybys = data.flybys;
  const frames = flybys.map((f) => flybyFrame(f.id));
  const indexOf = new Map(flybys.map((f, i) => [f.id, i]));

  // Colors and opacities come from the design tokens, never from this file.
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  const number = (name: string): number => Number(token(name));
  const ink = new Color(token('--color-ink'));
  const ink2 = new Color(token('--color-ink-2'));
  const select = new Color(token('--color-select'));
  const hazard = new Color(token('--color-hazard'));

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

  // --- Light: the Sun sits on +X ------------------------------------------
  const sun = new DirectionalLight(ink, 3.3);
  sun.position.set(10, 0, 0);
  scene.add(sun, new AmbientLight(ink, 1.1));

  // --- Earth --------------------------------------------------------------
  // The map is drawn in its own step during start-up (see "First frame").
  const earthMaterial = track(new MeshStandardMaterial({ roughness: 1, metalness: 0 }));
  const drawEarthMap = (): void => {
    const map = track(
      new CanvasTexture(
        drawEarthTexture(
          {
            ocean: token('--scene-ocean'),
            land: token('--scene-land'),
            coast: token('--scene-coast'),
          },
          // Earth is a small disc on a phone; a wide screen can zoom in closer.
          container.clientWidth < EARTH_MAP_WIDE_PX ? 1024 : 2048,
        ),
      ),
    );
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    earthMaterial.map = map;
  };
  const earthTilt = new Group();
  const earth = new Mesh(track(new SphereGeometry(EARTH_SCENE_RADIUS, 64, 48)), earthMaterial);
  earthTilt.add(earth);
  const glow = new Mesh(
    track(new SphereGeometry(EARTH_SCENE_RADIUS * 1.09, 48, 32)),
    track(
      new ShaderMaterial({
        vertexShader: GLOW_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: {
          uColor: { value: ink },
          uOpacity: { value: number('--scene-atmosphere-opacity') },
        },
        side: BackSide,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  scene.add(earthTilt, glow);

  // --- Moon ---------------------------------------------------------------
  const moon = new Mesh(
    track(new SphereGeometry(MOON_SCENE_RADIUS, 32, 24)),
    track(new MeshStandardMaterial({ color: new Color(token('--scene-moon')), roughness: 1 })),
  );
  scene.add(moon);

  // --- Rings at 1, 10 and 100 lunar distances ------------------------------
  const ringMaterial = track(
    new LineBasicMaterial({
      color: ink2,
      transparent: true,
      opacity: number('--scene-ring-opacity'),
    }),
  );
  const ringRadii = RING_LD.map((ld) => logRadius(ld * LUNAR_DISTANCE_KM));
  for (const radius of ringRadii) {
    const points: number[] = [];
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * 2 * Math.PI;
      points.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    }
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    scene.add(new LineLoop(geometry, ringMaterial));
  }

  // --- Stars --------------------------------------------------------------
  {
    const random = seeded(7);
    const stars = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const z = random() * 2 - 1;
      const a = random() * 2 * Math.PI;
      const r = Math.sqrt(1 - z * z) * 150;
      stars.set([Math.cos(a) * r, z * 150, Math.sin(a) * r], i * 3);
    }
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(stars, 3));
    const material = track(
      new PointsMaterial({
        color: ink2,
        size: 1.4 * Math.min(devicePixelRatio, MAX_PIXEL_RATIO),
        sizeAttenuation: false,
        transparent: true,
        opacity: number('--scene-star-opacity'),
        depthWrite: false,
      }),
    );
    scene.add(new Points(geometry, material));
  }

  // --- Flyby paths: one draw call for all of them ---------------------------
  {
    const SAMPLES = 40;
    const positions = new Float32Array(flybys.length * (SAMPLES - 1) * 2 * 3);
    const colors = new Float32Array(positions.length);
    let at = 0;
    for (const f of flybys) {
      const points = pathPoints(f, PATH_DAYS, SAMPLES);
      const color = f.hazardous ? hazard : ink;
      for (let i = 0; i < SAMPLES - 1; i++) {
        for (const p of [points[i]!, points[i + 1]!]) {
          positions.set(p, at);
          colors.set([color.r, color.g, color.b], at);
          at += 3;
        }
      }
    }
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    const material = track(
      new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: number('--scene-path-opacity'),
        depthWrite: false,
      }),
    );
    scene.add(new LineSegments(geometry, material));
  }

  // The selected asteroid's path, drawn again in the selection color.
  const selectedPath = new Line(
    track(new BufferGeometry()),
    track(new LineBasicMaterial({ color: select, transparent: true, opacity: 0.95 })),
  );
  selectedPath.visible = false;
  selectedPath.frustumCulled = false;
  scene.add(selectedPath);

  // --- Asteroids: one draw call, positions rewritten as time changes --------
  const dotPositions = new Float32Array(flybys.length * 3);
  const dotColors = new Float32Array(flybys.length * 3);
  const dotSizes = new Float32Array(flybys.length);
  const baseColor = (f: Flyby): Color => (f.hazardous ? hazard : ink);
  flybys.forEach((f, i) => {
    const c = baseColor(f);
    dotColors.set([c.r, c.g, c.b], i * 3);
    // Bigger rocks get slightly bigger dots: 10 m -> 7 px, 1 km -> 11 px.
    const m = typicalDiameterM(f) ?? 20;
    dotSizes[i] = Math.min(12, Math.max(5.5, 5 + 2 * Math.log10(m)));
  });
  const dotGeometry = track(new BufferGeometry());
  dotGeometry.setAttribute('position', new BufferAttribute(dotPositions, 3));
  dotGeometry.setAttribute('aColor', new BufferAttribute(dotColors, 3));
  dotGeometry.setAttribute('aSize', new BufferAttribute(dotSizes, 1));
  const dotMaterial = track(
    new ShaderMaterial({
      vertexShader: POINT_VERTEX,
      fragmentShader: POINT_FRAGMENT,
      uniforms: { uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  const dots = new Points(dotGeometry, dotMaterial);
  dots.frustumCulled = false;
  scene.add(dots);

  // --- Camera and controls --------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = EARTH_SCENE_RADIUS * 2;
  controls.maxDistance = 70;
  controls.rotateSpeed = 0.6;
  controls.enabled = o.interactive;
  controls.autoRotate = !o.reducedMotion;
  controls.autoRotateSpeed = o.interactive ? 0.35 : 0.25;

  let width = 1;
  let height = 1;
  let inset = 0;
  let insetTop = 0;

  /** Camera distance at which the whole scene fits the free part of the view. */
  function wideDistance(): number {
    const tanV = Math.tan((FOV / 2) * DEG);
    const free = Math.max(1, height - insetTop);
    const tanH = tanV * (Math.max(1, width - inset) / height);
    // The rings lie flat and are seen from above at an angle, so they need
    // less height than width.
    return Math.min(
      controls.maxDistance,
      Math.max(((WORLD_RADIUS * 0.72) / tanV) * (height / free), WORLD_RADIUS / tanH),
    );
  }
  camera.position.copy(WIDE_DIRECTION).multiplyScalar(30);

  // --- State ----------------------------------------------------------------
  let time = o.timeMs;
  let selected = -1;
  let hovered = -1;
  let raf = 0;
  let pageVisible = !document.hidden;
  let onScreen = true;
  let disposed = false;
  let firstFrame = true;
  let prepared = false;
  let flight: {
    start: number;
    fromPos: Vector3;
    toPos: Vector3;
    fromTarget: Vector3;
    toTarget: Vector3;
  } | null = null;
  const tmp = new Vector3();
  const tiltQ = new Quaternion();

  const dotPosition = (i: number, out: Vector3): Vector3 =>
    out.set(dotPositions[i * 3]!, dotPositions[i * 3 + 1]!, dotPositions[i * 3 + 2]!);

  function applyTime(): void {
    flybys.forEach((f, i) => dotPositions.set(scenePosition(f, time, frames[i]), i * 3));
    dotGeometry.attributes['position']!.needsUpdate = true;

    moon.position.set(...moonDirection(time)).multiplyScalar(ringRadii[0]!);

    // Tilt Earth's axis for the season, then turn it so the right longitude
    // faces the Sun for the time of day.
    const pole = tmp.set(...earthPole(time));
    earthTilt.quaternion.copy(tiltQ.setFromUnitVectors(Y_AXIS, pole));
    const sunInBody = new Vector3(1, 0, 0).applyQuaternion(tiltQ.clone().invert());
    earth.rotation.y = Math.atan2(-sunInBody.z, sunInBody.x) - subsolarLongitudeDeg(time) * DEG;
  }

  function paintDot(i: number, color: Color): void {
    if (i < 0) return;
    dotColors.set([color.r, color.g, color.b], i * 3);
    dotGeometry.attributes['aColor']!.needsUpdate = true;
  }

  // --- Labels (DOM, so text stays crisp) ------------------------------------
  interface Label {
    el: HTMLElement;
    at: (out: Vector3) => Vector3 | null;
  }
  const labels: Label[] = [];
  const addLabel = (text: string, cls: string, at: Label['at']): HTMLElement => {
    const el = h('span', { class: `scene-label ${cls}` }, text);
    o.labels?.append(el);
    labels.push({ el, at });
    return el;
  };
  let selectedLabel: HTMLElement | null = null;
  let hoverLabel: HTMLElement | null = null;
  let marker: HTMLElement | null = null;
  if (o.labels) {
    addLabel('Earth', 'scene-label--body', (v) => v.set(0, EARTH_SCENE_RADIUS * 1.05, 0));
    addLabel('Moon', 'scene-label--body', (v) => v.copy(moon.position));
    RING_LD.forEach((ld, i) => {
      // Toward the camera in the opening view, so they sit below Earth, clear of
      // the headline. The outermost one is swung to the side, clear of the legend.
      const a = (62 + (i === RING_LD.length - 1 ? RING_LABEL_SWING : 0)) * DEG;
      const r = ringRadii[i]!;
      addLabel(i === 0 ? '1 LD · the Moon’s distance' : `${ld} LD`, '', (v) =>
        v.set(Math.cos(a) * r, 0, Math.sin(a) * r),
      );
    });
    hoverLabel = addLabel('', '', (v) =>
      hovered >= 0 && hovered !== selected ? dotPosition(hovered, v) : null,
    );
    selectedLabel = addLabel('', 'scene-label--select', (v) =>
      selected >= 0 ? dotPosition(selected, v) : null,
    );
    marker = h('span', { class: 'scene-marker', hidden: true });
    o.labels.append(marker);
  }

  /** Scene position -> pixel position, or null when behind the camera. */
  function toScreen(v: Vector3): { x: number; y: number } | null {
    v.project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  }

  function placeLabels(): void {
    for (const label of labels) {
      const world = label.at(tmp);
      const p = world && toScreen(world);
      label.el.hidden = !p;
      if (p)
        label.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translateY(-50%)`;
    }
    if (marker) {
      const p = selected >= 0 ? toScreen(dotPosition(selected, tmp)) : null;
      marker.hidden = !p;
      if (p) marker.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  // --- Render loop ------------------------------------------------------------
  const ease = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

  function frame(now: number): void {
    raf = 0;
    if (disposed || !prepared) return;
    if (flight) {
      const k = Math.min(1, (now - flight.start) / FLIGHT_MS);
      const e = ease(k);
      // Swing around the origin rather than cutting through the Earth.
      const radius =
        flight.fromPos.length() + (flight.toPos.length() - flight.fromPos.length()) * e;
      camera.position.lerpVectors(flight.fromPos, flight.toPos, e);
      if (camera.position.lengthSq() < 1e-6) camera.position.copy(Y_AXIS);
      camera.position.setLength(radius);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, e);
      if (k === 1) {
        flight = null;
        controls.enabled = o.interactive;
      }
    }
    const moving = controls.update();
    renderer.render(scene, camera);
    placeLabels();
    if (firstFrame) {
      firstFrame = false;
      // Read by the browser tests to confirm something was actually drawn.
      container.dataset['drawCalls'] = String(renderer.info.render.calls);
      container.dataset['ready'] = 'true';
    }
    if (moving || flight || controls.autoRotate) schedule();
  }
  function schedule(): void {
    if (!raf && pageVisible && onScreen && !disposed) raf = requestAnimationFrame(frame);
  }

  // --- Size -------------------------------------------------------------------
  function resize(): void {
    const rect = container.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    inset = Math.min(width * 0.6, o.insetRight?.() ?? 0);
    insetTop = Math.min(height * 0.5, o.insetTop?.() ?? 0);
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    dotMaterial.uniforms['uPixelRatio']!.value = ratio;
    camera.aspect = width / height;
    // Shift the picture left so the scene is centred in the part of the
    // window the panel does not cover.
    if (inset > 0 || insetTop > 0) {
      camera.setViewOffset(width, height, inset / 2, -insetTop / 2, width, height);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (!userMoved && !flight && selected < 0) {
      camera.position.copy(WIDE_DIRECTION).multiplyScalar(wideDistance());
    }
    schedule();
  }
  let userMoved = false;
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

  // --- Input ------------------------------------------------------------------
  function stopAutoRotate(): void {
    controls.autoRotate = false;
  }
  controls.addEventListener('start', () => {
    userMoved = true;
    stopAutoRotate();
  });
  controls.addEventListener('change', schedule);

  /** The asteroid nearest a pixel position, within `reach` pixels. */
  function nearest(x: number, y: number, reach: number): number {
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < flybys.length; i++) {
      const p = toScreen(dotPosition(i, tmp));
      if (!p) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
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
    if (down && Math.hypot(p.x - down.x, p.y - down.y) < 6) {
      const hit = nearest(p.x, p.y, e.pointerType === 'mouse' ? 18 : 32);
      if (hit >= 0) o.onPick?.(flybys[hit]!.id);
    }
    down = null;
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const p = local(e);
    const hit = nearest(p.x, p.y, 14);
    if (hit === hovered) return;
    hovered = hit;
    canvas.style.cursor = hit >= 0 ? 'pointer' : '';
    if (hoverLabel) hoverLabel.textContent = hit >= 0 ? flybys[hit]!.name : '';
    schedule();
  };
  const onLeave = (): void => {
    if (hovered < 0) return;
    hovered = -1;
    canvas.style.cursor = '';
    schedule();
  };

  // Keyboard: arrows turn the camera, plus and minus zoom.
  const onKey = (e: KeyboardEvent): void => {
    if (e.target !== container || flight) return;
    const offset = new Spherical().setFromVector3(tmp.copy(camera.position).sub(controls.target));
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
    userMoved = true;
    stopAutoRotate();
    offset.phi = Math.min(Math.PI - 0.05, Math.max(0.05, offset.phi));
    offset.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.radius));
    camera.position.setFromSpherical(offset).add(controls.target);
    schedule();
  };

  if (o.interactive) {
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);
    container.addEventListener('keydown', onKey);
  }
  const onLost = (e: Event): void => e.preventDefault();
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', schedule);

  // --- First frame ------------------------------------------------------------
  // Start-up runs as a few short steps with a pause between them, so the page
  // keeps responding to taps and scrolls while the map is drawn and the
  // shaders compile (off the main thread where the browser supports it).
  applyTime();
  resize();
  const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
  void (async () => {
    await pause();
    if (disposed) return;
    drawEarthMap();
    await pause();
    if (disposed) return;
    await renderer.compileAsync(scene, camera).catch(() => undefined);
    prepared = true;
    schedule();
  })();

  return {
    setTime(ms) {
      time = ms;
      applyTime();
      schedule();
    },

    setSelected(id) {
      const next = id === null ? -1 : (indexOf.get(id) ?? -1);
      if (next === selected) return;
      if (selected >= 0) paintDot(selected, baseColor(flybys[selected]!));
      selected = next;
      paintDot(selected, select);
      selectedPath.visible = selected >= 0;
      if (selected >= 0) {
        const f = flybys[selected]!;
        selectedPath.geometry.setFromPoints(
          pathPoints(f, PATH_DAYS, 96).map((p) => new Vector3(...p)),
        );
        if (selectedLabel) selectedLabel.textContent = f.name;
      }
      schedule();
    },

    flyTo(id, instant = o.reducedMotion) {
      stopAutoRotate();
      const toTarget = new Vector3();
      const toPos = new Vector3();
      const i = id === null ? -1 : (indexOf.get(id) ?? -1);
      if (i < 0) {
        toPos.copy(WIDE_DIRECTION).multiplyScalar(wideDistance());
        userMoved = false;
      } else {
        // Stand beyond the asteroid, a little above and to one side, looking
        // back toward Earth so both are in view.
        const p = dotPosition(i, new Vector3());
        const out = p.clone().normalize();
        const side = new Vector3().crossVectors(Y_AXIS, out).normalize();
        const away = out
          .multiplyScalar(0.55)
          .addScaledVector(Y_AXIS, 0.5)
          .addScaledVector(side, 0.35);
        const distance = Math.min(13, Math.max(5.5, p.length() * 1.15));
        toPos.copy(p).addScaledVector(away.normalize(), distance);
        toTarget.copy(p).multiplyScalar(0.6);
        userMoved = true;
      }
      if (instant) {
        flight = null;
        camera.position.copy(toPos);
        controls.target.copy(toTarget);
        controls.enabled = o.interactive;
      } else {
        flight = {
          start: performance.now(),
          fromPos: camera.position.clone(),
          toPos,
          fromTarget: controls.target.clone(),
          toTarget,
        };
        controls.enabled = false;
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
      marker?.remove();
      canvas.remove();
    },
  };
}
