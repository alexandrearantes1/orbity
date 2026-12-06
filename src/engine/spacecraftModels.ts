import * as THREE from 'three';

function createFoilBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  // Deterministic crinkled Kapton MLI foil height pattern
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const crinkle =
        Math.sin(x * 0.45 + Math.cos(y * 0.35) * 2.2) * 0.35 +
        Math.cos(y * 0.52 - Math.sin(x * 0.38) * 2.0) * 0.35 +
        (rand() - 0.5) * 0.3;
      const v = Math.max(0, Math.min(255, Math.round(128 + crinkle * 110)));
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

function createParabolicDish(
  radius: number,
  depth: number,
  mat: THREE.Material,
): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = t * radius;
    const y = t * t * depth;
    pts.push(new THREE.Vector2(r, y));
  }
  // LatheGeometry revolves around +Y; rotate +90° on X so dish opens toward +Z
  const geom = new THREE.LatheGeometry(pts, 40);
  geom.rotateX(Math.PI / 2);
  return new THREE.Mesh(geom, mat);
}

function createStrutBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geom = new THREE.CylinderGeometry(radius, radius, len, 6);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

export interface SpacecraftModelBundle {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds a multi-part 3D Voyager 1 / 2 spacecraft model with High-Gain Dish facing +Z.
 */
export function createVoyagerModel(variant: 1 | 2): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  const dishWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const darkBlanketMat = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    roughness: 0.72,
    metalness: 0.2,
    bumpMap: foilBump,
    bumpScale: 0.015,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf5b82e,
    roughness: 0.28,
    metalness: 0.88,
    bumpMap: foilBump,
    bumpScale: 0.02,
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.85,
  });
  const rtgMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f3a,
    roughness: 0.65,
    metalness: 0.45,
  });
  const opticsMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.9,
  });

  // 1. 3.7m High-Gain Parabolic Dish facing +Z
  const dish = createParabolicDish(0.54, 0.16, dishWhiteMat);
  dish.position.set(0, 0, 0.08);
  root.add(dish);

  // Feed horn & tripod struts in front of dish (+Z)
  const subReflector = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.065, 0.04, 16),
    silverMetalMat,
  );
  subReflector.rotation.x = Math.PI / 2;
  subReflector.position.set(0, 0, 0.42);
  root.add(subReflector);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.09, 16),
    silverMetalMat,
  );
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, 0, 0.12);
  root.add(hub);

  const apex = new THREE.Vector3(0, 0, 0.42);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const basePt = new THREE.Vector3(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.15);
    root.add(createStrutBetween(basePt, apex, 0.008, silverMetalMat));
  }

  // 2. Decagonal Bus behind the dish (-Z)
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.27, 0.27, 0.16, 10),
    darkBlanketMat,
  );
  bus.rotation.x = Math.PI / 2;
  bus.position.set(0, 0, -0.04);
  root.add(bus);

  const busGoldRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.276, 0.276, 0.045, 10),
    goldFoilMat,
  );
  busGoldRing.rotation.x = Math.PI / 2;
  busGoldRing.position.set(0, 0, -0.05);
  root.add(busGoldRing);

  // Iconic Voyager Golden Record mounted on the side facet of the decagonal bus
  const goldenRecord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.014, 24),
    goldFoilMat,
  );
  goldenRecord.rotation.z = Math.PI / 2;
  goldenRecord.position.set(0.275, 0.02, -0.04);
  root.add(goldenRecord);

  // 3. MHW-RTG Boom (3 stacked finned plutonium canisters)
  const rtgEnd = new THREE.Vector3(-0.76, -0.34, -0.08);
  root.add(createStrutBetween(new THREE.Vector3(-0.22, -0.1, -0.04), rtgEnd, 0.015, silverMetalMat));
  const rtgGroup = new THREE.Group();
  for (let c = 0; c < 3; c++) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.15, 12), rtgMat);
    can.position.set(0, c * 0.165 - 0.16, 0);
    rtgGroup.add(can);
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.006), rtgMat);
      fin.rotation.y = (f / 4) * Math.PI;
      fin.position.copy(can.position);
      rtgGroup.add(fin);
    }
  }
  rtgGroup.position.copy(rtgEnd);
  rtgGroup.rotation.z = 1.15;
  root.add(rtgGroup);

  // 4. Science Scan Platform Boom (opposite RTG)
  const scanTip = new THREE.Vector3(0.68, 0.26, -0.02);
  root.add(createStrutBetween(new THREE.Vector3(0.22, 0.08, -0.04), scanTip, 0.013, silverMetalMat));

  const scanHead = new THREE.Group();
  scanHead.position.copy(scanTip);
  scanHead.rotation.y = variant === 1 ? 0.35 : -0.25;

  const platformBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.12), darkBlanketMat);
  scanHead.add(platformBox);

  const issNarrow = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.18, 12), silverMetalMat);
  issNarrow.rotation.x = Math.PI / 2;
  issNarrow.position.set(-0.04, 0.04, 0.08);
  scanHead.add(issNarrow);

  const issLens = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 12), opticsMat);
  issLens.rotation.x = Math.PI / 2;
  issLens.position.set(-0.04, 0.04, 0.172);
  scanHead.add(issLens);

  const irisCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.11, 12), goldFoilMat);
  irisCylinder.rotation.z = Math.PI / 2;
  irisCylinder.position.set(0.06, -0.02, 0.04);
  scanHead.add(irisCylinder);
  root.add(scanHead);

  // 5. Long 13m Magnetometer Boom
  const magTip = new THREE.Vector3(0.14, -1.32, -0.18);
  const magBase = new THREE.Vector3(0.04, -0.24, -0.06);
  root.add(createStrutBetween(magBase, magTip, 0.008, silverMetalMat));
  root.add(
    createStrutBetween(
      new THREE.Vector3(0.1, -0.24, -0.06),
      magTip,
      0.006,
      silverMetalMat,
    ),
  );
  const magCan1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 8), goldFoilMat);
  magCan1.position.copy(magBase).lerp(magTip, 0.62);
  const magCan2 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.045, 8), silverMetalMat);
  magCan2.position.copy(magTip);
  root.add(magCan1, magCan2);

  // 6. Twin PRA / PWS Whip Antennas
  const whipBase = new THREE.Vector3(-0.06, 0.16, -0.1);
  root.add(createStrutBetween(whipBase, new THREE.Vector3(-0.62, 0.88, -0.26), 0.004, silverMetalMat));
  root.add(createStrutBetween(whipBase, new THREE.Vector3(0.45, 0.94, -0.26), 0.004, silverMetalMat));

  const dispose = () => {
    foilBump.dispose();
    dishWhiteMat.dispose();
    darkBlanketMat.dispose();
    goldFoilMat.dispose();
    silverMetalMat.dispose();
    rtgMat.dispose();
    opticsMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}

