import { Sparkles } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { BirthdayTransmission } from '../astronomy/birthday';

export interface EarthBirthdayAlertHandle {
  updateEarthScreen: (pos: { x: number; y: number; inFront: boolean }) => void;
}

interface EarthBirthdayAlertProps {
  transmission: BirthdayTransmission | null;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 5600;
const FADE_OUT_MS = 450;

export const EarthBirthdayAlert = forwardRef<
  EarthBirthdayAlertHandle,
  EarthBirthdayAlertProps
>(({ transmission, onDismiss }, ref) => {
  const ringRef = useRef<HTMLDivElement>(null);
  const balloonRef = useRef<HTMLDivElement>(null);
  const tetherRef = useRef<SVGLineElement>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    if (!transmission) {
      setIsLeaving(false);
      return;
    }
    setIsLeaving(false);
    const fadeTimer = window.setTimeout(() => {
      setIsLeaving(true);
    }, AUTO_DISMISS_MS - FADE_OUT_MS);
    const dismissTimer = window.setTimeout(() => {
      onDismissRef.current();
    }, AUTO_DISMISS_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [transmission]);

  useImperativeHandle(
    ref,
    () => ({
      updateEarthScreen(pos: { x: number; y: number; inFront: boolean }) {
        const ringEl = ringRef.current;
        const balloonEl = balloonRef.current;
        const tetherEl = tetherRef.current;

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const earthOnScreen =
          pos.inFront && pos.x > -20 && pos.x < vw + 20 && pos.y > -20 && pos.y < vh + 20;

        if (ringEl) {
          if (earthOnScreen) {
            ringEl.style.display = 'block';
            ringEl.style.left = `${pos.x.toFixed(1)}px`;
            ringEl.style.top = `${pos.y.toFixed(1)}px`;
          } else {
            ringEl.style.display = 'none';
          }
        }

        if (balloonEl) {
          if (earthOnScreen) {
            const bx = Math.max(118, Math.min(vw - 118, pos.x));
            const by = Math.max(82, Math.min(vh - 96, pos.y - 34));
            balloonEl.style.display = 'flex';
            balloonEl.style.left = `${bx.toFixed(1)}px`;
            balloonEl.style.top = `${by.toFixed(1)}px`;

            if (tetherEl) {
              tetherEl.style.display = 'block';
              tetherEl.setAttribute('x1', pos.x.toFixed(1));
              tetherEl.setAttribute('y1', pos.y.toFixed(1));
              tetherEl.setAttribute('x2', bx.toFixed(1));
              tetherEl.setAttribute('y2', (by - 2).toFixed(1));
            }
          } else {
            balloonEl.style.display = 'none';
            if (tetherEl) {
              tetherEl.style.display = 'none';
            }
          }
        }
      },
    }),
    [],
  );

  if (!transmission) return null;

  return (
    <div
      className="birthday-alert-layer"
      role="status"
      aria-live="polite"
      aria-label="Birthday Earth Alert"
    >
      <svg className="birthday-tether-svg">
        <line
          ref={tetherRef}
          stroke="#fbbf24"
          strokeOpacity="0.82"
          strokeWidth="1.5"
          strokeDasharray="3 3"
        />
      </svg>

      <div ref={ringRef} className="earth-birthday-pulse" />

      <div
        ref={balloonRef}
        className={`birthday-balloon hud-interactive${isLeaving ? ' is-leaving' : ''}`}
        onClick={onDismiss}
        title="Click to dismiss"
      >
        <div className="birthday-balloon-main">
          <Sparkles size={14} className="birthday-balloon-icon" />
          <span className="birthday-balloon-text">{transmission.shortMessage}</span>
        </div>
        <div className="birthday-balloon-sub">{transmission.shortDate}</div>
      </div>
    </div>
  );
});

EarthBirthdayAlert.displayName = 'EarthBirthdayAlert';
