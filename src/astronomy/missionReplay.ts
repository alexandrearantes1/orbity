import { SECONDS_PER_DAY } from './constants';
import { getFlybyPhotosForProbe } from './flybyPhotos';
import {
  CASSINI_END_JD,
  CASSINI_LAUNCH_JD,
  EARTH_DEPARTURE_HOURS,
  MARINER10_END_JD,
  MARINER10_LAUNCH_JD,
  VIKING1_END_JD,
  VIKING1_LAUNCH_JD,
} from './spacecraft';
import { dateToJulianDate } from './time';
import type { BodyId } from './types';

export interface MissionMilestone {
  label: string;
  shortLabel: string;
  jd: number;
  u: number;
}

export interface MissionReplayFrame {
  jd: number;
  progress: number;
  phaseLabel: string;
  effectiveSpeedSecPerSec: number;
}

export interface ActiveRocketLaunchWindow {
  vehicleProbeId: BodyId;
  launchT: number;
  startU: number;
  endU: number;
}

interface ReplayKeyframe {
  u: number;
  jd: number;
  label: string;
  shortLabel?: string;
}

export const LAUNCH_PHASE_END_U = 0.16;
export const EARTH_MOON_END_U = 0.30;

const DEFAULT_END_JD = dateToJulianDate(new Date('2026-12-06T00:00:00Z'));
const LOG_TAU_DAYS = 0.14;

const REPLAY_DURATIONS_SEC: Record<string, number> = {
  'voyager-1': 68,
  'voyager-2': 68,
  'new-horizons': 66,
  'parker-solar-probe': 86,
  'cassini-huygens': 78,
  'mariner-10': 64,
  'viking-1': 66,
};

export function getMissionReplayEndJd(
  probeId: BodyId,
  defaultEndJd: number = DEFAULT_END_JD,
): number {
  if (probeId === 'cassini-huygens') return CASSINI_END_JD;
  if (probeId === 'mariner-10') return MARINER10_END_JD;
  if (probeId === 'viking-1') return VIKING1_END_JD;
  return defaultEndJd;
}

const V2_LAUNCH_JD = dateToJulianDate(new Date('1977-08-20T14:29:00Z'));
const V1_LAUNCH_JD = dateToJulianDate(new Date('1977-09-05T12:56:00Z'));
const NH_LAUNCH_JD = dateToJulianDate(new Date('2006-01-19T19:00:00Z'));
const PSP_LAUNCH_JD = dateToJulianDate(new Date('2018-08-12T07:31:00Z'));

