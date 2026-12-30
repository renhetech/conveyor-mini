---
ticket_id: "01"
status: ok
title: Project Scaffold, Vite, TypeScript & Vitest Setup
---

## Summary

Initialized `conveyor-mini` project scaffold with zero UI frameworks and zero external/CDN assets:

- `package.json` (`name: "conveyor-mini"`, `private: true`, `type: "module"`, scripts: `dev`, `build`, `preview`, `typecheck`, `test`)
- `tsconfig.json` (`strict: true`, `target: "ES2022"`, `moduleResolution: "bundler"`, `noEmit: true`, `isolatedModules: true`)
- `vite.config.ts` (`build.target: "es2022"`, `test.environment: "node"`, `test.include: ["src/**/*.test.ts"]`)
- `index.html` (`lang="zh-CN"`, `viewport-fit=cover`, `theme-color="#F3EDE2"`, title `发条工坊 · Conveyor Mini`, `<div id="app"></div>`, `/src/main.ts`)
- `src/main.ts` (minimal root mount)
- `src/sim/smoke.test.ts` (Vitest non-DOM smoke test)

## Installed devDependencies

- `vite`: `8.4.6` (`^8.4.6`)
- `typescript`: `7.1.2` (`^7.1.2`)
- `vitest`: `5.1.2` (`^5.1.2`)

`npm install --save-dev vite typescript vitest`: `added 37 packages, and audited 38 packages in 59s`, `found 0 vulnerabilities`.

## Verification

Command: `npm test && npm run typecheck && npm run build` (exit code `0`)

```text
> conveyor-mini@0.1.0 test
> vitest run

 RUN  v5.1.2 /Users/jwj/dev/anti/conveyor-mini

 ✓ src/sim/smoke.test.ts (1 test) 1ms
   ✓ sim smoke (1)
     ✓ runs in a pure non-DOM environment 1ms

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  16:23:24
   Duration  72ms (transform 61%, import 23%, worker 10%, tests 7%)

> conveyor-mini@0.1.0 typecheck
> tsc --noEmit

> conveyor-mini@0.1.0 build
> vite build

vite v8.4.6 building client environment for production...
✓ 4 modules transformed.
rendering chunks (1)...
computing gzip size...
dist/index.html                0.42 kB │ gzip: 0.30 kB
dist/assets/index-DR0M7G0Y.js  0.79 kB │ gzip: 0.48 kB

✓ built in 19ms
```
