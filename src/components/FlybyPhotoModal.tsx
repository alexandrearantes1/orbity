import { Camera, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { BODY_MAP } from '../astronomy/catalog';
import type { ActiveFlybyPhoto } from '../engine/SpaceScene';
import { playCameraShutter } from '../utils/cameraShutterSound';

interface FlybyPhotoModalProps {
  active: ActiveFlybyPhoto | null;
  onDismiss: () => void;
}

export function FlybyPhotoModal({ active, onDismiss }: FlybyPhotoModalProps) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!active) {
      setLeaving(false);
      return;
    }
    setLeaving(false);
    playCameraShutter();

    const leaveTimer = window.setTimeout(() => {
      setLeaving(true);
    }, 2820);

    return () => {
      window.clearTimeout(leaveTimer);
    };
  }, [active]);

  if (!active) return null;

  const { photo, originX, originY } = active;
  const probeName = BODY_MAP[photo.probeId]?.name ?? photo.probeId;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const clampedOriginX = Math.max(40, Math.min(vw - 40, originX));
  const clampedOriginY = Math.max(40, Math.min(vh - 40, originY));
  const dx = clampedOriginX - vw * 0.5;
  const dy = clampedOriginY - vh * 0.44;
  const cardVars = {
    '--flyby-dx': `${dx.toFixed(1)}px`,
    '--flyby-dy': `${dy.toFixed(1)}px`,
  } as CSSProperties;

  return (
    <div className="flyby-photo-layer" role="dialog" aria-label={`${probeName} ${photo.targetName} image`}>
      <div
        className="flyby-shutter-flash"
        style={{ left: `${clampedOriginX}px`, top: `${clampedOriginY}px` }}
      />

      <div
        key={photo.id}
        style={cardVars}
        className={`flyby-photo-card glass-panel hud-interactive${leaving ? ' is-leaving' : ''}`}
        onClick={onDismiss}
        title="Click to resume immediately"
      >
        <div className="flyby-photo-header">
          <div className="flyby-photo-badge">
            <Camera size={12} />
            <span>{probeName.toUpperCase()}</span>
            <span className="flyby-photo-sep">·</span>
            <span className="flyby-photo-target">{photo.targetName}</span>
          </div>
          <div className="flyby-photo-meta-right">
            <span className="flyby-photo-date">{photo.dateLabel}</span>
            <button
              type="button"
              className="flyby-photo-close"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss();
              }}
              aria-label="Close photo"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="flyby-photo-frame">
          <img
            src={`${import.meta.env.BASE_URL}${photo.imagePath}`}
            alt={photo.title}
            className="flyby-photo-img"
          />
        </div>

        <div className="flyby-photo-caption">
          <div className="flyby-photo-title">{photo.title}</div>
          <div className="flyby-photo-credit">{photo.credit}</div>
        </div>

        <div className="flyby-photo-progress-track">
          <div key={`bar-${photo.id}`} className="flyby-photo-progress-fill" />
        </div>
      </div>
    </div>
  );
}
