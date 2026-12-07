import { describe, expect, it } from 'vitest';
import { CELESTIAL_BODIES } from '../astronomy/catalog';
import { KM_TO_UNIT } from '../astronomy/constants';
import { evaluateSystem } from '../astronomy/ephemeris';
import { dateToJulianDate } from '../astronomy/time';
import { OrbitLinesManager } from './OrbitLines';

describe('OrbitLinesManager fixed-rail and live head/tail tracking', () => {
  it('locks both the bright trailing tip and dim forward start to Earth live position', () => {
    const manager = new OrbitLinesManager();
    const startJd = dateToJulianDate(new Date('2026-12-06T09:00:00Z'));

    for (const deltaHours of [0, 1, 6, 18, 36, 72]) {
      const jd = startJd + deltaHours / 24;
      const snap = evaluateSystem(jd);
      const earthKm = snap.bodies['earth'].positionKm;

      manager.update(jd, earthKm, snap, 'earth', 'earth', () => 1);
      const data = manager.getTrackDebugData('earth');
      expect(data).not.toBeNull();
      const { positions, drawCount } = data!;
      expect(drawCount).toBeGreaterThan(500);

      // Tail index 0 (forward line exiting Earth) must be 0.00 km from Earth
      expect(Math.hypot(positions[0], positions[1], positions[2])).toBeLessThan(1e-6);

      // Head last index (bright trailing tip entering Earth) must be 0.00 km from Earth
      const last = (drawCount - 1) * 3;
      expect(
        Math.hypot(positions[last], positions[last + 1], positions[last + 2]),
      ).toBeLessThan(1e-6);
    }

    manager.dispose();
  });

  it('keeps interior quantized orbital rail vertices motionless as time advances', () => {
    const manager = new OrbitLinesManager();
    const jd0 = dateToJulianDate(new Date('2026-12-06T09:00:00Z'));
    const snap0 = evaluateSystem(jd0);
    manager.update(jd0, { x: 0, y: 0, z: 0 }, snap0, 'solar-system', null, () => 1);
    const data0 = manager.getTrackDebugData('earth')!;
    // Pick an interior vertex well inside the fixed rail (index 120)
    const sampleIdx = 120 * 3;
    const x0 = data0.positions[sampleIdx];
    const y0 = data0.positions[sampleIdx + 1];
    const z0 = data0.positions[sampleIdx + 2];

    // Advance by 6 hours (< 1 gridStep of ~0.71 days): vertex 120 shifts index by 0!
    const jd1 = jd0 + 6 / 24;
    const snap1 = evaluateSystem(jd1);
    manager.update(jd1, { x: 0, y: 0, z: 0 }, snap1, 'solar-system', null, () => 1);
    const data1 = manager.getTrackDebugData('earth')!;

    // Find the exact same 3D rail point in the updated buffer — it must match bit-for-bit!
    let foundExact = false;
    for (let i = 48; i < data1.drawCount - 48; i++) {
      const idx = i * 3;
      if (
        data1.positions[idx] === x0 &&
        data1.positions[idx + 1] === y0 &&
        data1.positions[idx + 2] === z0
      ) {
        foundExact = true;
        break;
      }
    }
    expect(foundExact).toBe(true);

    // Also verify Sun-centered tip matches Float32 position of Earth
    const last = (data1.drawCount - 1) * 3;
    const earthKm = snap1.bodies['earth'].positionKm;
    expect(data1.positions[last]).toBe(Math.fround(earthKm.x * KM_TO_UNIT));

    manager.dispose();
  });

  it('keeps planet/dwarf ellipses smooth without closure kinks and hides retired Mars/Saturn chords in 2026', () => {
    const manager = new OrbitLinesManager();
    const jd = dateToJulianDate(new Date('2026-12-07T00:52:00Z'));
    const snap = evaluateSystem(jd);
    manager.update(jd, { x: 0, y: 0, z: 0 }, snap, 'solar-system', null, () => 1, null);

    // 1. Every planet & Pluto must form a smooth curve (max segment bend < 3 deg)
    for (const def of CELESTIAL_BODIES) {
      if (def.kind !== 'planet' && def.kind !== 'dwarf-planet') continue;
      const dbg = manager.getTrackDebugData(def.id)!;
      expect(dbg.drawCount).toBeGreaterThan(500);
      let maxBendDeg = 0;
      for (let i = 1; i < dbg.drawCount - 1; i++) {
        const ax = dbg.positions[(i - 1) * 3];
        const ay = dbg.positions[(i - 1) * 3 + 1];
        const az = dbg.positions[(i - 1) * 3 + 2];
        const bx = dbg.positions[i * 3];
        const by = dbg.positions[i * 3 + 1];
        const bz = dbg.positions[i * 3 + 2];
        const cx = dbg.positions[(i + 1) * 3];
        const cy = dbg.positions[(i + 1) * 3 + 1];
        const cz = dbg.positions[(i + 1) * 3 + 2];
        const v1x = bx - ax, v1y = by - ay, v1z = bz - az;
        const v2x = cx - bx, v2y = cy - by, v2z = cz - bz;
        const m1 = Math.hypot(v1x, v1y, v1z);
        const m2 = Math.hypot(v2x, v2y, v2z);
        if (m1 > 1e-6 && m2 > 1e-6) {
          const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y + v1z * v2z) / (m1 * m2)));
          const deg = (Math.acos(dot) * 180) / Math.PI;
          if (deg > maxBendDeg) maxBendDeg = deg;
        }
      }
      expect(maxBendDeg).toBeLessThan(3.0);
    }

    // 2. Retired probes stay hidden in 2026 live view so no cross-orbit chords appear across Mars or Saturn
    for (const retiredId of ['viking-1', 'cassini-huygens', 'mariner-10'] as const) {
      expect(manager.getTrackDebugData(retiredId)!.drawCount).toBe(0);
    }

    // 3. Active 2026 probes do not truncate their buffer and have smooth curve tails
    for (const activeId of ['voyager-1', 'voyager-2', 'new-horizons', 'parker-solar-probe'] as const) {
      const dbg = manager.getTrackDebugData(activeId)!;
      expect(dbg.drawCount).toBeGreaterThan(100);
      expect(dbg.drawCount).toBeLessThan(1024);
    }

    // 4. All 20 comets and asteroids render smooth finite conic/hyperbolic orbit curves
    for (const def of CELESTIAL_BODIES) {
      if (def.kind !== 'comet' && def.kind !== 'asteroid') continue;
      const dbg = manager.getTrackDebugData(def.id)!;
      expect(dbg.drawCount).toBeGreaterThanOrEqual(300);
      let maxBendDeg = 0;
      for (let i = 1; i < dbg.drawCount - 1; i++) {
        const ax = dbg.positions[(i - 1) * 3];
        const ay = dbg.positions[(i - 1) * 3 + 1];
        const az = dbg.positions[(i - 1) * 3 + 2];
        const bx = dbg.positions[i * 3];
        const by = dbg.positions[i * 3 + 1];
        const bz = dbg.positions[i * 3 + 2];
        const cx = dbg.positions[(i + 1) * 3];
        const cy = dbg.positions[(i + 1) * 3 + 1];
        const cz = dbg.positions[(i + 1) * 3 + 2];
        expect(Number.isFinite(bx) && Number.isFinite(by) && Number.isFinite(bz)).toBe(true);
        const v1x = bx - ax, v1y = by - ay, v1z = bz - az;
        const v2x = cx - bx, v2y = cy - by, v2z = cz - bz;
        const m1 = Math.hypot(v1x, v1y, v1z);
        const m2 = Math.hypot(v2x, v2y, v2z);
        if (m1 > 1e-6 && m2 > 1e-6) {
          const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y + v1z * v2z) / (m1 * m2)));
          const deg = (Math.acos(dot) * 180) / Math.PI;
          if (deg > maxBendDeg) maxBendDeg = deg;
        }
      }
      expect(maxBendDeg).toBeLessThan(8.0);
    }

    manager.dispose();
  });

  it('hides disabled object groups while keeping the actively selected body orbit visible', () => {
    const manager = new OrbitLinesManager();
    const jd = dateToJulianDate(new Date('2026-12-07T00:52:00Z'));
    const snap = evaluateSystem(jd);

    manager.update(jd, { x: 0, y: 0, z: 0 }, snap, 'halley', null, () => 1, null, {
      planets: false,
      innerProbes: false,
      deepSpaceProbes: false,
      comets: false,
      asteroids: false,
    });

    // Selected body track remains visible even when its group is toggled off
    expect(manager.getTrackDebugData('halley')!.drawCount).toBeGreaterThanOrEqual(300);

    // Other bodies in disabled groups have drawCount = 0
    expect(manager.getTrackDebugData('earth')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('mars')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('parker-solar-probe')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('voyager-1')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('hale-bopp')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('ceres')!.drawCount).toBe(0);

    // Re-enabling individual groups restores their tracks cleanly
    manager.update(jd, { x: 0, y: 0, z: 0 }, snap, 'solar-system', null, () => 1, null, {
      planets: true,
      innerProbes: false,
      deepSpaceProbes: false,
      comets: false,
      asteroids: true,
    });
    expect(manager.getTrackDebugData('earth')!.drawCount).toBeGreaterThan(500);
    expect(manager.getTrackDebugData('ceres')!.drawCount).toBeGreaterThanOrEqual(300);
    expect(manager.getTrackDebugData('halley')!.drawCount).toBe(0);
    expect(manager.getTrackDebugData('voyager-1')!.drawCount).toBe(0);

    manager.dispose();
  });
});
