# ADR 0001：完全独立仓库与 Vanilla TypeScript 技术栈

## Decision
- 项目置于 `/Users/jwj/dev/anti/conveyor-mini/`，拥有独立 Git 仓库，**不**嵌套在 `Main 通讯计划` 中，也不复用其 `relay_watcher.py` 或 `BOARD.md`。
- 使用 **Vanilla TypeScript + Vite + Canvas 2D + Vitest**，零 UI 框架依赖。

## Rationale
- `Main 通讯计划` 正并发执行 `T-003`（`renhe-im`），物理隔离可保证零状态冲突与零文件污染。
- 纯 TS + Canvas 2D 启动快、产物体积小、渲染精确可控，极适合精密制图美学与 60fps 平滑插值。
- 仿真内核完全独立于 DOM，可用 Vitest 毫秒级运行确定性回归与关卡可解性测试。
