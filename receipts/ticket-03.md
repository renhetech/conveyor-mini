# Receipt: Ticket 03 — Six Progressive Levels, Solvability Proof & Blueprint Codec

## Deliverables

- `src/sim/levels.ts`: 6 handcrafted progressive levels (`lv1`–`lv6`), `SANDBOX_LEVEL` (`sandbox`), `ALL_LEVELS`, and `getLevelById(id)`. Every campaign level includes Chinese title/subtitle/hint, fixed obstacles framing the intended solution, progressive `unlockedTools`, orders, and a verified `solution: MachinePlacement[]`.
- `src/sim/blueprint.ts`: `BLUEPRINT_PREFIX` (`CM1.`), `encodeBlueprint(levelId, placements)`, and `decodeBlueprint(code, level)` using pure JS UTF-8 ↔ Base64URL helpers with zero DOM/Web globals. Strictly validates prefix, Base64URL syntax, JSON schema (`{ v: 1, l, p }`), integer bounds, and machine/dir/mode/color/shape/pattern enums; skips cells colliding with locked fixed machines while reporting `skipped`, and strips `locked` on decode.
- `src/sim/levels.test.ts`: Validates uniqueness, bounds, non-overlapping fixed/solution cells, progressive tool unlocks, event triggers (`cut`, `painted`, `assembled`), and solvability of all 6 official solutions within 200 ticks with `rejected === 0`.
- `src/sim/blueprint.test.ts`: Validates round-trip encoding/decoding, whitespace trimming, Unicode `levelId`, locked-cell collision skipping, invalid prefix/base64/JSON/schema rejection, and bounds/enum validation without uncaught throws.

## Level Solvability Proof (Exact Completion Ticks)

| Level | Title | Grid | Unlocked Tools | Solution Machines | Completion Tick | Rejected | Delivered | Mechanic Events |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `lv1` | 初启传动 | `9×6` | `belt` | 6 | `17` | `0` | `disc:ivory × 6` | — |
| `lv2` | 分切工序 | `10×6` | `belt, cutter` | 7 | `18` | `0` | `cut_disc:teal × 6` | `cut: 8` |
| `lv3` | 色釉分流 | `10×7` | `belt, splitter, cutter, painter, trash` | 19 | `29` | `0` | `cut_disc:cobalt × 5`, `disc:vermilion × 5` | `cut: 7`, `painted: 12` |
| `lv4` | 立体立交 | `10×7` | `belt, splitter, bridge, cutter, painter, trash` | 10 | `15` | `0` | `cut_disc:brass × 5`, `square:teal × 5` | `cut: 6` |
| `lv5` | 双芯合压 | `11×7` | `belt, splitter, bridge, cutter, painter, assembler, trash` | 9 | `16` | `0` | `assembled:teal:disc:brass × 5` | `assembled: 7` |
| `lv6` | 发条总装 | `12×8` | `belt, splitter, bridge, cutter, painter, assembler, trash` | 24 | `29` | `0` | `assembled:ivory:cut_disc:vermilion × 4`, `cut_disc:teal × 4` | `cut: 11`, `painted: 6`, `assembled: 4` |
| `sandbox` | 自由工坊 | `14×9` | all 9 tools (incl. `spawner`, `hub`) | — | — | — | — | freeform |

## Verification

- `npx vitest run src/sim/engine.test.ts src/sim/levels.test.ts src/sim/blueprint.test.ts`: **3 passed (35/35 tests)** in `107ms`.
  - `src/sim/engine.test.ts`: 20 passed
  - `src/sim/blueprint.test.ts`: 5 passed
  - `src/sim/levels.test.ts`: 10 passed
- `npm run typecheck` (`tsc --noEmit`): **0 errors**.
- `npm run build` (`vite build`): **built cleanly in 17ms**.
- Pure TS constraint check: no `window`, `document`, `canvas`, `AudioContext`, `localStorage`, `btoa`, or `atob` references in `src/sim/levels.ts` or `src/sim/blueprint.ts`.
- Git staging/commit intentionally skipped per coordinator instructions (parallel ticket running in `src/audio/*`).
