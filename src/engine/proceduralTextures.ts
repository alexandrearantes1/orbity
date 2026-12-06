import * as THREE from 'three';
import { CONTINENT_POLYGONS } from './continentsData';

// Fast deterministic hash + 2D value noise + fBM
function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x: number, y: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

/**
 * Tileable spherical fBM using 3D direction projected into periodic domain.
 */
function sphereFbm(lonRad: number, latRad: number, scale: number, octaves = 5): number {
  const cosLat = Math.cos(latRad);
  const x = Math.cos(lonRad) * cosLat * scale + 13.7;
  const y = Math.sin(lonRad) * cosLat * scale + 29.1;
  const z = Math.sin(latRad) * scale + 7.3;
  return 0.5 * fbm(x + z * 0.71, y - z * 0.53, octaves) + 0.5 * fbm(y + x * 0.41, z * 1.13, octaves);
}

function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export interface EarthTextureSet {
  albedoMap: THREE.CanvasTexture;
  specularMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  nightLightsMap: THREE.CanvasTexture;
  cloudsMap: THREE.CanvasTexture;
}

export interface MoonTextureSet {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function createEarthTextures(): EarthTextureSet {
  const W = 1024;
  const H = 512;

  // 1. Rasterize continent polygons onto an offscreen mask canvas
  const maskCanvas = createCanvas(W, H);
  const maskCtx = maskCanvas.getContext('2d')!;
  maskCtx.fillStyle = '#000000';
  maskCtx.fillRect(0, 0, W, H);
  maskCtx.fillStyle = '#ffffff';

  for (const poly of CONTINENT_POLYGONS) {
    maskCtx.beginPath();
    poly.forEach(([lon, lat], idx) => {
      const x = ((lon + 180) / 360) * W;
      const y = ((90 - lat) / 180) * H;
      if (idx === 0) maskCtx.moveTo(x, y);
      else maskCtx.lineTo(x, y);
    });
    maskCtx.closePath();
    maskCtx.fill();
  }

  // Blur the coastline mask slightly so fBM can carve natural organic fjords/bays/islands
  const blurCanvas = createCanvas(W, H);
  const blurCtx = blurCanvas.getContext('2d')!;
  blurCtx.filter = 'blur(5px)';
  blurCtx.drawImage(maskCanvas, 0, 0);
  const maskData = blurCtx.getImageData(0, 0, W, H).data;

  // Prepare output canvases
  const albedoCanvas = createCanvas(W, H);
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(W, H);

  const specCanvas = createCanvas(W, H);
  const specCtx = specCanvas.getContext('2d')!;
  const specImg = specCtx.createImageData(W, H);

  const bumpCanvas = createCanvas(W, H);
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(W, H);

