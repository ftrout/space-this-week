// The 3D gallery: the newest pictures hang in space one behind another, the
// latest in front. Loaded on demand (this file is the only one on the page
// that imports three.js), after the headline and the words are on screen.
//
// Rendering is on demand: a frame is drawn only when something changed, and
// never while the tab is hidden or the canvas is scrolled out of view.
//
// The pictures come straight from NASA's image server, at a size its own
// resizer makes for a phone. Where they hang means nothing; the legend says so.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Spherical,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { apodImageUrl, type ApodImageBox } from '../../shared/apod.ts';
import type { ApodEntry } from '../../shared/types.ts';
import { h } from '../lib/dom.ts';
import { createSky, createStars, DEG, MAX_PIXEL_RATIO, readTokens } from '../lib/scene-parts.ts';

export interface GalleryOptions {
  container: HTMLElement;
  labels: HTMLElement;
  /** The pictures to hang, newest first. */
  entries: ApodEntry[];
  /** The words under a picture's corner: "Latest · Sat 12". */
  labelOf: (entry: ApodEntry, index: number) => string;
  reducedMotion: boolean;
  /** Pixels on the right covered by the panel (wide screens). */
  insetRight: () => number;
  /** Pixels on the left covered by the tour card, when the pictures sit beside it. */
  insetLeft: () => number;
  /** Pixels at the top covered by the headline or the tour card. */
  insetTop: () => number;
  /** Pixels at the bottom covered by the legend or the timeline. */
  insetBottom: () => number;
  /** A box (the headline) that no label may sit on, in window coordinates. */
  keepClear: () => DOMRect | null;
  onPick: (date: string) => void;
  /** Page Up or `[` asks for a newer picture; Page Down or `]` an older one. */
  onStep: (to: 'newer' | 'older') => void;
  /** Enter opens the picture in front full size. */
  onOpen: () => void;
}

export interface GalleryApi {
  /** Outline one picture in the selection colour. */
  setSelected(date: string | null): void;
  /** Bring one picture close, or step back to see them all for null. */
  flyTo(date: string | null, instant?: boolean): void;
  /** The insets changed (the headline grew, the tour card opened). */
  refit(): void;
  dispose(): void;
}

const FOV = 45;
/**
 * Each picture is a day older than the one in front: to the right, a little up
 * and back. The free part of the view is wider than tall on a phone and on a
 * desktop alike, so the row leans sideways more than upwards.
 */
const STEP = new Vector3(3.1, 0.5, -3.4);
/** Longer side of every picture, in scene units. */
const FRAME_LONG = 4;
/** Shape of a frame before its picture has arrived. */
const DEFAULT_ASPECT = 1.5;
/** Share of the free view a picture, or the whole gallery, may fill. */
const FILL = 0.9;
/** From the front and a little to the left, so the older ones fan out to the right. */
const OVERVIEW_DIRECTION = new Vector3(-0.5, 0.08, 1).normalize();
/** How far along the row the overview looks: nearer the front, where the big ones are. */
const OVERVIEW_AIM = 0.4;
const FLIGHT_MS = 1200;
const FADE_MS = 450;
/** How far the view may be turned: the pictures have no backs. */
const MAX_TURN = 0.9;
const MIN_TILT = 0.95;
const MAX_TILT = 2.2;
/** Pixels between a picture's corner and its label. */
const LABEL_GAP = 6;

interface Frame {
  entry: ApodEntry;
  group: Group;
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  line: LineBasicMaterial;
  w: number;
  h: number;
  /** 1 when it can be seen, 0 once the camera has gone past it. */
  opacity: number;
  texture: Texture | null;
  /** Size of the picture on it now; 0 while it is still the placeholder. */
  box: 0 | ApodImageBox;
  asked: Set<ApodImageBox>;
  failed: boolean;
  label: HTMLElement;
  /** Measured once it is on screen; 0 means measure again. */
  labelWidth: number;
  labelHeight: number;
}

