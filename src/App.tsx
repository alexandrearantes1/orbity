import { useCallback, useEffect, useRef, useState } from 'react';
import {
  birthdayConfigToJd,
  buildBirthdayTransmission,
  loadSavedBirthday,
  saveBirthday,
  type BirthdayConfig,
  type BirthdayTransmission,
} from './astronomy/birthday';
import { evaluateSystem } from './astronomy/ephemeris';
import { clampEphemerisJd, dateToJulianDate } from './astronomy/time';
import type { AstroEvent, BodyId, PresetId, ScaleMode, SystemSnapshot } from './astronomy/types';
import { BeaconLayer, type BeaconLayerHandle } from './components/BeaconLayer';
import {
  EarthBirthdayAlert,
  type EarthBirthdayAlertHandle,
} from './components/EarthBirthdayAlert';
import { FlybyPhotoModal } from './components/FlybyPhotoModal';
import { HudOverlay } from './components/HudOverlay';
import { LoadingOverlay } from './components/LoadingOverlay';
import { ScaleBar, type ScaleBarHandle } from './components/ScaleBar';
import { SpaceCanvas } from './components/SpaceCanvas';
import { TelemetryPanel } from './components/TelemetryPanel';
import { TimeControls } from './components/TimeControls';
import { WelcomeBirthdayModal } from './components/WelcomeBirthdayModal';
import type {
  ActiveFlybyPhoto,
  FrameOverlayData,
  LayerVisibility,
  LoadProgress,
  MissionReplayStateInfo,
  SpaceScene,
} from './engine/SpaceScene';
import { unlockAudio } from './utils/cameraShutterSound';

const PLANET_KEY_MAP: Record<string, PresetId> = {
  '0': 'solar-system',
  '1': 'mercury',
  '2': 'venus',
  '3': 'earth',
  '4': 'mars',
  '5': 'jupiter',
  '6': 'saturn',
  '7': 'uranus',
  '8': 'neptune',
  '9': 'pluto',
};

