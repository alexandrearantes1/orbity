import { describe, expect, it } from 'vitest';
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
      expect(drawCount).toBeGreaterThan(250);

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
    // Pick an interior vertex well inside the fixed rail (index 100)
    const sampleIdx = 100 * 3;
    const x0 = data0.positions[sampleIdx];
    const y0 = data0.positions[sampleIdx + 1];
    const z0 = data0.positions[sampleIdx + 2];

    // Advance by 6 hours (< 1 gridStep of ~1.42 days): vertex 100 shifts index by 0!
    const jd1 = jd0 + 6 / 24;
    const snap1 = evaluateSystem(jd1);
    manager.update(jd1, { x: 0, y: 0, z: 0 }, snap1, 'solar-system', null, () => 1);
    const data1 = manager.getTrackDebugData('earth')!;

    // Find the exact same 3D rail point in the updated buffer — it must match bit-for-bit!
    let foundExact = false;
    for (let i = 32; i < data1.drawCount - 32; i++) {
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
});
