# Conveyor Mini — 发条工坊 (`AGENTS.md`)

本仓是完全独立的 Web / PWA 小程序仓库，位于 `/Users/jwj/dev/anti/conveyor-mini/`。
**严禁读写 `/Users/jwj/dev/anti/Main 通讯计划/` 及其任何子项目文件。**

## 必读规范

- 领域术语：[GLOSSARY.md](./GLOSSARY.md)
- 美学与工艺规范：[DESIGN.md](./DESIGN.md)（所有渲染与 UI 票据必读）
- 架构决策：[docs/adr/](./docs/adr/)
- 规格书：[.scratch/conveyor-mini/spec.md](./.scratch/conveyor-mini/spec.md)
- 任务票：[.scratch/conveyor-mini/issues/](./.scratch/conveyor-mini/issues/)

## 工程硬约束

1. **纯 TS 确定性仿真内核（`src/sim/`）**：不得引用 `window`、`document`、`canvas`、`AudioContext` 或 `localStorage`；相同网格 + 相同 tick 序列必须产生 100% 一致的状态输出。
2. **TDD 优先**：所有 `src/sim/` 行为先写失败的 Vitest 单测，再实现最小通过代码；6 个内置关卡必须均有自动化测试验证官方参考解在有限 tick 内通关。
3. **无外部资源依赖**：零 CDN 字体、零外部图片、零外部音频；纸纹、机械纹理、PWA 图标与音效全部本地程序化生成或静态内置。
4. **美学红线**：严格遵守 `DESIGN.md` 的暖光源（左上 45°）、双主题（典藏绘图纸 / 普鲁士蓝图）、等宽表格数字（`tabular-nums`）与极细悬浮制图仪器 HUD；严禁廉价霓虹发光、大面积卡片遮挡画布或未经对齐的随意间距。
5. **每次验证命令**：
   - `npm test`（Vitest 全量通过）
   - `npm run typecheck`（`tsc --noEmit` 零错误）
   - `npm run build`（Vite 生产构建零错误）
6. **单票交付**：每张 Ticket 在独立干净上下文中完成，写回执到 `receipts/ticket-<id>.md`，并做一次清晰提交。
