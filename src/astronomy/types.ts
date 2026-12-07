export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type BodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'phobos'
  | 'deimos'
  | 'jupiter'
  | 'io'
  | 'europa'
  | 'ganymede'
  | 'callisto'
  | 'saturn'
  | 'mimas'
  | 'enceladus'
  | 'tethys'
  | 'dione'
  | 'rhea'
  | 'titan'
  | 'iapetus'
  | 'uranus'
  | 'miranda'
  | 'titania'
  | 'oberon'
  | 'neptune'
  | 'triton'
  | 'pluto'
  | 'charon'
  | 'voyager-1'
  | 'voyager-2'
  | 'new-horizons'
  | 'parker-solar-probe'
  | 'cassini-huygens'
  | 'mariner-10'
  | 'viking-1'
  | 'halley'
  | 'hale-bopp'
  | '67p-churyumov'
  | 'neowise'
  | 'hyakutake'
  | 'tempel-1'
  | 'wild-2'
  | 'borrelly'
  | 'hartley-2'
  | 'tsuchinshan-atlas'
  | 'ceres'
  | 'vesta'
  | 'eros'
  | 'itokawa'
  | 'bennu'
  | 'ryugu'
  | 'apophis'
  | 'didymos'
  | 'psyche'
  | 'oumuamua'
  | (string & {});

export type BodyKind =
  | 'star'
  | 'planet'
  | 'dwarf-planet'
  | 'moon'
  | 'spacecraft'
  | 'comet'
  | 'asteroid';

export type SmallBodyShape =
  | 'bilobed-duck'
  | 'peanut'
  | 'diamond-top'
  | 'dwarf-ceres'
  | 'dwarf-vesta'
  | 'metallic-cratered'
  | 'cigar-interstellar'
  | 'craggy-comet'
  | 'binary-didymos';

export type ScaleMode = 'true' | 'overview';

export type PresetId =
  | 'interstellar'
  | 'solar-system'
  | 'inner-system'
  | 'earth-moon'
  | BodyId;

/**
 * Keplerian orbital elements in the J2000 ecliptic frame (or parent equatorial frame).
 * Rates are per Julian century (36,525 days) from J2000.0 unless meanMotionDegPerDay is set.
 */
export interface OrbitalElements {
  /** Semi-major axis in km */
  aKm: number;
  /** Semi-major axis rate per Julian century (km/cy) */
  aDotKm?: number;
  /** Eccentricity (dimensionless) */
  e: number;
  /** Eccentricity rate per Julian century */
  eDot?: number;
  /** Inclination in degrees */
  iDeg: number;
  /** Inclination rate per Julian century (deg/cy) */
  iDotDeg?: number;
  /** Longitude of ascending node in degrees */
  omegaNodeDeg: number;
  /** Rate of ascending node per Julian century (deg/cy) */
  omegaNodeDotDeg?: number;
  /** Longitude of periapsis in degrees (varpi = omega + Omega) */
  varpiDeg: number;
  /** Rate of longitude of periapsis per Julian century (deg/cy) */
  varpiDotDeg?: number;
  /** Mean longitude at J2000.0 in degrees */
  meanLongitudeDeg: number;
  /** Mean longitude rate per Julian century (deg/cy) */
  meanLongitudeDotDeg: number;
  /** Optional direct daily mean motion (deg/day) for short-period moons */
  meanMotionDegPerDay?: number;
  /** Perihelion distance q in km (used with tpJd for exact conic small-body orbits, including e >= 1) */
  qKm?: number;
  /** Julian Date of perihelion passage Tp (TDB/UTC) */
  tpJd?: number;
  /** Argument of perihelion omega in degrees */
  argPeriDeg?: number;
}

export interface PlanetaryRingDef {
  innerRadiusRatio: number;
  outerRadiusRatio: number;
  texturePath?: string;
  color?: string;
  opacity: number;
}

