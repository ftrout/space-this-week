// The globe every Earth view shares: NASA's Blue Marble on a sphere, lit by
// the Sun from one direction, with a blue edge of atmosphere and a warm line
// where day turns to night. Earth-fixed: longitude 0 faces +Z and 90 E faces
// +X, as `toUnitVector` in src/shared/geo.ts has it.
import {
  CanvasTexture,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { toUnitVector, type LatLon } from '../../shared/geo.ts';
import { drawEarthTexture } from './earth-texture.ts';
import { earthPicture, loadTexture, type Tokens, type Track } from './scene-parts.ts';

/** How long start-up waits for the picture before drawing the map in its place. */
const PICTURE_WAIT_MS = 1200;
/** Maps narrower than this get the smaller drawn map. */
const EARTH_MAP_WIDE_PX = 960;

const EARTH_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPosition = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const EARTH_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  uniform float uNight;
  uniform float uDay;
  uniform vec3 uNightTint;
  uniform vec3 uTwilight;
  uniform float uTwilightStrength;
  uniform vec3 uAtmosphere;
  uniform float uRim;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPosition;
  void main() {
    vec3 n = normalize(vWorldNormal);
    float sun = dot(n, uSun);
    vec3 surface = texture2D(uMap, vUv).rgb;
    vec3 lit = surface * (uNight + (uDay - uNight) * max(sun, 0.0));
    // Night: the same Earth, without color and under a little blue light,
    // so coastlines can still be read.
    float grey = dot(lit, vec3(0.3, 0.59, 0.11));
    vec3 night = mix(lit, grey * uNightTint * 3.0, 0.7);
    vec3 color = mix(night, lit, smoothstep(-0.12, 0.12, sun));
    // Sunrise and sunset along the line between them.
    color += uTwilight * uTwilightStrength * exp(-pow(sun / 0.06, 2.0));
    // The atmosphere seen edge on, bright on the day side.
    float edge = pow(1.0 - max(dot(n, normalize(cameraPosition - vWorldPosition)), 0.0), 2.6);
    color += uAtmosphere * uRim * edge * (0.12 + 0.88 * smoothstep(-0.3, 0.3, sun));
    gl_FragColor = vec4(color, 1.0);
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
   * Puts NASA's picture on the globe. If it has not arrived within a moment,
   * draws the land map instead and swaps the picture in when it comes, then
   * calls `redraw`. A separate step because it takes a while: call it during
   * start-up, between pauses, not while building the scene.
   */
  prepareMap(viewWidthPx: number, redraw: () => void): Promise<void>;
  /** "picture" once NASA's picture is on, else "map". */
  readonly surface: 'picture' | 'map';
}

export function createGlobe(track: Track, tokens: Tokens, renderer: WebGLRenderer): Globe {
  const { token, number } = tokens;
  const sunDirection = new Vector3(0, 0, 1);
  let surface: 'picture' | 'map' = 'map';
  // Day and night need one dot product per pixel, so the globe has its own
  // small shader. three.js's lit materials did the same job with a program
  // that took a quarter of a second to compile on a mid-range phone.
  const material = track(
    new ShaderMaterial({
      vertexShader: EARTH_VERTEX,
      fragmentShader: EARTH_FRAGMENT,
      uniforms: {
        uMap: { value: null as Texture | null },
        uSun: { value: sunDirection },
        uNight: { value: number('--scene-globe-night') },
        uDay: { value: number('--scene-globe-day') },
        uNightTint: { value: new Color(token('--scene-night-tint')) },
        uTwilight: { value: new Color(token('--scene-twilight')) },
        uTwilightStrength: { value: number('--scene-twilight-strength') },
        uAtmosphere: { value: new Color(token('--scene-atmosphere')) },
        uRim: { value: number('--scene-rim-strength') },
      },
    }),
  );
  const mesh = new Mesh(track(new SphereGeometry(1, 96, 64)), material);
  // three.js wraps a map with 0 degrees east on +X; a quarter turn puts it on
  // +Z, where `toUnitVector` expects it.
  mesh.rotation.y = -Math.PI / 2;
  const usePicture = (map: Texture): void => {
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    material.uniforms['uMap']!.value = map;
    surface = 'picture';
  };
  return {
    mesh,
    sunDirection,
    get surface() {
      return surface;
    },
    async prepareMap(viewWidthPx, redraw) {
      const picture = loadTexture(earthPicture(true), track);
      const early = await Promise.race([
        picture,
        new Promise<'late'>((done) => setTimeout(() => done('late'), PICTURE_WAIT_MS)),
      ]);
      if (early && early !== 'late') return usePicture(early);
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
      if (early === 'late') {
        void picture.then((late) => {
          if (!late) return;
          usePicture(late);
          // The drawn map is no longer used: free its memory on the graphics card.
          map.dispose();
          redraw();
        });
      }
    },
  };
}
