export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'mistake' | 'complete' | 'hint';

export interface MoveSoundFlags {
  san?: string;
  isCapture?: boolean;
  isCastle?: boolean;
  isCheck?: boolean;
}

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let noiseBufferSampleRate = 0;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/** Generate and cache a short white-noise buffer shaped for wooden impact transients */
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBufferSampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const durationSeconds = 0.25;
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Seeded-ish gentle randomness for a smooth, crisp transient without DC offset
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  noiseBufferSampleRate = ctx.sampleRate;
  return buffer;
}

/** Slight natural pitch/gain jitter so consecutive moves do not sound identical */
function jitter(base: number, spread = 0.06): number {
  return base * (1 + (Math.random() * 2 - 1) * spread);
}

/** Classify a chess move's sound cue cleanly from SAN and move flags */
export function classifyMoveSound(flags: MoveSoundFlags): 'move' | 'capture' | 'castle' {
  if (flags.isCastle || flags.san?.startsWith('O-O')) return 'castle';
  if (flags.isCapture || flags.san?.includes('x')) return 'capture';
  return 'move';
}

interface WoodTapOptions {
  delay: number;
  volume: number;
  bodyFreq: number;
  bodyEndFreq: number;
  bodyDuration: number;
  clickFreq: number;
  clickQ: number;
  clickDuration: number;
  clickGain: number;
  overtoneFreq?: number;
  overtoneDuration?: number;
  overtoneGain?: number;
}

/**
 * Synthesize a single realistic wooden chess piece impact:
 * 1. Short bandpass-filtered noise burst = crisp wood-on-wood contact click.
 * 2. Damped low-mid body oscillator = hollow wooden board thump.
 * 3. Optional higher modal overtone = solid weighted piece knock.
 */
function scheduleWoodImpact(ctx: AudioContext, baseTime: number, opts: WoodTapOptions): void {
  const start = baseTime + opts.delay;
  const master = ctx.createGain();
  master.gain.setValueAtTime(opts.volume, start);

  // Subtle master lowpass keeps transients warm and organic rather than digital
  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.setValueAtTime(jitter(3200, 0.08), start);
  warmth.Q.setValueAtTime(0.7, start);
  master.connect(warmth);
  warmth.connect(ctx.destination);

  // 1) Crisp filtered noise transient (the initial wood tap)
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(jitter(opts.clickFreq, 0.07), start);
  bp.Q.setValueAtTime(opts.clickQ, start);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, start);
  noiseGain.gain.linearRampToValueAtTime(opts.clickGain, start + 0.002);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + opts.clickDuration);
  noise.connect(bp);
  bp.connect(noiseGain);
  noiseGain.connect(master);
  // Randomize offset slightly inside the noise buffer for natural variation
  const offset = Math.random() * 0.1;
  noise.start(start, offset, opts.clickDuration + 0.015);
  noise.stop(start + opts.clickDuration + 0.02);

  // 2) Wooden board cavity thud
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(jitter(opts.bodyFreq, 0.05), start);
  body.frequency.exponentialRampToValueAtTime(
    Math.max(45, jitter(opts.bodyEndFreq, 0.05)),
    start + opts.bodyDuration
  );
  bodyGain.gain.setValueAtTime(0.0001, start);
  bodyGain.gain.linearRampToValueAtTime(0.55, start + 0.0025);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + opts.bodyDuration);
  body.connect(bodyGain);
  bodyGain.connect(master);
  body.start(start);
  body.stop(start + opts.bodyDuration + 0.015);

  // 3) Optional solid hardwood piece overtone
  if (opts.overtoneFreq && opts.overtoneDuration && opts.overtoneGain) {
    const overtone = ctx.createOscillator();
    const ovGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(jitter(opts.overtoneFreq, 0.06), start);
    overtone.frequency.exponentialRampToValueAtTime(
      Math.max(80, jitter(opts.overtoneFreq * 0.62, 0.06)),
      start + opts.overtoneDuration
    );
    ovGain.gain.setValueAtTime(0.0001, start);
    ovGain.gain.linearRampToValueAtTime(opts.overtoneGain, start + 0.0018);
    ovGain.gain.exponentialRampToValueAtTime(0.0001, start + opts.overtoneDuration);
    overtone.connect(ovGain);
    ovGain.connect(master);
    overtone.start(start);
    overtone.stop(start + opts.overtoneDuration + 0.012);
  }
}

