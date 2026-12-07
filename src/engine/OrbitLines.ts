import * as THREE from 'three';
import { CELESTIAL_BODIES } from '../astronomy/catalog';
import { KM_TO_UNIT } from '../astronomy/constants';
import { getBodyPositionKm, getLocalOffsetKm } from '../astronomy/ephemeris';
import { sampleConicOrbitPointsKm } from '../astronomy/kepler';
import {
  CASSINI_END_JD,
  getSpacecraftDeployJd,
  MARINER10_END_JD,
  sampleSpacecraftTrajectoryKm,
  VIKING1_END_JD,
} from '../astronomy/spacecraft';
import type {
  BodyId,
  CelestialBodyDef,
  PresetId,
  SystemSnapshot,
  Vec3,
} from '../astronomy/types';

const NEAR_SPAN_FRAC = 0.03;
const TAIL_SAMPLES = 48;
const HEAD_SAMPLES = 48;

function tailCurveU(k: number): number {
  const s = k / TAIL_SAMPLES; // k=0 -> u=0 (exact body), k=TAIL_SAMPLES-1 -> < 1
  return Math.pow(s, 2.6);
}

function headCurveU(k: number): number {
  const s = (k + 1) / HEAD_SAMPLES; // k=0 -> > 0, k=HEAD_SAMPLES-1 -> u=1 (exact body)
  return 1 - Math.pow(1 - s, 2.6);
}

export interface OrbitGroupVisibility {
  planets: boolean;
  innerProbes: boolean;
  deepSpaceProbes: boolean;
  comets: boolean;
  asteroids: boolean;
}

const DEFAULT_ORBIT_GROUP_VISIBILITY: OrbitGroupVisibility = {
  planets: true,
  innerProbes: true,
  deepSpaceProbes: true,
  comets: true,
  asteroids: true,
};

interface OrbitTrack {
  def: CelestialBodyDef;
  line: THREE.Line;
  baseColor: THREE.Color;
  railCount: number;
  maxVertices: number;
  drawCount: number;
  railCache: Map<number, Vec3>;
  prevTailAnchorQ: number;
  cachedSpacecraftPts: Vec3[];
  lastSpacecraftSampleJd: number;
}

export class OrbitLinesManager {
  public readonly group = new THREE.Group();
  private readonly tracks = new Map<BodyId, OrbitTrack>();
  private globalVisible = true;

