import * as THREE from 'three';
import { DEG2RAD } from '../astronomy/constants';

interface CraterSpec {
  lonDeg: number;
  latDeg: number;
  radiusDeg: number;
  depth: number;
  rimHeight: number;
}

function lonLatToSphereDir(lonDeg: number, latDeg: number): THREE.Vector3 {
  // Matches Three.js SphereGeometry default UV mapping:
  // u = (lon + 180) / 360 -> phi = u * 2*PI
  // v = (lat + 90) / 180 -> theta = (1 - v) * PI = (90 - lat) * DEG2RAD
  const phi = ((lonDeg + 180) / 360) * Math.PI * 2;
  const theta = (90 - latDeg) * DEG2RAD;
  return new THREE.Vector3(
    -Math.cos(phi) * Math.sin(theta),
    Math.cos(theta),
    Math.sin(phi) * Math.sin(theta),
  ).normalize();
}

const PHOBOS_CRATERS: CraterSpec[] = [
  // Stickney crater (~9 km wide on ~22 km body — prominent silhouette indentation)
  { lonDeg: -49, latDeg: 1, radiusDeg: 28, depth: 0.16, rimHeight: 0.035 },
  // Limtoc inside Stickney
  { lonDeg: -54, latDeg: -11, radiusDeg: 8, depth: 0.04, rimHeight: 0.01 },
  // Hall crater (south polar)
  { lonDeg: -150, latDeg: -80, radiusDeg: 19, depth: 0.08, rimHeight: 0.02 },
  // Roche crater (north)
  { lonDeg: -177, latDeg: 53, radiusDeg: 14, depth: 0.06, rimHeight: 0.015 },
  // Grildrig & Gulliver
  { lonDeg: 165, latDeg: 81, radiusDeg: 14, depth: 0.05, rimHeight: 0.012 },
  { lonDeg: 163, latDeg: 62, radiusDeg: 13, depth: 0.05, rimHeight: 0.012 },
];

const DEIMOS_CRATERS: CraterSpec[] = [
  // Swift
  { lonDeg: 1.8, latDeg: 12.5, radiusDeg: 14, depth: 0.06, rimHeight: 0.015 },
  // Voltaire
  { lonDeg: -3.5, latDeg: 22, radiusDeg: 18, depth: 0.07, rimHeight: 0.018 },
  // Prominent southern concave saddle giving Deimos's wedge/potato silhouette
  { lonDeg: 40, latDeg: -65, radiusDeg: 42, depth: 0.13, rimHeight: 0.01 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a seamless 3D irregular asteroid mesh aligned to equirectangular
 * NASA maps for Phobos and Deimos, including triaxial dimensions, rocky lobes,
 * and real 3D crater depressions.
 */
export function createIrregularMoonGeometry(
  preset: 'phobos' | 'deimos',
): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(1, 96, 64);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  const craters = (preset === 'phobos' ? PHOBOS_CRATERS : DEIMOS_CRATERS).map((c) => ({
    dir: lonLatToSphereDir(c.lonDeg, c.latDeg),
    rad: c.radiusDeg * DEG2RAD,
    depth: c.depth,
    rimHeight: c.rimHeight,
  }));

  // Real NASA triaxial axis ratios
  const [rx, ry, rz] =
    preset === 'phobos' ? [1.2, 0.82, 1.0] : [1.21, 0.84, 0.98];

  const dir = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    const nx = dir.x;
    const ny = dir.y;
    const nz = dir.z;

    let r = 1.0;

    // Seamless low-order 3D asteroid lumpiness
    if (preset === 'phobos') {
      r +=
        0.075 * Math.sin(nx * 2.4 + 0.4) * Math.cos(nz * 2.1 - 0.3) +
        0.05 * Math.sin(ny * 3.1 + nx * 1.7) +
        0.024 * Math.cos(nz * 5.3 - ny * 4.1) +
        0.014 * Math.sin(nx * 8.2 + ny * 6.7 + nz * 5.4);
    } else {
      r +=
        0.08 * Math.sin(nx * 2.1 - 0.5) * Math.cos(ny * 2.3 + 0.6) +
        0.055 * Math.cos(nz * 2.8 - nx * 1.4) +
        0.02 * Math.sin(ny * 4.7 + nz * 3.9);
    }

    // Apply 3D crater bowls and subtle raised rims on unit sphere
    for (const c of craters) {
      const dot = Math.max(-1, Math.min(1, dir.dot(c.dir)));
      const ang = Math.acos(dot);
      const norm = ang / c.rad;
      if (norm < 1.35) {
        if (norm < 0.92) {
          const t = norm / 0.92;
          const bowl = 1 - t * t;
          r -= c.depth * bowl;
        }
        const rim = Math.exp(-Math.pow((norm - 1.0) / 0.16, 2)) * smoothstep(1.35, 1.05, norm);
        r += c.rimHeight * rim;
      }
    }

    pos.setXYZ(i, nx * r * rx, ny * r * ry, nz * r * rz);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}
