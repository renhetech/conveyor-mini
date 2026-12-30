---
ticket: "04"
title: "Archival Drafting Canvas 2D Renderer & Dual Theme"
status: "done"
commit: "pending"
tests_passed: 53
tests_total: 53
typecheck: "pass"
build: "pass"
---

# Receipt: Ticket 04 — Archival Drafting Canvas 2D Renderer & Dual Theme

## Deliverables

- `src/render/themes.ts`: Full dual-theme palette (`archival` and `blueprint`) implementing every exact `DESIGN.md` color token plus finely tuned bevel, brass, steel-deck, ruler, obstacle, dial, ghost, and confetti tones, plus `getThemePalette`, `getItemColorHex`, `getItemShadeHex`, and `getItemHighlightHex`.
- `src/render/textures.ts`: Pure local procedural `160×160` seamless deterministic cotton-paper / cyanotype grain tile generator (speckle + wrapped organic fiber strokes), cached per theme with zero external assets.
- `src/render/icons.ts`: Hand-authored crisp inline SVG icon library (`viewBox="0 0 24 24"`, zero external assets):
  - `getToolIconSvg(tool: ToolKind | 'erase' | 'rotate')`
  - `getItemGlyphSvg(item: ItemDef, theme?: ThemeName)`
  - `getUiIconSvg(name: UiIconName)` (19 HUD control icons)
- `src/render/renderer.ts`:
  - Pure geometry helpers `computeLayout` and `screenToGrid` (Node-safe, zero DOM dependency).
  - High-DPI (`devicePixelRatio`) `createRenderer(canvas)` implementing full **Dieter Rams / Braun × Swiss horology** aesthetic:
    - Full-bleed paper/cyanotype background, cached procedural grain tile, radial vignette, and corner architectural registration crosshairs.
    - Recessed drafting worktable well with inner top-left shadow, 8px outer bezel, 4 symmetrically anchored slotted brass corner screws, and crisp `18px` coordinate rulers (`A B C...` / `1 2 3...`, tabular monospace).
    - Optional blueprint hint overlay (`showHint && solution`) with dashed drafting tracks and directional chevrons.
    - Layer 1: Seamless connected conveyor belts with quadratic Bezier corner curves, anodized rails, rubber body, and animated rolling slats synced to `alpha` (frozen when paused).
    - Layer 2: Precision contact-shadowed machines (`spawner` with rotating spoked gear & next-item badge, `splitter` with swinging brass diverter vane & enamel filter chip, `cutter` with sweeping toothed steel saw blade, `painter` with glazed ceramic reservoir & meniscus highlight, `assembler` with dual brass intake horns & recoiling octagonal press ring + occupancy pips, octagonal `hub` with SVG-grade circular progress arc + quadrant ticks + target glyph + tabular readout, recessed `trash` turbine well, hatched bolted brass `obstacle`, and recessed `bridge` underpass troughs).
    - Layer 3: Three-layer enamel/ceramic `SimItem` rendering (`disc`, `square`, `cut_disc`, `assembled` with inlaid square core & brass rivet), smooth `alpha` interpolation with curved corner pathing, properly depth-layered under/over bridges.
    - Layer 4: Arched steel-blue bridge overpass deck with girder rails, rivets, brass abutment caps, and cast shadow over underpass items.
    - Layer 5: Selection corner reticle brackets & translucent valid/invalid ghost placement preview.
    - Layer 6: Theme-harmonized juice effects (`delivered` brass sparks + ripple + floating `+1`, `rejected` vermilion halo + shudder, `cut` steel glints, `painted` 3-drop micro-splatter, `assembled` brass ring flash, `trashed` inward swirl fade, `place`/`rotate`/`delete` elastic pop + compass ripple, `level_complete` 28 low-saturation paper confetti / brass slivers).
- `src/render/helpers.test.ts`: 10 unit tests covering desktop/mobile/tiny `computeLayout`, `screenToGrid` boundaries, exact `DESIGN.md` theme tokens and distinct shade/highlight colors, and valid SVG output for all tools, item variants, and UI icons.

## Verification

- `npm test` (`vitest run`): **6 test files passed, 53/53 tests passed** in `150ms`.
  - `src/render/helpers.test.ts`: 10 passed
  - `src/sim/engine.test.ts`: 20 passed
  - `src/sim/levels.test.ts`: 10 passed
  - `src/sim/blueprint.test.ts`: 5 passed
  - `src/audio/sound.test.ts`: 7 passed
  - `src/sim/smoke.test.ts`: 1 passed
- `npm run typecheck` (`tsc --noEmit`): **0 errors**.
- `npm run build` (`vite build`): **built cleanly in 16ms** (`dist/index.html 0.42 kB`, `dist/assets/index-DR0M7G0Y.js 0.79 kB`).