function buildRawKeyframes(probeId: BodyId, endJd: number): ReplayKeyframe[] {
  const clampEnd = Math.max(DEFAULT_END_JD, endJd);
  const twoHalfHours = 2.5 / 24;
  switch (probeId) {
    case 'voyager-1':
      return [
        { u: 0.0, jd: V1_LAUNCH_JD, label: 'Ignition & Liftoff · Titan IIIE', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: V1_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: 0.22, jd: V1_LAUNCH_JD + 0.45, label: 'Escaping Earth Gravity Well' },
        { u: EARTH_MOON_END_U, jd: V1_LAUNCH_JD + 4.0, label: 'Earth–Moon Departure · Passing Lunar Orbit', shortLabel: 'Moon' },
        { u: 0.34, jd: V1_LAUNCH_JD + 16.0, label: 'Deep Space Cruise · Leaving Earth Behind' },
        { u: 0.48, jd: dateToJulianDate(new Date('1979-03-05T12:05:00Z')), label: 'Jupiter Gravity Assist', shortLabel: 'Jupiter' },
        { u: 0.64, jd: dateToJulianDate(new Date('1980-11-12T23:46:00Z')), label: 'Saturn Flyby · +35.6° Climb Above Ecliptic', shortLabel: 'Saturn' },
        { u: 0.74, jd: dateToJulianDate(new Date('1990-02-14T04:48:00Z')), label: 'Pale Blue Dot · Family Portrait at 40.5 AU', shortLabel: 'Blue Dot' },
        { u: 0.87, jd: dateToJulianDate(new Date('2012-08-25T00:00:00Z')), label: 'Heliopause · Interstellar Entry', shortLabel: 'Interstellar' },
        { u: 1.0, jd: clampEnd, label: 'Present Day · 173 AU From Sol', shortLabel: 'Today' },
      ];
    case 'voyager-2':
      return [
        { u: 0.0, jd: V2_LAUNCH_JD, label: 'Ignition & Liftoff · Titan IIIE', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: V2_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: EARTH_MOON_END_U, jd: V2_LAUNCH_JD + 4.0, label: 'Earth–Moon Departure · Passing Lunar Orbit', shortLabel: 'Moon' },
        { u: 0.34, jd: V1_LAUNCH_JD, label: 'Voyager 1 Launches Behind · En Route to Jupiter', shortLabel: 'V1 Launch' },
        { u: 0.45, jd: dateToJulianDate(new Date('1979-07-09T22:29:00Z')), label: 'Jupiter Gravity Assist', shortLabel: 'Jupiter' },
        { u: 0.56, jd: dateToJulianDate(new Date('1981-08-25T03:24:00Z')), label: 'Saturn Gravity Assist', shortLabel: 'Saturn' },
        { u: 0.67, jd: dateToJulianDate(new Date('1986-01-24T17:59:00Z')), label: 'Uranus Ice Giant Flyby', shortLabel: 'Uranus' },
        { u: 0.78, jd: dateToJulianDate(new Date('1989-08-25T03:56:00Z')), label: 'Neptune Flyby · -33.5° South Slingshot', shortLabel: 'Neptune' },
        { u: 0.89, jd: dateToJulianDate(new Date('2018-11-05T00:00:00Z')), label: 'Heliopause · Interstellar Entry', shortLabel: 'Interstellar' },
        { u: 1.0, jd: clampEnd, label: 'Present Day · Grand Tour Complete', shortLabel: 'Today' },
      ];
    case 'new-horizons':
      return [
        { u: 0.0, jd: NH_LAUNCH_JD, label: 'Ignition & Liftoff · Atlas V 551', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: NH_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: EARTH_MOON_END_U, jd: NH_LAUNCH_JD + 2.5, label: 'Earth–Moon Crossing · Fastest Escape', shortLabel: 'Moon' },
        { u: 0.45, jd: dateToJulianDate(new Date('2007-02-28T05:43:00Z')), label: 'Jupiter Gravity Assist (+4 km/s Boost)', shortLabel: 'Jupiter' },
        { u: 0.71, jd: dateToJulianDate(new Date('2015-07-14T11:49:00Z')), label: 'Pluto & Charon Flyby', shortLabel: 'Pluto' },
        { u: 0.85, jd: dateToJulianDate(new Date('2019-01-01T05:33:00Z')), label: 'Kuiper Belt · Passing Arrokoth', shortLabel: 'Arrokoth' },
        { u: 1.0, jd: clampEnd, label: 'Present Day · Deep Kuiper Belt', shortLabel: 'Today' },
      ];
    case 'parker-solar-probe':
      return [
        { u: 0.0, jd: PSP_LAUNCH_JD, label: 'Pre-Dawn Liftoff · Delta IV Heavy', shortLabel: 'Launch' },
        { u: 0.14, jd: PSP_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: 0.24, jd: PSP_LAUNCH_JD + 4.0, label: 'Earth–Moon Departure · Heading Sunward', shortLabel: 'Moon' },
        { u: 0.34, jd: dateToJulianDate(new Date('2018-10-03T08:44:00Z')), label: 'Venus Gravity Assist #1 · Lowering Perihelion', shortLabel: 'VGA 1' },
        { u: 0.47, jd: dateToJulianDate(new Date('2019-12-26T18:14:00Z')), label: 'Venus Gravity Assist #2 · Shrinking Orbit', shortLabel: 'VGA 2' },
        { u: 0.57, jd: dateToJulianDate(new Date('2020-07-11T03:22:00Z')), label: 'Venus Gravity Assist #3 · Inner Heliosphere', shortLabel: 'VGA 3' },
        { u: 0.67, jd: dateToJulianDate(new Date('2021-10-16T08:01:00Z')), label: 'Venus Gravity Assist #5 · Deeper Coronal Passes', shortLabel: 'VGA 5' },
        { u: 0.77, jd: dateToJulianDate(new Date('2023-08-21T12:12:00Z')), label: 'Venus Gravity Assist #6 · Entering Corona', shortLabel: 'VGA 6' },
        { u: 0.87, jd: dateToJulianDate(new Date('2024-11-06T12:13:00Z')), label: 'Final Venus Gravity Assist #7 · 192 km/s Orbits', shortLabel: 'VGA 7' },
        { u: 1.0, jd: clampEnd, label: 'Present Day · Solar Corona Orbits', shortLabel: 'Today' },
      ];
    case 'cassini-huygens':
      return [
        { u: 0.0, jd: CASSINI_LAUNCH_JD, label: 'Ignition & Liftoff · Titan IVB', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: CASSINI_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: 0.22, jd: CASSINI_LAUNCH_JD + 0.45, label: 'Escaping Earth Gravity Well' },
        { u: EARTH_MOON_END_U, jd: CASSINI_LAUNCH_JD + 4.0, label: 'Earth–Moon Departure · Heading Inward to Venus', shortLabel: 'Moon' },
        { u: 0.37, jd: dateToJulianDate(new Date('1998-04-26T13:44:00Z')), label: 'Venus Gravity Assist #1', shortLabel: 'Venus 1' },
        { u: 0.45, jd: dateToJulianDate(new Date('1999-06-24T20:30:00Z')), label: 'Venus Gravity Assist #2' },
        { u: 0.50, jd: dateToJulianDate(new Date('1999-08-18T03:28:00Z')), label: 'Earth Flyby Slingshot · Outer Solar System', shortLabel: 'Earth GA' },
        { u: 0.62, jd: dateToJulianDate(new Date('2000-12-30T10:05:00Z')), label: 'Jupiter Flyby · Gravitational Slingshot to Saturn', shortLabel: 'Jupiter' },
        { u: 0.74, jd: dateToJulianDate(new Date('2004-07-01T02:48:00Z')), label: 'Saturn Orbit Insertion · Passing Through Rings', shortLabel: 'Saturn' },
        { u: 0.79, jd: dateToJulianDate(new Date('2005-01-14T12:38:00Z')), label: 'Huygens Probe Touchdown on Titan', shortLabel: 'Titan' },
        { u: 0.87, jd: dateToJulianDate(new Date('2009-11-21T02:10:00Z')), label: 'Enceladus Plume Flybys · Ringed Tour' },
        { u: 0.93, jd: dateToJulianDate(new Date('2013-07-19T21:30:00Z')), label: 'The Day the Earth Smiled · Polar Ring View' },
        { u: 1.0, jd: CASSINI_END_JD, label: 'Grand Finale · Plunge Into Saturn', shortLabel: 'Finale' },
      ];
    case 'mariner-10':
      return [
        { u: 0.0, jd: MARINER10_LAUNCH_JD, label: 'Ignition & Liftoff · Atlas–Centaur', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: MARINER10_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: 0.22, jd: MARINER10_LAUNCH_JD + 0.32, label: 'Escaping Earth Gravity Well' },
        { u: EARTH_MOON_END_U, jd: MARINER10_LAUNCH_JD + 1.0, label: 'Earth–Moon Lookback · En Route to Venus', shortLabel: 'Moon' },
        { u: 0.45, jd: dateToJulianDate(new Date('1974-02-05T17:01:00Z')), label: 'Venus Gravity Assist · Slingshot Toward Mercury', shortLabel: 'Venus' },
        { u: 0.60, jd: dateToJulianDate(new Date('1974-03-29T20:47:00Z')), label: 'Mercury Flyby #1 · First Close-Up Survey', shortLabel: 'Mercury 1' },
        { u: 0.78, jd: dateToJulianDate(new Date('1974-09-21T20:59:00Z')), label: 'Mercury Flyby #2 · South Polar Imaging', shortLabel: 'Mercury 2' },
        { u: 0.94, jd: dateToJulianDate(new Date('1975-03-16T22:39:00Z')), label: 'Mercury Flyby #3 · Final Closest Approach', shortLabel: 'Mercury 3' },
        { u: 1.0, jd: MARINER10_END_JD, label: 'Mission Complete · Inner Solar Orbit', shortLabel: 'End' },
      ];
    case 'viking-1':
      return [
        { u: 0.0, jd: VIKING1_LAUNCH_JD, label: 'Ignition & Liftoff · Titan IIIE', shortLabel: 'Launch' },
        { u: LAUNCH_PHASE_END_U, jd: VIKING1_LAUNCH_JD + twoHalfHours, label: 'Spacecraft Separation · Earth Rotation' },
        { u: 0.22, jd: VIKING1_LAUNCH_JD + 0.45, label: 'Escaping Earth Gravity Well' },
        { u: EARTH_MOON_END_U, jd: VIKING1_LAUNCH_JD + 3.5, label: 'Earth–Moon Departure · Mars Transfer Orbit', shortLabel: 'Moon' },
        { u: 0.40, jd: dateToJulianDate(new Date('1975-12-01T00:00:00Z')), label: 'Heliocentric Cruise to Mars' },
        { u: 0.60, jd: dateToJulianDate(new Date('1976-06-19T23:40:00Z')), label: 'Mars Orbit Insertion · Global Survey', shortLabel: 'Mars' },
        { u: 0.66, jd: dateToJulianDate(new Date('1976-07-20T11:53:00Z')), label: 'Viking Lander 1 Touchdown · Chryse Planitia', shortLabel: 'Landing' },
        { u: 0.85, jd: dateToJulianDate(new Date('1978-06-22T12:00:00Z')), label: 'Orbiter High-Res Survey · Olympus Mons', shortLabel: 'Olympus' },
        { u: 1.0, jd: VIKING1_END_JD, label: 'End of Orbiter Mission · 1,400+ Mars Orbits', shortLabel: 'End' },
      ];
    default:
      return [];
  }
}

