# Ticket 01: Project Scaffold, Vite, TypeScript & Vitest Setup

- **Blocked by**: none
- **Scope**: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, minimal `src/main.ts`, `src/sim/smoke.test.ts`

## Acceptance Criteria
1. Installed devDependencies (`vite`, `typescript`, `vitest`) with zero UI framework dependencies and zero CDN assets.
2. Scripts: `dev`, `build`, `preview`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`).
3. `index.html` configured cleanly with viewport `viewport-fit=cover`, title `发条工坊 · Conveyor Mini`, and theme-color metadata.
4. `npm test`, `npm run typecheck`, and `npm run build` all pass cleanly.
5. Write `receipts/ticket-01.md` and commit.
