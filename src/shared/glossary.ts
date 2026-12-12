// Jargon, explained where it appears. One or two calm sentences each.
// Used for inline "what does this mean?" toggles and the glossary section.

export interface GlossaryEntry {
  term: string;
  /** Plain-language explanation. */
  body: string;
  source: string;
}

export const GLOSSARY = {
  lunarDistance: {
    term: 'Moon distance (lunar distance, LD)',
    body: 'The average distance from Earth to the Moon: about 384,400 km (238,900 miles). Astronomers use it as a ruler for nearby space, so 5 Moon distances means five times farther away than the Moon.',
    source: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html',
  },
  potentiallyHazardous: {
    term: 'Potentially hazardous',
    body: 'A catalogue label, not a forecast. It means the asteroid is larger than about 140 metres and its orbit comes within 7.5 million km (about 19.5 Moon distances) of Earth\u2019s orbit at some point, so astronomers keep tracking it closely. It is not a prediction of an impact, and it says nothing about this week\u2019s pass.',
    source: 'https://cneos.jpl.nasa.gov/about/neo_groups.html',
  },
  sentry: {
    term: 'Sentry watch list',
    body: 'JPL\u2019s Sentry system keeps a list of asteroids whose future orbits are not yet known precisely enough to rule out every possible impact over the next century. Being listed usually means a very small chance, often less than one in a million, and most objects drop off the list as new observations arrive.',
    source: 'https://cneos.jpl.nasa.gov/sentry/intro.html',
  },
  logScale: {
    term: 'Log scale',
    body: 'Each ring is 10 times farther from Earth than the one inside it: 1, 10 and 100 Moon distances. Squeezing distance this way lets a pass inside the Moon\u2019s orbit and one 75 million km away share a single view. Earth and the Moon are drawn much larger than they would be.',
    source: 'https://cneos.jpl.nasa.gov/ca/',
  },
  uncertainty: {
    term: 'Uncertainty',
    body: 'An asteroid seen for only a few nights has a roughly known orbit. JPL publishes a range that the true distance and time almost certainly fall inside (3-sigma, about 99.7%), and it narrows as telescopes collect more observations.',
    source: 'https://ssd-api.jpl.nasa.gov/doc/cad.html',
  },
  sizeEstimate: {
    term: 'Estimated size',
    body: 'Most small asteroids have never been measured directly. Their size is estimated from how bright they look, so a dark rock and a smaller shiny one can appear the same. That is why sizes are shown as a range.',
    source: 'https://cneos.jpl.nasa.gov/tools/ast_size_est.html',
  },
  illustrativeDirection: {
    term: 'What is real in this view',
    body: 'How close each asteroid comes, how fast it moves and when it passes are JPL\u2019s numbers. The direction each one arrives from is illustrative: the close-approach table does not include it, so each path is drawn at a fixed, made-up angle.',
    source: 'https://ssd-api.jpl.nasa.gov/doc/cad.html',
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY;
