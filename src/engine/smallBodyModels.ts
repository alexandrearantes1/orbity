import * as THREE from 'three';
import { AU_KM, DEG2RAD } from '../astronomy/constants';
import type { CelestialBodyDef, SmallBodyShape, Vec3 } from '../astronomy/types';

export interface SmallBodyRig {
  def: CelestialBodyDef;
  group: THREE.Group;
  tiltGroup: THREE.Group;
  nucleusMesh: THREE.Mesh;
  secondaryMesh?: THREE.Mesh;
  axisLine: THREE.Line;
  update: (opts: {
    rotationRad: number;
    elapsedSec: number;
    sunPosW: THREE.Vector3;
    velocityKmS: Vec3;
    distanceToSunKm: number;
    visualRadiusU: number;
    isFocused: boolean;
    hideMacroTail: boolean;
  }) => void;
  dispose: () => void;
}

interface PaletteSpec {
  baseRgb: [number, number, number];
  highRgb: [number, number, number];
  darkRgb: [number, number, number];
  roughness: number;
  metalness: number;
  bumpScale: number;
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Smooth 3D harmonic fBm noise seeded per body, completely seam-free across sphere seams. */
function fbm3D(x: number, y: number, z: number, phase: number): number {
  const n1 =
    Math.sin(x * 2.3 + phase) * Math.cos(y * 2.1 - phase * 0.7) * Math.sin(z * 2.4 + 0.5);
  const n2 =
    0.5 *
    Math.sin(x * 4.7 - y * 3.9 + phase * 1.4) *
    Math.cos(z * 4.3 + x * 2.8 - phase);
  const n3 =
    0.25 *
    Math.cos(y * 9.2 + z * 8.4 - phase * 2.1) *
    Math.sin(x * 8.8 - z * 7.6);
  const n4 = 0.125 * Math.sin(x * 16.4 + y * 15.2 + z * 17.1 + phase * 3.1);
  return n1 + n2 + n3 + n4;
}

function getPaletteForBody(def: CelestialBodyDef): PaletteSpec {
  switch (def.id) {
    case 'ceres':
      return {
        baseRgb: [128, 132, 138],
        highRgb: [168, 174, 182],
        darkRgb: [86, 90, 96],
        roughness: 0.9,
        metalness: 0.04,
        bumpScale: 0.03,
      };
    case 'vesta':
      return {
        baseRgb: [168, 165, 158],
        highRgb: [215, 212, 204],
        darkRgb: [108, 104, 98],
        roughness: 0.84,
        metalness: 0.05,
        bumpScale: 0.035,
      };
    case 'psyche':
      return {
        baseRgb: [148, 156, 168],
        highRgb: [212, 222, 236],
        darkRgb: [78, 84, 94],
        roughness: 0.36,
        metalness: 0.78,
        bumpScale: 0.028,
      };
    case 'oumuamua':
      return {
        baseRgb: [132, 68, 56],
        highRgb: [176, 98, 82],
        darkRgb: [72, 34, 28],
        roughness: 0.88,
        metalness: 0.08,
        bumpScale: 0.03,
      };
    case 'bennu':
    case 'ryugu':
      return {
        baseRgb: [74, 78, 84],
        highRgb: [118, 124, 132],
        darkRgb: [40, 44, 48],
        roughness: 0.96,
        metalness: 0.03,
        bumpScale: 0.045,
      };
    case 'eros':
    case 'itokawa':
    case 'apophis':
    case 'didymos':
      return {
        baseRgb: [152, 134, 110],
        highRgb: [192, 172, 144],
        darkRgb: [94, 82, 68],
        roughness: 0.91,
        metalness: 0.05,
        bumpScale: 0.038,
      };
    default:
      // Comet nuclei: dark carbon-organic crusts lifted slightly so topography stays legible,
      // with frost-blue sublimating patches.
      return {
        baseRgb: [88, 96, 108],
        highRgb: [148, 168, 188],
        darkRgb: [46, 52, 60],
        roughness: 0.94,
        metalness: 0.02,
        bumpScale: 0.042,
      };
  }
}

interface ProceduralCrater {
  dir: THREE.Vector3;
  rad: number;
  depth: number;
  rimHeight: number;
  brightCenter?: boolean;
}

function generateCraters(
  shape: SmallBodyShape,
  rng: () => number,
  defId: string,
): ProceduralCrater[] {
  const craters: ProceduralCrater[] = [];

  if (shape === 'dwarf-vesta') {
    // Giant Rheasilvia & Veneneia south-polar impact basins
    craters.push({
      dir: new THREE.Vector3(0.08, -0.98, 0.14).normalize(),
      rad: 0.86,
      depth: 0.24,
      rimHeight: 0.055,
    });
  } else if (shape === 'dwarf-ceres' && defId === 'ceres') {
    // Occator Crater (bright sodium-carbonate Cerealia Facula!) & Kerwan
    craters.push({
      dir: new THREE.Vector3(-0.72, 0.34, 0.6).normalize(),
      rad: 0.22,
      depth: 0.05,
      rimHeight: 0.016,
      brightCenter: true,
    });
    craters.push({
      dir: new THREE.Vector3(0.45, -0.18, 0.87).normalize(),
      rad: 0.34,
      depth: 0.06,
      rimHeight: 0.014,
    });
  }

  const count =
    shape === 'dwarf-ceres' || shape === 'dwarf-vesta'
      ? 26
      : shape === 'metallic-cratered'
        ? 18
        : shape === 'craggy-comet'
          ? 14
          : 12;

  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const dir = new THREE.Vector3(s * Math.cos(phi), u, s * Math.sin(phi));
    const isLarge = i < 3;
    const rad = isLarge ? 0.26 + rng() * 0.22 : 0.08 + rng() * 0.14;
    const depth = (isLarge ? 0.095 : 0.045) * (0.7 + rng() * 0.6);
    craters.push({
      dir,
      rad,
      depth,
      rimHeight: depth * 0.26,
    });
  }
  return craters;
}

