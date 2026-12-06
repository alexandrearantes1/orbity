import * as THREE from 'three';
import { BODY_MAP } from '../astronomy/catalog';
import { AU_KM, KM_TO_UNIT } from '../astronomy/constants';
import { getActiveLaunchWindow } from '../astronomy/missionReplay';
import {
  getEarthSurfaceNormalThreeYUp,
  getSpacecraftLaunchPadCoords,
} from '../astronomy/spacecraft';
import type { BodyId, PresetId, SystemSnapshot, Vec3 } from '../astronomy/types';

export interface AutopilotStop {
  preset: PresetId;
  caption: string;
  durationSec: number;
  azimuthDelta: number;
  polar: number;
}

export const AUTOPILOT_STOPS: AutopilotStop[] = [
  {
    preset: 'earth',
    caption: 'Earth · 12,742 km diameter, tilted 23.44° to the ecliptic plane',
    durationSec: 8.5,
    azimuthDelta: 0.48,
    polar: 1.24,
  },
  {
    preset: 'earth-moon',
    caption: 'Earth–Moon 1:1 · 384,400 km of empty space — 30 Earths could fit between them',
    durationSec: 8.5,
    azimuthDelta: 0.42,
    polar: 1.08,
  },
  {
    preset: 'jupiter',
    caption: 'Jupiter · 5.20 AU, spinning every 9h 55m with Io, Europa, Ganymede & Callisto',
    durationSec: 8.5,
    azimuthDelta: 0.45,
    polar: 1.26,
  },
  {
    preset: 'saturn',
    caption: 'Saturn · 9.54 AU, crowned by 270,000 km icy rings & golden-hazed Titan',
    durationSec: 9.0,
    azimuthDelta: 0.45,
    polar: 1.12,
  },
  {
    preset: 'pluto',
    caption: 'Pluto & Charon · 39.5 AU, Tombaugh Regio heart on a 17.1° inclined orbit (Sorry, Neil!)',
    durationSec: 8.5,
    azimuthDelta: 0.45,
    polar: 1.22,
  },
  {
    preset: 'solar-system',
    caption: 'Full Solar System · 40 AU out to Pluto — sunlight takes over 5 hours to cross',
    durationSec: 9.5,
    azimuthDelta: 0.36,
    polar: 0.9,
  },
  {
    preset: 'sun',
    caption: 'The Sun · 1.39 million km wide, holding 99.86% of the Solar System’s mass',
    durationSec: 8.0,
    azimuthDelta: 0.45,
    polar: 1.28,
  },
];

interface TransitionState {
  active: boolean;
  elapsed: number;
  duration: number;
  startFocusKm: Vec3;
  startLogDist: number;
  targetLogDist: number;
  startAzimuth: number;
  targetAzimuth: number;
  startPolar: number;
  targetPolar: number;
}

export class CameraController {
  public activePreset: PresetId = 'earth';
  public currentFocusKm: Vec3 = { x: 0, y: 0, z: 0 };
  public distanceKm = 27_000;
  public azimuth = 2.35;
  public polar = 1.22;

  private targetAzimuth = 2.35;
  private targetPolar = 1.22;
  private targetDistanceKm = 27_000;

  private minDistanceKm = 25;
  private maxDistanceKm = 800 * AU_KM;

  private autopilotEnabled = false;
  public idleDriftEnabled = true;
  private autopilotIndex = 0;
  private autopilotElapsed = 0;
  private replayTrackProbeId: BodyId | null = null;
  private replayProgress = 0;
  private replayCameraAuto = false;
  private replayHoldFocusKm: Vec3 | null = null;

  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;

  private transition: TransitionState = {
    active: false,
    elapsed: 0,
    duration: 1.6,
    startFocusKm: { x: 0, y: 0, z: 0 },
    startLogDist: Math.log(27_000),
    targetLogDist: Math.log(27_000),
    startAzimuth: 2.35,
    targetAzimuth: 2.35,
    startPolar: 1.22,
    targetPolar: 1.22,
  };