/**
 * Builds a multi-part 3D New Horizons spacecraft model:
 * Iconic gold-foil triangular body, 2.1m white High-Gain Dish facing +Z,
 * finned black GPHS-RTG, and LORRI/Ralph/Alice science instruments.
 */
export function createNewHorizonsModel(): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.28,
    metalness: 0.88,
    bumpMap: foilBump,
    bumpScale: 0.022,
  });
  const dishWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.34,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.84,
  });
  const rtgBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1e2229,
    roughness: 0.58,
    metalness: 0.45,
  });
  const opticsMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.9,
  });

  // 1. Gold-foil triangular "Grand Piano" spacecraft bus
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.46);
  shape.lineTo(-0.48, -0.34);
  shape.lineTo(0.48, -0.34);
  shape.closePath();

  const busGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  busGeom.translate(0, 0, -0.14);
  const bus = new THREE.Mesh(busGeom, goldFoilMat);
  root.add(bus);

  // 2. 2.1m White High-Gain Antenna Dish facing +Z
  const dish = createParabolicDish(0.46, 0.13, dishWhiteMat);
  dish.position.set(0, -0.02, 0.07);
  root.add(dish);

  const feed = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.055, 0.04, 16),
    silverMat,
  );
  feed.rotation.x = Math.PI / 2;
  feed.position.set(0, -0.02, 0.34);
  root.add(feed);

  const apex = new THREE.Vector3(0, -0.02, 0.34);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    root.add(
      createStrutBetween(
        new THREE.Vector3(Math.cos(a) * 0.28, -0.02 + Math.sin(a) * 0.28, 0.13),
        apex,
        0.008,
        silverMat,
      ),
    );
  }

  // Secondary Medium-Gain Dish stacked right on top of feed
  const mgaDish = createParabolicDish(0.09, 0.03, dishWhiteMat);
  mgaDish.position.set(0, -0.02, 0.36);
  root.add(mgaDish);

  // 3. Finned Black GPHS-RTG extending from the upper apex
  const rtgGroup = new THREE.Group();
  const rtgCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.082, 0.44, 12),
    rtgBlackMat,
  );
  rtgGroup.add(rtgCore);
  for (let f = 0; f < 4; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.4, 0.008), rtgBlackMat);
    fin.rotation.y = (f / 4) * Math.PI;
    rtgGroup.add(fin);
  }
  rtgGroup.position.set(-0.22, 0.56, -0.05);
  rtgGroup.rotation.z = 0.52;
  root.add(rtgGroup);

  // 4. Science Instruments (LORRI telephoto telescope, Ralph/MVIC, Alice, PEPSSI)
  const lorriBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.058, 0.26, 16),
    dishWhiteMat,
  );
  lorriBarrel.rotation.z = Math.PI / 2;
  lorriBarrel.position.set(0.36, -0.18, -0.04);
  root.add(lorriBarrel);

  const lorriLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.015, 16),
    opticsMat,
  );
  lorriLens.rotation.z = Math.PI / 2;
  lorriLens.position.set(0.492, -0.18, -0.04);
  root.add(lorriLens);

  const ralphBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.12, 0.14),
    silverMat,
  );
  ralphBox.position.set(0.28, -0.02, -0.06);
  root.add(ralphBox);

  const aliceBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.15, 0.11),
    rtgBlackMat,
  );
  aliceBox.position.set(-0.34, -0.22, -0.05);
  root.add(aliceBox);

  const dispose = () => {
    foilBump.dispose();
    goldFoilMat.dispose();
    dishWhiteMat.dispose();
    silverMat.dispose();
    rtgBlackMat.dispose();
    opticsMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}