export function App() {
  const sceneRef = useRef<SpaceScene | null>(null);
  const beaconRef = useRef<BeaconLayerHandle>(null);
  const scaleBarRef = useRef<ScaleBarHandle>(null);
  const earthAlertRef = useRef<EarthBirthdayAlertHandle>(null);

  const [snapshot, setSnapshot] = useState<SystemSnapshot>(() =>
    evaluateSystem(dateToJulianDate(new Date())),
  );
  const [activePreset, setActivePreset] = useState<PresetId>('earth');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('true');
  const [paused, setPaused] = useState(false);
  const [timeSpeed, setTimeSpeed] = useState(1);
  const [autopilot, setAutopilot] = useState(false);
  const [autopilotCaption, setAutopilotCaption] = useState('');
  const [missionReplayState, setMissionReplayState] = useState<MissionReplayStateInfo | null>(
    null,
  );
  const [activeFlybyPhoto, setActiveFlybyPhoto] = useState<ActiveFlybyPhoto | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [timelineAnchorJd, setTimelineAnchorJd] = useState(() =>
    dateToJulianDate(new Date()),
  );
  const [birthdayConfig, setBirthdayConfig] = useState<BirthdayConfig | null>(() =>
    loadSavedBirthday(),
  );
  const birthdayConfigRef = useRef<BirthdayConfig | null>(birthdayConfig);
  birthdayConfigRef.current = birthdayConfig;
  const earthScreenRef = useRef<{ x: number; y: number; inFront: boolean }>({
    x: 0,
    y: 0,
    inFront: false,
  });
  const [birthdayTransmission, setBirthdayTransmission] =
    useState<BirthdayTransmission | null>(null);
  const [zenMode, setZenMode] = useState(false);
  const [layers, setLayers] = useState<LayerVisibility>({
    orbits: true,
    beacons: true,
    distances: false,
    axes: false,
    planets: true,
    innerProbes: true,
    deepSpaceProbes: true,
    comets: false,
    asteroids: false,
  });
  const [loadProgress, setLoadProgress] = useState<LoadProgress>({
    loaded: 0,
    total: 18,
    percent: 0,
    label: 'Initializing observatory…',
    done: false,
  });
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  useEffect(() => {
    if (!loadProgress.done) return;
    if (birthdayConfigRef.current) return;
    try {
      if (sessionStorage.getItem('orbity_welcome_seen_v1') === '1') return;
    } catch {
      // Ignore storage access restrictions
    }
    setWelcomeOpen(true);
  }, [loadProgress.done]);

  const handleSceneReady = useCallback((scene: SpaceScene) => {
    sceneRef.current = scene;
    const saved = birthdayConfigRef.current;
    scene.setBirthdayJd(saved ? birthdayConfigToJd(saved) : null);
  }, []);

  const handleOverlayFrame = useCallback((data: FrameOverlayData) => {
    beaconRef.current?.updateFrame(data);
    scaleBarRef.current?.updateScale(data);
    earthScreenRef.current = data.earthScreen;
    earthAlertRef.current?.updateEarthScreen(data.earthScreen);
  }, []);

  const handleSelectPreset = useCallback((preset: PresetId) => {
    setActivePreset(preset);
    setAutopilot(false);
    setAutopilotCaption('');
    setMissionReplayState(null);
    sceneRef.current?.stopMissionReplay();
    sceneRef.current?.flyTo(preset);
  }, []);

  const handleToggleAutopilot = useCallback(() => {
    setMissionReplayState(null);
    sceneRef.current?.stopMissionReplay();
    setAutopilot((prev) => {
      const next = !prev;
      sceneRef.current?.setAutopilot(next);
      if (!next) {
        setAutopilotCaption('');
      }
      return next;
    });
  }, []);

  const handleAutopilotStoppedByUser = useCallback(() => {
    setAutopilot(false);
    setAutopilotCaption('');
  }, []);

  const handleAutopilotPresetChanged = useCallback((preset: PresetId, caption: string) => {
    setActivePreset(preset);
    setAutopilotCaption(caption);
  }, []);

  const handleToggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleJumpToNow = useCallback(() => {
    const nowJd = dateToJulianDate(new Date());
    setMissionReplayState(null);
    setBirthdayTransmission(null);
    setTimelineAnchorJd(nowJd);
    sceneRef.current?.stopMissionReplay();
    sceneRef.current?.setJulianDate(nowJd);
    setTimeSpeed(1);
    setPaused(false);
  }, []);

  const handleSelectEvent = useCallback((ev: AstroEvent) => {
    const jd = ev.id === 'now' ? dateToJulianDate(new Date()) : dateToJulianDate(new Date(ev.isoUtc));
    setMissionReplayState(null);
    setBirthdayTransmission(null);
    setTimelineAnchorJd(jd);
    if (ev.ensureOrbits) {
      setTimelineOpen(true);
    }
    sceneRef.current?.stopMissionReplay();
    sceneRef.current?.setJulianDate(jd);
    setTimeSpeed(ev.recommendedSpeed);
    setPaused(false);
    setAutopilot(false);
    setAutopilotCaption('');
    if (ev.ensureOrbits) {
      setLayers((prev) => (prev.orbits ? prev : { ...prev, orbits: true }));
    }
    setActivePreset(ev.preset);
    sceneRef.current?.flyTo(ev.preset, {
      distanceKm: ev.cameraDistanceKm,
      polar: ev.cameraPolar,
      azimuthOffset: ev.cameraAzimuthOffset,
    });
  }, []);

  const handleStartMissionReplay = useCallback((probeId: BodyId) => {
    unlockAudio();
    setAutopilot(false);
    setAutopilotCaption('');
    setBirthdayTransmission(null);
    setActiveFlybyPhoto(null);
    setPaused(false);
    setActivePreset(probeId);
    setTimelineOpen(true);
    setTimeSpeed((prev) => Math.abs(prev));
    setLayers((prev) => (prev.orbits ? prev : { ...prev, orbits: true }));
    sceneRef.current?.startMissionReplay(probeId);
  }, []);

  const handleStopMissionReplay = useCallback(() => {
    setMissionReplayState(null);
    sceneRef.current?.stopMissionReplay();
    setTimeSpeed(1);
  }, []);

  const handleMissionReplayFinished = useCallback(() => {
    setMissionReplayState(null);
    setTimeSpeed(1);
  }, []);

  const handleToggleReverse = useCallback(() => {
    setTimeSpeed((prev) => (prev === 0 ? -1 : -prev));
    setPaused(false);
  }, []);

  const handleSetSpeedMagnitude = useCallback((mag: number) => {
    setTimeSpeed((prev) => (prev < 0 ? -mag : mag));
  }, []);

  const handleScrubJd = useCallback((jd: number) => {
    setPaused(true);
    sceneRef.current?.scrubToJulianDate(clampEphemerisJd(jd), true);
  }, []);

  const handleJumpToEpoch = useCallback((rawJd: number, bodyId?: BodyId) => {
    const jd = clampEphemerisJd(rawJd);
    setMissionReplayState(null);
    setBirthdayTransmission(null);
    setTimelineAnchorJd(jd);
    sceneRef.current?.stopMissionReplay();
    sceneRef.current?.scrubToJulianDate(jd, false);
    if (bodyId) {
      setAutopilot(false);
      setAutopilotCaption('');
      setActivePreset(bodyId);
      setLayers((prev) => (prev.orbits ? prev : { ...prev, orbits: true }));
      sceneRef.current?.flyTo(bodyId);
    }
  }, []);

  const handleScrubReplayProgress = useCallback((u: number, probeId?: BodyId) => {
    unlockAudio();
    setTimeSpeed((prev) => Math.max(1, Math.abs(prev)));
    setPaused(true);
    sceneRef.current?.setMissionReplayProgress(u, probeId);
  }, []);

  const handleSaveBirthday = useCallback((cfg: BirthdayConfig) => {
    const bJd = birthdayConfigToJd(cfg);
    if (bJd === null) return;
    setBirthdayConfig(cfg);
    saveBirthday(cfg);
    sceneRef.current?.setBirthdayJd(bJd);
  }, []);

  const handleLaunchToBirthday = useCallback((cfg: BirthdayConfig) => {
    const bJd = birthdayConfigToJd(cfg);
    if (bJd === null) return;
    setBirthdayConfig(cfg);
    saveBirthday(cfg);
    setBirthdayTransmission(null);
    setMissionReplayState(null);
    sceneRef.current?.stopMissionReplay();
    sceneRef.current?.setBirthdayJd(bJd);
    // Start 4 hours before birth at 1h/s focused on Earth so alert pops ~4s later
    const preBirthJd = bJd - 4 / 24;
    setTimelineAnchorJd(bJd);
    sceneRef.current?.scrubToJulianDate(preBirthJd, false);
    setTimeSpeed(3600);
    setPaused(false);
    setAutopilot(false);
    setAutopilotCaption('');
    setActivePreset('earth');
    sceneRef.current?.flyTo('earth');
  }, []);

  const handleClearBirthday = useCallback(() => {
    setBirthdayConfig(null);
    setBirthdayTransmission(null);
    saveBirthday(null);
    sceneRef.current?.setBirthdayJd(null);
  }, []);

  const handleDismissWelcome = useCallback(() => {
    try {
      sessionStorage.setItem('orbity_welcome_seen_v1', '1');
    } catch {
      // Ignore storage errors
    }
    setWelcomeOpen(false);
  }, []);

  const handleWelcomeLaunchBirthday = useCallback(
    (cfg: BirthdayConfig) => {
      try {
        sessionStorage.setItem('orbity_welcome_seen_v1', '1');
      } catch {
        // Ignore storage errors
      }
      setWelcomeOpen(false);
      handleLaunchToBirthday(cfg);
    },
    [handleLaunchToBirthday],
  );

  const handleBirthdayReached = useCallback((birthSnap: SystemSnapshot) => {
    const cfg = birthdayConfigRef.current;
    if (!cfg) return;
    const es = earthScreenRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const earthInFrame =
      es.inFront && es.x > 110 && es.x < vw - 110 && es.y > 80 && es.y < vh - 110;
    if (!earthInFrame) {
      setMissionReplayState(null);
      setAutopilot(false);
      setAutopilotCaption('');
      sceneRef.current?.stopMissionReplay();
      sceneRef.current?.setAutopilot(false);
      setActivePreset('earth');
      sceneRef.current?.flyTo('earth');
    }
    setBirthdayTransmission(buildBirthdayTransmission(cfg, birthSnap));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (PLANET_KEY_MAP[e.key]) {
        handleSelectPreset(PLANET_KEY_MAP[e.key]);
      } else if (e.key.toLowerCase() === 's') {
        handleSelectPreset('sun');
      } else if (e.key.toLowerCase() === 'm') {
        handleSelectPreset('moon');
      } else if (e.key.toLowerCase() === 't') {
        setScaleMode((m) => (m === 'true' ? 'overview' : 'true'));
      } else if (e.key.toLowerCase() === 'a') {
        handleToggleAutopilot();
      } else if (e.key.toLowerCase() === 'h') {
        setZenMode((z) => !z);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectPreset, handleToggleAutopilot]);

  return (
    <div className="orbity-root">
      <SpaceCanvas
        onSceneReady={handleSceneReady}
        onSnapshot={setSnapshot}
        onOverlayFrame={handleOverlayFrame}
        onAutopilotStoppedByUser={handleAutopilotStoppedByUser}
        onAutopilotPresetChanged={handleAutopilotPresetChanged}
        onLoadProgress={setLoadProgress}
        onMissionReplayState={setMissionReplayState}
        onMissionReplayFinished={handleMissionReplayFinished}
        onFlybyPhoto={setActiveFlybyPhoto}
        onBirthdayReached={handleBirthdayReached}
        paused={paused}
        timeSpeed={timeSpeed}
        scaleMode={scaleMode}
        layers={layers}
      />

      <LoadingOverlay progress={loadProgress} />

      <WelcomeBirthdayModal
        open={welcomeOpen}
        onLaunchBirthday={handleWelcomeLaunchBirthday}
        onSkip={handleDismissWelcome}
      />

      <BeaconLayer ref={beaconRef} onSelectBody={handleSelectPreset} />

      <FlybyPhotoModal
        active={activeFlybyPhoto}
        onDismiss={() => sceneRef.current?.dismissFlybyPhoto()}
      />

      <EarthBirthdayAlert
        ref={earthAlertRef}
        transmission={birthdayTransmission}
        onDismiss={() => setBirthdayTransmission(null)}
      />

      <HudOverlay
        activePreset={activePreset}
        scaleMode={scaleMode}
        autopilot={autopilot}
        autopilotCaption={autopilotCaption}
        missionReplayState={missionReplayState}
        layers={layers}
        zenMode={zenMode}
        onSelectPreset={handleSelectPreset}
        onSetScaleMode={setScaleMode}
        onToggleAutopilot={handleToggleAutopilot}
        onStartMissionReplay={handleStartMissionReplay}
        onStopMissionReplay={handleStopMissionReplay}
        onToggleLayer={handleToggleLayer}
        onToggleZen={() => setZenMode((z) => !z)}
      />

      {!zenMode && (
        <>
          <TelemetryPanel
            snapshot={snapshot}
            activePreset={activePreset}
            missionReplayState={missionReplayState}
            onStartMissionReplay={handleStartMissionReplay}
            onStopMissionReplay={handleStopMissionReplay}
            onJumpToEpoch={handleJumpToEpoch}
          />
          <ScaleBar ref={scaleBarRef} />
          <TimeControls
            jd={snapshot.jd}
            paused={paused}
            timeSpeed={timeSpeed}
            activePreset={activePreset}
            missionReplayState={missionReplayState}
            timelineOpen={timelineOpen}
            timelineAnchorJd={timelineAnchorJd}
            birthdayConfig={birthdayConfig}
            onTogglePause={() => setPaused((p) => !p)}
            onToggleReverse={handleToggleReverse}
            onSetSpeedMagnitude={handleSetSpeedMagnitude}
            onJumpToNow={handleJumpToNow}
            onJumpToEpoch={(targetJd) => handleJumpToEpoch(targetJd)}
            onSelectEvent={handleSelectEvent}
            onStartMissionReplay={handleStartMissionReplay}
            onToggleTimeline={() => setTimelineOpen((v) => !v)}
            onScrubJd={handleScrubJd}
            onScrubReplayProgress={handleScrubReplayProgress}
            onSaveBirthday={handleSaveBirthday}
            onLaunchToBirthday={handleLaunchToBirthday}
            onClearBirthday={handleClearBirthday}
          />
        </>
      )}
    </div>
  );
}

export default App;
