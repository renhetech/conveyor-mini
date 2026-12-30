# Ticket 04: Archival Drafting Canvas 2D Renderer & Dual Theme

- **Blocked by**: 02, 03
- **Scope**: `src/render/themes.ts`, `src/render/textures.ts`, `src/render/icons.ts`, `src/render/renderer.ts`, `src/render/helpers.test.ts`

## Acceptance Criteria
1. Strictly implements `DESIGN.md` **Braun industrial drafting × Swiss horology** aesthetic:
   - Light theme `archival` (warm cream paper `#F3EDE2`, procedural cotton paper noise, subtle vignette)
   - Dark theme `blueprint` (Prussian cyanotype `#0F1D2C`, crisp technical grid `#26435F`, warm brass accents)
2. 18px precision drafting rulers (`A B C...` / `1 2 3...`), recessed worktable frame, uniform 45° top-left warm key-light contact shadows.
3. Smooth continuous curved belt rendering connecting neighboring belts seamlessly (bezier corner rails + animated rolling slats synced to tick alpha).
4. Distinct, lovingly crafted vector artwork for all 7 machines (including animated rotating brass gears on spawners, moving cutter blade, ceramic paint pot & nozzle drops, dual-horn assembler press ring, octagonal hub with sharp circular progress arc + target glyph + tabular counts, rotating trash turbine) plus bolted brass obstacle fixtures.
5. Three-layer enamel/ceramic item rendering (`disc`, `square`, `cut_disc`, `assembled` with inlaid core & brass rivet), smooth 60fps tick-alpha interpolation.
6. Juice effects: placement spring scale + brass ripple, hub delivery particle bursts & counter bounce, rejection vermilion flash pulse, translucent placement ghost preview + hint blueprint overlay toggle, celebration confetti burst on level completion.
7. Crisp inline SVG icon set in `src/render/icons.ts` for all tools, shapes, and HUD controls (zero external assets).
8. `npm test`, `npm run typecheck`, `npm run build` pass; write `receipts/ticket-04.md` and commit.
