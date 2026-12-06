import * as THREE from 'three';
import type { BodyId } from '../astronomy/types';

export type LaunchVehicleVariant = 'titan-iiie' | 'atlas-v' | 'delta-iv-heavy';

export interface LaunchRocketRig {
  group: THREE.Group;
  trailLine: THREE.Line;
  setVariant: (variant: LaunchVehicleVariant) => void;
  update: (launchT: number, elapsedSec: number) => void;
  updateTrail: (points: THREE.Vector3[], visible: boolean) => void;
  dispose: () => void;
}

export function getLaunchVehicleForProbe(probeId: BodyId): LaunchVehicleVariant {
  if (probeId === 'new-horizons' || probeId === 'mariner-10') return 'atlas-v';
  if (probeId === 'parker-solar-probe') return 'delta-iv-heavy';
  return 'titan-iiie';
}

interface BoosterEntry {
  group: THREE.Group;
  baseOffsetDist: number;
  dirX: number;
  dirZ: number;
  plume: VolumetricPlumeRig;
}

interface VolumetricPlumeRig {
  group: THREE.Group;
  coreMat: THREE.ShaderMaterial;
  mantleMat: THREE.ShaderMaterial;
  streakMat: THREE.ShaderMaterial;
  sparkMat: THREE.ShaderMaterial;
  halo: THREE.Sprite;
  dispose: () => void;
}

function createHullTexture(
  style: 'titan' | 'atlas' | 'delta' | 'upper',
): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (style === 'titan') {
    ctx.fillStyle = '#e5ebf2';
    ctx.fillRect(0, 0, w, h);
    // Thin hull ring seams
    ctx.fillStyle = 'rgba(30,41,59,0.22)';
    for (let y = 24; y < h; y += 36) ctx.fillRect(0, y, w, 2);
    // Iconic NASA black/white roll pattern collar near upper core
    const bandY = 18;
    const bandH = 22;
    const cols = 8;
    for (let i = 0; i < cols; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect((i * w) / cols, bandY, w / cols, bandH);
    }
    // Black vertical instrumentation conduit stripe
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(w * 0.48, 40, 8, h - 40);
  } else if (style === 'atlas') {
    ctx.fillStyle = '#b95922';
    ctx.fillRect(0, 0, w, h);
    // Metallic anodized panel stringers
    ctx.fillStyle = 'rgba(255,215,170,0.12)';
    for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h);
    // Cryogenic LOX frost rings
    const frostGrad = ctx.createLinearGradient(0, 30, 0, 95);
    frostGrad.addColorStop(0, 'rgba(241,245,249,0.55)');
    frostGrad.addColorStop(1, 'rgba(241,245,249,0.0)');
    ctx.fillStyle = frostGrad;
    ctx.fillRect(0, 30, w, 65);
    // Horizontal structural rings
    ctx.fillStyle = 'rgba(30,20,10,0.28)';
    for (let y = 32; y < h; y += 44) ctx.fillRect(0, y, w, 2);
  } else if (style === 'delta') {
    ctx.fillStyle = '#bf5319';
    ctx.fillRect(0, 0, w, h);
    // Textured SOFI orange foam grain
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 1600; i++) {
      const rx = rand() * w;
      const ry = rand() * h;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,190,130,0.08)' : 'rgba(65,24,6,0.12)';
      ctx.fillRect(rx, ry, 3, 2);
    }
    ctx.fillStyle = 'rgba(40,18,6,0.3)';
    for (let y = 26; y < h; y += 42) ctx.fillRect(0, y, w, 2);
    // Subtle dark NASA insignia band
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 14, w, 10);
  } else {
    ctx.fillStyle = '#dde5ef';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    for (let x = 0; x < w; x += 12) ctx.fillRect(x, 0, 2, h);
    for (let y = 24; y < h; y += 34) ctx.fillRect(0, y, w, 2);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 12, w, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBellNozzleGeometry(topR: number, skirtR: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    // Parabolic rocket bell profile from nozzle skirt (y = -height) up to throat (y = 0)
    const y = -s * height;
    const r = topR * 0.72 + (skirtR - topR * 0.72) * Math.pow(s, 0.58);
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 18);
}

function createSoftGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,235,190,0.75)');
  grad.addColorStop(0.62, 'rgba(255,170,80,0.22)');
  grad.addColorStop(1.0, 'rgba(255,140,40,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createVolumetricPlumeProfile(
  throatR: number,
  maxBulbR: number,
  length: number,
  bulbPos = 0.72,
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    // s = 0 at feathered tail tip (y = -length), s = 1 at nozzle exit (y = 0)
    const s = i / steps;
    const y = (s - 1.0) * length;
    let r: number;
    if (s >= bulbPos) {
      const k = (s - bulbPos) / Math.max(1e-4, 1 - bulbPos);
      r = maxBulbR * (1 - 0.35 * k * k) + throatR * 0.35 * k * k;
    } else {
      const k = s / Math.max(1e-4, bulbPos);
      r = maxBulbR * Math.pow(Math.sin((k * Math.PI) / 2), 0.78);
    }
    pts.push(new THREE.Vector2(Math.max(0.0015, r), y));
  }
  return new THREE.LatheGeometry(pts, 24);
}

const PLUME_FBM_GLSL = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm2(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 3; i++) {
    v += amp * noise2(p);
    p *= 2.07;
    amp *= 0.5;
  }
  return v;
}
`;

function createPlumeLayerMaterial(params: {
  coreColorHex: number;
  outerColorHex: number;
  intensity: number;
  isCore: boolean;
  isHydrolox: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uExpansion: { value: 0 },
      uCoreColor: { value: new THREE.Color(params.coreColorHex) },
      uOuterColor: { value: new THREE.Color(params.outerColorHex) },
      uIntensity: { value: params.intensity },
      uIsCore: { value: params.isCore ? 1.0 : 0.0 },
      uIsHydrolox: { value: params.isHydrolox ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      uniform float uExpansion;
      uniform float uIsCore;
      varying vec2 vUv;
      varying vec3 vNormalV;

      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec3 displaced = position;
        float distFromNozzle = clamp(1.0 - uv.y, 0.0, 1.0);
        // Atmospheric-to-vacuum bell expansion widens outer flame downward as rocket climbs
        float widen = 1.0 + uExpansion * distFromNozzle * (uIsCore > 0.5 ? 0.35 : 1.15);
        float flutter = 1.0 + 0.07 * sin(uv.y * 22.0 + uTime * 38.0 + position.x * 24.0) * distFromNozzle;
        displaced.xz *= widen * flutter;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform float uExpansion;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      uniform float uIntensity;
      uniform float uIsCore;
      uniform float uIsHydrolox;
      varying vec2 vUv;
      varying vec3 vNormalV;
      ${PLUME_FBM_GLSL}

      void main() {
        // vUv.y = 1.0 at nozzle skirt, 0.0 at tail tip
        float axial = clamp(vUv.y, 0.0, 1.0);
        float radialFade = pow(clamp(abs(vNormalV.z), 0.0, 1.0), uIsCore > 0.5 ? 1.15 : 0.9);

        // Animated turbulent plasma vortices scrolling rapidly downstream
        float flow = fbm2(vec2(vUv.x * 9.0, axial * 6.0 + uTime * 13.0));
        float flowFine = fbm2(vec2(vUv.x * 18.0 + 2.1, axial * 11.0 + uTime * 21.0));
        float turb = flow * 0.6 + flowFine * 0.4;

        // Sharp decaying Mach shock diamonds along supersonic core (7 nodes fading downstream)
        float distDown = 1.0 - axial;
        float shockWave = 0.5 + 0.5 * sin(axial * 36.0 + uTime * 46.0 + turb * 1.2);
        float nodeDecay = exp(-distDown * 2.2) * smoothstep(0.14, 0.98, axial);
        float diamonds = pow(shockWave, 4.0) * nodeDecay * (uIsCore > 0.5 ? 1.0 : 0.25);

        float temp = clamp(pow(axial, uIsCore > 0.5 ? 1.15 : 1.75) * (0.72 + 0.42 * turb) + diamonds * 0.72, 0.0, 1.0);
        vec3 col;
        if (uIsHydrolox > 0.5) {
          // Vacuum Centaur hydrolox gradient: pale violet -> electric sky-blue -> white-hot throat
          vec3 cViolet = vec3(0.45, 0.42, 0.95);
          vec3 cCyan = vec3(0.28, 0.78, 1.0);
          vec3 cWhite = vec3(0.95, 0.98, 1.0);
          col = temp < 0.55 ? mix(cViolet, cCyan, temp / 0.55) : mix(cCyan, cWhite, (temp - 0.55) / 0.45);
        } else {
          // 4-stop RP-1/SRB blackbody temperature gradient: ember red -> orange -> yellow -> white-hot core
          vec3 cRed = vec3(0.85, 0.16, 0.04);
          vec3 cOrange = uOuterColor;
          vec3 cYellow = vec3(1.0, 0.85, 0.32);
          vec3 cWhite = uCoreColor;
          if (temp < 0.33) col = mix(cRed, cOrange, temp / 0.33);
          else if (temp < 0.68) col = mix(cOrange, cYellow, (temp - 0.33) / 0.35);
          else col = mix(cYellow, cWhite, (temp - 0.68) / 0.32);
        }
        col *= (0.72 + 0.65 * turb + 0.65 * diamonds) * uIntensity;

        float vacuumFade = 1.0 - 0.24 * uExpansion * (1.0 - axial);
        float tipFeather = smoothstep(0.0, uIsCore > 0.5 ? 0.32 : 0.54, axial + (turb - 0.5) * 0.22);
        float alpha = tipFeather * radialFade * vacuumFade * (uIsCore > 0.5 ? 0.95 : 0.65);

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

function createSparkStreamSystem(
  throatR: number,
  length: number,
  colorHex: number,
  count = 32,
): { points: THREE.Points; mat: THREE.ShaderMaterial; geom: THREE.BufferGeometry } {
  const geom = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const spreads = new Float32Array(count);
  const angles = new Float32Array(count);

  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3] = 0;
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = 0;
    phases[i] = rand();
    spreads[i] = 0.4 + rand() * 0.9;
    angles[i] = rand() * Math.PI * 2;
  }
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geom.setAttribute('aSpread', new THREE.BufferAttribute(spreads, 1));
  geom.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uExpansion: { value: 0 },
      uLength: { value: length * 1.15 },
      uRadius: { value: throatR * 1.45 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float aPhase;
      attribute float aSpread;
      attribute float aAngle;
      uniform float uTime;
      uniform float uExpansion;
      uniform float uLength;
      uniform float uRadius;
      varying float vLife;

      void main() {
        float life = fract(uTime * 2.6 + aPhase);
        vLife = life;
        float r = uRadius * aSpread * pow(life, 0.72) * (1.0 + uExpansion * 0.85);
        vec3 p = vec3(cos(aAngle) * r, -life * uLength, sin(aAngle) * r);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = clamp(2.8 * (1.0 - life * 0.6), 1.0, 4.5);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uColor;
      varying float vLife;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float glow = (1.0 - d * 2.0);
        float alpha = glow * glow * smoothstep(0.0, 0.1, vLife) * (1.0 - vLife);
        gl_FragColor = vec4(uColor * (1.3 - 0.5 * vLife), clamp(alpha, 0.0, 1.0));
        #include <logdepthbuf_fragment>
      }
    `,
  });

  const points = new THREE.Points(geom, mat);
  points.frustumCulled = false;
  return { points, mat, geom };
}