function computePchipTangents(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  if (n < 2) return [0];
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const hi = Math.max(1e-9, xs[i + 1] - xs[i]);
    h.push(hi);
    d.push((ys[i + 1] - ys[i]) / hi);
  }
  const m = new Array<number>(n).fill(0);
  if (n === 2) {
    m[0] = d[0];
    m[1] = d[0];
    return m;
  }
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] > 0) {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    } else {
      m[i] = 0;
    }
  }
  m[0] = ((2 * h[0] + h[1]) * d[0] - h[0] * d[1]) / (h[0] + h[1]);
  if (m[0] * d[0] <= 0) m[0] = 0;
  else if (Math.abs(m[0]) > 3 * Math.abs(d[0])) m[0] = 3 * d[0];

  m[n - 1] = ((2 * h[n - 2] + h[n - 3]) * d[n - 2] - h[n - 2] * d[n - 3]) / (h[n - 2] + h[n - 3]);
  if (m[n - 1] * d[n - 2] <= 0) m[n - 1] = 0;
  else if (Math.abs(m[n - 1]) > 3 * Math.abs(d[n - 2])) m[n - 1] = 3 * d[n - 2];

  return m;
}

function evalPchipWithDerivative(
  xs: number[],
  ys: number[],
  ms: number[],
  x: number,
): { y: number; dydx: number; segIdx: number; localT: number } {
  const n = xs.length;
  if (x <= xs[0]) return { y: ys[0], dydx: ms[0], segIdx: 0, localT: 0 };
  if (x >= xs[n - 1]) return { y: ys[n - 1], dydx: ms[n - 1], segIdx: n - 2, localT: 1 };

  let i = 0;
  for (let k = 0; k < n - 1; k++) {
    if (x <= xs[k + 1]) {
      i = k;
      break;
    }
  }
  const hi = Math.max(1e-9, xs[i + 1] - xs[i]);
  const t = (x - xs[i]) / hi;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  const y = h00 * ys[i] + h10 * hi * ms[i] + h01 * ys[i + 1] + h11 * hi * ms[i + 1];

  const dh00 = 6 * t2 - 6 * t;
  const dh10 = 3 * t2 - 4 * t + 1;
  const dh01 = -6 * t2 + 6 * t;
  const dh11 = 3 * t2 - 2 * t;
  const dydx =
    (dh00 * ys[i] + dh01 * ys[i + 1]) / hi + dh10 * ms[i] + dh11 * ms[i + 1];

  return { y, dydx, segIdx: i, localT: t };
}

