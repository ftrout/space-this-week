import type { Source } from '../../shared/types.ts';

/** Where the source lives. Shown in every footer. */
export const REPO_URL = 'https://github.com/ftrout/space-this-week';

/**
 * The pictures in the 3D scenes, served with the site (src/web/public/textures).
 * NASA asks to be credited; ESA asks the same for Gaia's data.
 */
export const PICTURE_CREDITS = {
  earth: {
    name: 'Blue Marble: Next Generation',
    url: 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/',
    credit: 'NASA Earth Observatory, by Reto Stöckli; the Earth in December 2004',
  },
  milkyWay: {
    name: 'Deep Star Maps 2020',
    url: 'https://svs.gsfc.nasa.gov/4851',
    credit:
      'NASA/Goddard Space Flight Center Scientific Visualization Studio; Gaia DR2: ESA/Gaia/DPAC',
  },
} satisfies Record<string, Source>;
