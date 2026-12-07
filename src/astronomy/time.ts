import { J2000_JD, SECONDS_PER_DAY, TWO_PI } from './constants';

const UNIX_EPOCH_JD = 2_440_587.5;

/**
 * Full 6,000-year valid span of JPL Standish secular planetary elements:
 * 3000 BC (astronomical year -2999) to 3000 AD.
 */
export const MIN_EPHEMERIS_YEAR = -2999;
export const MAX_EPHEMERIS_YEAR = 3000;

export function dateToJulianDate(date: Date): number {
  return date.getTime() / (SECONDS_PER_DAY * 1000) + UNIX_EPOCH_JD;
}

export function julianDateToDate(jd: number): Date {
  return new Date((jd - UNIX_EPOCH_JD) * SECONDS_PER_DAY * 1000);
}

/**
 * Converts an astronomical UTC date (where 0 = 1 BC, -2999 = 3000 BC) to Julian Date.
 * Uses setUTCFullYear to avoid Date.UTC()'s 0..99 -> 1900..1999 remapping.
 */
export function yearToJulianDate(
  astroYear: number,
  month = 1,
  day = 1,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  const d = new Date(0);
  d.setUTCFullYear(astroYear, month - 1, day);
  d.setUTCHours(hour, minute, second, 0);
  return dateToJulianDate(d);
}

export const MIN_EPHEMERIS_JD = yearToJulianDate(MIN_EPHEMERIS_YEAR, 1, 1, 0, 0, 0);
export const MAX_EPHEMERIS_JD = yearToJulianDate(MAX_EPHEMERIS_YEAR, 12, 31, 23, 59, 59);

export function clampEphemerisJd(jd: number): number {
  if (!Number.isFinite(jd)) return J2000_JD;
  return Math.max(MIN_EPHEMERIS_JD, Math.min(MAX_EPHEMERIS_JD, jd));
}

/**
 * Parses user-entered epochs such as "3000 BC", "44 BC", "-2500", "1986",
 * "2029 AD", or "1997-04-01" into a clamped Julian Date.
 */
export function parseEpochInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = /^(-?\d{1,4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const astroYear = Number(isoMatch[1]);
    const month = Math.max(1, Math.min(12, Number(isoMatch[2])));
    const day = Math.max(1, Math.min(31, Number(isoMatch[3])));
    if (!Number.isFinite(astroYear)) return null;
    return clampEphemerisJd(yearToJulianDate(astroYear, month, day));
  }

  const bcMatch = /^(\d{1,4})\s*(?:bc|bce)$/i.exec(trimmed);
  if (bcMatch) {
    const bc = Number(bcMatch[1]);
    if (!Number.isFinite(bc) || bc < 1) return null;
    return clampEphemerisJd(yearToJulianDate(1 - bc, 6, 15));
  }

  const adMatch = /^(\d{1,4})\s*(?:ad|ce)$/i.exec(trimmed);
  if (adMatch) {
    const ad = Number(adMatch[1]);
    if (!Number.isFinite(ad) || ad < 1) return null;
    return clampEphemerisJd(yearToJulianDate(ad, 6, 15));
  }

  const numMatch = /^(-?\d{1,4})$/.exec(trimmed);
  if (numMatch) {
    const astroYear = Number(numMatch[1]);
    if (!Number.isFinite(astroYear)) return null;
    return clampEphemerisJd(yearToJulianDate(astroYear, 6, 15));
  }

  return null;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortEpoch(jd: number): string {
  const date = julianDateToDate(jd);
  const y = date.getUTCFullYear();
  const mon = SHORT_MONTHS[date.getUTCMonth()] ?? 'Jan';
  if (y <= 0) {
    return `${mon} ${1 - y} BC`;
  }
  return `${mon} ${y}`;
}

/**
 * Greenwich Mean Sidereal Time (GMST) in radians [0, 2π)
 * using the IAU 1982 / Meeus high-precision polynomial.
 */
export function greenwichMeanSiderealTimeRad(jd: number): number {
  const d = jd - J2000_JD;
  const t = d / 36525.0;
  const gmstDeg =
    280.46061837 +
    360.98564736629 * d +
    0.000387933 * t * t -
    (t * t * t) / 38_710_000.0;
  const wrappedDeg = ((gmstDeg % 360) + 360) % 360;
  return ((wrappedDeg * Math.PI) / 180) % TWO_PI;
}

export function formatUtcDate(jd: number): string {
  const date = julianDateToDate(jd);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  if (y <= 0) {
    return `${1 - y} BC · ${m}-${d} ${hh}:${mm}:${ss} UTC`;
  }
  return `${String(y).padStart(4, '0')}-${m}-${d} ${hh}:${mm}:${ss} UTC`;
}
