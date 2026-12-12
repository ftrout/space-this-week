// The globe both Earth views share: a sphere with the land map on it, lit by
// the Sun from one direction. Earth-fixed: longitude 0 faces +Z and 90 E
// faces +X, as `toUnitVector` in src/shared/geo.ts has it.
import {
  CanvasTexture,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { toUnitVector, type LatLon } from '../../shared/geo.ts';
import { drawEarthTexture } from './earth-texture.ts';
import type { readTokens, Track } from './scene-parts.ts';

/** Maps narrower than this get the smaller Earth texture. */
const EARTH_MAP_WIDE_PX = 960;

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

/** A place on the globe as a point in the scene, `radius` from the centre. */
export const globePoint = (p: LatLon, radius: number, out = new Vector3()): Vector3 =>
  out.set(...toUnitVector(p)).multiplyScalar(radius);

export interface Globe {
  mesh: Mesh;
  /** Unit vector from Earth's centre towards the Sun. Change it to move the daylight. */
  sunDirection: Vector3;
  /**
   * Draws the land map. A separate step because it takes a while: call it
   * during start-up, between pauses, not while building the scene.
   */
  drawMap(viewWidthPx: number): void;
}

export function createGlobe(
  track: Track,
  tokens: ReturnType<typeof readTokens>,
  renderer: WebGLRenderer,
): Globe {
  const { token, number } = tokens;
  const sunDirection = new Vector3(0, 0, 1);
  // Day and night need one dot product per pixel, so the globe has its own
  // small shader. three.js's lit materials did the same job with a program
  // that took a quarter of a second to compile on a mid-range phone.
  const material = track(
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
  const mesh = new Mesh(track(new SphereGeometry(1, 96, 64)), material);
  // three.js wraps a map with 0 degrees east on +X; a quarter turn puts it on
  // +Z, where `toUnitVector` expects it.
  mesh.rotation.y = -Math.PI / 2;
  return {
    mesh,
    sunDirection,
    drawMap(viewWidthPx) {
      const map = track(
        new CanvasTexture(
          drawEarthTexture(
            {
              ocean: token('--scene-ocean'),
              land: token('--scene-land'),
              coast: token('--scene-coast'),
            },
            viewWidthPx < EARTH_MAP_WIDE_PX ? 1024 : 2048,
          ),
        ),
      );
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      material.uniforms['uMap']!.value = map;
    },
  };
}
