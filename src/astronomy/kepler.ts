import {
  DEG2RAD,
  EARTH_EQUATORIAL_RADIUS_KM,
  J2000_JD,
  RAD2DEG,
  TWO_PI,
} from './constants';
import type { OrbitalElements, Vec3 } from './types';

export function normalizeRad(rad: number): number {
  const r = rad % TWO_PI;
  return r < 0 ? r + TWO_PI : r;
}

export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/**
 * Solves Kepler's equation M = E - e * sin(E) via Newton-Raphson.
 */
export function solveKepler(meanAnomalyRad: number, eccentricity: number): number {
  const M = normalizeRad(meanAnomalyRad);
  let E = eccentricity < 0.8 ? M + eccentricity * Math.sin(M) : Math.PI;

  for (let iter = 0; iter < 16; iter++) {
    const f = E - eccentricity * Math.sin(E) - M;
    const fPrime = 1 - eccentricity * Math.cos(E);
    const delta = f / fPrime;
    E -= delta;
    if (Math.abs(delta) < 1e-12) {
      break;
    }
  }
  return E;
}

/**
 * Converts standard ecliptic coordinates (x_ecl, y_ecl, z_ecl) into
 * right-handed Three.js Y-up coordinates:
 *   +X = Vernal Equinox (0° ecliptic longitude)
 *   +Y = North Ecliptic Pole (+90° ecliptic latitude)
 *   -Z = +90° ecliptic longitude (counter-clockwise orbit seen from +Y)
 */
export function eclipticToThreeYUp(xEcl: number, yEcl: number, zEcl: number): Vec3 {
  return {
    x: xEcl,
    y: zEcl,
    z: -yEcl,
  };
}

/**
 * Rotates a Three.js Y-up vector around the +X axis by -tiltDeg, matching
 * a Three.js parent tilt group with `rotation.x = -tiltDeg * DEG2RAD`.
 */
export function rotateByObliquityX(v: Vec3, tiltDeg: number): Vec3 {
  if (tiltDeg === 0) return v;
  const rad = tiltDeg * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: v.x,
    y: v.y * c + v.z * s,
    z: -v.y * s + v.z * c,
  };
}

/**
 * Evaluates J2000 Keplerian orbital elements at Julian Date `jd`.
 * Returns position in km in Three.js Y-up coordinates.
 */
export function elementsToEclipticPosition(el: OrbitalElements, jd: number): Vec3 {
  const d = jd - J2000_JD;
  const T = d / 36525.0;

  const a = el.aKm + (el.aDotKm ?? 0) * T;
  const e = el.e + (el.eDot ?? 0) * T;
  const i = (el.iDeg + (el.iDotDeg ?? 0) * T) * DEG2RAD;
  const omegaNode = normalizeDeg(el.omegaNodeDeg + (el.omegaNodeDotDeg ?? 0) * T) * DEG2RAD;
  const varpi = normalizeDeg(el.varpiDeg + (el.varpiDotDeg ?? 0) * T) * DEG2RAD;

  const meanLonDeg =
    el.meanMotionDegPerDay !== undefined
      ? el.meanLongitudeDeg + el.meanMotionDegPerDay * d
      : el.meanLongitudeDeg + el.meanLongitudeDotDeg * T;
  const L = normalizeDeg(meanLonDeg) * DEG2RAD;

  const argPeri = varpi - omegaNode;
  const M = normalizeRad(L - varpi);
  const E = solveKepler(M, e);

  // Position in orbital plane
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(1 - e * e) * Math.sin(E);

  // Rotate from orbital plane to reference ecliptic/equatorial plane
  const cosO = Math.cos(omegaNode);
  const sinO = Math.sin(omegaNode);
  const cosW = Math.cos(argPeri);
  const sinW = Math.sin(argPeri);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const xEcl =
    (cosO * cosW - sinO * sinW * cosI) * xOrb +
    (-cosO * sinW - sinO * cosW * cosI) * yOrb;
  const yEcl =
    (sinO * cosW + cosO * sinW * cosI) * xOrb +
    (-sinO * sinW + cosO * cosW * cosI) * yOrb;
  const zEcl = sinW * sinI * xOrb + cosW * sinI * yOrb;

  return eclipticToThreeYUp(xEcl, yEcl, zEcl);
}

