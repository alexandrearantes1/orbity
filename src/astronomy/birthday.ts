import { AU_KM } from './constants';
import { getSpacecraftLaunchJd } from './spacecraft';
import { dateToJulianDate } from './time';
import type { BodyId, SystemSnapshot } from './types';

export interface BirthdayConfig {
  /** YYYY-MM-DD */
  date: string;
  /** Optional HH:MM (24h). Defaults to 12:00 if omitted */
  time?: string;
  /** Optional traveler / commander name */
  name?: string;
  timezone: 'local' | 'utc';
}

export interface BirthdayTransmission {
  headline: string;
  shortMessage: string;
  shortDate: string;
  timestampLabel: string;
  telemetryLine: string;
  fleetLine: string;
  signOff: string;
  jd: number;
}

const STORAGE_KEY = 'orbity_birthday_v1';

export function birthdayConfigToJd(cfg: BirthdayConfig): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cfg.date.trim());
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let hour = 12;
  let minute = 0;
  const trimmedTime = cfg.time?.trim();
  if (trimmedTime) {
    const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(trimmedTime);
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  }

  let ms: number;
  if (cfg.timezone === 'utc') {
    ms = Date.UTC(year, month - 1, day, hour, minute, 0);
  } else {
    ms = new Date(year, month - 1, day, hour, minute, 0).getTime();
  }
  if (!Number.isFinite(ms)) return null;
  return dateToJulianDate(new Date(ms));
}

export function buildBirthdayTransmission(
  cfg: BirthdayConfig,
  snapshot: SystemSnapshot,
): BirthdayTransmission {
  const jd = snapshot.jd;
  const cleanName = cfg.name?.trim();
  const headline = cleanName
    ? `CREW MANIFEST · ${cleanName.toUpperCase()} BOARDED SPACESHIP EARTH`
    : 'MISSION LOG · NEW PASSENGER ABOARD SPACESHIP EARTH';
  const shortMessage = cleanName ? `${cleanName} is born!` : 'New explorer is born!';

  const hasExplicitTime = Boolean(cfg.time?.trim());
  const timestampLabel = `${cfg.date} ${
    hasExplicitTime ? `${cfg.time!.trim()} ${cfg.timezone.toUpperCase()}` : `~12:00 ${cfg.timezone.toUpperCase()} (approx.)`
  }`;

  const earthSpeed = snapshot.bodies.earth.speedKmS.toFixed(2);
  const earthSunAu = (snapshot.sunEarthDistanceKm / AU_KM).toFixed(4);
  const lunarPct = Math.round(snapshot.lunarIllumination * 100);
  const moonKm = Math.round(snapshot.earthMoonDistanceKm).toLocaleString('en-US');

  const telemetryLine = `Earth cruising at ${earthSpeed} km/s (${earthSunAu} AU from Sol) · Moon ${lunarPct}% ${snapshot.lunarPhaseName} at ${moonKm} km.`;

  const probeOrder: BodyId[] = [
    'mariner-10',
    'viking-1',
    'voyager-1',
    'voyager-2',
    'cassini-huygens',
    'new-horizons',
    'parker-solar-probe',
  ];
  const probeEndJds: Partial<Record<BodyId, number>> = {
    'mariner-10': dateToJulianDate(new Date('1975-03-24T12:21:00Z')),
    'viking-1': dateToJulianDate(new Date('1980-08-07T00:00:00Z')),
    'cassini-huygens': dateToJulianDate(new Date('2017-09-15T11:55:00Z')),
  };
  const activeProbes: Array<{ name: string; au: number }> = [];
  for (const id of probeOrder) {
    const launchJd = getSpacecraftLaunchJd(id);
    const endJd = probeEndJds[id];
    if (launchJd !== null && jd >= launchJd && (endJd === undefined || jd <= endJd)) {
      const state = snapshot.bodies[id];
      if (state) {
        activeProbes.push({
          name: state.def.name,
          au: state.distanceToSunKm / AU_KM,
        });
      }
    }
  }

  let fleetLine: string;
  if (activeProbes.length > 0) {
    const summary = activeProbes
      .slice(0, 3)
      .map((p) => `${p.name} (${p.au.toFixed(2)} AU)`)
      .join(' · ');
    fleetLine = `Deep Space Network active: ${summary}.`;
  } else {
    fleetLine =
      'Pre-Voyager launch epoch: Spaceship Earth flying solo ahead of the 1977 Grand Tour.';
  }

  const signOff =
    'Flight Director confirms nominal insertion into Earth’s 29.8 km/s solar orbit. Ad astra!';

  return {
    headline,
    shortMessage,
    shortDate: timestampLabel,
    timestampLabel,
    telemetryLine,
    fleetLine,
    signOff,
    jd,
  };
}

export function loadSavedBirthday(): BirthdayConfig | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BirthdayConfig>;
    if (!parsed || typeof parsed.date !== 'string') return null;
    return {
      date: parsed.date,
      time: typeof parsed.time === 'string' ? parsed.time : '',
      name: typeof parsed.name === 'string' ? parsed.name : '',
      timezone: parsed.timezone === 'utc' ? 'utc' : 'local',
    };
  } catch {
    return null;
  }
}

export function saveBirthday(cfg: BirthdayConfig | null): void {
  try {
    if (!cfg) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}
