import { AU_KM, DEG2RAD, SECONDS_PER_DAY, TWO_PI } from './constants';
import { eclipticToThreeYUp, normalizeRad, rotateByObliquityX, solveKepler } from './kepler';
import { dateToJulianDate, greenwichMeanSiderealTimeRad } from './time';
import type { BodyId, Vec3 } from './types';

interface EncounterWaypoint {
  jd: number;
  planetId: BodyId;
  offsetKm?: Vec3;
}

interface SpacecraftTrajectoryConfig {
  id: 'voyager-1' | 'voyager-2' | 'new-horizons';
  launchJd: number;
  encounters: EncounterWaypoint[];
  refJd: number;
  refDistAu: number;
  refEclLonDeg: number;
  refEclLatDeg: number;
  escapeSpeedKmS: number;
}

// Reference epoch: 2026-12-06T00:00:00Z
const REF_JD = dateToJulianDate(new Date('2026-12-06T00:00:00Z'));

const SPACECRAFT_CONFIGS: Record<string, SpacecraftTrajectoryConfig> = {
  'voyager-1': {
    id: 'voyager-1',
    launchJd: dateToJulianDate(new Date('1977-09-05T12:56:00Z')),
    encounters: [
      { jd: dateToJulianDate(new Date('1977-09-05T12:56:00Z')), planetId: 'earth' },
      {
        jd: dateToJulianDate(new Date('1979-03-05T12:05:00Z')),
        planetId: 'jupiter',
        offsetKm: { x: 250_000, y: 120_000, z: -180_000 },
      },
      {
        jd: dateToJulianDate(new Date('1980-11-12T23:46:00Z')),
        planetId: 'saturn',
        offsetKm: { x: -120_000, y: 80_000, z: 140_000 },
      },
    ],
    refJd: REF_JD,
    refDistAu: 173.1,
    refEclLonDeg: 260.8,
    refEclLatDeg: 35.6,
    escapeSpeedKmS: 16.92,
  },
  'voyager-2': {
    id: 'voyager-2',
    launchJd: dateToJulianDate(new Date('1977-08-20T14:29:00Z')),
    encounters: [
      { jd: dateToJulianDate(new Date('1977-08-20T14:29:00Z')), planetId: 'earth' },
      {
        jd: dateToJulianDate(new Date('1979-07-09T22:29:00Z')),
        planetId: 'jupiter',
        offsetKm: { x: 400_000, y: -150_000, z: 320_000 },
      },
      {
        jd: dateToJulianDate(new Date('1981-08-25T03:24:00Z')),
        planetId: 'saturn',
        offsetKm: { x: 140_000, y: -60_000, z: -120_000 },
      },
      {
        jd: dateToJulianDate(new Date('1986-01-24T17:59:00Z')),
        planetId: 'uranus',
        offsetKm: { x: 80_000, y: -40_000, z: 65_000 },
      },
      {
        jd: dateToJulianDate(new Date('1989-08-25T03:56:00Z')),
        planetId: 'neptune',
        offsetKm: { x: 32_000, y: 24_000, z: -18_000 },
      },
    ],
    refJd: REF_JD,
    refDistAu: 145.0,
    refEclLonDeg: 307.5,
    refEclLatDeg: -33.5,
    escapeSpeedKmS: 15.26,
  },
  'new-horizons': {
    id: 'new-horizons',
    launchJd: dateToJulianDate(new Date('2006-01-19T19:00:00Z')),
    encounters: [
      { jd: dateToJulianDate(new Date('2006-01-19T19:00:00Z')), planetId: 'earth' },
      {
        jd: dateToJulianDate(new Date('2007-02-28T05:43:00Z')),
        planetId: 'jupiter',
        offsetKm: { x: 1_200_000, y: 300_000, z: -1_600_000 },
      },
      {
        jd: dateToJulianDate(new Date('2015-07-14T11:49:00Z')),
        planetId: 'pluto',
        offsetKm: { x: 9_000, y: 3_500, z: -8_000 },
      },
    ],
    refJd: REF_JD,
    refDistAu: 66.7,
    refEclLonDeg: 290.5,
    refEclLatDeg: -2.4,
    escapeSpeedKmS: 13.55,
  },
};

export function isSpacecraftId(id: BodyId): boolean {
  return (
    id in SPACECRAFT_CONFIGS ||
    id === 'parker-solar-probe' ||
    id === 'cassini-huygens' ||
    id === 'mariner-10' ||
    id === 'viking-1'
  );
}

export function getSpacecraftLaunchJd(id: BodyId): number | null {
  if (id === 'parker-solar-probe') return PARKER_LAUNCH_JD;
  if (id === 'cassini-huygens') return CASSINI_LAUNCH_JD;
  if (id === 'mariner-10') return MARINER10_LAUNCH_JD;
  if (id === 'viking-1') return VIKING1_LAUNCH_JD;
  return SPACECRAFT_CONFIGS[id]?.launchJd ?? null;
}

export interface LaunchPadCoords {
  latDeg: number;
  lonDeg: number;
  siteName: string;
}

export function getSpacecraftLaunchPadCoords(id: BodyId): LaunchPadCoords {
  if (id === 'parker-solar-probe') {
    return { latDeg: 28.532, lonDeg: -80.565, siteName: 'Cape Canaveral SLC-37B, Florida' };
  }
  if (id === 'cassini-huygens') {
    return { latDeg: 28.562, lonDeg: -80.577, siteName: 'Cape Canaveral SLC-40, Florida' };
  }
  if (id === 'mariner-10') {
    return { latDeg: 28.47, lonDeg: -80.539, siteName: 'Cape Canaveral LC-36B, Florida' };
  }
  if (id === 'new-horizons') {
    return { latDeg: 28.583, lonDeg: -80.583, siteName: 'Cape Canaveral SLC-41, Florida' };
  }
  return { latDeg: 28.583, lonDeg: -80.583, siteName: 'Cape Canaveral LC-41, Florida' };
}

/**
 * Computes unit surface normal in Three.js Y-up J2000 ecliptic coordinates for a geodetic
 * (latDeg, lonDeg) site on Earth, matching Three.js SphereGeometry + GMST + obliquity tilt.
 */