function scheduleCheckAccent(ctx: AudioContext, baseTime: number, delay = 0.012): void {
  const start = baseTime + delay;
  const osc = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc2.type = 'triangle';
  osc.frequency.setValueAtTime(880, start);
  osc2.frequency.setValueAtTime(1318.5, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(0.045, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
  osc.connect(gain);
  osc2.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc2.start(start);
  osc.stop(start + 0.16);
  osc2.stop(start + 0.16);
}

function scheduleTone(
  ctx: AudioContext,
  baseTime: number,
  freq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
): void {
  const start = baseTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playMoveImpact(ctx: AudioContext, now: number, delay = 0, volume = 0.52): void {
  scheduleWoodImpact(ctx, now, {
    delay,
    volume,
    bodyFreq: 195,
    bodyEndFreq: 98,
    bodyDuration: 0.055,
    clickFreq: 1250,
    clickQ: 1.9,
    clickDuration: 0.024,
    clickGain: 0.95,
    overtoneFreq: 440,
    overtoneDuration: 0.028,
    overtoneGain: 0.24,
  });
}

function playCaptureImpact(ctx: AudioContext, now: number, delay = 0): void {
  // First click: attacking piece knocking against the captured piece
  scheduleWoodImpact(ctx, now, {
    delay,
    volume: 0.5,
    bodyFreq: 310,
    bodyEndFreq: 165,
    bodyDuration: 0.036,
    clickFreq: 2150,
    clickQ: 2.2,
    clickDuration: 0.022,
    clickGain: 1.0,
    overtoneFreq: 690,
    overtoneDuration: 0.024,
    overtoneGain: 0.34,
  });

  // Second heavier thud: piece landing squarely on the board
  scheduleWoodImpact(ctx, now, {
    delay: delay + 0.032,
    volume: 0.62,
    bodyFreq: 172,
    bodyEndFreq: 86,
    bodyDuration: 0.072,
    clickFreq: 980,
    clickQ: 1.6,
    clickDuration: 0.032,
    clickGain: 0.92,
    overtoneFreq: 370,
    overtoneDuration: 0.036,
    overtoneGain: 0.28,
  });
}

/** Play realistic move/capture/castle audio, optionally layered with a subtle check accent */
export function playMoveSound(flags: MoveSoundFlags, muted: boolean): void {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const base = classifyMoveSound(flags);

  if (base === 'castle') {
    playMoveImpact(ctx, now, 0, 0.5);
    playMoveImpact(ctx, now, 0.115, 0.44);
  } else if (base === 'capture') {
    playCaptureImpact(ctx, now, 0);
  } else {
    playMoveImpact(ctx, now, 0, 0.52);
  }

  if (flags.isCheck) {
    scheduleCheckAccent(ctx, now, base === 'castle' ? 0.13 : base === 'capture' ? 0.045 : 0.018);
  }
}

/** Play synthesized Web Audio chess feedback */
export function playChessSound(kind: SoundKind, muted: boolean): void {
  if (muted) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  switch (kind) {
    case 'move':
      playMoveImpact(ctx, now);
      break;
    case 'capture':
      playCaptureImpact(ctx, now);
      break;
    case 'castle':
      playMoveImpact(ctx, now, 0, 0.5);
      playMoveImpact(ctx, now, 0.115, 0.44);
      break;
    case 'check':
      playMoveImpact(ctx, now, 0, 0.46);
      scheduleCheckAccent(ctx, now, 0.018);
      break;
    case 'mistake':
      // Muted double wood knock indicating an incorrect move
      scheduleWoodImpact(ctx, now, {
        delay: 0,
        volume: 0.34,
        bodyFreq: 145,
        bodyEndFreq: 95,
        bodyDuration: 0.075,
        clickFreq: 680,
        clickQ: 2.0,
        clickDuration: 0.02,
        clickGain: 0.45,
      });
      scheduleTone(ctx, now, 196, 155, 0.14, 'triangle', 0.08, 0.03);
      break;
    case 'hint':
      scheduleTone(ctx, now, 520, 620, 0.085, 'sine', 0.055);
      break;
    case 'complete':
      scheduleTone(ctx, now, 523.25, 523.25, 0.16, 'sine', 0.075, 0);
      scheduleTone(ctx, now, 659.25, 659.25, 0.18, 'sine', 0.075, 0.09);
      scheduleTone(ctx, now, 783.99, 783.99, 0.28, 'sine', 0.085, 0.18);
      break;
  }
}