function buildSmallBodyGeometry(
  def: CelestialBodyDef,
  shape: SmallBodyShape,
  palette: PaletteSpec,
  seed: number,
  isSecondary = false,
): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const phase = (seed % 1000) * 0.0137;
  const geom = new THREE.SphereGeometry(1, isSecondary ? 40 : 68, isSecondary ? 28 : 50);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const craters = isSecondary
    ? generateCraters('peanut', rng, `${def.id}-moon`)
    : generateCraters(shape, rng, def.id);

  const dir = new THREE.Vector3();
  const baseCol = new THREE.Color(
    palette.baseRgb[0] / 255,
    palette.baseRgb[1] / 255,
    palette.baseRgb[2] / 255,
  );
  const highCol = new THREE.Color(
    palette.highRgb[0] / 255,
    palette.highRgb[1] / 255,
    palette.highRgb[2] / 255,
  );
  const darkCol = new THREE.Color(
    palette.darkRgb[0] / 255,
    palette.darkRgb[1] / 255,
    palette.darkRgb[2] / 255,
  );
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    const nx = dir.x;
    const ny = dir.y;
    const nz = dir.z;

    let rx = 1;
    let ry = 1;
    let rz = 1;
    let r = 1;
    const noise = fbm3D(nx, ny, nz, phase);

    const effectiveShape: SmallBodyShape = isSecondary ? 'peanut' : shape;

    switch (effectiveShape) {
      case 'bilobed-duck': {
        // Rosetta 67P signature rubber-duck contact binary (big body + neck + small head)
        rx = 1.48;
        ry = 0.92;
        rz = 0.88;
        const bodyLobe = Math.exp(
          -(Math.pow((nx + 0.42) / 0.65, 2) + Math.pow((ny + 0.08) / 0.85, 2) + (nz * nz) / 0.85),
        );
        const headLobe = Math.exp(
          -(Math.pow((nx - 0.58) / 0.44, 2) + Math.pow((ny - 0.22) / 0.56, 2) + Math.pow((nz - 0.06) / 0.54, 2)),
        );
        const neckPinch = Math.exp(-Math.pow((nx - 0.14) / 0.22, 2));
        r = 0.58 + 0.58 * bodyLobe + 0.46 * headLobe - 0.24 * neckPinch + 0.065 * noise;
        break;
      }
      case 'peanut': {
        rx = isSecondary ? 1.38 : 1.78;
        ry = isSecondary ? 0.82 : 0.72;
        rz = isSecondary ? 0.78 : 0.68;
        const waistPinch = Math.exp(-Math.pow(nx / 0.34, 2));
        const bananaBend = 0.09 * (nx * nx - 0.35);
        r = 1.0 - 0.22 * waistPinch + 0.075 * noise;
        // Subtle banana curve applied later via y offset
        dir.y += bananaBend;
        break;
      }
      case 'diamond-top':
      case 'binary-didymos': {
        rx = 1.04;
        ry = 0.88;
        rz = 1.02;
        const eqRidge = Math.exp(-Math.pow(ny / 0.22, 2));
        const diamondSlope = 1 - 0.14 * Math.abs(ny);
        const boulderNoise = Math.abs(fbm3D(nx * 2.2, ny * 2.2, nz * 2.2, phase));
        r = diamondSlope + 0.15 * eqRidge + 0.055 * boulderNoise + 0.03 * noise;
        break;
      }
      case 'dwarf-ceres': {
        rx = 1.02;
        ry = 0.93;
        rz = 1.0;
        r = 1.0 + 0.018 * noise;
        break;
      }
      case 'dwarf-vesta': {
        rx = 1.07;
        ry = 0.86;
        rz = 1.03;
        r = 1.0 + 0.025 * noise;
        break;
      }
      case 'metallic-cratered': {
        rx = 1.26;
        ry = 0.96;
        rz = 0.82;
        r = 1.0 + 0.07 * noise;
        break;
      }
      case 'cigar-interstellar': {
        rx = 2.45;
        ry = 0.44;
        rz = 0.56;
        r = 1.0 + 0.06 * fbm3D(nx * 1.4, ny * 2.1, nz * 2.1, phase);
        break;
      }
      case 'craggy-comet':
      default: {
        rx = 1.38;
        ry = 0.86;
        rz = 0.78;
        const pinch = Math.exp(-Math.pow((nx - 0.05) / 0.32, 2));
        r = 1.0 - 0.12 * pinch + 0.095 * noise;
        break;
      }
    }

    let brightBoost = 0;
    let craterTint = 0;

    for (const c of craters) {
      const dot = Math.max(-1, Math.min(1, dir.dot(c.dir)));
      const ang = Math.acos(dot);
      const norm = ang / c.rad;
      if (norm < 1.35) {
        if (norm < 0.92) {
          const t = norm / 0.92;
          const bowl = 1 - t * t;
          r -= c.depth * bowl;
          craterTint += 0.35 * bowl;
          if (effectiveShape === 'dwarf-vesta' && c.rad > 0.7 && t < 0.28) {
            // Giant central mountain peak inside Rheasilvia basin
            r += 0.12 * (1 - t / 0.28);
          }
          if (c.brightCenter && t < 0.32) {
            brightBoost = Math.max(brightBoost, 1 - t / 0.32);
          }
        }
        const rim = Math.exp(-Math.pow((norm - 1.0) / 0.16, 2)) * smoothstep(1.35, 1.05, norm);
        r += c.rimHeight * rim;
        craterTint -= 0.25 * rim;
      }
    }

    pos.setXYZ(i, dir.x * r * rx, dir.y * r * ry, dir.z * r * rz);

    // Rich geological shading across ridges, craters & frost patches
    const shade = 0.5 + 0.4 * noise - craterTint * 0.45;
    if (shade >= 0.5) {
      tmpCol.copy(baseCol).lerp(highCol, Math.min(1, (shade - 0.5) * 1.9));
    } else {
      tmpCol.copy(baseCol).lerp(darkCol, Math.min(1, (0.5 - shade) * 1.9));
    }
    if (brightBoost > 0) {
      tmpCol.lerp(new THREE.Color(0.98, 0.99, 1.0), brightBoost * 0.92);
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function createSmallBodyTexture(
  def: CelestialBodyDef,
  palette: PaletteSpec,
  seed: number,
): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
      THREE.RGBAFormat,
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const tex = new THREE.DataTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
      THREE.RGBAFormat,
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const rng = makeRng(seed ^ 0x9e3779b9);
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, w, h);

  // Subtle regolith mottling & linear tectonic grooves / striations
  for (let i = 0; i < 480; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rad = 2 + rng() * 14;
    const v = 185 + Math.round((rng() - 0.5) * 90);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  if (def.smallBodyShape === 'cigar-interstellar' || def.smallBodyShape === 'peanut') {
    ctx.strokeStyle = 'rgba(90, 80, 75, 0.22)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 36; i++) {
      const y = rng() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (rng() - 0.5) * 14, w * 0.7, y + (rng() - 0.5) * 14, w, y);
      ctx.stroke();
    }
  }

  if (def.kind === 'comet') {
    // Sublimating cyan-white ice vents scattered sparsely across dark crust
    for (let i = 0; i < 18; i++) {
      const x = rng() * w;
      const y = 16 + rng() * (h - 32);
      const rad = 2 + rng() * 4.5;
      ctx.fillStyle = `rgba(210, 240, 255, 0.24)`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tint overlay slightly toward palette neutral (vertex colors hold main palette)
  void palette;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCometTailShaderMaterial(mode: 'ion' | 'dust'): THREE.ShaderMaterial {
  const coreColor =
    mode === 'ion' ? new THREE.Color('#7dd3fc') : new THREE.Color('#fef3c7');
  const outerColor =
    mode === 'ion' ? new THREE.Color('#2563eb') : new THREE.Color('#f59e0b');

  return new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0.0 },
      uTime: { value: 0.0 },
      uCurveStrength: { value: mode === 'dust' ? 0.34 : 0.03 },
      uCoreColor: { value: coreColor },
      uOuterColor: { value: outerColor },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uCurveStrength;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec3 p = position;
        // Geometry extends from z = 0 (at comet coma) to z = 1 (tail tip)
        float along = clamp(p.z, 0.0, 1.0);
        // Subtle sweep in +X (orbital backward curve direction)
        p.x += uCurveStrength * along * along * 2.2;
        // Faint solar wind ripple along ion tail
        p.y += sin(along * 12.0 - uTime * 2.8) * 0.028 * along;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        float along = clamp(vUv.y, 0.0, 1.0);
        vec3 viewDir = normalize(vViewPos);
        float centerFacing = abs(dot(normalize(vNormalV), viewDir));
        float radialGlow = pow(centerFacing, 2.35);

        // Soft emergence completely inside the coma with zero sharp cylinder cap rim
        float headMask = smoothstep(0.08, 0.28, along);
        float tipMask = pow(max(0.0, 1.0 - along), 1.9);
        float streamer = 0.85 + 0.15 * sin(vUv.x * 37.699 + along * 8.0 - uTime * 2.2);

        float alpha = uIntensity * radialGlow * headMask * tipMask * streamer * 0.48;
        vec3 col = mix(uCoreColor, uOuterColor, smoothstep(0.1, 0.78, along));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createCometComaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalV = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec3 vNormalV;
      varying vec3 vViewDir;

      void main() {
        // Rendered on THREE.BackSide: inward normals face camera near center (dot ~ +1), 0 at limb
        float facing = max(0.0, dot(-normalize(vNormalV), normalize(vViewDir)));
        float glow = pow(facing, 2.8) * 0.72 + pow(facing, 6.0) * 0.35;
        vec3 col = mix(vec3(0.22, 0.74, 0.97), vec3(0.92, 0.98, 1.0), smoothstep(0.25, 0.85, facing));
        gl_FragColor = vec4(col, clamp(glow * uIntensity, 0.0, 0.88));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
}

function createCometTailConeGeometry(): THREE.BufferGeometry {
  // Tapered cone starting near zero radius inside the coma (z = 0) and flaring smoothly outward (+Z)
  const geom = new THREE.CylinderGeometry(1.0, 0.02, 1.0, 32, 28, true);
  geom.translate(0, 0.5, 0);
  geom.rotateX(Math.PI / 2);
  return geom;
}

function createAxisLine(colorHex: string): THREE.Line {
  const geom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -1.8, 0),
    new THREE.Vector3(0, 1.8, 0),
  ]);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.65,
  });
  return new THREE.Line(geom, mat);
}

