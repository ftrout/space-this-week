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
    body: 'Positions, sizes, wind speeds and dates are as reported to NASA. The brighter half of the globe is where it is daytime right now, worked out from today\u2019s date and time; it stays put when you move the timeline. The surface is NASA\u2019s Blue Marble, a cloud-free mosaic of the Earth in December 2004 (not today\u2019s weather), with NASA\u2019s Milky Way behind it where it really is in the sky.',
    source: 'https://aa.usno.navy.mil/faq/sun_approx',
  },
  cme: {
    term: 'Eruption (coronal mass ejection, CME)',
    body: 'A huge cloud of electrically charged gas and magnetic field thrown off by the Sun. NOAA describes them as \u201clarge expulsions of plasma and magnetic field from the Sun\u2019s corona\u201d that can carry billions of tons of material. Most miss Earth; one that arrives can shake Earth\u2019s magnetic field for a while, which is what makes aurora spread.',
    source: 'https://www.swpc.noaa.gov/phenomena/coronal-mass-ejections',
  },
  kp: {
    term: 'Kp index',
    body: 'A number from 0 to 9 that says how disturbed Earth\u2019s magnetic field is, worked out for every three hours from instruments around the world. Below 5 is ordinary; 5 and above is called a geomagnetic storm, which NOAA grades from G1 (minor, Kp 5) to G5 (extreme, Kp 9). The higher Kp goes, the farther from the poles aurora can be seen.',
    source: 'https://www.swpc.noaa.gov/products/planetary-k-index',
  },
  magneticLatitude: {
    term: 'Magnetic latitude',
    body: 'Aurora forms in rings around Earth\u2019s magnetic poles, which are not where the geographic poles are. Magnetic latitude measures how far a place is from the magnetic equator along Earth\u2019s real magnetic field, so the map can mislead: Toronto is at about 52\u00b0 magnetic, while Paris, farther north on the map, is at about 44\u00b0. This page works it out from the International Geomagnetic Reference Field.',
    source: 'https://www.ncei.noaa.gov/products/international-geomagnetic-reference-field',
  },
  auroraRule: {
    term: 'How the aurora chance is worked out',
    body: 'NOAA\u2019s rule of thumb: the edge of the aurora zone sits near 66\u00b0 magnetic latitude when Kp is 0 and moves about 2\u00b0 towards the equator for each step of Kp. This page says \u201cgood chance\u201d when that edge reaches your place and \u201cpossible\u201d when it is within 500 km, half the 1,000 km NOAA gives for a perfect view. Only hours with the Sun at least 12\u00b0 below the horizon count, and clouds, moonlight and city lights are not known to this page.',
    source: 'https://www.swpc.noaa.gov/content/tips-viewing-aurora',
  },
  arrivalForecast: {
    term: 'How sure is the arrival time?',
    body: 'It comes from WSA-ENLIL, a computer model of the solar wind that NASA runs for eruptions it has measured, and NASA quotes its arrival times as give or take 7 hours. Whether an arrival brings aurora also depends on the cloud\u2019s magnetic field, which is not known until it is nearly here. These are research forecasts: NOAA\u2019s Space Weather Prediction Center issues the official ones.',
    source: 'https://ccmc.gsfc.nasa.gov/tools/DONKI/',
  },
  speedClass: {
    term: 'Speed classes',
    body: 'NASA\u2019s forecasters sort eruptions by speed: S under 500 km/s, C (common) 500 to 999, O (occasional) 1,000 to 1,999, R (rare) 2,000 to 2,999 and ER (extremely rare) above that. NOAA gives the full range as slower than 250 km/s to nearly 3,000 km/s.',
    source: 'https://ccmc.gsfc.nasa.gov/DONKI/guide/data-reference/',
  },
  sunViewReal: {
    term: 'What is real in the Sun to Earth view',
    body: 'Each shell is one eruption, pointing the way NASA measured it and as wide as measured, moving at a steady pace: to NASA\u2019s predicted arrival time when there is one, otherwise at its measured speed. Real clouds change speed and shape on the way, and the model\u2019s cloud is more ragged than a neat cone, so a \u201cglancing blow\u201d can look like a miss here. The Sun and Earth are drawn far larger than life, the view turns with Earth so that Earth stays put, and eruptions whose direction was not measured are listed but not drawn.',
    source: 'https://ccmc.gsfc.nasa.gov/tools/DONKI/',
  },
  auroraViewReal: {
    term: 'What is real in the aurora view',
    body: 'The bright band is where NOAA\u2019s rule of thumb puts the aurora zone for the Kp at the time on the timeline, following Earth\u2019s real magnetic field; the thin line outside it is how far away it may be seen low on the horizon. The band\u2019s width is illustrative, and the real aurora is patchier and leans towards the night side: NOAA\u2019s 30-minute forecast maps it properly. Day and night on this globe follow the timeline.',
    source: 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast',
  },
  apod: {
    term: 'Astronomy Picture of the Day',
    body: 'A NASA website that has shown a different image or video of the universe each day since June 16, 1995, each with a short explanation written by a professional astronomer. Astronomers Robert Nemiroff and Jerry Bonnell have written it since 1995. The explanations and links on this page are theirs, unchanged.',
    source: 'https://science.nasa.gov/apod/apod-about',
  },
  apodRights: {
    term: 'Whose pictures are these?',
    body: 'Each picture belongs to whoever is credited under it. NASA\u2019s own images are in the public domain, but many of these are by photographers and observatories who keep their copyright, so ask the owner before reusing one. This site keeps no copies: your browser loads each picture and video straight from NASA\u2019s server.',
    source: 'https://science.nasa.gov/apod/apod-about',
  },
  galleryReal: {
    term: 'What is real in the gallery',
    body: 'The pictures, their dates and their order are real: the newest hangs in front and each one behind it is a day older. Where they hang means nothing: this is a gallery, not a map of the sky, and the stars behind are decoration. Pictures are shown smaller than NASA\u2019s originals so they load quickly on a phone; each one links to the full-size file.',
    source: 'https://science.nasa.gov/apod/archive/',
  },
  issOrbitData: {
    term: 'Where do these positions come from?',
    body: 'The US Space Force tracks the station and publishes the size, shape and tilt of its orbit; CelesTrak passes that on. From those few numbers a standard model called SGP4 works out where the station is at any moment, and this page runs that model on your device, so nothing here is a live signal from the station. The answer drifts as the orbit data gets older, and can be off after the station fires its engines, until a new measurement arrives.',
    source: 'https://celestrak.org/NORAD/documentation/gp-data-formats.php',
  },
  visiblePass: {
    term: 'Why can it only be seen near dawn and dusk?',
    body: 'The station has no bright lights of its own: you see sunlight bouncing off it. So it has to be in sunlight, 400 km up, while the sky where you stand is already dark, and that only happens for a few hours after sunset and before sunrise. In the middle of the night it is usually in Earth\u2019s shadow, and by day the sky is too bright.',
    source: 'https://www.nasa.gov/spot-the-station',
  },
  degreesUp: {
    term: 'Degrees above the horizon',
    body: 'How high something is in the sky: the horizon is 0\u00b0 and straight overhead is 90\u00b0. A pass that reaches 45\u00b0 climbs halfway up the sky. Higher passes are brighter and last longer.',
    source: 'https://www.nasa.gov/spot-the-station',
  },
  issViewReal: {
    term: 'What is real in this view',
    body: 'The station\u2019s position, its height above the ground (drawn to scale), its path and the edge of day and night are worked out for the time on the timeline. The ring is the edge of what the crew could see over a smooth Earth with no clouds. The station itself is drawn as a dot far larger than life: at this scale it would be much too small to see.',
    source: 'https://www.nasa.gov/international-space-station/space-station-facts-and-figures/',
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY;
