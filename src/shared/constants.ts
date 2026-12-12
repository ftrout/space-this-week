// Physical constants and reference values. Every value names its source so a
// reader can check it. Do not inline these numbers anywhere else.

/** Astronomical unit in km. IAU 2012 Resolution B2 (exact). */
export const AU_KM = 149_597_870.7;

/**
 * One lunar distance (LD) in km: the Moon's mean distance from Earth.
 * NASA Moon Fact Sheet, semimajor axis.
 * https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html
 */
export const LUNAR_DISTANCE_KM = 384_400;

/** Earth's volumetric mean radius in km. NASA Earth Fact Sheet. */
export const EARTH_RADIUS_KM = 6371;

/** Moon's volumetric mean radius in km. NASA Moon Fact Sheet. */
export const MOON_RADIUS_KM = 1737.4;

/** Speed of light in km/s (exact, SI definition). */
export const LIGHT_SPEED_KMS = 299_792.458;

/**
 * JPL reports close-approach times in Barycentric Dynamical Time (TDB).
 * TDB − UTC = 32.184 s (TT − TAI) + 37 s (TAI − UTC since 2017-01-01), with
 * TDB within 2 ms of TT. Update if a leap second is ever added.
 * https://www.iers.org/IERS/EN/Science/EarthRotation/TAI-UTC.html
 */
export const TDB_MINUS_UTC_MS = 69_184;

/** Julian date of the Unix epoch, 1970-01-01T00:00:00Z. */
export const JD_UNIX_EPOCH = 2_440_587.5;

export const MS_PER_DAY = 86_400_000;

/** Kilometres in one nautical mile (exact, by international definition). */
export const KM_PER_NAUTICAL_MILE = 1.852;

/** Square kilometres in one acre (exact: 4,046.8564224 m²). */
export const KM2_PER_ACRE = 0.0040468564224;

/**
 * The Sun's radius in km (IAU 2015 nominal solar radius, also NASA's Sun Fact Sheet).
 * https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html
 */
export const SUN_RADIUS_KM = 695_700;

/** How far back the space weather page looks for eruptions on the Sun, in days. */
export const CME_WINDOW_DAYS = 7;

/** Length of one Kp reading: NOAA publishes the index for 3-hour windows. */
export const KP_WINDOW_MS = 3 * 3_600_000;

/** How far back the Earth page looks for open natural events, in days. */
export const EVENT_WINDOW_DAYS = 30;

/**
 * Albedo range used to turn brightness (absolute magnitude H) into a size
 * range when no diameter has been measured. 0.25 gives the smaller size and
 * 0.05 the larger. Same range NASA's NeoWs publishes.
 * https://cneos.jpl.nasa.gov/tools/ast_size_est.html
 */
export const ALBEDO_BRIGHT = 0.25;
export const ALBEDO_DARK = 0.05;

/** How far out a flyby counts as "passing Earth", in au (about 195 LD). */
export const FLYBY_MAX_DISTANCE_AU = 0.5;

/** Length of the window we show, in days. */
export const WINDOW_DAYS = 7;