  constructor() {
    for (const def of CELESTIAL_BODIES) {
      if (!def.parentId) continue;
      const isSmallBody = def.kind === 'comet' || def.kind === 'asteroid';
      if (def.kind !== 'spacecraft' && !isSmallBody && def.orbitalPeriodDays <= 0) continue;

      const isSpacecraft = def.kind === 'spacecraft';
      const isPlanet = def.parentId === 'sun' && !isSpacecraft && !isSmallBody;
      const railCount = isSpacecraft ? 180 : isPlanet ? 512 : 360;
      const maxVertices = isSpacecraft
        ? 1024
        : isSmallBody
          ? 380
          : TAIL_SAMPLES + railCount + HEAD_SAMPLES + 4;

      const geom = new THREE.BufferGeometry();
      geom.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(maxVertices * 3), 3),
      );
      geom.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(maxVertices * 3), 3),
      );
      geom.setDrawRange(0, 0);

      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: isSpacecraft ? 0.72 : isPlanet ? 0.65 : 0.58,
        depthWrite: false,
      });

      const line = new THREE.Line(geom, mat);
      line.frustumCulled = false;
      this.group.add(line);

      this.tracks.set(def.id, {
        def,
        line,
        baseColor: new THREE.Color(def.color),
        railCount,
        maxVertices,
        drawCount: 0,
        railCache: new Map(),
        prevTailAnchorQ: Number.NaN,
        cachedSpacecraftPts: [],
        lastSpacecraftSampleJd: Number.NaN,
      });
    }
  }

  private moonHidden = false;

  public setMoonHidden(hidden: boolean): void {
    this.moonHidden = hidden;
  }

  public setVisible(visible: boolean): void {
    this.globalVisible = visible;
    this.group.visible = visible;
  }

  public getTrackDebugData(id: BodyId): {
    positions: Float32Array;
    drawCount: number;
  } | null {
    const track = this.tracks.get(id);
    if (!track) return null;
    const attr = track.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    return {
      positions: attr.array as Float32Array,
      drawCount: track.drawCount,
    };
  }

  public invalidateSpacecraftTracks(): void {
    for (const track of this.tracks.values()) {
      if (track.def.kind === 'spacecraft') {
        track.lastSpacecraftSampleJd = Number.NaN;
      }
    }
  }

  public update(
    jd: number,
    originKm: Vec3,
    snapshot: SystemSnapshot,
    activePreset: PresetId,
    activeParentId: BodyId | null,
    getMoonScaleMult: (parentId: BodyId) => number,
    activeReplayProbeId: BodyId | null = null,
    groupVisibility: OrbitGroupVisibility = DEFAULT_ORBIT_GROUP_VISIBILITY,
  ): void {
    if (!this.globalVisible) return;

    for (const track of this.tracks.values()) {
      const { def, line, baseColor, railCount, railCache } = track;

      if (def.kind === 'spacecraft') {
        const isPriorityProbe =
          activePreset === def.id ||
          activeReplayProbeId === def.id ||
          (def.id === 'voyager-1' && activeReplayProbeId === 'voyager-2');
        const probeGroupOn =
          def.probeCategory === 'inner-system'
            ? groupVisibility.innerProbes
            : groupVisibility.deepSpaceProbes;
        const deployJd = getSpacecraftDeployJd(def.id);
        const retiredEndJd =
          def.id === 'cassini-huygens'
            ? CASSINI_END_JD + 1.5
            : def.id === 'mariner-10'
              ? MARINER10_END_JD + 2.0
              : def.id === 'viking-1'
                ? VIKING1_END_JD + 2.0
                : null;
        if (
          (!isPriorityProbe && !probeGroupOn) ||
          (deployJd !== null && jd < deployJd) ||
          (retiredEndJd !== null && jd > retiredEndJd && activeReplayProbeId !== def.id)
        ) {
          line.visible = false;
          track.drawCount = 0;
          line.geometry.setDrawRange(0, 0);
          continue;
        }
        line.visible = true;
        const resampleInterval =
          deployJd !== null && jd - deployJd < 2.0
            ? 0
            : deployJd !== null && jd - deployJd < 6.0
              ? 0.0005
              : 0.12;
        if (
          Number.isNaN(track.lastSpacecraftSampleJd) ||
          Math.abs(jd - track.lastSpacecraftSampleJd) >= resampleInterval
        ) {
          track.lastSpacecraftSampleJd = jd;
          track.cachedSpacecraftPts = sampleSpacecraftTrajectoryKm(
            def.id,
            jd,
            (pId, tJd) => getBodyPositionKm(pId, tJd),
            42,
          );
        }

        const pts = track.cachedSpacecraftPts;
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = line.geometry.getAttribute('color') as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        const colArr = colAttr.array as Float32Array;

        const livePos = snapshot.bodies[def.id].positionKm;
        const canPinLive = retiredEndJd === null || jd <= retiredEndJd;
        const count = Math.min(pts.length, track.maxVertices);
        for (let i = 0; i < count; i++) {
          const srcIdx =
            pts.length > track.maxVertices && count > 1
              ? Math.min(pts.length - 1, Math.round((i / (count - 1)) * (pts.length - 1)))
              : i;
          const p = i === count - 1 && canPinLive ? livePos : pts[srcIdx];
          const i3 = i * 3;
          posArr[i3] = (p.x - originKm.x) * KM_TO_UNIT;
          posArr[i3 + 1] = (p.y - originKm.y) * KM_TO_UNIT;
          posArr[i3 + 2] = (p.z - originKm.z) * KM_TO_UNIT;

          const tFrac = count > 1 ? i / (count - 1) : 1;
          const fade = 0.14 + 0.86 * Math.pow(tFrac, 1.8);
          colArr[i3] = baseColor.r * fade;
          colArr[i3 + 1] = baseColor.g * fade;
          colArr[i3 + 2] = baseColor.b * fade;
        }
        track.drawCount = count;
        line.geometry.setDrawRange(0, count);
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        continue;
      }

      if (def.kind === 'comet' || def.kind === 'asteroid') {
        const isSelected = activePreset === def.id;
        const groupOn =
          def.kind === 'comet' ? groupVisibility.comets : groupVisibility.asteroids;
        const shouldShow =
          isSelected || (groupOn && activeReplayProbeId === null);
        if (!shouldShow || !def.elements) {
          line.visible = false;
          track.drawCount = 0;
          line.geometry.setDrawRange(0, 0);
          continue;
        }
        line.visible = true;
        (line.material as THREE.LineBasicMaterial).opacity = isSelected ? 0.88 : 0.34;

        const { points, isClosed } = sampleConicOrbitPointsKm(def.elements, jd, 360, 48);
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = line.geometry.getAttribute('color') as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        const colArr = colAttr.array as Float32Array;
        const livePos = snapshot.bodies[def.id].positionKm;
        const count = Math.min(points.length, track.maxVertices);

        for (let i = 0; i < count; i++) {
          const p = isClosed && i === count - 1 ? livePos : points[i];
          const i3 = i * 3;
          posArr[i3] = (p.x - originKm.x) * KM_TO_UNIT;
          posArr[i3 + 1] = (p.y - originKm.y) * KM_TO_UNIT;
          posArr[i3 + 2] = (p.z - originKm.z) * KM_TO_UNIT;

          const u = count > 1 ? i / (count - 1) : 1;
          const fade = isClosed
            ? 0.14 + 0.86 * Math.pow(u, 1.8)
            : 0.08 + 0.92 * Math.sin(Math.PI * u);
          colArr[i3] = baseColor.r * fade;
          colArr[i3 + 1] = baseColor.g * fade;
          colArr[i3 + 2] = baseColor.b * fade;
        }
        track.drawCount = count;
        line.geometry.setDrawRange(0, count);
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        continue;
      }

      const isPlanet = def.parentId === 'sun';

      if (def.id === 'moon' && this.moonHidden) {
        line.visible = false;
        track.drawCount = 0;
        line.geometry.setDrawRange(0, 0);
        continue;
      }

      const isFocusedBody =
        def.id === activePreset ||
        def.id === activeParentId ||
        def.parentId === activePreset ||
        (def.id === 'earth' && activePreset === 'earth-moon') ||
        (def.id === 'moon' && activePreset === 'earth-moon');

      if (!groupVisibility.planets && activeReplayProbeId === null && !isFocusedBody) {
        line.visible = false;
        track.drawCount = 0;
        line.geometry.setDrawRange(0, 0);
        continue;
      }

      if (!isPlanet && def.parentId) {
        const showThisMoon =
          def.parentId === activeParentId ||
          (def.id === 'moon' &&
            (activePreset === 'earth-moon' || activePreset === 'inner-system'));
        line.visible = showThisMoon;
        if (!showThisMoon) {
          track.drawCount = 0;
          line.geometry.setDrawRange(0, 0);
          continue;
        }
      } else {
        line.visible = true;
      }

      const period =
        def.elements && def.id !== 'moon'
          ? (360 * 36525) / def.elements.meanLongitudeDotDeg
          : def.orbitalPeriodDays;
      const nearSpan = period * NEAR_SPAN_FRAC;
      const gridStep = period / railCount;

      const tailAnchorQ = Math.ceil((jd - period + nearSpan) / gridStep);
      const headAnchorQ = Math.floor((jd - nearSpan) / gridStep);

      // Clear stale cache entries if jumping across dates or advancing far
      if (
        !Number.isNaN(track.prevTailAnchorQ) &&
        Math.abs(tailAnchorQ - track.prevTailAnchorQ) > railCount
      ) {
        railCache.clear();
      } else {
        for (const q of railCache.keys()) {
          if (q < tailAnchorQ - 4 || q > headAnchorQ + 4) {
            railCache.delete(q);
          }
        }
      }
      track.prevTailAnchorQ = tailAnchorQ;

      const parentPosKm =
        def.parentId && def.parentId !== 'sun'
          ? snapshot.bodies[def.parentId].positionKm
          : { x: 0, y: 0, z: 0 };
      const mult = !isPlanet && def.parentId ? getMoonScaleMult(def.parentId) : 1;

      const bodyStatePos = snapshot.bodies[def.id].positionKm;
      const liveLocalOffsetKm: Vec3 = {
        x: bodyStatePos.x - parentPosKm.x,
        y: bodyStatePos.y - parentPosKm.y,
        z: bodyStatePos.z - parentPosKm.z,
      };

      const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = line.geometry.getAttribute('color') as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const colArr = colAttr.array as Float32Array;

      let writeIdx = 0;

      const writeVertex = (localOffset: Vec3, vertexJd: number) => {
        if (writeIdx >= track.maxVertices) return;
        const i3 = writeIdx * 3;
        posArr[i3] = (parentPosKm.x + localOffset.x * mult - originKm.x) * KM_TO_UNIT;
        posArr[i3 + 1] = (parentPosKm.y + localOffset.y * mult - originKm.y) * KM_TO_UNIT;
        posArr[i3 + 2] = (parentPosKm.z + localOffset.z * mult - originKm.z) * KM_TO_UNIT;

        const tFrac = Math.max(0, Math.min(1, 1 - (jd - vertexJd) / period));
        const fade = 0.08 + 0.92 * Math.pow(tFrac, 2.1);
        colArr[i3] = baseColor.r * fade;
        colArr[i3 + 1] = baseColor.g * fade;
        colArr[i3 + 2] = baseColor.b * fade;
        writeIdx += 1;
      };

      // 1. Live high-density forward tail (dim arc in front of body, pinned at k=0 and smoothly blended onto rail)
      const tailStartJd = jd - period;
      const tailEndJd = tailAnchorQ * gridStep;
      const tailSpan = Math.max(0, tailEndJd - tailStartJd);
      const tailStartOffset = def.id !== 'moon' ? getLocalOffsetKm(def.id, tailStartJd) : null;
      const closureDiff: Vec3 = tailStartOffset
        ? {
            x: liveLocalOffsetKm.x - tailStartOffset.x,
            y: liveLocalOffsetKm.y - tailStartOffset.y,
            z: liveLocalOffsetKm.z - tailStartOffset.z,
          }
        : { x: 0, y: 0, z: 0 };
      for (let k = 0; k < TAIL_SAMPLES; k++) {
        const u = tailCurveU(k);
        const sampleJd = tailStartJd + tailSpan * u;
        let p: Vec3;
        if (k === 0 && def.id !== 'moon') {
          p = liveLocalOffsetKm;
        } else {
          const rawP = getLocalOffsetKm(def.id, sampleJd);
          const blend = def.id !== 'moon' ? (1 - u) * (1 - u) : 0;
          p = {
            x: rawP.x + closureDiff.x * blend,
            y: rawP.y + closureDiff.y * blend,
            z: rawP.z + closureDiff.z * blend,
          };
        }
        writeVertex(p, sampleJd);
      }

      // 2. Fixed quantized orbital rail posts (completely motionless in 3D space)
      for (let q = tailAnchorQ; q <= headAnchorQ; q++) {
        let p = railCache.get(q);
        if (!p) {
          p = getLocalOffsetKm(def.id, q * gridStep);
          railCache.set(q, p);
        }
        writeVertex(p, q * gridStep);
      }

      // 3. Live high-density trailing head (bright arc behind body, pinned at last vertex)
      const headStartJd = headAnchorQ * gridStep;
      const headSpan = Math.max(0, jd - headStartJd);
      for (let k = 0; k < HEAD_SAMPLES; k++) {
        const sampleJd = headStartJd + headSpan * headCurveU(k);
        const p =
          k === HEAD_SAMPLES - 1
            ? liveLocalOffsetKm
            : getLocalOffsetKm(def.id, sampleJd);
        writeVertex(p, sampleJd);
      }

      track.drawCount = writeIdx;
      line.geometry.setDrawRange(0, writeIdx);
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const track of this.tracks.values()) {
      track.line.geometry.dispose();
      (track.line.material as THREE.Material).dispose();
    }
    this.tracks.clear();
  }
}
