import { describe, expect, it } from 'vitest';
import starsJson from '../../public/data/stars_bsc5.json';
import { DEG2RAD } from './constants';
import { angularSeparationDeg } from './kepler';
import {
  bvToRgb,
  equatorialToEclipticThreeYUp,
  J2000_OBLIQUITY_DEG,
  magnitudeToBrightnessAndSize,
  type CompactStarTuple,
} from './stars';

describe('Real Star Catalog & J2000 Coordinate Transforms', () => {
  it('maps Vernal Equinox (RA=0, Dec=0) to +X and Summer Solstice point to -Z', () => {
    const vernal = equatorialToEclipticThreeYUp(0, 0);
    expect(vernal.x).toBeCloseTo(1, 6);
    expect(vernal.y).toBeCloseTo(0, 6);
    expect(vernal.z).toBeCloseTo(0, 6);

    const solstice = equatorialToEclipticThreeYUp(90, J2000_OBLIQUITY_DEG);
    expect(solstice.x).toBeCloseTo(0, 5);
    expect(solstice.y).toBeCloseTo(0, 5);
    expect(solstice.z).toBeCloseTo(-1, 5);
  });

  it('aligns Polaris within < 1° of Earth tilted North Pole axis', () => {
    const eps = J2000_OBLIQUITY_DEG * DEG2RAD;
    const earthNorthPole = { x: 0, y: Math.cos(eps), z: -Math.sin(eps) };
    // Polaris J2000: RA = 37.95°, Dec = +89.26°
    const polaris = equatorialToEclipticThreeYUp(37.95, 89.26);

    const sepDeg = angularSeparationDeg(earthNorthPole, polaris);
    expect(sepDeg).toBeLessThan(1.0);
  });

  it('produces physically accurate B-V spectral colors (blue Rigel, neutral F-star, amber Betelgeuse)', () => {
    const [rBlue, , bBlue] = bvToRgb(-0.2);
    expect(bBlue).toBeGreaterThan(rBlue);

    // D65 ~6500K corresponds to B-V ≈ 0.42; Vega (B-V = 0.0) is ~10,125K (crisp blue-white)
    const [rWhite, gWhite, bWhite] = bvToRgb(0.42);
    expect(Math.abs(rWhite - bWhite)).toBeLessThan(0.1);
    expect(gWhite).toBeGreaterThan(0.9);

    const [rRed, gRed, bRed] = bvToRgb(1.85);
    expect(rRed).toBeGreaterThan(gRed);
    expect(gRed).toBeGreaterThan(bRed);
  });

  it('orders apparent magnitude brightness & size monotonically', () => {
    const sirius = magnitudeToBrightnessAndSize(-1.46);
    const faint = magnitudeToBrightnessAndSize(6.2);
    expect(sirius.brightness).toBeGreaterThan(faint.brightness);
    expect(sirius.size).toBeGreaterThan(faint.size);
  });

  it('loads compact Yale Bright Star Catalog JSON with > 8,000 stars including Sirius & Polaris', () => {
    const stars = starsJson as CompactStarTuple[];
    expect(stars.length).toBeGreaterThan(8000);

    const hasSirius = stars.some(
      ([ra, dec, mag]) =>
        Math.abs(ra - 101.287) < 0.2 && Math.abs(dec + 16.716) < 0.2 && mag < -1.0,
    );
    const hasPolaris = stars.some(
      ([ra, dec]) => Math.abs(ra - 37.95) < 0.3 && dec > 89.0,
    );

    expect(hasSirius).toBe(true);
    expect(hasPolaris).toBe(true);
  });
});