/**
 * High-accuracy perturbed geocentric lunar ephemeris (Paul Schlyter / Jean Meeus).
 */
export function computeMoonGeocentricEclipticKm(jd: number): Vec3 {
  const d = jd - 2_451_543.5;

  const N = normalizeDeg(125.1228 - 0.0529538083 * d) * DEG2RAD;
  const i = 5.1454 * DEG2RAD;
  const w = normalizeDeg(318.0634 + 0.1643573223 * d) * DEG2RAD;
  const aEarthRadii = 60.2666;
  const e = 0.0549;
  const M = normalizeDeg(115.3654 + 13.0649929509 * d) * DEG2RAD;

  const E = solveKepler(M, e);
  const xv = aEarthRadii * (Math.cos(E) - e);
  const yv = aEarthRadii * Math.sqrt(1 - e * e) * Math.sin(E);

  const v = Math.atan2(yv, xv);
  const rEarthRadii = Math.hypot(xv, yv);

  const cosN = Math.cos(N);
  const sinN = Math.sin(N);
  const vw = v + w;
  const cosVW = Math.cos(vw);
  const sinVW = Math.sin(vw);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const xh = rEarthRadii * (cosN * cosVW - sinN * sinVW * cosI);
  const yh = rEarthRadii * (sinN * cosVW + cosN * sinVW * cosI);
  const zh = rEarthRadii * (sinVW * sinI);

  let lon = Math.atan2(yh, xh);
  let lat = Math.atan2(zh, Math.hypot(xh, yh));
  let r = rEarthRadii;

  const Ms = normalizeDeg(356.047 + 0.9856002585 * d) * DEG2RAD;
  const ws = normalizeDeg(282.9404 + 4.70935e-5 * d) * DEG2RAD;
  const Ls = Ms + ws;

  const Lm = N + w + M;
  const D = Lm - Ls;
  const F = Lm - N;

  const dLonDeg =
    -1.274 * Math.sin(M - 2 * D) +
    0.658 * Math.sin(2 * D) -
    0.186 * Math.sin(Ms) -
    0.059 * Math.sin(2 * M - 2 * D) -
    0.057 * Math.sin(M - 2 * D + Ms) +
    0.053 * Math.sin(M + 2 * D) +
    0.046 * Math.sin(2 * D - Ms) +
    0.041 * Math.sin(M - Ms) -
    0.035 * Math.sin(D) -
    0.031 * Math.sin(M + Ms) -
    0.015 * Math.sin(2 * F - 2 * D) +
    0.011 * Math.sin(M - 4 * D);

  const dLatDeg =
    -0.173 * Math.sin(F - 2 * D) -
    0.055 * Math.sin(M - F - 2 * D) -
    0.046 * Math.sin(M + F - 2 * D) +
    0.033 * Math.sin(F + 2 * D) +
    0.017 * Math.sin(2 * M + F);

  const dR = -0.58 * Math.cos(M - 2 * D) - 0.46 * Math.cos(2 * D);

  lon += dLonDeg * DEG2RAD;
  lat += dLatDeg * DEG2RAD;
  r += dR;

  const T = (jd - J2000_JD) / 36525.0;
  const lonJ2000 = lon - 1.396971278 * T * DEG2RAD;

  const rKm = r * EARTH_EQUATORIAL_RADIUS_KM;
  const cosLat = Math.cos(lat);
  const xEcl = rKm * cosLat * Math.cos(lonJ2000);
  const yEcl = rKm * cosLat * Math.sin(lonJ2000);
  const zEcl = rKm * Math.sin(lat);

  return eclipticToThreeYUp(xEcl, yEcl, zEcl);
}

/**
 * Computes angular separation in degrees between two 3D vectors.
 */
export function angularSeparationDeg(a: Vec3, b: Vec3): number {
  const magA = Math.hypot(a.x, a.y, a.z);
  const magB = Math.hypot(b.x, b.y, b.z);
  if (magA === 0 || magB === 0) return 0;
  const dot = (a.x * b.x + a.y * b.y + a.z * b.z) / (magA * magB);
  const clamped = Math.max(-1, Math.min(1, dot));
  return Math.acos(clamped) * RAD2DEG;
}
