import { ChevronDown, ChevronRight, Eye, EyeOff, Layers, Play, Sparkles, Square } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import {
  ASTEROID_BODIES,
  BODY_MAP,
  CELESTIAL_BODIES,
  COMET_BODIES,
  DEEP_SPACE_PROBES,
  getMoonsOf,
  INNER_SYSTEM_PROBES,
} from '../astronomy/catalog';
import type { BodyId, PresetId, ScaleMode } from '../astronomy/types';
import type { LayerVisibility, MissionReplayStateInfo } from '../engine/SpaceScene';

interface HudOverlayProps {
  activePreset: PresetId;
  scaleMode: ScaleMode;
  autopilot: boolean;
  autopilotCaption: string;
  missionReplayState: MissionReplayStateInfo | null;
  layers: LayerVisibility;
  zenMode: boolean;
  onSelectPreset: (preset: PresetId) => void;
  onSetScaleMode: (mode: ScaleMode) => void;
  onToggleAutopilot: () => void;
  onStartMissionReplay: (probeId: BodyId) => void;
  onStopMissionReplay: () => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onToggleZen: () => void;
}

const MACRO_SCALES: Array<{
  id: PresetId;
  label: string;
  color: string;
  keyHint: string;
}> = [
  { id: 'interstellar', label: 'Interstellar (180 AU)', color: '#34d399', keyHint: '' },
  { id: 'solar-system', label: 'Full System (40 AU)', color: '#e2c09d', keyHint: '0' },
  { id: 'inner-system', label: 'Inner System', color: '#38bdf8', keyHint: '' },
  { id: 'earth-moon', label: 'Earth–Moon 1:1', color: '#cbd5e1', keyHint: '' },
];

const KEY_HINTS: Record<string, string> = {
  sun: 'S',
  mercury: '1',
  venus: '2',
  earth: '3',
  mars: '4',
  jupiter: '5',
  saturn: '6',
  uranus: '7',
  neptune: '8',
  pluto: '9',
};

function getSubtitle(preset: PresetId): string {
  if (preset === 'interstellar')
    return 'Interstellar Reach · Voyager 1, Voyager 2 & New Horizons (180 AU)';
  if (preset === 'solar-system') return 'Full Solar System · Sun to Pluto (40 AU)';
  if (preset === 'inner-system') return 'Inner Terrestrial Planets · 0.39 to 1.52 AU';
  if (preset === 'earth-moon') return 'Earth–Moon True 1:1 Distance (384,400 km)';
  const def = BODY_MAP[preset];
  return def ? `${def.name} · ${def.subtitle}` : 'Solar System Observatory';
}

function getPresetAccentColor(preset: PresetId): string {
  if (preset === 'interstellar') return '#34d399';
  if (preset === 'solar-system') return '#e2c09d';
  if (preset === 'inner-system') return '#38bdf8';
  if (preset === 'earth-moon') return '#cbd5e1';
  return BODY_MAP[preset]?.color ?? '#38bdf8';
}

