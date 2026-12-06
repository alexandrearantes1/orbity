import { describe, expect, it } from 'vitest';
import { AU_KM, C_KM_S } from './constants';
import { evaluateSystem, getBodyPositionKm } from './ephemeris';
import {
  evaluateMissionReplay,
  getMissionReplayDurationSec,
  getMissionReplayEndJd,
} from './missionReplay';
import {
  CASSINI_EGA_JD,
  CASSINI_END_JD,
  CASSINI_JGA_JD,
  CASSINI_LAUNCH_JD,
  CASSINI_SOI_JD,
  CASSINI_V1_JD,
  CASSINI_V2_JD,
  DEPLOY_LAUNCH_T,
  EARTH_DEPARTURE_HOURS,
  EARTH_HANDOFF_DIST_KM,
  evalLaunchAscentVecKm,
  getEarthSurfaceNormalThreeYUp,
  getSpacecraftDeployJd,
  getSpacecraftLaunchJd,
  getSpacecraftLaunchPadCoords,
  getSpacecraftPositionKm,
  MARINER10_END_JD,
  MARINER10_M1_JD,
  MARINER10_M2_JD,
  MARINER10_M3_JD,
  MARINER10_VENUS_JD,
  sampleSpacecraftTrajectoryKm,
  VIKING1_END_JD,
  VIKING1_MOI_JD,
} from './spacecraft';
import { dateToJulianDate } from './time';

