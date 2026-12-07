import { BODY_MAP, CELESTIAL_BODIES } from './catalog';
import { J2000_JD, SECONDS_PER_DAY, TWO_PI } from './constants';
import {
  angularSeparationDeg,
  computeMoonGeocentricEclipticKm,
  elementsToEclipticPosition,
  rotateByObliquityX,
} from './kepler';
import { getSpacecraftPositionKm } from './spacecraft';
import { greenwichMeanSiderealTimeRad } from './time';
import type {
  AstroEvent,
  BodyId,
  BodyState,
  EclipseInfo,
  SystemSnapshot,
  Vec3,
} from './types';

function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function magVec3(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

/**
 * Computes local offset relative to parent body in Three.js Y-up ecliptic coordinates.
 */
export function getLocalOffsetKm(id: BodyId, jd: number): Vec3 {
  const def = BODY_MAP[id];
  if (!def || !def.parentId) {
    return { x: 0, y: 0, z: 0 };
  }
  if (def.kind === 'spacecraft') {
    return getSpacecraftPositionKm(id, jd, (planetId, tJd) =>
      getBodyPositionKm(planetId, tJd),
    );
  }
  if (id === 'moon') {
    return computeMoonGeocentricEclipticKm(jd);
  }
  const raw = def.elements
    ? elementsToEclipticPosition(def.elements, jd)
    : { x: 0, y: 0, z: 0 };

  if (def.orbitInParentEquator && def.parentId) {
    const parent = BODY_MAP[def.parentId];
    if (parent) {
      return rotateByObliquityX(raw, parent.axialTiltDeg);
    }
  }
  return raw;
}

/**
 * Computes raw heliocentric position in km for a body id at Julian Date `jd`.
 */
export function getBodyPositionKm(id: BodyId, jd: number): Vec3 {
  const def = BODY_MAP[id];
  if (!def || !def.parentId) {
    return { x: 0, y: 0, z: 0 };
  }
  const localPos = getLocalOffsetKm(id, jd);
  if (def.parentId === 'sun') {
    return localPos;
  }
  return addVec3(getBodyPositionKm(def.parentId, jd), localPos);
}

function getPhaseName(phaseAngleDeg: number, waxing: boolean): string {
  const illumAngle = 180 - phaseAngleDeg;
  if (illumAngle < 7) return 'New Moon';
  if (illumAngle < 83) return waxing ? 'Waxing Crescent' : 'Waning Crescent';
  if (illumAngle < 97) return waxing ? 'First Quarter' : 'Last Quarter';
  if (illumAngle < 173) return waxing ? 'Waxing Gibbous' : 'Waning Gibbous';
  return 'Full Moon';
}

function detectEclipse(
  sunPos: Vec3,
  earthPos: Vec3,
  moonPos: Vec3,
  sunRadiusKm: number,
  earthRadiusKm: number,
  moonRadiusKm: number,
): EclipseInfo {
  const earthToSun = subVec3(sunPos, earthPos);
  const earthToMoon = subVec3(moonPos, earthPos);
  const dSun = magVec3(earthToSun);
  const dMoon = magVec3(earthToMoon);

  const solarSepDeg = angularSeparationDeg(earthToSun, earthToMoon);
  const sunAngRad = Math.asin(Math.min(1, sunRadiusKm / dSun));
  const moonAngRad = Math.asin(Math.min(1, moonRadiusKm / dMoon));

  if (solarSepDeg < 2.2) {
    const sepRad = (solarSepDeg * Math.PI) / 180;
    const missKm = dMoon * Math.sin(sepRad);
    const solarConeAtMoon = (sunRadiusKm / dSun) * dMoon;
    const maxHitKm = earthRadiusKm + moonRadiusKm + solarConeAtMoon;
    if (missKm < maxHitKm) {
      const umbraHit = missKm < earthRadiusKm + Math.abs(moonRadiusKm - solarConeAtMoon);
      const coverage = Math.max(0, Math.min(1, 1 - missKm / maxHitKm));
      if (umbraHit && moonAngRad >= sunAngRad * 0.92) {
        return {
          type: 'solar-total',
          label: 'Total Solar Eclipse',
          coverage,
        };
      }
      return {
        type: 'solar-partial',
        label: 'Solar Eclipse Active',
        coverage,
      };
    }
  }

  const antiSun = { x: -earthToSun.x, y: -earthToSun.y, z: -earthToSun.z };
  const lunarSepDeg = angularSeparationDeg(antiSun, earthToMoon);
  if (lunarSepDeg < 2.2) {
    const sepRad = (lunarSepDeg * Math.PI) / 180;
    const umbraRadiusAtMoon =
      earthRadiusKm - (dMoon / dSun) * (sunRadiusKm - earthRadiusKm);
    const penumbraRadiusAtMoon =
      earthRadiusKm + (dMoon / dSun) * (sunRadiusKm + earthRadiusKm);
    const missKm = dMoon * Math.sin(sepRad);
    if (missKm < penumbraRadiusAtMoon + moonRadiusKm) {
      const inUmbra = missKm + moonRadiusKm <= Math.max(0, umbraRadiusAtMoon);
      const coverage = Math.max(
        0,
        Math.min(1, 1 - missKm / (penumbraRadiusAtMoon + moonRadiusKm)),
      );
      if (inUmbra || missKm < umbraRadiusAtMoon) {
        return {
          type: 'lunar-total',
          label: 'Total Lunar Eclipse',
          coverage,
        };
      }
      return {
        type: 'lunar-partial',
        label: 'Lunar Eclipse Active',
        coverage,
      };
    }
  }

  return { type: 'none', label: '', coverage: 0 };
}

/**
 * Evaluates full double-precision ephemeris snapshot across all 29 Solar System bodies.
 */
export function evaluateSystem(jd: number): SystemSnapshot {
  const dtDays = 60 / SECONDS_PER_DAY;
  const dtSec = 60;

  const rawPos: Record<string, Vec3> = {};
  const rawVel: Record<string, Vec3> = {};

  // Evaluate parent-first (catalog is already ordered star -> planets -> moons)
  for (const def of CELESTIAL_BODIES) {
    const localNow = getLocalOffsetKm(def.id, jd);
    const localNext = getLocalOffsetKm(def.id, jd + dtDays);

    const parentNow = def.parentId ? rawPos[def.parentId] : { x: 0, y: 0, z: 0 };
    const parentNext = def.parentId
      ? addVec3(parentNow, {
          x: rawVel[def.parentId].x * dtSec,
          y: rawVel[def.parentId].y * dtSec,
          z: rawVel[def.parentId].z * dtSec,
        })
      : { x: 0, y: 0, z: 0 };

    const pNow = addVec3(parentNow, localNow);
    const pNext = addVec3(parentNext, localNext);

    rawPos[def.id] = pNow;
    rawVel[def.id] = {
      x: (pNext.x - pNow.x) / dtSec,
      y: (pNext.y - pNow.y) / dtSec,
      z: (pNext.z - pNow.z) / dtSec,
    };
  }

  const sunPos = rawPos['sun'];
  const earthPos = rawPos['earth'];
  const moonPos = rawPos['moon'];

  const bodies = {} as Record<BodyId, BodyState>;
  const gmst = greenwichMeanSiderealTimeRad(jd);
  const hoursSinceJ2000 = (jd - J2000_JD) * 24;

  for (const def of CELESTIAL_BODIES) {
    const p = rawPos[def.id];
    const v = rawVel[def.id];
    const parentPos = def.parentId ? rawPos[def.parentId] : sunPos;
    const parentVel = def.parentId ? rawVel[def.parentId] : { x: 0, y: 0, z: 0 };
    const relVel = subVec3(v, parentVel);

    let rotationRad = 0;
    if (def.id === 'earth') {
      rotationRad = gmst;
    } else if (def.tidallyLocked && def.parentId) {
      const toParent = subVec3(parentPos, p);
      rotationRad = Math.atan2(-toParent.z, toParent.x);
    } else if (def.rotationPeriodHours !== 0) {
      rotationRad = ((hoursSinceJ2000 / def.rotationPeriodHours) * TWO_PI) % TWO_PI;
    }

    bodies[def.id] = {
      def,
      positionKm: p,
      velocityKmS: v,
      speedKmS: magVec3(relVel),
      distanceToSunKm: magVec3(subVec3(p, sunPos)),
      distanceToParentKm: magVec3(subVec3(p, parentPos)),
      distanceToEarthKm: magVec3(subVec3(p, earthPos)),
      rotationRad,
    };
  }

  const sunEarthDistanceKm = magVec3(subVec3(earthPos, sunPos));
  const earthMoonDistanceKm = magVec3(subVec3(moonPos, earthPos));

  const moonToSun = subVec3(sunPos, moonPos);
  const moonToEarth = subVec3(earthPos, moonPos);
  const phaseAngleDeg = angularSeparationDeg(moonToSun, moonToEarth);
  const phaseAngleRad = (phaseAngleDeg * Math.PI) / 180;
  const lunarIllumination = (1 + Math.cos(phaseAngleRad)) / 2;

  const earthToSun = subVec3(sunPos, earthPos);
  const earthToMoon = subVec3(moonPos, earthPos);
  const crossY = earthToSun.z * earthToMoon.x - earthToSun.x * earthToMoon.z;
  const waxing = crossY > 0;

  const eclipse = detectEclipse(
    sunPos,
    earthPos,
    moonPos,
    bodies['sun'].def.radiusKm,
    bodies['earth'].def.radiusKm,
    bodies['moon'].def.radiusKm,
  );

  return {
    jd,
    bodies,
    sunEarthDistanceKm,
    earthMoonDistanceKm,
    lunarIllumination,
    lunarPhaseName: getPhaseName(phaseAngleDeg, waxing),
    eclipse,
  };
}

export const ASTRONOMICAL_EVENTS: AstroEvent[] = [
  {
    id: 'solar-eclipse-2026',
    title: 'Total Solar Eclipse',
    subtitle: 'Aug 12, 2026 · Moon aligns between Sun & Earth',
    isoUtc: '2026-08-12T17:47:00Z',
    preset: 'earth-moon',
    recommendedSpeed: 60,
  },
  {
    id: 'lunar-eclipse-2026',
    title: 'Total Lunar Eclipse',
    subtitle: 'Mar 3, 2026 · Earth casts copper shadow on Moon',
    isoUtc: '2026-03-03T11:33:00Z',
    preset: 'moon',
    recommendedSpeed: 60,
  },
  {
    id: 'parker-perihelion-2024',
    title: 'Parker Solar Probe Record Perihelion',
    subtitle: 'Dec 10–24, 2024 · Slinging around the Sun at 192 km/s',
    isoUtc: '2024-12-10T00:00:00Z',
    preset: 'sun',
    recommendedSpeed: 604800,
    cameraDistanceKm: 135_000_000,
    cameraPolar: 0.78,
    cameraAzimuthOffset: 0.35,
    ensureOrbits: true,
  },
  {
    id: 'voyager-1-saturn-1980',
    title: 'Voyager 1 Saturn Gravity Assist',
    subtitle: 'Aug 15 – Nov 1980 · Ring-plane approach & +35.6° slingshot',
    isoUtc: '1980-08-15T00:00:00Z',
    preset: 'saturn',
    recommendedSpeed: 2592000,
    cameraDistanceKm: 420_000_000,
    cameraPolar: 1.18,
    cameraAzimuthOffset: 1.35,
    ensureOrbits: true,
  },
  {
    id: 'voyager-2-neptune-1989',
    title: 'Voyager 2 Neptune Gravity Assist',
    subtitle: 'May 20 – Aug 1989 · Grand Tour Finale southward bend',
    isoUtc: '1989-05-20T00:00:00Z',
    preset: 'neptune',
    recommendedSpeed: 2592000,
    cameraDistanceKm: 440_000_000,
    cameraPolar: 1.18,
    cameraAzimuthOffset: 1.45,
    ensureOrbits: true,
  },
  {
    id: 'new-horizons-jupiter-2007',
    title: 'New Horizons Jupiter Gravity Assist',
    subtitle: 'Dec 2006 – Feb 2007 · +4 km/s slingshot boost toward Pluto',
    isoUtc: '2006-12-01T00:00:00Z',
    preset: 'jupiter',
    recommendedSpeed: 2592000,
    cameraDistanceKm: 420_000_000,
    cameraPolar: 0.85,
    cameraAzimuthOffset: 1.0,
    ensureOrbits: true,
  },
  {
    id: 'new-horizons-pluto-2015',
    title: 'New Horizons Pluto Flyby',
    subtitle: 'Jun 20 – Jul 14, 2015 · Threading Pluto–Charon at 13.8 km/s',
    isoUtc: '2015-06-20T00:00:00Z',
    preset: 'pluto',
    recommendedSpeed: 604800,
    cameraDistanceKm: 45_000_000,
    cameraPolar: 1.05,
    cameraAzimuthOffset: 1.15,
    ensureOrbits: true,
  },
  {
    id: 'june-solstice-2026',
    title: 'June Solstice',
    subtitle: 'Jun 21, 2026 · Northern Hemisphere tilts toward Sun',
    isoUtc: '2026-06-21T08:24:00Z',
    preset: 'earth',
    recommendedSpeed: 3600,
  },
  {
    id: 'perihelion-2027',
    title: 'Earth Perihelion',
    subtitle: 'Jan 3, 2027 · Closest approach to Sun (~147.1M km)',
    isoUtc: '2027-01-03T06:00:00Z',
    preset: 'inner-system',
    recommendedSpeed: 86400,
  },
  {
    id: 'halley-1986',
    title: '1P/Halley Perihelion (1986)',
    subtitle: 'Feb 9, 1986 · Sweeping retrograde past Earth & Venus at 0.57 AU',
    isoUtc: '1986-02-09T11:22:00Z',
    preset: 'halley',
    recommendedSpeed: 86400,
    ensureOrbits: true,
  },
  {
    id: 'hale-bopp-1997',
    title: 'Comet Hale–Bopp Perihelion (1997)',
    subtitle: 'Apr 1, 1997 · Great Comet climbing steeply out of the ecliptic',
    isoUtc: '1997-04-01T01:13:00Z',
    preset: 'hale-bopp',
    recommendedSpeed: 86400,
    ensureOrbits: true,
  },
  {
    id: 'oumuamua-2017',
    title: '1I/ʻOumuamua Interstellar Slingshot',
    subtitle: 'Sep 9, 2017 · First interstellar visitor grazing 0.256 AU',
    isoUtc: '2017-09-09T12:10:00Z',
    preset: 'oumuamua',
    recommendedSpeed: 86400,
    ensureOrbits: true,
  },
  {
    id: 'tsuchinshan-atlas-2024',
    title: 'Comet Tsuchinshan–ATLAS (2024)',
    subtitle: 'Sep 27, 2024 · Hyperbolic comet blazing inside Mercury’s orbit',
    isoUtc: '2024-09-27T17:46:00Z',
    preset: 'tsuchinshan-atlas',
    recommendedSpeed: 86400,
    ensureOrbits: true,
  },
  {
    id: 'apophis-2029',
    title: '99942 Apophis Earth Flyby (2029)',
    subtitle: 'Apr 13, 2029 · Historic close pass inside geostationary orbit',
    isoUtc: '2029-04-13T18:00:00Z',
    preset: 'apophis',
    recommendedSpeed: 3600,
    ensureOrbits: true,
  },
  {
    id: 'halley-2062',
    title: '1P/Halley Next Return (2061–62)',
    subtitle: 'Future apparition · Watch Halley plunge back inside Jupiter & Earth',
    isoUtc: '2061-09-01T00:00:00Z',
    preset: 'halley',
    recommendedSpeed: 2592000,
    ensureOrbits: true,
  },
];