/**
 * Builds a multi-part 3D Parker Solar Probe model:
 * Iconic hexagonal white ceramic TPS heat shield facing +Z (always toward Sun),
 * carbon-composite backing, cooling radiator collar, hexagonal MLI bus inside
 * the umbra shadow cone, angled photovoltaic wings, 4 FIELDS whip antennas,
 * Solar Probe Cup on shield rim, and aft magnetometer boom.
 */
export function createParkerSolarProbeModel(): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  // Keep white ceramic slightly below 0.90 linear brightness to avoid UnrealBloom blowout
  const tpsWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf5,
    roughness: 0.42,
    metalness: 0.04,
  });
  const tpsCarbonMat = new THREE.MeshStandardMaterial({
    color: 0x1f252e,
    roughness: 0.62,
    metalness: 0.35,
  });
  const silverBusMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.3,
    metalness: 0.85,
  });
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.32,
    metalness: 0.85,
    bumpMap: foilBump,
    bumpScale: 0.02,
  });
  const solarCellMat = new THREE.MeshStandardMaterial({
    color: 0x172b59,
    roughness: 0.16,
    metalness: 0.88,
  });
  const whipMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.92,
  });
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  // 1. Hexagonal TPS Heat Shield (+Z face aimed at the Sun)
  const shieldFront = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.54, 0.028, 6),
    tpsWhiteMat,
  );
  shieldFront.rotation.x = Math.PI / 2;
  shieldFront.position.set(0, 0, 0.44);
  root.add(shieldFront);

  const shieldCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.52, 0.045, 6),
    tpsCarbonMat,
  );
  shieldCore.rotation.x = Math.PI / 2;
  shieldCore.position.set(0, 0, 0.402);
  root.add(shieldCore);

  // 6 titanium hex truss struts linking TPS shield to forward spacecraft adapter
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const shieldAnchor = new THREE.Vector3(Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.38);
    const busAnchor = new THREE.Vector3(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.22);
    root.add(createStrutBetween(shieldAnchor, busAnchor, 0.014, silverBusMat));
  }

  // 2. Solar Probe Cup (Faraday Cup peeking past +Y shield rim into the solar wind)
  const cupArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.16, 0.03),
    whipMat,
  );
  cupArm.position.set(0, 0.54, 0.37);
  root.add(cupArm);
  const faradayCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.034, 0.08, 12),
    whipMat,
  );
  faradayCup.rotation.x = Math.PI / 2;
  faradayCup.position.set(0, 0.60, 0.43);
  root.add(faradayCup);

  // 3. 4 FIELDS Electric-Field Whip Antennas extending forward from behind the shield
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const base = new THREE.Vector3(Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0.36);
    const tip = new THREE.Vector3(Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0.72);
    root.add(createStrutBetween(base, tip, 0.006, whipMat));
  }

  // 4. Cooling System Radiator Collar & Hexagonal Bus inside Shadow Cone
  const radiatorRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.28, 0.08, 12),
    silverBusMat,
  );
  radiatorRing.rotation.x = Math.PI / 2;
  radiatorRing.position.set(0, 0, 0.19);
  root.add(radiatorRing);

  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.22, 0.44, 6),
    foilMat,
  );
  bus.rotation.x = Math.PI / 2;
  bus.position.set(0, 0, -0.05);
  root.add(bus);

  // Side silver radiator panels
  for (const s of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.26, 0.34), silverBusMat);
    panel.position.set(s * 0.22, 0, -0.04);
    root.add(panel);
  }

  // 5. Twin Actively-Cooled Solar Array Wings (angled back in shadow cone with tips exposed)
  for (const s of [-1, 1]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(s * 0.24, 0, -0.08);
    wingPivot.rotation.y = s * -0.45; // swept back along -Z
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), silverBusMat);
    arm.position.set(s * 0.07, 0, 0);
    wingPivot.add(arm);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.014), solarCellMat);
    blade.position.set(s * 0.30, 0, 0);
    blade.rotation.x = 0.25;
    wingPivot.add(blade);
    root.add(wingPivot);
  }

  // 6. High-Gain Ka-Band Dish mounted on lower bus side
  const hgaMount = new THREE.Group();
  hgaMount.position.set(0.0, -0.27, -0.14);
  hgaMount.rotation.x = Math.PI * 0.42;
  const hgaDish = createParabolicDish(0.14, 0.04, dishMat);
  hgaMount.add(hgaDish);
  root.add(hgaMount);

  // 7. Trailing Magnetometer Boom (-Z direction, shielded in deep shadow)
  const boomBase = new THREE.Vector3(0, 0.02, -0.26);
  const boomTip = new THREE.Vector3(0, 0.04, -0.92);
  root.add(createStrutBetween(boomBase, boomTip, 0.011, silverBusMat));

  const magMid = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.07), tpsCarbonMat);
  magMid.position.set(0, 0.03, -0.62);
  root.add(magMid);

  const magTip = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.09, 10), tpsCarbonMat);
  magTip.rotation.x = Math.PI / 2;
  magTip.position.set(0, 0.04, -0.92);
  root.add(magTip);

  const dispose = () => {
    foilBump.dispose();
    tpsWhiteMat.dispose();
    tpsCarbonMat.dispose();
    silverBusMat.dispose();
    foilMat.dispose();
    solarCellMat.dispose();
    whipMat.dispose();
    dishMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}

