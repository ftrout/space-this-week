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
  openEvent: {
    term: 'Open event',
    body: 'EONET is NASA\u2019s running list of natural events, gathered from other agencies. An event is \u201copen\u201d while its source still reports it as going on; once it ends it gets a closing date and drops off this page. The list is a selection, not a record of everything happening on Earth.',
    source: 'https://eonet.gsfc.nasa.gov/docs/v3',
  },
  plannedBurn: {
    term: 'Planned burn (prescribed fire)',
    body: 'A fire lit on purpose by trained crews, in weather they choose, to clear dry brush and dead wood so that later wildfires have less to burn. The US Forest Service calls it \u201ca planned fire used to meet management objectives\u201d. Here planned burns are drawn as outlines and wildfires as solid squares.',
    source: 'https://www.fs.usda.gov/managing-land/prescribed-fire',
  },
  fireCoverage: {
    term: 'Why only fires in the United States?',
    body: 'Every fire in NASA\u2019s list comes from IRWIN, the reporting system shared by US fire agencies. Fires in the rest of the world are not in this feed, so an empty map elsewhere does not mean nothing is burning there.',
    source: 'https://eonet.gsfc.nasa.gov/api/v3/sources',
  },
  stormScale: {
    term: 'Hurricane wind scale',
    body: 'Hurricanes, typhoons and tropical cyclones are the same kind of storm under different local names. The Saffir-Simpson scale sorts them by sustained wind: Category 1 starts at 119 km/h (74 mph) and Category 5 at 252 km/h (157 mph). The scale describes wind only, not rain or flooding; forecasters report that wind in knots, and one knot is 1.852 km/h.',
    source: 'https://www.nhc.noaa.gov/aboutsshws.php',
  },
  icebergNames: {
    term: 'How icebergs get their names',
    body: 'The US National Ice Center tracks Antarctic icebergs at least 10 nautical miles (18.5 km) long or 20 square nautical miles (about 69 km\u00b2) in area. A name starts with a letter for the part of Antarctica where the iceberg was first seen, followed by a number. A letter at the end, as in A76C, marks a piece that broke off a larger iceberg.',
    source: 'https://usicecenter.gov/Products/AntarcIcebergs',
  },
  listedVolcano: {
    term: 'What puts a volcano on the list?',
    body: 'NASA\u2019s list takes volcanoes from the Smithsonian Global Volcanism Program. Being listed means activity was reported recently, such as ash, lava or explosions; it does not say how large the eruption is. The Smithsonian counts 40 to 50 eruptions under way around the world at any time, about 20 of them active on a given day.',
    source: 'https://volcano.si.edu/gvp_currenteruptions.cfm',
  },
  epicPhoto: {
    term: 'About the photo',
    body: 'EPIC is a camera on the DSCOVR spacecraft, which sits at a balance point between Earth and the Sun called L1 and always faces the sunlit side. It photographs the whole disc every 60 to 100 minutes. Pictures reach NASA\u2019s public archive a day or two after they are taken, so the latest photo is never from today.',
    source: 'https://epic.gsfc.nasa.gov/about/epic',
  },
  globeReal: {
    term: 'What is real on the globe',
    body: 'Positions, sizes, wind speeds and dates are as reported to NASA. The brighter half of the globe is where it is daytime right now, worked out from today\u2019s date and time; it stays put when you move the timeline. The land is a simplified drawing, not a photo, and clouds are not shown.',
    source: 'https://aa.usno.navy.mil/faq/sun_approx',
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY;