function evalLogPchipJd(
  kfs: ReplayKeyframe[],
  u: number,
): { jd: number; dJdDu: number; segIdx: number; localT: number } {
  const t0 = kfs[0].jd;
  const xs = kfs.map((k) => k.u);
  const ys = kfs.map((k) => Math.log(1 + Math.max(0, k.jd - t0) / LOG_TAU_DAYS));
  const ms = computePchipTangents(xs, ys);
  const { y, dydx, segIdx, localT } = evalPchipWithDerivative(xs, ys, ms, u);
  const jd = t0 + LOG_TAU_DAYS * (Math.exp(y) - 1);
  const dJdDu = LOG_TAU_DAYS * Math.exp(y) * dydx;
  return { jd, dJdDu, segIdx, localT };
}

function getLaunchStageSubtitle(t: number, vehicleName: string): string {
  if (t < 0.25) return `Ignition & Liftoff · ${vehicleName}`;
  if (t < 0.48) return 'Booster Separation · Gravity Turn';
  if (t < 0.72) return 'Core Separation & Fairing Jettison';
  return 'Spacecraft Separation · Escape Burn';
}

export function getActiveLaunchWindow(
  replayProbeId: BodyId,
  progressU: number,
): ActiveRocketLaunchWindow | null {
  const u = Math.max(0, Math.min(1, progressU));
  const endU = replayProbeId === 'parker-solar-probe' ? 0.14 : LAUNCH_PHASE_END_U;
  if (u <= endU) {
    return {
      vehicleProbeId: replayProbeId,
      launchT: u / endU,
      startU: 0,
      endU,
    };
  }
  return null;
}

