import {
  AU_KM,
  DEG2RAD,
  EARTH_EQUATORIAL_RADIUS_KM,
  J2000_JD,
  RAD2DEG,
  TWO_PI,
} from './constants';
import type { OrbitalElements, Vec3 } from './types';

/** Gaussian gravitational constant k (AU^(3/2) / day) */
export const GAUSS_K = 0.01720209895;

export function normalizeRad(rad: number): number {
  const r = rad % TWO_PI;
  return r < 0 ? r + TWO_PI : r;
}

export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/**
 * Solves Kepler's elliptic equation M = E - e * sin(E) via Halley's method.
 * Robust across both circular orbits and extreme comets (e up to 0.99999).
 */
export function solveKepler(meanAnomalyRad: number, eccentricity: number): number {
  let M = normalizeRad(meanAnomalyRad);
  if (M > Math.PI) M -= TWO_PI;
  if (eccentricity <= 1e-12) return M < 0 ? M + TWO_PI : M;

  let E: number;
  if (eccentricity < 0.8) {
    E = M + eccentricity * Math.sin(M) + 0.5 * eccentricity * eccentricity * Math.sin(2 * M);
  } else if (Math.abs(M) < 0.25) {
    E = Math.sign(M) * Math.min(Math.PI, Math.cbrt(6 * Math.abs(M)));
  } else {
    E = M + 0.85 * eccentricity * (M >= 0 ? 1 : -1);
  }

  for (let iter = 0; iter < 32; iter++) {
    const sinE = Math.sin(E);
    const cosE = Math.cos(E);
    const f = E - eccentricity * sinE - M;
    const fPrime = 1 - eccentricity * cosE;
    const fDoublePrime = eccentricity * sinE;
    const denom = fPrime - (0.5 * f * fDoublePrime) / Math.max(1e-12, fPrime);
    const delta = Math.max(-0.5, Math.min(0.5, f / Math.max(1e-12, denom)));
    E -= delta;
    if (Math.abs(delta) < 1e-13) {
      break;
    }
  }
  return E;
}

/**
 * Solves the hyperbolic Kepler equation M_h = e * sinh(H) - H via Halley's method.
 * Clamps |H| <= 24 so multi-millennium scrubbing remains strictly finite.
 */
export function solveHyperbolicKepler(meanAnomalyH: number, eccentricity: number): number {
  if (Math.abs(meanAnomalyH) < 1e-14) return 0;
  const e = Math.max(1.000001, eccentricity);
  const absM = Math.abs(meanAnomalyH);

  let H =
    absM < 1
      ? meanAnomalyH / (e - 1)
      : Math.sign(meanAnomalyH) * Math.log((2 * absM) / e + 1.8);
  H = Math.max(-24, Math.min(24, H));

  for (let iter = 0; iter < 32; iter++) {
    const sinhH = Math.sinh(H);
    const coshH = Math.cosh(H);
    const f = e * sinhH - H - meanAnomalyH;
    const fp = e * coshH - 1;
    const fpp = e * sinhH;
    const denom = fp - (0.5 * f * fpp) / Math.max(1e-12, fp);
    const delta = Math.max(-2, Math.min(2, f / Math.max(1e-12, denom)));
    H = Math.max(-24, Math.min(24, H - delta));
    if (Math.abs(delta) < 1e-12) {
      break;
    }
  }
  return H;
}

/**
 * Solves Barker's equation D^3/3 + D = k * dt / sqrt(2 * q^3) for near-parabolic orbits (e ≈ 1).
 */
export function solveParabolicBarker(dtDays: number, qAu: number): number {
  const safeQ = Math.max(1e-4, qAu);
  const w = (1.5 * GAUSS_K * dtDays) / (Math.SQRT2 * Math.pow(safeQ, 1.5));
  const y = Math.cbrt(w + Math.sqrt(w * w + 1));
  return y - 1 / y;
}