/**
 * Builds a multi-part 3D Cassini–Huygens orbiter + lander model with HGA facing +Z.
 */
export function createCassiniHuygensModel(): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  const dishWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.34,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf4b938,
    roughness: 0.28,
    metalness: 0.88,
    bumpMap: foilBump,
    bumpScale: 0.022,
  });
  const copperAeroshellMat = new THREE.MeshStandardMaterial({
    color: 0xd99b42,
    roughness: 0.36,
    metalness: 0.72,
    bumpMap: foilBump,
    bumpScale: 0.015,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.56,
    metalness: 0.65,
  });
  const silverBusMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.32,
    metalness: 0.84,
  });
  const opticBlueMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.2,
    metalness: 0.6,
    emissive: new THREE.Color(0x0c4a6e),
    emissiveIntensity: 0.4,
  });

  // 1. 4.0m High-Gain Parabolic Dish facing +Z
  const hga = createParabolicDish(0.62, 0.16, dishWhiteMat);
  hga.position.z = 0.36;
  root.add(hga);

  // Feed tripod + Ka/X subreflector + low-gain boom
  const feedOrigin = new THREE.Vector3(0, 0, 0.68);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const rim = new THREE.Vector3(Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.44);
    root.add(createStrutBetween(rim, feedOrigin, 0.014, silverBusMat));
  }
  const subReflector = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.055, 0.06, 16),
    silverBusMat,
  );
  subReflector.rotation.x = Math.PI / 2;
  subReflector.position.z = 0.68;
  root.add(subReflector);

  const lgaMast = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.3, 8), silverBusMat);
  lgaMast.rotation.x = Math.PI / 2;
  lgaMast.position.z = 0.84;
  root.add(lgaMast);

  // 2. 12-sided Upper Equipment Module (gold foil) + Propulsion Core
  const upperBus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.3, 0.38, 12),
    goldFoilMat,
  );
  upperBus.rotation.x = Math.PI / 2;
  upperBus.position.z = 0.14;
  root.add(upperBus);

  const propCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.22, 0.56, 16),
    silverBusMat,
  );
  propCore.rotation.x = Math.PI / 2;
  propCore.position.z = -0.32;
  root.add(propCore);

  // Gold-foil lower thermal blanket + twin main engine bells at -Z
  const aftSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.19, 0.2, 12),
    goldFoilMat,
  );
  aftSkirt.rotation.x = Math.PI / 2;
  aftSkirt.position.z = -0.62;
  root.add(aftSkirt);

  for (const offsetY of [-0.075, 0.075]) {
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.068, 0.16, 14, 1, true),
      darkMetalMat,
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, offsetY, -0.76);
    root.add(bell);
  }

  // 3. ESA Huygens Probe attached on +X side (2.7m saucer aeroshell)
  const huygensGroup = new THREE.Group();
  huygensGroup.position.set(0.36, -0.02, -0.14);
  huygensGroup.rotation.z = -Math.PI / 2;

  const heatShield = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.14, 24),
    copperAeroshellMat,
  );
  heatShield.position.y = 0.05;
  huygensGroup.add(heatShield);

  const backShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.37, 0.12, 24),
    goldFoilMat,
  );
  backShell.position.y = -0.06;
  huygensGroup.add(backShell);

  const rimBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.37, 0.02, 8, 28),
    darkMetalMat,
  );
  rimBand.rotation.x = Math.PI / 2;
  huygensGroup.add(rimBand);
  root.add(huygensGroup);

  // 4. Remote Sensing Pallet (-X side) + Imaging Cameras (ISS / VIMS)
  const scanPallet = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.28), darkMetalMat);
  scanPallet.position.set(-0.32, 0.06, -0.08);
  root.add(scanPallet);

  const issLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.062, 0.14, 14),
    silverBusMat,
  );
  issLens.rotation.z = Math.PI / 2;
  issLens.position.set(-0.46, 0.09, -0.04);
  root.add(issLens);

  const issGlass = new THREE.Mesh(new THREE.CircleGeometry(0.048, 16), opticBlueMat);
  issGlass.rotation.y = -Math.PI / 2;
  issGlass.position.set(-0.531, 0.09, -0.04);
  root.add(issGlass);

  // 5. Three RTG Power Units around the aft section
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.34, 8), darkMetalMat);
    rtg.position.set(Math.cos(angle) * 0.28, Math.sin(angle) * 0.28, -0.58);
    rtg.rotation.z = angle - Math.PI / 2;
    rtg.rotation.y = 0.25;
    root.add(rtg);
  }

  // 6. Long 11m Magnetometer Boom + Three 10m RPWS Plasma Whips
  const magRoot = new THREE.Vector3(-0.18, 0.2, -0.2);
  const magTip = new THREE.Vector3(-0.78, 1.32, -0.65);
  root.add(createStrutBetween(magRoot, magTip, 0.016, silverBusMat));
  const magSensor = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 10), darkMetalMat);
  magSensor.position.copy(magTip);
  root.add(magSensor);

  const whipRoot = new THREE.Vector3(-0.14, -0.2, -0.35);
  const whipTips = [
    new THREE.Vector3(-1.05, -0.82, -0.55),
    new THREE.Vector3(0.45, -1.18, -0.52),
    new THREE.Vector3(-0.15, -0.32, -1.45),
  ];
  for (const tip of whipTips) {
    root.add(createStrutBetween(whipRoot, tip, 0.009, silverBusMat));
  }

  const dispose = () => {
    foilBump.dispose();
    dishWhiteMat.dispose();
    goldFoilMat.dispose();
    copperAeroshellMat.dispose();
    darkMetalMat.dispose();
    silverBusMat.dispose();
    opticBlueMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}

