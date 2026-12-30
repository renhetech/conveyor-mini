---
ticket_id: "02"
status: ok
title: Deterministic Simulation Kernel (7 Machines + Backpressure)
---

## Summary

Implemented the pure TypeScript, zero-DOM deterministic simulation kernel for Conveyor Mini (`src/sim/types.ts`, `src/sim/engine.ts`) with TDD unit tests (`src/sim/engine.test.ts`):

- **Direction & item helpers**: `dirVec`, `rotateCW`, `rotateCCW`, `oppositeDir`, `axisOf`, `cloneItemDef`, `itemKey`, `matchesOrder`, `isLevelComplete`.
- **Immutable grid & placement helpers**: `createSimState`, `cloneSimState`, `inBounds`, `getMachineAt`, `placeMachine`, `removeMachine`, `rotateMachine`, `configureMachine`, `serializeMachine`, `getEditablePlacements`, `applyPlacements`.
  - Locked level fixtures (`spawner`, `hub`, `obstacle`, etc.) are protected against edits, removals, rotations, and reconfiguration.
- **Deterministic tick engine (`stepSimulation`)**:
  - Snapshots `fromX`, `fromY`, `travelDir`, and `prevPositions` by unique item `id` before movement so Canvas rendering can interpolate smoothly at 60fps.
  - Advances full conveyor chains simultaneously in unison while guaranteeing each item moves at most 1 cell per tick.
  - Relaxes single-target movers (`belt`, `bridge`, `processor.output`, `spawner.pendingItem`) to quiescence before splitter dispatch passes so splitters always observe true downstream availability without false spillovers.
  - Supports all machine types: `spawner` (`pattern[]`, `interval`, non-dropping `pendingItem` buffer), `belt` (tracks `entryDir` for curved corners), `splitter` (balanced `[left, straight, right]` round-robin + strict filter mode preventing leakage when straight is blocked), `bridge` (isolated `primary` / `secondary` orthogonal lanes preserving entry direction), `processor` (`cutter`, `painter`, `assembler` with back base port + left/right core ports), `hub` (multi-order tally + wrong-item / surplus rejection without deadlocking), `trash`, and `obstacle`.
  - Emits typed `SimEvent[]`: `spawned`, `moved`, `cut`, `painted`, `assembled`, `delivered`, `rejected`, `trashed`, `level_complete`.

## Verification

Command: `npm test && npm run typecheck && npm run build` (exit code `0`)

```text
> conveyor-mini@0.1.0 test
> vitest run

 RUN  v5.1.2 /Users/jwj/dev/anti/conveyor-mini

 ✓ src/sim/smoke.test.ts (1 test) 1ms
 ✓ src/sim/engine.test.ts (20 tests) 10ms

 Test Files  2 passed (2)
      Tests  21 passed (21)
   Start at  16:25:47
   Duration  96ms (transform 54%, tests 21%, import 19%, worker 6%)

> conveyor-mini@0.1.0 typecheck
> tsc --noEmit

> conveyor-mini@0.1.0 build
> vite build

vite v8.4.6 building client environment for production...
✓ 4 modules transformed.
dist/index.html                0.42 kB │ gzip: 0.30 kB
dist/assets/index-DR0M7G0Y.js  0.79 kB │ gzip: 0.48 kB

✓ built in 17ms
```
