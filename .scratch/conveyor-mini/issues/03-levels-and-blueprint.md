# Ticket 03: Six Progressive Levels, Solvability Proof & Blueprint Codec

- **Blocked by**: 02
- **Scope**: `src/sim/levels.ts`, `src/sim/blueprint.ts`, `src/sim/levels.test.ts`, `src/sim/blueprint.test.ts`

## Acceptance Criteria
1. 6 handcrafted progressive levels (`lv1`–`lv6`) plus `sandbox` mode, each with concise Chinese title, subtitle, objective hint text, fixed terrain/obstacles, spawners, hubs, unlocked tools, and an official `solution` placement array.
2. Level difficulty arc:
   - `lv1` 初启传动（传送带直连与弯道）
   - `lv2` 分切工序（切割台）
   - `lv3` 色釉分流（分流器 + 染色台 + 切割台）
   - `lv4` 立体立交（跨线桥解决十字交叉）
   - `lv5` 双芯合压（组装台双进料合成复合徽章）
   - `lv6` 发条总装（筛选 + 跨线 + 切割 + 染色 + 组装综合终局）
3. Automated Vitest test runs every single level's `solution` through `stepSimulation` and proves `state.completed === true` and `state.rejected === 0` within a bounded tick budget!
4. `blueprint.ts`: `encodeBlueprint` / `decodeBlueprint` using `CM1.<base64url>` with strict schema validation, bounds checking, and locked-cell collision filtering (never throws uncaught on garbage input).
5. `npm test`, `npm run typecheck`, `npm run build` pass; write `receipts/ticket-03.md` and commit.
