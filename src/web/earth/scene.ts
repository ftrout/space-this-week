// The globe: Earth as it is lit right now, with a marker for every open
// natural event and the paths of the ones that move. Loaded on demand (after
// the headline and list are on screen); this file and the asteroid scene are
// the only ones that import three.js.
//
// Rendering is on demand: a frame is drawn only when something changed, and
// never while the tab is hidden, the canvas is off screen, or the photo is
// showing instead.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Line,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PerspectiveCamera,
  Points,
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
import { eventAt, isHurricaneStrength, shortName } from '../../shared/earth.ts';
import { interpolate, subsolarLatitudeDeg, toUnitVector, type LatLon } from '../../shared/geo.ts';
import { subsolarLongitudeDeg, sunLongitudeDeg } from '../../shared/sky.ts';
import type { EarthEvent, EventCategory } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { drawEarthTexture } from '../lib/earth-texture.ts';
import { createGlow, createStars, DEG, MAX_PIXEL_RATIO, readTokens } from '../lib/scene-parts.ts';

export interface EarthSceneOptions {
  container: HTMLElement;
  /** Layer for text labels. */
  labels: HTMLElement;
  events: EarthEvent[];
  timeMs: number;
  reducedMotion: boolean;
  /** Pixels on the right covered by UI, so the globe centres in what is left. */
  insetRight?: () => number;
  /** Pixels at the top covered by the headline (phone layout). */
  insetTop?: () => number;
  /** Pixels at the bottom covered by the legend (phone layout). */
  insetBottom?: () => number;
  onPick?: (id: string) => void;
}

export interface EarthSceneApi {
  setTime(ms: number): void;
  setSelected(id: string | null): void;
  /** Show one category only, or everything for null. */
  setFilter(category: EventCategory | null): void;
  /** Turn the globe to an event, or back to the whole-Earth view for null. */
  flyTo(id: string | null, instant?: boolean): void;
  /** False while the photo covers the globe: nothing is drawn. */
  setActive(active: boolean): void;
  stopAutoRotate(): void;
  dispose(): void;
}