  private readonly domElement: HTMLElement;
  private readonly onUserInteract?: () => void;
  private readonly onPresetAutoChange?: (preset: PresetId, caption: string) => void;

  constructor(
    domElement: HTMLElement,
    callbacks?: {
      onUserInteract?: () => void;
      onPresetAutoChange?: (preset: PresetId, caption: string) => void;
    },
  ) {
    this.domElement = domElement;
    this.onUserInteract = callbacks?.onUserInteract;
    this.onPresetAutoChange = callbacks?.onPresetAutoChange;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.domElement.removeEventListener('wheel', this.handleWheel);
  }

  private notifyUserInteraction(): void {
    this.idleDriftEnabled = false;
    this.replayCameraAuto = false;
    if (this.autopilotEnabled) {
      this.autopilotEnabled = false;
    }
    this.transition.active = false;
    this.onUserInteract?.();
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.notifyUserInteraction();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (!this.isDragging) return;

    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist > 0 && dist > 0) {
        const ratio = this.lastPinchDist / dist;
        this.targetDistanceKm = this.clampDistance(this.targetDistanceKm * ratio);
      }
      this.lastPinchDist = dist;
      return;
    }

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.targetAzimuth -= dx * 0.0055;
    this.targetPolar = Math.max(0.06, Math.min(Math.PI - 0.06, this.targetPolar - dy * 0.0055));
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }
    if (this.activePointers.size === 0) {
      this.isDragging = false;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.notifyUserInteraction();
    const delta = Math.max(-180, Math.min(180, e.deltaY));
    const zoomFactor = Math.exp(delta * 0.00145);
    this.targetDistanceKm = this.clampDistance(this.targetDistanceKm * zoomFactor);
  };

  private clampDistance(d: number): number {
    return Math.max(this.minDistanceKm, Math.min(this.maxDistanceKm, d));
  }

  public getTargetFocusKm(
    preset: PresetId,
    snapshot: SystemSnapshot,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
  ): Vec3 {
    if (
      preset === 'interstellar' ||
      preset === 'solar-system' ||
      preset === 'inner-system' ||
      preset === 'sun'
    ) {
      return { ...snapshot.bodies['sun'].positionKm };
    }
    if (preset === 'earth-moon') {
      const earth = getVisualBodyPosKm('earth');
      const moon = getVisualBodyPosKm('moon');
      return {
        x: earth.x * 0.65 + moon.x * 0.35,
        y: earth.y * 0.65 + moon.y * 0.35,
        z: earth.z * 0.65 + moon.z * 0.35,
      };
    }
    if (snapshot.bodies[preset]) {
      return getVisualBodyPosKm(preset);
    }
    return getVisualBodyPosKm('earth');
  }

  public getDefaultDistanceKm(
    preset: PresetId,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
  ): number {
    if (preset === 'interstellar') return 360 * AU_KM;
    if (preset === 'solar-system') return 112 * AU_KM;
    if (preset === 'inner-system') return 3.4 * AU_KM;
    if (preset === 'earth-moon') return 760_000 * (1 + overviewBlend * 4.5);

    const def = BODY_MAP[preset];
    if (!def) return 27_000;

    const visR = getVisualRadiusKm(preset);
    if (def.id === 'sun') return visR * 4.1;
    if (def.kind === 'spacecraft') return visR * 3.1;
    if (def.ring) {
      return visR * Math.max(4.4, def.ring.outerRadiusRatio * 2.55);
    }
    return Math.max(visR * 4.2, 42);
  }

  public snapToPreset(
    preset: PresetId,
    snapshot: SystemSnapshot,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
  ): void {
    this.activePreset = preset;
    this.currentFocusKm = this.getTargetFocusKm(preset, snapshot, getVisualBodyPosKm);
    const dist = this.getDefaultDistanceKm(preset, getVisualRadiusKm, overviewBlend);
    this.distanceKm = dist;
    this.targetDistanceKm = dist;

    const sun = snapshot.bodies['sun'].positionKm;
    const sunAngle = Math.atan2(
      sun.x - this.currentFocusKm.x,
      sun.z - this.currentFocusKm.z,
    );
    if (
      preset !== 'interstellar' &&
      preset !== 'solar-system' &&
      preset !== 'inner-system' &&
      preset !== 'sun'
    ) {
      this.azimuth = sunAngle + 0.85;
      this.targetAzimuth = this.azimuth;
      this.polar = 1.22;
      this.targetPolar = this.polar;
    } else {
      this.azimuth = 0.6;
      this.targetAzimuth = 0.6;
      this.polar = 0.88;
      this.targetPolar = 0.88;
    }
  }

  public flyToPreset(
    preset: PresetId,
    snapshot: SystemSnapshot,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
    options?: {
      distanceKm?: number;
      polar?: number;
      azimuthOffset?: number;
      exactAzimuth?: number;
      fromAutopilot?: boolean;
    },
  ): void {
    if (!options?.fromAutopilot) {
      this.autopilotEnabled = false;
    }
    this.replayHoldFocusKm = null;

    this.activePreset = preset;
    const dist =
      options?.distanceKm ?? this.getDefaultDistanceKm(preset, getVisualRadiusKm, overviewBlend);
    const focusTarget = this.getTargetFocusKm(preset, snapshot, getVisualBodyPosKm);
    const sun = snapshot.bodies['sun'].positionKm;
    const sunAz = Math.atan2(sun.x - focusTarget.x, sun.z - focusTarget.z);

    let desiredAz = this.azimuth;
    let desiredPolar = options?.polar ?? this.polar;

    if (preset === 'interstellar') {
      desiredAz = options?.azimuthOffset ?? 0.45;
      desiredPolar = options?.polar ?? 1.04;
    } else if (preset === 'solar-system' || preset === 'inner-system') {
      desiredAz =
        options?.azimuthOffset !== undefined ? 0.6 + options.azimuthOffset : this.azimuth + 0.35;
      desiredPolar = options?.polar ?? 0.9;
    } else if (preset === 'sun') {
      desiredAz =
        options?.azimuthOffset !== undefined ? 0.6 + options.azimuthOffset : this.azimuth + 0.45;
      desiredPolar = options?.polar ?? 1.26;
    } else if (preset === 'earth-moon') {
      desiredAz = sunAz + (options?.azimuthOffset ?? 1.55);
      desiredPolar = options?.polar ?? 1.08;
    } else if (preset === 'saturn' || preset === 'uranus') {
      desiredAz = sunAz + (options?.azimuthOffset ?? 0.72);
      desiredPolar = options?.polar ?? 1.1;
    } else if (preset === 'phobos' || preset === 'deimos') {
      desiredAz = sunAz + (options?.azimuthOffset ?? 0.52);
      desiredPolar = options?.polar ?? 1.18;
    } else if (BODY_MAP[preset]?.kind === 'spacecraft') {
      desiredAz = sunAz + (options?.azimuthOffset ?? 0.65);
      desiredPolar = options?.polar ?? 1.18;
    } else {
      desiredAz = sunAz + (options?.azimuthOffset ?? 0.88);
      desiredPolar = options?.polar ?? 1.22;
    }

    if (options?.exactAzimuth !== undefined) {
      desiredAz = options.exactAzimuth;
    }

    let azDiff = ((desiredAz - this.azimuth + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (azDiff < -Math.PI) azDiff += Math.PI * 2;
    const targetAz = this.azimuth + azDiff;

    this.transition = {
      active: true,
      elapsed: 0,
      duration: 1.55,
      startFocusKm: { ...this.currentFocusKm },
      startLogDist: Math.log(Math.max(10, this.distanceKm)),
      targetLogDist: Math.log(Math.max(10, dist)),
      startAzimuth: this.azimuth,
      targetAzimuth: targetAz,
      startPolar: this.polar,
      targetPolar: desiredPolar,
    };

    this.targetDistanceKm = dist;
    this.targetAzimuth = targetAz;
    this.targetPolar = desiredPolar;
  }

  public isTransitioning(): boolean {
    return this.transition.active;
  }

  public startMissionReplayView(
    probeId: BodyId,
    _initialDistanceKm: number,
    snapshot: SystemSnapshot,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
  ): void {
    this.idleDriftEnabled = false;
    this.replayTrackProbeId = probeId;
    this.replayProgress = 0;
    this.replayCameraAuto = true;
    this.replayHoldFocusKm = null;

    const activeLaunch = getActiveLaunchWindow(probeId, 0);
    const padProbeId = activeLaunch ? activeLaunch.vehicleProbeId : probeId;
    const pad = getSpacecraftLaunchPadCoords(padProbeId);
    const padNormal = getEarthSurfaceNormalThreeYUp(
      pad.latDeg,
      pad.lonDeg,
      snapshot.bodies.earth.rotationRad,
    );
    const capeAz = Math.atan2(padNormal.x, padNormal.z);
    const capePolar = Math.acos(Math.max(-0.96, Math.min(0.96, padNormal.y)));

    // Frame Cape Canaveral launch pad centered in the viewport before ignition
    this.flyToPreset(
      'earth',
      snapshot,
      getVisualBodyPosKm,
      getVisualRadiusKm,
      overviewBlend,
      {
        distanceKm: 20_500,
        polar: Math.max(0.76, Math.min(1.22, capePolar + 0.04)),
        exactAzimuth: capeAz + 0.18,
      },
    );
  }

  public setReplayProgress(u: number): void {
    this.replayProgress = Math.max(0, Math.min(1, u));
  }

  public resumeMissionReplayView(probeId: BodyId, progressU: number): void {
    this.idleDriftEnabled = false;
    this.replayTrackProbeId = probeId;
    this.replayProgress = Math.max(0, Math.min(1, progressU));
    this.replayCameraAuto = true;
    this.replayHoldFocusKm = null;
    this.transition.active = false;
  }

  public stopMissionReplayView(preserveFraming = false): void {
    if (preserveFraming) {
      this.replayHoldFocusKm = { ...this.currentFocusKm };
      this.targetDistanceKm = this.distanceKm;
      this.targetAzimuth = this.azimuth;
      this.targetPolar = this.polar;
      this.idleDriftEnabled = false;
    } else {
      this.replayHoldFocusKm = null;
    }
    this.replayTrackProbeId = null;
    this.replayCameraAuto = false;
    this.replayProgress = 0;
  }

  public setAutopilot(
    enabled: boolean,
    snapshot: SystemSnapshot,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
  ): void {
    this.autopilotEnabled = enabled;
    this.idleDriftEnabled = false;
    if (enabled) {
      this.autopilotIndex = 0;
      this.autopilotElapsed = 0;
      const stop = AUTOPILOT_STOPS[0];
      this.onPresetAutoChange?.(stop.preset, stop.caption);
      this.flyToPreset(
        stop.preset,
        snapshot,
        getVisualBodyPosKm,
        getVisualRadiusKm,
        overviewBlend,
        {
          polar: stop.polar,
          fromAutopilot: true,
        },
      );
    }
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    snapshot: SystemSnapshot,
    focusedVisualRadiusUnits: number,
    getVisualBodyPosKm: (id: BodyId) => Vec3,
    getVisualRadiusKm: (id: BodyId) => number,
    overviewBlend: number,
  ): void {
    const visualRadiusKm = focusedVisualRadiusUnits / KM_TO_UNIT;
    const isProbe = BODY_MAP[this.activePreset]?.kind === 'spacecraft';
    this.minDistanceKm = Math.max(isProbe ? 8 : 16, visualRadiusKm * (isProbe ? 1.15 : 1.48));

    const smoothstep = (a: number, b: number, x: number): number => {
      const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-6, b - a)));
      return t * t * (3 - 2 * t);
    };

    let desiredFocusKm =
      !this.replayTrackProbeId && this.replayHoldFocusKm
        ? { ...this.replayHoldFocusKm }
        : this.getTargetFocusKm(this.activePreset, snapshot, getVisualBodyPosKm);

    if (this.replayTrackProbeId) {
      const u = this.replayProgress;
      const replayProbe = this.replayTrackProbeId;
      const isV1 = replayProbe === 'voyager-1';
      const isParker = replayProbe === 'parker-solar-probe';
      const isCassini = replayProbe === 'cassini-huygens';
      const isMariner10 = replayProbe === 'mariner-10';
      const isViking1 = replayProbe === 'viking-1';

      const earthPos = getVisualBodyPosKm('earth');
      const moonPos = getVisualBodyPosKm('moon');
      const saturnPos = getVisualBodyPosKm('saturn');
      const marsPos = getVisualBodyPosKm('mars');
      const sunPos = snapshot.bodies['sun'].positionKm;
      const probePos = snapshot.bodies[replayProbe]?.positionKm ?? sunPos;

      const launchEndU = isParker ? 0.14 : 0.16;
      const moonEndU = isParker ? 0.24 : 0.30;
      const saturnTour = isCassini ? smoothstep(0.68, 0.76, u) : 0;
      const marsTour = isViking1 ? smoothstep(0.56, 0.64, u) : 0;

      // Track the ascending rocket directly in center frame, then glide to Earth+Probe+Moon
      const launchRocketFocus: Vec3 = {
        x: earthPos.x * 0.32 + probePos.x * 0.68,
        y: earthPos.y * 0.32 + probePos.y * 0.68,
        z: earthPos.z * 0.32 + probePos.z * 0.68,
      };
      const earthMoonAnchor: Vec3 = {
        x: earthPos.x * 0.52 + probePos.x * 0.38 + moonPos.x * 0.10,
        y: earthPos.y * 0.52 + probePos.y * 0.38 + moonPos.y * 0.10,
        z: earthPos.z * 0.52 + probePos.z * 0.38 + moonPos.z * 0.10,
      };
      const wLocal = smoothstep(launchEndU * 0.85, moonEndU, u);
      const localFocus: Vec3 = {
        x: launchRocketFocus.x * (1 - wLocal) + earthMoonAnchor.x * wLocal,
        y: launchRocketFocus.y * (1 - wLocal) + earthMoonAnchor.y * wLocal,
        z: launchRocketFocus.z * (1 - wLocal) + earthMoonAnchor.z * wLocal,
      };

      const leaveEarth = smoothstep(moonEndU - 0.04, moonEndU + 0.14, u);
      const distLeave = Math.pow(leaveEarth, 0.52);
      const focusLeave = leaveEarth * leaveEarth;
      // Keep outer probes inside central 1/3 of screen while holding the Solar System in view
      const probeBias =
        isParker || isMariner10
          ? 0.26 * (1 - smoothstep(0.32, 0.50, u))
          : isViking1
            ? 0.30 + 0.42 * smoothstep(0.36, 0.54, u)
            : isCassini
              ? 0.24 + 0.54 * smoothstep(0.46, 0.64, u)
              : 0.82 * smoothstep(moonEndU - 0.02, moonEndU + 0.20, u);

      const helioFocus: Vec3 = {
        x: sunPos.x * (1 - probeBias) + probePos.x * probeBias,
        y: sunPos.y * (1 - probeBias) + probePos.y * probeBias,
        z: sunPos.z * (1 - probeBias) + probePos.z * probeBias,
      };
      const saturnFocus: Vec3 = {
        x: saturnPos.x * 0.86 + probePos.x * 0.14,
        y: saturnPos.y * 0.86 + probePos.y * 0.14,
        z: saturnPos.z * 0.86 + probePos.z * 0.14,
      };
      const marsFocus: Vec3 = {
        x: marsPos.x * 0.86 + probePos.x * 0.14,
        y: marsPos.y * 0.86 + probePos.y * 0.14,
        z: marsPos.z * 0.86 + probePos.z * 0.14,
      };
      const planetaryTourWeight = saturnTour + marsTour;
      const planetaryFocus = isViking1 ? marsFocus : saturnFocus;
      const deepFocus: Vec3 = {
        x: helioFocus.x * (1 - planetaryTourWeight) + planetaryFocus.x * planetaryTourWeight,
        y: helioFocus.y * (1 - planetaryTourWeight) + planetaryFocus.y * planetaryTourWeight,
        z: helioFocus.z * (1 - planetaryTourWeight) + planetaryFocus.z * planetaryTourWeight,
      };
      desiredFocusKm = {
        x: localFocus.x * (1 - focusLeave) + deepFocus.x * focusLeave,
        y: localFocus.y * (1 - focusLeave) + deepFocus.y * focusLeave,
        z: localFocus.z * (1 - focusLeave) + deepFocus.z * focusLeave,
      };

      if (this.replayCameraAuto && !this.transition.active) {
        const distProbeEarthKm = Math.hypot(
          probePos.x - earthPos.x,
          probePos.y - earthPos.y,
          probePos.z - earthPos.z,
        );
        const distProbeSaturnKm = Math.hypot(
          probePos.x - saturnPos.x,
          probePos.y - saturnPos.y,
          probePos.z - saturnPos.z,
        );
        const distProbeMarsKm = Math.hypot(
          probePos.x - marsPos.x,
          probePos.y - marsPos.y,
          probePos.z - marsPos.z,
        );
        const focusToProbeKm = Math.hypot(
          probePos.x - desiredFocusKm.x,
          probePos.y - desiredFocusKm.y,
          probePos.z - desiredFocusKm.z,
        );
        const focusToSunKm = Math.hypot(
          sunPos.x - desiredFocusKm.x,
          sunPos.y - desiredFocusKm.y,
          sunPos.z - desiredFocusKm.z,
        );
        const focusToEarthKm = Math.hypot(
          earthPos.x - desiredFocusKm.x,
          earthPos.y - desiredFocusKm.y,
          earthPos.z - desiredFocusKm.z,
        );

        const padDist = 20_000;
        const moonDist = 920_000;
        // Single strictly increasing logarithmic pull-back across launch + Earth departure (zero speed pause at deploy)
        const qLocal = Math.max(0, Math.min(1, u / moonEndU));
        const logRampMoon =
          Math.log(padDist) + (Math.log(moonDist) - Math.log(padDist)) * Math.pow(qLocal, 1.78);
        const localDistKm = Math.max(Math.exp(logRampMoon), distProbeEarthKm * 3.15);

        let deepDistKm: number;
        if (isParker) {
          // Fixed, stable Sun-centred framing (no zoom pumping while orbiting)
          deepDistKm = 3.4 * AU_KM;
        } else if (isMariner10) {
          deepDistKm = 2.55 * AU_KM;
        } else if (isViking1) {
          const vCruiseDistKm = Math.max(
            3.4 * AU_KM,
            focusToSunKm * 2.6,
            focusToProbeKm * 5.2,
          );
          const marsDistKm = Math.max(
            92_000 - 38_000 * smoothstep(0.64, 0.96, u),
            distProbeMarsKm * 3.1,
          );
          deepDistKm = Math.exp(
            Math.log(vCruiseDistKm) * (1 - marsTour) + Math.log(marsDistKm) * marsTour,
          );
        } else if (isCassini) {
          const vvejgaDistKm = Math.max(
            3.6 * AU_KM,
            focusToSunKm * 2.85,
            focusToProbeKm * 5.8,
          );
          const saturnDistKm = Math.max(
            2_600_000 - 1_960_000 * smoothstep(0.74, 0.98, u),
            distProbeSaturnKm * 3.1,
          );
          deepDistKm = Math.exp(
            Math.log(vvejgaDistKm) * (1 - saturnTour) + Math.log(saturnDistKm) * saturnTour,
          );
        } else {
          deepDistKm = Math.max(320_000_000, focusToSunKm * 3.15, focusToProbeKm * 8.2);
        }

        // Distance widens ahead of focus slide, plus central-1/3 probe framing floor
        const blendedDistKm = Math.exp(
          Math.log(localDistKm) * (1 - distLeave) + Math.log(deepDistKm) * distLeave,
        );
        const v1BgWeight =
          replayProbe === 'voyager-2'
            ? smoothstep(0.28, 0.33, u) * (1 - smoothstep(0.38, 0.44, u))
            : 0;
        const probeMult =
          isParker || isMariner10
            ? 3.0
            : isViking1
              ? (3.2 + 2.0 * focusLeave) * (1 - marsTour) + 2.4 * marsTour
              : isCassini
                ? (3.4 + 2.4 * focusLeave) * (1 - saturnTour) + 2.4 * saturnTour
                : 3.85 + 4.35 * focusLeave;
        this.targetDistanceKm = Math.max(
          blendedDistKm,
          focusToProbeKm * probeMult,
          focusToEarthKm * 3.1 * v1BgWeight,
        );

        let targetPolarAngle = this.targetPolar;
        let azRate = 0.015;
        if (u > 0.05) {
          if (isParker || isMariner10) {
            targetPolarAngle = 1.04 * (1 - leaveEarth) + 0.85 * leaveEarth;
            azRate = 0.016 * (1 - leaveEarth) + 0.022 * leaveEarth;
          } else if (isViking1) {
            const cruisePolar = 0.94 * (1 - marsTour) + 1.08 * marsTour;
            targetPolarAngle = this.targetPolar * (1 - leaveEarth) + cruisePolar * leaveEarth;
            azRate =
              0.016 * (1 - leaveEarth) +
              (0.026 * (1 - marsTour) + 0.045 * marsTour) * leaveEarth;
          } else if (isCassini) {
            const cruisePolar = 0.94 * (1 - saturnTour) + 1.14 * saturnTour;
            targetPolarAngle = this.targetPolar * (1 - leaveEarth) + cruisePolar * leaveEarth;
            azRate =
              0.016 * (1 - leaveEarth) +
              (0.026 * (1 - saturnTour) + 0.048 * saturnTour) * leaveEarth;
          } else if (isV1) {
            const saturnSide =
              smoothstep(0.54, 0.64, u) * (1 - smoothstep(0.73, 0.85, u));
            const interstellarEase = smoothstep(0.74, 0.88, u);
            const cruisePolar =
              1.04 * (1 - saturnSide - interstellarEase) +
              1.38 * saturnSide +
              1.16 * interstellarEase;
            targetPolarAngle = this.targetPolar * (1 - leaveEarth) + cruisePolar * leaveEarth;
            azRate =
              0.016 * (1 - leaveEarth) +
              (0.045 + 0.045 * saturnSide + 0.04 * interstellarEase) * leaveEarth;
          } else {
            const cruisePolar = 1.04 + 0.12 * smoothstep(0.48, 0.80, u);
            targetPolarAngle = this.targetPolar * (1 - leaveEarth) + cruisePolar * leaveEarth;
            azRate =
              0.016 * (1 - leaveEarth) + (0.032 + 0.014 * smoothstep(0.75, 1.0, u)) * leaveEarth;
          }
          this.targetPolar += (targetPolarAngle - this.targetPolar) * (1 - Math.exp(-2.2 * dt));
        }
        this.targetAzimuth += azRate * dt;
      }
    }

    this.targetDistanceKm = this.clampDistance(this.targetDistanceKm);

    if (this.autopilotEnabled) {
      const stop = AUTOPILOT_STOPS[this.autopilotIndex];
      this.autopilotElapsed += dt;
      if (!this.transition.active) {
        this.targetAzimuth += (stop.azimuthDelta / stop.durationSec) * dt;
      }
      if (this.autopilotElapsed >= stop.durationSec) {
        this.autopilotElapsed = 0;
        this.autopilotIndex = (this.autopilotIndex + 1) % AUTOPILOT_STOPS.length;
        const nextStop = AUTOPILOT_STOPS[this.autopilotIndex];
        this.onPresetAutoChange?.(nextStop.preset, nextStop.caption);
        this.flyToPreset(
          nextStop.preset,
          snapshot,
          getVisualBodyPosKm,
          getVisualRadiusKm,
          overviewBlend,
          {
            polar: nextStop.polar,
            fromAutopilot: true,
          },
        );
      }
    } else if (this.idleDriftEnabled && !this.transition.active) {
      this.targetAzimuth += 0.024 * dt;
    }

    if (this.transition.active) {
      this.transition.elapsed += dt;
      const rawT = Math.min(1, this.transition.elapsed / this.transition.duration);
      const ease =
        rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      this.currentFocusKm = {
        x:
          this.transition.startFocusKm.x +
          (desiredFocusKm.x - this.transition.startFocusKm.x) * ease,
        y:
          this.transition.startFocusKm.y +
          (desiredFocusKm.y - this.transition.startFocusKm.y) * ease,
        z:
          this.transition.startFocusKm.z +
          (desiredFocusKm.z - this.transition.startFocusKm.z) * ease,
      };

      const logDist =
        this.transition.startLogDist +
        (this.transition.targetLogDist - this.transition.startLogDist) * ease;
      this.distanceKm = Math.exp(logDist);
      this.targetDistanceKm = this.distanceKm;

      this.azimuth =
        this.transition.startAzimuth +
        (this.transition.targetAzimuth - this.transition.startAzimuth) * ease;
      this.polar =
        this.transition.startPolar +
        (this.transition.targetPolar - this.transition.startPolar) * ease;

      if (rawT >= 1) {
        this.transition.active = false;
      }
    } else {
      const damping = 1 - Math.exp(-8.5 * dt);
      if (this.replayTrackProbeId) {
        // Responsive tracking without focus/zoom lag during fast interstellar coast
        const focusDamp = 1 - Math.exp(-7.5 * dt);
        const angleDamp = 1 - Math.exp(-3.2 * dt);
        const distDamp = 1 - Math.exp(-5.5 * dt);
        this.currentFocusKm = {
          x: this.currentFocusKm.x + (desiredFocusKm.x - this.currentFocusKm.x) * focusDamp,
          y: this.currentFocusKm.y + (desiredFocusKm.y - this.currentFocusKm.y) * focusDamp,
          z: this.currentFocusKm.z + (desiredFocusKm.z - this.currentFocusKm.z) * focusDamp,
        };
        this.azimuth += (this.targetAzimuth - this.azimuth) * angleDamp;
        this.polar += (this.targetPolar - this.polar) * angleDamp;

        const logCurr = Math.log(Math.max(10, this.distanceKm));
        const logTarget = Math.log(Math.max(10, this.targetDistanceKm));
        this.distanceKm = Math.exp(logCurr + (logTarget - logCurr) * distDamp);
      } else {
        this.currentFocusKm = desiredFocusKm;
        this.azimuth += (this.targetAzimuth - this.azimuth) * damping;
        this.polar += (this.targetPolar - this.polar) * damping;

        const logCurr = Math.log(Math.max(10, this.distanceKm));
        const logTarget = Math.log(Math.max(10, this.targetDistanceKm));
        this.distanceKm = Math.exp(logCurr + (logTarget - logCurr) * damping);
      }
    }

    const distUnits = this.distanceKm * KM_TO_UNIT;
    const sinP = Math.sin(this.polar);
    camera.position.set(
      distUnits * sinP * Math.sin(this.azimuth),
      distUnits * Math.cos(this.polar),
      distUnits * sinP * Math.cos(this.azimuth),
    );
    camera.lookAt(0, 0, 0);
  }
}