/**
 * Creates a sculpted 3D mesh, procedural regolith texture, and (for comets)
 * dynamically sun-oriented coma, blue ion tail, and curved warm dust tail.
 */
export function createSmallBodyRig(def: CelestialBodyDef): SmallBodyRig {
  const seed = hashSeed(def.id);
  const palette = getPaletteForBody(def);
  const shape: SmallBodyShape =
    def.smallBodyShape ?? (def.kind === 'comet' ? 'craggy-comet' : 'peanut');

  const group = new THREE.Group();
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.x = -def.axialTiltDeg * DEG2RAD;
  group.add(tiltGroup);

  const albedoTex = createSmallBodyTexture(def, palette, seed);
  const geom = buildSmallBodyGeometry(def, shape, palette, seed, false);
  const mat = new THREE.MeshStandardMaterial({
    map: albedoTex,
    vertexColors: true,
    roughness: palette.roughness,
    metalness: palette.metalness,
  });

  const nucleusMesh = new THREE.Mesh(geom, mat);
  tiltGroup.add(nucleusMesh);

  let secondaryGeom: THREE.BufferGeometry | undefined;
  let secondaryMesh: THREE.Mesh | undefined;
  if (shape === 'binary-didymos') {
    secondaryGeom = buildSmallBodyGeometry(def, 'peanut', palette, seed + 77, true);
    secondaryMesh = new THREE.Mesh(secondaryGeom, mat);
    secondaryMesh.scale.setScalar(0.28);
    tiltGroup.add(secondaryMesh);
  }

  const axisLine = createAxisLine(def.color);
  axisLine.visible = false;
  tiltGroup.add(axisLine);

  // Comet coma & dual tails
  let comaMesh: THREE.Mesh | undefined;
  let comaGeom: THREE.BufferGeometry | undefined;
  let comaMat: THREE.ShaderMaterial | undefined;
  let ionTailMesh: THREE.Mesh | undefined;
  let ionTailGeom: THREE.BufferGeometry | undefined;
  let ionTailMat: THREE.ShaderMaterial | undefined;
  let dustTailGroup: THREE.Group | undefined;
  let dustTailMesh: THREE.Mesh | undefined;
  let dustTailGeom: THREE.BufferGeometry | undefined;
  let dustTailMat: THREE.ShaderMaterial | undefined;

  if (def.kind === 'comet') {
    comaGeom = new THREE.SphereGeometry(1, 36, 26);
    comaMat = createCometComaMaterial();
    comaMesh = new THREE.Mesh(comaGeom, comaMat);
    comaMesh.frustumCulled = false;
    comaMesh.renderOrder = 2;
    group.add(comaMesh);

    ionTailGeom = createCometTailConeGeometry();
    ionTailMat = createCometTailShaderMaterial('ion');
    ionTailMesh = new THREE.Mesh(ionTailGeom, ionTailMat);
    ionTailMesh.frustumCulled = false;
    ionTailMesh.renderOrder = 4;
    group.add(ionTailMesh);

    dustTailGeom = createCometTailConeGeometry();
    dustTailMat = createCometTailShaderMaterial('dust');
    dustTailMesh = new THREE.Mesh(dustTailGeom, dustTailMat);
    dustTailMesh.frustumCulled = false;
    dustTailMesh.renderOrder = 3;
    dustTailGroup = new THREE.Group();
    dustTailGroup.add(dustTailMesh);
    group.add(dustTailGroup);
  }

  const tmpAntiSun = new THREE.Vector3();
  const tmpVel = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpOrthoCurve = new THREE.Vector3();
  const tmpBasisY = new THREE.Vector3();
  const tmpMatrix = new THREE.Matrix4();
  const zAxis = new THREE.Vector3(0, 0, 1);

  return {
    def,
    group,
    tiltGroup,
    nucleusMesh,
    secondaryMesh,
    axisLine,
    update: ({
      rotationRad,
      elapsedSec,
      sunPosW,
      velocityKmS,
      distanceToSunKm,
      visualRadiusU,
      isFocused,
      hideMacroTail,
    }) => {
      tiltGroup.scale.setScalar(visualRadiusU);
      nucleusMesh.rotation.y = rotationRad;
      if (shape === 'cigar-interstellar') {
        // ʻOumuamua exhibits non-principal-axis chaotic tumbling
        nucleusMesh.rotation.z = Math.sin(rotationRad * 0.43) * 0.48;
      }
      if (secondaryMesh) {
        // Dimorphos orbits Didymos every ~11.92 hours at ~1.19 km / 0.39 km ≈ 3.05 radii
        const orbAngle = -rotationRad * (2.2593 / 11.92);
        secondaryMesh.position.set(
          Math.cos(orbAngle) * 3.05,
          0.08 * Math.sin(orbAngle * 2),
          Math.sin(orbAngle) * 3.05,
        );
        secondaryMesh.rotation.y = -orbAngle + Math.PI / 2;
      }

      if (
        def.kind === 'comet' &&
        comaMesh &&
        comaMat &&
        ionTailMesh &&
        ionTailMat &&
        dustTailGroup &&
        dustTailMesh &&
        dustTailMat
      ) {
        const rAu = Math.max(0.05, distanceToSunKm / AU_KM);
        const scale = def.cometActivityScale ?? 1.0;
        const rawActivity = Math.max(0, Math.min(1, (5.8 - rAu) / 5.2));
        const activity = Math.pow(rawActivity, 1.35) * scale;
        const clampedIntensity = Math.min(1.35, activity);

        if (hideMacroTail || clampedIntensity < 0.015) {
          comaMesh.visible = false;
          ionTailMesh.visible = false;
          dustTailGroup.visible = false;
          return;
        }

        comaMesh.visible = true;
        ionTailMesh.visible = true;
        dustTailGroup.visible = true;

        // Macro visibility boost when zoomed out so active comets display unmistakable tails near perihelion
        const macroBoostU = !isFocused ? Math.max(visualRadiusU, activity * 6_500) : visualRadiusU;

        const comaRadius = macroBoostU * (2.6 + 3.4 * activity);
        comaMesh.scale.setScalar(comaRadius);
        comaMat.uniforms.uIntensity.value = Math.min(1.0, 0.25 + 0.58 * clampedIntensity);

        // Compute strict anti-solar direction in scene world space
        tmpAntiSun.copy(group.position).sub(sunPosW);
        if (tmpAntiSun.lengthSq() < 1e-8) {
          tmpAntiSun.set(1, 0, 0);
        } else {
          tmpAntiSun.normalize();
        }

        // Ion tail aligns strictly along anti-solar radiation/wind vector (+Z)
        const ionLen = macroBoostU * (12 + 44 * activity);
        const ionRad = macroBoostU * (1.1 + 1.8 * activity);
        ionTailMesh.quaternion.setFromUnitVectors(zAxis, tmpAntiSun);
        ionTailMesh.scale.set(ionRad, ionRad, ionLen);
        ionTailMat.uniforms.uIntensity.value = clampedIntensity * 0.95;
        ionTailMat.uniforms.uTime.value = elapsedSec;

        // Dust tail curves backward against orbital velocity vector
        tmpVel.set(velocityKmS.x, velocityKmS.y, velocityKmS.z);
        if (tmpVel.lengthSq() > 1e-8) {
          tmpVel.normalize();
        } else {
          tmpVel.set(0, 0, 1);
        }
        tmpForward
          .copy(tmpAntiSun)
          .multiplyScalar(0.88)
          .addScaledVector(tmpVel, -0.32)
          .normalize();

        // Construct basis where +Z = dust tail axis and +X points toward -velocity (curve direction)
        tmpOrthoCurve.copy(tmpVel).multiplyScalar(-1);
        tmpOrthoCurve.addScaledVector(tmpForward, -tmpOrthoCurve.dot(tmpForward));
        if (tmpOrthoCurve.lengthSq() < 1e-6) {
          tmpOrthoCurve.set(0, 1, 0).cross(tmpForward);
          if (tmpOrthoCurve.lengthSq() < 1e-6) tmpOrthoCurve.set(1, 0, 0);
        }
        tmpOrthoCurve.normalize();
        tmpBasisY.crossVectors(tmpForward, tmpOrthoCurve).normalize();
        tmpMatrix.makeBasis(tmpOrthoCurve, tmpBasisY, tmpForward);
        dustTailGroup.quaternion.setFromRotationMatrix(tmpMatrix);

        const dustLen = macroBoostU * (9 + 34 * activity);
        const dustWidth = macroBoostU * (1.8 + 3.4 * activity);
        dustTailMesh.scale.set(dustWidth * 1.3, dustWidth * 0.85, dustLen);
        dustTailMat.uniforms.uIntensity.value = clampedIntensity * 0.72;
        dustTailMat.uniforms.uTime.value = elapsedSec;
      }
    },
    dispose: () => {
      geom.dispose();
      secondaryGeom?.dispose();
      mat.dispose();
      albedoTex.dispose();
      axisLine.geometry.dispose();
      (axisLine.material as THREE.Material).dispose();
      comaGeom?.dispose();
      comaMat?.dispose();
      ionTailGeom?.dispose();
      ionTailMat?.dispose();
      dustTailGeom?.dispose();
      dustTailMat?.dispose();
    },
  };
}
