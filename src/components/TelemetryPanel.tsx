import { ChevronDown, ChevronUp, Eclipse, Play, Square } from 'lucide-react';
import { useState } from 'react';
import { BODY_MAP } from '../astronomy/catalog';
import { AU_KM, C_KM_S } from '../astronomy/constants';
import { getMissionReplayDurationSec } from '../astronomy/missionReplay';
import type { BodyId, PresetId, SystemSnapshot } from '../astronomy/types';
import type { MissionReplayStateInfo } from '../engine/SpaceScene';

interface TelemetryPanelProps {
  snapshot: SystemSnapshot;
  activePreset: PresetId;
  missionReplayState: MissionReplayStateInfo | null;
  onStartMissionReplay: (probeId: BodyId) => void;
  onStopMissionReplay: () => void;
  onJumpToEpoch: (jd: number, bodyId?: BodyId) => void;
}

function formatLightTime(km: number): string {
  const sec = km / C_KM_S;
  if (sec < 1) return `${sec.toFixed(2)} s`;
  if (sec < 60) return `${sec.toFixed(1)} s`;
  const mins = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  if (mins < 60) return `${mins}m ${remSec}s`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}h ${remMin}m`;
}

function formatOrbitalPeriod(days: number): string {
  if (days <= 0) return '—';
  if (days < 2) return `${(days * 24).toFixed(2)} hr`;
  if (days < 730) return `${days.toFixed(1)} d`;
  return `${(days / 365.25).toFixed(2)} yr`;
}

export function TelemetryPanel({
  snapshot,
  activePreset,
  missionReplayState,
  onStartMissionReplay,
  onStopMissionReplay,
  onJumpToEpoch,
}: TelemetryPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  const focusId: BodyId =
    activePreset === 'interstellar' ||
    activePreset === 'solar-system' ||
    activePreset === 'inner-system'
      ? 'sun'
      : activePreset === 'earth-moon'
        ? 'earth'
        : BODY_MAP[activePreset]
          ? activePreset
          : 'earth';

  const body = snapshot.bodies[focusId];
  const isMoon = body.def.kind === 'moon' && body.def.parentId;
  const isSpacecraft = body.def.kind === 'spacecraft';
  const isSmallBody = body.def.kind === 'comet' || body.def.kind === 'asteroid';
  const parentName = isMoon && body.def.parentId ? BODY_MAP[body.def.parentId]?.name : '';

  const showEarthMoonStats =
    focusId === 'earth' || focusId === 'moon' || activePreset === 'earth-moon';

  const formatDistAuOrKm = (km: number): string => {
    if (km >= AU_KM * 0.05) return `${(km / AU_KM).toFixed(3)} AU`;
    if (km >= 1_000_000) return `${(km / 1_000_000).toFixed(2)}M km`;
    return `${Math.round(km).toLocaleString('en-US')} km`;
  };

  return (
    <div className="telemetry-card glass-panel hud-interactive">
      <div
        className="telemetry-header"
        onClick={() => setCollapsed((v) => !v)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setCollapsed((v) => !v);
        }}
      >
        <div>
          <div className="telemetry-title">{body.def.name}</div>
          <div className="telemetry-sub">{body.def.subtitle}</div>
        </div>
        {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </div>

      {snapshot.eclipse.type !== 'none' && showEarthMoonStats && (
        <div className="eclipse-badge">
          <Eclipse size={14} />
          <span>{snapshot.eclipse.label}</span>
        </div>
      )}

      {!collapsed && (
        <>
          {isSpacecraft ? (
            <div className="telemetry-grid">
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Dimensions</span>
                <span className="telemetry-stat-val">
                  {body.def.realSpanLabel ?? '—'}
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Helio Speed</span>
                <span className="telemetry-stat-val">
                  {body.speedKmS.toFixed(2)} km/s
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">From Sun</span>
                <span className="telemetry-stat-val">
                  {formatDistAuOrKm(body.distanceToSunKm)}
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">From Earth</span>
                <span className="telemetry-stat-val">
                  {formatDistAuOrKm(body.distanceToEarthKm)}
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Radio Light-Time</span>
                <span className="telemetry-stat-val">
                  {formatLightTime(body.distanceToEarthKm)}
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Launched</span>
                <span className="telemetry-stat-val">
                  {body.def.launchIso ?? '—'}
                </span>
              </div>
            </div>
          ) : (
            <div className="telemetry-grid">
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Radius (1:1)</span>
                <span className="telemetry-stat-val">
                  {body.def.radiusKm >= 100
                    ? `${Math.round(body.def.radiusKm).toLocaleString('en-US')} km`
                    : body.def.radiusKm >= 10
                      ? `${body.def.radiusKm.toFixed(1)} km`
                      : `${body.def.radiusKm.toFixed(2)} km`}
                </span>
              </div>
              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Orbital Speed</span>
                <span className="telemetry-stat-val">
                  {focusId === 'sun' ? '—' : `${body.speedKmS.toFixed(2)} km/s`}
                </span>
              </div>

              {isMoon ? (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">To {parentName}</span>
                  <span className="telemetry-stat-val">
                    {Math.round(body.distanceToParentKm).toLocaleString('en-US')} km
                  </span>
                </div>
              ) : (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">From Sun</span>
                  <span className="telemetry-stat-val">
                    {focusId === 'sun' ? '0.000 AU' : formatDistAuOrKm(body.distanceToSunKm)}
                  </span>
                </div>
              )}

              {showEarthMoonStats ? (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">Earth–Moon</span>
                  <span className="telemetry-stat-val">
                    {Math.round(snapshot.earthMoonDistanceKm).toLocaleString('en-US')} km
                  </span>
                </div>
              ) : (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">From Earth</span>
                  <span className="telemetry-stat-val">
                    {formatDistAuOrKm(body.distanceToEarthKm)}
                  </span>
                </div>
              )}

              <div className="telemetry-stat">
                <span className="telemetry-stat-label">Sunlight Travel</span>
                <span className="telemetry-stat-val">
                  {focusId === 'sun' ? '0.00 s' : formatLightTime(body.distanceToSunKm)}
                </span>
              </div>

              {showEarthMoonStats ? (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">Lunar Phase</span>
                  <span className="telemetry-stat-val">
                    {(snapshot.lunarIllumination * 100).toFixed(1)}% ·{' '}
                    {snapshot.lunarPhaseName.split(' ')[0]}
                  </span>
                </div>
              ) : (
                <div className="telemetry-stat">
                  <span className="telemetry-stat-label">
                    {isSmallBody ? 'Perihelion / e' : 'Orbital Period'}
                  </span>
                  <span className="telemetry-stat-val">
                    {isSmallBody && body.def.elements
                      ? `${((body.def.elements.qKm ?? body.def.elements.aKm * (1 - body.def.elements.e)) / AU_KM).toFixed(3)} AU · e=${body.def.elements.e.toFixed(body.def.elements.e >= 0.99 ? 4 : 3)}`
                      : formatOrbitalPeriod(body.def.orbitalPeriodDays)}
                  </span>
                </div>
              )}
              {isSmallBody && body.def.orbitClassLabel && (
                <div className="telemetry-stat" style={{ gridColumn: '1 / -1' }}>
                  <span className="telemetry-stat-label">Orbit Class &amp; Period</span>
                  <span className="telemetry-stat-val">
                    {body.def.orbitClassLabel} ·{' '}
                    {(body.def.elements?.e ?? 0) >= 1
                      ? 'Unbound (Hyperbolic)'
                      : formatOrbitalPeriod(body.def.orbitalPeriodDays)}
                  </span>
                </div>
              )}
            </div>
          )}

          <p className="telemetry-desc">{body.def.description}</p>

          {isSmallBody && body.def.highlightEpochJd !== undefined && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <button
                type="button"
                className="replay-mission-btn"
                onClick={() => onJumpToEpoch(body.def.highlightEpochJd!, body.def.id)}
              >
                <span>Jump to {body.def.highlightEpochLabel ?? 'Key Epoch'}</span>
              </button>
              {body.def.secondaryEpochJd !== undefined && (
                <button
                  type="button"
                  className="replay-mission-btn"
                  onClick={() => onJumpToEpoch(body.def.secondaryEpochJd!, body.def.id)}
                >
                  <span>Jump to {body.def.secondaryEpochLabel}</span>
                </button>
              )}
            </div>
          )}

          {isSpacecraft && (
            missionReplayState?.probeId === focusId ? (
              <button
                type="button"
                className="replay-mission-btn is-active"
                onClick={onStopMissionReplay}
              >
                <Square size={12} />
                <span>Stop Mission Replay</span>
              </button>
            ) : (
              <button
                type="button"
                className="replay-mission-btn"
                onClick={() => onStartMissionReplay(focusId)}
              >
                <Play size={12} />
                <span>
                  Replay Mission (Launch → Today · ~{getMissionReplayDurationSec(focusId)}s)
                </span>
              </button>
            )
          )}
        </>
      )}
    </div>
  );
}