function rotateOrbitalToThreeYUp(
  xOrb: number,
  yOrb: number,
  omegaNode: number,
  argPeri: number,
  i: number,
): Vec3 {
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
 * Evaluates Keplerian / universal conic orbital elements at Julian Date `jd`.
 * Supports both JPL secular planetary elements (3000 BC – 3000 AD) and
 * JPL SBDB perihelion-epoch conic elements (elliptic, near-parabolic, hyperbolic).
 * Returns position in km in Three.js Y-up coordinates.
 */
export function elementsToEclipticPosition(el: OrbitalElements, jd: number): Vec3 {
  if (el.tpJd !== undefined && el.qKm !== undefined) {
    const qKm = el.qKm;
    const qAu = qKm / AU_KM;
    const e = el.e;
    const dtDays = jd - el.tpJd;
    const inc = el.iDeg * DEG2RAD;
    const omegaNode = normalizeDeg(el.omegaNodeDeg) * DEG2RAD;
    const argPeri =
      normalizeDeg(el.argPeriDeg ?? el.varpiDeg - el.omegaNodeDeg) * DEG2RAD;

    let xOrb = 0;
    let yOrb = 0;

    if (e < 1 - 1e-6) {
      const aAu = qAu / (1 - e);
      const aKm = qKm / (1 - e);
      const n = GAUSS_K / Math.pow(aAu, 1.5);
      const M = n * dtDays;
      const E = solveKepler(M, e);
      xOrb = aKm * (Math.cos(E) - e);
      yOrb = aKm * Math.sqrt(1 - e * e) * Math.sin(E);
    } else if (Math.abs(1 - e) <= 1e-6) {
      const D = solveParabolicBarker(dtDays, qAu);
      xOrb = qKm * (1 - D * D);
      yOrb = 2 * qKm * D;
    } else {
      const aAbsAu = qAu / (e - 1);
      const aAbsKm = qKm / (e - 1);
      const n = GAUSS_K / Math.pow(aAbsAu, 1.5);
      const Mh = n * dtDays;
      const H = solveHyperbolicKepler(Mh, e);
      xOrb = aAbsKm * (e - Math.cosh(H));
      yOrb = aAbsKm * Math.sqrt(e * e - 1) * Math.sinh(H);
    }

    return rotateOrbitalToThreeYUp(xOrb, yOrb, omegaNode, argPeri, inc);
  }

  const d = jd - J2000_JD;
  const T = d / 36525.0;

  const a = Math.max(100, el.aKm + (el.aDotKm ?? 0) * T);
  const e = Math.max(0, Math.min(0.999, el.e + (el.eDot ?? 0) * T));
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

  return rotateOrbitalToThreeYUp(xOrb, yOrb, omegaNode, argPeri, i);
}

/**
 * Samples smooth orbit path vertices in km for conic small bodies.
 * Closed orbits (e < 0.98) sample uniformly in eccentric anomaly backwards from current E;
 * long-period & hyperbolic trajectories sample smoothly in true anomaly around perihelion.
 */
export function sampleConicOrbitPointsKm(
  el: OrbitalElements,
  jd: number,
  count: number,
  maxRadiusAu = 48,
): { points: Vec3[]; isClosed: boolean } {
  const qKm = el.qKm ?? el.aKm * (1 - el.e);
  const qAu = qKm / AU_KM;
  const e = el.e;
  const tpJd = el.tpJd ?? J2000_JD;
  const dtDays = jd - tpJd;
  const inc = el.iDeg * DEG2RAD;
  const omegaNode = normalizeDeg(el.omegaNodeDeg) * DEG2RAD;
  const argPeri =
    normalizeDeg(el.argPeriDeg ?? el.varpiDeg - el.omegaNodeDeg) * DEG2RAD;

  const points: Vec3[] = [];

  if (e < 0.98) {
    const aAu = qAu / (1 - e);
    const aKm = qKm / (1 - e);
    const n = GAUSS_K / Math.pow(aAu, 1.5);
    const M = n * dtDays;
    const Enow = solveKepler(M, e);
    const bFactor = Math.sqrt(1 - e * e);

    for (let k = 0; k < count; k++) {
      // Sample backward from Enow - TWO_PI to Enow so last vertex is exact body position
      const frac = count > 1 ? k / (count - 1) : 1;
      const E = Enow - TWO_PI * (1 - frac);
      const xOrb = aKm * (Math.cos(E) - e);
      const yOrb = aKm * bFactor * Math.sin(E);
      points.push(rotateOrbitalToThreeYUp(xOrb, yOrb, omegaNode, argPeri, inc));
    }
    return { points, isClosed: true };
  }

  // Open arc around perihelion covering both current body distance and inner/outer Solar System
  const livePos = elementsToEclipticPosition(el, jd);
  const rNowAu = Math.hypot(livePos.x, livePos.y, livePos.z) / AU_KM;
  const rLimitAu = Math.min(220, Math.max(maxRadiusAu, rNowAu * 1.12));

  const cosNuRaw = ((qAu * (1 + e)) / rLimitAu - 1) / e;
  const minCosHyper = e > 1 ? -1 / e + 0.004 : -0.9994;
  const cosNu = Math.max(minCosHyper, Math.min(0.999, cosNuRaw));
  const nuLimit = Math.acos(cosNu);
  const pKm = qKm * (1 + e);

  for (let k = 0; k < count; k++) {
    const frac = count > 1 ? k / (count - 1) : 0.5;
    const nu = -nuLimit + 2 * nuLimit * frac;
    const denom = Math.max(1e-5, 1 + e * Math.cos(nu));
    const rKm = pKm / denom;
    const xOrb = rKm * Math.cos(nu);
    const yOrb = rKm * Math.sin(nu);
    points.push(rotateOrbitalToThreeYUp(xOrb, yOrb, omegaNode, argPeri, inc));
  }

  return { points, isClosed: false };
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
