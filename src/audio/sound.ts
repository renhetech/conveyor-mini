export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): AudioParamLike | void;
  linearRampToValueAtTime?(value: number, endTime: number): AudioParamLike | void;
  exponentialRampToValueAtTime(value: number, endTime: number): AudioParamLike | void;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike | void;
  disconnect?(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType | string;
  readonly frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType | string;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNodeLike;
  createOscillator(): OscillatorNodeLike;
  createGain(): GainNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  resume?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface SoundEngineOptions {
  muted?: boolean;
  ctxFactory?: () => AudioContextLike | null;
  now?: () => number;
}

export interface SoundEngine {
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  unlock(): void;
  playPlace(): void;
  playRotate(): void;
  playDelete(): void;
  playProcess(): void;
  playDeliver(progressRatio?: number): void;
  playReject(): void;
  playComplete(): void;
  dispose(): void;
}

const PROCESS_THROTTLE_MS = 140;
const DELIVER_THROTTLE_MS = 60;
const MIN_GAIN = 0.0001;

// Warm major-7th arpeggio: C5 - E5 - G5 - B5 - C6
export const COMPLETE_ARPEGGIO_HZ = [523.25, 659.25, 783.99, 987.77, 1046.5] as const;

function defaultNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function defaultCtxFactory(): AudioContextLike | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  const host = globalThis as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = host.AudioContext ?? host.webkitAudioContext;
  if (typeof Ctor !== 'function') {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function safeResume(ctx: AudioContextLike): void {
  if (typeof ctx.resume !== 'function') {
    return;
  }
  try {
    const result = ctx.resume();
    if (result && typeof (result as Promise<void>).catch === 'function') {
      (result as Promise<void>).catch(() => {});
    }
  } catch {
    // Ignore autoplay rejection errors
  }
}

function safeClose(ctx: AudioContextLike): void {
  if (typeof ctx.close !== 'function') {
    return;
  }
  try {
    const result = ctx.close();
    if (result && typeof (result as Promise<void>).catch === 'function') {
      (result as Promise<void>).catch(() => {});
    }
  } catch {
    // Ignore close errors during teardown
  }
}

function fillNoiseBuffer(buffer: AudioBufferLike): void {
  const data = buffer.getChannelData(0);
  // Deterministic LCG for crisp, repeatable mechanical noise bursts
  let seed = 0x51a7c0de;
  for (let i = 0; i < data.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
}

export function createSoundEngine(options: SoundEngineOptions = {}): SoundEngine {
  const ctxFactory = options.ctxFactory ?? defaultCtxFactory;
  const now = options.now ?? defaultNow;

  let muted = Boolean(options.muted);
  let disposed = false;
  let ctx: AudioContextLike | null = null;
  let masterGain: GainNodeLike | null = null;
  let noiseBuffer: AudioBufferLike | null = null;
  let lastProcessAt = -Infinity;
  let lastDeliverAt = -Infinity;

  function ensureContext(): AudioContextLike | null {
    if (disposed) {
      return null;
    }
    if (!ctx) {
      ctx = ctxFactory();
      masterGain = null;
      noiseBuffer = null;
    }
    if (!ctx || ctx.state === 'closed') {
      return null;
    }
    return ctx;
  }

  function getOutput(activeCtx: AudioContextLike): AudioNodeLike {
    if (!masterGain) {
      masterGain = activeCtx.createGain();
      masterGain.gain.setValueAtTime(muted ? 0 : 1, activeCtx.currentTime);
      masterGain.connect(activeCtx.destination);
    }
    return masterGain;
  }

  function getPlayableContext(): AudioContextLike | null {
    if (muted || disposed) {
      return null;
    }
    const activeCtx = ensureContext();
    if (!activeCtx || activeCtx.state === 'suspended' || activeCtx.state === 'closed') {
      return null;
    }
    return activeCtx;
  }

  function getNoiseBuffer(activeCtx: AudioContextLike): AudioBufferLike {
    if (!noiseBuffer) {
      const length = Math.max(1, Math.floor(activeCtx.sampleRate * 0.05));
      noiseBuffer = activeCtx.createBuffer(1, length, activeCtx.sampleRate);
      fillNoiseBuffer(noiseBuffer);
    }
    return noiseBuffer;
  }

  function scheduleTone(
    activeCtx: AudioContextLike,
    params: {
      type: OscillatorType | string;
      startFreq: number;
      endFreq?: number;
      startTime: number;
      attack: number;
      duration: number;
      peakGain: number;
    },
  ): void {
    const osc = activeCtx.createOscillator();
    const env = activeCtx.createGain();

    osc.type = params.type;
    osc.frequency.setValueAtTime(params.startFreq, params.startTime);
    if (params.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        params.endFreq,
        params.startTime + params.duration,
      );
    }

    env.gain.setValueAtTime(MIN_GAIN, params.startTime);
    env.gain.exponentialRampToValueAtTime(params.peakGain, params.startTime + params.attack);
    env.gain.exponentialRampToValueAtTime(MIN_GAIN, params.startTime + params.duration);

    osc.connect(env);
    env.connect(getOutput(activeCtx));

    osc.start(params.startTime);
    osc.stop(params.startTime + params.duration + 0.01);
  }

  return {
    isMuted(): boolean {
      return muted;
    },

    setMuted(nextMuted: boolean): void {
      muted = Boolean(nextMuted);
      if (masterGain && ctx && ctx.state !== 'closed') {
        masterGain.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
      }
    },

    unlock(): void {
      const activeCtx = ensureContext();
      if (!activeCtx) {
        return;
      }
      if (activeCtx.state === 'suspended') {
        safeResume(activeCtx);
      }
    },

    playPlace(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      // Crisp brass/wood tap: 420Hz -> 220Hz over 35ms
      scheduleTone(activeCtx, {
        type: 'triangle',
        startFreq: 420,
        endFreq: 220,
        startTime: activeCtx.currentTime,
        attack: 0.002,
        duration: 0.035,
        peakGain: 0.18,
      });
    },

    playRotate(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      // Dry clockwork ratchet tick: bandpass-filtered short noise burst (20ms)
      const t = activeCtx.currentTime;
      const source = activeCtx.createBufferSource();
      const filter = activeCtx.createBiquadFilter();
      const env = activeCtx.createGain();

      source.buffer = getNoiseBuffer(activeCtx);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, t);
      filter.Q.setValueAtTime(4.5, t);

      env.gain.setValueAtTime(MIN_GAIN, t);
      env.gain.exponentialRampToValueAtTime(0.22, t + 0.001);
      env.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.02);

      source.connect(filter);
      filter.connect(env);
      env.connect(getOutput(activeCtx));

      source.start(t);
      source.stop(t + 0.025);
    },

    playDelete(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      // Soft low puff: 180Hz -> 90Hz over 45ms
      scheduleTone(activeCtx, {
        type: 'sine',
        startFreq: 180,
        endFreq: 90,
        startTime: activeCtx.currentTime,
        attack: 0.004,
        duration: 0.045,
        peakGain: 0.16,
      });
    },

    playProcess(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      const ts = now();
      if (ts - lastProcessAt < PROCESS_THROTTLE_MS) {
        return;
      }
      lastProcessAt = ts;

      // Subtle mechanical stamp pulse, throttled >= 140ms
      scheduleTone(activeCtx, {
        type: 'triangle',
        startFreq: 240,
        endFreq: 110,
        startTime: activeCtx.currentTime,
        attack: 0.003,
        duration: 0.036,
        peakGain: 0.075,
      });
    },

    playDeliver(progressRatio = 0): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      const ts = now();
      if (ts - lastDeliverAt < DELIVER_THROTTLE_MS) {
        return;
      }
      lastDeliverAt = ts;

      const clamped = Number.isFinite(progressRatio)
        ? Math.min(1, Math.max(0, progressRatio))
        : 0;
      // 880Hz + soft harmonic, ascending up to +5 semitones across [0, 1]
      const baseFreq = 880 * Math.pow(2, (clamped * 5) / 12);
      const t = activeCtx.currentTime;

      scheduleTone(activeCtx, {
        type: 'sine',
        startFreq: baseFreq,
        startTime: t,
        attack: 0.004,
        duration: 0.24,
        peakGain: 0.14,
      });
      scheduleTone(activeCtx, {
        type: 'sine',
        startFreq: baseFreq * 2,
        startTime: t,
        attack: 0.003,
        duration: 0.14,
        peakGain: 0.045,
      });
    },

    playReject(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      const t = activeCtx.currentTime;
      // Gentle dull double-thud: 190Hz then 160Hz
      scheduleTone(activeCtx, {
        type: 'triangle',
        startFreq: 190,
        endFreq: 145,
        startTime: t,
        attack: 0.004,
        duration: 0.065,
        peakGain: 0.14,
      });
      scheduleTone(activeCtx, {
        type: 'triangle',
        startFreq: 160,
        endFreq: 120,
        startTime: t + 0.085,
        attack: 0.004,
        duration: 0.075,
        peakGain: 0.12,
      });
    },

    playComplete(): void {
      const activeCtx = getPlayableContext();
      if (!activeCtx) {
        return;
      }
      const t = activeCtx.currentTime;
      // Warm major-7th arpeggio: C5 - E5 - G5 - B5 - C6
      COMPLETE_ARPEGGIO_HZ.forEach((freq, index) => {
        const isFinal = index === COMPLETE_ARPEGGIO_HZ.length - 1;
        scheduleTone(activeCtx, {
          type: 'triangle',
          startFreq: freq,
          startTime: t + index * 0.085,
          attack: 0.006,
          duration: isFinal ? 0.55 : 0.36,
          peakGain: isFinal ? 0.13 : 0.11,
        });
      });
    },

    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      noiseBuffer = null;
      if (masterGain && typeof masterGain.disconnect === 'function') {
        masterGain.disconnect();
      }
      masterGain = null;
      if (ctx) {
        const activeCtx = ctx;
        ctx = null;
        if (activeCtx.state !== 'closed') {
          safeClose(activeCtx);
        }
      }
    },
  };
}