export function getEarthSurfaceNormalThreeYUp(
  latDeg: number,
  lonDeg: number,
  earthGmstRad: number,
  axialTiltDeg = 23.43928,
): Vec3 {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  // Three.js SphereGeometry: u=0.5 (lon=0°) maps to +X, u=0.75 (lon=+90° E) maps to -Z
  const xLocal = cosLat * Math.cos(lon);
  const yLocal = Math.sin(lat);
  const zLocal = -cosLat * Math.sin(lon);

  const cosG = Math.cos(earthGmstRad);
  const sinG = Math.sin(earthGmstRad);
  const xRot = xLocal * cosG + zLocal * sinG;
  const zRot = -xLocal * sinG + zLocal * cosG;

  return rotateByObliquityX({ x: xRot, y: yLocal, z: zRot }, axialTiltDeg);
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-9, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export const EARTH_DEPARTURE_HOURS = 2.5;
export const EARTH_HANDOFF_DIST_KM = 29_000;
export const DEPLOY_LAUNCH_T = 0.74;

export function getSpacecraftDeployJd(id: BodyId): number | null {
  const launchJd = getSpacecraftLaunchJd(id);
  if (launchJd === null) return null;
  return launchJd + (DEPLOY_LAUNCH_T * EARTH_DEPARTURE_HOURS) / 24;
}

export function getSpacecraftDepartureDir(
  id: BodyId,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  const launchJd = getSpacecraftLaunchJd(id);
  if (launchJd === null) return { x: 1, y: 0, z: 0 };
  const refSampleJd = launchJd + 2.0;
  const basePos =
    id === 'parker-solar-probe'
      ? getParkerBasePositionKm(refSampleJd, getPlanetPos)
      : id === 'cassini-huygens'
        ? getCassiniBasePositionKm(refSampleJd, getPlanetPos)
        : id === 'mariner-10'
          ? getMariner10BasePositionKm(refSampleJd, getPlanetPos)
          : id === 'viking-1'
            ? getViking1BasePositionKm(refSampleJd, getPlanetPos)
            : evalOuterSpacecraftBaseKm(id, refSampleJd, getPlanetPos);
  return normVec(subVec(basePos, getPlanetPos('earth', refSampleJd)));
}

/**
 * Evaluates a probe's Earth-centered orbital ascent offset (km) for launch progress tau in [0, 1]
 * spanning the first 2.5 hours after launch: takes off strictly 90 deg perpendicular to
 * Cape Canaveral at launchJd (tau = 0), hugs Earth's limb in ONE smooth monotonic turn until
 * velocity aligns exactly onto `departDir`, then accelerates straight along `departDir` to 29,000 km.
 */
export function evalLaunchAscentVecKm(
  id: BodyId,
  tau: number,
  launchJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): {
  offsetKm: Vec3;
  flightAxis: Vec3;
  padNormal: Vec3;
  departDir: Vec3;
  exitSpeedKmPerDay: number;
} {
  const s = Math.max(0, Math.min(1, tau));
  const pad = getSpacecraftLaunchPadCoords(id);
  const padNormal = getEarthSurfaceNormalThreeYUp(
    pad.latDeg,
    pad.lonDeg,
    greenwichMeanSiderealTimeRad(launchJd),
  );
  const departDir = getSpacecraftDepartureDir(id, getPlanetPos);

  const dot = Math.max(
    -0.9999,
    Math.min(0.9999, padNormal.x * departDir.x + padNormal.y * departDir.y + padNormal.z * departDir.z),
  );
  const phi = Math.acos(dot);
  const e1 = padNormal;
  const e2Raw = subVec(departDir, scaleVec(e1, dot));
  const e2 =
    Math.hypot(e2Raw.x, e2Raw.y, e2Raw.z) > 1e-6
      ? normVec(e2Raw)
      : normVec({ x: e1.z, y: 0, z: -e1.x });

  const turnEnd = 0.68;
  const obtuseGain = 1.65 * smoothstep01(1.35, 2.75, phi);
  const baseSpeed = (u: number): number => {
    const psi = phi * smoothstep01(0, turnEnd, u);
    const limbBoost =
      1 + obtuseGain * Math.pow(Math.sin(Math.min(Math.PI * 0.5, psi)), 2);
    // Smooth strictly-increasing speed from pad liftoff (0.38) to deploy/handoff (2.43)
    return (0.38 + 2.05 * Math.pow(u, 1.3)) * limbBoost;
  };

  const integrateTo = (sEnd: number, scale: number): { x: number; y: number } => {
    let x = 6_390;
    let y = 0;
    if (sEnd <= 0) return { x, y };
    const steps = 80;
    const ds = sEnd / steps;
    for (let i = 0; i < steps; i++) {
      const u = (i + 0.5) * ds;
      const psi = phi * smoothstep01(0, turnEnd, u);
      const v = scale * baseSpeed(u);
      x += v * Math.cos(psi) * ds;
      y += v * Math.sin(psi) * ds;
    }
    return { x, y };
  };

  // Bisection solve so |P(1.0)| === EARTH_HANDOFF_DIST_KM (29,000 km) without velocity discontinuities
  let lo = 1_000;
  let hi = 120_000;
  for (let it = 0; it < 24; it++) {
    const mid = 0.5 * (lo + hi);
    const p = integrateTo(1, mid);
    if (Math.hypot(p.x, p.y) < EARTH_HANDOFF_DIST_KM) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const scale = 0.5 * (lo + hi);
  const pt = integrateTo(s, scale);
  const psiNow = phi * smoothstep01(0, turnEnd, s);
  const cosPsi = Math.cos(psiNow);
  const sinPsi = Math.sin(psiNow);
  const launchDays = EARTH_DEPARTURE_HOURS / 24;

  return {
    offsetKm: {
      x: e1.x * pt.x + e2.x * pt.y,
      y: e1.y * pt.x + e2.y * pt.y,
      z: e1.z * pt.x + e2.z * pt.y,
    },
    flightAxis: {
      x: e1.x * cosPsi + e2.x * sinPsi,
      y: e1.y * cosPsi + e2.y * sinPsi,
      z: e1.z * cosPsi + e2.z * sinPsi,
    },
    padNormal,
    departDir,
    exitSpeedKmPerDay: (scale * baseSpeed(1.0)) / launchDays,
  };
}

function evalWithEarthDepartureEnvelope(
  id: BodyId,
  jd: number,
  launchJd: number,
  evalBase: (tJd: number) => Vec3,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  const dtDays = jd - launchJd;
  if (dtDays <= 0) {
    return getPlanetPos('earth', jd);
  }
  if (dtDays >= 4.2) {
    return evalBase(jd);
  }

  const earthNow = getPlanetPos('earth', jd);
  const launchDays = EARTH_DEPARTURE_HOURS / 24;
  if (dtDays <= launchDays) {
    const { offsetKm } = evalLaunchAscentVecKm(
      id,
      dtDays / launchDays,
      launchJd,
      getPlanetPos,
    );
    return addVec(earthNow, offsetKm);
  }

  const handoff = evalLaunchAscentVecKm(id, 1, launchJd, getPlanetPos);
  const dayOneJd = launchJd + 1.0;
  const relDayOne = subVec(evalBase(dayOneJd), getPlanetPos('earth', dayOneJd));
  const v0 = handoff.exitSpeedKmPerDay;
  // Match exact handoff velocity at launchDays and accelerate monotonically without dipping
  const vTarget = Math.max(v0, Math.min(2_200_000, Math.hypot(relDayOne.x, relDayOne.y, relDayOne.z)));
  const dtAfterLaunch = dtDays - launchDays;
  const rampDays = 0.55;
  const travelDistKm =
    dtAfterLaunch <= rampDays
      ? (() => {
          const q = dtAfterLaunch / rampDays;
          // Exact integral of v0 + (vTarget - v0) * (3*q^2 - 2*q^3) for C2 smooth monotonic velocity
          return v0 * dtAfterLaunch + (vTarget - v0) * rampDays * (q * q * q - 0.5 * q * q * q * q);
        })()
      : v0 * rampDays + (vTarget - v0) * rampDays * 0.5 + vTarget * (dtAfterLaunch - rampDays);
  const nearEarthPos = addVec(
    earthNow,
    addVec(handoff.offsetKm, scaleVec(handoff.departDir, travelDistKm)),
  );

  const basePos = evalBase(jd);
  const w = smoothstep01(launchDays + 0.35, 4.2, dtDays);
  return {
    x: nearEarthPos.x * (1 - w) + basePos.x * w,
    y: nearEarthPos.y * (1 - w) + basePos.y * w,
    z: nearEarthPos.z * (1 - w) + basePos.z * w,
  };
}

function eclipticSphericalToThreeYUp(rKm: number, lonDeg: number, latDeg: number): Vec3 {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  const xEcl = rKm * cosLat * Math.cos(lon);
  const yEcl = rKm * cosLat * Math.sin(lon);
  const zEcl = rKm * Math.sin(lat);
  return eclipticToThreeYUp(xEcl, yEcl, zEcl);
}

function addVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function subVec(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scaleVec(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function normVec(v: Vec3): Vec3 {
  const m = Math.hypot(v.x, v.y, v.z);
  return m > 0 ? { x: v.x / m, y: v.y / m, z: v.z / m } : { x: 1, y: 0, z: 0 };
}

function evalHermite(p0: Vec3, m0: Vec3, p1: Vec3, m1: Vec3, t: number): Vec3 {
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return {
    x: h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
    y: h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
    z: h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
  };
}

/**
 * Evaluates a spacecraft's double-precision heliocentric position in km
 * anchored to real planetary flybys and NASA's 2026+ trajectories.
 */
export function getSpacecraftPositionKm(
  id: BodyId,
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  if (id === 'parker-solar-probe') {
    return evalWithEarthDepartureEnvelope(
      id,
      jd,
      PARKER_LAUNCH_JD,
      (tJd) => getParkerBasePositionKm(tJd, getPlanetPos),
      getPlanetPos,
    );
  }
  if (id === 'cassini-huygens') {
    return evalWithEarthDepartureEnvelope(
      id,
      jd,
      CASSINI_LAUNCH_JD,
      (tJd) => getCassiniBasePositionKm(tJd, getPlanetPos),
      getPlanetPos,
    );
  }
  if (id === 'mariner-10') {
    return evalWithEarthDepartureEnvelope(
      id,
      jd,
      MARINER10_LAUNCH_JD,
      (tJd) => getMariner10BasePositionKm(tJd, getPlanetPos),
      getPlanetPos,
    );
  }
  if (id === 'viking-1') {
    return evalWithEarthDepartureEnvelope(
      id,
      jd,
      VIKING1_LAUNCH_JD,
      (tJd) => getViking1BasePositionKm(tJd, getPlanetPos),
      getPlanetPos,
    );
  }
  const cfg = SPACECRAFT_CONFIGS[id];
  if (!cfg) return { x: 0, y: 0, z: 0 };
  return evalWithEarthDepartureEnvelope(
    id,
    jd,
    cfg.launchJd,
    (tJd) => evalOuterSpacecraftBaseKm(id, tJd, getPlanetPos),
    getPlanetPos,
  );
}

function evalOuterSpacecraftBaseKm(
  id: BodyId,
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  const cfg = SPACECRAFT_CONFIGS[id];
  if (!cfg) return { x: 0, y: 0, z: 0 };

  // Pre-launch: park at Earth
  if (jd <= cfg.launchJd) {
    return getPlanetPos('earth', jd);
  }

  const refPos = eclipticSphericalToThreeYUp(
    cfg.refDistAu * AU_KM,
    cfg.refEclLonDeg,
    cfg.refEclLatDeg,
  );
  const escapeDir = normVec(refPos);
  const escapeKmPerDay = cfg.escapeSpeedKmS * SECONDS_PER_DAY;

  // Present / future asymptotic interstellar coast
  if (jd >= cfg.refJd) {
    const dtDays = jd - cfg.refJd;
    return addVec(refPos, scaleVec(escapeDir, escapeKmPerDay * dtDays));
  }

  // Build base knots: encounters + refPos at refJd
  const baseKnots: Array<{ jd: number; pos: Vec3; isEncounter?: boolean }> = cfg.encounters.map(
    (enc, idx) => {
      const p = getPlanetPos(enc.planetId, enc.jd);
      return {
        jd: enc.jd,
        pos: enc.offsetKm ? addVec(p, enc.offsetKm) : p,
        isEncounter: idx > 0,
      };
    },
  );
  baseKnots.push({ jd: cfg.refJd, pos: refPos });

  // Insert post-encounter coast knots (~150d downstream along outgoing chord) so gravity-assist
  // curvature completes crisply near the planet rather than stretching across decades
  const knots: Array<{ jd: number; pos: Vec3 }> = [];
  for (let i = 0; i < baseKnots.length; i++) {
    const curr = baseKnots[i];
    knots.push({ jd: curr.jd, pos: curr.pos });
    if (curr.isEncounter && i < baseKnots.length - 1) {
      const next = baseKnots[i + 1];
      const legDt = next.jd - curr.jd;
      if (legDt > 360) {
        const coastDt = Math.min(150, legDt * 0.32);
        const frac = coastDt / legDt;
        knots.push({
          jd: curr.jd + coastDt,
          pos: {
            x: curr.pos.x + (next.pos.x - curr.pos.x) * frac,
            y: curr.pos.y + (next.pos.y - curr.pos.y) * frac,
            z: curr.pos.z + (next.pos.z - curr.pos.z) * frac,
          },
        });
      }
    }
  }

  // Find active segment
  let segIdx = 0;
  for (let i = 0; i < knots.length - 1; i++) {
    if (jd >= knots[i].jd && jd <= knots[i + 1].jd) {
      segIdx = i;
      break;
    }
  }

  const k0 = knots[segIdx];
  const k1 = knots[segIdx + 1];
  const dt = Math.max(1e-6, k1.jd - k0.jd);
  const t = (jd - k0.jd) / dt;

  // Compute smooth Catmull-Rom tangents scaled by segment duration,
  // with exact asymptotic escape tangent at final knot (refJd)
  const tangentAt = (idx: number): Vec3 => {
    if (idx === knots.length - 1) {
      return scaleVec(escapeDir, escapeKmPerDay);
    }
    if (idx === 0) {
      const e0 = getPlanetPos('earth', cfg.launchJd);
      const e1 = getPlanetPos('earth', cfg.launchJd + 0.25);
      const vEarth = scaleVec(subVec(e1, e0), 4); // km/day
      const vEarthDir = normVec(vEarth);
      const outRad = normVec(e0);
      const vInfKmS =
        id === 'new-horizons' ? 16.2 : id === 'voyager-1' ? 11.4 : 10.2;
      const vInfDir = normVec({
        x: vEarthDir.x * 0.94 + outRad.x * 0.34,
        y: vEarthDir.y * 0.94 + outRad.y * 0.34,
        z: vEarthDir.z * 0.94 + outRad.z * 0.34,
      });
      return addVec(vEarth, scaleVec(vInfDir, vInfKmS * SECONDS_PER_DAY));
    }
    const prev = knots[idx - 1];
    const curr = knots[idx];
    const next = knots[idx + 1];
    // Weighted average of incoming/outgoing velocities for smooth gravity-assist arc
    const vIn = scaleVec(subVec(curr.pos, prev.pos), 1 / Math.max(1, curr.jd - prev.jd));
    const vOut = scaleVec(subVec(next.pos, curr.pos), 1 / Math.max(1, next.jd - curr.jd));
    return scaleVec(addVec(vIn, vOut), 0.5);
  };

  const m0 = scaleVec(tangentAt(segIdx), dt);
  const m1 = scaleVec(tangentAt(segIdx + 1), dt);
  return evalHermite(k0.pos, m0, k1.pos, m1, t);
}

/**
 * Samples a spacecraft's full historical-to-current trajectory from Earth launch to `currentJd`.
 */
export function sampleSpacecraftTrajectoryKm(
  id: BodyId,
  currentJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
  samplesPerSegment = 24,
): Vec3[] {
  if (id === 'parker-solar-probe') {
    return sampleParkerTrajectoryKm(currentJd, getPlanetPos);
  }
  if (id === 'cassini-huygens') {
    return sampleCassiniTrajectoryKm(currentJd, getPlanetPos);
  }
  if (id === 'mariner-10') {
    return sampleMariner10TrajectoryKm(currentJd, getPlanetPos);
  }
  if (id === 'viking-1') {
    return sampleViking1TrajectoryKm(currentJd, getPlanetPos);
  }
  const cfg = SPACECRAFT_CONFIGS[id];
  if (!cfg) return [];
  const deployJd = getSpacecraftDeployJd(id)!;
  if (currentJd < deployJd) {
    return [];
  }

  const checkpointsSet = new Set<number>([deployJd]);
  const launchHandoffJd = cfg.launchJd + EARTH_DEPARTURE_HOURS / 24;
  for (const frac of [0.25, 0.5, 0.75, 1.0]) {
    const t = cfg.launchJd + (launchHandoffJd - cfg.launchJd) * frac;
    if (t > deployJd && t < currentJd) checkpointsSet.add(t);
  }
  if (cfg.launchJd + 1.0 > deployJd && cfg.launchJd + 1.0 < currentJd) {
    checkpointsSet.add(cfg.launchJd + 1.0);
  }
  if (cfg.launchJd + 4.0 > deployJd && cfg.launchJd + 4.0 < currentJd) {
    checkpointsSet.add(cfg.launchJd + 4.0);
  }
  for (let i = 1; i < cfg.encounters.length; i++) {
    const eJd = cfg.encounters[i].jd;
    for (const offset of [-140, -60, 0, 60, 150]) {
      const t = eJd + offset;
      if (t > deployJd && t < currentJd) {
        checkpointsSet.add(t);
      }
    }
  }
  if (cfg.refJd > deployJd && cfg.refJd < currentJd) {
    checkpointsSet.add(cfg.refJd);
  }
  checkpointsSet.add(currentJd);

  const checkpoints = Array.from(checkpointsSet).sort((a, b) => a - b);

  const pts: Vec3[] = [];
  for (let i = 0; i < checkpoints.length - 1; i++) {
    const t0 = checkpoints[i];
    const t1 = checkpoints[i + 1];
    const span = t1 - t0;
    const isNearLaunch = t1 <= launchHandoffJd + 1e-6;
    const n = isNearLaunch
      ? 10
      : span < 220
        ? Math.max(12, Math.floor(samplesPerSegment * 0.5))
        : samplesPerSegment;
    for (let k = 0; k < n; k++) {
      const jd = t0 + (t1 - t0) * (k / n);
      pts.push(getSpacecraftPositionKm(id, jd, getPlanetPos));
    }
  }
  pts.push(getSpacecraftPositionKm(id, currentJd, getPlanetPos));
  return pts;
}

// =============================================================================
// Parker Solar Probe (2018-08-12 Launch -> 7 Venus Gravity Assists -> 6.8M km)
// =============================================================================

const PARKER_LAUNCH_JD = dateToJulianDate(new Date('2018-08-12T07:31:00Z'));
const PARKER_P22_JD = dateToJulianDate(new Date('2024-12-24T11:53:00Z'));
const PARKER_FINAL_A_KM = 0.388 * AU_KM; // ~58,043,974 km
const PARKER_FINAL_E = 0.8832; // q ≈ 6,779,500 km (~6.08M km above solar surface), v_p ≈ 192 km/s
const PARKER_FINAL_PERIOD_DAYS = 88.24;
const PARKER_INC_RAD = 3.39 * DEG2RAD;
const PARKER_OMEGA_NODE_RAD = 76.68 * DEG2RAD;

interface ParkerVgaPhase {
  startJd: number;
  endJd: number;
  aKm: number;
  e: number;
  revs: number;
  startSign: 1 | -1;
  endSign: 1 | -1;
}

const PARKER_VGA_JDS = [
  dateToJulianDate(new Date('2018-10-03T08:44:00Z')), // VGA 1
  dateToJulianDate(new Date('2019-12-26T18:14:00Z')), // VGA 2
  dateToJulianDate(new Date('2020-07-11T03:22:00Z')), // VGA 3
  dateToJulianDate(new Date('2021-02-20T20:05:00Z')), // VGA 4
  dateToJulianDate(new Date('2021-10-16T08:01:00Z')), // VGA 5
  dateToJulianDate(new Date('2023-08-21T12:12:00Z')), // VGA 6
  dateToJulianDate(new Date('2024-11-06T12:13:00Z')), // VGA 7
];

const PARKER_PHASES: ParkerVgaPhase[] = [
  { startJd: PARKER_VGA_JDS[0], endJd: PARKER_VGA_JDS[1], aKm: 0.553 * AU_KM, e: 0.700, revs: 3, startSign: -1, endSign: -1 },
  { startJd: PARKER_VGA_JDS[1], endJd: PARKER_VGA_JDS[2], aKm: 0.504 * AU_KM, e: 0.742, revs: 1, startSign: -1, endSign: 1 },
  { startJd: PARKER_VGA_JDS[2], endJd: PARKER_VGA_JDS[3], aKm: 0.457 * AU_KM, e: 0.792, revs: 2, startSign: 1, endSign: 1 },
  { startJd: PARKER_VGA_JDS[3], endJd: PARKER_VGA_JDS[4], aKm: 0.429 * AU_KM, e: 0.827, revs: 3, startSign: 1, endSign: -1 },
  { startJd: PARKER_VGA_JDS[4], endJd: PARKER_VGA_JDS[5], aKm: 0.412 * AU_KM, e: 0.850, revs: 7, startSign: -1, endSign: -1 },
  { startJd: PARKER_VGA_JDS[5], endJd: PARKER_VGA_JDS[6], aKm: 0.400 * AU_KM, e: 0.868, revs: 4, startSign: -1, endSign: 1 },
];

function solveKeplerCrossingM(aKm: number, e: number, rKm: number, sign: 1 | -1): number {
  const cosE = Math.max(-1, Math.min(1, (1 - rKm / aKm) / Math.max(1e-6, e)));
  const E = sign * Math.acos(cosE);
  return E - e * Math.sin(E);
}

function evalKeplerThreeYUp(
  aKm: number,
  e: number,
  iRad: number,
  omegaNodeRad: number,
  varpiRad: number,
  meanAnomalyRad: number,
): { pos: Vec3; trueAnomalyRad: number } {
  const E = solveKepler(meanAnomalyRad, e);
  const sinE = Math.sin(E);
  const cosE = Math.cos(E);
  const sqrtOneMinusE2 = Math.sqrt(Math.max(0, 1 - e * e));
  const xOrb = aKm * (cosE - e);
  const yOrb = aKm * sqrtOneMinusE2 * sinE;
  const trueAnomalyRad = Math.atan2(yOrb, xOrb);

  const argPeri = varpiRad - omegaNodeRad;
  const cosO = Math.cos(omegaNodeRad);
  const sinO = Math.sin(omegaNodeRad);
  const cosW = Math.cos(argPeri);
  const sinW = Math.sin(argPeri);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;
  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;

  const pos = eclipticToThreeYUp(px * xOrb + qx * yOrb, py * xOrb + qy * yOrb, pz * xOrb + qz * yOrb);
  return { pos, trueAnomalyRad };
}

function eclipticLonFromThreeYUp(v: Vec3): number {
  // Three.js +X = +x_ecl, -Z = +y_ecl
  return Math.atan2(-v.z, v.x);
}

function lerpAngleShortest(a: number, b: number, t: number): number {
  let diff = normalizeRad(b - a);
  if (diff > Math.PI) diff -= TWO_PI;
  return a + diff * t;
}

function cosineFadeOut(tNorm: number): number {
  const clamped = Math.max(0, Math.min(1, tNorm));
  const c = Math.cos((Math.PI * 0.5) * clamped);
  return c * c;
}

function getParkerBasePositionKm(
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  if (jd <= PARKER_LAUNCH_JD) {
    return getPlanetPos('earth', jd);
  }

  const vga1Jd = PARKER_VGA_JDS[0];
  if (jd <= vga1Jd) {
    // Launch transfer ellipse in Earth's ecliptic plane from Earth aphelion (2018-08-12)
    // to inbound VGA 1 (2018-10-03), interpolating vertical y cleanly from Earth to Venus
    const earthLaunch = getPlanetPos('earth', PARKER_LAUNCH_JD);
    const venus1 = getPlanetPos('venus', vga1Jd);
    const rEarthLaunch = Math.hypot(earthLaunch.x, earthLaunch.y, earthLaunch.z);
    const rVenus1 = Math.hypot(venus1.x, venus1.y, venus1.z);
    const aKm = 0.608 * AU_KM;
    const e = Math.min(0.75, Math.max(0.5, rEarthLaunch / aKm - 1));
    const mStart = -Math.PI;
    const mEnd = solveKeplerCrossingM(aKm, e, rVenus1, -1);

    const startRef = evalKeplerThreeYUp(aKm, e, 0, 0, 0, mStart);
    const endRef = evalKeplerThreeYUp(aKm, e, 0, 0, 0, mEnd);
    const varpiStart = eclipticLonFromThreeYUp(earthLaunch) - startRef.trueAnomalyRad;
    const varpiEnd = eclipticLonFromThreeYUp(venus1) - endRef.trueAnomalyRad;
    const u = (jd - PARKER_LAUNCH_JD) / (vga1Jd - PARKER_LAUNCH_JD);
    const varpiCurr = lerpAngleShortest(varpiStart, varpiEnd, u);
    const mCurr = mStart + (mEnd - mStart) * u;
    const pos2d = evalKeplerThreeYUp(aKm, e, 0, 0, varpiCurr, mCurr).pos;
    // Match exact launch radius in XZ plane and smooth transfer in ecliptic latitude y
    const rXz = Math.hypot(pos2d.x, pos2d.z);
    const y = earthLaunch.y + (venus1.y - earthLaunch.y) * smoothstep01(0, 1, u);
    const targetR = rXz;
    const scaleXz = rXz > 0 ? Math.sqrt(Math.max(0, targetR * targetR - y * y)) / rXz : 1;
    return {
      x: pos2d.x * scaleXz,
      y,
      z: pos2d.z * scaleXz,
    };
  }

  const vga7Jd = PARKER_VGA_JDS[PARKER_VGA_JDS.length - 1];
  if (jd >= vga7Jd) {
    // Final operational orbit (2024-11-06 onward): 88.24-day period, ~6.78M km perihelion (P22 on Dec 24, 2024)
    const meanAnomalyAtVga7 = ((vga7Jd - PARKER_P22_JD) / PARKER_FINAL_PERIOD_DAYS) * TWO_PI;
    const vga7Kepler = evalKeplerThreeYUp(
      PARKER_FINAL_A_KM,
      PARKER_FINAL_E,
      PARKER_INC_RAD,
      PARKER_OMEGA_NODE_RAD,
      0,
      meanAnomalyAtVga7,
    );
    const venus7Pos = getPlanetPos('venus', vga7Jd);
    const varpiFinal = eclipticLonFromThreeYUp(venus7Pos) - vga7Kepler.trueAnomalyRad;

    const meanAnomaly = ((jd - PARKER_P22_JD) / PARKER_FINAL_PERIOD_DAYS) * TWO_PI;
    const base = evalKeplerThreeYUp(
      PARKER_FINAL_A_KM,
      PARKER_FINAL_E,
      PARKER_INC_RAD,
      PARKER_OMEGA_NODE_RAD,
      varpiFinal,
      meanAnomaly,
    ).pos;

    // Blend smoothly from Venus 7 encounter over the first 10 days (finishes 38 days before P22)
    const daysSinceVga7 = jd - vga7Jd;
    if (daysSinceVga7 < 10) {
      const startKepler = evalKeplerThreeYUp(
        PARKER_FINAL_A_KM,
        PARKER_FINAL_E,
        PARKER_INC_RAD,
        PARKER_OMEGA_NODE_RAD,
        varpiFinal,
        meanAnomalyAtVga7,
      ).pos;
      const errStart = subVec(venus7Pos, startKepler);
      return addVec(base, scaleVec(errStart, cosineFadeOut(daysSinceVga7 / 10)));
    }
    return base;
  }

  // Multi-orbit Venus-to-Venus spiral phases (VGA1 -> VGA7)
  let phase = PARKER_PHASES[0];
  for (const p of PARKER_PHASES) {
    if (jd >= p.startJd && jd <= p.endJd) {
      phase = p;
      break;
    }
  }

  const dt = phase.endJd - phase.startJd;
  const u = (jd - phase.startJd) / dt;
  const venusStart = getPlanetPos('venus', phase.startJd);
  const venusEnd = getPlanetPos('venus', phase.endJd);
  const rStart = Math.hypot(venusStart.x, venusStart.y, venusStart.z);
  const rEnd = Math.hypot(venusEnd.x, venusEnd.y, venusEnd.z);
  const mStart = solveKeplerCrossingM(phase.aKm, phase.e, rStart, phase.startSign);
  const mEnd =
    phase.revs * TWO_PI + solveKeplerCrossingM(phase.aKm, phase.e, rEnd, phase.endSign);

  const startRef = evalKeplerThreeYUp(
    phase.aKm,
    phase.e,
    PARKER_INC_RAD,
    PARKER_OMEGA_NODE_RAD,
    0,
    mStart,
  );
  const endRef = evalKeplerThreeYUp(
    phase.aKm,
    phase.e,
    PARKER_INC_RAD,
    PARKER_OMEGA_NODE_RAD,
    0,
    mEnd,
  );

  const varpiStart = eclipticLonFromThreeYUp(venusStart) - startRef.trueAnomalyRad;
  const varpiEnd = eclipticLonFromThreeYUp(venusEnd) - endRef.trueAnomalyRad;
  const varpiCurr = lerpAngleShortest(varpiStart, varpiEnd, u);
  const mCurr = mStart + (mEnd - mStart) * u;

  const base = evalKeplerThreeYUp(
    phase.aKm,
    phase.e,
    PARKER_INC_RAD,
    PARKER_OMEGA_NODE_RAD,
    varpiCurr,
    mCurr,
  ).pos;

  // Residual 3D ecliptic latitude stitching near Venus (< 0.002 AU)
  const fadeDays = 6;
  const daysFromStart = jd - phase.startJd;
  const daysToEnd = phase.endJd - jd;
  let offset: Vec3 = { x: 0, y: 0, z: 0 };

  if (daysFromStart < fadeDays) {
    const baseAtStart = evalKeplerThreeYUp(
      phase.aKm,
      phase.e,
      PARKER_INC_RAD,
      PARKER_OMEGA_NODE_RAD,
      varpiStart,
      mStart,
    ).pos;
    offset = addVec(
      offset,
      scaleVec(subVec(venusStart, baseAtStart), cosineFadeOut(daysFromStart / fadeDays)),
    );
  }
  if (daysToEnd < fadeDays) {
    const baseAtEnd = evalKeplerThreeYUp(
      phase.aKm,
      phase.e,
      PARKER_INC_RAD,
      PARKER_OMEGA_NODE_RAD,
      varpiEnd,
      mEnd,
    ).pos;
    offset = addVec(
      offset,
      scaleVec(subVec(venusEnd, baseAtEnd), cosineFadeOut(daysToEnd / fadeDays)),
    );
  }

  return addVec(base, offset);
}

export function getParkerApproxPeriodDays(jd: number): number {
  if (jd < PARKER_VGA_JDS[0]) return 120;
  if (jd < PARKER_VGA_JDS[1]) return 150;
  if (jd < PARKER_VGA_JDS[2]) return 132;
  if (jd < PARKER_VGA_JDS[3]) return 114;
  if (jd < PARKER_VGA_JDS[4]) return 103;
  if (jd < PARKER_VGA_JDS[5]) return 96;
  if (jd < PARKER_VGA_JDS[6]) return 92;
  return PARKER_FINAL_PERIOD_DAYS;
}

function sampleParkerTrajectoryKm(
  currentJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3[] {
  const deployJd = getSpacecraftDeployJd('parker-solar-probe')!;
  if (currentJd < deployJd) {
    return [];
  }

  // Rolling 2-orbit window keeps the scene clean while showing recent perihelion passes smoothly
  const startJd = Math.max(deployJd, currentJd - 2 * getParkerApproxPeriodDays(currentJd));
  const windowDays = currentJd - startJd;
  const initialSteps = windowDays <= 0.2 ? 64 : 220;
  const times: number[] = [];
  for (let i = 0; i <= initialSteps; i++) {
    times.push(startJd + (windowDays * i) / initialSteps);
  }

  // Adaptive perihelion refinement (max ~920 points over 2 orbits)
  let pts = times.map((t) =>
    getSpacecraftPositionKm('parker-solar-probe', t, getPlanetPos),
  );
  for (let pass = 0; pass < 4 && times.length < 920; pass++) {
    const nextTimes: number[] = [times[0]];
    const nextPts: Vec3[] = [pts[0]];
    for (let i = 1; i < times.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const v1 = normVec(subVec(b, a));
      const v2 = normVec(subVec(c, b));
      const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
      const dt1 = times[i] - times[i - 1];
      const dt2 = times[i + 1] - times[i];

      if (dot < 0.9994 && nextTimes.length < 900 && dt1 > 0.03) {
        const tm = 0.5 * (times[i - 1] + times[i]);
        nextTimes.push(tm);
        nextPts.push(getSpacecraftPositionKm('parker-solar-probe', tm, getPlanetPos));
      }
      nextTimes.push(times[i]);
      nextPts.push(b);
      if (dot < 0.9994 && nextTimes.length < 900 && dt2 > 0.03 && i === times.length - 2) {
        const tm2 = 0.5 * (times[i] + times[i + 1]);
        nextTimes.push(tm2);
        nextPts.push(getSpacecraftPositionKm('parker-solar-probe', tm2, getPlanetPos));
      }
    }
    nextTimes.push(times[times.length - 1]);
    nextPts.push(pts[pts.length - 1]);
    if (nextTimes.length === times.length) break;
    times.splice(0, times.length, ...nextTimes);
    pts = nextPts;
  }

  return pts;
}

export const CASSINI_LAUNCH_JD = dateToJulianDate(new Date('1997-10-15T08:43:00Z'));
export const CASSINI_V1_JD = dateToJulianDate(new Date('1998-04-26T13:44:00Z'));
export const CASSINI_V2_JD = dateToJulianDate(new Date('1999-06-24T20:30:00Z'));
export const CASSINI_EGA_JD = dateToJulianDate(new Date('1999-08-18T03:28:00Z'));
export const CASSINI_JGA_JD = dateToJulianDate(new Date('2000-12-30T10:05:00Z'));
export const CASSINI_SOI_JD = dateToJulianDate(new Date('2004-07-01T02:48:00Z'));
export const CASSINI_END_JD = dateToJulianDate(new Date('2017-09-15T11:55:00Z'));

const SATURN_AXIAL_TILT_DEG = 26.73;

/**
 * Local Saturn-relative position (km, Three.js Y-up rotated to Saturn's 26.73° equatorial plane)
 * covering Saturn Orbit Insertion (2004-07-01) through Grand Finale entry (2017-09-15).
 */
export function getCassiniSaturnOffsetKm(jd: number): Vec3 {
  if (jd <= CASSINI_SOI_JD) {
    // Same evaluation as tau=0 so VVEJGA arrival matches Saturn Orbit Insertion continuously
    return evalCassiniSaturnTauOffsetKm(0);
  }
  if (jd <= CASSINI_END_JD) {
    const tau = (jd - CASSINI_SOI_JD) / (CASSINI_END_JD - CASSINI_SOI_JD);
    return evalCassiniSaturnTauOffsetKm(tau);
  }
  // Grand Finale atmospheric vaporization: gently settle inside Saturn over 1.2 days
  const postFade = cosineFadeOut((jd - CASSINI_END_JD) / 1.2);
  return scaleVec(evalCassiniSaturnTauOffsetKm(1), postFade);
}

function evalCassiniSaturnTauOffsetKm(tau: number): Vec3 {
  const clampedTau = Math.max(0, Math.min(1, tau));
  // ~9.5 visual orbits across 13.2 years, accelerating softly into the ring-plane Grand Finale
  const theta = 0.45 + TWO_PI * (7.2 * clampedTau + 2.3 * clampedTau * clampedTau);
  // Precessing node creates clear rosette petals rather than overlapping identical ellipses
  const node = 0.35 + 1.9 * clampedTau;
  // Inclination rises from near-equatorial moon/ring tours (~10°) to steep polar passes (~58°)
  const incRad = (10 + 48 * smoothstep01(0.18, 0.9, clampedTau)) * DEG2RAD;

  // Apoapsis tightens from inside Titan's orbit (~980,000 km) to the inner icy moons (~310,000 km)
  const baseRadiusKm = 980_000 - 670_000 * smoothstep01(0.0, 0.92, clampedTau);
  // Mild eccentricity breathing without ever clipping Saturn's main rings (72k–137k km) before Finale
  const eccFactor = 1 - 0.19 * Math.cos(theta - 0.8);
  let rKm = Math.max(158_000, baseRadiusKm * eccFactor);

  // Grand Finale dive (last 6% of Saturn tour): plunge inside inner rings to cloud tops (~61,200 km)
  if (clampedTau > 0.94) {
    const diveU = smoothstep01(0.94, 1.0, clampedTau);
    rKm = rKm * (1 - diveU) + 61_200 * diveU;
  }

  const xOrb = rKm * Math.cos(theta);
  const zOrb = -rKm * Math.sin(theta);

  // Tilt orbital plane by inclination incRad and precess around Saturn's spin axis
  const yInc = -zOrb * Math.sin(incRad);
  const zInc = zOrb * Math.cos(incRad);
  const cosN = Math.cos(node);
  const sinN = Math.sin(node);
  const localEquatorial: Vec3 = {
    x: xOrb * cosN + zInc * sinN,
    y: yInc,
    z: -xOrb * sinN + zInc * cosN,
  };
  return rotateByObliquityX(localEquatorial, SATURN_AXIAL_TILT_DEG);
}

interface CassiniHelioLeg {
  startJd: number;
  endJd: number;
  startBody: BodyId;
  endBody: BodyId;
  /** Peak radial bow in AU (e.g. V1->V2 deep-space excursion to ~1.56 AU) */
  radialBowAu: number;
  lonShape: 'inward-assist' | 'aphelion-slow' | 'slingshot-out' | 'jupiter-climb' | 'outer-cruise';
}

const CASSINI_HELIO_LEGS: CassiniHelioLeg[] = [
  // 1) Launch (Oct 15, 1997) -> Venus 1 (Apr 26, 1998)
  {
    startJd: CASSINI_LAUNCH_JD,
    endJd: CASSINI_V1_JD,
    startBody: 'earth',
    endBody: 'venus',
    radialBowAu: -0.055,
    lonShape: 'inward-assist',
  },
  // 2) Venus 1 (Apr 26, 1998) -> Venus 2 (Jun 24, 1999): ~1.55 AU deep-space aphelion loop
  {
    startJd: CASSINI_V1_JD,
    endJd: CASSINI_V2_JD,
    startBody: 'venus',
    endBody: 'venus',
    radialBowAu: 0.82,
    lonShape: 'aphelion-slow',
  },
  // 3) Venus 2 (Jun 24, 1999) -> Earth Flyby (Aug 18, 1999)
  {
    startJd: CASSINI_V2_JD,
    endJd: CASSINI_EGA_JD,
    startBody: 'venus',
    endBody: 'earth',
    radialBowAu: 0.0,
    lonShape: 'slingshot-out',
  },
  // 4) Earth Flyby (Aug 18, 1999) -> Jupiter Flyby (Dec 30, 2000)
  {
    startJd: CASSINI_EGA_JD,
    endJd: CASSINI_JGA_JD,
    startBody: 'earth',
    endBody: 'jupiter',
    radialBowAu: 0.0,
    lonShape: 'jupiter-climb',
  },
  // 5) Jupiter Flyby (Dec 30, 2000) -> Saturn SOI (Jul 1, 2004)
  {
    startJd: CASSINI_JGA_JD,
    endJd: CASSINI_SOI_JD,
    startBody: 'jupiter',
    endBody: 'saturn',
    radialBowAu: 0.0,
    lonShape: 'outer-cruise',
  },
];

function getCassiniBasePositionKm(
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  if (jd <= CASSINI_LAUNCH_JD) {
    return getPlanetPos('earth', jd);
  }

  if (jd >= CASSINI_SOI_JD) {
    return addVec(getPlanetPos('saturn', jd), getCassiniSaturnOffsetKm(jd));
  }

  let leg = CASSINI_HELIO_LEGS[0];
  for (const candidate of CASSINI_HELIO_LEGS) {
    if (jd >= candidate.startJd && jd <= candidate.endJd) {
      leg = candidate;
      break;
    }
  }

  const p0 = getPlanetPos(leg.startBody, leg.startJd);
  const rawP1 = getPlanetPos(leg.endBody, leg.endJd);
  // Join Saturn SOI at its initial orbit offset so arrival has 0 km discontinuity
  const p1 =
    leg.endJd === CASSINI_SOI_JD ? addVec(rawP1, evalCassiniSaturnTauOffsetKm(0)) : rawP1;

  const r0 = Math.hypot(p0.x, p0.z);
  const r1 = Math.hypot(p1.x, p1.z);
  const lon0 = eclipticLonFromThreeYUp(p0);
  const lon1 = eclipticLonFromThreeYUp(p1);
  let dLon = normalizeRad(lon1 - lon0);
  if (dLon < 0.05) {
    dLon += TWO_PI;
  }

  const u = Math.max(0, Math.min(1, (jd - leg.startJd) / (leg.endJd - leg.startJd)));

  let rKm: number;
  let lonRad: number;
  switch (leg.lonShape) {
    case 'inward-assist':
      rKm = r0 + (r1 - r0) * (0.68 * u + 0.32 * u * u) + leg.radialBowAu * AU_KM * Math.sin(Math.PI * u);
      lonRad = lon0 + dLon * (0.48 * u + 0.52 * u * u);
      break;
    case 'aphelion-slow':
      rKm = r0 + (r1 - r0) * u + leg.radialBowAu * AU_KM * Math.sin(Math.PI * u);
      lonRad = lon0 + dLon * (u + (0.14 * Math.sin(TWO_PI * u)) / TWO_PI);
      break;
    case 'slingshot-out':
      rKm = r0 + (r1 - r0) * (1.22 * u - 0.22 * u * u);
      lonRad = lon0 + dLon * (1.16 * u - 0.16 * u * u);
      break;
    case 'jupiter-climb':
      rKm = r0 + (r1 - r0) * (1 - Math.pow(1 - u, 1.4));
      lonRad = lon0 + dLon * (1 - Math.pow(1 - u, 1.55));
      break;
    case 'outer-cruise':
      rKm = r0 + (r1 - r0) * (1.24 * u - 0.24 * u * u);
      lonRad = lon0 + dLon * (1.2 * u - 0.2 * u * u);
      break;
  }

  // Respect heliocentric VVEJGA minimum orbital radius (~0.66 AU perihelion near Venus)
  rKm = Math.max(0.66 * AU_KM, rKm);
  const y = p0.y + (p1.y - p0.y) * smoothstep01(0, 1, u);
  return {
    x: rKm * Math.cos(lonRad),
    y,
    z: -rKm * Math.sin(lonRad),
  };
}

function sampleCassiniTrajectoryKm(
  currentJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3[] {
  const deployJd = getSpacecraftDeployJd('cassini-huygens')!;
  if (currentJd < deployJd) {
    return [];
  }

  const checkpointsSet = new Set<number>([deployJd]);
  const launchHandoffJd = CASSINI_LAUNCH_JD + EARTH_DEPARTURE_HOURS / 24;
  for (const frac of [0.25, 0.5, 0.75, 1.0]) {
    const t = CASSINI_LAUNCH_JD + (launchHandoffJd - CASSINI_LAUNCH_JD) * frac;
    if (t > deployJd && t < currentJd) checkpointsSet.add(t);
  }
  for (const offset of [0.35, 1.0, 3.0, 8.0]) {
    const t = CASSINI_LAUNCH_JD + offset;
    if (t > deployJd && t < currentJd) checkpointsSet.add(t);
  }

  // Sample VVEJGA heliocentric arc up to Saturn SOI (or currentJd if earlier)
  const helioEnd = Math.min(currentJd, CASSINI_SOI_JD);
  const helioStart = Math.min(helioEnd, CASSINI_LAUNCH_JD + 10.0);
  const helioSteps = currentJd <= CASSINI_SOI_JD ? 180 : 140;
  if (helioEnd > helioStart) {
    for (let i = 0; i <= helioSteps; i++) {
      const t = helioStart + ((helioEnd - helioStart) * i) / helioSteps;
      if (t > deployJd && t < currentJd) checkpointsSet.add(t);
    }
  }
  for (const wp of [CASSINI_V1_JD, CASSINI_V2_JD, CASSINI_EGA_JD, CASSINI_JGA_JD, CASSINI_SOI_JD]) {
    if (wp > deployJd && wp < currentJd) checkpointsSet.add(wp);
  }

  // Dense Saturn-tour orbital loop sampling (up to ~480 vertices) so the 9.5 shrinking
  // inclined orbits around Saturn curve smoothly without jagged polygon edges
  if (currentJd > CASSINI_SOI_JD) {
    const saturnTourEnd = Math.min(currentJd, CASSINI_END_JD);
    const saturnSteps = 460;
    for (let i = 1; i <= saturnSteps; i++) {
      const t = CASSINI_SOI_JD + ((saturnTourEnd - CASSINI_SOI_JD) * i) / saturnSteps;
      checkpointsSet.add(t);
    }
  }

  checkpointsSet.add(Math.min(currentJd, CASSINI_END_JD));
  const sortedJds = Array.from(checkpointsSet).sort((a, b) => a - b);
  return sortedJds.map((t) => getSpacecraftPositionKm('cassini-huygens', t, getPlanetPos));
}

export const MARINER10_LAUNCH_JD = dateToJulianDate(new Date('1973-11-03T05:45:00Z'));
export const MARINER10_VENUS_JD = dateToJulianDate(new Date('1974-02-05T17:01:00Z'));
export const MARINER10_M1_JD = dateToJulianDate(new Date('1974-03-29T20:47:00Z'));
export const MARINER10_M2_JD = dateToJulianDate(new Date('1974-09-21T20:59:00Z'));
export const MARINER10_M3_JD = dateToJulianDate(new Date('1975-03-16T22:39:00Z'));
export const MARINER10_END_JD = dateToJulianDate(new Date('1975-03-24T12:21:00Z'));

const MARINER10_PERIOD_DAYS = 176.04;
const MARINER10_A_KM = 0.618 * AU_KM;
const MARINER10_E = 0.252;
const MARINER10_INC_RAD = 3.2 * DEG2RAD;

function evalMariner10SpiralSegment(
  jd: number,
  t0: number,
  t1: number,
  p0: Vec3,
  p1: Vec3,
): Vec3 {
  const r0 = Math.hypot(p0.x, p0.z);
  const r1 = Math.hypot(p1.x, p1.z);
  const lon0 = eclipticLonFromThreeYUp(p0);
  const lon1 = eclipticLonFromThreeYUp(p1);
  let dLon = normalizeRad(lon1 - lon0);
  if (dLon < 0.05) dLon += TWO_PI;

  const u = Math.max(0, Math.min(1, (jd - t0) / Math.max(1e-6, t1 - t0)));
  // Smooth inward fall conserving angular speed boost toward inner planets
  const rKm = r0 + (r1 - r0) * (0.76 * u + 0.24 * u * u);
  const lonRad = lon0 + dLon * (0.72 * u + 0.28 * u * u);
  const y = p0.y + (p1.y - p0.y) * smoothstep01(0, 1, u);
  return {
    x: rKm * Math.cos(lonRad),
    y,
    z: -rKm * Math.sin(lonRad),
  };
}

function getMariner10BasePositionKm(
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  if (jd <= MARINER10_LAUNCH_JD) {
    return getPlanetPos('earth', jd);
  }
  if (jd <= MARINER10_VENUS_JD) {
    return evalMariner10SpiralSegment(
      jd,
      MARINER10_LAUNCH_JD,
      MARINER10_VENUS_JD,
      getPlanetPos('earth', MARINER10_LAUNCH_JD),
      getPlanetPos('venus', MARINER10_VENUS_JD),
    );
  }
  if (jd <= MARINER10_M1_JD) {
    return evalMariner10SpiralSegment(
      jd,
      MARINER10_VENUS_JD,
      MARINER10_M1_JD,
      getPlanetPos('venus', MARINER10_VENUS_JD),
      getPlanetPos('mercury', MARINER10_M1_JD),
    );
  }

  // 176.04-day 2:1 Mercury resonant heliocentric orbit (perihelion near 0.462 AU, aphelion ~0.774 AU)
  const m1Pos = getPlanetPos('mercury', MARINER10_M1_JD);
  const varpi = eclipticLonFromThreeYUp(m1Pos);
  const nodeRad = varpi - Math.PI * 0.45;
  const meanAnomaly = ((jd - MARINER10_M1_JD) / MARINER10_PERIOD_DAYS) * TWO_PI;
  const keplerBase = evalKeplerThreeYUp(
    MARINER10_A_KM,
    MARINER10_E,
    MARINER10_INC_RAD,
    nodeRad,
    varpi,
    meanAnomaly,
  ).pos;

  // Cosine-fade offset at Mercury I (1974-03-29), II (1974-09-21), III (1975-03-16)
  let offset: Vec3 = { x: 0, y: 0, z: 0 };
  for (const encounterJd of [MARINER10_M1_JD, MARINER10_M2_JD, MARINER10_M3_JD]) {
    const dtAbs = Math.abs(jd - encounterJd);
    if (dtAbs < 16) {
      const mEnc = ((encounterJd - MARINER10_M1_JD) / MARINER10_PERIOD_DAYS) * TWO_PI;
      const baseAtEnc = evalKeplerThreeYUp(
        MARINER10_A_KM,
        MARINER10_E,
        MARINER10_INC_RAD,
        nodeRad,
        varpi,
        mEnc,
      ).pos;
      const mercPos = getPlanetPos('mercury', encounterJd);
      const fade =
        jd < encounterJd && encounterJd === MARINER10_M1_JD
          ? 1
          : cosineFadeOut(dtAbs / 16);
      offset = addVec(offset, scaleVec(subVec(mercPos, baseAtEnc), fade));
    }
  }
  return addVec(keplerBase, offset);
}

function sampleMariner10TrajectoryKm(
  currentJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3[] {
  const deployJd = getSpacecraftDeployJd('mariner-10')!;
  if (currentJd < deployJd) return [];

  const startJd =
    currentJd > MARINER10_END_JD + 180
      ? Math.max(deployJd, currentJd - 2 * MARINER10_PERIOD_DAYS)
      : deployJd;
  const checkpointsSet = new Set<number>([startJd]);

  if (startJd === deployJd) {
    const launchHandoffJd = MARINER10_LAUNCH_JD + EARTH_DEPARTURE_HOURS / 24;
    for (const frac of [0.25, 0.5, 0.75, 1.0]) {
      const t = MARINER10_LAUNCH_JD + (launchHandoffJd - MARINER10_LAUNCH_JD) * frac;
      if (t > deployJd && t < currentJd) checkpointsSet.add(t);
    }
    for (const offset of [0.35, 1.0, 3.0, 6.0]) {
      const t = MARINER10_LAUNCH_JD + offset;
      if (t > deployJd && t < currentJd) checkpointsSet.add(t);
    }
  }

  for (const wp of [MARINER10_VENUS_JD, MARINER10_M1_JD, MARINER10_M2_JD, MARINER10_M3_JD]) {
    if (wp > startJd && wp < currentJd) checkpointsSet.add(wp);
  }

  const totalSteps = 480;
  for (let i = 1; i < totalSteps; i++) {
    const t = startJd + ((currentJd - startJd) * i) / totalSteps;
    checkpointsSet.add(t);
  }
  checkpointsSet.add(currentJd);
  const sortedJds = Array.from(checkpointsSet).sort((a, b) => a - b);
  return sortedJds.map((t) => getSpacecraftPositionKm('mariner-10', t, getPlanetPos));
}

export const VIKING1_LAUNCH_JD = dateToJulianDate(new Date('1975-08-20T21:22:00Z'));
export const VIKING1_MOI_JD = dateToJulianDate(new Date('1976-06-19T23:40:00Z'));
export const VIKING1_END_JD = dateToJulianDate(new Date('1980-08-07T00:00:00Z'));

const MARS_AXIAL_TILT_DEG = 25.19;

/**
 * Local Mars-relative position (km, Three.js Y-up tilted to Mars's 25.19° equator)
 * covering Mars Orbit Insertion (1976-06-19) through Orbiter end of mission (1980-08-07).
 */
export function getViking1MarsOffsetKm(jd: number): Vec3 {
  if (jd <= VIKING1_MOI_JD) {
    return evalViking1MarsTauOffsetKm(0);
  }
  const tau = Math.min(1, (jd - VIKING1_MOI_JD) / (VIKING1_END_JD - VIKING1_MOI_JD));
  const extraRev = jd > VIKING1_END_JD ? ((jd - VIKING1_END_JD) / 365.25) * 1.8 * TWO_PI : 0;
  return evalViking1MarsTauOffsetKm(tau, extraRev);
}

function evalViking1MarsTauOffsetKm(tau: number, extraTheta = 0): Vec3 {
  const clampedTau = Math.max(0, Math.min(1, tau));
  const theta = 0.25 + TWO_PI * (7.5 * clampedTau) + extraTheta;
  const node = 0.4 + 1.45 * clampedTau;
  const incRad = 38 * DEG2RAD;
  const baseRadiusKm = 27_000 - 7_500 * smoothstep01(0, 0.85, clampedTau);
  const rKm = Math.max(5_200, baseRadiusKm * (1 - 0.34 * Math.cos(theta - 0.6)));

  const xOrb = rKm * Math.cos(theta);
  const zOrb = -rKm * Math.sin(theta);
  const yInc = -zOrb * Math.sin(incRad);
  const zInc = zOrb * Math.cos(incRad);
  const cosN = Math.cos(node);
  const sinN = Math.sin(node);
  return rotateByObliquityX(
    {
      x: xOrb * cosN + zInc * sinN,
      y: yInc,
      z: -xOrb * sinN + zInc * cosN,
    },
    MARS_AXIAL_TILT_DEG,
  );
}

function getViking1BasePositionKm(
  jd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3 {
  if (jd <= VIKING1_LAUNCH_JD) {
    return getPlanetPos('earth', jd);
  }
  if (jd >= VIKING1_MOI_JD) {
    return addVec(getPlanetPos('mars', jd), getViking1MarsOffsetKm(jd));
  }

  // Heliocentric Type II transfer from Earth (1975-08-20) to Mars MOI (1976-06-19)
  const p0 = getPlanetPos('earth', VIKING1_LAUNCH_JD);
  const p1 = addVec(getPlanetPos('mars', VIKING1_MOI_JD), evalViking1MarsTauOffsetKm(0));
  const r0 = Math.hypot(p0.x, p0.z);
  const r1 = Math.hypot(p1.x, p1.z);
  const lon0 = eclipticLonFromThreeYUp(p0);
  const lon1 = eclipticLonFromThreeYUp(p1);
  let dLon = normalizeRad(lon1 - lon0);
  if (dLon < 0.05) dLon += TWO_PI;

  const u = Math.max(0, Math.min(1, (jd - VIKING1_LAUNCH_JD) / (VIKING1_MOI_JD - VIKING1_LAUNCH_JD)));
  const rKm = r0 + (r1 - r0) * (1.26 * u - 0.26 * u * u);
  const lonRad = lon0 + dLon * (1.2 * u - 0.2 * u * u);
  const y = p0.y + (p1.y - p0.y) * smoothstep01(0, 1, u);
  return {
    x: rKm * Math.cos(lonRad),
    y,
    z: -rKm * Math.sin(lonRad),
  };
}

function sampleViking1TrajectoryKm(
  currentJd: number,
  getPlanetPos: (planetId: BodyId, tJd: number) => Vec3,
): Vec3[] {
  const deployJd = getSpacecraftDeployJd('viking-1')!;
  if (currentJd < deployJd) return [];

  const checkpointsSet = new Set<number>([deployJd]);
  const launchHandoffJd = VIKING1_LAUNCH_JD + EARTH_DEPARTURE_HOURS / 24;
  for (const frac of [0.25, 0.5, 0.75, 1.0]) {
    const t = VIKING1_LAUNCH_JD + (launchHandoffJd - VIKING1_LAUNCH_JD) * frac;
    if (t > deployJd && t < currentJd) checkpointsSet.add(t);
  }
  for (const offset of [0.35, 1.0, 3.0, 8.0]) {
    const t = VIKING1_LAUNCH_JD + offset;
    if (t > deployJd && t < currentJd) checkpointsSet.add(t);
  }

  const helioEnd = Math.min(currentJd, VIKING1_MOI_JD);
  const helioStart = Math.min(helioEnd, VIKING1_LAUNCH_JD + 10.0);
  const helioSteps = currentJd <= VIKING1_MOI_JD ? 160 : 120;
  if (helioEnd > helioStart) {
    for (let i = 0; i <= helioSteps; i++) {
      const t = helioStart + ((helioEnd - helioStart) * i) / helioSteps;
      if (t > deployJd && t < currentJd) checkpointsSet.add(t);
    }
  }
  if (VIKING1_MOI_JD > deployJd && VIKING1_MOI_JD < currentJd) {
    checkpointsSet.add(VIKING1_MOI_JD);
  }

  if (currentJd > VIKING1_MOI_JD) {
    const marsTourEnd = Math.min(currentJd, VIKING1_END_JD);
    const marsSteps = 440;
    for (let i = 1; i <= marsSteps; i++) {
      const t = VIKING1_MOI_JD + ((marsTourEnd - VIKING1_MOI_JD) * i) / marsSteps;
      checkpointsSet.add(t);
    }
  }

  checkpointsSet.add(Math.min(currentJd, VIKING1_END_JD));
  const sortedJds = Array.from(checkpointsSet).sort((a, b) => a - b);
  return sortedJds.map((t) => getSpacecraftPositionKm('viking-1', t, getPlanetPos));
}
