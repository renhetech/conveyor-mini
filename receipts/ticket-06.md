---
ticket_id: "06"
status: ok
title: Drafting Instrument HUD, Input Controller & Persistence
---

## Summary

Implemented the frosted Dieter Rams / Braun drafting-instrument HUD, ergonomic pointer/touch/keyboard controller, drafting-slip modals, and versioned `localStorage` persistence for Conveyor Mini (`发条工坊`):

- **`src/app/storage.ts`** — Versioned `conveyor-mini:v1:*` persistence (`theme`, `muted`, `lastLevelId`, `completedLevels`, `layouts`) with strict runtime JSON/schema validation, `StorageLike` injection for pure Node testing, and graceful fallback when storage is unavailable or throws. Tracks `bestTicks` and `bestMachines` per completed level independently.
- **`src/app/storage.test.ts`** — 6 Vitest tests covering versioned keys, round-trip persistence, corrupted JSON/invalid payload handling, missing/throwing storage fallbacks, best-record tracking, and independent per-level layout persistence/clearing.
- **`src/app/styles.css`** — Full-viewport `100dvh × 100vw` shell with dual `DESIGN.md` themes (`html[data-theme="archival"]` & `html[data-theme="blueprint"]`), zero CDN fonts, `tabular-nums` monospaced readouts, hairline `1px` frosted drafting-instrument bars (`backdrop-filter: blur(12px)`), contextual sub-tray with glazed enamel color swatches, responsive mobile layout tuned for `390×844` (2-row compact top bar + horizontally scrollable dock), ultra-quiet caption ribbon, drafting-slip modals with L-shaped corner registration marks, and rotated circular brass `已交付` seal stamp card.
- **`src/app/controller.ts`** — Connects `createRenderer`, `createSoundEngine`, `storage`, and `stepSimulation`:
  - Auto-starts running at `1×` (`4 ticks/s`), switchable to `2×` (`8 ticks/s`), pause/play, single-step.
  - Dynamic `safePadding` measured from real top bar, bottom dock, and caption bounding rects via `ResizeObserver` so the board centers cleanly on both `1440×900` desktop and `390×844` mobile.
  - Smart drag-to-paint belt chains that auto-orient each previous belt toward the drag step, tap-existing-belt to rotate CW, right-click / `erase` drag to delete, click-existing `painter` to cycle enamel color, click-existing `splitter` to cycle balanced/filter modes, contextual sub-tray for `painter` / `splitter` / sandbox `spawner`.
  - 50-snapshot undo/redo stack (one snapshot per stroke), auto-save on every edit, undoable reset, keyboard shortcuts (`Space`, `R`, `.`, `H`, `E`/`Backspace`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`/`Y`, `1–9`, `Esc`), and drafting-slip modals for Level Select, Blueprint Exchange (`CM1.`), and Level Complete Stamp Card.
- **`src/main.ts` & `src/vite-env.d.ts`** — Bootstraps `mountGame(app)` and loads `src/app/styles.css` with Vite client type declarations for strict TypeScript 7.

## Verification

Command: `npm test && npm run typecheck && npm run build` (exit code `0`)

```text
> conveyor-mini@0.1.0 test
> vitest run

 RUN  v5.1.2 /Users/jwj/dev/anti/conveyor-mini

 ✓ src/sim/smoke.test.ts (1 test) 1ms
 ✓ src/audio/sound.test.ts (7 tests) 5ms
 ✓ src/sim/blueprint.test.ts (5 tests) 3ms
 ✓ src/app/storage.test.ts (6 tests) 3ms
 ✓ src/sim/engine.test.ts (20 tests) 14ms
 ✓ src/sim/levels.test.ts (10 tests) 14ms
 ✓ src/render/helpers.test.ts (10 tests) 5ms

 Test Files  7 passed (7)
      Tests  59 passed (59)
   Start at  16:33:50
   Duration  112ms (import 34%, tests 31%, transform 22%, worker 12%)

> conveyor-mini@0.1.0 typecheck
> tsc --noEmit

> conveyor-mini@0.1.0 build
> vite build

vite v8.4.6 building client environment for production...
✓ 15 modules transformed.
rendering chunks (1)...
computing gzip size...
dist/index.html                   0.50 kB │ gzip:  0.34 kB
dist/assets/index-BJWJrT3D.css   24.80 kB │ gzip:  5.53 kB
dist/assets/index-CZtSqSy_.js   110.95 kB │ gzip: 33.89 kB

✓ built in 247ms
```