describe('Deep Space Probes (Voyagers, New Horizons, Parker Solar Probe)', () => {
  it('places Voyager 1, Voyager 2, and New Horizons at accurate 2026 interstellar/Kuiper positions', () => {
    const jd = dateToJulianDate(new Date('2026-12-06T09:00:00Z'));
    const snap = evaluateSystem(jd);

    const v1 = snap.bodies['voyager-1'];
    const v1Au = v1.distanceToSunKm / AU_KM;
    expect(v1Au).toBeGreaterThan(172.5);
    expect(v1Au).toBeLessThan(174.0);
    expect(v1.positionKm.y).toBeGreaterThan(80 * AU_KM); // +35.6° north of ecliptic
    expect(v1.speedKmS).toBeGreaterThan(16.5);
    expect(v1.speedKmS).toBeLessThan(17.3);
    expect(v1.distanceToSunKm / C_KM_S / 3600).toBeGreaterThan(23.9);

    const v2 = snap.bodies['voyager-2'];
    const v2Au = v2.distanceToSunKm / AU_KM;
    expect(v2Au).toBeGreaterThan(144.5);
    expect(v2Au).toBeLessThan(146.0);
    expect(v2.positionKm.y).toBeLessThan(-60 * AU_KM); // -33.5° south of ecliptic
    expect(v2.speedKmS).toBeGreaterThan(14.8);
    expect(v2.speedKmS).toBeLessThan(15.7);

    const nh = snap.bodies['new-horizons'];
    const nhAu = nh.distanceToSunKm / AU_KM;
    expect(nhAu).toBeGreaterThan(66.0);
    expect(nhAu).toBeLessThan(67.5);
    expect(nh.speedKmS).toBeGreaterThan(13.1);
    expect(nh.speedKmS).toBeLessThan(14.0);
  });

  it('brings New Horizons within ~20,000 km of Pluto on 2015-07-14T11:49:00Z', () => {
    const flybyJd = dateToJulianDate(new Date('2015-07-14T11:49:00Z'));
    const snap = evaluateSystem(flybyJd);
    const nh = snap.bodies['new-horizons'].positionKm;
    const pluto = snap.bodies['pluto'].positionKm;
    const distKm = Math.hypot(nh.x - pluto.x, nh.y - pluto.y, nh.z - pluto.z);
    expect(distKm).toBeLessThan(25_000);
  });

  it('samples continuous trajectory from launch to current date ending at live position', () => {
    const jd = dateToJulianDate(new Date('2026-12-06T09:00:00Z'));
    const snap = evaluateSystem(jd);
    const pts = sampleSpacecraftTrajectoryKm('voyager-1', jd, (id, t) =>
      getBodyPositionKm(id, t),
    );
    expect(pts.length).toBeGreaterThan(50);
    const last = pts[pts.length - 1];
    const v1Pos = snap.bodies['voyager-1'].positionKm;
    expect(Math.hypot(last.x - v1Pos.x, last.y - v1Pos.y, last.z - v1Pos.z)).toBeLessThan(
      1e-3,
    );
  });

  it('dives Parker Solar Probe to ~6.8M km from Sun center at ~192 km/s on 2024-12-24 perihelion', () => {
    const p22Jd = dateToJulianDate(new Date('2024-12-24T11:53:00Z'));
    const snap = evaluateSystem(p22Jd);
    const psp = snap.bodies['parker-solar-probe'];
    expect(psp.distanceToSunKm).toBeGreaterThan(6_500_000);
    expect(psp.distanceToSunKm).toBeLessThan(7_200_000);
    expect(psp.speedKmS).toBeGreaterThan(185);
    expect(psp.speedKmS).toBeLessThan(196);

    const todayJd = dateToJulianDate(new Date('2026-12-06T09:00:00Z'));
    const todaySnap = evaluateSystem(todayJd);
    const pspToday = todaySnap.bodies['parker-solar-probe'];
    expect(pspToday.distanceToSunKm).toBeGreaterThan(6_500_000);
    expect(pspToday.distanceToSunKm).toBeLessThan(115_000_000);

    const pts = sampleSpacecraftTrajectoryKm('parker-solar-probe', todayJd, (id, t) =>
      getBodyPositionKm(id, t),
    );
    expect(pts.length).toBeGreaterThan(80);
    expect(pts.length).toBeLessThan(720);
    const first = pts[0];
    const last = pts[pts.length - 1];
    expect(
      Math.hypot(
        last.x - pspToday.positionKm.x,
        last.y - pspToday.positionKm.y,
        last.z - pspToday.positionKm.z,
      ),
    ).toBeLessThan(1e-3);

    // Parker rolling window spans ~2 orbits (~176 days), NOT all the way back to 2018 launch
    const p22Pts = sampleSpacecraftTrajectoryKm('parker-solar-probe', p22Jd, (id, t) =>
      getBodyPositionKm(id, t),
    );
    const launchEarth = getBodyPositionKm('earth', dateToJulianDate(new Date('2018-08-12T07:31:00Z')));
    const firstDistTo2018Earth = Math.hypot(
      first.x - launchEarth.x,
      first.y - launchEarth.y,
      first.z - launchEarth.z,
    );
    expect(firstDistTo2018Earth).toBeGreaterThan(5_000_000);
    expect(p22Pts.length).toBeGreaterThan(80);
  });

  it('points the Parker rocket retrograde (toward where Earth is coming from) at ascent end', () => {
    const id = 'parker-solar-probe';
    const launchJd = getSpacecraftLaunchJd(id)!;
    const g = (p: Parameters<typeof getBodyPositionKm>[0], t: number) => getBodyPositionKm(p, t);
    const end = evalLaunchAscentVecKm(id, 0.74, launchJd, g);
    const e0 = g('earth', launchJd);
    const e1 = g('earth', launchJd + 0.1);
    const v = { x: e1.x - e0.x, y: e1.y - e0.y, z: e1.z - e0.z };
    const vm = Math.hypot(v.x, v.y, v.z);
    const dotVel = (end.flightAxis.x * v.x + end.flightAxis.y * v.y + end.flightAxis.z * v.z) / vm;
    expect(dotVel).toBeLessThan(-0.9);
    const dotDepart =
      end.flightAxis.x * end.departDir.x +
      end.flightAxis.y * end.departDir.y +
      end.flightAxis.z * end.departDir.z;
    expect(dotDepart).toBeGreaterThan(0.98);
  });

  it('dives Parker Solar Probe monotonically inbound across VGA 1 to P1 without bouncing outward', () => {
    const vga1Jd = dateToJulianDate(new Date('2018-10-03T08:44:00Z'));
    let prevR = Infinity;
    for (let d = -15; d <= 30; d += 3) {
      const p = getSpacecraftPositionKm('parker-solar-probe', vga1Jd + d, (id, t) =>
        getBodyPositionKm(id, t),
      );
      const rAu = Math.hypot(p.x, p.y, p.z) / AU_KM;
      expect(rAu).toBeLessThan(prevR);
      prevR = rAu;
    }

    // Reaches real first perihelion (~0.166 AU) around 2018-11-06
    const p1Jd = dateToJulianDate(new Date('2018-11-06T03:28:00Z'));
    const p1Pos = getSpacecraftPositionKm('parker-solar-probe', p1Jd, (id, t) =>
      getBodyPositionKm(id, t),
    );
    const p1Au = Math.hypot(p1Pos.x, p1Pos.y, p1Pos.z) / AU_KM;
    expect(p1Au).toBeGreaterThan(0.155);
    expect(p1Au).toBeLessThan(0.185);
  });

  it('shows crisp gravity-assist bend on Voyager 1 at Saturn without stretching decades outward', () => {
    const preSatJd = dateToJulianDate(new Date('1980-08-01T00:00:00Z'));
    const satJd = dateToJulianDate(new Date('1980-11-12T23:46:00Z'));
    const postSatJd = dateToJulianDate(new Date('1981-04-15T00:00:00Z'));
    const cruiseJd = dateToJulianDate(new Date('1983-01-01T00:00:00Z'));

    const pPre = getBodyPositionKm('voyager-1', preSatJd);
    const pSat = getBodyPositionKm('voyager-1', satJd);
    const pPost = getBodyPositionKm('voyager-1', postSatJd);
    const pCruise = getBodyPositionKm('voyager-1', cruiseJd);

    const vIn = { x: pSat.x - pPre.x, y: pSat.y - pPre.y, z: pSat.z - pPre.z };
    const vOut = { x: pCruise.x - pPost.x, y: pCruise.y - pPost.y, z: pCruise.z - pPost.z };
    const dot =
      (vIn.x * vOut.x + vIn.y * vOut.y + vIn.z * vOut.z) /
      (Math.hypot(vIn.x, vIn.y, vIn.z) * Math.hypot(vOut.x, vOut.y, vOut.z));
    // Saturn deflected Voyager 1 strongly northward out of the ecliptic
    expect(dot).toBeLessThan(0.85);
    expect(pCruise.y).toBeGreaterThan(pSat.y + 150_000_000);
  });

  it('departs continuously from live Earth (~29,000 km at 2.5h handoff) and tracks Cape Canaveral site', () => {
    const v1LaunchJd = getSpacecraftLaunchJd('voyager-1')!;
    const handoffJd = v1LaunchJd + 2.5 / 24;
    const snapHandoff = evaluateSystem(handoffJd);
    expect(snapHandoff.bodies['voyager-1'].distanceToEarthKm).toBeGreaterThan(27_000);
    expect(snapHandoff.bodies['voyager-1'].distanceToEarthKm).toBeLessThan(31_000);
    expect(EARTH_HANDOFF_DIST_KM).toBe(29_000);

    const dayOneSnap = evaluateSystem(v1LaunchJd + 1.0);
    expect(dayOneSnap.bodies['voyager-1'].distanceToEarthKm).toBeGreaterThan(700_000);
    expect(dayOneSnap.bodies['voyager-1'].distanceToEarthKm).toBeLessThan(1_100_000);

    const pad = getSpacecraftLaunchPadCoords('voyager-1');
    expect(pad.latDeg).toBeCloseTo(28.583, 2);
    expect(pad.lonDeg).toBeCloseTo(-80.583, 2);
    const n1 = getEarthSurfaceNormalThreeYUp(pad.latDeg, pad.lonDeg, 0);
    const n2 = getEarthSurfaceNormalThreeYUp(pad.latDeg, pad.lonDeg, Math.PI * 0.5);
    expect(Math.hypot(n1.x, n1.y, n1.z)).toBeCloseTo(1, 6);
    expect(Math.hypot(n2.x, n2.y, n2.z)).toBeCloseTo(1, 6);
    expect(Math.hypot(n2.x - n1.x, n2.y - n1.y, n2.z - n1.z)).toBeGreaterThan(0.5);
  });

  it('launches strictly 90 deg perpendicular at tau=0, immediately turns into trajectory, and starts line at deploy', () => {
    const probes = [
      'voyager-1',
      'voyager-2',
      'cassini-huygens',
      'new-horizons',
      'parker-solar-probe',
      'mariner-10',
      'viking-1',
    ] as const;
    for (const id of probes) {
      const launchJd = getSpacecraftLaunchJd(id)!;
      const deployJd = getSpacecraftDeployJd(id)!;
      expect(deployJd).toBeCloseTo(launchJd + (DEPLOY_LAUNCH_T * EARTH_DEPARTURE_HOURS) / 24, 9);

      // Strictly 90 deg perpendicular to Earth surface at tau=0
      const a0 = evalLaunchAscentVecKm(id, 0, launchJd, (pId, t) => getBodyPositionKm(pId, t));
      const r0 = Math.hypot(a0.offsetKm.x, a0.offsetKm.y, a0.offsetKm.z);
      const dotAxis0 =
        a0.flightAxis.x * a0.padNormal.x +
        a0.flightAxis.y * a0.padNormal.y +
        a0.flightAxis.z * a0.padNormal.z;
      const dotPos0 =
        (a0.offsetKm.x * a0.padNormal.x +
          a0.offsetKm.y * a0.padNormal.y +
          a0.offsetKm.z * a0.padNormal.z) /
        r0;
      expect(r0).toBeGreaterThanOrEqual(6_380);
      expect(dotAxis0).toBeGreaterThan(0.999);
      expect(dotPos0).toBeGreaterThan(0.999);

      // Right after liftoff (tau=0.25), rocket is already pitching toward its departure trajectory
      const aTurn = evalLaunchAscentVecKm(id, 0.25, launchJd, (pId, t) =>
        getBodyPositionKm(pId, t),
      );
      const dotTurn =
        aTurn.flightAxis.x * aTurn.padNormal.x +
        aTurn.flightAxis.y * aTurn.padNormal.y +
        aTurn.flightAxis.z * aTurn.padNormal.z;
      expect(dotTurn).toBeLessThan(0.995);

      // Strictly increasing altitude across entire launch ascent & single monotonic turn (<10 deg/step, zero second turn)
      const e1 = a0.padNormal;
      const dotPD = e1.x * a0.departDir.x + e1.y * a0.departDir.y + e1.z * a0.departDir.z;
      const e2Raw = {
        x: a0.departDir.x - dotPD * e1.x,
        y: a0.departDir.y - dotPD * e1.y,
        z: a0.departDir.z - dotPD * e1.z,
      };
      const e2Mag = Math.hypot(e2Raw.x, e2Raw.y, e2Raw.z);
      const e2 =
        e2Mag > 1e-6
          ? { x: e2Raw.x / e2Mag, y: e2Raw.y / e2Mag, z: e2Raw.z / e2Mag }
          : { x: e1.z, y: 0, z: -e1.x };

      let prevR = r0;
      let prevPsi = Math.atan2(
        a0.flightAxis.x * e2.x + a0.flightAxis.y * e2.y + a0.flightAxis.z * e2.z,
        a0.flightAxis.x * e1.x + a0.flightAxis.y * e1.y + a0.flightAxis.z * e1.z,
      );
      expect(Math.abs(prevPsi)).toBeLessThan(1e-4);

      const offsets = [a0.offsetKm];
      for (let i = 1; i <= 40; i++) {
        const ai = evalLaunchAscentVecKm(id, i / 40, launchJd, (pId, t) =>
          getBodyPositionKm(pId, t),
        );
        const ri = Math.hypot(ai.offsetKm.x, ai.offsetKm.y, ai.offsetKm.z);
        expect(ri).toBeGreaterThan(prevR);
        prevR = ri;
        offsets.push(ai.offsetKm);

        const psi = Math.atan2(
          ai.flightAxis.x * e2.x + ai.flightAxis.y * e2.y + ai.flightAxis.z * e2.z,
          ai.flightAxis.x * e1.x + ai.flightAxis.y * e1.y + ai.flightAxis.z * e1.z,
        );
        expect(psi - prevPsi).toBeGreaterThanOrEqual(-1e-5);
        prevPsi = psi;
      }

      // Aligned strictly with departDir by deployment (tau = 0.74)
      const aDeploy = evalLaunchAscentVecKm(id, 0.74, launchJd, (pId, t) =>
        getBodyPositionKm(pId, t),
      );
      const deployDot =
        aDeploy.flightAxis.x * aDeploy.departDir.x +
        aDeploy.flightAxis.y * aDeploy.departDir.y +
        aDeploy.flightAxis.z * aDeploy.departDir.z;
      expect(deployDot).toBeGreaterThan(0.9999);

      for (let i = 1; i < offsets.length - 1; i++) {
        const v1 = {
          x: offsets[i].x - offsets[i - 1].x,
          y: offsets[i].y - offsets[i - 1].y,
          z: offsets[i].z - offsets[i - 1].z,
        };
        const v2 = {
          x: offsets[i + 1].x - offsets[i].x,
          y: offsets[i + 1].y - offsets[i].y,
          z: offsets[i + 1].z - offsets[i].z,
        };
        const dot =
          (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) /
          (Math.hypot(v1.x, v1.y, v1.z) * Math.hypot(v2.x, v2.y, v2.z));
        const bendDeg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
        expect(bendDeg).toBeLessThan(10);
      }

      // Smooth early heliocentric departure (no sharp S-curve reversal in the first 30 days after deploy)
      const heliocentricPts = Array.from({ length: 16 }, (_, k) =>
        getSpacecraftPositionKm(id, deployJd + k * 2, (pId, t) => getBodyPositionKm(pId, t)),
      );
      for (let i = 1; i < heliocentricPts.length - 1; i++) {
        const v1 = {
          x: heliocentricPts[i].x - heliocentricPts[i - 1].x,
          y: heliocentricPts[i].y - heliocentricPts[i - 1].y,
          z: heliocentricPts[i].z - heliocentricPts[i - 1].z,
        };
        const v2 = {
          x: heliocentricPts[i + 1].x - heliocentricPts[i].x,
          y: heliocentricPts[i + 1].y - heliocentricPts[i].y,
          z: heliocentricPts[i + 1].z - heliocentricPts[i].z,
        };
        const dot =
          (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) /
          (Math.hypot(v1.x, v1.y, v1.z) * Math.hypot(v2.x, v2.y, v2.z));
        const bendDeg = (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
        expect(bendDeg).toBeLessThan(15);
      }

      // Trajectory line is empty before deployJd and starts at deployJd ending at live position
      const preDeployPts = sampleSpacecraftTrajectoryKm(id, deployJd - 0.002, (pId, t) =>
        getBodyPositionKm(pId, t),
      );
      expect(preDeployPts).toEqual([]);

      const postDeployJd = deployJd + 0.02;
      const postPts = sampleSpacecraftTrajectoryKm(id, postDeployJd, (pId, t) =>
        getBodyPositionKm(pId, t),
      );
      const expectedStart = evaluateSystem(deployJd).bodies[id].positionKm;
      const expectedEnd = evaluateSystem(postDeployJd).bodies[id].positionKm;
      expect(postPts.length).toBeGreaterThanOrEqual(2);
      expect(
        Math.hypot(
          postPts[0].x - expectedStart.x,
          postPts[0].y - expectedStart.y,
          postPts[0].z - expectedStart.z,
        ),
      ).toBeLessThan(1e-3);
      const last = postPts[postPts.length - 1];
      expect(
        Math.hypot(
          last.x - expectedEnd.x,
          last.y - expectedEnd.y,
          last.z - expectedEnd.z,
        ),
      ).toBeLessThan(1e-3);
    }
  });

  it('routes Cassini–Huygens across VVEJGA waypoints into a shrinking Saturn tour & 2017 Grand Finale', () => {
    const g = (pId: Parameters<typeof getBodyPositionKm>[0], t: number) =>
      getBodyPositionKm(pId, t);

    // Exact flyby alignment along VVEJGA milestones
    const distBetween = (jd: number, body: Parameters<typeof getBodyPositionKm>[0]) => {
      const p = getSpacecraftPositionKm('cassini-huygens', jd, g);
      const b = g(body, jd);
      return Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
    };

    expect(distBetween(CASSINI_V1_JD, 'venus')).toBeLessThan(5_000);
    expect(distBetween(CASSINI_V2_JD, 'venus')).toBeLessThan(5_000);
    expect(distBetween(CASSINI_EGA_JD, 'earth')).toBeLessThan(5_000);
    expect(distBetween(CASSINI_JGA_JD, 'jupiter')).toBeLessThan(20_000);

    // Check heliocentric VVEJGA bounds (never plunges near Sun; reaches ~1.5 AU excursion between V1 & V2)
    let minR = Infinity;
    let maxV1V2R = 0;
    for (let t = CASSINI_LAUNCH_JD + 1; t <= CASSINI_SOI_JD; t += 10) {
      const p = getSpacecraftPositionKm('cassini-huygens', t, g);
      const rAu = Math.hypot(p.x, p.y, p.z) / AU_KM;
      if (rAu < minR) minR = rAu;
      if (t >= CASSINI_V1_JD && t <= CASSINI_V2_JD && rAu > maxV1V2R) {
        maxV1V2R = rAu;
      }
    }
    expect(minR).toBeGreaterThanOrEqual(0.65);
    expect(maxV1V2R).toBeGreaterThan(1.4);

    // Continuous C0 join across Saturn SOI (2004-07-01)
    const preSoi = getSpacecraftPositionKm('cassini-huygens', CASSINI_SOI_JD - 0.01, g);
    const postSoi = getSpacecraftPositionKm('cassini-huygens', CASSINI_SOI_JD + 0.01, g);
    expect(
      Math.hypot(postSoi.x - preSoi.x, postSoi.y - preSoi.y, postSoi.z - preSoi.z),
    ).toBeLessThan(50_000);

    // Orbit captures near Saturn (~1M km) and plunges to ~61k km on Grand Finale (2017-09-15)
    expect(distBetween(CASSINI_SOI_JD, 'saturn')).toBeGreaterThan(800_000);
    expect(distBetween(CASSINI_SOI_JD, 'saturn')).toBeLessThan(1_200_000);
    expect(distBetween(CASSINI_END_JD, 'saturn')).toBeLessThan(70_000);

    const pts = sampleSpacecraftTrajectoryKm('cassini-huygens', CASSINI_END_JD, g);
    expect(pts.length).toBeGreaterThan(300);
    expect(pts.length).toBeLessThan(720);
    const last = pts[pts.length - 1];
    const finalePos = getSpacecraftPositionKm('cassini-huygens', CASSINI_END_JD, g);
    expect(
      Math.hypot(last.x - finalePos.x, last.y - finalePos.y, last.z - finalePos.z),
    ).toBeLessThan(1e-3);
  });

  it('places Voyager 1 near ~40.5 AU at the Feb 14, 1990 Pale Blue Dot moment', () => {
    const pbdJd = dateToJulianDate(new Date('1990-02-14T04:48:00Z'));
    const snap = evaluateSystem(pbdJd);
    const v1Au = snap.bodies['voyager-1'].distanceToSunKm / AU_KM;
    expect(v1Au).toBeGreaterThan(35);
    expect(v1Au).toBeLessThan(46);
  });

  it('audits all 7 probes for smooth monotonic post-takeoff acceleration without speed dips', () => {
    const todayJd = dateToJulianDate(new Date('2026-12-06T00:00:00Z'));
    const probes = [
      'voyager-1',
      'voyager-2',
      'cassini-huygens',
      'new-horizons',
      'parker-solar-probe',
      'mariner-10',
      'viking-1',
    ] as const;

    for (const probe of probes) {
      const endJd = getMissionReplayEndJd(probe, todayJd);
      const dur = getMissionReplayDurationSec(probe);
      let prevRel: { x: number; y: number; z: number } | null = null;
      let prevV = 0;

      for (let i = 1; i <= 29; i++) {
        const u = i / 100;
        const frame = evaluateMissionReplay(probe, u, endJd);
        const p = getBodyPositionKm(probe, frame.jd);
        const e = getBodyPositionKm('earth', frame.jd);
        const rel = { x: p.x - e.x, y: p.y - e.y, z: p.z - e.z };
        if (prevRel) {
          const v =
            Math.hypot(rel.x - prevRel.x, rel.y - prevRel.y, rel.z - prevRel.z) /
            (0.01 * dur);
          if (i >= 5 && prevV > 0) {
            expect(v).toBeGreaterThanOrEqual(prevV * 0.98);
          }
          prevV = v;
        }
        prevRel = rel;
      }
    }
  });

  it('guides Mariner 10 past Venus and three resonant Mercury encounters (1974-1975)', () => {
    const g = (pId: Parameters<typeof getBodyPositionKm>[0], t: number) =>
      getBodyPositionKm(pId, t);
    const distTo = (jd: number, body: Parameters<typeof getBodyPositionKm>[0]) => {
      const p = getSpacecraftPositionKm('mariner-10', jd, g);
      const b = g(body, jd);
      return Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
    };

    expect(distTo(MARINER10_VENUS_JD, 'venus')).toBeLessThan(8_000);
    expect(distTo(MARINER10_M1_JD, 'mercury')).toBeLessThan(8_000);
    expect(distTo(MARINER10_M2_JD, 'mercury')).toBeLessThan(12_000);
    expect(distTo(MARINER10_M3_JD, 'mercury')).toBeLessThan(12_000);

    const pts = sampleSpacecraftTrajectoryKm('mariner-10', MARINER10_END_JD, g);
    expect(pts.length).toBeGreaterThan(200);
    expect(pts.length).toBeLessThan(720);
    const endPos = getSpacecraftPositionKm('mariner-10', MARINER10_END_JD, g);
    const last = pts[pts.length - 1];
    expect(Math.hypot(last.x - endPos.x, last.y - endPos.y, last.z - endPos.z)).toBeLessThan(
      1e-3,
    );
  });

  it('guides Viking 1 continuously from 1975 launch into inclined Mars orbit (1976-1980)', () => {
    const g = (pId: Parameters<typeof getBodyPositionKm>[0], t: number) =>
      getBodyPositionKm(pId, t);
    const preMoi = getSpacecraftPositionKm('viking-1', VIKING1_MOI_JD - 0.001, g);
    const marsPre = g('mars', VIKING1_MOI_JD - 0.001);
    const postMoi = getSpacecraftPositionKm('viking-1', VIKING1_MOI_JD + 0.001, g);
    const marsPost = g('mars', VIKING1_MOI_JD + 0.001);
    expect(
      Math.hypot(
        postMoi.x - marsPost.x - (preMoi.x - marsPre.x),
        postMoi.y - marsPost.y - (preMoi.y - marsPre.y),
        postMoi.z - marsPost.z - (preMoi.z - marsPre.z),
      ),
    ).toBeLessThan(1_000);

    for (const checkJd of [VIKING1_MOI_JD, VIKING1_MOI_JD + 400, VIKING1_END_JD]) {
      const p = getSpacecraftPositionKm('viking-1', checkJd, g);
      const m = g('mars', checkJd);
      const distKm = Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z);
      expect(distKm).toBeGreaterThan(4_500);
      expect(distKm).toBeLessThan(40_000);
    }

    const pts = sampleSpacecraftTrajectoryKm('viking-1', VIKING1_END_JD, g);
    expect(pts.length).toBeGreaterThan(300);
    expect(pts.length).toBeLessThan(720);
    const last = pts[pts.length - 1];
    const endPos = getSpacecraftPositionKm('viking-1', VIKING1_END_JD, g);
    expect(Math.hypot(last.x - endPos.x, last.y - endPos.y, last.z - endPos.z)).toBeLessThan(
      1e-3,
    );
  });
});
