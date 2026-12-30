# Spec: 发条工坊（Conveyor Mini）

## 1. 目标与边界

打造一款兼具**策略解谜乐趣**与**博朗工业制图 × 瑞士精密钟表美学**的零后端 Web / PWA 小程序，完全隔离在 `/Users/jwj/dev/anti/conveyor-mini/`。

### In-Scope
- 6 个手工设计的渐进订单关卡（初启传动 → 分切工序 → 色釉分流 → 立体立交 → 双芯合压 → 发条总装）+ 1 个自由沙盒模式。
- 7 种核心组件：`spawner`、`belt`、`splitter`（均衡分流 + 可切换筛选）、`bridge`（正交双层立交）、`processor`（`cutter` / `painter` / `assembler`）、`hub`（支持多目标订单与错品拒收）、`trash`。
- 纯 TS 确定性离散仿真内核（`src/sim/`），支持真实背压堵带、单步执行、`1×/2×` 倍速、撤回/重做、过关判定、统计数据与蓝图短码导入/导出（`CM1.`）。
- Canvas 2D 高帧率渲染，支持 **浅色·典藏绘图纸 (`archival`)** 与 **深色·普鲁士蓝图 (`blueprint`)** 双主题、程序化棉纸肌理、贝塞尔平滑转弯传送带、左上 45° 暖光源阴影、动画齿轮/切刀/合压环/进度弧与微粒子特效。
- Web Audio API 程序合成发条机械音效（落子、旋转、拆除、加工、收货升调、拒收、通关琶音），自带静音开关。
- 桌面（鼠标拖拽铺带、`R` 旋转、右键拆除、`Ctrl/Cmd+Z` 撤回、`Space` 播放/暂停）与手机端（触控拖拽铺带、工具栏旋转/拆除、自适应竖屏/横屏、safe-area）双适配。
- `localStorage` 按关卡自动存档 + 主题/静音偏好持久化 + PWA `manifest.webmanifest` + Service Worker 离线缓存。

### Out-of-Scope
- 任何后端 API、用户账号、排行榜、云同步。
- 外部 CDN 字体、图片或音频文件。
- 推送 GitHub 或部署公网服务器。
- 读写 `/Users/jwj/dev/anti/Main 通讯计划/` 及其任何子项目。

## 2. 架构与最高测试接缝

```
src/
  sim/               # 纯 TS 确定性内核（零 DOM/浏览器依赖，Vitest 主测层）
    types.ts         # Direction, Item, Machine, LevelDef, SimState, SimEvent
    engine.ts        # createSimState, stepSimulation, place/remove/rotate, blueprint helpers
    levels.ts        # 6 个关卡 + 沙盒定义 + 每关官方参考解（测试验证 100% 可解）
    blueprint.ts     # CM1.<base64url> 编解码与严格校验
  audio/
    sound.ts         # Web Audio 程序化发条音效引擎（含节流与静音）
  render/
    themes.ts        # archival / blueprint 色彩 Token（对齐 DESIGN.md）
    textures.ts      # 离屏 Canvas 棉纸肌理 / 暗角缓存
    icons.ts         # 7 种组件 + 操作图标的内联精密 SVG 字符串
    renderer.ts      # Canvas 2D 渲染器（标尺、机器、转角传送带、工件插值、幽灵预览、粒子、进度弧）
  app/
    storage.ts       # localStorage 版本化存档
    controller.ts    # 状态管理、RAF 循环、撤回/重做栈、键鼠+触控输入、HUD 绑定
    styles.css       # 极细悬浮制图仪器栏、双主题 CSS 变量、响应式布局
  main.ts            # 启动入口、SW 注册
```

## 3. 核心仿真语义

- **固定结算顺序（每个 `Tick`）**：
  1. 收集所有机器的待移动候选（按 `y, x` 确定性顺序）。
  2. `trash` 立即销毁接收到的工件并产生 `trashed` 事件。
  3. `hub` 校验工件是否匹配当前未完成订单（若同种订单已完成则视为非所需）：匹配则 `delivered[key]++` 产生 `delivered` 事件；不匹配则 `rejected++` 并产生 `rejected` 事件（吞掉错品防止永久死锁，详见 ADR 0002）。
  4. `processor`：
     - `cutter`：`disc` → `cut_disc`（保留颜色），非 `disc` 原样透传；输出槽为空时才能接新料并加工完成。
     - `painter`：任意工件 → 更新 `color` 为 `paintColor`；输出槽为空时可接新料。
     - `assembler`：双缓冲（`baseSlot` 接收来自反方向 `opposite(dir)` 的 `disc`/`cut_disc`；`coreSlot` 接收来自左右两侧任意一方的 `square`）；两者均备齐且 `outputSlot` 空时，合成为 `{ shape: 'assembled', color: base.color, baseShape: base.shape, accentColor: core.color }`。
  5. `splitter`：若配置筛选条件（`filterShape`/`filterColor`），匹配件优先走正前 `dir`，非匹配件优先走副口（右转优先，其次左转）；无筛选则按 `[左, 直, 右]` 可用端口轮询均衡分流；无可用下游则背压保持。
  6. `bridge`：`primary` 通道（水平/垂直由 `dir` 决定）与 `secondary` 通道（正交轴）相互独立，按进入方向原向穿出；目标格被占则背压保持。
  7. `belt`：向 `dir` 推进至相邻机器；若相邻为 `bridge`，进入对应轴向通道；若相邻为 `assembler`，只有匹配端口角色才允许进入。
  8. `spawner`：按 `interval` tick 节拍产出 `pattern[idx % pattern.length]` 并尝试推向 `dir`；下游满则暂存待发（不丢件）。
- **过关判定**：全部 `order.count > 0` 项满足 `delivered >= count`，置 `completed = true` 并触发 `level_complete` 事件。

## 4. 验收标准

1. `npm test` 全部通过（覆盖所有 7 种机器、背压堵带、跨线桥正交不混料、组装双槽等待、错品拒收、蓝图编解码边界、以及 **6 个关卡全部官方参考解在有限 tick 内通关**）。
2. `npm run typecheck` 与 `npm run build` 零错误。
3. 桌面 `1440×900` 与手机 `390×844` 在浅色（`archival`）与深色（`blueprint`）双主题下无文字重叠、无裁切、无横向滚动条、画布视觉层次精致且达到 `DESIGN.md` 的博朗制图 × 瑞士钟表标准。
4. `receipts/` 内含完整流水线回执（`00-grill.md`、`00-to-spec.md`、`00-to-tickets.md`、`ticket-01..07.md`、`code-review.md`、`retro.md`）。
