import { DEG2RAD } from './constants';
import { eclipticToThreeYUp } from './kepler';
import type { Vec3 } from './types';

export const J2000_OBLIQUITY_DEG = 23.43928;
const COS_EPS = Math.cos(J2000_OBLIQUITY_DEG * DEG2RAD);
const SIN_EPS = Math.sin(J2000_OBLIQUITY_DEG * DEG2RAD);

/** [raDeg, decDeg, vmag, bv] */
export type CompactStarTuple = [number, number, number, number];

/**
 * Transforms J2000 equatorial coordinates (Right Ascension in degrees, Declination in degrees)
 * into unit direction in Three.js Y-up J2000 ecliptic coordinates.
 */
export function equatorialToEclipticThreeYUp(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const cosDec = Math.cos(dec);

  const xEq = cosDec * Math.cos(ra);
  const yEq = cosDec * Math.sin(ra);
  const zEq = Math.sin(dec);

  const xEcl = xEq;
  const yEcl = yEq * COS_EPS + zEq * SIN_EPS;
  const zEcl = -yEq * SIN_EPS + zEq * COS_EPS;

  return eclipticToThreeYUp(xEcl, yEcl, zEcl);
}

/**
 * Converts stellar B-V color index to physical RGB in [0, 1] using
 * Ballesteros' effective temperature relation and Planckian blackbody sRGB approximation.
 */
export function bvToRgb(bv: number): [number, number, number] {
  const clamped = Math.max(-0.4, Math.min(2.0, bv));
  // Ballesteros (2012) T_eff formula
  const T =
    4600 * (1 / (0.92 * clamped + 1.7) + 1 / (0.92 * clamped + 0.62));

  // Convert Kelvin temperature (scaled by 100) to RGB using Tanner Helland / blackbody curve
  const t = T / 100;
  let r: number;
  let g: number;
  let b: number;

  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(Math.max(1, t)) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v / 255));
  let rr = clamp01(r);
  let gg = clamp01(g);
  let bb = clamp01(b);

  // Subtle saturation boost so spectral differences (blue Rigel vs amber Betelgeuse)
  // remain perceptible against deep space without looking neon.
  const lum = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
  const sat = 1.18;
  rr = Math.max(0, Math.min(1, lum + (rr - lum) * sat));
  gg = Math.max(0, Math.min(1, lum + (gg - lum) * sat));
  bb = Math.max(0, Math.min(1, lum + (bb - lum) * sat));

  return [rr, gg, bb];
}

/**
 * Maps visual apparent magnitude Vmag (Sirius = -1.46 .. faint naked-eye ~6.5)
 * to perceptual brightness [0..1] and point size in CSS px.
 */
export function magnitudeToBrightnessAndSize(mag: number): {
  brightness: number;
  size: number;
} {
  // Clamp magnitude to [-1.5, 7.2]
  const m = Math.max(-1.5, Math.min(7.2, mag));
  // Perceptual curve: bright stars pop cleanly, mag 6 stars remain delicate pinpoints
  const norm = (6.8 - m) / 8.3; // ~0..1
  const brightness = Math.max(0.18, Math.min(1.0, 0.18 + Math.pow(Math.max(0, norm), 1.45) * 0.92));
  const size = Math.max(1.25, Math.min(5.2, 1.25 + Math.pow(Math.max(0, norm), 2.0) * 3.9));
  return { brightness, size };
}
