# 发条工坊 · Conveyor Mini

一款融合**策略解谜乐趣**与**博朗工业制图 × 瑞士精密钟表美学**的零后端传送带自动化拼装 Web / PWA 小游戏。

A zero-backend, offline-capable conveyor-belt automation puzzle mini-app crafted with **Braun industrial drafting × Swiss horology** aesthetics.

- **在线试玩 / Live Demo**：https://renhetech.github.io/conveyor-mini/
- **开源协议 / License**：MIT

## 特色亮点 / Highlights

- **双主题实体材质**：默认浅色 **典藏绘图纸（`archival`）** 与深色 **普鲁士蓝图（`blueprint`）**，程序生成棉纸纤维噪点、18px 精密坐标标尺、四角一字黄铜螺丝与左上 45° 暖光源柔和接触投影。
- **零外部资源依赖**：零 CDN 字体、零外部图片、零外部音频；全套图标为内联精密 SVG，音效由 Web Audio API 实时合成。
- **确定性离散仿真内核（`src/sim/`）**：与 DOM 完全解耦，支持真实背压堵带、连续传送链同步推进、`1× / 2×` 倍速、单步执行、撤回/重做与 6 关官方参考解 tick 级可解性证明。
- **6 个渐进关卡 + 自由沙盒**：涵盖 `传送带`、`分流/筛选器`、`跨线桥`、`切割台`、`染色台`、`2进1出组装台`、`回收口` 七类核心机器，支持 `CM1.` 蓝图短码导入/导出、`localStorage` 自动存档与中文蓝图提示覆盖层。
- **双端适配 & 离线 PWA**：桌面鼠键与手机触控（`390×844` 零裁切工具栏）双适配，生产构建总计仅约 **39 KB gzipped**。

## 快捷操作 / Controls

| 操作 | 桌面端 | 移动端 |
| --- | --- | --- |
| 铺设 / 自动转弯传送带 | 左键点击 / 拖拽 | 点按 / 拖拽 |
| 切换染色 / 分流配置 | 选中同工具点击已放机器 / 底部子托盘 | 点按 / 底部子托盘 |
| 旋转方向 | `R` 或底部 `旋转` | 底部 `旋转` |
| 拆除组件 | 右键 / `E` / `拆除` | 底部 `拆除` |
| 播放 / 暂停 | `Space` | 顶部播放按钮 |
| 单步推进 | `.` | 顶部单步按钮 |
| 撤回 / 重做 | `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` | 顶部撤回/重做按钮 |
| 参考蓝图提示 | `H` | 顶部灯泡按钮 |

## 本地运行 / Local Development

```bash
npm install
npm test          # 运行确定性仿真、关卡可解性、蓝图、音效与存档测试
npm run typecheck # TypeScript 严格检查
npm run build     # 生产构建（输出至 dist/）
npm run dev       # 启动本地开发服务器
```

## 工程文档 / Docs

- [DESIGN.md](./DESIGN.md) — 双主题色彩 Token、光影与仪器栏规范
- [GLOSSARY.md](./GLOSSARY.md) — 领域术语表
- [docs/adr/](./docs/adr/) — 架构决策记录
- [receipts/](./receipts/) — 完整流水线执行回执（`grill → to-spec → to-tickets → implement → code-review → retro`）
