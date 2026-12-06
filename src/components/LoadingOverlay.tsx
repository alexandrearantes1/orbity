import { useEffect, useState } from 'react';
import type { LoadProgress } from '../engine/SpaceScene';

interface LoadingOverlayProps {
  progress: LoadProgress;
}

export function LoadingOverlay({ progress }: LoadingOverlayProps) {
  const [unmounted, setUnmounted] = useState(false);

  useEffect(() => {
    if (!progress.done) {
      setUnmounted(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setUnmounted(true);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [progress.done]);

  if (unmounted) return null;

  return (
    <div
      className={`loading-overlay ${progress.done ? 'is-done' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="loading-card">
        <div className="loading-brand">
          <div className="loading-orbit-ring">
            <div className="loading-orbit-planet" />
            <div className="loading-orbit-core" />
          </div>
          <div className="loading-title">Orbity</div>
          <div className="loading-subtitle">True-Scale Solar System Observatory</div>
        </div>

        <div className="loading-bar-wrap">
          <div className="loading-bar-track">
            <div
              className="loading-bar-fill"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="loading-meta">
            <span className="loading-label">{progress.label}</span>
            <span className="loading-percent">{progress.percent}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
