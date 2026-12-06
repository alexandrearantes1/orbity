let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/** Resumes browser audio during a user click so spacecraft shutter audio plays unblocked later. */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore restricted audio environments
  }
}

/** Synthesizes a crisp two-curtain mechanical camera shutter sound via Web Audio API. */
export function playCameraShutter(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const triggerClick = (offsetSec: number, filterHz: number, gainPeak: number) => {
      const start = ctx.currentTime + offsetSec;
      const dur = 0.042;
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const ch = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        const env = Math.exp((-i / sampleCount) * 7.5);
        ch[i] = (Math.random() * 2 - 1) * env;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterHz, start);
      filter.Q.setValueAtTime(1.4, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start(start);
      noise.stop(start + dur);

      // Subtle mechanical body thump
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, start);
      osc.frequency.exponentialRampToValueAtTime(68, start + 0.032);
      oscGain.gain.setValueAtTime(gainPeak * 0.45, start);
      oscGain.gain.exponentialRampToValueAtTime(0.001, start + 0.035);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.036);
    };

    // First curtain open, slight exposure gap, second curtain close
    triggerClick(0, 2600, 0.28);
    triggerClick(0.068, 2150, 0.22);
  } catch {
    // Ignore audio errors silently
  }
}
