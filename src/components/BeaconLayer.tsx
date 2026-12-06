import { forwardRef, useImperativeHandle, useRef } from 'react';
import { CELESTIAL_BODIES } from '../astronomy/catalog';
import { AU_KM } from '../astronomy/constants';
import type { PresetId } from '../astronomy/types';
import type { FrameOverlayData } from '../engine/SpaceScene';

export interface BeaconLayerHandle {
  updateFrame: (data: FrameOverlayData) => void;
}

interface BeaconLayerProps {
  onSelectBody: (preset: PresetId) => void;
}

function formatCamDistance(km: number): string {
  if (km >= AU_KM * 0.1) {
    return `${(km / AU_KM).toFixed(2)} AU`;
  }
  if (km >= 1_000_000) {
    return `${(km / 1_000_000).toFixed(1)}M km`;
  }
  return `${Math.round(km).toLocaleString('en-US')} km`;
}

export const BeaconLayer = forwardRef<BeaconLayerHandle, BeaconLayerProps>(
  ({ onSelectBody }, ref) => {
    const bodyRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const distRefs = useRef<Record<string, HTMLSpanElement | null>>({});
    const lineRefs = useRef<Record<string, SVGLineElement | null>>({});
    const pillRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const pillMainRefs = useRef<Record<string, HTMLSpanElement | null>>({});
    const pillSubRefs = useRef<Record<string, HTMLSpanElement | null>>({});

    useImperativeHandle(ref, () => ({
      updateFrame(data: FrameOverlayData) {
        const presentIds = new Set<string>();
        const vw = window.innerWidth;

        for (const b of data.bodies) {
          presentIds.add(b.id);
          const btn = bodyRefs.current[b.id];
          if (!btn) continue;

          const fade = Math.max(0, Math.min(1, 1 - (b.apparentDiameterPx - 14) / 14));
          const finalOpacity = fade * (b.opacityScale ?? 1);
          if (!b.visible || finalOpacity <= 0.02) {
            btn.style.display = 'none';
          } else {
            btn.style.display = 'flex';
            btn.style.left = `${b.x.toFixed(1)}px`;
            btn.style.top = `${b.y.toFixed(1)}px`;
            btn.style.opacity = finalOpacity.toFixed(2);
            btn.classList.toggle('is-flipped', b.x > vw - 145);
            const distSpan = distRefs.current[b.id];
            if (distSpan) {
              distSpan.textContent = formatCamDistance(b.distanceToCameraKm);
            }
          }
        }

        for (const def of CELESTIAL_BODIES) {
          if (!presentIds.has(def.id) && bodyRefs.current[def.id]) {
            bodyRefs.current[def.id]!.style.display = 'none';
          }
        }

        const linkIds = ['primary', 'secondary'] as const;
        const linkMap = new Map(data.distanceLinks.map((l) => [l.id, l]));

        for (const id of linkIds) {
          const link = linkMap.get(id);
          const lineEl = lineRefs.current[id];
          const pillEl = pillRefs.current[id];

          if (!link || !link.visible) {
            if (lineEl) lineEl.style.display = 'none';
            if (pillEl) pillEl.style.display = 'none';
            continue;
          }

          const spanPx = Math.hypot(link.x2 - link.x1, link.y2 - link.y1);
          if (spanPx < 48) {
            if (lineEl) lineEl.style.display = 'none';
            if (pillEl) pillEl.style.display = 'none';
          } else {
            if (lineEl) {
              lineEl.style.display = 'block';
              lineEl.setAttribute('stroke', link.color);
              lineEl.setAttribute('stroke-opacity', '0.45');
              lineEl.setAttribute('x1', link.x1.toFixed(1));
              lineEl.setAttribute('y1', link.y1.toFixed(1));
              lineEl.setAttribute('x2', link.x2.toFixed(1));
              lineEl.setAttribute('y2', link.y2.toFixed(1));
            }
            if (pillEl) {
              pillEl.style.display = 'flex';
              pillEl.style.left = `${((link.x1 + link.x2) / 2).toFixed(1)}px`;
              pillEl.style.top = `${((link.y1 + link.y2) / 2).toFixed(1)}px`;
              const mainEl = pillMainRefs.current[id];
              const subEl = pillSubRefs.current[id];
              if (mainEl) mainEl.textContent = link.label;
              if (subEl) subEl.textContent = link.sublabel;
            }
          }
        }
      },
    }));

    return (
      <div className="beacon-layer">
        <svg className="beacon-svg">
          {(['primary', 'secondary'] as const).map((id) => (
            <line
              key={id}
              ref={(el) => {
                lineRefs.current[id] = el;
              }}
              stroke="#38bdf8"
              strokeWidth="1"
              strokeDasharray="4 4"
              style={{ display: 'none' }}
            />
          ))}
        </svg>

        {(['primary', 'secondary'] as const).map((id) => (
          <div
            key={id}
            ref={(el) => {
              pillRefs.current[id] = el;
            }}
            className="distance-pill"
            style={{ display: 'none' }}
          >
            <span
              ref={(el) => {
                pillMainRefs.current[id] = el;
              }}
              className="distance-pill-main"
            />
            <span
              ref={(el) => {
                pillSubRefs.current[id] = el;
              }}
              className="distance-pill-sub"
            />
          </div>
        ))}

        {CELESTIAL_BODIES.map((b) => (
          <button
            key={b.id}
            type="button"
            ref={(el) => {
              bodyRefs.current[b.id] = el;
            }}
            onClick={() => onSelectBody(b.id)}
            className="beacon-item"
            style={{ color: b.color, display: 'none' }}
          >
            <span className="beacon-reticle">
              <span className="beacon-dot" />
            </span>
            <span className="beacon-label-wrap">
              <span className="beacon-name">{b.name}</span>
              <span
                ref={(el) => {
                  distRefs.current[b.id] = el;
                }}
                className="beacon-dist"
              />
            </span>
          </button>
        ))}
      </div>
    );
  },
);
