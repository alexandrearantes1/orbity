import { describe, expect, it } from 'vitest';
import { AU_KM } from './constants';
import { evaluateSystem } from './ephemeris';
import { angularSeparationDeg } from './kepler';
import { dateToJulianDate, greenwichMeanSiderealTimeRad } from './time';

describe('Astronomical Ephemeris & Keplerian Solver', () => {
  it('computes Earth perihelion (~147.1M km) and aphelion (~152.1M km) distances', () => {
    const periJd = dateToJulianDate(new Date('2027-01-03T06:00:00Z'));
    const apheJd = dateToJulianDate(new Date('2026-07-06T17:00:00Z'));

    const periSnap = evaluateSystem(periJd);
    const apheSnap = evaluateSystem(apheJd);

    expect(periSnap.sunEarthDistanceKm).toBeGreaterThan(146_900_000);
    expect(periSnap.sunEarthDistanceKm).toBeLessThan(147_300_000);

    expect(apheSnap.sunEarthDistanceKm).toBeGreaterThan(151_900_000);
    expect(apheSnap.sunEarthDistanceKm).toBeLessThan(152_300_000);

    expect(periSnap.bodies['earth'].speedKmS).toBeGreaterThan(30.0);
    expect(apheSnap.bodies['earth'].speedKmS).toBeLessThan(29.6);
  });

  it('keeps Moon orbital distance within realistic perigee-apogee bounds (~356k - 407k km)', () => {
    const startJd = dateToJulianDate(new Date('2026-01-01T00:00:00Z'));
    let minD = Infinity;
    let maxD = 0;

    for (let day = 0; day < 30; day += 0.5) {
      const snap = evaluateSystem(startJd + day);
      minD = Math.min(minD, snap.earthMoonDistanceKm);
      maxD = Math.max(maxD, snap.earthMoonDistanceKm);
    }

    expect(minD).toBeGreaterThan(354_000);
    expect(minD).toBeLessThan(375_000);
    expect(maxD).toBeGreaterThan(395_000);
    expect(maxD).toBeLessThan(409_000);
    expect(maxD / AU_KM).toBeLessThan(0.003);
  });

  it('predicts Total Solar Eclipse alignment on 2026-08-12T17:47:00Z within Earth parallax (< 1.1°)', () => {
    const jd = dateToJulianDate(new Date('2026-08-12T17:47:00Z'));
    const snap = evaluateSystem(jd);

    const earthPos = snap.bodies['earth'].positionKm;
    const sunPos = snap.bodies['sun'].positionKm;
    const moonPos = snap.bodies['moon'].positionKm;

    const earthToSun = {
      x: sunPos.x - earthPos.x,
      y: sunPos.y - earthPos.y,
      z: sunPos.z - earthPos.z,
    };
    const earthToMoon = {
      x: moonPos.x - earthPos.x,
      y: moonPos.y - earthPos.y,
      z: moonPos.z - earthPos.z,
    };

    const sepDeg = angularSeparationDeg(earthToSun, earthToMoon);
    expect(sepDeg).toBeLessThan(1.1);
    expect(snap.eclipse.type === 'solar-total' || snap.eclipse.type === 'solar-partial').toBe(
      true,
    );
  });

  it('predicts Total Lunar Eclipse alignment on 2026-03-03T11:33:00Z within 0.8°', () => {
    const jd = dateToJulianDate(new Date('2026-03-03T11:33:00Z'));
    const snap = evaluateSystem(jd);

    const earthPos = snap.bodies['earth'].positionKm;
    const sunPos = snap.bodies['sun'].positionKm;
    const moonPos = snap.bodies['moon'].positionKm;

    const antiSun = {
      x: earthPos.x - sunPos.x,
      y: earthPos.y - sunPos.y,
      z: earthPos.z - sunPos.z,
    };
    const earthToMoon = {
      x: moonPos.x - earthPos.x,
      y: moonPos.y - earthPos.y,
      z: moonPos.z - earthPos.z,
    };

    const sepDeg = angularSeparationDeg(antiSun, earthToMoon);
    expect(sepDeg).toBeLessThan(0.8);
    expect(snap.eclipse.type === 'lunar-total' || snap.eclipse.type === 'lunar-partial').toBe(
      true,
    );
  });

  it('positions Earth at +Z on June Solstice so -X tilt faces Sun (-Z) and GMST is valid', () => {
    const solsticeJd = dateToJulianDate(new Date('2026-06-21T08:24:00Z'));
    const snap = evaluateSystem(solsticeJd);
    const earthPos = snap.bodies['earth'].positionKm;

    expect(earthPos.z).toBeGreaterThan(140_000_000);
    expect(Math.abs(earthPos.x)).toBeLessThan(5_000_000);

    const gmst = greenwichMeanSiderealTimeRad(solsticeJd);
    expect(gmst).toBeGreaterThanOrEqual(0);
    expect(gmst).toBeLessThan(Math.PI * 2);
  });

  it('places all 8 planets and Pluto inside their true heliocentric orbital bounds', () => {
    const jd = dateToJulianDate(new Date('2026-12-06T08:00:00Z'));
    const snap = evaluateSystem(jd);

    const boundsAu: Array<[string, number, number]> = [
      ['mercury', 0.3, 0.47],
      ['venus', 0.71, 0.73],
      ['earth', 0.98, 1.02],
      ['mars', 1.38, 1.67],
      ['jupiter', 4.95, 5.46],
      ['saturn', 9.0, 10.1],
      ['uranus', 18.2, 20.2],
      ['neptune', 29.7, 30.4],
      ['pluto', 29.6, 49.5],
    ];

    for (const [id, minAu, maxAu] of boundsAu) {
      const distAu = snap.bodies[id].distanceToSunKm / AU_KM;
      expect(distAu).toBeGreaterThan(minAu);
      expect(distAu).toBeLessThan(maxAu);
    }

    // Pluto's 17.1° inclined orbit rises significantly out of the ecliptic over its 248-year cycle
    let maxPlutoYKm = 0;
    for (let yr = 0; yr < 248; yr += 10) {
      const s = evaluateSystem(jd + yr * 365.25);
      maxPlutoYKm = Math.max(maxPlutoYKm, Math.abs(s.bodies['pluto'].positionKm.y));
    }
    expect(maxPlutoYKm / AU_KM).toBeGreaterThan(8.0);
  });

  it('positions major moons around their parent planets at accurate orbital distances', () => {
    const jd = dateToJulianDate(new Date('2026-12-06T08:00:00Z'));
    const snap = evaluateSystem(jd);

    expect(snap.bodies['io'].distanceToParentKm).toBeGreaterThan(415_000);
    expect(snap.bodies['io'].distanceToParentKm).toBeLessThan(430_000);

    expect(snap.bodies['europa'].distanceToParentKm).toBeGreaterThan(660_000);
    expect(snap.bodies['europa'].distanceToParentKm).toBeLessThan(682_000);

    expect(snap.bodies['ganymede'].distanceToParentKm).toBeGreaterThan(1_060_000);
    expect(snap.bodies['ganymede'].distanceToParentKm).toBeLessThan(1_080_000);

    expect(snap.bodies['callisto'].distanceToParentKm).toBeGreaterThan(1_860_000);
    expect(snap.bodies['callisto'].distanceToParentKm).toBeLessThan(1_905_000);

    expect(snap.bodies['titan'].distanceToParentKm).toBeGreaterThan(1_180_000);
    expect(snap.bodies['titan'].distanceToParentKm).toBeLessThan(1_265_000);

    expect(snap.bodies['triton'].distanceToParentKm).toBeGreaterThan(350_000);
    expect(snap.bodies['triton'].distanceToParentKm).toBeLessThan(360_000);

    expect(snap.bodies['charon'].distanceToParentKm).toBeGreaterThan(19_400);
    expect(snap.bodies['charon'].distanceToParentKm).toBeLessThan(19_800);
  });
});
