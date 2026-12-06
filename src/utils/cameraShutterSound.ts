let sharedAudioCtx: AudioContext | null = null;
let cachedShutterBuffer: AudioBuffer | null = null;
let loadPromise: Promise<AudioBuffer | null> | null = null;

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

function getShutterAudioUrl(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  return `${base}audio/nikon-slr-shutter.m4a`;
}

function ensureNikonShutterLoaded(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (cachedShutterBuffer) return Promise.resolve(cachedShutterBuffer);
  if (loadPromise) return loadPromise;

  loadPromise = fetch(getShutterAudioUrl())
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((arr) => ctx.decodeAudioData(arr))
    .then((decoded) => {
      cachedShutterBuffer = decoded;
      return decoded;
    })
    .catch(() => null);

  return loadPromise;
}

function playFallbackClick(ctx: AudioContext): void {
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
  };
  triggerClick(0, 2600, 0.28);
  triggerClick(0.068, 2150, 0.22);
}

/** Resumes browser audio and preloads the Nikon SLR Mirror sound during user interaction. */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    void ensureNikonShutterLoaded(ctx);
  } catch {
    // Ignore restricted audio environments
  }
}

/** Plays the Nikon SLR Mirror shutter sound via Web Audio (with HTMLAudio/click fallback). */
export function playCameraShutter(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    if (cachedShutterBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = cachedShutterBuffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.72, ctx.currentTime);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      return;
    }

    void ensureNikonShutterLoaded(ctx);
    const el = new Audio(getShutterAudioUrl());
    el.volume = 0.72;
    void el.play().catch(() => {
      playFallbackClick(ctx);
    });
  } catch {
    // Ignore audio errors silently
  }
}
