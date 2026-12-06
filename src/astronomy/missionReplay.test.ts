import { describe, expect, it } from 'vitest';
import { FLYBY_PHOTOS, getFlybyPhotosForProbe } from './flybyPhotos';
import {
  evaluateMissionReplay,
  getActiveLaunchWindow,
  getMissionMilestones,
  getMissionReplayDurationSec,
  getMissionReplayEndJd,
  jdToReplayProgress,
} from './missionReplay';
import { CASSINI_END_JD } from './spacecraft';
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
  ];

  it('provides strictly monotonic, smoothly accelerating C1 timelines for all 5 probes', () => {
    for (const probe of probes) {
      const expectedEnd = getMissionReplayEndJd(probe, todayJd);
      const dur = getMissionReplayDurationSec(probe);
      expect(dur).toBeGreaterThanOrEqual(65);
      if (probe === 'parker-solar-probe') {
        expect(dur).toBeGreaterThanOrEqual(82);
      }
      if (probe === 'cassini-huygens') {
        expect(expectedEnd).toBe(CASSINI_END_JD);
      }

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

    expect(FLYBY_PHOTOS.length).toBe(17);
    const assetModules = import.meta.glob('../../public/flyby-photos/*.jpg');
    for (const photo of FLYBY_PHOTOS) {
      const key = `../../public/${photo.imagePath}`;
      expect(assetModules).toHaveProperty(key);
    }
  });
});
