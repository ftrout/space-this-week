// Pieces every 3D scene uses: the stars, the Milky Way behind them, the glow
// around a planet, the pictures and a reader for the design tokens. Only ever
// imported by a scene file, so three.js stays out of the first load.
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Points,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
} from 'three';

export const DEG = Math.PI / 180;
/** Sharper than this costs battery on a phone for no visible gain. */
export const MAX_PIXEL_RATIO = 2;

/**
 * Puts a scene label beside its point on screen: to the right, or to the left
 * when it would run off the right edge (a phone cut "1 LD · the Moon's
 * distance" short). `after` is the rest of the transform, such as centring it
 * on the point's height.
 */
export function placeLabel(
  el: HTMLElement,
  p: { x: number; y: number },
  viewWidth: number,
  after = ' translateY(-50%)',
): void {
  const w = el.offsetWidth;
  const flip = p.x + w > viewWidth && p.x - w >= 0;
  el.toggleAttribute('data-flip', flip);
  el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)${flip ? ' translateX(-100%)' : ''}${after}`;
}

/** Things to free when a scene is torn down. */
export type Track = <T extends { dispose(): void }>(item: T) => T;

export type Tokens = ReturnType<typeof readTokens>;

/** Colors and opacities come from the design tokens, never from a scene file. */
export function readTokens(): { token(name: string): string; number(name: string): number } {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string): string => css.getPropertyValue(name).trim();
  return { token, number: (name) => Number(token(name)) };
}

/** Small seeded generator so the star field is the same on every load. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Pictures -------------------------------------------------------------------
// Served with the site from src/web/public/textures. Credits in
// src/web/lib/site.ts (IMAGERY) and the README.

/** NASA's Blue Marble, December 2004. The narrow one is for small Earths. */
export const earthPicture = (wide: boolean): string =>
  wide ? '/textures/earth-2048.webp' : '/textures/earth-1024.webp';
/** The Milky Way from NASA's Deep Star Maps 2020, in right ascension and declination. */
export const MILKY_WAY_PICTURE = '/textures/milkyway-1024.webp';

/**
 * Loads a picture as a texture, decoded off the main thread where the browser
 * can. Null when it cannot be loaded: the scene keeps what it had.
 */
export async function loadTexture(url: string, track: Track): Promise<Texture | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob(), { imageOrientation: 'flipY' });
    const texture = track(new Texture(bitmap));
    // A bitmap cannot be flipped on upload, so it was flipped when decoded.
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

// --- Stars ----------------------------------------------------------------------

const STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STAR_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float light = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(vColor * light * uOpacity, 1.0);
    #include <colorspace_fragment>
  }
`;

const STAR_COUNT = 1400;

/**
 * Stars on a sphere far behind everything else, colored as real stars are,
 * from hot blue-white to cool orange, most of them faint. Placed for looks.
 */
export function createStars(track: Track, tokens: Tokens): Points {
  const { token, number } = tokens;
  // How common each color is among the stars bright enough to see.
  const palette: [Color, number][] = [
    [new Color(token('--scene-star-hot')), 0.22],
    [new Color(token('--scene-star-white')), 0.43],
    [new Color(token('--scene-star-warm')), 0.23],
    [new Color(token('--scene-star-cool')), 0.12],
  ];
  const random = seeded(7);
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const z = random() * 2 - 1;
    const a = random() * 2 * Math.PI;
    const r = Math.sqrt(1 - z * z) * 150;
    positions.set([Math.cos(a) * r, z * 150, Math.sin(a) * r], i * 3);
    let pick = random();
    let color = palette[0]![0];
    for (const [c, share] of palette) {
      color = c;
      if ((pick -= share) <= 0) break;
    }
    // Many faint stars, a few bright ones.
    const bright = Math.pow(random(), 3.2);
    colors.set(
      [color.r, color.g, color.b].map((v) => v * (0.35 + 0.65 * bright)),
      i * 3,
    );
    sizes[i] = 1.1 + 2.4 * bright;
  }
  const geometry = track(new BufferGeometry());
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new BufferAttribute(sizes, 1));
  const material = track(
    new ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: Math.min(devicePixelRatio, MAX_PIXEL_RATIO) },
        uOpacity: { value: number('--scene-star-opacity') },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  return new Points(geometry, material);
}

// --- The Milky Way --------------------------------------------------------------

export interface Sky {
  mesh: Mesh;
  /**
   * Turns the sky to match an Earth-fixed globe (longitude 0 on +Z, north on
   * +Y) at this sidereal angle, so each star sits where it really is.
   */
  alignWithEarth(siderealDeg: number): void;
  /** Loads the picture; call after the first frame. Resolves when it shows. */
  load(): Promise<void>;
}

/**
 * NASA's Milky Way map on a sphere behind the stars. Black, so unseen, until
 * the picture has loaded. Unless `alignWithEarth` is called it is placed for
 * looks.
 */
export function createSky(track: Track, tokens: Tokens): Sky {
  // A black stand-in from the start, so the shader is built with the scene's
  // others during start-up. Adding a map later rebuilds it: 400 to 700 ms of
  // blocked page in Lighthouse.
  const standIn = track(new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1));
  standIn.colorSpace = SRGBColorSpace;
  standIn.needsUpdate = true;
  const material = track(
    new MeshBasicMaterial({
      map: standIn,
      transparent: true,
      opacity: tokens.number('--scene-sky-opacity'),
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const geometry = track(new SphereGeometry(190, 64, 32));
  // Seen from inside, a sky map has right ascension growing to the left;
  // mirrored, it lines up with the globe's longitudes (see alignWithEarth).
  geometry.scale(-1, 1, 1);
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = -1;
  // Placed for looks: the band crosses the view at a slant.
  mesh.rotation.set(0.5, 2.2, 0.3);
  return {
    mesh,
    alignWithEarth(siderealDeg) {
      // Mirrored and unturned, right ascension `ra` faces longitude `ra - 90`
      // (three.js wraps a sphere starting from -X). The turn brings it over
      // longitude `ra - sidereal`, where that part of the sky is overhead.
      mesh.rotation.set(0, Math.PI / 2 - siderealDeg * DEG, 0);
    },
    async load() {
      const map = await loadTexture(MILKY_WAY_PICTURE, track);
      if (!map) return;
      material.map = map;
    },
  };
}

// --- Glow -----------------------------------------------------------------------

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

/**
 * A soft rim of light around a planet of the given radius. `reach` is how
 * far it extends: 1.09 suits a small disc, less suits a planet that fills the view.
 */
export function createGlow(
  track: Track,
  planetRadius: number,
  color: Color,
  opacity: number,
  reach = 1.09,
): Mesh {
  return new Mesh(
    track(new SphereGeometry(planetRadius * reach, 64, 48)),
    track(
      new ShaderMaterial({
        vertexShader: GLOW_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: { uColor: { value: color }, uOpacity: { value: opacity } },
        side: BackSide,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
}
