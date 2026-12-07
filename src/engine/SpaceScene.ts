import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BODY_MAP, CELESTIAL_BODIES, getMoonsOf } from '../astronomy/catalog';
import { AU_KM, DEG2RAD, KM_TO_UNIT, SECONDS_PER_DAY } from '../astronomy/constants';
import { evaluateSystem, getBodyPositionKm } from '../astronomy/ephemeris';
import {
  evaluateMissionReplay,
  getActiveLaunchWindow,
  getMissionReplayDurationSec,
  getMissionReplayEndJd,
  jdToReplayProgress,
} from '../astronomy/missionReplay';
import { getFlybyPhotosForProbe, type FlybyPhotoEvent } from '../astronomy/flybyPhotos';
import {
  CASSINI_END_JD,
  DEPLOY_LAUNCH_T,
  EARTH_DEPARTURE_HOURS,
  evalLaunchAscentVecKm,
  getSpacecraftLaunchJd,
  MARINER10_END_JD,
  VIKING1_END_JD,
} from '../astronomy/spacecraft';
import {
  bvToRgb,
  equatorialToEclipticThreeYUp,
  magnitudeToBrightnessAndSize,
  type CompactStarTuple,
} from '../astronomy/stars';
import { dateToJulianDate, clampEphemerisJd } from '../astronomy/time';
import type {
  BodyId,
  CelestialBodyDef,
  PresetId,
  ScaleMode,
  SystemSnapshot,
  Vec3,
} from '../astronomy/types';
import { CameraController } from './CameraController';
import { createIrregularMoonGeometry } from './irregularGeometry';
import {
  createLaunchRocketRig,
  getLaunchVehicleForProbe,
  type LaunchRocketRig,
} from './launchRocketModel';
import { OrbitLinesManager } from './OrbitLines';
import { createSolarGlowTexture } from './proceduralTextures';
import { createSmallBodyRig, type SmallBodyRig } from './smallBodyModels';
import {
  createCassiniHuygensModel,
  createMariner10Model,
  createNewHorizonsModel,
  createParkerSolarProbeModel,
  createViking1Model,
  createVoyagerModel,
  type SpacecraftModelBundle,
} from './spacecraftModels';
import {
  createEarthAtmosphereMaterial,
  createEarthCloudsMaterial,
  createEarthSurfaceMaterial,
  createGenericBodyMaterial,
  createMilkyWaySkyboxMaterial,
  createMoonSurfaceMaterial,
  createPlanetaryRingMaterial,
  createSolarCoronaMaterial,
  createStarfieldMaterial,
  createSunMaterial,
} from './shaders';

export interface ProjectedBody {
  id: BodyId;
  name: string;
  color: string;
  x: number;
  y: number;
  visible: boolean;
  apparentDiameterPx: number;
  distanceToCameraKm: number;
  opacityScale?: number;
}

export interface ProjectedDistanceLink {
  id: 'primary' | 'secondary';
  label: string;
  sublabel: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  visible: boolean;
  color: string;
}

export interface FrameOverlayData {
  bodies: ProjectedBody[];
  distanceLinks: ProjectedDistanceLink[];
  earthScreen: { x: number; y: number; inFront: boolean };
  scaleBarKm: number;
  scaleBarLabel: string;
  scaleBarWidthPx: number;
}

export interface LoadProgress {
  loaded: number;
  total: number;
  percent: number;
  label: string;
  done: boolean;
}

export interface MissionReplayStateInfo {
  probeId: BodyId;
  progress: number;
  phaseLabel: string;
  effectiveSpeed: number;
}

export interface ActiveFlybyPhoto {
  photo: FlybyPhotoEvent;
  originX: number;
  originY: number;
}

export interface SceneCallbacks {
  onSnapshot: (snapshot: SystemSnapshot) => void;
  onOverlayFrame: (overlay: FrameOverlayData) => void;
  onAutopilotStoppedByUser: () => void;
  onAutopilotPresetChanged: (preset: PresetId, caption: string) => void;
  onLoadProgress?: (progress: LoadProgress) => void;
  onMissionReplayState?: (state: MissionReplayStateInfo | null) => void;
  onMissionReplayFinished?: () => void;
  onFlybyPhoto?: (active: ActiveFlybyPhoto | null) => void;
  onBirthdayReached?: (snapshot: SystemSnapshot) => void;
}

const INNER_SYSTEM_BODY_IDS = new Set<BodyId>([
  'mercury',
  'venus',
  'earth',
  'mars',
  'moon',
  'phobos',
  'deimos',
]);

export interface LayerVisibility {
  orbits: boolean;
  beacons: boolean;
  distances: boolean;
  axes: boolean;
  planets: boolean;
  innerProbes: boolean;
  deepSpaceProbes: boolean;
  comets: boolean;
  asteroids: boolean;
}

interface GenericBodyRig {
  def: CelestialBodyDef;
  tiltGroup: THREE.Group;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  ringMesh?: THREE.Mesh;
  ringMaterial?: THREE.ShaderMaterial;
  axisLine: THREE.Line;
}

interface SpacecraftRig {
  def: CelestialBodyDef;
  bundle: SpacecraftModelBundle;
}

function createSolidTexture(
  r: number,
  g: number,
  b: number,
  a: number,
  srgb: boolean,
): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createEmptyStarfieldPoints(): THREE.Points {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  geom.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(0), 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(0), 1));

  const mat = createStarfieldMaterial();
  const points = new THREE.Points(geom, mat);
  points.frustumCulled = false;
  points.renderOrder = -900;
  return points;
}

function createAxisPoleLine(colorHex: string): THREE.Line {
  const geom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, -1.65, 0),
    new THREE.Vector3(0, 1.65, 0),
  ]);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.6,
  });
  return new THREE.Line(geom, mat);
}

function createEclipticRings(): THREE.Group {
  const group = new THREE.Group();
  const radiiAu = [1, 5, 10, 20, 30, 40, 100, 150];
  for (const rAu of radiiAu) {
    const segs = 180;
    const pts: THREE.Vector3[] = [];
    const rUnits = rAu * AU_KM * KM_TO_UNIT;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * rUnits, 0, Math.sin(a) * rUnits));
    }
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: rAu === 1 ? '#38bdf8' : '#475569',
      transparent: true,
      opacity: rAu === 1 ? 0.14 : 0.1,
      depthWrite: false,
    });
    group.add(new THREE.Line(geom, mat));
  }
  return group;
}

function createRadialRingGeometry(innerR: number, outerR: number): THREE.RingGeometry {
  const geom = new THREE.RingGeometry(innerR, outerR, 160, 2);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const span = Math.max(1e-5, outerR - innerR);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const u = (r - innerR) / span;
    uv.setXY(i, Math.max(0, Math.min(1, u)), 0.5);
  }
  uv.needsUpdate = true;
  geom.rotateX(-Math.PI / 2);
  return geom;
}

export class SpaceScene {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly cameraController: CameraController;

  private readonly skyboxMesh: THREE.Mesh;
  private readonly starfield: THREE.Points;
  private readonly eclipticRings: THREE.Group;
  private readonly orbitLines: OrbitLinesManager;

  // Specialized hero rigs
  private readonly sunGroup = new THREE.Group();
  private readonly sunMesh: THREE.Mesh;
  private readonly sunCoronaMesh: THREE.Mesh;
  private readonly sunFlareSprite: THREE.Sprite;
  private readonly sunAxisLine: THREE.Line;
  private readonly sunMat: THREE.ShaderMaterial;
  private readonly sunCoronaMat: THREE.ShaderMaterial;

  private readonly earthTiltGroup = new THREE.Group();
  private readonly earthMesh: THREE.Mesh;
  private readonly earthCloudsMesh: THREE.Mesh;
  private readonly earthAtmoMesh: THREE.Mesh;
  private readonly earthAxisLine: THREE.Line;
  private readonly earthMat: THREE.ShaderMaterial;
  private readonly earthCloudsMat: THREE.ShaderMaterial;
  private readonly earthAtmoMat: THREE.ShaderMaterial;

  private readonly moonTiltGroup = new THREE.Group();
  private readonly moonMesh: THREE.Mesh;
  private readonly moonAxisLine: THREE.Line;
  private readonly moonMat: THREE.ShaderMaterial;

  private readonly genericRigs = new Map<BodyId, GenericBodyRig>();
  private readonly smallBodyRigs = new Map<BodyId, SmallBodyRig>();
  private readonly spacecraftRigs = new Map<BodyId, SpacecraftRig>();
  private readonly launchRocketRig: LaunchRocketRig;
  private readonly sharedSphereGeom = new THREE.SphereGeometry(1, 72, 48);
  private readonly customGeometries: THREE.BufferGeometry[] = [];
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly textureLoader = new THREE.TextureLoader();
  private readonly loadedTextures: THREE.Texture[] = [];
  private readonly loadedBodyTextures = new Set<BodyId>();
  private readonly loadingBodyTextures = new Set<BodyId>();
  private prefetchTimerId: number | null = null;

  private simJd: number = dateToJulianDate(new Date());
  private timeSpeed = 1;
  private paused = false;
  private scaleMode: ScaleMode = 'true';
  private overviewBlend = 0;

  private layers: LayerVisibility = {
    orbits: true,
    beacons: true,
    distances: false,
    axes: false,
    planets: true,
    innerProbes: true,
    deepSpaceProbes: true,
    comets: false,
    asteroids: false,
  };

  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private lastSnapshotEmitMs = 0;
  private disposed = false;

