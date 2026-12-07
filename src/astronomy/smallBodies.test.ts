import { describe, expect, it } from 'vitest';
import {
  ASTEROID_BODIES,
  BODY_MAP,
  CELESTIAL_BODIES,
  COMET_BODIES,
  SMALL_BODIES,
} from './catalog';
import { AU_KM, J2000_JD } from './constants';
import { evaluateSystem } from './ephemeris';
import {
  clampEphemerisJd,
  dateToJulianDate,
  formatShortEpoch,
  formatUtcDate,
  MAX_EPHEMERIS_JD,
  MIN_EPHEMERIS_JD,
  parseEpochInput,
  yearToJulianDate,
} from './time';

describe('Full-Range Astronomical Epoch (3000 BC – 3000 AD)', () => {
  it('formats and parses BCE/CE dates cleanly without 2-digit Date.UTC bugs', () => {
    expect(formatUtcDate(MIN_EPHEMERIS_JD)).toBe('3000 BC · 01-01 00:00:00 UTC');
    expect(formatShortEpoch(MIN_EPHEMERIS_JD)).toBe('Jan 3000 BC');
    expect(formatUtcDate(MAX_EPHEMERIS_JD)).toBe('3000-12-31 23:59:59 UTC');

    const jd44bc = parseEpochInput('44 BC');
    expect(jd44bc).not.toBeNull();
    expect(formatShortEpoch(jd44bc!)).toContain('44 BC');

    const jd44ad = yearToJulianDate(44, 3, 15);
    expect(formatUtcDate(jd44ad)).toBe('0044-03-15 00:00:00 UTC');

    expect(parseEpochInput('3000 BC')).toBeCloseTo(
      yearToJulianDate(-2999, 6, 15),
      1,
    );
    expect(clampEphemerisJd(MIN_EPHEMERIS_JD - 10_000)).toBe(MIN_EPHEMERIS_JD);
    expect(clampEphemerisJd(MAX_EPHEMERIS_JD + 10_000)).toBe(MAX_EPHEMERIS_JD);
  });

  it('keeps all planets and all 20 small bodies strictly finite at 3000 BC and 3000 AD', () => {
    for (const jd of [MIN_EPHEMERIS_JD, J2000_JD, MAX_EPHEMERIS_JD]) {
      const snap = evaluateSystem(jd);
      for (const def of CELESTIAL_BODIES) {
        const s = snap.bodies[def.id];
        expect(Number.isFinite(s.positionKm.x)).toBe(true);
        expect(Number.isFinite(s.positionKm.y)).toBe(true);
        expect(Number.isFinite(s.positionKm.z)).toBe(true);
        expect(Number.isFinite(s.speedKmS)).toBe(true);
      }
      const earthAu = snap.bodies['earth'].distanceToSunKm / AU_KM;
      const jupAu = snap.bodies['jupiter'].distanceToSunKm / AU_KM;
      const nepAu = snap.bodies['neptune'].distanceToSunKm / AU_KM;
      expect(earthAu).toBeGreaterThan(0.9);
      expect(earthAu).toBeLessThan(1.1);
      expect(jupAu).toBeGreaterThan(4.7);
      expect(jupAu).toBeLessThan(5.6);
      expect(nepAu).toBeGreaterThan(28.5);
      expect(nepAu).toBeLessThan(31.5);
    }
  });
});

describe('20 Most Important Comets & Asteroids (Real NASA JPL SBDB Ephemeris)', () => {
  it('contains exactly 10 comets and 10 asteroids with valid definitions', () => {
    expect(COMET_BODIES).toHaveLength(10);
    expect(ASTEROID_BODIES).toHaveLength(10);
    expect(SMALL_BODIES).toHaveLength(20);
    for (const b of SMALL_BODIES) {
      expect(BODY_MAP[b.id]).toBeDefined();
      expect(b.elements?.qKm).toBeGreaterThan(0);
      expect(b.elements?.tpJd).toBeGreaterThan(2_400_000);
    }
  });

  it('reproduces real NASA JPL perihelia and hyperbolic trajectories accurately', () => {
    // 1P/Halley 1986 perihelion: Feb 9, 1986 at q = 0.575 AU
    const halleySnap = evaluateSystem(dateToJulianDate(new Date('1986-02-09T11:22:00Z')));
    expect(halleySnap.bodies['halley'].distanceToSunKm / AU_KM).toBeCloseTo(0.575, 2);

    // Hale-Bopp 1997 perihelion: ~Apr 1, 1997 at q = 0.891 AU
    const haleSnap = evaluateSystem(dateToJulianDate(new Date('1997-04-01T00:00:00Z')));
    expect(haleSnap.bodies['hale-bopp'].distanceToSunKm / AU_KM).toBeCloseTo(0.891, 1);

    // NEOWISE 2020 perihelion: Jul 3, 2020 at q = 0.295 AU
    const neowiseSnap = evaluateSystem(dateToJulianDate(new Date('2020-07-03T16:18:00Z')));
    expect(neowiseSnap.bodies['neowise'].distanceToSunKm / AU_KM).toBeCloseTo(0.295, 2);

    // C/2023 A3 Tsuchinshan-ATLAS perihelion: Sep 27, 2024 at q = 0.391 AU & outbound hyperbolic
    const a3Peri = evaluateSystem(dateToJulianDate(new Date('2024-09-27T17:46:00Z')));
    expect(a3Peri.bodies['tsuchinshan-atlas'].distanceToSunKm / AU_KM).toBeCloseTo(0.391, 2);
    const a3Outbound = evaluateSystem(dateToJulianDate(new Date('2030-01-01T00:00:00Z')));
    expect(a3Outbound.bodies['tsuchinshan-atlas'].distanceToSunKm / AU_KM).toBeGreaterThan(10);

    // 1I/'Oumuamua interstellar hyperbolic flyby: Sep 9, 2017 at q = 0.256 AU, deep interstellar in 2026
    const oumPeri = evaluateSystem(dateToJulianDate(new Date('2017-09-09T12:10:00Z')));
    expect(oumPeri.bodies['oumuamua'].distanceToSunKm / AU_KM).toBeCloseTo(0.256, 2);
    const oum2026 = evaluateSystem(dateToJulianDate(new Date('2026-12-01T00:00:00Z')));
    expect(oum2026.bodies['oumuamua'].distanceToSunKm / AU_KM).toBeGreaterThan(40);

    // 99942 Apophis historic Apr 13, 2029 Earth close approach (close two-body pass from 2026 osculating elements)
    const apophis2029 = evaluateSystem(dateToJulianDate(new Date('2029-04-13T21:46:00Z')));
    expect(apophis2029.bodies['apophis'].distanceToEarthKm).toBeLessThan(2_000_000);
  });
});