/**
 * Builds a multi-part 3D Mariner 10 spacecraft model (Venus/Mercury twin-wing orbiter).
 */
export function createMariner10Model(): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  const dishWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.34,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xeeb233,
    roughness: 0.3,
    metalness: 0.85,
    bumpMap: foilBump,
    bumpScale: 0.018,
  });
  const silverBusMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.34,
    metalness: 0.82,
  });
  const solarCellMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.22,
    metalness: 0.72,
    emissive: new THREE.Color(0x0b1f4e),
    emissiveIntensity: 0.35,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.56,
    metalness: 0.65,
  });

  // 1. Octagonal Spacecraft Bus
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.28, 8),
    goldFoilMat,
  );
  bus.rotation.x = Math.PI / 2;
  root.add(bus);

  // Thermal sunshade blanket (-Y facing)
  const shade = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), silverBusMat);
  shade.position.set(0, -0.17, 0);
  root.add(shade);

  // 2. Steerable High-Gain Parabolic Dish (+Z)
  const hga = createParabolicDish(0.36, 0.1, dishWhiteMat);
  hga.position.set(0.08, 0.18, 0.24);
  hga.rotation.x = -0.25;
  root.add(hga);
  root.add(
    createStrutBetween(new THREE.Vector3(0, 0.08, 0.1), new THREE.Vector3(0.08, 0.18, 0.24), 0.018, silverBusMat),
  );

  // Low-gain omnidirectional antenna mast (+Z)
  const lga = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.48, 8), silverBusMat);
  lga.rotation.x = Math.PI / 2;
  lga.position.set(-0.14, 0.14, 0.32);
  root.add(lga);

  // 3. Twin Swept Solar Wing Panels (8.0m span across +/-X)
  for (const side of [-1, 1]) {
    const arm = createStrutBetween(
      new THREE.Vector3(side * 0.26, 0, 0),
      new THREE.Vector3(side * 1.38, 0.08, 0.04),
      0.016,
      silverBusMat,
    );
    root.add(arm);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.022, 0.36), solarCellMat);
    wing.position.set(side * 0.88, 0.05, 0.02);
    wing.rotation.z = side * 0.06;
    wing.rotation.x = 0.22;
    root.add(wing);
  }

  // 4. Long Magnetometer Boom (-Z) + Twin TV Camera Scan Platform
  const magTip = new THREE.Vector3(0, -0.06, -1.25);
  root.add(createStrutBetween(new THREE.Vector3(0, -0.04, -0.14), magTip, 0.013, silverBusMat));
  const magHead = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.09, 10), darkMetalMat);
  magHead.position.copy(magTip);
  root.add(magHead);

  for (const dx of [-0.07, 0.07]) {
    const cam = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.18, 12), darkMetalMat);
    cam.rotation.x = Math.PI / 2;
    cam.position.set(dx, -0.22, 0.24);
    root.add(cam);
  }

  const dispose = () => {
    foilBump.dispose();
    dishWhiteMat.dispose();
    goldFoilMat.dispose();
    silverBusMat.dispose();
    solarCellMat.dispose();
    darkMetalMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}

