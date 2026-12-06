import { J2000_JD, SECONDS_PER_DAY, TWO_PI } from './constants';

const UNIX_EPOCH_JD = 2_440_587.5;

export function dateToJulianDate(date: Date): number {
  return date.getTime() / (SECONDS_PER_DAY * 1000) + UNIX_EPOCH_JD;
}

export function julianDateToDate(jd: number): Date {
  return new Date((jd - UNIX_EPOCH_JD) * SECONDS_PER_DAY * 1000);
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
  return `${y}-${m}-${d} ${hh}:${mm}:${ss} UTC`;
}
