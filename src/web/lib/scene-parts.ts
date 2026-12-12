// Pieces both 3D scenes use: the star field, the glow around Earth and a
// reader for the design tokens. Only ever imported by a scene file, so
// three.js stays out of the first load.
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  type Color,
} from 'three';

export const DEG = Math.PI / 180;
/** Sharper than this costs battery on a phone for no visible gain. */
export const MAX_PIXEL_RATIO = 2;

/** Things to free when a scene is torn down. */
export type Track = <T extends { dispose(): void }>(item: T) => T;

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

/** 900 faint stars on a sphere far behind everything else. */
export function createStars(track: Track, color: Color, opacity: number): Points {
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
      color,
      size: 1.4 * Math.min(devicePixelRatio, MAX_PIXEL_RATIO),
      sizeAttenuation: false,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  return new Points(geometry, material);
}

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
