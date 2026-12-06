import { useEffect, useRef } from 'react';
import type { PresetId, ScaleMode, SystemSnapshot } from '../astronomy/types';
import {
  SpaceScene,
  type ActiveFlybyPhoto,
  type FrameOverlayData,
  type LayerVisibility,
  type LoadProgress,
  type MissionReplayStateInfo,
} from '../engine/SpaceScene';

interface SpaceCanvasProps {
  onSceneReady: (scene: SpaceScene) => void;
  onSnapshot: (snapshot: SystemSnapshot) => void;
  onOverlayFrame: (overlay: FrameOverlayData) => void;
  onAutopilotStoppedByUser: () => void;
  onAutopilotPresetChanged: (preset: PresetId, caption: string) => void;
  onLoadProgress: (progress: LoadProgress) => void;
  onMissionReplayState: (state: MissionReplayStateInfo | null) => void;
  onMissionReplayFinished: () => void;
  onFlybyPhoto: (active: ActiveFlybyPhoto | null) => void;
  onBirthdayReached: (snapshot: SystemSnapshot) => void;
  paused: boolean;
  timeSpeed: number;
  scaleMode: ScaleMode;
  layers: LayerVisibility;
}

export function SpaceCanvas({
  onSceneReady,
  onSnapshot,
  onOverlayFrame,
  onAutopilotStoppedByUser,
  onAutopilotPresetChanged,
  onLoadProgress,
  onMissionReplayState,
  onMissionReplayFinished,
  onFlybyPhoto,
  onBirthdayReached,
  paused,
  timeSpeed,
  scaleMode,
  layers,
}: SpaceCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SpaceScene | null>(null);

  const callbacksRef = useRef({
    onSceneReady,
    onSnapshot,
    onOverlayFrame,
    onAutopilotStoppedByUser,
    onAutopilotPresetChanged,
    onLoadProgress,
    onMissionReplayState,
    onMissionReplayFinished,
    onFlybyPhoto,
    onBirthdayReached,
  });
  callbacksRef.current = {
    onSceneReady,
    onSnapshot,
    onOverlayFrame,
    onAutopilotStoppedByUser,
    onAutopilotPresetChanged,
    onLoadProgress,
    onMissionReplayState,
    onMissionReplayFinished,
    onFlybyPhoto,
    onBirthdayReached,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new SpaceScene(el, {
      onSnapshot: (s) => callbacksRef.current.onSnapshot(s),
      onOverlayFrame: (o) => callbacksRef.current.onOverlayFrame(o),
      onAutopilotStoppedByUser: () => callbacksRef.current.onAutopilotStoppedByUser(),
      onAutopilotPresetChanged: (p, c) =>
        callbacksRef.current.onAutopilotPresetChanged(p, c),
      onLoadProgress: (prog) => callbacksRef.current.onLoadProgress(prog),
      onMissionReplayState: (st) => callbacksRef.current.onMissionReplayState(st),
      onMissionReplayFinished: () => callbacksRef.current.onMissionReplayFinished(),
      onFlybyPhoto: (active) => callbacksRef.current.onFlybyPhoto(active),
      onBirthdayReached: (s) => callbacksRef.current.onBirthdayReached(s),
    });

    sceneRef.current = scene;
    callbacksRef.current.onSceneReady(scene);

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    sceneRef.current?.setTimeSpeed(timeSpeed);
  }, [timeSpeed]);

  useEffect(() => {
    sceneRef.current?.setScaleMode(scaleMode);
  }, [scaleMode]);

  useEffect(() => {
    sceneRef.current?.setLayers(layers);
  }, [layers]);

  return <div ref={containerRef} className="space-canvas-container" />;
}