export function HudOverlay({
  activePreset,
  scaleMode,
  autopilot,
  autopilotCaption,
  missionReplayState,
  layers,
  zenMode,
  onSelectPreset,
  onSetScaleMode,
  onToggleAutopilot,
  onStartMissionReplay,
  onStopMissionReplay,
  onToggleLayer,
  onToggleZen,
}: HudOverlayProps) {
  const [layersOpen, setLayersOpen] = useState(false);
  const [cometsOpen, setCometsOpen] = useState(false);
  const [asteroidsOpen, setAsteroidsOpen] = useState(false);

  const primaryBodies = CELESTIAL_BODIES.filter(
    (b) => b.kind === 'star' || b.kind === 'planet' || b.kind === 'dwarf-planet',
  );

  const activeDef = BODY_MAP[activePreset];
  useEffect(() => {
    if (activeDef?.kind === 'comet') setCometsOpen(true);
    if (activeDef?.kind === 'asteroid') setAsteroidsOpen(true);
  }, [activeDef?.kind]);

  let expandedPlanetId: BodyId | null = null;
  if (activePreset === 'earth-moon') {
    expandedPlanetId = 'earth';
  } else if (
    activeDef &&
    activeDef.kind !== 'spacecraft' &&
    activeDef.kind !== 'comet' &&
    activeDef.kind !== 'asteroid'
  ) {
    expandedPlanetId =
      activeDef.kind === 'moon' && activeDef.parentId ? activeDef.parentId : activeDef.id;
  }

  return (
    <>
      {zenMode && (
        <button
          type="button"
          className="zen-restore-btn glass-panel"
          onClick={onToggleZen}
        >
          Show HUD (H)
        </button>
      )}

      <div className={`hud-layer ${zenMode ? 'is-zen' : ''}`}>
        {/* Top Left Brand & Active Scale */}
        <div className="hud-top-left">
          <div className="brand-row">
            <div className="brand-mark">
              <div className="brand-mark-inner" />
            </div>
            <span className="brand-title">Orbity</span>
          </div>
          <div
            className="brand-subtitle"
            style={{ '--brand-accent': getPresetAccentColor(activePreset) } as CSSProperties}
          >
            <span className="brand-subtitle-dot" />
            <span className="brand-subtitle-text">{getSubtitle(activePreset)}</span>
          </div>
        </div>

        {/* Top Right Controls */}
        <div className="hud-top-right hud-interactive">
          <div className="segmented-pill glass-panel" title="Toggle true scale vs overview (T)">
            <button
              type="button"
              className={`segmented-btn ${scaleMode === 'true' ? 'is-active' : ''}`}
              onClick={() => onSetScaleMode('true')}
            >
              1:1 True
            </button>
            <button
              type="button"
              className={`segmented-btn ${scaleMode === 'overview' ? 'is-active' : ''}`}
              onClick={() => onSetScaleMode('overview')}
            >
              Overview
            </button>
          </div>

          <button
            type="button"
            className={`hud-btn glass-panel ${autopilot ? 'is-active' : ''}`}
            onClick={onToggleAutopilot}
            title="Cinematic Autopilot Grand Tour (A)"
          >
            <Sparkles size={14} />
            <span>Autopilot</span>
          </button>

          <div className="popover-anchor">
            <button
              type="button"
              className={`hud-btn glass-panel ${layersOpen ? 'is-active' : ''}`}
              onClick={() => setLayersOpen((v) => !v)}
            >
              <Layers size={14} />
              <span>Layers</span>
            </button>

            {layersOpen && (
              <div className="popover-menu glass-panel">
                <div className="popover-heading">Object Groups</div>
                {(
                  [
                    ['planets', 'Planets & Moons'],
                    ['innerProbes', 'Inner System Probes'],
                    ['deepSpaceProbes', 'Deep Space Probes'],
                    ['comets', 'Comets (10)'],
                    ['asteroids', 'Asteroids (10)'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="popover-toggle-row"
                    onClick={() => onToggleLayer(key)}
                  >
                    <span>{label}</span>
                    <span className={`toggle-dot ${layers[key] ? 'is-on' : ''}`} />
                  </button>
                ))}
                <div className="popover-heading" style={{ marginTop: 6 }}>
                  Observatory Overlays
                </div>
                {(
                  [
                    ['orbits', 'Orbital Trails'],
                    ['beacons', 'Body Beacons'],
                    ['distances', 'Distance Vectors'],
                    ['axes', 'Axial Tilt Poles'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="popover-toggle-row"
                    onClick={() => onToggleLayer(key)}
                  >
                    <span>{label}</span>
                    <span className={`toggle-dot ${layers[key] ? 'is-on' : ''}`} />
                  </button>
                ))}
                <div className="popover-attribution">
                  NASA / Solar System Scope / Celestia · Yale BSC5 Star Catalog
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="hud-btn hud-btn-icon glass-panel"
            onClick={onToggleZen}
            title="Hide HUD (H)"
          >
            <EyeOff size={14} />
          </button>
        </div>

        {/* Center Status / Autopilot Caption */}
        <div className="center-banner">
          {missionReplayState && (
            <div className="banner-pill glass-panel hud-interactive replay-banner">
              <div className="replay-banner-copy">
                <span>
                  {BODY_MAP[missionReplayState.probeId]?.name ?? missionReplayState.probeId} ·{' '}
                  {missionReplayState.phaseLabel}
                </span>
                <div className="replay-banner-track">
                  <div
                    className="replay-banner-fill"
                    style={{ width: `${(missionReplayState.progress * 100).toFixed(1)}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="banner-stop-btn"
                onClick={onStopMissionReplay}
              >
                Stop
              </button>
            </div>
          )}
          {!missionReplayState && activeDef?.kind === 'spacecraft' && (
            <div className="banner-pill glass-panel">
              3D spacecraft model scaled for inspection · Trajectory &amp; position 1:1
            </div>
          )}
          {!missionReplayState &&
            (activeDef?.kind === 'comet' || activeDef?.kind === 'asteroid') &&
            activeDef.radiusKm < 28 && (
              <div className="banner-pill glass-panel">
                3D model scaled for inspection · Real radius{' '}
                {activeDef.radiusKm < 1
                  ? `${Math.round(activeDef.radiusKm * 1000)} m`
                  : `${activeDef.radiusKm.toFixed(1)} km`}{' '}
                · Orbit 1:1
              </div>
            )}
          {scaleMode === 'overview' && (
            <div className="banner-pill glass-panel is-warning">
              Radii magnified for overview · Orbital distances remain 1:1
            </div>
          )}
          {autopilot && autopilotCaption && (
            <div className="banner-pill glass-panel">{autopilotCaption}</div>
          )}
        </div>

        {/* Left Solar System Navigator */}
        <div className="scale-ladder hud-interactive">
          <div className="ladder-section-label">Scales</div>
          {MACRO_SCALES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ladder-btn glass-panel ${activePreset === item.id ? 'is-active' : ''}`}
              onClick={() => onSelectPreset(item.id)}
            >
              <span className="ladder-btn-left">
                <span
                  className="ladder-dot"
                  style={{
                    backgroundColor: item.color,
                    boxShadow: `0 0 8px ${item.color}`,
                  }}
                />
                <span>{item.label}</span>
              </span>
              {item.keyHint && <span className="ladder-key">{item.keyHint}</span>}
            </button>
          ))}

          <div className="ladder-section-row" style={{ marginTop: 6 }}>
            <span className="ladder-section-label">Solar System</span>
            <button
              type="button"
              className={`ladder-eye-btn ${layers.planets ? 'is-on' : 'is-off'}`}
              onClick={() => onToggleLayer('planets')}
              title={layers.planets ? 'Hide Planets & Moons' : 'Show Planets & Moons'}
              aria-label={layers.planets ? 'Hide Planets & Moons' : 'Show Planets & Moons'}
            >
              {layers.planets ? <Eye size={11} /> : <EyeOff size={11} />}
            </button>
          </div>
          {primaryBodies.map((body) => {
            const moons = body.id === 'sun' ? [] : getMoonsOf(body.id);
            const showMoons = expandedPlanetId === body.id && moons.length > 0;
            const isSelected = activePreset === body.id;
            const isDimmed = body.id !== 'sun' && !layers.planets && !isSelected;

            return (
              <div key={body.id} className="ladder-planet-group">
                <button
                  type="button"
                  className={`ladder-btn glass-panel ${isSelected ? 'is-active' : ''} ${isDimmed ? 'ladder-group-dimmed' : ''}`}
                  onClick={() => onSelectPreset(body.id)}
                >
                  <span className="ladder-btn-left">
                    <span
                      className="ladder-dot"
                      style={{
                        backgroundColor: body.color,
                        boxShadow: `0 0 8px ${body.color}`,
                      }}
                    />
                    <span>{body.name}</span>
                  </span>
                  <span className="ladder-key">
                    {body.id !== 'sun' && moons.length > 0 && !showMoons ? `${moons.length}m ` : ''}
                    {KEY_HINTS[body.id] ?? ''}
                  </span>
                </button>

                {showMoons && (
                  <div className="ladder-moons-list">
                    {moons.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`ladder-moon-btn glass-panel ${activePreset === m.id ? 'is-active' : ''}`}
                        onClick={() => onSelectPreset(m.id)}
                      >
                        <span
                          className="ladder-moon-dot"
                          style={{ backgroundColor: m.color }}
                        />
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {(
            [
              {
                heading: 'Inner Solar System Probes',
                layerKey: 'innerProbes' as const,
                probes: INNER_SYSTEM_PROBES,
              },
              {
                heading: 'Deep Space Probes',
                layerKey: 'deepSpaceProbes' as const,
                probes: DEEP_SPACE_PROBES,
              },
            ] as const
          ).map((section) => {
            const groupVisible = layers[section.layerKey];
            return (
              <div key={section.heading} style={{ display: 'contents' }}>
                <div className="ladder-section-row" style={{ marginTop: 6 }}>
                  <span className="ladder-section-label">{section.heading}</span>
                  <button
                    type="button"
                    className={`ladder-eye-btn ${groupVisible ? 'is-on' : 'is-off'}`}
                    onClick={() => onToggleLayer(section.layerKey)}
                    title={groupVisible ? `Hide ${section.heading}` : `Show ${section.heading}`}
                    aria-label={
                      groupVisible ? `Hide ${section.heading}` : `Show ${section.heading}`
                    }
                  >
                    {groupVisible ? <Eye size={11} /> : <EyeOff size={11} />}
                  </button>
                </div>
                {section.probes.map((probe) => {
                  const isReplayingThis = missionReplayState?.probeId === probe.id;
                  const isSelected = activePreset === probe.id;
                  const isDimmed = !groupVisible && !isSelected && !isReplayingThis;
                  return (
                    <div key={probe.id} className="ladder-probe-row">
                      <button
                        type="button"
                        className={`ladder-btn glass-panel ladder-probe-btn ${isSelected ? 'is-active' : ''} ${isDimmed ? 'ladder-group-dimmed' : ''}`}
                        onClick={() => onSelectPreset(probe.id)}
                      >
                      <span className="ladder-btn-left">
                        <span
                          className="ladder-dot"
                          style={{
                            backgroundColor: probe.color,
                            boxShadow: `0 0 8px ${probe.color}`,
                          }}
                        />
                        <span>{probe.name}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`ladder-replay-btn glass-panel ${isReplayingThis ? 'is-playing' : ''}`}
                      onClick={() =>
                        isReplayingThis ? onStopMissionReplay() : onStartMissionReplay(probe.id)
                      }
                      title={
                        isReplayingThis
                          ? `Stop ${probe.name} mission replay`
                          : `Watch ${probe.name} Launch → Mission Replay`
                      }
                      aria-label={
                        isReplayingThis
                          ? `Stop ${probe.name} mission replay`
                          : `Replay ${probe.name} mission`
                      }
                    >
                      {isReplayingThis ? <Square size={10} /> : <Play size={10} />}
                    </button>
                  </div>
                );
              })}
            </div>
            );
          })}

          {(
            [
              {
                heading: `Comets (${COMET_BODIES.length})`,
                layerKey: 'comets' as const,
                items: COMET_BODIES,
                open: cometsOpen,
                toggle: () => setCometsOpen((v) => !v),
              },
              {
                heading: `Asteroids (${ASTEROID_BODIES.length})`,
                layerKey: 'asteroids' as const,
                items: ASTEROID_BODIES,
                open: asteroidsOpen,
                toggle: () => setAsteroidsOpen((v) => !v),
              },
            ] as const
          ).map((sec) => {
            const groupVisible = layers[sec.layerKey];
            return (
              <div key={sec.heading} style={{ display: 'contents' }}>
                <div className="ladder-section-row" style={{ marginTop: 6 }}>
                  <button
                    type="button"
                    className={`ladder-accordion-btn ${!groupVisible ? 'is-hidden-group' : ''}`}
                    onClick={sec.toggle}
                  >
                    <span>{sec.heading}</span>
                    {sec.open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  </button>
                  <button
                    type="button"
                    className={`ladder-eye-btn ${groupVisible ? 'is-on' : 'is-off'}`}
                    onClick={() => onToggleLayer(sec.layerKey)}
                    title={groupVisible ? `Hide ${sec.heading}` : `Show ${sec.heading}`}
                    aria-label={groupVisible ? `Hide ${sec.heading}` : `Show ${sec.heading}`}
                  >
                    {groupVisible ? <Eye size={11} /> : <EyeOff size={11} />}
                  </button>
                </div>
                {sec.open &&
                  sec.items.map((body) => {
                    const isSelected = activePreset === body.id;
                    const isDimmed = !groupVisible && !isSelected;
                    return (
                      <button
                        key={body.id}
                        type="button"
                        className={`ladder-btn glass-panel ${isSelected ? 'is-active' : ''} ${isDimmed ? 'ladder-group-dimmed' : ''}`}
                        onClick={() => onSelectPreset(body.id)}
                      >
                        <span className="ladder-btn-left">
                          <span
                            className="ladder-dot"
                            style={{
                              backgroundColor: body.color,
                              boxShadow: `0 0 8px ${body.color}`,
                            }}
                          />
                          <span className="ladder-body-name">{body.name}</span>
                        </span>
                        {body.shortTag && <span className="ladder-key">{body.shortTag}</span>}
                      </button>
                    );
                  })}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