/**
 * Builds a multi-part 3D Viking 1 Orbiter + docked Viking Lander capsule.
 */
export function createViking1Model(): SpacecraftModelBundle {
  const root = new THREE.Group();
  const foilBump = createFoilBumpTexture();

  const dishWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.34,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const bioshieldMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.42,
    metalness: 0.18,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.86,
    bumpMap: foilBump,
    bumpScale: 0.02,
  });
  const silverBusMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.34,
    metalness: 0.82,
  });
  const solarCellMat = new THREE.MeshStandardMaterial({
    color: 0x1e40af,
    roughness: 0.22,
    metalness: 0.72,
    emissive: new THREE.Color(0x091a45),
    emissiveIntensity: 0.35,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.56,
    metalness: 0.65,
  });

  // 1. Octagonal Orbiter Bus + Propulsion Bay
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.26, 8),
    goldFoilMat,
  );
  bus.rotation.x = Math.PI / 2;
  root.add(bus);

  const propSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.28, 12),
    silverBusMat,
  );
  propSkirt.rotation.x = Math.PI / 2;
  propSkirt.position.z = -0.26;
  root.add(propSkirt);

  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.1, 0.16, 14, 1, true),
    darkMetalMat,
  );
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = -0.45;
  root.add(nozzle);

  // 2. High-Gain Dish (+Z offset boom)
  const hga = createParabolicDish(0.38, 0.11, dishWhiteMat);
  hga.position.set(-0.22, 0.26, 0.24);
  root.add(hga);
  root.add(
    createStrutBetween(new THREE.Vector3(-0.12, 0.14, 0.1), new THREE.Vector3(-0.22, 0.26, 0.24), 0.018, silverBusMat),
  );

  // 3. Docked Viking Lander Bioshield Saucer (+Z/+Y side)
  const landerGroup = new THREE.Group();
  landerGroup.position.set(0, -0.02, 0.28);
  landerGroup.rotation.x = Math.PI / 2;
  const topCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.36, 0.14, 24),
    bioshieldMat,
  );
  topCone.position.y = 0.06;
  landerGroup.add(topCone);
  const heatShield = new THREE.Mesh(
    new THREE.ConeGeometry(0.36, 0.12, 24),
    darkMetalMat,
  );
  heatShield.rotation.x = Math.PI;
  heatShield.position.y = -0.06;
  landerGroup.add(heatShield);
  root.add(landerGroup);

  // 4. Four Cruciform Extended Solar Panels (9.7m span)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    root.add(
      createStrutBetween(
        new THREE.Vector3(dx * 0.3, dy * 0.3, -0.04),
        new THREE.Vector3(dx * 1.42, dy * 1.42, -0.04),
        0.015,
        silverBusMat,
      ),
    );
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.02), solarCellMat);
    wing.position.set(dx * 0.92, dy * 0.92, -0.04);
    wing.rotation.z = a;
    root.add(wing);
  }

  const dispose = () => {
    foilBump.dispose();
    dishWhiteMat.dispose();
    bioshieldMat.dispose();
    goldFoilMat.dispose();
    silverBusMat.dispose();
    solarCellMat.dispose();
    darkMetalMat.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
  };

  return { group: root, dispose };
}
