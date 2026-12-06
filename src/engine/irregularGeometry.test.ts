import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createIrregularMoonGeometry } from './irregularGeometry';

describe('createIrregularMoonGeometry', () => {
  it('generates non-spherical triaxial potato geometry with seamless UV seam for Phobos and Deimos', () => {
    for (const preset of ['phobos', 'deimos'] as const) {
      const geom = createIrregularMoonGeometry(preset);
      const pos = geom.attributes.position as THREE.BufferAttribute;
      const uv = geom.attributes.uv as THREE.BufferAttribute;

      let minR = Infinity;
      let maxR = 0;

      // Track vertices at u=0 and u=1 along same row to verify zero seam tear
      const seamMin = new Map<number, THREE.Vector3>();
      const seamMax = new Map<number, THREE.Vector3>();

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(Number.isFinite(z)).toBe(true);

        const r = Math.hypot(x, y, z);
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);

        const u = uv.getX(i);
        const vKey = Math.round(uv.getY(i) * 10000);
        if (u < 1e-5) seamMin.set(vKey, new THREE.Vector3(x, y, z));
        if (u > 1 - 1e-5) seamMax.set(vKey, new THREE.Vector3(x, y, z));
      }

      // Strongly non-spherical triaxial potato shape
      expect(maxR / minR).toBeGreaterThan(1.35);

      // Zero seam gap between u=0 and u=1
      expect(seamMin.size).toBeGreaterThan(10);
      for (const [vKey, p0] of seamMin.entries()) {
        const p1 = seamMax.get(vKey);
        if (p1) {
          expect(p0.distanceTo(p1)).toBeLessThan(1e-5);
        }
      }

      geom.dispose();
    }
  });

  it('sculpts Stickney crater indentation at lon -49°, lat +1° on Phobos', () => {
    const geom = createIrregularMoonGeometry('phobos');
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const uv = geom.attributes.uv as THREE.BufferAttribute;

    const targetU = (-49 + 180) / 360; // ~0.3639
    const targetV = (1 + 90) / 180; // ~0.5056
    const rimU = (-49 + 28 + 180) / 360;

    let centerR = 0;
    let bestCenterDist = Infinity;
    let rimR = 0;
    let bestRimDist = Infinity;

    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i));

      const dCenter = Math.hypot(u - targetU, v - targetV);
      if (dCenter < bestCenterDist) {
        bestCenterDist = dCenter;
        centerR = r;
      }

      const dRim = Math.hypot(u - rimU, v - targetV);
      if (dRim < bestRimDist) {
        bestRimDist = dRim;
        rimR = r;
      }
    }

    expect(centerR).toBeLessThan(rimR);
    geom.dispose();
  });
});
