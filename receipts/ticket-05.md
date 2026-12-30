---
ticket_id: "05"
status: ok
title: Procedural Web Audio Clockwork Sound Engine
---

## Summary

Implemented the zero-asset procedural Web Audio API sound engine for Conveyor Mini (`src/audio/sound.ts`) and its unit test suite (`src/audio/sound.test.ts`):

- **Zero external audio files**: all sounds are synthesized via Web Audio API oscillators, gain envelopes, biquad bandpass filters, and a cached deterministic white-noise buffer.
- **Public API**: `createSoundEngine({ muted?, ctxFactory?, now? })` returning `{ isMuted, setMuted, unlock, playPlace, playRotate, playDelete, playProcess, playDeliver, playReject, playComplete, dispose }`, plus `COMPLETE_ARPEGGIO_HZ` and structural `AudioContextLike` interfaces.
- **DESIGN.md Section 4 sound palette**:
  - `playPlace()`: brass/wood tap (`triangle` `420Hz -> 220Hz`, 35ms)
  - `playRotate()`: dry clockwork ratchet tick (bandpass-filtered noise burst at `2400Hz`, `Q=4.5`, 20ms)
  - `playDelete()`: soft low puff (`sine` `180Hz -> 90Hz`, 45ms)
  - `playProcess()`: subtle mechanical stamp pulse (`triangle` `240Hz -> 110Hz`, throttled to `>= 140ms`)
  - `playDeliver(progressRatio = 0)`: ceramic chime (`880Hz` fundamental + `2x` harmonic, ascending up to +5 semitones with `progressRatio ∈ [0, 1]`, throttled to `>= 60ms`)
  - `playReject()`: gentle dull double-thud (`190Hz` then `160Hz`)
  - `playComplete()`: warm major-7th arpeggio (`C5 - E5 - G5 - B5 - C6`: `523.25, 659.25, 783.99, 987.77, 1046.5`)
- **Runtime safety**: safe no-op in Node / environments without `AudioContext` or `webkitAudioContext`, lazy context creation, ignores scheduling while `suspended`, resumes on `unlock()` with autoplay rejections caught, respects `muted` gating and updates master gain immediately, and cleans up via `dispose()`.

## Verification

Command: `npx vitest run src/audio/sound.test.ts && npm run typecheck` (exit code `0`)

```text
 RUN  v5.1.2 /Users/jwj/dev/anti/conveyor-mini

 ✓ src/audio/sound.test.ts (7 tests) 4ms
   ✓ createSoundEngine (7)
     ✓ is a safe no-op in Node environments without AudioContext 1ms
     ✓ respects mute gating and toggles master gain 1ms
     ✓ handles suspended autoplay state and resumes on unlock() 0ms
     ✓ throttles playProcess to at least 140ms intervals 0ms
     ✓ synthesizes rotate ratchet noise burst, delete puff, and reject double-thud 0ms
     ✓ scales playDeliver pitch upward up to +5 semitones with progressRatio and throttles >= 60ms 0ms
     ✓ schedules the 5-note warm major-7th arpeggio on playComplete and disposes cleanly 0ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  16:27:00
   Duration  81ms (transform 61%, import 20%, tests 13%, worker 5%)


> conveyor-mini@0.1.0 typecheck
> tsc --noEmit
```

Note: `git add` / `git commit` were intentionally skipped so the coordinator can commit after parallel tickets finish.
