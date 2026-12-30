# Ticket 07: PWA Manifest, Offline Icon & Service Worker

- **Blocked by**: 06
- **Scope**: `public/manifest.webmanifest`, `public/icon.svg`, `public/sw.js`, `index.html`, `src/main.ts`

## Acceptance Criteria
1. Crisp locally crafted geometric SVG app icon (`public/icon.svg`, brass clockwork gear & curved belt on warm archival cream / Prussian blue motif, zero external assets).
2. Valid `public/manifest.webmanifest` referencing `icon.svg`, `display: "standalone"`, `name: "发条工坊 · Conveyor Mini"`, `theme_color` & `background_color` matching `#F3EDE2`.
3. Safe network-first/cache-fallback `public/sw.js` caching app shell assets (only registers in production build so Vite dev HMR is never stale).
4. `npm test`, `npm run typecheck`, `npm run build` pass and `dist/` contains manifest, icon, and sw. Write `receipts/ticket-07.md` and commit.