export function createGalleryScene(o: GalleryOptions): GalleryApi {
  const { container } = o;
  const indexOf = new Map(o.entries.map((e, i) => [e.date, i]));

  // Colours and opacities come from the design tokens, never from this file.
  const { token, number } = readTokens();
  const ink2 = new Color(token('--color-ink-2'));
  const select = new Color(token('--color-select'));
  const frameOpacity = number('--scene-frame-opacity');

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setClearColor(new Color(token('--color-bg')));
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
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  // The Milky Way is placed for looks.
  const sky = createSky(track, { token, number });
  scene.add(createStars(track, { token, number }), sky.mesh);

  // --- Frames -----------------------------------------------------------------
  // Every frame starts with the same dark placeholder as its picture, so one
  // shader serves them all and nothing is compiled again when pictures arrive.
  const blank = document.createElement('canvas');
  blank.width = blank.height = 2;
  const blankContext = blank.getContext('2d')!;
  blankContext.fillStyle = token('--color-well');
  blankContext.fillRect(0, 0, 2, 2);
  const placeholder = track(new CanvasTexture(blank));
  placeholder.colorSpace = SRGBColorSpace;

  const plane = track(new PlaneGeometry(1, 1));
  const edge = track(new BufferGeometry());
  edge.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
      3,
    ),
  );

  const frames: Frame[] = o.entries.map((entry, i) => {
    const group = new Group();
    group.position.copy(STEP).multiplyScalar(i);
    const mesh = new Mesh(plane, track(new MeshBasicMaterial({ map: placeholder })));
    const line = track(
      new LineBasicMaterial({ color: ink2, transparent: true, opacity: frameOpacity }),
    );
    const outline = new LineLoop(edge, line);
    // Just in front of the picture, so the two never fight for the same pixels.
    outline.position.z = 0.004;
    outline.renderOrder = 1;
    group.add(mesh, outline);
    scene.add(group);
    const label = h('span', { class: 'scene-label scene-label--frame' }, o.labelOf(entry, i));
    // Out of sight until the first frame has put it beside its picture.
    label.hidden = true;
    o.labels.append(label);
    return {
      entry,
      group,
      mesh,
      line,
      w: 1,
      h: 1,
      opacity: 1,
      texture: null,
      box: 0,
      asked: new Set(),
      failed: false,
      label,
      labelWidth: 0,
      labelHeight: 0,
    };
  });

  function setShape(frame: Frame, aspect: number): void {
    frame.w = aspect >= 1 ? FRAME_LONG : FRAME_LONG * aspect;
    frame.h = aspect >= 1 ? FRAME_LONG / aspect : FRAME_LONG;
    for (const child of frame.group.children) child.scale.set(frame.w, frame.h, 1);
  }
  for (const frame of frames) setShape(frame, DEFAULT_ASPECT);

  // --- Camera and controls ------------------------------------------------------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.5;
  controls.minDistance = 2;
  controls.maxDistance = 200;
  controls.minAzimuthAngle = -MAX_TURN;
  controls.maxAzimuthAngle = MAX_TURN;
  controls.minPolarAngle = MIN_TILT;
  controls.maxPolarAngle = MAX_TILT;

  let width = 1;
  let height = 1;
  /** Shares of the view's half-width and half-height that are free of UI. */
  let freeX = 1;
  let freeY = 1;
  const tanV = Math.tan((FOV / 2) * DEG);

  interface Pose {
    pos: Vector3;
    target: Vector3;
  }
  const UP = new Vector3(0, 1, 0);
  const toCorner = new Vector3();
  const forward = new Vector3();
  const right = new Vector3();
  const up = new Vector3();

  /** Straight in front of one picture, as near as still shows all of it. */
  function closePose(frame: Frame): Pose {
    const tanH = tanV * (width / height);
    const d = Math.max(frame.h / 2 / (tanV * freeY), frame.w / 2 / (tanH * freeX)) / FILL;
    const target = frame.group.position.clone();
    return { pos: target.clone().add(new Vector3(0, 0, d)), target };
  }

  /** Would every corner of every picture be in the free part of the view? */
  function allInView(pos: Vector3, target: Vector3): boolean {
    forward.subVectors(target, pos).normalize();
    right.crossVectors(forward, UP).normalize();
    up.crossVectors(right, forward);
    const tanH = tanV * (width / height);
    for (const frame of frames) {
      for (const sx of [-0.5, 0.5]) {
        for (const sy of [-0.5, 0.5]) {
          toCorner
            .set(sx * frame.w, sy * frame.h, 0)
            .add(frame.group.position)
            .sub(pos);
          const depth = toCorner.dot(forward);
          if (depth < 0.5) return false;
          if (Math.abs(toCorner.dot(right)) > depth * tanH * freeX * FILL) return false;
          if (Math.abs(toCorner.dot(up)) > depth * tanV * freeY * FILL) return false;
        }
      }
    }
    return true;
  }

  /** Far enough back to see the whole gallery. */
  function widePose(): Pose {
    const first = frames[0]!;
    if (frames.length === 1) return closePose(first);
    const target = first.group.position.clone().lerp(frames.at(-1)!.group.position, OVERVIEW_AIM);
    const pos = new Vector3();
    let near = 2;
    let far = 160;
    for (let i = 0; i < 22; i++) {
      const mid = (near + far) / 2;
      pos.copy(target).addScaledVector(OVERVIEW_DIRECTION, mid);
      if (allInView(pos, target)) far = mid;
      else near = mid;
    }
    return { pos: target.clone().addScaledVector(OVERVIEW_DIRECTION, far), target };
  }

  // --- State ------------------------------------------------------------------
  /** The picture the camera is on, or -1 for the whole gallery. */
  let focus = -1;
  let selected = -1;
  let hovered = -1;
  let raf = 0;
  let last = 0;
  let pageVisible = !document.hidden;
  let onScreen = true;
  let disposed = false;
  let firstFrame = true;
  let prepared = false;
  let userMoved = false;
  let flight: { start: number; from: Pose; to: Pose } | null = null;

  const pose = (): Pose => (focus >= 0 ? closePose(frames[focus]!) : widePose());

  /** For the browser tests: what the camera has settled on, or "moving". */
  const arrived = (): void => {
    container.dataset['view'] = focus >= 0 ? frames[focus]!.entry.date : 'week';
  };

  function go(to: Pose, instant: boolean): void {
    userMoved = false;
    container.dataset['view'] = 'moving';
    if (instant) {
      arrived();
      flight = null;
      camera.position.copy(to.pos);
      controls.target.copy(to.target);
      controls.enabled = true;
    } else {
      flight = {
        start: performance.now(),
        from: { pos: camera.position.clone(), target: controls.target.clone() },
        to,
      };
      controls.enabled = false;
    }
    schedule();
  }

  /** A picture changed shape or the view changed size: keep the framing right. */
  function reframe(): void {
    const to = pose();
    // Seeing the whole gallery from farther than its opening view is allowed, a little.
    if (focus < 0) controls.maxDistance = to.pos.distanceTo(to.target) * 1.4;
    if (flight) flight.to = to;
    else if (!userMoved) go(to, true);
  }

  function paint(frame: Frame, i: number): void {
    const { material } = frame.mesh;
    material.opacity = frame.opacity;
    material.transparent = frame.opacity < 1;
    material.depthWrite = frame.opacity >= 1;
    frame.group.visible = frame.opacity > 0.01;
    frame.line.color.copy(i === selected || i === hovered ? select : ink2);
    frame.line.opacity = (i === selected ? 1 : frameOpacity) * frame.opacity;
    frame.label.classList.toggle('scene-label--select', i === selected);
  }
  frames.forEach(paint);

  // --- Pictures -------------------------------------------------------------------
  function report(): void {
    container.dataset['pictures'] = String(frames.filter((f) => f.box > 0).length);
    container.dataset['failed'] = String(frames.filter((f) => f.failed).length);
  }

  function load(frame: Frame, box: ApodImageBox): void {
    if (frame.asked.has(box) || frame.box >= box) return;
    frame.asked.add(box);
    const image = new Image();
    // No cookies and no referrer go to NASA's server with the request.
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.decoding = 'async';
    image.addEventListener('load', () => {
      if (disposed || frame.box >= box || image.naturalHeight === 0) return;
      const texture = new Texture(image);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.needsUpdate = true;
      frame.texture?.dispose();
      frame.texture = texture;
      frame.mesh.material.map = texture;
      frame.box = box;
      frame.failed = false;
      frame.label.textContent = o.labelOf(frame.entry, frames.indexOf(frame));
      frame.labelWidth = 0;
      setShape(frame, image.naturalWidth / image.naturalHeight);
      report();
      reframe();
      schedule();
    });
    image.addEventListener('error', () => {
      if (disposed || frame.box > 0) return;
      // The frame stays, empty; the words in the panel still describe the picture.
      frame.failed = true;
      frame.label.textContent = `${o.labelOf(frame.entry, frames.indexOf(frame))} · not loaded`;
      frame.labelWidth = 0;
      report();
      schedule();
    });
    image.src = apodImageUrl(frame.entry.imageUrl, box);
  }

  // --- Labels (DOM, so text stays crisp) ----------------------------------------
  const corner = new Vector3();
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  function placeLabels(): void {
    const clear = o.keepClear();
    const box = container.getBoundingClientRect();
    placed.length = 0;
    // The chosen picture's label is placed first, then the newest: when two
    // would overlap, the later one gives way.
    const order = frames
      .map((_, i) => i)
      .sort((a, b) => Number(b === selected) - Number(a === selected) || a - b);
    for (const i of order) {
      const frame = frames[i]!;
      // Above the top left corner: the one place no nearer picture covers.
      corner
        .set(-frame.w / 2, frame.h / 2, 0)
        .add(frame.group.position)
        .project(camera);
      const shown = frame.opacity > 0.5 && corner.z > -1 && corner.z < 1;
      frame.label.hidden = !shown;
      if (!shown) continue;
      if (frame.labelWidth === 0) {
        frame.labelWidth = frame.label.offsetWidth;
        frame.labelHeight = frame.label.offsetHeight;
      }
      // Along the top of the frame, but never past the right edge of the view.
      const x = Math.max(0, Math.min((corner.x * 0.5 + 0.5) * width, width - frame.labelWidth));
      const y = (-corner.y * 0.5 + 0.5) * height - LABEL_GAP;
      const at = { x0: x, y0: y - frame.labelHeight, x1: x + frame.labelWidth, y1: y };
      const onHeadline =
        clear !== null &&
        at.x0 + box.left < clear.right &&
        at.x1 + box.left > clear.left &&
        at.y0 + box.top < clear.bottom &&
        at.y1 + box.top > clear.top;
      const onLabel = placed.some(
        (p) => at.x0 < p.x1 && at.x1 > p.x0 && at.y0 < p.y1 && at.y1 > p.y0,
      );
      if (onHeadline || onLabel) {
        frame.label.hidden = true;
        continue;
      }
      placed.push(at);
      frame.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-100%)`;
    }
  }

  // --- Render loop ------------------------------------------------------------
  const ease = (k: number): number => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

  function frame(now: number): void {
    raf = 0;
    if (disposed || !prepared) return;
    const dt = Math.min(100, now - last);
    last = now;
    if (flight) {
      const k = Math.min(1, (now - flight.start) / FLIGHT_MS);
      const e = ease(k);
      camera.position.lerpVectors(flight.from.pos, flight.to.pos, e);
      controls.target.lerpVectors(flight.from.target, flight.to.target, e);
      if (k === 1) {
        flight = null;
        controls.enabled = true;
        arrived();
      }
    }
    // Pictures the camera has gone past fade out of the way.
    let fading = false;
    frames.forEach((f, i) => {
      const goal = focus >= 0 && i < focus ? 0 : 1;
      if (f.opacity === goal) return;
      const stepSize = o.reducedMotion ? 1 : dt / FADE_MS;
      f.opacity =
        goal > f.opacity
          ? Math.min(goal, f.opacity + stepSize)
          : Math.max(goal, f.opacity - stepSize);
      paint(f, i);
      fading ||= f.opacity !== goal;
    });
    const moving = controls.update();
    renderer.render(scene, camera);
    placeLabels();
    if (firstFrame) {
      firstFrame = false;
      // Read by the browser tests to confirm something was actually drawn.
      container.dataset['drawCalls'] = String(renderer.info.render.calls);
      container.dataset['ready'] = 'true';
      void sky.load().then(schedule);
      report();
      // The words and the empty frames are on screen: now fetch the pictures.
      for (const f of frames) load(f, 400);
      if (focus >= 0) load(frames[focus]!, 1024);
    }
    if (moving || flight || fading) schedule();
  }
  function schedule(): void {
    if (!raf && pageVisible && onScreen && !disposed) raf = requestAnimationFrame(frame);
  }

  // --- Size -------------------------------------------------------------------
  function resize(): void {
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    const inset = Math.min(width * 0.6, Math.max(0, o.insetRight()));
    // Whatever the page reports, a quarter of the width stays free too.
    const insetLeft = Math.min(Math.max(0, width * 0.75 - inset), Math.max(0, o.insetLeft()));
    const insetTop = Math.min(height * 0.5, Math.max(0, o.insetTop()));
    // Whatever the page reports, a fifth of the height stays free for the pictures.
    const insetBottom = Math.min(height * 0.8 - insetTop, Math.max(0, o.insetBottom()));
    freeX = (width - inset - insetLeft) / width;
    freeY = (height - insetTop - insetBottom) / height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Shift the picture so the gallery is centred in the part of the view that
    // the panel, headline and timeline do not cover.
    const shiftY = (insetBottom - insetTop) / 2;
    const shiftX = (inset - insetLeft) / 2;
    if (shiftX !== 0 || shiftY !== 0) {
      camera.setViewOffset(width, height, shiftX, shiftY, width, height);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    reframe();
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

  // --- Input ------------------------------------------------------------------
  controls.addEventListener('start', () => {
    userMoved = true;
  });
  controls.addEventListener('change', schedule);

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  /** The nearest picture under a pointer, or -1. */
  function pictureAt(e: PointerEvent): number {
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const seen = frames.filter((f) => f.opacity > 0.5).map((f) => f.mesh);
    const hit = raycaster.intersectObjects(seen, false)[0];
    return hit ? frames.findIndex((f) => f.mesh === hit.object) : -1;
  }

  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent): void => {
    down = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent): void => {
    // A press that did not move is a tap; anything else was a drag.
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && !flight) {
      const hit = pictureAt(e);
      if (hit >= 0) o.onPick(frames[hit]!.entry.date);
    }
    down = null;
  };
  const setHovered = (next: number): void => {
    if (next === hovered) return;
    const before = hovered;
    hovered = next;
    canvas.style.cursor = next >= 0 ? 'pointer' : '';
    if (before >= 0) paint(frames[before]!, before);
    if (next >= 0) paint(frames[next]!, next);
    schedule();
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && !e.buttons) setHovered(pictureAt(e));
  };
  const onLeave = (): void => setHovered(-1);

  // Keyboard: arrows turn the view, plus and minus move nearer and farther.
  // Page Up / [ and Page Down / ] step through the week; Enter opens the
  // picture in front. Those four work during a camera flight, so walking the
  // week is not held up by the move from one picture to the next.
  const offset = new Spherical();
  const onKey = (e: KeyboardEvent): void => {
    if (e.target !== container) return;
    switch (e.key) {
      case 'PageUp':
      case '[':
        e.preventDefault();
        o.onStep('newer');
        return;
      case 'PageDown':
      case ']':
        e.preventDefault();
        o.onStep('older');
        return;
      case 'Enter':
        e.preventDefault();
        o.onOpen();
        return;
    }
    if (flight) return;
    offset.setFromVector3(toCorner.copy(camera.position).sub(controls.target));
    switch (e.key) {
      case 'ArrowLeft':
        offset.theta -= 0.1;
        break;
      case 'ArrowRight':
        offset.theta += 0.1;
        break;
      case 'ArrowUp':
        offset.phi -= 0.07;
        break;
      case 'ArrowDown':
        offset.phi += 0.07;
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
    offset.theta = Math.min(MAX_TURN, Math.max(-MAX_TURN, offset.theta));
    offset.phi = Math.min(MAX_TILT, Math.max(MIN_TILT, offset.phi));
    offset.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, offset.radius));
    camera.position.setFromSpherical(offset).add(controls.target);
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

  // --- First frame ------------------------------------------------------------
  // Start-up runs as short steps with a pause between them, so the page keeps
  // responding while the shaders compile. The pictures are fetched only after
  // the first frame, and each one is drawn as it arrives.
  resize();
  if (!o.reducedMotion && focus < 0 && frames.length > 1) {
    // Open a little farther back and settle in, so the depth can be seen.
    const to = widePose();
    camera.position.copy(to.pos).addScaledVector(OVERVIEW_DIRECTION, 7);
    camera.position.x -= 2.5;
    go(to, false);
  }
  const pause = (): Promise<void> => new Promise((done) => setTimeout(done));
  void (async () => {
    await pause();
    if (disposed) return;
    await renderer.compileAsync(scene, camera).catch(() => undefined);
    prepared = true;
    last = performance.now();
    // The opening move starts now, not when it was planned.
    const opening = flight as { start: number } | null;
    if (opening) opening.start = last;
    schedule();
  })();

  return {
    setSelected(date) {
      const next = date === null ? -1 : (indexOf.get(date) ?? -1);
      if (next === selected) return;
      const before = selected;
      selected = next;
      if (before >= 0) paint(frames[before]!, before);
      if (next >= 0) paint(frames[next]!, next);
      schedule();
    },

    flyTo(date, instant = o.reducedMotion) {
      focus = date === null ? -1 : (indexOf.get(date) ?? -1);
      // Close up, a picture deserves more pixels than the small one it starts with.
      if (focus >= 0 && !firstFrame) load(frames[focus]!, 1024);
      const to = pose();
      if (focus < 0) controls.maxDistance = to.pos.distanceTo(to.target) * 1.4;
      go(to, instant);
    },

    refit: resize,

    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      container.removeEventListener('keydown', onKey);
      canvas.removeEventListener('webglcontextlost', onLost);
      controls.dispose();
      for (const f of frames) {
        f.texture?.dispose();
        f.label.remove();
      }
      for (const item of disposables) item.dispose();
      canvas.remove();
    },
  };
}
