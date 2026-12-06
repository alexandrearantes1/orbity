export const AU_KM = 149_597_870.7;
export const C_KM_S = 299_792.458;
export const J2000_JD = 2_451_545.0;
export const SECONDS_PER_DAY = 86_400;

/**
 * Render scale: 1 scene unit = 1,000 km (1 megameter).
 * Moon radius = 1.7374 units, Earth radius = 6.371 units,
 * Earth-Moon = 384.4 units, Sun radius = 696.34 units, 1 AU = 149,597.87 units.
 */
export const KM_TO_UNIT = 1e-3;
export const UNIT_TO_KM = 1_000;

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const TWO_PI = Math.PI * 2;
export const EARTH_EQUATORIAL_RADIUS_KM = 6378.137;
