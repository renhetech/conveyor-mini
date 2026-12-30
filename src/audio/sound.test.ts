import { describe, expect, it } from 'vitest';
import {
  COMPLETE_ARPEGGIO_HZ,
  createSoundEngine,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from './sound';

interface RecordedParamEvent {
  kind: 'set' | 'exp';
  value: number;
  time: number;
}

interface FakeOscillator {
  node: OscillatorNodeLike;
  freqEvents: RecordedParamEvent[];
  gainEvents: RecordedParamEvent[];
  startedAt?: number;
  stoppedAt?: number;
}

interface FakeNoiseSource {
  node: AudioBufferSourceNodeLike;
  filterType?: string;
  filterFreq?: number;
  startedAt?: number;
  stoppedAt?: number;
}

function createFakeParam(initial = 0): AudioParamLike & { events: RecordedParamEvent[] } {
  const events: RecordedParamEvent[] = [];
  const param: AudioParamLike & { events: RecordedParamEvent[] } = {
    value: initial,
    events,
    setValueAtTime(value: number, startTime: number) {
      this.value = value;
      events.push({ kind: 'set', value, time: startTime });
      return this;
    },
    exponentialRampToValueAtTime(value: number, endTime: number) {
      this.value = value;
      events.push({ kind: 'exp', value, time: endTime });
      return this;
    },
  };
  return param;
}

function createFakeAudioContext(initialState: 'running' | 'suspended' = 'running') {
  const oscillators: FakeOscillator[] = [];
  const noiseSources: FakeNoiseSource[] = [];
  const filters: Array<BiquadFilterNodeLike & { freqParam: ReturnType<typeof createFakeParam> }> = [];
  const gains: Array<GainNodeLike & { gainParam: ReturnType<typeof createFakeParam> }> = [];
  let resumeCalls = 0;
  let closeCalls = 0;

  const destination: AudioNodeLike = {
    connect() {
      return destination;
    },
  };

  const ctx: AudioContextLike & { state: string; currentTime: number } = {
    state: initialState,
    currentTime: 0,
    sampleRate: 44100,
    destination,

    createOscillator(): OscillatorNodeLike {
      const freqParam = createFakeParam(440);
      const record: FakeOscillator = {
        freqEvents: freqParam.events,
        gainEvents: [],
        node: {
          type: 'sine',
          frequency: freqParam,
          connect(dest: AudioNodeLike) {
            const linkedGain = gains.find((g) => g === dest);
            if (linkedGain) {
              record.gainEvents = linkedGain.gainParam.events;
            }
            return dest;
          },
          start(when?: number) {
            record.startedAt = when;
          },
          stop(when?: number) {
            record.stoppedAt = when;
          },
        },
      };
      oscillators.push(record);
      return record.node;
    },

    createGain(): GainNodeLike {
      const gainParam = createFakeParam(1);
      const node: GainNodeLike & { gainParam: ReturnType<typeof createFakeParam> } = {
        gain: gainParam,
        gainParam,
        connect(dest: AudioNodeLike) {
          return dest;
        },
        disconnect() {},
      };
      gains.push(node);
      return node;
    },

    createBiquadFilter(): BiquadFilterNodeLike {
      const freqParam = createFakeParam(350);
      const qParam = createFakeParam(1);
      const node: BiquadFilterNodeLike & { freqParam: ReturnType<typeof createFakeParam> } = {
        type: 'lowpass',
        frequency: freqParam,
        Q: qParam,
        freqParam,
        connect(dest: AudioNodeLike) {
          return dest;
        },
      };
      filters.push(node);
      return node;
    },

    createBuffer(_channels: number, length: number, _sampleRate: number): AudioBufferLike {
      const data = new Float32Array(length);
      return {
        getChannelData() {
          return data;
        },
      };
    },

    createBufferSource(): AudioBufferSourceNodeLike {
      const record: FakeNoiseSource = {
        node: {
          buffer: null,
          connect(dest: AudioNodeLike) {
            const linkedFilter = filters.find((f) => f === dest);
            if (linkedFilter) {
              record.filterType = String(linkedFilter.type);
              record.filterFreq = linkedFilter.freqParam.events[0]?.value;
            }
            return dest;
          },
          start(when?: number) {
            record.startedAt = when;
          },
          stop(when?: number) {
            record.stoppedAt = when;
          },
        },
      };
      noiseSources.push(record);
      return record.node;
    },

    resume() {
      resumeCalls += 1;
      ctx.state = 'running';
      return Promise.resolve();
    },

    close() {
      closeCalls += 1;
      ctx.state = 'closed';
      return Promise.resolve();
    },
  };

  return {
    ctx,
    oscillators,
    noiseSources,
    get resumeCalls() {
      return resumeCalls;
    },
    get closeCalls() {
      return closeCalls;
    },
  };
}

describe('createSoundEngine', () => {
  it('is a safe no-op in Node environments without AudioContext', () => {
    const engine = createSoundEngine();
    expect(engine.isMuted()).toBe(false);
    expect(() => {
      engine.unlock();
      engine.playPlace();
      engine.playRotate();
      engine.playDelete();
      engine.playProcess();
      engine.playDeliver(0.5);
      engine.playReject();
      engine.playComplete();
      engine.dispose();
    }).not.toThrow();
  });

  it('respects mute gating and toggles master gain', () => {
    const fake = createFakeAudioContext('running');
    const engine = createSoundEngine({ muted: true, ctxFactory: () => fake.ctx });

    expect(engine.isMuted()).toBe(true);
    engine.playPlace();
    engine.playRotate();
    engine.playDelete();
    engine.playProcess();
    engine.playDeliver(0.4);
    engine.playReject();
    engine.playComplete();
    expect(fake.oscillators).toHaveLength(0);
    expect(fake.noiseSources).toHaveLength(0);

    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    engine.playPlace();
    expect(fake.oscillators).toHaveLength(1);
    expect(fake.oscillators[0].freqEvents[0].value).toBeCloseTo(420, 2);
    expect(fake.oscillators[0].freqEvents[1].value).toBeCloseTo(220, 2);

    engine.setMuted(true);
    engine.playDelete();
    expect(fake.oscillators).toHaveLength(1);
  });

  it('handles suspended autoplay state and resumes on unlock()', () => {
    const fake = createFakeAudioContext('suspended');
    const engine = createSoundEngine({ ctxFactory: () => fake.ctx });

    engine.playPlace();
    expect(fake.oscillators).toHaveLength(0);
    expect(fake.resumeCalls).toBe(0);

    engine.unlock();
    expect(fake.resumeCalls).toBe(1);
    expect(fake.ctx.state).toBe('running');

    engine.playPlace();
    expect(fake.oscillators).toHaveLength(1);
  });

  it('throttles playProcess to at least 140ms intervals', () => {
    let clock = 0;
    const fake = createFakeAudioContext('running');
    const engine = createSoundEngine({ ctxFactory: () => fake.ctx, now: () => clock });

    engine.playProcess(); // t=0 -> plays
    clock = 50;
    engine.playProcess(); // skipped
    clock = 139;
    engine.playProcess(); // skipped
    expect(fake.oscillators).toHaveLength(1);

    clock = 140;
    engine.playProcess(); // plays
    expect(fake.oscillators).toHaveLength(2);
  });

  it('synthesizes rotate ratchet noise burst, delete puff, and reject double-thud', () => {
    const fake = createFakeAudioContext('running');
    const engine = createSoundEngine({ ctxFactory: () => fake.ctx });

    engine.playRotate();
    expect(fake.noiseSources).toHaveLength(1);
    expect(fake.noiseSources[0].filterType).toBe('bandpass');
    expect(fake.noiseSources[0].node.buffer).not.toBeNull();

    engine.playDelete();
    expect(fake.oscillators).toHaveLength(1);
    expect(fake.oscillators[0].freqEvents[0].value).toBeCloseTo(180, 2);
    expect(fake.oscillators[0].freqEvents[1].value).toBeCloseTo(90, 2);

    engine.playReject();
    expect(fake.oscillators).toHaveLength(3);
    expect(fake.oscillators[1].freqEvents[0].value).toBeCloseTo(190, 2);
    expect(fake.oscillators[2].freqEvents[0].value).toBeCloseTo(160, 2);
    expect((fake.oscillators[2].startedAt ?? 0) > (fake.oscillators[1].startedAt ?? 0)).toBe(true);
  });

  it('scales playDeliver pitch upward up to +5 semitones with progressRatio and throttles >= 60ms', () => {
    let clock = 0;
    const fake = createFakeAudioContext('running');
    const engine = createSoundEngine({ ctxFactory: () => fake.ctx, now: () => clock });

    engine.playDeliver(0);
    expect(fake.oscillators).toHaveLength(2); // fundamental + harmonic
    const startFreq = fake.oscillators[0].freqEvents[0].value;
    expect(startFreq).toBeCloseTo(880, 2);

    clock = 30;
    engine.playDeliver(0.5); // throttled
    expect(fake.oscillators).toHaveLength(2);

    clock = 60;
    engine.playDeliver(0.5);
    expect(fake.oscillators).toHaveLength(4);
    const midFreq = fake.oscillators[2].freqEvents[0].value;
    expect(midFreq).toBeGreaterThan(startFreq);

    clock = 120;
    engine.playDeliver(1);
    expect(fake.oscillators).toHaveLength(6);
    const maxFreq = fake.oscillators[4].freqEvents[0].value;
    expect(maxFreq).toBeCloseTo(880 * Math.pow(2, 5 / 12), 2);
    expect(maxFreq).toBeGreaterThan(midFreq);
    expect(fake.oscillators[5].freqEvents[0].value).toBeCloseTo(maxFreq * 2, 2);
  });

  it('schedules the 5-note warm major-7th arpeggio on playComplete and disposes cleanly', () => {
    const fake = createFakeAudioContext('running');
    const engine = createSoundEngine({ ctxFactory: () => fake.ctx });

    engine.playComplete();
    expect(fake.oscillators).toHaveLength(5);

    const freqs = fake.oscillators.map((osc) => osc.freqEvents[0].value);
    const times = fake.oscillators.map((osc) => osc.startedAt ?? -1);

    expect(freqs).toEqual([...COMPLETE_ARPEGGIO_HZ]);
    for (let i = 1; i < times.length; i += 1) {
      expect(times[i]).toBeGreaterThan(times[i - 1]);
    }

    engine.dispose();
    expect(fake.closeCalls).toBe(1);
    engine.playPlace();
    expect(fake.oscillators).toHaveLength(5);
  });
});
