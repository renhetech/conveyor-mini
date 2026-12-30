---
ticket_id: "07"
status: ok
title: PWA Manifest, Offline Icon & Service Worker
---

## Summary

Added full standalone PWA metadata, a zero-dependency Braun × Swiss horology vector icon, and a safe network-first offline Service Worker for Conveyor Mini (`发条工坊`):

- **`public/icon.svg`** — Square `512×512` precision geometric SVG icon crafted with zero external references: warm archival cream rounded square (`#F3EDE2`), Prussian blue inner drafting rings (`#0F1D2C`) with 60-tick Swiss horology bezel and 12 o'clock vermilion index, 4-spoke 12-tooth brushed brass clockwork gear (`#B8842E`), diagonally crossing curved graphite conveyor ribbon (`#3A3F45` with `#C7BEB0` anodized aluminum rails and `#697078` roller stripes), and centered teal/vermilion glazed enamel disc jewel with a brass center rivet.
- **`public/manifest.webmanifest`** — Valid standalone web app manifest (`name`: `"发条工坊 · Conveyor Mini"`, `short_name`: `"发条工坊"`, `start_url`: `"./"`, `scope`: `"./"`, `display`: `"standalone"`, `background_color`: `"#F3EDE2"`, `theme_color`: `"#F3EDE2"`, referencing `./icon.svg` with `sizes: "any"`, `type: "image/svg+xml"`, `purpose: "any maskable"`).
- **`public/sw.js`** — Safe network-first with cache-fallback Service Worker (`conveyor-mini-v1`) that precaches the app shell (`./`, `./index.html`, `./manifest.webmanifest`, `./icon.svg`), dynamically caches same-origin `GET` asset responses (`response.ok && response.type === 'basic'`), skips non-GET / non-HTTP(S) / cross-origin / Vite dev HMR requests, cleans up stale cache versions on `activate`, and falls back to cached shell on offline navigation.
- **`index.html`** — Linked `manifest.webmanifest`, SVG favicon (`icon.svg`), `apple-touch-icon`, `apple-mobile-web-app-capable`, `mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, and `apple-mobile-web-app-title`.
- **`src/main.ts`** — Registered `./sw.js` with `scope: './'` on window `load` exclusively when `import.meta.env.PROD && 'serviceWorker' in navigator`, preventing stale Service Worker caching during Vite dev HMR.

## Verification

Command: `npm test && npm run typecheck && npm run build` (exit code `0`)

```text
> conveyor-mini@0.1.0 test
> vitest run

 RUN  v5.1.2 /Users/jwj/dev/anti/conveyor-mini

 ✓ src/audio/sound.test.ts (7 tests) 4ms
 ✓ src/app/storage.test.ts (6 tests) 7ms
 ✓ src/sim/smoke.test.ts (1 test) 2ms
 ✓ src/sim/engine.test.ts (20 tests) 12ms
 ✓ src/sim/levels.test.ts (10 tests) 15ms
 ✓ src/sim/blueprint.test.ts (5 tests) 4ms
 ✓ src/render/helpers.test.ts (10 tests) 4ms

 Test Files  7 passed (7)
      Tests  59 passed (59)
   Start at  16:35:04
   Duration  110ms (import 34%, tests 31%, transform 24%, worker 12%)

> conveyor-mini@0.1.0 typecheck
> tsc --noEmit

> conveyor-mini@0.1.0 build
> vite build

vite v8.4.6 building client environment for production...
✓ 15 modules transformed.
rendering chunks (1)...
computing gzip size...
dist/index.html                   0.94 kB │ gzip:  0.45 kB
dist/assets/index-BJWJrT3D.css   24.80 kB │ gzip:  5.53 kB
dist/assets/index-BNc_AS9y.js   111.64 kB │ gzip: 34.05 kB

✓ built in 33ms
```

Asset verification (`dist/`):

```text
dist/
  assets/
  icon.svg               10684 bytes
  index.html               943 bytes
  manifest.webmanifest     531 bytes
  sw.js                   2017 bytes

node --check dist/sw.js  -> exit 0
MANIFEST_OK: 发条工坊 · Conveyor Mini | standalone | #F3EDE2 | ./icon.svg | any maskable
ICON_OK: 10674 bytes, zero external refs
HTML_LINKS_OK: true
SVG_XML_OK: {http://www.w3.org/2000/svg}svg {'viewBox': '0 0 512 512', 'width': '512', 'height': '512', 'role': 'img', 'aria-label': '发条工坊 Conveyor Mini'}
```
