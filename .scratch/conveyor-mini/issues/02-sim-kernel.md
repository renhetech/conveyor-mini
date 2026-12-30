# Ticket 02: Deterministic Simulation Kernel (7 Machines + Backpressure)

- **Blocked by**: 01
- **Scope**: `src/sim/types.ts`, `src/sim/engine.ts`, `src/sim/engine.test.ts`

## Acceptance Criteria
1. Zero DOM/browser imports anywhere in `src/sim/`.
2. Pure deterministic tick stepping (`stepSimulation`) implementing all 7 machine types: `spawner` (supports `pattern[]` & `interval`), `belt`, `splitter` (balanced round-robin + optional filter mode), `bridge` (two isolated orthogonal lanes preserving entry direction), `processor` (`cutter`, `painter`, `assembler`), `hub` (multi-order tally + wrong-item rejection counter), `trash`.
3. True backpressure: full downstream blocks upstream without overwriting or losing items.
4. Emits typed `SimEvent[]` (`spawned`, `moved`, `cut`, `painted`, `assembled`, `delivered`, `rejected`, `trashed`, `level_complete`) + `prevPositions` / per-item unique `id` so the renderer can interpolate smoothly at 60fps.
5. Item matching helper `itemKey(item)` and `matchesOrder(item, order)` working across shapes, colors, `baseShape`, and `accentColor`.
6. Comprehensive TDD unit tests covering every machine, edge case, backpressure jam, bridge orthogonality, assembler dual-port wait, hub rejection, and determinism.
7. `npm test`, `npm run typecheck`, `npm run build` pass; write `receipts/ticket-02.md` and commit.
