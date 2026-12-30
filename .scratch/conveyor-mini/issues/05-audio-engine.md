# Ticket 05: Procedural Web Audio Clockwork Sound Engine

- **Blocked by**: 02
- **Scope**: `src/audio/sound.ts`, `src/audio/sound.test.ts`

## Acceptance Criteria
1. Zero external audio files — 100% synthesized via Web Audio API oscillators and filtered noise buffers.
2. Sounds: place click, rotate ratchet tick, delete puff, process pulse (throttled >= 140ms so busy factories stay pleasant), hub delivery chime (pitch gently ascends with progress), rejection double thud, level-complete warm major-7th arpeggio (`C5-E5-G5-B5-C6`).
3. Safely handles browsers without `AudioContext`, suspended autoplay state (unlocks on first user gesture), and mute toggling.
4. Unit test verifies throttling, mute state, and safe no-op in Node environment.
5. `npm test`, `npm run typecheck`, `npm run build` pass; write `receipts/ticket-05.md` and commit.
