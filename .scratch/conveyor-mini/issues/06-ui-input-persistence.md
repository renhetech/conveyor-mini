# Ticket 06: Drafting Instrument HUD, Input Controller & Persistence

- **Blocked by**: 04, 05
- **Scope**: `src/app/storage.ts`, `src/app/controller.ts`, `src/app/styles.css`, `src/main.ts`, `src/app/storage.test.ts`

## Acceptance Criteria
1. Full-viewport `100dvh × 100vw` canvas (`overflow: hidden`) with ultra-slim frosted drafting-instrument HUD bars aligned strictly to `DESIGN.md` — NO big blocking sidebars or card soup.
2. Top bar: brand mark (`发条工坊`), level selector popover (showing completion badges), compact order progress pill (mini item icons + tabular `delivered/target` + rejection badge if `> 0`), playback controls (`play/pause`, `step`, `1×/2×`), utility buttons (`undo`, `redo`, `hint` blueprint overlay toggle, `blueprint` share modal, `theme` toggle, `mute` toggle, `reset`).
3. Bottom floating mechanical tool dock: unlocked machines with crisp SVG icons, contextual sub-config pill when `splitter` (balanced vs filter shape/color), `painter` (color chip picker), or `spawner` (sandbox mode) is selected, plus `rotate`, `erase` toggle.
4. Input ergonomics:
   - Desktop: left-click place/configure, drag to paint auto-turning belt chains (automatically orients each previous belt toward the drag step!), right-click erase, `R` rotate, `Space` pause/play, `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` / `Y` redo, `1–8` quick tool select, hover ghost preview.
   - Mobile (`390×844`): touch drag belt painting, clean 2-row compact top bar with zero clipping/wrapping chaos, horizontally scrollable tool dock with safe-area padding.
5. Clicking an existing `splitter` or `painter` (or using select/click) lets the user effortlessly cycle its filter/paint color right on the table!
6. Clean `localStorage` auto-save per level + unlocked progress + theme + mute preferences.
7. Elegant modal sheets styled as technical drafting slips for: Level Select, Blueprint Export/Import (`CM1.`), and Level Complete Stamp Card (ticks, machines placed, rejected count, Next Level / Keep Building).
8. `npm test`, `npm run typecheck`, `npm run build` pass; write `receipts/ticket-06.md` and commit.
