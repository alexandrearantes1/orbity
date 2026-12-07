import {
  Cake,
  Calendar,
  History,
  Pause,
  Play,
  Rewind,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { BirthdayConfig } from '../astronomy/birthday';
import {
  BODY_MAP,
  DEEP_SPACE_PROBES,
  INNER_SYSTEM_PROBES,
} from '../astronomy/catalog';
import { ASTRONOMICAL_EVENTS } from '../astronomy/ephemeris';
import {
  getMilestoneSeekProgress,
  getMissionMilestones,
  getMissionReplayDurationSec,
  getMissionReplayEndJd,
  jdToReplayProgress,
} from '../astronomy/missionReplay';
import {
  clampEphemerisJd,
  dateToJulianDate,
  formatShortEpoch,
  formatUtcDate,
  MAX_EPHEMERIS_JD,
  MIN_EPHEMERIS_JD,
  parseEpochInput,
} from '../astronomy/time';
import type { AstroEvent, BodyId, PresetId } from '../astronomy/types';
import type { MissionReplayStateInfo } from '../engine/SpaceScene';

interface TimeControlsProps {
  jd: number;
  paused: boolean;
  timeSpeed: number;
  activePreset: PresetId;
  missionReplayState: MissionReplayStateInfo | null;
  timelineOpen: boolean;
  timelineAnchorJd: number;
  birthdayConfig: BirthdayConfig | null;
  onTogglePause: () => void;
  onToggleReverse: () => void;
  onSetSpeedMagnitude: (speed: number) => void;
  onJumpToNow: () => void;
  onJumpToEpoch: (jd: number) => void;
  onSelectEvent: (event: AstroEvent) => void;
  onStartMissionReplay: (probeId: BodyId) => void;
  onToggleTimeline: () => void;
  onScrubJd: (jd: number) => void;
  onScrubReplayProgress: (u: number, probeId?: BodyId) => void;
  onSaveBirthday: (cfg: BirthdayConfig) => void;
  onLaunchToBirthday: (cfg: BirthdayConfig) => void;
  onClearBirthday: () => void;
}

const SPEED_PRESETS = [
  { label: '1×', value: 1 },
  { label: '1h/s', value: 3600 },
  { label: '1d/s', value: 86400 },
  { label: '1w/s', value: 604800 },
  { label: '1mo/s', value: 2592000 },
  { label: '1yr/s', value: 31557600 },
  { label: '10yr/s', value: 315576000 },
  { label: '100yr/s', value: 3155760000 },
];

type ScrubSpan = '30d' | '1yr' | '50yr' | 'full';

function getScrubRange(span: ScrubSpan, anchorJd: number): [number, number] {
  if (span === '30d') {
    return [clampEphemerisJd(anchorJd - 30), clampEphemerisJd(anchorJd + 30)];
  }
  if (span === '1yr') {
    return [clampEphemerisJd(anchorJd - 182.625), clampEphemerisJd(anchorJd + 182.625)];
  }
  if (span === '50yr') {
    const half = 25 * 365.25;
    return [clampEphemerisJd(anchorJd - half), clampEphemerisJd(anchorJd + half)];
  }
  return [MIN_EPHEMERIS_JD, MAX_EPHEMERIS_JD];
}

export function TimeControls({
  jd,
  paused,
  timeSpeed,
  activePreset,
  missionReplayState,
  timelineOpen,
  timelineAnchorJd,
  birthdayConfig,
  onTogglePause,
  onToggleReverse,
  onSetSpeedMagnitude,
  onJumpToNow,
  onJumpToEpoch,
  onSelectEvent,
  onStartMissionReplay,
  onToggleTimeline,
  onScrubJd,
  onScrubReplayProgress,
  onSaveBirthday,
  onLaunchToBirthday,
  onClearBirthday,
}: TimeControlsProps) {
  const [eventsOpen, setEventsOpen] = useState(false);
  const [birthdayOpen, setBirthdayOpen] = useState(false);
  const [scrubSpan, setScrubSpan] = useState<ScrubSpan>('full');
  const [epochInput, setEpochInput] = useState('');
  const [epochError, setEpochError] = useState(false);

  const [bDate, setBDate] = useState(birthdayConfig?.date ?? '1995-07-20');
  const [bTime, setBTime] = useState(birthdayConfig?.time ?? '');
  const [bName, setBName] = useState(birthdayConfig?.name ?? '');
  const [bTz, setBTz] = useState<'local' | 'utc'>(birthdayConfig?.timezone ?? 'local');

  useEffect(() => {
    if (birthdayConfig) {
      setBDate(birthdayConfig.date);
      setBTime(birthdayConfig.time ?? '');
      setBName(birthdayConfig.name ?? '');
      setBTz(birthdayConfig.timezone);
    }
  }, [birthdayConfig]);

  const isReversed = timeSpeed < 0;
  const absSpeed = Math.abs(timeSpeed);
  const todayJd = dateToJulianDate(new Date());

  const activeProbeId: BodyId | null =
    missionReplayState?.probeId ??
    (BODY_MAP[activePreset]?.kind === 'spacecraft' ? activePreset : null);

  const showScrubber = timelineOpen || Boolean(missionReplayState);

  const sliderSteps = activeProbeId ? 1000 : 10000;
  let sliderValue = activeProbeId ? 500 : 5000;
  let leftLabel = '';
  let rightLabel = '';
  let milestones: ReturnType<typeof getMissionMilestones> = [];
  const replayEndJd = activeProbeId
    ? getMissionReplayEndJd(activeProbeId, todayJd)
    : todayJd;

  if (showScrubber && activeProbeId) {
    milestones = getMissionMilestones(activeProbeId, replayEndJd);
    const u =
      missionReplayState?.probeId === activeProbeId
        ? missionReplayState.progress
        : jdToReplayProgress(activeProbeId, jd, replayEndJd);
    sliderValue = Math.round(u * 1000);
    leftLabel = `${BODY_MAP[activeProbeId]?.launchIso ?? 'Launch'}`;
    const endDateLabels: Partial<Record<BodyId, string>> = {
      'cassini-huygens': '2017-09-15',
      'mariner-10': '1975-03-24',
      'viking-1': '1980-08-07',
    };
    rightLabel = endDateLabels[activeProbeId] ?? 'Today';
  } else if (showScrubber) {
    const [minJd, maxJd] = getScrubRange(scrubSpan, timelineAnchorJd);
    const clampedFrac = Math.max(0, Math.min(1, (jd - minJd) / Math.max(1e-6, maxJd - minJd)));
    sliderValue = Math.round(clampedFrac * sliderSteps);
    leftLabel = formatShortEpoch(minJd);
    rightLabel = formatShortEpoch(maxJd);
  }

  const handleSliderChange = (rawVal: number) => {
    const frac = Math.max(0, Math.min(1, rawVal / sliderSteps));
    if (activeProbeId) {
      onScrubReplayProgress(frac, activeProbeId);
      return;
    }

    const [minJd, maxJd] = getScrubRange(scrubSpan, timelineAnchorJd);
    onScrubJd(minJd + (maxJd - minJd) * frac);
  };

  const handleEpochSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseEpochInput(epochInput);
    if (parsed === null) {
      setEpochError(true);
      return;
    }
    setEpochError(false);
    setEpochInput('');
    onJumpToEpoch(parsed);
  };

  const buildBirthdayDraft = (): BirthdayConfig => ({
    date: bDate,
    time: bTime,
    name: bName,
    timezone: bTz,
  });

  return (
    <div className="time-dock-stack">
      {showScrubber && (
        <div className="timeline-scrubber-dock glass-panel hud-interactive">
          <div className="scrubber-top-row">
            <span className="scrubber-range-label">{leftLabel}</span>

            {activeProbeId ? (
              <div className="scrubber-milestones">
                {milestones.map((m) => {
                  const seekU = getMilestoneSeekProgress(activeProbeId, m, replayEndJd);
                  const curU = sliderValue / 1000;
                  const isActive =
                    Math.abs(curU - m.u) < 0.03 || Math.abs(curU - seekU) < 0.025;
                  return (
                    <button
                      key={m.shortLabel}
                      type="button"
                      className={`scrubber-chip ${isActive ? 'is-active' : ''}`}
                      onClick={() => onScrubReplayProgress(seekU, activeProbeId)}
                      title={m.label}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="scrubber-milestones">
                {(
                  [
                    ['30d', '±30d'],
                    ['1yr', '±6mo'],
                    ['50yr', '±25yr'],
                    ['full', '3000 BC–3000 AD'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`scrubber-chip ${scrubSpan === key ? 'is-active' : ''}`}
                    onClick={() => setScrubSpan(key)}
                  >
                    {label}
                  </button>
                ))}
                <form className="scrubber-year-form" onSubmit={handleEpochSubmit}>
                  <input
                    type="text"
                    className={`scrubber-year-input ${epochError ? 'is-error' : ''}`}
                    placeholder="Year / BC"
                    aria-label="Jump to year or BCE epoch"
                    value={epochInput}
                    onChange={(e) => {
                      setEpochInput(e.target.value);
                      if (epochError) setEpochError(false);
                    }}
                  />
                  <button type="submit" className="scrubber-chip">
                    Go
                  </button>
                </form>
              </div>
            )}

            <span className="scrubber-range-label">{rightLabel}</span>
          </div>

          <input
            type="range"
            min={0}
            max={sliderSteps}
            value={sliderValue}
            onChange={(e) => handleSliderChange(Number(e.target.value))}
            className="scrubber-slider"
            aria-label="Mission and Epoch Timeline Scrubber"
          />
        </div>
      )}

      <div className="time-dock glass-panel hud-interactive">
        <button
          type="button"
          className="time-icon-btn"
          onClick={onTogglePause}
          title={paused ? 'Resume (Space)' : 'Pause (Space)'}
        >
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>

        <button
          type="button"
          className={`time-icon-btn ${isReversed ? 'is-reversed' : ''}`}
          onClick={onToggleReverse}
          title={isReversed ? 'Playing backward in time (click for forward)' : 'Play backward in time'}
          aria-label="Toggle reverse time direction"
        >
          <Rewind size={12} />
        </button>

        <div className="time-readout">
          {isReversed && <span className="time-rev-tag">REV</span>}
          {formatUtcDate(jd)}
        </div>

        <div className="time-speed-group">
          {SPEED_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`time-chip ${!missionReplayState && absSpeed === preset.value ? 'is-active' : ''}`}
              onClick={() => onSetSpeedMagnitude(preset.value)}
            >
              {isReversed ? `-${preset.label}` : preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`time-chip ${timelineOpen ? 'is-active' : ''}`}
          onClick={onToggleTimeline}
          title="Show timeline scrubber bar"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <History size={11} />
          <span>Scrub</span>
        </button>

        <button
          type="button"
          className="time-chip"
          onClick={onJumpToNow}
          title="Jump to live UTC time"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <RotateCcw size={11} />
          <span>Now</span>
        </button>

        <div className="popover-anchor">
          <button
            type="button"
            className={`time-chip ${eventsOpen ? 'is-active' : ''}`}
            onClick={() => {
              setBirthdayOpen(false);
              setEventsOpen((o) => !o);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Calendar size={12} />
            <span>Events</span>
          </button>

          {eventsOpen && (
            <div className="popover-menu popover-menu-bottom glass-panel">
              {(
                [
                  { title: 'Inner Solar System Missions', probes: INNER_SYSTEM_PROBES },
                  { title: 'Deep Space Missions', probes: DEEP_SPACE_PROBES },
                ] as const
              ).map((group, gi) => (
                <div key={group.title} style={{ display: 'contents' }}>
                  <div className="popover-heading" style={gi > 0 ? { marginTop: 4 } : undefined}>
                    {group.title}
                  </div>
                  {group.probes.map((probe) => {
                    const endYear =
                      probe.id === 'cassini-huygens'
                        ? '2017'
                        : probe.id === 'mariner-10'
                          ? '1975'
                          : probe.id === 'viking-1'
                            ? '1980'
                            : 'Today';
                    return (
                      <button
                        key={`replay-${probe.id}`}
                        type="button"
                        className="event-item"
                        onClick={() => {
                          onStartMissionReplay(probe.id);
                          setEventsOpen(false);
                        }}
                      >
                        <span className="event-item-title">
                          ▶ Replay {probe.name} ({probe.launchIso?.slice(0, 4)} → {endYear} · ~
                          {getMissionReplayDurationSec(probe.id)}s)
                        </span>
                        <span className="event-item-sub">
                          Earth departure camera tracking {probe.subtitle.toLowerCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}

              <div className="popover-heading" style={{ marginTop: 4 }}>
                Gravity Assists &amp; Celestial Events
              </div>
              {ASTRONOMICAL_EVENTS.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className="event-item"
                  onClick={() => {
                    onSelectEvent(ev);
                    setEventsOpen(false);
                  }}
                >
                  <span className="event-item-title">{ev.title}</span>
                  <span className="event-item-sub">{ev.subtitle}</span>
                </button>
              ))}
              <button
                type="button"
                className="event-item"
                onClick={() => {
                  onSelectEvent({
                    id: 'now',
                    title: 'Live Present Moment',
                    subtitle: 'Current UTC sky alignment',
                    isoUtc: new Date(
                      (dateToJulianDate(new Date()) - 2440587.5) * 86400 * 1000,
                    ).toISOString(),
                    preset: 'earth',
                    recommendedSpeed: 1,
                  });
                  setEventsOpen(false);
                }}
              >
                <span className="event-item-title">Live Present Time</span>
                <span className="event-item-sub">Sync to real-time UTC</span>
              </button>
            </div>
          )}
        </div>

        <div className="popover-anchor">
          <button
            type="button"
            className={`time-chip ${birthdayOpen || birthdayConfig ? 'is-active' : ''}`}
            onClick={() => {
              setEventsOpen(false);
              setBirthdayOpen((o) => !o);
            }}
            title="Set birthday moment for Earth Mission Control alert"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Cake size={12} />
            <span>Birthday</span>
          </button>

          {birthdayOpen && (
            <div className="popover-menu popover-menu-bottom birthday-popover glass-panel">
              <div className="popover-heading">Earth Arrival · Birthday Beacon</div>

              <div className="birthday-form">
                <label className="birthday-field">
                  <span>Birth Date</span>
                  <input
                    type="date"
                    value={bDate}
                    onChange={(e) => setBDate(e.target.value)}
                  />
                </label>

                <div className="birthday-row-2">
                  <label className="birthday-field">
                    <span>Hour (optional)</span>
                    <input
                      type="time"
                      value={bTime}
                      onChange={(e) => setBTime(e.target.value)}
                    />
                  </label>

                  <label className="birthday-field">
                    <span>Clock</span>
                    <div className="birthday-tz-toggle">
                      <button
                        type="button"
                        className={bTz === 'local' ? 'is-active' : ''}
                        onClick={() => setBTz('local')}
                      >
                        Local
                      </button>
                      <button
                        type="button"
                        className={bTz === 'utc' ? 'is-active' : ''}
                        onClick={() => setBTz('utc')}
                      >
                        UTC
                      </button>
                    </div>
                  </label>
                </div>

                <label className="birthday-field">
                  <span>Explorer Name (optional)</span>
                  <input
                    type="text"
                    placeholder="e.g. Explorer"
                    value={bName}
                    maxLength={28}
                    onChange={(e) => setBName(e.target.value)}
                  />
                </label>

                <div className="birthday-form-actions">
                  <button
                    type="button"
                    className="birthday-btn-primary"
                    onClick={() => {
                      onLaunchToBirthday(buildBirthdayDraft());
                      setBirthdayOpen(false);
                    }}
                  >
                    Launch to Birthday
                  </button>
                  <button
                    type="button"
                    className="birthday-btn-secondary"
                    onClick={() => {
                      onSaveBirthday(buildBirthdayDraft());
                      setBirthdayOpen(false);
                    }}
                  >
                    Arm
                  </button>
                  {birthdayConfig && (
                    <button
                      type="button"
                      className="birthday-btn-clear"
                      onClick={() => {
                        onClearBirthday();
                        setBirthdayOpen(false);
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
