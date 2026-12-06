import { describe, expect, it } from 'vitest';
import { DEEP_SPACE_PROBES, INNER_SYSTEM_PROBES } from './catalog';
import { FLYBY_PHOTOS, getFlybyPhotosForProbe } from './flybyPhotos';
import {
  evaluateMissionReplay,
  getActiveLaunchWindow,
  getMilestoneSeekProgress,
  getMissionMilestones,
  getMissionReplayDurationSec,
  getMissionReplayEndJd,
  jdToReplayProgress,
} from './missionReplay';
import { CASSINI_END_JD, MARINER10_END_JD, VIKING1_END_JD } from './spacecraft';
import { dateToJulianDate } from './time';
import type { BodyId } from './types';

describe('Mission Replay Non-Linear PCHIP Timeline', () => {
  const todayJd = dateToJulianDate(new Date('2026-12-06T00:00:00Z'));
  const probes: BodyId[] = [
    'voyager-1',
    'voyager-2',
    'cassini-huygens',
    'new-horizons',
    'parker-solar-probe',
    'mariner-10',
    'viking-1',
  ];

  it('provides strictly monotonic, smoothly accelerating C1 timelines for all 7 probes', () => {
    for (const probe of probes) {
      const expectedEnd = getMissionReplayEndJd(probe, todayJd);
      const dur = getMissionReplayDurationSec(probe);
      expect(dur).toBeGreaterThanOrEqual(64);
      if (probe === 'parker-solar-probe') {
        expect(dur).toBeGreaterThanOrEqual(82);
      }
      if (probe === 'cassini-huygens') expect(expectedEnd).toBe(CASSINI_END_JD);
      if (probe === 'mariner-10') expect(expectedEnd).toBe(MARINER10_END_JD);
      if (probe === 'viking-1') expect(expectedEnd).toBe(VIKING1_END_JD);

      let prevJd = -Infinity;
      for (let i = 0; i <= 80; i++) {
        const u = i / 80;
        const frame = evaluateMissionReplay(probe, u, expectedEnd);
        expect(frame.jd).toBeGreaterThan(prevJd);
        prevJd = frame.jd;
      }

      const endFrame = evaluateMissionReplay(probe, 1, expectedEnd);
      expect(Math.abs(endFrame.jd - expectedEnd)).toBeLessThan(1e-6);

      // Verify C1 continuity on every probe including Voyager 1 & Cassini
      for (let i = 20; i < 190; i++) {
        const f0 = evaluateMissionReplay(probe, i / 200, expectedEnd);
        const f1 = evaluateMissionReplay(probe, (i + 1) / 200, expectedEnd);
        const ratio =
          Math.max(f0.effectiveSpeedSecPerSec, f1.effectiveSpeedSecPerSec) /
          Math.max(1, Math.min(f0.effectiveSpeedSecPerSec, f1.effectiveSpeedSecPerSec));
        expect(ratio).toBeLessThan(1.85);
      }

      const testFrame = evaluateMissionReplay(probe, 0.45, expectedEnd);
      const uBack = jdToReplayProgress(probe, testFrame.jd, expectedEnd);
      expect(Math.abs(uBack - 0.45)).toBeLessThan(0.002);

      expect(getMissionMilestones(probe, expectedEnd).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('uses unified single-launch windows keeping focus locked on the chosen probe', () => {
    const v1Start = getActiveLaunchWindow('voyager-1', 0.05);
    expect(v1Start?.vehicleProbeId).toBe('voyager-1');
    expect(getActiveLaunchWindow('voyager-1', 0.25)).toBeNull();
  });

  it('registers exact NASA flyby photos for each probe with matching public assets', () => {
    expect(getFlybyPhotosForProbe('voyager-1').map((p) => p.targetName)).toEqual([
      'Jupiter',
      'Saturn',
      'Earth · 40.5 AU',
    ]);
    expect(getFlybyPhotosForProbe('voyager-2').map((p) => p.targetName)).toEqual([
      'Jupiter',
      'Saturn',
      'Uranus',
      'Neptune',
    ]);
    expect(getFlybyPhotosForProbe('new-horizons').map((p) => p.targetName)).toEqual([
      'Jupiter',
      'Pluto',
    ]);
    expect(getFlybyPhotosForProbe('parker-solar-probe').map((p) => p.targetName)).toEqual([
      'Mercury',
      'Venus',
      'Sun',
    ]);
    expect(getFlybyPhotosForProbe('cassini-huygens').map((p) => p.targetName)).toEqual([
      'Jupiter',
      'Saturn',
      'Titan',
      'Enceladus',
      'Saturn & Earth',
    ]);
    expect(getFlybyPhotosForProbe('mariner-10').map((p) => p.targetName)).toEqual([
      'Earth & Moon',
      'Venus',
      'Mercury',
      'Mercury (South)',
    ]);
    expect(getFlybyPhotosForProbe('viking-1').map((p) => p.targetName)).toEqual([
      'Mars',
      'Chryse Planitia',
      'Olympus Mons',
    ]);

    expect(INNER_SYSTEM_PROBES.map((p) => p.id)).toEqual([
      'parker-solar-probe',
      'mariner-10',
      'viking-1',
    ]);
    expect(DEEP_SPACE_PROBES.map((p) => p.id)).toEqual([
      'voyager-1',
      'voyager-2',
      'new-horizons',
      'cassini-huygens',
    ]);

    expect(FLYBY_PHOTOS.length).toBe(24);
    const assetModules = import.meta.glob('../../public/flyby-photos/*.jpg');
    for (const photo of FLYBY_PHOTOS) {
      const key = `../../public/${photo.imagePath}`;
      expect(assetModules).toHaveProperty(key);
    }

    const audioModules = import.meta.glob('../../public/audio/*.m4a');
    expect(audioModules).toHaveProperty('../../public/audio/nikon-slr-shutter.m4a');
  });

  it('seeks flyby timeline timestamps 2 seconds before the photo trigger without re-triggering earlier photos', () => {
    const v1End = getMissionReplayEndJd('voyager-1', todayJd);
    const v1Milestones = getMissionMilestones('voyager-1', v1End);
    const v1Dur = getMissionReplayDurationSec('voyager-1');
    const v1Photos = getFlybyPhotosForProbe('voyager-1');

    const launchM = v1Milestones.find((m) => m.shortLabel === 'Launch')!;
    const todayM = v1Milestones.find((m) => m.shortLabel === 'Today')!;
    const moonM = v1Milestones.find((m) => m.shortLabel === 'Moon')!;
    expect(getMilestoneSeekProgress('voyager-1', launchM, v1End)).toBe(launchM.u);
    expect(getMilestoneSeekProgress('voyager-1', todayM, v1End)).toBe(todayM.u);
    expect(getMilestoneSeekProgress('voyager-1', moonM, v1End)).toBe(moonM.u);

    const saturnM = v1Milestones.find((m) => m.shortLabel === 'Saturn')!;
    const saturnSeekU = getMilestoneSeekProgress('voyager-1', saturnM, v1End);
    const saturnPhoto = v1Photos.find((p) => p.id === 'v1-saturn')!;
    expect(saturnM.u - saturnSeekU).toBeCloseTo(2 / v1Dur, 5);
    expect(evaluateMissionReplay('voyager-1', saturnSeekU, v1End).jd).toBeLessThan(
      saturnPhoto.triggerJd,
    );

    const pbdM = v1Milestones.find((m) => m.shortLabel === 'Blue Dot')!;
    const pbdSeekU = getMilestoneSeekProgress('voyager-1', pbdM, v1End);
    const pbdPhoto = v1Photos.find((p) => p.id === 'v1-pale-blue-dot')!;
    expect(pbdM.u - pbdSeekU).toBeCloseTo(2 / v1Dur, 5);
    expect(evaluateMissionReplay('voyager-1', pbdSeekU, v1End).jd).toBeLessThan(
      pbdPhoto.triggerJd,
    );

    // Cassini Titan milestone steps back safely without re-crossing earlier cassini-saturn photo
    const casEnd = getMissionReplayEndJd('cassini-huygens', todayJd);
    const casMilestones = getMissionMilestones('cassini-huygens', casEnd);
    const casPhotos = getFlybyPhotosForProbe('cassini-huygens');
    const titanM = casMilestones.find((m) => m.shortLabel === 'Titan')!;
    const titanSeekU = getMilestoneSeekProgress('cassini-huygens', titanM, casEnd);
    const casSaturnPhoto = casPhotos.find((p) => p.id === 'cassini-saturn')!;
    const casTitanPhoto = casPhotos.find((p) => p.id === 'cassini-titan')!;
    const seekJd = evaluateMissionReplay('cassini-huygens', titanSeekU, casEnd).jd;
    expect(seekJd).toBeGreaterThan(casSaturnPhoto.triggerJd);
    expect(seekJd).toBeLessThan(casTitanPhoto.triggerJd);
  });
});