  const nightCanvas = createCanvas(W, H);
  const nightCtx = nightCanvas.getContext('2d')!;
  const nightImg = nightCtx.createImageData(W, H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const latDeg = 90 - v * 180;
    const latRad = (latDeg * Math.PI) / 180;
    const absLat = Math.abs(latDeg);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const lonDeg = u * 360 - 180;
      const lonRad = (lonDeg * Math.PI) / 180;
      const idx = (y * W + x) * 4;

      const rawMask = maskData[idx] / 255;
      const coastDetail = sphereFbm(lonRad, latRad, 6.5, 5);
      const fineNoise = sphereFbm(lonRad + 1.1, latRad - 0.5, 18.0, 4);

      // Perturb coastline cleanly while keeping continents faithful
      const landSignal = rawMask + (coastDetail - 0.5) * 0.34 + (fineNoise - 0.5) * 0.1;
      const isLand = landSignal > 0.48;

      let r = 0;
      let g = 0;
      let b = 0;
      let spec = 0;
      let bump = 128;
      let nightR = 0;
      let nightG = 0;
      let nightB = 0;

      if (!isLand) {
        // Ocean bathymetry: continental shelves brighter turquoise-navy, abyssal plains deep cobalt
        const shelf = Math.max(0, Math.min(1, (landSignal - 0.15) / 0.33));
        const oceanWave = coastDetail * 0.15;
        r = Math.round(7 + shelf * 18 + oceanWave * 8);
        g = Math.round(28 + shelf * 46 + oceanWave * 16);
        b = Math.round(76 + shelf * 56 + oceanWave * 22);
        spec = 225;
        bump = 110;

        // Sea ice near poles
        const iceThreshold = 76 + (coastDetail - 0.5) * 8;
        if (absLat > iceThreshold) {
          const iceBlend = Math.min(1, (absLat - iceThreshold) / 6);
          r = Math.round(r * (1 - iceBlend) + 215 * iceBlend);
          g = Math.round(g * (1 - iceBlend) + 228 * iceBlend);
          b = Math.round(b * (1 - iceBlend) + 240 * iceBlend);
          spec = Math.round(spec * (1 - iceBlend) + 70 * iceBlend);
        }
      } else {
        // Land elevation & biomes
        const elev = Math.max(0, Math.min(1, (landSignal - 0.48) * 1.6 + fineNoise * 0.42));
        const aridNoise = sphereFbm(lonRad + 3.2, latRad + 1.4, 4.2, 4);

        // Desert belts: Sahara/Arabia (15-33N), Australia/Namib/Atacama (15-30S), Central Asia
        const subTropics = Math.exp(-Math.pow((absLat - 24) / 11, 2));
        const saharaBoost =
          lonDeg > -16 && lonDeg < 62 && latDeg > 12 && latDeg < 34 ? 0.55 : 0;
        const outbackBoost =
          lonDeg > 114 && lonDeg < 146 && latDeg > -31 && latDeg < -18 ? 0.45 : 0;
        const aridity = Math.max(
          0,
          Math.min(1, subTropics * 0.65 + saharaBoost + outbackBoost + (aridNoise - 0.45) * 0.6),
        );

        // Lush forest base
        const forestR = 32 + fineNoise * 24;
        const forestG = 78 + fineNoise * 36;
        const forestB = 34 + fineNoise * 16;

        // Arid sand/ochre
        const desertR = 168 + fineNoise * 28;
        const desertG = 138 + fineNoise * 24;
        const desertB = 96 + fineNoise * 18;

        r = forestR * (1 - aridity) + desertR * aridity;
        g = forestG * (1 - aridity) + desertG * aridity;
        b = forestB * (1 - aridity) + desertB * aridity;

        // High mountain rock & snow
        if (elev > 0.62) {
          const m = Math.min(1, (elev - 0.62) / 0.35);
          r = r * (1 - m) + 128 * m;
          g = g * (1 - m) + 124 * m;
          b = b * (1 - m) + 118 * m;
        }
        // Polar & alpine snow/ice
        const polarSnow = Math.max(
          0,
          Math.min(1, (absLat - (64 + (coastDetail - 0.5) * 8)) / 8),
        );
        const alpineSnow = Math.max(0, Math.min(1, (elev - 0.84) / 0.14));
        const snow = Math.max(polarSnow, alpineSnow);
        r = Math.round(r * (1 - snow) + 232 * snow);
        g = Math.round(g * (1 - snow) + 238 * snow);
        b = Math.round(b * (1 - snow) + 245 * snow);

        spec = Math.round(18 + snow * 40);
        bump = Math.round(130 + elev * 120);

        // Night-side city lights: coastal & temperate belts, avoiding deep desert & Antarctica
        const coastProximity = Math.max(0, 1 - Math.abs(landSignal - 0.54) * 5.0);
        const popLat = Math.exp(-Math.pow((Math.abs(latDeg - 34) - 6) / 22, 2));
        const urbanCluster = sphereFbm(lonRad + 5.1, latRad - 2.3, 22.0, 4);
        const citySignal =
          (coastProximity * 0.65 + 0.35) *
          popLat *
          (1 - snow * 0.95) *
          (1 - aridity * 0.7) *
          Math.max(0, (urbanCluster - 0.53) / 0.25);

        if (absLat < 64 && citySignal > 0.14) {
          const intensity = Math.min(1, (citySignal - 0.14) * 1.8);
          nightR = Math.round(255 * intensity);
          nightG = Math.round(196 * intensity);
          nightB = Math.round(110 * intensity);
        }
      }

      albedoImg.data[idx] = Math.max(0, Math.min(255, r));
      albedoImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      albedoImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      albedoImg.data[idx + 3] = 255;

      specImg.data[idx] = spec;
      specImg.data[idx + 1] = spec;
      specImg.data[idx + 2] = spec;
      specImg.data[idx + 3] = 255;

      bumpImg.data[idx] = bump;
      bumpImg.data[idx + 1] = bump;
      bumpImg.data[idx + 2] = bump;
      bumpImg.data[idx + 3] = 255;

      nightImg.data[idx] = nightR;
      nightImg.data[idx + 1] = nightG;
      nightImg.data[idx + 2] = nightB;
      nightImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  specCtx.putImageData(specImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  nightCtx.putImageData(nightImg, 0, 0);

  // 2. Swirling atmospheric clouds map
  const CW = 1024;
  const CH = 512;
  const cloudCanvas = createCanvas(CW, CH);
  const cloudCtx = cloudCanvas.getContext('2d')!;
  const cloudImg = cloudCtx.createImageData(CW, CH);

  for (let y = 0; y < CH; y++) {
    const v = y / CH;
    const latRad = (0.5 - v) * Math.PI;
    // Slightly more cloud bands in ITCZ (equator) and mid-latitude storm tracks (~50 deg)
    const latBand =
      0.08 * Math.exp(-Math.pow(latRad / 0.25, 2)) +
      0.1 * Math.exp(-Math.pow((Math.abs(latRad) - 0.88) / 0.28, 2));

    for (let x = 0; x < CW; x++) {
      const u = x / CW;
      const lonRad = (u - 0.5) * Math.PI * 2;
      const idx = (y * CW + x) * 4;

      const swirl = sphereFbm(lonRad, latRad, 3.2, 3);
      const cloud = sphereFbm(
        lonRad + swirl * 0.55,
        latRad + (swirl - 0.5) * 0.22,
        7.5,
        5,
      );
      const density = Math.max(0, Math.min(1, (cloud + latBand - 0.49) * 2.5));

      cloudImg.data[idx] = 248;
      cloudImg.data[idx + 1] = 251;
      cloudImg.data[idx + 2] = 255;
      cloudImg.data[idx + 3] = Math.round(density * 235);
    }
  }
  cloudCtx.putImageData(cloudImg, 0, 0);

  const makeTex = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: makeTex(albedoCanvas, true),
    specularMap: makeTex(specCanvas, false),
    bumpMap: makeTex(bumpCanvas, false),
    nightLightsMap: makeTex(nightCanvas, true),
    cloudsMap: makeTex(cloudCanvas, true),
  };
}

// Major nearside lunar maria (lonDeg, latDeg, radiusDeg, darkness)
const LUNAR_MARIA: Array<[number, number, number, number]> = [
  [-40, 18, 26, 0.36], // Oceanus Procellarum
  [-18, 34, 17, 0.38], // Mare Imbrium
  [18, 26, 12, 0.36],  // Mare Serenitatis
  [31, 9, 13, 0.35],   // Mare Tranquillitatis
  [48, -1, 10, 0.32],  // Mare Fecunditatis
  [33, -15, 9, 0.33],  // Mare Nectaris
  [59, 17, 8, 0.35],   // Mare Crisium
  [-22, -23, 10, 0.32],// Mare Nubium
  [-38, -24, 8, 0.33], // Mare Humorum
  [-5, 48, 13, 0.3],   // Mare Frigoris
];

// Prominent rayed craters (lonDeg, latDeg, radiusDeg)
const LUNAR_RAY_CRATERS: Array<[number, number, number]> = [
  [-11, -43, 3.8], // Tycho
  [-20, 10, 4.2],  // Copernicus
  [-38, 8, 2.8],   // Kepler
  [-47, 24, 2.5],  // Aristarchus
];

export function createMoonTextures(): MoonTextureSet {
  const W = 1024;
  const H = 512;

  const albedoCanvas = createCanvas(W, H);
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(W, H);

  const bumpCanvas = createCanvas(W, H);
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(W, H);

  // Pre-generate deterministic crater field
  const craters: Array<{ lon: number; lat: number; rRad: number; depth: number }> = [];
  for (let i = 0; i < 320; i++) {
    const lon = (hash2(i * 1.7, 3.1) * 360 - 180) * (Math.PI / 180);
    const lat = (hash2(i * 2.3, 9.7) * 160 - 80) * (Math.PI / 180);
    const rDeg = 0.8 + Math.pow(hash2(i * 4.1, 5.9), 2.8) * 11;
    craters.push({
      lon,
      lat,
      rRad: (rDeg * Math.PI) / 180,
      depth: 0.4 + hash2(i * 7.3, 1.2) * 0.6,
    });
  }

  for (let y = 0; y < H; y++) {
    const v = y / H;
    const latDeg = 90 - v * 180;
    const latRad = (latDeg * Math.PI) / 180;
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const lonDeg = u * 360 - 180;
      const lonRad = (lonDeg * Math.PI) / 180;
      const idx = (y * W + x) * 4;

      const regolith = sphereFbm(lonRad, latRad, 9.0, 5);
      const micro = sphereFbm(lonRad + 4.2, latRad - 1.7, 26.0, 4);

      // Highland base albedo (~0.62 - 0.75)
      let albedo = 0.56 + regolith * 0.18 + (micro - 0.5) * 0.08;
      let height = 0.52 + (regolith - 0.5) * 0.28 + (micro - 0.5) * 0.14;

      // Darken maria basins
      for (const [mLon, mLat, mRad, mDark] of LUNAR_MARIA) {
        const dLon = (lonDeg - mLon) * cosLat;
        const dLat = latDeg - mLat;
        const dist = Math.hypot(dLon, dLat) + (regolith - 0.5) * 6.5;
        if (dist < mRad) {
          const factor = smoothstep(1 - dist / mRad);
          albedo -= factor * mDark;
          height -= factor * 0.14;
        }
      }

      // Ejecta rays around Tycho / Copernicus
      for (const [rLon, rLat, rRad] of LUNAR_RAY_CRATERS) {
        const dLon = (lonDeg - rLon) * cosLat;
        const dLat = latDeg - rLat;
        const dist = Math.hypot(dLon, dLat);
        if (dist < rRad * 6.5) {
          const angle = Math.atan2(dLat, dLon);
          const rayStreak = Math.pow(0.5 + 0.5 * Math.sin(angle * 11 + micro * 3.0), 3);
          const falloff = Math.max(0, 1 - dist / (rRad * 6.5));
          albedo += rayStreak * falloff * 0.16;
        }
      }

      // Crater depressions and raised rims
      for (const c of craters) {
        if (Math.abs(latRad - c.lat) > c.rRad * 1.4) continue;
        const dAng = Math.acos(
          Math.max(
            -1,
            Math.min(
              1,
              sinLat * Math.sin(c.lat) + cosLat * Math.cos(c.lat) * Math.cos(lonRad - c.lon),
            ),
          ),
        );
        const norm = dAng / c.rRad;
        if (norm < 1.35) {
          if (norm < 0.85) {
            const bowl = 1 - Math.pow(norm / 0.85, 2);
            height -= bowl * 0.18 * c.depth;
            albedo -= bowl * 0.04;
          } else {
            const rim = Math.exp(-Math.pow((norm - 1.0) / 0.16, 2));
            height += rim * 0.14 * c.depth;
            albedo += rim * 0.07;
          }
        }
      }

      const lum = Math.max(25, Math.min(242, Math.round(albedo * 255)));
      const bVal = Math.max(0, Math.min(255, Math.round(height * 255)));

      // Subtle warm-grey lunar regolith tint
      albedoImg.data[idx] = lum;
      albedoImg.data[idx + 1] = Math.round(lum * 0.99);
      albedoImg.data[idx + 2] = Math.round(lum * 0.97);
      albedoImg.data[idx + 3] = 255;

      bumpImg.data[idx] = bVal;
      bumpImg.data[idx + 1] = bVal;
      bumpImg.data[idx + 2] = bVal;
      bumpImg.data[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 8;

  return { albedoMap, bumpMap };
}

export function createSolarGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 252, 240, 1.0)');
  grad.addColorStop(0.12, 'rgba(255, 232, 165, 0.85)');
  grad.addColorStop(0.32, 'rgba(255, 178, 72, 0.35)');
  grad.addColorStop(0.65, 'rgba(255, 120, 30, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 90, 10, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