function createVolumetricPlume(params: {
  throatR: number;
  length: number;
  coreColorHex: number;
  outerColorHex: number;
  intensity: number;
  haloTex: THREE.Texture;
  isHydrolox?: boolean;
}): VolumetricPlumeRig {
  const group = new THREE.Group();
  const isHydrolox = Boolean(params.isHydrolox);

  const coreGeom = createVolumetricPlumeProfile(
    params.throatR * 0.85,
    params.throatR * 1.05,
    params.length * 0.85,
    0.78,
  );
  const coreMat = createPlumeLayerMaterial({
    coreColorHex: params.coreColorHex,
    outerColorHex: params.outerColorHex,
    intensity: params.intensity * 1.2,
    isCore: true,
    isHydrolox,
  });
  group.add(new THREE.Mesh(coreGeom, coreMat));

  const mantleGeom = createVolumetricPlumeProfile(
    params.throatR * 1.05,
    params.throatR * 1.95,
    params.length,
    0.66,
  );
  const mantleMat = createPlumeLayerMaterial({
    coreColorHex: params.coreColorHex,
    outerColorHex: params.outerColorHex,
    intensity: params.intensity * 0.9,
    isCore: false,
    isHydrolox,
  });
  group.add(new THREE.Mesh(mantleGeom, mantleMat));

  // Crossed axial streak planes fill internal volume from perpendicular views
  const streakGeom = new THREE.PlaneGeometry(params.throatR * 2.2, params.length * 0.88);
  streakGeom.translate(0, -params.length * 0.44, 0);
  const streakMat = createPlumeLayerMaterial({
    coreColorHex: params.coreColorHex,
    outerColorHex: params.outerColorHex,
    intensity: params.intensity * 0.65,
    isCore: true,
    isHydrolox,
  });
  const s1 = new THREE.Mesh(streakGeom, streakMat);
  const s2 = new THREE.Mesh(streakGeom, streakMat);
  s2.rotation.y = Math.PI / 2;
  group.add(s1, s2);

  // GPU exhaust spark embers streaming rapidly aft
  const sparks = createSparkStreamSystem(
    params.throatR,
    params.length,
    isHydrolox ? 0x7dd3fc : 0xffbe55,
    isHydrolox ? 20 : 34,
  );
  group.add(sparks.points);

  const haloMat = new THREE.SpriteMaterial({
    map: params.haloTex,
    color: params.outerColorHex,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, -params.throatR * 0.6, 0);
  const haloScale = params.throatR * 5.6;
  halo.scale.set(haloScale, haloScale * 1.2, 1);
  group.add(halo);

  const dispose = () => {
    coreGeom.dispose();
    mantleGeom.dispose();
    streakGeom.dispose();
    coreMat.dispose();
    mantleMat.dispose();
    streakMat.dispose();
    sparks.geom.dispose();
    sparks.mat.dispose();
    haloMat.dispose();
  };

  return { group, coreMat, mantleMat, streakMat, sparkMat: sparks.mat, halo, dispose };
}

/**
 * Builds an illustrative multi-stage 3D orbital launch vehicle (~1.0 unit tall along +Y)
 * with hull textures, parabolic bell nozzles, Mach-diamond GLSL plumes, staging rings,
 * dynamic ascent trail ribbon, and deterministic stage separation in [0, 1].
 */
export function createLaunchRocketRig(): LaunchRocketRig {
  const root = new THREE.Group();
  root.visible = false;

  const titanTex = createHullTexture('titan');
  const atlasTex = createHullTexture('atlas');
  const deltaTex = createHullTexture('delta');
  const upperTex = createHullTexture('upper');
  const plumeHaloTex = createSoftGlowSpriteTexture();

  const coreBodyMat = new THREE.MeshStandardMaterial({
    map: titanTex,
    roughness: 0.42,
    metalness: 0.25,
  });
  const boosterBodyMat = new THREE.MeshStandardMaterial({
    map: titanTex,
    roughness: 0.38,
    metalness: 0.22,
  });
  const whiteHullMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    roughness: 0.34,
    metalness: 0.14,
  });
  const upperStageMat = new THREE.MeshStandardMaterial({
    map: upperTex,
    roughness: 0.32,
    metalness: 0.65,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.85,
  });
  const nozzleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.82,
    side: THREE.DoubleSide,
  });
  const innerThroatMat = new THREE.MeshBasicMaterial({
    color: 0xffd18a,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.6,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.26,
    metalness: 0.9,
  });

  // Subtle exhaust PointLight that warms the vehicle belly and staging fragments
  const exhaustLight = new THREE.PointLight(0xff9f38, 1.8, 0, 2);
  exhaustLight.position.set(0, -0.08, 0);
  root.add(exhaustLight);

  // ── 1. CORE FIRST STAGE (y = 0.05 .. 0.52) ────────────────────────────────────
  const coreGroup = new THREE.Group();
  const coreTank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.44, 22),
    coreBodyMat,
  );
  coreTank.position.y = 0.27;
  coreGroup.add(coreTank);

  const interstage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.07, 0.06, 22),
    darkMetalMat,
  );
  interstage.position.y = 0.51;
  coreGroup.add(interstage);

  const coreBell = new THREE.Mesh(createBellNozzleGeometry(0.03, 0.056, 0.062), nozzleMat);
  coreBell.position.y = 0.055;
  coreGroup.add(coreBell);

  const coreThroat = new THREE.Mesh(
    new THREE.CircleGeometry(0.044, 14),
    innerThroatMat,
  );
  coreThroat.rotation.x = Math.PI / 2;
  coreThroat.position.y = 0.002;
  coreGroup.add(coreThroat);

  const corePlume = createVolumetricPlume({
    throatR: 0.056,
    length: 0.82,
    coreColorHex: 0xfff8de,
    outerColorHex: 0xff7b1c,
    intensity: 1.55,
    haloTex: plumeHaloTex,
  });
  corePlume.group.position.y = 0.0;
  coreGroup.add(corePlume.group);
  root.add(coreGroup);

  // ── 2. SIDE BOOSTERS GROUP ────────────────────────────────────────────────────
  const boostersContainer = new THREE.Group();
  root.add(boostersContainer);
  let activeBoosters: BoosterEntry[] = [];

  const rebuildBoosters = (variant: LaunchVehicleVariant) => {
    for (const entry of activeBoosters) {
      entry.plume.dispose();
      entry.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      boostersContainer.remove(entry.group);
    }
    activeBoosters = [];

    if (variant === 'delta-iv-heavy') {
      coreBodyMat.map = deltaTex;
      boosterBodyMat.map = deltaTex;
    } else if (variant === 'atlas-v') {
      coreBodyMat.map = atlasTex;
      boosterBodyMat.map = whiteHullMat.map;
    } else {
      coreBodyMat.map = titanTex;
      boosterBodyMat.map = titanTex;
    }
    coreBodyMat.needsUpdate = true;
    boosterBodyMat.needsUpdate = true;

    const specs: Array<{ dirX: number; dirZ: number; rad: number; height: number }> =
      variant === 'atlas-v'
        ? [
            { dirX: 0.85, dirZ: 0.52, rad: 0.031, height: 0.34 },
            { dirX: -0.85, dirZ: 0.52, rad: 0.031, height: 0.34 },
            { dirX: 0.85, dirZ: -0.52, rad: 0.031, height: 0.34 },
            { dirX: -0.85, dirZ: -0.52, rad: 0.031, height: 0.34 },
          ]
        : variant === 'delta-iv-heavy'
          ? [
              { dirX: 1, dirZ: 0, rad: 0.064, height: 0.44 },
              { dirX: -1, dirZ: 0, rad: 0.064, height: 0.44 },
            ]
          : [
              { dirX: 1, dirZ: 0, rad: 0.05, height: 0.42 },
              { dirX: -1, dirZ: 0, rad: 0.05, height: 0.42 },
            ];

    for (const s of specs) {
      const bg = new THREE.Group();
      const baseOffsetDist = 0.072 + s.rad;
      bg.position.set(s.dirX * baseOffsetDist, 0, s.dirZ * baseOffsetDist);

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(s.rad, s.rad, s.height, 16),
        variant === 'atlas-v' ? whiteHullMat : boosterBodyMat,
      );
      body.position.y = 0.05 + s.height * 0.5;
      bg.add(body);

      // Forward nose cone
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(s.rad, s.rad * 2.1, 16),
        variant === 'atlas-v' ? whiteHullMat : boosterBodyMat,
      );
      cap.position.y = 0.05 + s.height + s.rad * 1.05;
      bg.add(cap);

      // Attach strut collars
      const strut = new THREE.Mesh(
        new THREE.BoxGeometry(s.rad * 1.1, 0.02, 0.025),
        darkMetalMat,
      );
      strut.position.set(-s.dirX * s.rad * 0.65, 0.36, -s.dirZ * s.rad * 0.65);
      bg.add(strut);

      const bell = new THREE.Mesh(
        createBellNozzleGeometry(s.rad * 0.52, s.rad * 0.85, 0.048),
        nozzleMat,
      );
      bell.position.y = 0.05;
      bg.add(bell);

      const bPlume = createVolumetricPlume({
        throatR: s.rad * 0.88,
        length: 0.66,
        coreColorHex: 0xfff6d0,
        outerColorHex: variant === 'delta-iv-heavy' ? 0xf97316 : 0xff8c1a,
        intensity: 1.45,
        haloTex: plumeHaloTex,
      });
      bPlume.group.position.y = 0.004;
      bg.add(bPlume.group);

      boostersContainer.add(bg);
      activeBoosters.push({ group: bg, baseOffsetDist, dirX: s.dirX, dirZ: s.dirZ, plume: bPlume });
    }
  };

  // ── 3. UPPER STAGE / CENTAUR (y = 0.54 .. 0.72) ───────────────────────────────
  const upperGroup = new THREE.Group();
  const upperTank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.064, 0.18, 22),
    upperStageMat,
  );
  upperTank.position.y = 0.63;
  upperGroup.add(upperTank);

  const upperBell = new THREE.Mesh(
    createBellNozzleGeometry(0.022, 0.044, 0.052),
    nozzleMat,
  );
  upperBell.position.y = 0.54;
  upperGroup.add(upperBell);

  const upperPlume = createVolumetricPlume({
    throatR: 0.046,
    length: 0.62,
    coreColorHex: 0xe0f2fe,
    outerColorHex: 0x38bdf8,
    intensity: 1.55,
    haloTex: plumeHaloTex,
    isHydrolox: true,
  });
  upperPlume.group.position.y = 0.49;
  upperGroup.add(upperPlume.group);
  root.add(upperGroup);

  // ── 4. SPLIT PAYLOAD FAIRING (y = 0.72 .. 1.00) ───────────────────────────────
  const fairingLeft = new THREE.Group();
  const fairingRight = new THREE.Group();

  const buildFairingHalf = (halfSign: 1 | -1, target: THREE.Group) => {
    const startPhi = halfSign > 0 ? -Math.PI / 2 : Math.PI / 2;
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.14, 16, 1, false, startPhi, Math.PI),
      whiteHullMat,
    );
    cyl.position.y = 0.79;
    target.add(cyl);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 0.14, 16, 1, false, startPhi, Math.PI),
      whiteHullMat,
    );
    cone.position.y = 0.93;
    target.add(cone);

    const capWall = new THREE.Mesh(new THREE.PlaneGeometry(0.132, 0.14), darkMetalMat);
    capWall.position.set(0, 0.79, 0);
    capWall.rotation.y = halfSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    target.add(capWall);
  };

  buildFairingHalf(1, fairingLeft);
  buildFairingHalf(-1, fairingRight);
  root.add(fairingLeft, fairingRight);

  // ── 5. ILLUSTRATIVE PAYLOAD SPACECRAFT CAPSULE (y = 0.73 .. 0.87) ─────────────
  const payloadGroup = new THREE.Group();
  const scBus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.04, 0.06, 10),
    goldFoilMat,
  );
  scBus.position.y = 0.76;
  payloadGroup.add(scBus);

  const scDish = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.018, 0.025, 16),
    whiteHullMat,
  );
  scDish.position.y = 0.805;
  payloadGroup.add(scDish);

  for (const s of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 0.024), silverMat);
    fin.position.set(s * 0.052, 0.76, 0);
    payloadGroup.add(fin);
  }
  root.add(payloadGroup);

  // ── 6. STAGING SEPARATION PUFF RING ───────────────────────────────────────────
  const puffMat = new THREE.MeshBasicMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const puffRing = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.14, 24), puffMat);
  puffRing.rotation.x = Math.PI / 2;
  root.add(puffRing);

  // ── 7. CURVED ASCENT EXHAUST TRAIL LINE (in scene space) ──────────────────────
  const maxTrailVerts = 128;
  const trailGeom = new THREE.BufferGeometry();
  trailGeom.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array(maxTrailVerts * 3), 3),
  );
  trailGeom.setAttribute(
    'color',
    new THREE.BufferAttribute(new Float32Array(maxTrailVerts * 3), 3),
  );
  trailGeom.setDrawRange(0, 0);
  const trailMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailLine = new THREE.Line(trailGeom, trailMat);
  trailLine.frustumCulled = false;
  trailLine.visible = false;

  rebuildBoosters('titan-iiie');

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

  const update = (rawT: number, elapsedSec: number) => {
    const t = clamp01(rawT);
    const expansion = Math.min(1, t * 1.5);
    const updatePlumeUniforms = (plume: VolumetricPlumeRig, expVal: number) => {
      plume.coreMat.uniforms.uTime.value = elapsedSec;
      plume.mantleMat.uniforms.uTime.value = elapsedSec;
      plume.streakMat.uniforms.uTime.value = elapsedSec;
      plume.sparkMat.uniforms.uTime.value = elapsedSec;
      plume.coreMat.uniforms.uExpansion.value = expVal;
      plume.mantleMat.uniforms.uExpansion.value = expVal;
      plume.streakMat.uniforms.uExpansion.value = expVal;
      plume.sparkMat.uniforms.uExpansion.value = expVal;
    };

    updatePlumeUniforms(corePlume, expansion);
    updatePlumeUniforms(upperPlume, 0.85);
    for (const b of activeBoosters) {
      updatePlumeUniforms(b.plume, expansion * 0.7);
    }

    const flicker =
      0.9 + 0.1 * Math.sin(elapsedSec * 52.0) * Math.cos(elapsedSec * 31.0);
    const stageFadeScale = t < 0.86 ? 1 : Math.max(0.001, 1 - (t - 0.86) / 0.14);

    // Boosters: attached 0..0.25, burn 0.004..0.25, separate 0.25..0.60
    const boosterBurn = t > 0.004 && t < 0.25;
    const bSep = clamp01((t - 0.25) / 0.35);
    for (const b of activeBoosters) {
      const radialDrift = bSep * bSep * 0.42;
      b.group.position.set(
        b.dirX * (b.baseOffsetDist + radialDrift),
        -(bSep * bSep) * 0.68,
        b.dirZ * (b.baseOffsetDist + radialDrift),
      );
      b.group.rotation.set(bSep * 0.35 * b.dirZ, 0, -bSep * 0.65 * b.dirX);
      b.group.scale.setScalar(stageFadeScale);
      b.plume.group.visible = boosterBurn;
      if (boosterBurn) {
        b.plume.group.scale.set(1, flicker, 1);
      }
    }

    // Core First Stage: burns 0.004..0.44, separates 0.44..0.85
    const coreBurn = t > 0.004 && t < 0.44;
    const cSep = clamp01((t - 0.44) / 0.42);
    coreGroup.position.set(0, -(cSep * cSep) * 0.85, 0);
    coreGroup.rotation.set(cSep * 0.35, 0, cSep * 0.42);
    coreGroup.scale.setScalar(stageFadeScale);
    corePlume.group.visible = coreBurn;
    coreThroat.visible = coreBurn;
    if (coreBurn) {
      corePlume.group.scale.set(1, flicker, 1);
    }

    // Upper Stage: burns 0.45..0.72, separates 0.72..1.00
    const upperBurn = t >= 0.45 && t < 0.72;
    const uSep = clamp01((t - 0.72) / 0.28);
    upperGroup.position.set(0, -(uSep * uSep) * 0.48, 0);
    upperGroup.rotation.set(-uSep * 0.25, 0, uSep * 0.18);
    upperGroup.scale.setScalar(stageFadeScale);
    upperPlume.group.visible = upperBurn;
    if (upperBurn) {
      upperPlume.group.scale.set(1, flicker, 1);
    }

    // Illuminating exhaust glow light
    exhaustLight.visible = coreBurn || boosterBurn || upperBurn;
    if (upperBurn) {
      exhaustLight.color.setHex(0x60a5fa);
      exhaustLight.intensity = 1.4;
      exhaustLight.position.set(0, 0.44, 0);
    } else {
      exhaustLight.color.setHex(0xff9f38);
      exhaustLight.intensity = boosterBurn ? 2.2 : 1.7;
      exhaustLight.position.set(0, -0.06, 0);
    }

    // Fairing Jettison: opens 0.50..0.84
    const fSep = clamp01((t - 0.50) / 0.34);
    const fScale = Math.max(0.001, (1 - fSep * 0.6) * stageFadeScale);
    fairingLeft.position.set(fSep * 0.36, -(fSep * fSep) * 0.38, 0);
    fairingLeft.rotation.set(0, 0, -fSep * 1.05);
    fairingLeft.scale.setScalar(fScale);
    fairingRight.position.set(-fSep * 0.36, -(fSep * fSep) * 0.38, 0);
    fairingRight.rotation.set(0, 0, fSep * 1.05);
    fairingRight.scale.setScalar(fScale);

    // Payload Spacecraft Capsule: revealed inside open fairing at 0.50, separates at 0.72
    const pPush = clamp01((t - 0.72) / 0.28);
    payloadGroup.position.set(0, pPush * pPush * 0.40, 0);
    payloadGroup.visible = t >= 0.50 && t < 0.88;
    payloadGroup.scale.setScalar(t > 0.76 ? Math.max(0.001, 1 - (t - 0.76) / 0.12) : 1);

    // Subtle expanding stage-separation puff ring at milestone events
    const events: Array<{ t0: number; y: number }> = [
      { t0: 0.25, y: 0.32 },
      { t0: 0.44, y: 0.52 },
      { t0: 0.50, y: 0.74 },
      { t0: 0.72, y: 0.75 },
    ];
    let puffOpacity = 0;
    let puffScale = 1;
    let puffY = 0.5;
    for (const ev of events) {
      const dtEv = t - ev.t0;
      if (dtEv >= 0 && dtEv < 0.065) {
        const uEv = dtEv / 0.065;
        puffOpacity = (1 - uEv) * 0.55;
        puffScale = 1 + uEv * 2.4;
        puffY = ev.y;
        break;
      }
    }
    puffRing.visible = puffOpacity > 0.01;
    if (puffRing.visible) {
      puffMat.opacity = puffOpacity;
      puffRing.position.set(0, puffY, 0);
      puffRing.scale.setScalar(puffScale);
    }
  };

  const updateTrail = (points: THREE.Vector3[], visible: boolean) => {
    if (!visible || points.length < 2) {
      trailLine.visible = false;
      trailGeom.setDrawRange(0, 0);
      return;
    }
    trailLine.visible = true;
    const count = Math.min(points.length, maxTrailVerts);
    const posAttr = trailGeom.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = trailGeom.getAttribute('color') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;

    for (let i = 0; i < count; i++) {
      const p = points[i];
      const i3 = i * 3;
      posArr[i3] = p.x;
      posArr[i3 + 1] = p.y;
      posArr[i3 + 2] = p.z;
      const frac = count > 1 ? i / (count - 1) : 1;
      // Fade softly from warm amber vapor trail near launch pad -> hot white-gold at nozzle tail
      const alpha = Math.pow(frac, 1.5);
      colArr[i3] = alpha * 1.0;
      colArr[i3 + 1] = alpha * (0.45 + 0.45 * frac);
      colArr[i3 + 2] = alpha * (0.12 + 0.6 * Math.pow(frac, 2));
    }
    trailGeom.setDrawRange(0, count);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  };

  const dispose = () => {
    titanTex.dispose();
    atlasTex.dispose();
    deltaTex.dispose();
    upperTex.dispose();
    plumeHaloTex.dispose();
    coreBodyMat.dispose();
    boosterBodyMat.dispose();
    whiteHullMat.dispose();
    upperStageMat.dispose();
    silverMat.dispose();
    nozzleMat.dispose();
    innerThroatMat.dispose();
    darkMetalMat.dispose();
    goldFoilMat.dispose();
    corePlume.dispose();
    upperPlume.dispose();
    puffMat.dispose();
    trailMat.dispose();
    trailGeom.dispose();
    for (const entry of activeBoosters) {
      entry.plume.dispose();
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, trailLine, setVariant: rebuildBoosters, update, updateTrail, dispose };
}