const FOV = 32;
/** Maps narrower than this get the smaller Earth texture. */
const EARTH_MAP_WIDE_PX = 960;
/** Markers and paths float just above the surface (Earth's radius is 1). */
const MARKER_RADIUS = 1.012;
const TRACK_RADIUS = 1.006;
const GLOW_REACH = 1.045;
/** The globe plus its glow and a little air, for fitting it in the view. */
const FIT_RADIUS = 1.1;
/** The opening view looks this far east of noon, so the edge of night is in sight. */
const OPENING_OFFSET_DEG = 38;
const FLIGHT_MS = 1400;
/** The camera never looks straight down a pole: "up" must stay meaningful. */
const MAX_VIEW_LATITUDE = 62;

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  uniform float uNight;
  uniform float uDay;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  void main() {
    float light = uNight + (uDay - uNight) * max(dot(normalize(vWorldNormal), uSun), 0.0);
    gl_FragColor = vec4(texture2D(uMap, vUv).rgb * light, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Marker shape and size in CSS pixels, by category. */
const SHAPE: Record<EventCategory, { shape: number; size: number }> = {
  storm: { shape: 0, size: 18 },
  volcano: { shape: 1, size: 13 },
  iceberg: { shape: 2, size: 12 },
  wildfire: { shape: 3, size: 9 },
};
/** A planned burn is drawn as an outline, a wildfire filled in. */
const SHAPE_PLANNED = 4;

const MARKER_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aShape;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vShape;
  varying float vAlpha;
  varying float vPixels;
  void main() {
    vColor = aColor;
    vShape = aShape;
    vAlpha = aAlpha;
    vPixels = aSize * uPixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = vPixels;
  }
`;
// Each shape is a signed distance in a -1..1 square: negative is inside.
const MARKER_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vShape;
  varying float vAlpha;
  varying float vPixels;
  void main() {
    if (vAlpha <= 0.0) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d;
    if (vShape < 0.5) {
      // Storm: a ring with a dot in the middle.
      float r = length(p);
      d = min(abs(r - 0.74) - 0.14, r - 0.3);
    } else if (vShape < 1.5) {
      // Volcano: a triangle, point up.
      float halfWidth = 0.92 * (p.y + 0.82) / 1.56;
      d = max(abs(p.x) - halfWidth, p.y - 0.74);
    } else if (vShape < 2.5) {
      // Iceberg: a diamond.
      d = (abs(p.x) + abs(p.y) - 0.92) * 0.707;
    } else if (vShape < 3.5) {
      // Fire: a square.
      d = max(abs(p.x), abs(p.y)) - 0.7;
    } else {
      // Planned burn: the outline of a square.
      d = abs(max(abs(p.x), abs(p.y)) - 0.62) - 0.2;
    }
    float edge = 2.0 / vPixels;
    float alpha = (1.0 - smoothstep(-edge, edge, d)) * vAlpha;
    if (alpha <= 0.01) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;

const vec = (p: LatLon, radius: number, out = new Vector3()): Vector3 =>
  out.set(...toUnitVector(p)).multiplyScalar(radius);

/** A path over the surface through the points, bent along great circles. */
function pathOver(points: readonly LatLon[], radius: number): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const angle = vec(a, 1).angleTo(vec(b, 1));
    const steps = Math.max(1, Math.ceil(angle / (3 * DEG)));
    for (let s = 0; s < steps; s++) out.push(vec(interpolate(a, b, s / steps), radius));
  }
  const last = points.at(-1);
  if (last) out.push(vec(last, radius));
  return out;
}

export function createEarthScene(o: EarthSceneOptions): EarthSceneApi {
  const { container, events } = o;
  const indexOf = new Map(events.map((e, i) => [e.id, i]));
  const { token, number } = readTokens();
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

  // --- Sunlight: where the Sun is overhead at this moment -------------------
  /** Unit vector from the Earth's centre towards the Sun. */
  const sunDirection = new Vector3();
  const sunPoint = (): LatLon => {
    const now = Date.now();
    return {
      lat: subsolarLatitudeDeg(sunLongitudeDeg(now)),
      lon: subsolarLongitudeDeg(now),
    };
  };
  const placeSun = (): void => void vec(sunPoint(), 1, sunDirection);
  placeSun();

  // --- Earth ----------------------------------------------------------------
  // The map is drawn in its own step during start-up (see "First frame").
  // Day and night need one dot product per pixel, so the globe has its own
  // small shader. three.js's lit materials did the same job with a program
  // that took a quarter of a second to compile on a mid-range phone.
  const earthMaterial = track(
    new ShaderMaterial({
      vertexShader: EARTH_VERTEX,
      fragmentShader: EARTH_FRAGMENT,
      uniforms: {
        uMap: { value: null as CanvasTexture | null },
        uSun: { value: sunDirection },
        // Enough light at night that coastlines can still be read.
        uNight: { value: number('--scene-globe-night') },
        uDay: { value: number('--scene-globe-day') },
      },
    }),
  );
  const drawEarthMap = (): void => {
    const map = track(
      new CanvasTexture(
        drawEarthTexture(
          {
            ocean: token('--scene-ocean'),
            land: token('--scene-land'),
            coast: token('--scene-coast'),
          },
          container.clientWidth < EARTH_MAP_WIDE_PX ? 1024 : 2048,
        ),
      ),
    );
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    earthMaterial.uniforms['uMap']!.value = map;
  };
  const earth = new Mesh(track(new SphereGeometry(1, 96, 64)), earthMaterial);
  // three.js wraps a map with 0 degrees east on +X; a quarter turn puts it on
  // +Z, where `toUnitVector` expects it.
  earth.rotation.y = -Math.PI / 2;
  scene.add(
    earth,
    createGlow(track, 1, ink, number('--scene-globe-glow-opacity'), GLOW_REACH),
    createStars(track, ink2, number('--scene-star-opacity')),
  );

  // --- Paths of the events that move: one draw call --------------------------
  {
    const positions: number[] = [];
    for (const e of events) {
      const path = pathOver(e.track, TRACK_RADIUS);
      for (let i = 0; i < path.length - 1; i++) {
        positions.push(...path[i]!.toArray(), ...path[i + 1]!.toArray());
      }
    }
    const geometry = track(new BufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    const material = track(
      new LineBasicMaterial({
        color: ink,
        transparent: true,
        opacity: number('--scene-track-opacity'),
        depthWrite: false,
      }),
    );
    scene.add(new LineSegments(geometry, material));
  }
  // The selected event's path, drawn again in the selection color.
  const selectedPath = new Line(
    track(new BufferGeometry()),
    track(new LineBasicMaterial({ color: select, depthWrite: false })),
  );
  selectedPath.visible = false;
  selectedPath.frustumCulled = false;
  scene.add(selectedPath);

  // --- Markers: one draw call, rewritten as time changes ---------------------
  const count = events.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const shapes = new Float32Array(count);
  const alphas = new Float32Array(count);
  /** 0 when hidden by the filter or not yet reported at the timeline's moment. */
  const shown = new Float32Array(count);
  const baseColor = (e: EarthEvent): Color => (isHurricaneStrength(e) ? hazard : ink);
  events.forEach((e, i) => {
    const c = baseColor(e);
    colors.set([c.r, c.g, c.b], i * 3);
    sizes[i] = SHAPE[e.category].size;
    shapes[i] = e.category === 'wildfire' && e.planned ? SHAPE_PLANNED : SHAPE[e.category].shape;
  });
  const markerGeometry = track(new BufferGeometry());
  markerGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  markerGeometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  markerGeometry.setAttribute('aSize', new BufferAttribute(sizes, 1));
  markerGeometry.setAttribute('aShape', new BufferAttribute(shapes, 1));
  markerGeometry.setAttribute('aAlpha', new BufferAttribute(alphas, 1));
  const markerMaterial = track(
    new ShaderMaterial({
      vertexShader: MARKER_VERTEX,
      fragmentShader: MARKER_FRAGMENT,
      uniforms: { uPixelRatio: { value: 1 } },
      transparent: true,
      // Markers on the far side are faded out by hand (see `fadeFarSide`), so
      // a marker near the edge of the disc is never cut in half by the globe.
      depthTest: false,
      depthWrite: false,
    }),
  );
  const markers = new Points(markerGeometry, markerMaterial);
  markers.frustumCulled = false;
  markers.renderOrder = 2;
  scene.add(markers);

  // --- Camera and controls ----------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.5;
  controls.maxDistance = 9;
  controls.minPolarAngle = (90 - 80) * DEG;
  controls.maxPolarAngle = (90 + 80) * DEG;
  controls.autoRotate = !o.reducedMotion;
  controls.autoRotateSpeed = 0.3;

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
  /** The opening view: mostly daylight, with evening coming round the edge. */
  const wideDirection = (): Vector3 =>
    vec({ lat: 14, lon: sunPoint().lon + OPENING_OFFSET_DEG }, 1);
  camera.position.copy(wideDirection()).multiplyScalar(6);

  // --- State ------------------------------------------------------------------
  let time = o.timeMs;
  let filter: EventCategory | null = null;
  let selected = -1;
  let hovered = -1;
  let raf = 0;
  let pageVisible = !document.hidden;
  let onScreen = true;
  let active = true;
  let disposed = false;
  let firstFrame = true;
  let prepared = false;
  let userMoved = false;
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

  const markerPosition = (i: number, out: Vector3): Vector3 =>
    out.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);

  function applyTime(): void {
    events.forEach((e, i) => {
      const at = eventAt(e, time);
      shown[i] = at && (filter === null || filter === e.category) ? 1 : 0;
      if (at) positions.set(vec(at, MARKER_RADIUS, tmp).toArray(), i * 3);
    });
    markerGeometry.attributes['position']!.needsUpdate = true;
    placeSun();
  }

  /** Markers fade out as they pass over the edge of the disc to the far side. */
  function fadeFarSide(): void {
    for (let i = 0; i < count; i++) {
      // A point on a unit sphere faces the camera when (point . camera) > 1.
      const facing = markerPosition(i, tmp).dot(camera.position) / MARKER_RADIUS - 1;
      alphas[i] = shown[i]! * Math.min(1, Math.max(0, facing / 0.22));
    }
    markerGeometry.attributes['aAlpha']!.needsUpdate = true;
  }

  function paint(i: number, color: Color, scale: number): void {
    if (i < 0) return;
    colors.set([color.r, color.g, color.b], i * 3);
    sizes[i] = SHAPE[events[i]!.category].size * scale;
    markerGeometry.attributes['aColor']!.needsUpdate = true;
    markerGeometry.attributes['aSize']!.needsUpdate = true;
  }

  // --- Labels (DOM, so text stays crisp) --------------------------------------
  interface Label {
    el: HTMLElement;
    index: () => number;
  }
  const labels: Label[] = [];
  const addLabel = (text: string, cls: string, index: Label['index']): HTMLElement => {
    const el = h('span', { class: `scene-label ${cls}` }, text);
    o.labels.append(el);
    labels.push({ el, index });
    return el;
  };
  // Storms are few and are what people look for first: always named.
  events.forEach((e, i) => {
    if (e.category !== 'storm') return;
    addLabel(
      shortName(e),
      isHurricaneStrength(e) ? 'scene-label--hazard' : 'scene-label--body',
      () => (i === selected ? -1 : i),
    );
  });
  const hoverLabel = addLabel('', '', () => (hovered !== selected ? hovered : -1));
  const selectedLabel = addLabel('', 'scene-label--select', () => selected);
  const marker = h('span', { class: 'scene-marker', hidden: true });
  o.labels.append(marker);

  /** Scene position -> pixel position, or null when out of view. */
  function toScreen(v: Vector3): { x: number; y: number } | null {
    v.project(camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  }
  const markerOnScreen = (i: number): { x: number; y: number } | null =>
    i >= 0 && alphas[i]! > 0.35 ? toScreen(markerPosition(i, tmp)) : null;

  function placeLabels(): void {
    for (const label of labels) {
      const p = markerOnScreen(label.index());
      label.el.hidden = !p;
      if (p)
        label.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translateY(-50%)`;
    }
    const p = markerOnScreen(selected);
    marker.hidden = !p;
    if (p) marker.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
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
    fadeFarSide();
    if (firstFrame) {
      // The first time a shader is used, three.js asks the graphics process
      // about it and waits for the answer. Asked after the globe is drawn,
      // that wait is as long as drawing a globe that fills the screen for the
      // first time: half a second on slow graphics. So the small things go
      // first, on their own; this pass is drawn over before anyone sees it.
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
    }
    if (moving || flight || controls.autoRotate) schedule();
  }
  function schedule(): void {
    if (!raf && pageVisible && onScreen && active && !disposed) raf = requestAnimationFrame(frame);
  }

  // --- Size ---------------------------------------------------------------------
  function resize(): void {
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return; // hidden behind the photo
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    inset = Math.min(width * 0.6, o.insetRight?.() ?? 0);
    insetTop = Math.min(height * 0.5, o.insetTop?.() ?? 0);
    insetBottom = Math.min(height * 0.3, o.insetBottom?.() ?? 0);
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    markerMaterial.uniforms['uPixelRatio']!.value = ratio;
    camera.aspect = width / height;
    // Shift the picture so the globe is centred in the part of the view that
    // the panel, headline and legend do not cover.
    const shiftY = (insetBottom - insetTop) / 2;
    if (inset > 0 || shiftY !== 0) {
      camera.setViewOffset(width, height, inset / 2, shiftY, width, height);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (!userMoved && !flight) camera.position.setLength(fitDistance());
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
  function stopAutoRotate(): void {
    controls.autoRotate = false;
  }
  controls.addEventListener('start', () => {
    userMoved = true;
    stopAutoRotate();
  });
  controls.addEventListener('change', schedule);

  /** The marker nearest a pixel position, within `reach` pixels. */
  function nearest(x: number, y: number, reach: number): number {
    let best = -1;
    let bestD = reach * reach;
    for (let i = 0; i < count; i++) {
      const p = markerOnScreen(i);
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
      if (hit >= 0) o.onPick?.(events[hit]!.id);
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
    hoverLabel.textContent = hit >= 0 ? shortName(events[hit]!) : '';
    schedule();
  };
  const onLeave = (): void => {
    if (hovered < 0) return;
    hovered = -1;
    canvas.style.cursor = '';
    schedule();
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
    userMoved = true;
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
      if (selected >= 0) paint(selected, baseColor(events[selected]!), 1);
      selected = next;
      paint(selected, select, 1.3);
      const e = selected >= 0 ? events[selected]! : null;
      selectedPath.visible = !!e && e.track.length > 1;
      if (e) {
        if (e.track.length > 1)
          selectedPath.geometry.setFromPoints(pathOver(e.track, TRACK_RADIUS));
        selectedLabel.textContent = shortName(e);
      }
      schedule();
    },

    setFilter(category) {
      filter = category;
      applyTime();
      schedule();
    },

    flyTo(id, instant = o.reducedMotion) {
      stopAutoRotate();
      const i = id === null ? -1 : (indexOf.get(id) ?? -1);
      const to = new Vector3();
      let toDistance: number;
      if (i < 0) {
        to.copy(wideDirection());
        toDistance = fitDistance();
        userMoved = false;
      } else {
        const at = eventAt(events[i]!, time) ?? events[i]!;
        const lat = Math.min(MAX_VIEW_LATITUDE, Math.max(-MAX_VIEW_LATITUDE, at.lat));
        vec({ lat, lon: at.lon }, 1, to);
        toDistance = Math.min(5, Math.max(2.2, fitDistance() * 0.62));
        userMoved = true;
      }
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
    },

    setActive(on) {
      active = on;
      if (on) {
        resize();
        schedule();
      }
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
