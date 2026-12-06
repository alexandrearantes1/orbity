import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { FrameOverlayData } from '../engine/SpaceScene';

export interface ScaleBarHandle {
  updateScale: (data: FrameOverlayData) => void;
}

export const ScaleBar = forwardRef<ScaleBarHandle>((_, ref) => {
  const labelRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    updateScale(data: FrameOverlayData) {
      if (labelRef.current) {
        labelRef.current.textContent = data.scaleBarLabel;
      }
      if (barRef.current) {
        barRef.current.style.width = `${Math.round(data.scaleBarWidthPx)}px`;
      }
    },
  }));

  return (
    <div className="scale-bar-wrap" aria-label="Physical scale bar">
      <span ref={labelRef} className="scale-bar-label">
        10,000 km
      </span>
      <div ref={barRef} className="scale-bar-line" style={{ width: '100px' }} />
    </div>
  );
});
