# Code Review & Visual QA Polish Receipt

- **Scope**: `/Users/jwj/dev/anti/conveyor-mini/`
- **Verification**: `npm test` (7 files, 61 passed), `npm run typecheck` (clean), `npm run build` (clean, 45ms)
- **Commit Message**: `fix(qa): resolve review warnings and elevate mobile and drafting polish`

## A. Code Review Fixes (7/7 Warnings Resolved)

1. **Multi-touch drag guard** (`src/app/controller.ts` `onPointerDown`)
   - Added `if (pointerActive) return;` immediately after the modal guard so a secondary pointer/finger cannot overwrite `activePointerId`, `strokeSnapshot`, or orphan `persistCurrentLayout()`.
2. **Undo/Redo modal guard** (`src/app/controller.ts` `onKeyDown`)
   - Moved `if (modal !== 'none') return;` directly after the `Escape` handler and before `Ctrl/Cmd+Z` / `Ctrl/Cmd+Y`, ensuring only `Escape` closes modals and background history cannot mutate behind an open dialog.
3. **Rejection badge pop animation** (`src/app/controller.ts` `updateOrderPill`, `src/app/styles.css`)
   - Wrapped order chips in `.order-chips` (`display: contents`) and reused a persistent `rejectBadgeEl` so valid deliveries update chips in place without recreating `.reject-badge`.
   - Tracked `lastRejectedCount` (synced in `loadLevel` and reset in `resetLevel` / sandbox) and moved `subtle-pop` animation to `.reject-badge.is-pop`, restarting it only when `simState.rejected` strictly increases.
4. **Same-tick hub animations** (`src/render/renderer.ts` `cellAnims`)
   - Keyed `cellAnims` by `${x},${y}:${kind}` via `animKey()` so simultaneous `accept` bounce and `reject` shudder events on the same `hub` in the same tick play concurrently instead of overwriting each other.
   - Updated `getAnimProgress()` to look up by `(x, y, kind)` directly (falling back to scanning `${x},${y}:` prefix when `kind` is omitted).
5. **Blueprint `unlockedTools` validation & storage `locked` stripping**
   - `src/sim/blueprint.ts` (`decodeBlueprint`): Added `toolKindForPlacement()` mapping `belt`, `splitter`, `bridge`, `trash`, `spawner`, `hub`, and `processor` modes (`cutter`, `painter`, `assembler`). Always skips `obstacle` (counted in `skipped`), and when `!level.isSandbox` skips placements whose required tool is missing or not in `level.unlockedTools`.
   - `src/app/storage.ts` (`parsePlacement`): Stopped copying `locked` from persisted storage so tampered `localStorage` entries can never introduce unremovable player machines.
   - Added unit tests in `src/sim/blueprint.test.ts` (and updated the round-trip test using `spawner` to target `sandbox`) and `src/app/storage.test.ts`.
6. **Fast-drag belt orthogonal interpolation & obstacle guard** (`src/app/controller.ts` `onPointerMove`)
   - Replaced single-step placement with an orthogonal cell-by-cell loop from `lastCell` to target `cell`, eliminating gaps on fast drags.
   - Guarded previous-belt auto-reorientation so belts never turn into locked `obstacle` or `spawner` tiles (allowing reorientation into `hub`, `trash`, empty cells, and unlocked machines).
   - Removed the now-unused `stepDirBetween` helper.
7. **Theme-aware placement ripple colors** (`src/render/renderer.ts` `triggerPlacementFeedback`)
   - Replaced hardcoded `'#C84B31'` / `'#B8842E'` with `getThemePalette(activeTheme).accentVermilion` and `accentBrass`.

## B. Visual QA Polish (1440×900 & 390×844)

1. **Mobile `390×844` top bar row ordering** (`src/app/styles.css`)
   - Fixed inherited desktop `order` rules inside `@media (max-width: 760px)` by explicitly ordering Row 1 (`.brand-group: order 1`, `.controls-primary: order 2`) and Row 2 (`.order-pill: order 1`, `.controls-secondary: order 2`).
2. **Mobile `390×844` bottom tool dock layout & clipping** (`src/app/controller.ts`, `src/app/styles.css`)
   - Split `.tool-dock` into `.tool-dock-scroll` (unlocked machines) + `.dock-divider` + `.tool-dock-pinned` (`旋转` + `拆除`).
   - Tuned mobile sizing (`min-width: 38px`, `height: 46px`, `padding: 4px 2px 3px`, `gap: 2px`, `font-size: 9px`, `letter-spacing: 0`) so all 9 buttons on Level 06 fit on a single unclipped bar on `390×844`, with a subtle right-edge fade mask (`.has-overflow-right`) automatically toggled only when scrolling is needed (e.g. `sandbox`).
3. **`旋转` badge vs `拆除` (`E`) clarity** (`src/app/controller.ts`)
   - Changed the `旋转` corner badge from `${DIR_ARROWS[activeDir]} ${activeDir}` to pure directional arrows (`→`, `↓`, `←`, `↑`) in brass so it no longer collides visually with `拆除`'s `E` hotkey badge.
4. **Long hint text wrapping** (`src/app/styles.css`)
   - Updated `.caption-ribbon` to `max-width: min(760px, 92vw)`, `white-space: normal`, `text-align: center`, `line-height: 1.4`, and `border-radius: 12px` so Level 6's full hint reads cleanly without ellipsis truncation.
5. **Hint overlay Chinese technical stamps** (`src/render/renderer.ts`)
   - Replaced ASCII hint glyphs `Y`, `C`, `P`, `A` with crisp Chinese drafting glyphs `分`, `切`, `染`, `装` and updated the hint glyph font stack for crisp CJK rendering.
6. **Multi-order Hub micro-label & modal layering** (`src/render/renderer.ts`, `src/app/styles.css`)
   - Added a `合计` micro-label beneath the combined total on multi-order hubs (`activeOrders.length > 1`) and adjusted vertical spacing so the glyph, total, and micro-label sit balanced inside the dial arc.
   - Elevated `.modal-backdrop` to `z-index: 100` with slightly stronger `--scrim`, `blur(8px)`, and frosted `blur(16px)` on `.drafting-slip`.
7. **CSS variable cleanup & unused field note** (`src/app/styles.css`)
   - Fixed undefined `--teal-ink` fallback in `.level-stamp` to `var(--accent-teal)`.
   - Left `HubMachine.lastStatus` intact as it is written in `src/sim/engine.ts` (avoided unnecessary simulation-type churn).

## Files Modified

- `src/app/controller.ts`
- `src/app/styles.css`
- `src/app/storage.ts`
- `src/app/storage.test.ts`
- `src/sim/blueprint.ts`
- `src/sim/blueprint.test.ts`
- `src/render/renderer.ts`
- `receipts/code-review.md`