export interface CelestialBodyDef {
  id: BodyId;
  name: string;
  subtitle: string;
  kind: BodyKind;
  parentId: BodyId | null;
  radiusKm: number;
  massKg: number;
  /** Axial tilt (obliquity) relative to orbit normal / ecliptic in degrees */
  axialTiltDeg: number;
  /** Sidereal rotation period in hours (negative = retrograde spin) */
  rotationPeriodHours: number;
  /** Approximate orbital period in Earth days (0 for Sun / hyperbolic probes) */
  orbitalPeriodDays: number;
  /** Visual accent color for orbit lines and beacons */
  color: string;
  /** Path to NASA-derived equirectangular texture under public/ */
  texturePath?: string;
  /** Polar flattening factor (1.0 = sphere, Saturn = 0.902, Jupiter = 0.935) */
  oblateness?: number;
  /** Optional triaxial ellipsoid proportions [x, y, z] for irregular moons */
  triaxialScale?: [number, number, number];
  /** Optional irregular sculpted asteroid mesh preset */
  irregularShape?: 'phobos' | 'deimos';
  /** Optional brightness multiplier for ultra-dark charcoal worlds */
  albedoBoost?: number;
  /** Optional gamma decode exponent (default 2.2; lower lifts shadow detail) */
  albedoGamma?: number;
  /** Surface roughness hint (0 = smooth gas giant, 1 = rocky cratered body) */
  roughness?: number;
  /** Optional atmospheric limb scatter color & strength */
  atmosphereColor?: string;
  atmosphereStrength?: number;
  /** Optional planetary ring system */
  ring?: PlanetaryRingDef;
  /** Whether moon orbital elements are in parent's equatorial plane */
  orbitInParentEquator?: boolean;
  /** Tidally locked moons keep prime meridian facing parent */
  tidallyLocked?: boolean;
  /** Optional 3D spacecraft model identifier */
  spacecraftModel?:
    | 'voyager-1'
    | 'voyager-2'
    | 'new-horizons'
    | 'parker-solar-probe'
    | 'cassini-huygens'
    | 'mariner-10'
    | 'viking-1';
  /** Inner Solar System vs. Deep Space probe category for navigation */
  probeCategory?: 'inner-system' | 'deep-space';
  /** Which target the spacecraft boresight (+Z) points toward */
  spacecraftPointTarget?: 'earth' | 'sun';
  /** Human-readable physical dimensions for spacecraft telemetry */
  realSpanLabel?: string;
  /** Launch date ISO string for spacecraft */
  launchIso?: string;
  /** Recommended simulation speed (sim sec / real sec) for ~1 min full mission replay */
  replaySpeed?: number;
  /** Initial camera distance (km) when starting a mission replay */
  replayInitialDistanceKm?: number;
  /** Real half-span in meters for dynamic Scale Bar during spacecraft close-up */
  inspectionScaleMeters?: number;
  /** Procedural 3D shape preset for comets & asteroids */
  smallBodyShape?: SmallBodyShape;
  /** Orbital classification label (e.g., Halley-type Comet, Hyperbolic Interstellar) */
  orbitClassLabel?: string;
  /** Signature perihelion / close-approach JD for quick epoch jump */
  highlightEpochJd?: number;
  highlightEpochLabel?: string;
  secondaryEpochJd?: number;
  secondaryEpochLabel?: string;
  /** Visual comet coma & tail richness multiplier */
  cometActivityScale?: number;
  /** Compact sidebar badge text */
  shortTag?: string;
  /** Keplerian elements (Earth's Moon uses perturbed lunar ephemeris) */
  elements?: OrbitalElements;
  /** Concise astronomical description */
  description: string;
}

export interface BodyState {
  def: CelestialBodyDef;
  /** Double-precision heliocentric ecliptic Y-up position in km */
  positionKm: Vec3;
  /** Double-precision heliocentric velocity in km/s */
  velocityKmS: Vec3;
  /** Orbital speed relative to parent in km/s */
  speedKmS: number;
  /** Distance from Sun in km */
  distanceToSunKm: number;
  /** Distance from parent body in km (same as Sun for planets) */
  distanceToParentKm: number;
  /** Distance from Earth in km */
  distanceToEarthKm: number;
  /** Sidereal / Earth rotation angle around tilted Y axis (radians) */
  rotationRad: number;
}

export interface EclipseInfo {
  type: 'none' | 'solar-total' | 'solar-partial' | 'lunar-total' | 'lunar-partial';
  label: string;
  coverage: number;
}

export interface SystemSnapshot {
  jd: number;
  bodies: Record<BodyId, BodyState>;
  sunEarthDistanceKm: number;
  earthMoonDistanceKm: number;
  lunarIllumination: number;
  lunarPhaseName: string;
  eclipse: EclipseInfo;
}

export interface AstroEvent {
  id: string;
  title: string;
  subtitle: string;
  isoUtc: string;
  preset: PresetId;
  recommendedSpeed: number;
  /** Optional explicit camera framing (km) to show trajectory & flyby geometry */
  cameraDistanceKm?: number;
  /** Optional camera polar angle (radians from +Y ecliptic north pole) */
  cameraPolar?: number;
  /** Optional azimuth offset (radians) added to default framing toward focus body */
  cameraAzimuthOffset?: number;
  /** Automatically enable orbit lines when jumping to this event */
  ensureOrbits?: boolean;
}