  private currentSnapshot: SystemSnapshot;
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpNormal = new THREE.Vector3();

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.002, 1e9);

    // Directional & subtle hemisphere lighting for PBR 3D spacecraft models
    this.sunLight = new THREE.DirectionalLight(0xfff6e5, 2.8);
    this.hemiLight = new THREE.HemisphereLight(0x7c93b0, 0x111827, 0.55);
    this.scene.add(this.sunLight, this.sunLight.target, this.hemiLight);

    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.42,
      0.55,
      0.9,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Skybox & empty starfield populated by Yale BSC5 catalog
    const skyGeom = new THREE.SphereGeometry(4e8, 32, 24);
    this.skyboxMesh = new THREE.Mesh(skyGeom, createMilkyWaySkyboxMaterial());
    this.skyboxMesh.frustumCulled = false;
    this.skyboxMesh.renderOrder = -1000;
    this.scene.add(this.skyboxMesh);

    this.starfield = createEmptyStarfieldPoints();
    this.scene.add(this.starfield);

    this.eclipticRings = createEclipticRings();
    this.scene.add(this.eclipticRings);

    this.orbitLines = new OrbitLinesManager();
    this.scene.add(this.orbitLines.group);

    // Instant 1x1 placeholder textures (< 1 ms constructor, zero CPU stall)
    const oceanPlaceholder = createSolidTexture(18, 52, 110, 255, true);
    const blackTex = createSolidTexture(0, 0, 0, 255, true);
    const clearAlphaTex = createSolidTexture(0, 0, 0, 0, true);
    const greyMoonTex = createSolidTexture(165, 165, 165, 255, true);
    const flatNormalTex = createSolidTexture(128, 128, 255, 255, false);
    const specularMaskTex = createSolidTexture(90, 90, 90, 255, false);
    this.loadedTextures.push(
      oceanPlaceholder,
      blackTex,
      clearAlphaTex,
      greyMoonTex,
      flatNormalTex,
      specularMaskTex,
    );

    // Sun rig
    this.sunMat = createSunMaterial(blackTex);
    this.sunMesh = new THREE.Mesh(this.sharedSphereGeom, this.sunMat);
    this.sunCoronaMat = createSolarCoronaMaterial();
    this.sunCoronaMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.38, 48, 32),
      this.sunCoronaMat,
    );
    const flareTex = createSolarGlowTexture();
    this.loadedTextures.push(flareTex);
    this.sunFlareSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: flareTex,
        color: 0xffd28a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sunAxisLine = createAxisPoleLine('#fbbf24');
    this.sunAxisLine.visible = false;
    this.sunGroup.rotation.x = -7.25 * DEG2RAD;
    this.sunGroup.add(this.sunMesh, this.sunCoronaMesh, this.sunAxisLine);
    this.scene.add(this.sunGroup, this.sunFlareSprite);

    // Earth rig
    this.earthMat = createEarthSurfaceMaterial({
      albedoMap: oceanPlaceholder,
      specularMap: specularMaskTex,
      normalMap: flatNormalTex,
      nightLightsMap: blackTex,
    });
    this.earthMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), this.earthMat);
    this.earthCloudsMat = createEarthCloudsMaterial(clearAlphaTex);
    this.earthCloudsMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.011, 72, 48),
      this.earthCloudsMat,
    );
    this.earthAtmoMat = createEarthAtmosphereMaterial();
    this.earthAtmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.046, 64, 48),
      this.earthAtmoMat,
    );
    this.earthAxisLine = createAxisPoleLine('#38bdf8');
    this.earthAxisLine.visible = false;
    this.earthTiltGroup.rotation.x = -23.43928 * DEG2RAD;
    this.earthTiltGroup.add(
      this.earthMesh,
      this.earthCloudsMesh,
      this.earthAtmoMesh,
      this.earthAxisLine,
    );
    this.scene.add(this.earthTiltGroup);

    // Moon rig
    this.moonMat = createMoonSurfaceMaterial({ albedoMap: greyMoonTex });
    this.moonMesh = new THREE.Mesh(this.sharedSphereGeom, this.moonMat);
    this.moonAxisLine = createAxisPoleLine('#cbd5e1');
    this.moonAxisLine.visible = false;
    this.moonTiltGroup.rotation.x = -1.54 * DEG2RAD;
    this.moonTiltGroup.add(this.moonMesh, this.moonAxisLine);
    this.scene.add(this.moonTiltGroup);

    // Generic rigs & 3D spacecraft models
    for (const def of CELESTIAL_BODIES) {
      if (def.id === 'sun' || def.id === 'earth' || def.id === 'moon') continue;
      if (def.kind === 'spacecraft') {
        const bundle =
          def.spacecraftModel === 'cassini-huygens'
            ? createCassiniHuygensModel()
            : def.spacecraftModel === 'mariner-10'
              ? createMariner10Model()
              : def.spacecraftModel === 'viking-1'
                ? createViking1Model()
                : def.spacecraftModel === 'parker-solar-probe'
                  ? createParkerSolarProbeModel()
                  : def.spacecraftModel === 'new-horizons'
                    ? createNewHorizonsModel()
                    : createVoyagerModel(def.spacecraftModel === 'voyager-2' ? 2 : 1);
        this.scene.add(bundle.group);
        this.spacecraftRigs.set(def.id, { def, bundle });
        continue;
      }
      if (def.kind === 'comet' || def.kind === 'asteroid') {
        const rig = createSmallBodyRig(def);
        this.scene.add(rig.group);
        this.smallBodyRigs.set(def.id, rig);
        continue;
      }
      this.buildGenericRig(def, flatNormalTex);
    }

    this.launchRocketRig = createLaunchRocketRig();
    this.scene.add(this.launchRocketRig.group);
    this.scene.add(this.launchRocketRig.trailLine);

    this.cameraController = new CameraController(this.renderer.domElement, {
      onUserInteract: () => this.callbacks.onAutopilotStoppedByUser(),
      onPresetAutoChange: (preset, caption) =>
        this.callbacks.onAutopilotPresetChanged(preset, caption),
    });

    this.currentSnapshot = evaluateSystem(this.simJd);
    this.cameraController.snapToPreset(
      'earth',
      this.currentSnapshot,
      (id) => this.getVisualPositionKm(id, this.currentSnapshot),
      (id) => this.getVisualRadiusKm(id),
      0,
    );
    this.callbacks.onSnapshot(this.currentSnapshot);

    window.addEventListener('resize', this.handleResize);
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);

    // Start fast tracked loading of core assets + Yale BSC5 star catalog
    void this.loadInitialBundle();
  }

  private buildGenericRig(def: CelestialBodyDef, placeholderTex: THREE.Texture): void {
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.x = -def.axialTiltDeg * DEG2RAD;

    const material = createGenericBodyMaterial({
      fallbackMap: placeholderTex,
      fallbackColor: def.color,
      roughness: def.roughness ?? 0.65,
      albedoBoost: def.albedoBoost,
      albedoGamma: def.albedoGamma,
      atmoColor: def.atmosphereColor,
      atmoStrength: def.atmosphereStrength,
      ringMap: placeholderTex,
    });

    let geom: THREE.BufferGeometry = this.sharedSphereGeom;
    if (def.irregularShape) {
      geom = createIrregularMoonGeometry(def.irregularShape);
      this.customGeometries.push(geom);
    }

    const mesh = new THREE.Mesh(geom, material);
    if (def.triaxialScale) {
      mesh.scale.set(def.triaxialScale[0], def.triaxialScale[1], def.triaxialScale[2]);
    } else if (def.oblateness && def.oblateness !== 1) {
      mesh.scale.set(1, def.oblateness, 1);
    }

    const axisLine = createAxisPoleLine(def.color);
    axisLine.visible = false;
    tiltGroup.add(mesh, axisLine);

    let ringMesh: THREE.Mesh | undefined;
    let ringMaterial: THREE.ShaderMaterial | undefined;
    if (def.ring) {
      const ringGeom = createRadialRingGeometry(
        def.ring.innerRadiusRatio,
        def.ring.outerRadiusRatio,
      );
      ringMaterial = createPlanetaryRingMaterial({
        ringMap: placeholderTex,
        color: def.ring.color ?? '#cbd5e1',
        opacity: def.ring.opacity,
      });
      ringMesh = new THREE.Mesh(ringGeom, ringMaterial);
      ringMesh.renderOrder = 2;
      tiltGroup.add(ringMesh);
    }

    this.scene.add(tiltGroup);
    this.genericRigs.set(def.id, {
      def,
      tiltGroup,
      mesh,
      material,
      ringMesh,
      ringMaterial,
      axisLine,
    });
  }

  private loadTextureAsync(
    relPath: string,
    srgb: boolean,
    clampS = false,
  ): Promise<THREE.Texture | null> {
    const base = import.meta.env.BASE_URL;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return new Promise((resolve) => {
      this.textureLoader.load(
        `${base}${relPath}`,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            resolve(null);
            return;
          }
          tex.wrapS = clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = maxAniso;
          tex.needsUpdate = true;
          this.loadedTextures.push(tex);
          resolve(tex);
        },
        undefined,
        (err) => {
          console.warn(`Failed to load texture ${relPath}`, err);
          resolve(null);
        },
      );
    });
  }

  private async loadInitialBundle(): Promise<void> {
    const planetDefs = CELESTIAL_BODIES.filter(
      (b) => b.parentId === 'sun' && b.id !== 'earth' && b.texturePath,
    );

    const total = 8 + planetDefs.length + 1 + 1; // 7 hero + stars + planets + saturn ring + shader compile
    let loaded = 0;

    const report = (label: string, done = false) => {
      if (this.disposed) return;
      const percent = done ? 100 : Math.min(98, Math.round((loaded / total) * 100));
      this.callbacks.onLoadProgress?.({ loaded, total, percent, label, done });
    };

    report('Initializing observatory…');

    const track = async <T>(label: string, task: Promise<T>): Promise<T> => {
      const res = await task;
      loaded += 1;
      report(label);
      return res;
    };

    const tasks: Array<Promise<unknown>> = [
      track('Loaded Yale BSC5 Star Catalog', this.loadRealStarCatalog()),
      track(
        'Loaded NASA Sun 2K',
        this.loadTextureAsync('textures/sun_2k.jpg', true).then((tex) => {
          if (tex) {
            this.sunMat.uniforms.uSunMap.value = tex;
            this.sunMat.uniforms.uHasTexture.value = 1.0;
          }
        }),
      ),
      track(
        'Loaded NASA Earth 2K Day Map',
        this.loadTextureAsync('textures/earth_day_2k.jpg', true).then((tex) => {
          if (tex) this.earthMat.uniforms.uAlbedoMap.value = tex;
        }),
      ),
      track(
        'Loaded Earth Night City Lights',
        this.loadTextureAsync('textures/earth_night_2k.jpg', true).then((tex) => {
          if (tex) this.earthMat.uniforms.uNightMap.value = tex;
        }),
      ),
      track(
        'Loaded Earth 2K Cloud Layer',
        this.loadTextureAsync('textures/earth_clouds_2k.jpg', true).then((tex) => {
          if (tex) {
            this.earthCloudsMat.uniforms.uCloudsMap.value = tex;
            this.earthCloudsMat.uniforms.uUseLumaAlpha.value = 1.0;
          }
        }),
      ),
      track(
        'Loaded Earth Specular Mask',
        this.loadTextureAsync('textures/earth_specular_2k.jpg', false).then((tex) => {
          if (tex) this.earthMat.uniforms.uSpecularMap.value = tex;
        }),
      ),
      track(
        'Loaded Earth Normal Relief',
        this.loadTextureAsync('textures/earth_normal_2k.jpg', false).then((tex) => {
          if (tex) this.earthMat.uniforms.uNormalMap.value = tex;
        }),
      ),
      track(
        'Loaded NASA Moon LRO 2K',
        this.loadTextureAsync('textures/moon_2k.jpg', true).then((tex) => {
          if (tex) this.moonMat.uniforms.uAlbedoMap.value = tex;
        }),
      ),
    ];

    for (const def of planetDefs) {
      tasks.push(
        track(
          `Loaded ${def.name} imagery`,
          this.loadTextureAsync(def.texturePath!, true).then((tex) => {
            if (tex) {
              const rig = this.genericRigs.get(def.id);
              if (rig) {
                rig.material.uniforms.uAlbedoMap.value = tex;
                rig.material.uniforms.uHasTexture.value = 1.0;
                this.loadedBodyTextures.add(def.id);
              }
            }
          }),
        ),
      );
    }

    const saturnRig = this.genericRigs.get('saturn');
    if (saturnRig?.def.ring?.texturePath && saturnRig.ringMaterial) {
      tasks.push(
        track(
          'Loaded Saturn Ring System',
          this.loadTextureAsync(saturnRig.def.ring.texturePath, true, true).then((tex) => {
            if (tex && saturnRig.ringMaterial) {
              saturnRig.ringMaterial.uniforms.uRingMap.value = tex;
              saturnRig.ringMaterial.uniforms.uHasTexture.value = 1.0;
              saturnRig.material.uniforms.uRingMap.value = tex;
              saturnRig.material.uniforms.uHasRingTex.value = 1.0;
            }
          }),
        ),
      );
    } else {
      loaded += 1;
    }

    await Promise.all(tasks);
    if (this.disposed) return;

    // Warm up WebGL shader programs once before revealing scene
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // Safe fallback if compile isn't needed
    }
    loaded = total;
    report('Ready', true);

    // Gently prefetch outer-planet moons one at a time in the background
    this.scheduleNextMoonPrefetch();
  }

  private async loadBodyTextureIfNeeded(id: BodyId): Promise<void> {
    if (
      this.disposed ||
      this.loadedBodyTextures.has(id) ||
      this.loadingBodyTextures.has(id)
    ) {
      return;
    }
    const rig = this.genericRigs.get(id);
    if (!rig || !rig.def.texturePath) return;

    this.loadingBodyTextures.add(id);
    const tex = await this.loadTextureAsync(rig.def.texturePath, true);
    this.loadingBodyTextures.delete(id);

    if (tex && !this.disposed) {
      rig.material.uniforms.uAlbedoMap.value = tex;
      rig.material.uniforms.uHasTexture.value = 1.0;
      this.loadedBodyTextures.add(id);
    }
  }

  private ensureSystemTexturesLoaded(preset: PresetId): void {
    const def = BODY_MAP[preset];
    if (!def) return;

    if (def.kind === 'moon') {
      void this.loadBodyTextureIfNeeded(def.id);
      if (def.parentId) {
        for (const sibling of getMoonsOf(def.parentId)) {
          void this.loadBodyTextureIfNeeded(sibling.id);
        }
      }
    } else if (def.parentId === 'sun') {
      for (const moon of getMoonsOf(def.id)) {
        void this.loadBodyTextureIfNeeded(moon.id);
      }
    }
  }

  private scheduleNextMoonPrefetch(): void {
    if (this.disposed) return;
    const nextMoon = CELESTIAL_BODIES.find(
      (b) =>
        b.kind === 'moon' &&
        b.id !== 'moon' &&
        b.texturePath &&
        !this.loadedBodyTextures.has(b.id) &&
        !this.loadingBodyTextures.has(b.id),
    );
    if (!nextMoon) return;

    this.prefetchTimerId = window.setTimeout(() => {
      if (this.disposed) return;
      void this.loadBodyTextureIfNeeded(nextMoon.id).then(() => {
        this.scheduleNextMoonPrefetch();
      });
    }, 220);
  }

  private async loadRealStarCatalog(): Promise<void> {
    try {
      const base = import.meta.env.BASE_URL;
      const resp = await fetch(`${base}data/stars_bsc5.json`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const stars = (await resp.json()) as CompactStarTuple[];
      if (this.disposed) return;

      const count = stars.length;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const radius = 3.5e8;

      for (let i = 0; i < count; i++) {
        const [raDeg, decDeg, vmag, bv] = stars[i];
        const dir = equatorialToEclipticThreeYUp(raDeg, decDeg);
        positions[i * 3] = dir.x * radius;
        positions[i * 3 + 1] = dir.y * radius;
        positions[i * 3 + 2] = dir.z * radius;

        const [r, g, b] = bvToRgb(bv);
        const { brightness, size } = magnitudeToBrightnessAndSize(vmag);
        colors[i * 3] = r * brightness;
        colors[i * 3 + 1] = g * brightness;
        colors[i * 3 + 2] = b * brightness;
        sizes[i] = size;
      }

      const newGeom = new THREE.BufferGeometry();
      newGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      newGeom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      newGeom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

      this.starfield.geometry.dispose();
      this.starfield.geometry = newGeom;
    } catch (err) {
      console.warn('Failed to load Yale BSC5 star catalog', err);
    }
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  };

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setTimeSpeed(speed: number): void {
    this.timeSpeed = speed;
  }

  public setJulianDate(jd: number): void {
    this.scrubToJulianDate(jd, false);
  }

  public scrubToJulianDate(jd: number, updateReplay = true): void {
    this.simJd = clampEphemerisJd(jd);
    if (this.birthdayJd !== null && Math.abs(jd - this.birthdayJd) > 0.08) {
      this.birthdayTriggered = false;
    }
    this.orbitLines.invalidateSpacecraftTracks();
    if (updateReplay && this.missionReplay) {
      const nextU = jdToReplayProgress(
        this.missionReplay.probeId,
        jd,
        this.missionReplay.targetEndJd,
      );
      this.missionReplay.progress = nextU;
      const frame = evaluateMissionReplay(
        this.missionReplay.probeId,
        nextU,
        this.missionReplay.targetEndJd,
      );
      this.missionReplay.phaseLabel = frame.phaseLabel;
      this.cameraController.setReplayProgress(nextU);
      this.callbacks.onMissionReplayState?.({
        probeId: this.missionReplay.probeId,
        progress: nextU,
        phaseLabel: frame.phaseLabel,
        effectiveSpeed: frame.effectiveSpeedSecPerSec,
      });
    }
    this.currentSnapshot = evaluateSystem(this.simJd);
    this.callbacks.onSnapshot(this.currentSnapshot);
  }

  public setBirthdayJd(jd: number | null): void {
    this.birthdayJd = jd;
    this.birthdayTriggered = false;
  }

  public setScaleMode(mode: ScaleMode): void {
    this.scaleMode = mode;
  }

  public setLayers(layers: LayerVisibility): void {
    this.layers = layers;
    this.orbitLines.setVisible(layers.orbits);
    this.sunAxisLine.visible = layers.axes;
    this.earthAxisLine.visible = layers.axes;
    this.moonAxisLine.visible = layers.axes;
    for (const rig of this.genericRigs.values()) {
      rig.axisLine.visible = layers.axes;
    }
    for (const rig of this.smallBodyRigs.values()) {
      rig.axisLine.visible = layers.axes;
    }
  }

  private missionReplay: {
    probeId: BodyId;
    progress: number;
    targetEndJd: number;
    durationSec: number;
    phaseLabel: string;
    awaitingEarthFrame: boolean;
    framingHoldSec: number;
    innerLabelsHidden: boolean;
    shownPhotoIds: Set<string>;
    photoHoldSec: number;
  } | null = null;
  private lastReplayStateEmitMs = 0;
  private activeLaunchVariantProbeId: BodyId | null = null;
  private birthdayJd: number | null = null;
  private birthdayTriggered = false;

  public flyTo(
    preset: PresetId,
    options?: { distanceKm?: number; polar?: number; azimuthOffset?: number },
  ): void {
    this.cameraController.stopMissionReplayView();
    this.ensureSystemTexturesLoaded(preset);
    this.cameraController.flyToPreset(
      preset,
      this.currentSnapshot,
      (id) => this.getVisualPositionKm(id, this.currentSnapshot),
      (id) => this.getVisualRadiusKm(id),
      this.overviewBlend,
      options,
    );
  }

  public startMissionReplay(probeId: BodyId): void {
    const def = BODY_MAP[probeId];
    const launchJd = getSpacecraftLaunchJd(probeId);
    if (!def || launchJd === null) return;

    const endJd = getMissionReplayEndJd(probeId, dateToJulianDate(new Date()));
    const durationSec = getMissionReplayDurationSec(probeId);
    const frame0 = evaluateMissionReplay(probeId, 0, endJd);
    const waitLabel = 'Framing Earth Launch Site…';

    this.launchRocketRig.setVariant(getLaunchVehicleForProbe(probeId));
    const initialLaunch = getActiveLaunchWindow(probeId, 0);
    if (initialLaunch) {
      this.activeLaunchVariantProbeId = initialLaunch.vehicleProbeId;
      this.launchRocketRig.setVariant(getLaunchVehicleForProbe(initialLaunch.vehicleProbeId));
    }
    this.missionReplay = {
      probeId,
      progress: 0,
      targetEndJd: endJd,
      durationSec,
      phaseLabel: waitLabel,
      awaitingEarthFrame: true,
      framingHoldSec: 0.35,
      innerLabelsHidden: false,
      shownPhotoIds: new Set<string>(),
      photoHoldSec: 0,
    };
    this.callbacks.onFlybyPhoto?.(null);
    this.paused = false;
    this.simJd = frame0.jd;
    this.orbitLines.invalidateSpacecraftTracks();
    this.currentSnapshot = evaluateSystem(this.simJd);
    this.callbacks.onSnapshot(this.currentSnapshot);
    this.callbacks.onMissionReplayState?.({
      probeId,
      progress: 0,
      phaseLabel: waitLabel,
      effectiveSpeed: 1,
    });

    if (!this.layers.orbits) {
      this.setLayers({ ...this.layers, orbits: true });
    }

    this.cameraController.startMissionReplayView(
      probeId,
      24_000,
      this.currentSnapshot,
      (id) => this.getVisualPositionKm(id, this.currentSnapshot),
      (id) => this.getVisualRadiusKm(id),
      this.overviewBlend,
    );
  }

  public setMissionReplayProgress(progressU: number, probeId?: BodyId): void {
    if (!this.missionReplay) {
      if (!probeId) return;
      const launchJd = getSpacecraftLaunchJd(probeId);
      if (!BODY_MAP[probeId] || launchJd === null) return;

      const endJd = getMissionReplayEndJd(probeId, dateToJulianDate(new Date()));
      const durationSec = getMissionReplayDurationSec(probeId);
      const initialLaunch = getActiveLaunchWindow(probeId, progressU);
      this.activeLaunchVariantProbeId = initialLaunch ? initialLaunch.vehicleProbeId : probeId;
      this.launchRocketRig.setVariant(getLaunchVehicleForProbe(this.activeLaunchVariantProbeId));

      this.missionReplay = {
        probeId,
        progress: 0,
        targetEndJd: endJd,
        durationSec,
        phaseLabel: '',
        awaitingEarthFrame: false,
        framingHoldSec: 0,
        innerLabelsHidden: false,
        shownPhotoIds: new Set<string>(),
        photoHoldSec: 0,
      };

      if (!this.layers.orbits) {
        this.setLayers({ ...this.layers, orbits: true });
      }
      if (progressU <= 0.001) {
        this.cameraController.startMissionReplayView(
          probeId,
          24_000,
          this.currentSnapshot,
          (id) => this.getVisualPositionKm(id, this.currentSnapshot),
          (id) => this.getVisualRadiusKm(id),
          this.overviewBlend,
        );
      } else {
        this.cameraController.resumeMissionReplayView(probeId, progressU);
      }
    }

    const clamped = Math.max(0, Math.min(1, progressU));
    const frame = evaluateMissionReplay(
      this.missionReplay.probeId,
      clamped,
      this.missionReplay.targetEndJd,
    );
    this.paused = true;
    this.timeSpeed = Math.max(1, Math.abs(this.timeSpeed));
    this.missionReplay.awaitingEarthFrame = false;
    this.missionReplay.progress = clamped;
    this.missionReplay.phaseLabel = frame.phaseLabel;
    this.missionReplay.photoHoldSec = 0;

    const activeLaunch = getActiveLaunchWindow(this.missionReplay.probeId, clamped);
    if (activeLaunch) {
      this.activeLaunchVariantProbeId = activeLaunch.vehicleProbeId;
      this.launchRocketRig.setVariant(getLaunchVehicleForProbe(activeLaunch.vehicleProbeId));
    }

    const isInnerProbe = BODY_MAP[this.missionReplay.probeId]?.probeCategory === 'inner-system';
    const hideThreshold =
      this.missionReplay.probeId === 'cassini-huygens' ? 0.56 : 0.4;
    if (isInnerProbe) {
      this.missionReplay.innerLabelsHidden = false;
    } else {
      this.missionReplay.innerLabelsHidden = clamped >= hideThreshold;
    }

    for (const p of getFlybyPhotosForProbe(this.missionReplay.probeId)) {
      if (p.triggerJd > frame.jd) {
        this.missionReplay.shownPhotoIds.delete(p.id);
      } else {
        this.missionReplay.shownPhotoIds.add(p.id);
      }
    }
    this.callbacks.onFlybyPhoto?.(null);
    this.simJd = frame.jd;
    if (this.birthdayJd !== null && Math.abs(this.simJd - this.birthdayJd) > 0.08) {
      this.birthdayTriggered = false;
    }
    this.orbitLines.invalidateSpacecraftTracks();
    this.cameraController.setReplayProgress(clamped);
    this.currentSnapshot = evaluateSystem(this.simJd);
    this.callbacks.onSnapshot(this.currentSnapshot);
    this.callbacks.onMissionReplayState?.({
      probeId: this.missionReplay.probeId,
      progress: clamped,
      phaseLabel: frame.phaseLabel,
      effectiveSpeed: frame.effectiveSpeedSecPerSec,
    });
  }

  public stopMissionReplay(): void {
    this.missionReplay = null;
    this.activeLaunchVariantProbeId = null;
    this.launchRocketRig.group.visible = false;
    this.launchRocketRig.trailLine.visible = false;
    this.cameraController.stopMissionReplayView();
    this.callbacks.onFlybyPhoto?.(null);
    this.callbacks.onMissionReplayState?.(null);
  }

  public dismissFlybyPhoto(): void {
    if (this.missionReplay) {
      this.missionReplay.photoHoldSec = 0;
    }
    this.callbacks.onFlybyPhoto?.(null);
  }

  public setAutopilot(enabled: boolean): void {
    this.cameraController.setAutopilot(
      enabled,
      this.currentSnapshot,
      (id) => this.getVisualPositionKm(id, this.currentSnapshot),
      (id) => this.getVisualRadiusKm(id),
      this.overviewBlend,
    );
  }

  private getVisualRadiusKm(id: BodyId): number {
    const def = BODY_MAP[id];
    if (!def) return 6_371;
    const b = this.overviewBlend;
    if (b <= 0) return def.radiusKm;

    if (def.id === 'sun') {
      return def.radiusKm * (1 + b * 14.0);
    }
    if (def.kind === 'spacecraft') {
      return def.radiusKm;
    }
    if (def.kind === 'comet' || def.kind === 'asteroid') {
      const inspectKm = Math.max(def.radiusKm, 28);
      const overviewKm = Math.pow(Math.max(def.radiusKm, 8) / 1000, 0.3) * 380_000;
      return inspectKm + (overviewKm - inspectKm) * b;
    }
    if (def.kind === 'planet' || def.kind === 'dwarf-planet') {
      const overviewKm = Math.pow(def.radiusKm / 1000, 0.35) * 900_000;
      return def.radiusKm + (overviewKm - def.radiusKm) * b;
    }
    const parentId = def.parentId ?? 'earth';
    const parentTrueR = BODY_MAP[parentId]?.radiusKm ?? 6_371;
    const parentVisR = this.getVisualRadiusKm(parentId);
    const ratio = Math.max(0.12, Math.min(0.45, Math.pow(def.radiusKm / parentTrueR, 0.5) * 0.45));
    const overviewMoonKm = parentVisR * ratio;
    return def.radiusKm + (overviewMoonKm - def.radiusKm) * b;
  }

  private getMoonOrbitMultiplier(parentId: BodyId): number {
    const b = this.overviewBlend;
    if (b <= 0) return 1;
    if (parentId === 'earth') return 1 + b * 7.8;
    if (parentId === 'mars') return 1 + b * 165;
    if (parentId === 'jupiter') return 1 + b * 12;
    if (parentId === 'saturn') return 1 + b * 36;
    if (parentId === 'uranus') return 1 + b * 32;
    if (parentId === 'neptune') return 1 + b * 16;
    if (parentId === 'pluto') return 1 + b * 130;
    return 1 + b * 16;
  }

  private getVisualPositionKm(id: BodyId, snapshot: SystemSnapshot): Vec3 {
    const state = snapshot.bodies[id];
    if (!state) return { x: 0, y: 0, z: 0 };
    const def = state.def;
    if (!def.parentId || def.parentId === 'sun') {
      return state.positionKm;
    }
    const parentPos = snapshot.bodies[def.parentId].positionKm;
    const mult = this.getMoonOrbitMultiplier(def.parentId);
    return {
      x: parentPos.x + (state.positionKm.x - parentPos.x) * mult,
      y: parentPos.y + (state.positionKm.y - parentPos.y) * mult,
      z: parentPos.z + (state.positionKm.z - parentPos.z) * mult,
    };
  }

  private getActiveParentPlanetId(): BodyId | null {
    if (
      this.missionReplay?.probeId === 'cassini-huygens' &&
      this.missionReplay.progress >= 0.72
    ) {
      return 'saturn';
    }
    if (
      this.missionReplay?.probeId === 'viking-1' &&
      this.missionReplay.progress >= 0.58
    ) {
      return 'mars';
    }
    const preset = this.cameraController.activePreset;
    if (preset === 'earth-moon') return 'earth';
    if (
      preset === 'interstellar' ||
      preset === 'solar-system' ||
      preset === 'inner-system' ||
      preset === 'sun'
    ) {
      return null;
    }
    const def = BODY_MAP[preset];
    if (!def || def.kind === 'spacecraft' || def.kind === 'comet' || def.kind === 'asteroid') {
      return null;
    }
    if (def.parentId === 'sun') return def.id;
    return def.parentId;
  }

  private isBodyGroupVisible(
    def: CelestialBodyDef,
    activePreset: PresetId,
    activeParentId: BodyId | null,
  ): boolean {
    if (def.id === 'sun' || def.id === activePreset) return true;

    if (this.missionReplay) {
      if (def.kind === 'comet' || def.kind === 'asteroid') return false;
      if (def.kind === 'spacecraft') {
        if (
          def.id === this.missionReplay.probeId ||
          (def.id === 'voyager-1' && this.missionReplay.probeId === 'voyager-2')
        ) {
          return true;
        }
        return def.probeCategory === 'inner-system'
          ? this.layers.innerProbes
          : this.layers.deepSpaceProbes;
      }
      return true;
    }

    if (def.kind === 'spacecraft') {
      return def.probeCategory === 'inner-system'
        ? this.layers.innerProbes
        : this.layers.deepSpaceProbes;
    }
    if (def.kind === 'comet') return this.layers.comets;
    if (def.kind === 'asteroid') return this.layers.asteroids;

    if (this.layers.planets) return true;
    if (def.kind === 'planet' || def.kind === 'dwarf-planet') {
      return def.id === activeParentId || (def.id === 'earth' && activePreset === 'earth-moon');
    }
    if (def.kind === 'moon') {
      return (
        def.parentId === activePreset ||
        (def.id === 'moon' && activePreset === 'earth-moon')
      );
    }
    return true;
  }

  private projectToScreen(
    worldPos: THREE.Vector3,
    width: number,
    height: number,
  ): { x: number; y: number; inFront: boolean } {
    this.tmpVec.copy(worldPos).project(this.camera);
    const inFront = this.tmpVec.z >= -1 && this.tmpVec.z <= 1;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * width,
      y: (-this.tmpVec.y * 0.5 + 0.5) * height,
      inFront,
    };
  }

  private computeScaleBar(height: number): {
    km: number;
    label: string;
    widthPx: number;
  } {
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const kmPerPx = (2 * this.cameraController.distanceKm * Math.tan(fovRad / 2)) / height;

    // Show physical meters when zoomed in close to a 3D spacecraft model
    const activeDef = BODY_MAP[this.cameraController.activePreset];
    if (
      activeDef?.kind === 'spacecraft' &&
      activeDef.inspectionScaleMeters &&
      this.cameraController.distanceKm < 400
    ) {
      const metersPerKm = activeDef.inspectionScaleMeters / activeDef.radiusKm;
      const metersPerPx = kmPerPx * metersPerKm;
      const targetMeters = metersPerPx * 110;
      const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, targetMeters))));
      let niceM = pow10;
      for (const c of [1, 2, 5, 10]) {
        if (c * pow10 >= targetMeters * 0.7) {
          niceM = c * pow10;
          break;
        }
      }
      const widthPx = Math.max(40, Math.min(200, niceM / metersPerPx));
      const label = niceM >= 1 ? `${niceM % 1 === 0 ? niceM : niceM.toFixed(1)} m` : `${(niceM * 100).toFixed(0)} cm`;
      return { km: niceM / metersPerKm, label, widthPx };
    }

    const targetKm = kmPerPx * 110;

    const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(1, targetKm))));
    const candidates = [1, 2, 5, 10];
    let niceKm = pow10;
    for (const c of candidates) {
      if (c * pow10 >= targetKm * 0.7) {
        niceKm = c * pow10;
        break;
      }
    }
    const widthPx = Math.max(40, Math.min(200, niceKm / kmPerPx));

    let label: string;
    if (niceKm >= AU_KM * 0.1) {
      const au = niceKm / AU_KM;
      label = `${au >= 1 ? au.toFixed(1) : au.toFixed(2)} AU`;
    } else if (niceKm >= 1_000_000) {
      label = `${(niceKm / 1_000_000).toFixed(niceKm % 1_000_000 === 0 ? 0 : 1)}M km`;
    } else {
      label = `${Math.round(niceKm).toLocaleString('en-US')} km`;
    }
    return { km: niceKm, label, widthPx };
  }

  private animate = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    const prevJd = this.simJd;
    let pendingTriggeredPhoto: FlybyPhotoEvent | null = null;
    if (!this.paused) {
      if (this.missionReplay) {
        if (this.missionReplay.awaitingEarthFrame) {
          const frame0 = evaluateMissionReplay(
            this.missionReplay.probeId,
            0,
            this.missionReplay.targetEndJd,
          );
          this.simJd = frame0.jd;
          if (!this.cameraController.isTransitioning()) {
            this.missionReplay.framingHoldSec -= dt;
            if (this.missionReplay.framingHoldSec <= 0) {
              this.missionReplay.awaitingEarthFrame = false;
              this.missionReplay.phaseLabel = frame0.phaseLabel;
              this.callbacks.onMissionReplayState?.({
                probeId: this.missionReplay.probeId,
                progress: 0,
                phaseLabel: frame0.phaseLabel,
                effectiveSpeed: frame0.effectiveSpeedSecPerSec,
              });
            }
          }
        } else if (this.missionReplay.photoHoldSec > 0) {
          this.missionReplay.photoHoldSec -= dt;
          if (this.missionReplay.photoHoldSec <= 0) {
            this.missionReplay.photoHoldSec = 0;
            this.callbacks.onFlybyPhoto?.(null);
          }
        } else {
          const dir = this.timeSpeed < 0 ? -1 : 1;
          const nextU = this.missionReplay.progress + dir * (dt / this.missionReplay.durationSec);
          if (nextU >= 1) {
            this.simJd = this.missionReplay.targetEndJd;
            this.missionReplay = null;
            this.launchRocketRig.group.visible = false;
            this.launchRocketRig.trailLine.visible = false;
            this.cameraController.stopMissionReplayView(true);
            this.timeSpeed = 1;
            this.callbacks.onFlybyPhoto?.(null);
            this.callbacks.onMissionReplayState?.(null);
            this.callbacks.onMissionReplayFinished?.();
          } else if (nextU <= 0) {
            const frame0 = evaluateMissionReplay(
              this.missionReplay.probeId,
              0,
              this.missionReplay.targetEndJd,
            );
            this.missionReplay.progress = 0;
            this.missionReplay.phaseLabel = frame0.phaseLabel;
            this.simJd = frame0.jd;
            this.paused = true;
            this.cameraController.setReplayProgress(0);
            this.callbacks.onMissionReplayState?.({
              probeId: this.missionReplay.probeId,
              progress: 0,
              phaseLabel: frame0.phaseLabel,
              effectiveSpeed: frame0.effectiveSpeedSecPerSec,
            });
          } else {
            const frame = evaluateMissionReplay(
              this.missionReplay.probeId,
              nextU,
              this.missionReplay.targetEndJd,
            );
            let triggeredPhoto: FlybyPhotoEvent | null = null;
            if (dir > 0) {
              for (const photo of getFlybyPhotosForProbe(this.missionReplay.probeId)) {
                if (
                  !this.missionReplay.shownPhotoIds.has(photo.id) &&
                  prevJd < photo.triggerJd &&
                  frame.jd >= photo.triggerJd
                ) {
                  triggeredPhoto = photo;
                  break;
                }
              }
            }

            if (triggeredPhoto) {
              this.missionReplay.shownPhotoIds.add(triggeredPhoto.id);
              const snapU = jdToReplayProgress(
                this.missionReplay.probeId,
                triggeredPhoto.triggerJd,
                this.missionReplay.targetEndJd,
              );
              const snapFrame = evaluateMissionReplay(
                this.missionReplay.probeId,
                snapU,
                this.missionReplay.targetEndJd,
              );
              this.missionReplay.progress = snapU;
              this.missionReplay.phaseLabel = snapFrame.phaseLabel;
              this.missionReplay.photoHoldSec = 3.2;
              this.simJd = triggeredPhoto.triggerJd;
              this.cameraController.setReplayProgress(snapU);
              pendingTriggeredPhoto = triggeredPhoto;
              this.callbacks.onMissionReplayState?.({
                probeId: this.missionReplay.probeId,
                progress: snapU,
                phaseLabel: snapFrame.phaseLabel,
                effectiveSpeed: snapFrame.effectiveSpeedSecPerSec,
              });
            } else {
              this.missionReplay.progress = nextU;
              this.simJd = frame.jd;
              this.missionReplay.phaseLabel = frame.phaseLabel;
              this.cameraController.setReplayProgress(nextU);
              if (nowMs - this.lastReplayStateEmitMs > 70) {
                this.lastReplayStateEmitMs = nowMs;
                this.callbacks.onMissionReplayState?.({
                  probeId: this.missionReplay.probeId,
                  progress: nextU,
                  phaseLabel: frame.phaseLabel,
                  effectiveSpeed: frame.effectiveSpeedSecPerSec,
                });
              }
            }
          }
        }
      } else {
        this.simJd = clampEphemerisJd(this.simJd + (this.timeSpeed * dt) / SECONDS_PER_DAY);
      }

      if (this.birthdayJd !== null) {
        const crossedForward = prevJd < this.birthdayJd && this.simJd >= this.birthdayJd;
        const crossedBackward = prevJd > this.birthdayJd && this.simJd <= this.birthdayJd;
        if ((crossedForward || crossedBackward) && !this.birthdayTriggered) {
          this.birthdayTriggered = true;
          this.callbacks.onBirthdayReached?.(evaluateSystem(this.birthdayJd));
        } else if (
          this.birthdayTriggered &&
          Math.abs(this.simJd - this.birthdayJd) > 0.08
        ) {
          this.birthdayTriggered = false;
        }
      }
    }

    const targetBlend = this.scaleMode === 'overview' ? 1 : 0;
    this.overviewBlend += (targetBlend - this.overviewBlend) * (1 - Math.exp(-8 * dt));
    if (Math.abs(targetBlend - this.overviewBlend) < 0.0005) {
      this.overviewBlend = targetBlend;
    }

    const snap = evaluateSystem(this.simJd);
    this.currentSnapshot = snap;

    if (
      this.missionReplay &&
      BODY_MAP[this.missionReplay.probeId]?.probeCategory !== 'inner-system' &&
      !this.missionReplay.innerLabelsHidden
    ) {
      const probeDistSun = snap.bodies[this.missionReplay.probeId]?.distanceToSunKm ?? 0;
      const shouldHide =
        this.missionReplay.probeId === 'cassini-huygens'
          ? this.missionReplay.progress >= 0.56 && probeDistSun > 2.2 * AU_KM
          : this.missionReplay.progress >= 0.4 || probeDistSun > 2.2 * AU_KM;
      if (shouldHide) {
        this.missionReplay.innerLabelsHidden = true;
      }
    }

    const focusedId = BODY_MAP[this.cameraController.activePreset]
      ? this.cameraController.activePreset
      : 'earth';
    const focusedRadiusU = this.getVisualRadiusKm(focusedId) * KM_TO_UNIT;

    this.cameraController.update(
      dt,
      this.camera,
      snap,
      focusedRadiusU,
      (id) => this.getVisualPositionKm(id, snap),
      (id) => this.getVisualRadiusKm(id),
      this.overviewBlend,
    );

    const originKm = this.cameraController.currentFocusKm;
    const toScenePos = (p: Vec3, out: THREE.Vector3): THREE.Vector3 =>
      out.set(
        (p.x - originKm.x) * KM_TO_UNIT,
        (p.y - originKm.y) * KM_TO_UNIT,
        (p.z - originKm.z) * KM_TO_UNIT,
      );

    // 1. Sun
    const sunRadiusU = this.getVisualRadiusKm('sun') * KM_TO_UNIT;
    toScenePos(snap.bodies['sun'].positionKm, this.sunGroup.position);
    this.sunGroup.scale.setScalar(sunRadiusU);
    this.sunMesh.rotation.y = snap.bodies['sun'].rotationRad;
    this.sunMat.uniforms.uTime.value = this.elapsedSec;
    this.sunCoronaMat.uniforms.uTime.value = this.elapsedSec;

    this.sunFlareSprite.position.copy(this.sunGroup.position);
    const camToSunU = this.sunGroup.position.distanceTo(this.camera.position);
    const flareScale = Math.max(sunRadiusU * 3.4, camToSunU * 0.036);
    this.sunFlareSprite.scale.set(flareScale, flareScale, 1);

    const sunPosW = this.sunGroup.position;

    const activeParentId = this.getActiveParentPlanetId();
    const activePreset = this.cameraController.activePreset;

    // 2. Earth
    const earthRadiusU = this.getVisualRadiusKm('earth') * KM_TO_UNIT;
    toScenePos(snap.bodies['earth'].positionKm, this.earthTiltGroup.position);
    this.earthTiltGroup.visible = this.isBodyGroupVisible(
      BODY_MAP['earth'],
      activePreset,
      activeParentId,
    );
    this.earthTiltGroup.scale.setScalar(earthRadiusU);
    this.earthMesh.rotation.y = snap.bodies['earth'].rotationRad;
    this.earthCloudsMesh.rotation.y = snap.bodies['earth'].rotationRad + this.elapsedSec * 0.004;

    // 3. Moon
    const moonRadiusU = this.getVisualRadiusKm('moon') * KM_TO_UNIT;
    toScenePos(this.getVisualPositionKm('moon', snap), this.moonTiltGroup.position);
    this.moonTiltGroup.scale.setScalar(moonRadiusU);
    // Hide the Moon once outer-system probe replays have left the Earth–Moon neighbourhood
    const hideMoonInReplay =
      Boolean(this.missionReplay) &&
      this.missionReplay!.probeId !== 'parker-solar-probe' &&
      this.missionReplay!.progress > 0.3;
    this.moonTiltGroup.visible =
      !hideMoonInReplay &&
      this.isBodyGroupVisible(BODY_MAP['moon'], activePreset, activeParentId);
    this.moonMesh.rotation.y = snap.bodies['moon'].rotationRad;

    this.earthMat.uniforms.uSunPosW.value.copy(sunPosW);
    this.earthMat.uniforms.uSunRadius.value = sunRadiusU;
    this.earthMat.uniforms.uMoonPosW.value.copy(this.moonTiltGroup.position);
    this.earthMat.uniforms.uMoonRadius.value = moonRadiusU;

    this.earthCloudsMat.uniforms.uSunPosW.value.copy(sunPosW);
    this.earthCloudsMat.uniforms.uSunRadius.value = sunRadiusU;
    this.earthCloudsMat.uniforms.uMoonPosW.value.copy(this.moonTiltGroup.position);
    this.earthCloudsMat.uniforms.uMoonRadius.value = moonRadiusU;

    this.earthAtmoMat.uniforms.uSunPosW.value.copy(sunPosW);

    this.moonMat.uniforms.uSunPosW.value.copy(sunPosW);
    this.moonMat.uniforms.uSunRadius.value = sunRadiusU;
    this.moonMat.uniforms.uEarthPosW.value.copy(this.earthTiltGroup.position);
    this.moonMat.uniforms.uEarthRadius.value = earthRadiusU;

    // 4. Generic planets, Pluto & moons
    for (const rig of this.genericRigs.values()) {
      const { def, tiltGroup, mesh, material, ringMaterial } = rig;
      const visible = this.isBodyGroupVisible(def, activePreset, activeParentId);
      tiltGroup.visible = visible;
      if (!visible) continue;

      const rU = this.getVisualRadiusKm(def.id) * KM_TO_UNIT;
      toScenePos(this.getVisualPositionKm(def.id, snap), tiltGroup.position);
      tiltGroup.scale.setScalar(rU);
      mesh.rotation.y = snap.bodies[def.id].rotationRad;

      material.uniforms.uSunPosW.value.copy(sunPosW);
      if (def.ring) {
        material.uniforms.uHasRing.value = 1.0;
        material.uniforms.uRingInner.value = def.ring.innerRadiusRatio * rU;
        material.uniforms.uRingOuter.value = def.ring.outerRadiusRatio * rU;
        material.uniforms.uRingCenterW.value.copy(tiltGroup.position);
        this.tmpNormal.set(0, 1, 0).applyQuaternion(tiltGroup.quaternion).normalize();
        material.uniforms.uRingNormalW.value.copy(this.tmpNormal);
      }
      if (ringMaterial) {
        ringMaterial.uniforms.uSunPosW.value.copy(sunPosW);
        ringMaterial.uniforms.uPlanetCenterW.value.copy(tiltGroup.position);
        ringMaterial.uniforms.uPlanetRadius.value = rU;
      }
    }

    // 4a. 3D Comets & Asteroids with sun-oriented dynamic coma and dual tails
    for (const rig of this.smallBodyRigs.values()) {
      const { def, group } = rig;
      const isSelected = activePreset === def.id;
      const visible = this.isBodyGroupVisible(def, activePreset, activeParentId);
      group.visible = visible;
      if (!visible) continue;

      const rU = this.getVisualRadiusKm(def.id) * KM_TO_UNIT;
      const bodyState = snap.bodies[def.id];
      toScenePos(bodyState.positionKm, group.position);
      rig.update({
        rotationRad: bodyState.rotationRad,
        elapsedSec: this.elapsedSec,
        sunPosW,
        velocityKmS: bodyState.velocityKmS,
        distanceToSunKm: bodyState.distanceToSunKm,
        visualRadiusU: rU,
        isFocused: isSelected,
        hideMacroTail: this.missionReplay !== null && !isSelected,
      });
    }

    // 4b. Spacecraft rigs & Cape Canaveral 3D spherical-orbital rocket launch
    const activeLaunch = this.missionReplay
      ? getActiveLaunchWindow(this.missionReplay.probeId, this.missionReplay.progress)
      : null;

    let activeSimLaunchT = 1;
    if (activeLaunch && this.missionReplay) {
      if (this.activeLaunchVariantProbeId !== activeLaunch.vehicleProbeId) {
        this.activeLaunchVariantProbeId = activeLaunch.vehicleProbeId;
        this.launchRocketRig.setVariant(
          getLaunchVehicleForProbe(activeLaunch.vehicleProbeId),
        );
      }

      const vehicleId = activeLaunch.vehicleProbeId;
      const vehicleLaunchJd = getSpacecraftLaunchJd(vehicleId) ?? this.simJd;
      const launchDays = EARTH_DEPARTURE_HOURS / 24;
      const simLaunchT = this.missionReplay.awaitingEarthFrame
        ? 0
        : Math.max(0, Math.min(1, (this.simJd - vehicleLaunchJd) / launchDays));
      activeSimLaunchT = simLaunchT;

      const evalAscentPos = (tau: number): THREE.Vector3 => {
        const { offsetKm } = evalLaunchAscentVecKm(
          vehicleId,
          tau,
          vehicleLaunchJd,
          (pId, tJd) => getBodyPositionKm(pId, tJd),
        );
        return this.earthTiltGroup.position
          .clone()
          .add(
            new THREE.Vector3(
              offsetKm.x * KM_TO_UNIT,
              offsetKm.y * KM_TO_UNIT,
              offsetKm.z * KM_TO_UNIT,
            ),
          );
      };

      const ascentNow = evalLaunchAscentVecKm(
        vehicleId,
        simLaunchT,
        vehicleLaunchJd,
        (pId, tJd) => getBodyPositionKm(pId, tJd),
      );
      const posNow = this.earthTiltGroup.position
        .clone()
        .add(
          new THREE.Vector3(
            ascentNow.offsetKm.x * KM_TO_UNIT,
            ascentNow.offsetKm.y * KM_TO_UNIT,
            ascentNow.offsetKm.z * KM_TO_UNIT,
          ),
        );
      const flightAxis = new THREE.Vector3(
        ascentNow.flightAxis.x,
        ascentNow.flightAxis.y,
        ascentNow.flightAxis.z,
      ).normalize();

      this.launchRocketRig.group.position.copy(posNow);
      this.launchRocketRig.group.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        flightAxis,
      );
      // Half-size (~0.17 * Earth radius) keeps rocket crisp without dwarfing Florida
      this.launchRocketRig.group.scale.setScalar(earthRadiusU * 0.17);
      this.launchRocketRig.group.visible = true;
      this.launchRocketRig.update(simLaunchT, this.elapsedSec);

      // Show ascending contrail strictly up to spacecraft deployment so OrbitLines takes over cleanly
      if (simLaunchT > 0.004 && simLaunchT <= DEPLOY_LAUNCH_T + 0.02) {
        const trailPts: THREE.Vector3[] = [];
        const samples = 48;
        const headT = Math.min(simLaunchT, DEPLOY_LAUNCH_T);
        for (let i = 0; i <= samples; i++) {
          trailPts.push(evalAscentPos((headT * i) / samples));
        }
        this.launchRocketRig.updateTrail(trailPts, true);
      } else {
        this.launchRocketRig.updateTrail([], false);
      }
    } else {
      this.launchRocketRig.group.visible = false;
      this.launchRocketRig.updateTrail([], false);
    }

    for (const rig of this.spacecraftRigs.values()) {
      const { def, bundle } = rig;
      if (!this.isBodyGroupVisible(def, activePreset, activeParentId)) {
        bundle.group.visible = false;
        continue;
      }
      const launchJd = getSpacecraftLaunchJd(def.id);
      if (launchJd !== null && this.simJd < launchJd) {
        bundle.group.visible = false;
        continue;
      }
      const retiredEndJd =
        def.id === 'cassini-huygens'
          ? CASSINI_END_JD + 1.5
          : def.id === 'mariner-10'
            ? MARINER10_END_JD + 2.0
            : def.id === 'viking-1'
              ? VIKING1_END_JD + 2.0
              : null;
      if (retiredEndJd !== null && this.simJd > retiredEndJd && this.missionReplay?.probeId !== def.id) {
        bundle.group.visible = false;
        continue;
      }
      const rU = this.getVisualRadiusKm(def.id) * KM_TO_UNIT;
      toScenePos(snap.bodies[def.id].positionKm, bundle.group.position);

      if (
        activeLaunch &&
        activeLaunch.vehicleProbeId === def.id &&
        activeSimLaunchT < DEPLOY_LAUNCH_T - 0.02
      ) {
        bundle.group.visible = false;
        continue;
      }

      bundle.group.visible = true;
      bundle.group.scale.setScalar(rU);
      bundle.group.lookAt(
        def.spacecraftPointTarget === 'sun' ? sunPosW : this.earthTiltGroup.position,
      );
    }

    // Update PBR directional sunlight from Sun toward current floating origin (0,0,0)
    const sunDir = sunPosW.clone();
    if (sunDir.lengthSq() > 1e-6) {
      sunDir.normalize();
      this.sunLight.position.copy(sunDir).multiplyScalar(500);
    } else {
      this.sunLight.position.set(500, 100, 0);
    }
    this.sunLight.target.position.set(0, 0, 0);

    // 5. Skybox, Starfield, Ecliptic Rings & Zero-Lag Orbit Trails
    this.skyboxMesh.position.copy(this.camera.position);
    this.starfield.position.copy(this.camera.position);
    this.eclipticRings.position.copy(sunPosW);

    this.orbitLines.setMoonHidden(hideMoonInReplay);
    this.orbitLines.update(
      this.simJd,
      originKm,
      snap,
      activePreset,
      activeParentId,
      (pId) => this.getMoonOrbitMultiplier(pId),
      this.missionReplay?.probeId ?? null,
      {
        planets: this.layers.planets,
        innerProbes: this.layers.innerProbes,
        deepSpaceProbes: this.layers.deepSpaceProbes,
        comets: this.layers.comets,
        asteroids: this.layers.asteroids,
      },
    );

    // 6. Render
    this.camera.updateMatrixWorld();
    this.composer.render();

    // 7. Project beacons, distance vectors & scale bar
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const fovRad = (this.camera.fov * Math.PI) / 180;

    const getWorldPosForBody = (id: BodyId, out: THREE.Vector3): THREE.Vector3 => {
      if (id === 'sun') return out.copy(this.sunGroup.position);
      if (id === 'earth') return out.copy(this.earthTiltGroup.position);
      if (id === 'moon') return out.copy(this.moonTiltGroup.position);
      const scRig = this.spacecraftRigs.get(id);
      if (scRig) return out.copy(scRig.bundle.group.position);
      const sbRig = this.smallBodyRigs.get(id);
      if (sbRig) return out.copy(sbRig.group.position);
      const rig = this.genericRigs.get(id);
      return rig ? out.copy(rig.tiltGroup.position) : out.set(0, 0, 0);
    };

    if (pendingTriggeredPhoto) {
      const worldPos = getWorldPosForBody(pendingTriggeredPhoto.probeId, new THREE.Vector3());
      const proj = this.projectToScreen(worldPos, width, height);
      this.callbacks.onFlybyPhoto?.({
        photo: pendingTriggeredPhoto,
        originX: proj.inFront ? proj.x : width * 0.5,
        originY: proj.inFront ? proj.y : height * 0.5,
      });
    }

    const projectBody = (def: CelestialBodyDef): ProjectedBody => {
      const worldPos = getWorldPosForBody(def.id, new THREE.Vector3());
      const visualRadiusU = this.getVisualRadiusKm(def.id) * KM_TO_UNIT;
      const distU = Math.max(0.0001, worldPos.distanceTo(this.camera.position));
      const apparentDiameterPx =
        ((2 * visualRadiusU) / (2 * distU * Math.tan(fovRad / 2))) * height;
      const proj = this.projectToScreen(worldPos, width, height);
      let opacityScale = 1;
      if (activeLaunch && activeLaunch.vehicleProbeId === def.id) {
        const fadeStart = DEPLOY_LAUNCH_T - 0.04;
        const k = Math.max(0, Math.min(1, (activeSimLaunchT - fadeStart) / 0.18));
        opacityScale = k * k * (3 - 2 * k);
      }
      return {
        id: def.id,
        name: def.name,
        color: def.color,
        x: proj.x,
        y: proj.y,
        visible:
          proj.inFront &&
          proj.x > -80 &&
          proj.x < width + 80 &&
          proj.y > -80 &&
          proj.y < height + 80,
        apparentDiameterPx,
        distanceToCameraKm: distU / KM_TO_UNIT,
        opacityScale,
      };
    };

    const projectedBodies: ProjectedBody[] = [];
    if (this.layers.beacons) {
      const candidates = CELESTIAL_BODIES.filter((d) => {
        if (d.id === 'moon' && hideMoonInReplay) return false;
        if (this.missionReplay?.innerLabelsHidden && INNER_SYSTEM_BODY_IDS.has(d.id)) {
          return false;
        }
        if (!this.isBodyGroupVisible(d, activePreset, activeParentId)) {
          return false;
        }
        if (d.kind === 'spacecraft') {
          const launchJd = getSpacecraftLaunchJd(d.id);
          if (launchJd !== null && this.simJd < launchJd) return false;
          const retiredEndJd =
            d.id === 'cassini-huygens'
              ? CASSINI_END_JD + 1.5
              : d.id === 'mariner-10'
                ? MARINER10_END_JD + 2.0
                : d.id === 'viking-1'
                  ? VIKING1_END_JD + 2.0
                  : null;
          if (retiredEndJd !== null && this.simJd > retiredEndJd && this.missionReplay?.probeId !== d.id) {
            return false;
          }
          if (
            activeLaunch &&
            activeLaunch.vehicleProbeId === d.id &&
            activeSimLaunchT < DEPLOY_LAUNCH_T - 0.04
          ) {
            return false;
          }
        }
        if (d.kind === 'comet' || d.kind === 'asteroid') {
          return true;
        }
        return (
          d.id === 'sun' ||
          d.parentId === 'sun' ||
          d.parentId === activeParentId ||
          (d.id === 'moon' && this.cameraController.activePreset === 'inner-system') ||
          (d.id === 'moon' && Boolean(this.missionReplay) && this.missionReplay!.progress < 0.40)
        );
      });
      for (const def of candidates) {
        projectedBodies.push(projectBody(def));
      }

      const byId = new Map(projectedBodies.map((b) => [b.id, b]));
      const sunProj = byId.get('sun');
      const v1LaunchJd = getSpacecraftLaunchJd('voyager-1');
      const acceptedSmallBeacons: ProjectedBody[] = [];
      for (const b of projectedBodies) {
        const def = BODY_MAP[b.id];
        if (!def?.parentId) continue;
        const isV1DuringV2Replay =
          def.id === 'voyager-1' &&
          this.missionReplay?.probeId === 'voyager-2' &&
          v1LaunchJd !== null &&
          this.simJd >= v1LaunchJd;
        const isPrioritySpacecraft =
          def.kind === 'spacecraft' &&
          (def.id === this.cameraController.activePreset ||
            def.id === this.missionReplay?.probeId ||
            isV1DuringV2Replay);
        if (isPrioritySpacecraft || def.id === this.cameraController.activePreset) {
          continue;
        }
        if (def.kind === 'comet' || def.kind === 'asteroid') {
          if (!b.visible) continue;
          // Hide crowded unselected small-body labels near Sun or near other small bodies
          if (sunProj && sunProj.visible && Math.hypot(b.x - sunProj.x, b.y - sunProj.y) < 58) {
            b.visible = false;
            continue;
          }
          let crowded = false;
          for (const prev of acceptedSmallBeacons) {
            if (Math.hypot(b.x - prev.x, b.y - prev.y) < 54) {
              crowded = true;
              break;
            }
          }
          if (crowded) {
            b.visible = false;
            continue;
          }
          acceptedSmallBeacons.push(b);
          continue;
        }
        const parentProj = byId.get(def.parentId);
        if (parentProj && parentProj.visible && b.visible) {
          const distPx = Math.hypot(b.x - parentProj.x, b.y - parentProj.y);
          const minSepPx =
            def.kind === 'spacecraft' && this.cameraController.distanceKm < 5 * AU_KM
              ? 14
              : def.parentId === 'sun'
                ? 42
                : 28;
          if (distPx < minSepPx) {
            b.visible = false;
          }
        }
        if (
          b.visible &&
          sunProj &&
          sunProj.visible &&
          def.parentId === 'sun' &&
          this.cameraController.distanceKm > 10 * AU_KM
        ) {
          const distSunPx = Math.hypot(b.x - sunProj.x, b.y - sunProj.y);
          if (distSunPx < 48) {
            b.visible = false;
          }
        }
      }
    }

    const distanceLinks: ProjectedDistanceLink[] = [];
    if (this.layers.distances) {
      const preset = this.cameraController.activePreset;
      const bodyDef = BODY_MAP[preset];

      if (bodyDef && bodyDef.kind === 'moon' && bodyDef.parentId) {
        const parentDef = BODY_MAP[bodyDef.parentId];
        const pParent = this.projectToScreen(
          getWorldPosForBody(parentDef.id, new THREE.Vector3()),
          width,
          height,
        );
        const pMoon = this.projectToScreen(
          getWorldPosForBody(bodyDef.id, new THREE.Vector3()),
          width,
          height,
        );
        const dKm = snap.bodies[bodyDef.id].distanceToParentKm;
        distanceLinks.push({
          id: 'primary',
          label: `${Math.round(dKm).toLocaleString('en-US')} km`,
          sublabel: `${parentDef.name}–${bodyDef.name} · ${(dKm / 299_792.458).toFixed(2)} lt-s`,
          x1: pParent.x,
          y1: pParent.y,
          x2: pMoon.x,
          y2: pMoon.y,
          visible: pParent.inFront && pMoon.inFront,
          color: bodyDef.color,
        });
      } else if (bodyDef && bodyDef.parentId === 'sun') {
        const pSun = this.projectToScreen(sunPosW, width, height);
        const pBody = this.projectToScreen(
          getWorldPosForBody(bodyDef.id, new THREE.Vector3()),
          width,
          height,
        );
        const dKm = snap.bodies[bodyDef.id].distanceToSunKm;
        const ltMin = dKm / 299_792.458 / 60;
        const ltText =
          ltMin >= 60
            ? `${(ltMin / 60).toFixed(2)} lt-hr`
            : `${ltMin.toFixed(2)} lt-min`;
        distanceLinks.push({
          id: 'primary',
          label: `${(dKm / AU_KM).toFixed(3)} AU`,
          sublabel: `Sun–${bodyDef.name} · ${(dKm / 1_000_000).toFixed(1)}M km · ${ltText}`,
          x1: pSun.x,
          y1: pSun.y,
          x2: pBody.x,
          y2: pBody.y,
          visible: pSun.inFront && pBody.inFront,
          color: bodyDef.color,
        });
      } else {
        const pSun = this.projectToScreen(sunPosW, width, height);
        const pEarth = this.projectToScreen(this.earthTiltGroup.position, width, height);
        const pMoon = this.projectToScreen(this.moonTiltGroup.position, width, height);
        const sunEarthLtMin = (snap.sunEarthDistanceKm / 299_792.458 / 60).toFixed(2);
        const earthMoonLtSec = (snap.earthMoonDistanceKm / 299_792.458).toFixed(2);

        distanceLinks.push(
          {
            id: 'primary',
            label: `${(snap.sunEarthDistanceKm / 1_000_000).toFixed(2)}M km`,
            sublabel: `${(snap.sunEarthDistanceKm / AU_KM).toFixed(4)} AU · ${sunEarthLtMin} lt-min`,
            x1: pSun.x,
            y1: pSun.y,
            x2: pEarth.x,
            y2: pEarth.y,
            visible: pSun.inFront && pEarth.inFront,
            color: '#fbbf24',
          },
          {
            id: 'secondary',
            label: `${Math.round(snap.earthMoonDistanceKm).toLocaleString('en-US')} km`,
            sublabel: `${earthMoonLtSec} lt-s`,
            x1: pEarth.x,
            y1: pEarth.y,
            x2: pMoon.x,
            y2: pMoon.y,
            visible: pEarth.inFront && pMoon.inFront,
            color: '#38bdf8',
          },
        );
      }
    }

    const scaleBar = this.computeScaleBar(height);
    const earthScreen = this.projectToScreen(this.earthTiltGroup.position, width, height);

    this.callbacks.onOverlayFrame({
      bodies: projectedBodies,
      distanceLinks,
      earthScreen,
      scaleBarKm: scaleBar.km,
      scaleBarLabel: scaleBar.label,
      scaleBarWidthPx: scaleBar.widthPx,
    });

    if (nowMs - this.lastSnapshotEmitMs > 55) {
      this.lastSnapshotEmitMs = nowMs;
      this.callbacks.onSnapshot(snap);
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.prefetchTimerId !== null) {
      window.clearTimeout(this.prefetchTimerId);
      this.prefetchTimerId = null;
    }
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.cameraController.dispose();
    this.orbitLines.dispose();
    for (const tex of this.loadedTextures) {
      tex.dispose();
    }
    this.sharedSphereGeom.dispose();
    for (const geom of this.customGeometries) {
      geom.dispose();
    }
    for (const rig of this.spacecraftRigs.values()) {
      rig.bundle.dispose();
    }
    for (const rig of this.smallBodyRigs.values()) {
      rig.dispose();
    }
    this.launchRocketRig.dispose();
    this.starfield.geometry.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
