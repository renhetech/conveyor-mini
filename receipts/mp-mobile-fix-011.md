# Receipt: `mp-mobile-fix-011`

## Summary

Fixed all real-phone mobile sizing, clipping, and touch-coordinate bugs in the native WeChat Mini Program (`miniprogram/pages/index/*` and `src/render/renderer.ts`):

1. **Eliminated WeChat `style: "v2"` `<button>` default `width: 184px` bloat**:
   - Replaced all 20 `<button>` tags in `miniprogram/pages/index/index.wxml` with `<view hover-class="btn-pressed" hover-stay-time="60" role="button" ...>`, preserving all `bindtap`, `data-*`, `class`, and `aria-label` attributes.
   - Ensured every `<view>` control uses flex centering (`display: flex; align-items: center; justify-content: center;`, with `.level-row` left-aligned for list readability) and zero `inset:` shorthand (`top/right/bottom/left: 0` on `.modal-veil`).

2. **Explicit pixel canvas dimensions, `onResize()`, and `canvas.height` sync**:
   - `src/render/renderer.ts`: `resize()` now also checks `|| canvas.height !== Math.round(h * nextDpr)` so height-only resizes cleanly re-allocate the backing store.
   - `miniprogram/pages/index/index.wxml` & `index.wxss`: bound explicit `style="width: {{winW}}px; height: {{winH}}px;"` on both `.app` and `<canvas type="2d" id="board">` (replaced fragile `100vw`/`100vh` CSS rules with `100%` fallback).
   - `miniprogram/pages/index/index.js`: implemented `onResize(res)` to re-measure viewport (`windowWidth`, `windowHeight`, `pixelRatio`, `safeArea`, `getMenuButtonBoundingClientRect()`), update responsive flags/paddings, call `this._renderer.setViewport(w, h, dpr)`, re-render, and re-measure HUD rects.
   - Captured `rect` (`left`, `top`) via `wx.createSelectorQuery().select('#board').fields({ node: true, size: true, rect: true })` and updated `cellFromTouch()` to subtract `this._canvasLeft`/`this._canvasTop` when falling back to `clientX`/`clientY`.

3. **Dynamic real HUD height measurement**:
   - Added `measureHudInsets()` + `scheduleHudMeasure()` using `wx.createSelectorQuery().in(this)` on `#board`, `.hud-top`, and `.hud-bottom`.
   - Triggered after `initCanvas()`, on `onResize()`, and via `wx.nextTick` whenever `levelId`, `showSubTray`, or `orderBadges.length` changes, keeping `estimateSafePadding()` as the pre-measurement fallback.

4. **Refined 2-row Top HUD + unclipped Bottom Dock + wrapping Hint Bar**:
   - **Row 1 (`.hud-row-brand`)**: stays strictly left of the WeChat native capsule (`padding-right: {{capsuleRightPad}}px`); applies `.is-compact` when `capsuleAvailW < 230` to collapse `.brand-title` and leave only the dial emblem beside the level switcher pill.
   - **Row 2 (`.hud-bar`)**: single slim frosted drafting capsule combining compact `22px` order chips on the left and 8 crisp `26px–28px` control buttons (`flex-shrink: 0`) on the right. Wraps gracefully on ultra-narrow (`< 360px`) viewports via `.is-ultra-narrow`.
   - **Quiet tick counter + wrapping hint text**: moved `T{{tickDisplay}}` into the hint bar prefix (`T00 · ...`) and removed `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;` from `.hint-text` (`line-height: 1.35; max-width: 94vw`).
   - **Bottom dock (`.dock-shell`)**: responsive breakpoint classes (`dock-xs` `35px/1px` for `<=368px`, `dock-sm` `36px/1px` for `369–385px`, `dock-md` `38px/2px` for `386–410px`, `dock-md-lg` `40px/2px` for `411–424px`, `dock-lg` `41px/3px` for `>424px`) so all 9 buttons fit edge-to-edge on one row with zero slicing across `360px–430px+`.
   - **Modals**: clean `<view>` cards (`max-width: 340px`) with balanced `flex: 1` actions.

5. **Regression test (`src/mp/miniprogram-layout.test.ts`)**:
   - Asserts zero `<button>` tags and explicit `winW`/`winH` pixel bindings in `index.wxml`.
   - Asserts `.hint-text` omits `text-overflow: ellipsis` and `white-space: nowrap`, and `index.wxss` avoids `inset:`.
   - Verifies `computeLayout()` + `screenToGrid()` across `360×740`, `375×667`, `390×844`, and `430×932` × all 7 levels (`lv1`–`lv6` + `sandbox`): `cellSize >= 20`, board strictly inside safe viewport bounds, and center cell round-trip accuracy.

## Verification

Command:
```sh
npm test && npm run typecheck && npm run build && npm run build:mp && node --check miniprogram/pages/index/index.js && node --check miniprogram/app.js
```

Output:
- `vitest run`: **8 passed (8)**, **92 passed (92)** (including 31 tests in `src/mp/miniprogram-layout.test.ts`)
- `tsc --noEmit`: **0 errors**
- `vite build`: **passed** (`dist/index.html 0.94 kB`, `dist/assets/index-BrcPn2qR.css 25.56 kB`, `dist/assets/index-nzawe4Xu.js 113.72 kB`)
- `build:mp`: **`miniprogram/utils/core.js (73.44 KB / 75198 bytes)`**
- `node --check miniprogram/pages/index/index.js && node --check miniprogram/app.js`: **exit 0**

## Files Changed

- `src/render/renderer.ts`
- `miniprogram/pages/index/index.wxml`
- `miniprogram/pages/index/index.wxss`
- `miniprogram/pages/index/index.js`
- `miniprogram/utils/core.js` (rebuilt via `npm run build:mp`)
- `src/mp/miniprogram-layout.test.ts` (new)
- `receipts/mp-mobile-fix-011.md` (new)