export function getMissionReplayDurationSec(probeId: BodyId): number {
  return REPLAY_DURATIONS_SEC[probeId] ?? 68;
}

export function getMissionMilestones(probeId: BodyId, endJd: number): MissionMilestone[] {
  return buildRawKeyframes(probeId, endJd)
    .filter((k) => Boolean(k.shortLabel))
    .map((k) => ({
      label: k.label,
      shortLabel: k.shortLabel!,
      jd: k.jd,
      u: k.u,
    }));
}

const NON_FLYBY_MILESTONE_LABELS = new Set([
  'Launch',
  'Moon',
  'Interstellar',
  'Kuiper',
  'Today',
  'Finale',
  'End',
]);

/**
 * Returns the target replay progress `u` when clicking a timeline milestone chip.
 * Flyby milestones step ~2 seconds of replay playback earlier so pressing Play lets the
 * probe approach the target and trigger its associated NASA flyby photograph.
 */
export function getMilestoneSeekProgress(
  probeId: BodyId,
  milestone: MissionMilestone,
  endJd: number,
): number {
  if (
    milestone.u <= 0 ||
    milestone.u >= 1 ||
    NON_FLYBY_MILESTONE_LABELS.has(milestone.shortLabel)
  ) {
    return milestone.u;
  }

  const durationSec = getMissionReplayDurationSec(probeId);
  const leadU = 2.0 / durationSec;
  const photos = getFlybyPhotosForProbe(probeId);
  const matchingPhoto = photos.find((p) => Math.abs(p.triggerJd - milestone.jd) <= 10);
  const anchorJd = matchingPhoto ? matchingPhoto.triggerJd : milestone.jd;
  const anchorU = matchingPhoto
    ? jdToReplayProgress(probeId, matchingPhoto.triggerJd, endJd)
    : milestone.u;

  let minSafeU = 0.001;
  for (const p of photos) {
    if (p.triggerJd < anchorJd - 0.5) {
      const prevPhotoU = jdToReplayProgress(probeId, p.triggerJd, endJd);
      minSafeU = Math.max(minSafeU, prevPhotoU + 0.002);
    }
  }

  return Math.max(minSafeU, anchorU - leadU);
}

export function evaluateMissionReplay(
  probeId: BodyId,
  progressU: number,
  endJd: number,
): MissionReplayFrame {
  const kfs = buildRawKeyframes(probeId, endJd);
  if (kfs.length === 0) {
    return {
      jd: endJd,
      progress: 1,
      phaseLabel: 'Mission Replay',
      effectiveSpeedSecPerSec: 1,
    };
  }

  const u = Math.max(0, Math.min(1, progressU));
  const durationSec = getMissionReplayDurationSec(probeId);

  const { jd, dJdDu, segIdx, localT } = evalLogPchipJd(kfs, u);
  const k0 = kfs[segIdx];
  const k1 = kfs[segIdx + 1] ?? k0;

  let phaseLabel = localT > 0.72 ? k1.label : k0.label;
  const activeLaunch = getActiveLaunchWindow(probeId, u);
  if (activeLaunch) {
    const vehicle =
      probeId === 'new-horizons'
        ? 'Atlas V 551'
        : probeId === 'mariner-10'
          ? 'Atlas–Centaur'
          : probeId === 'parker-solar-probe'
            ? 'Delta IV Heavy'
            : probeId === 'cassini-huygens'
              ? 'Titan IVB'
              : 'Titan IIIE';
    const launchDays = EARTH_DEPARTURE_HOURS / 24;
    const simT = Math.max(0, Math.min(1, (jd - kfs[0].jd) / launchDays));
    phaseLabel = getLaunchStageSubtitle(simT, vehicle);
  }

  return {
    jd,
    progress: u,
    phaseLabel,
    effectiveSpeedSecPerSec: (dJdDu * SECONDS_PER_DAY) / durationSec,
  };
}

export function jdToReplayProgress(probeId: BodyId, jd: number, endJd: number): number {
  const kfs = buildRawKeyframes(probeId, endJd);
  const startJd = kfs[0]?.jd ?? endJd;
  if (jd <= startJd) return 0;
  if (jd >= endJd) return 1;

  let lo = 0;
  let hi = 1;
  for (let iter = 0; iter < 32; iter++) {
    const mid = 0.5 * (lo + hi);
    const frame = evaluateMissionReplay(probeId, mid, endJd);
    if (frame.jd < jd) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}
