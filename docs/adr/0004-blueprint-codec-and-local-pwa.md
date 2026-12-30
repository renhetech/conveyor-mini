# ADR 0004：本地存档、蓝图短码与离线 PWA 边界

## Decision
- 进度与各关当前布局自动保存至 `localStorage`（按关卡 ID 分键保存，版本号隔离防旧 schema 冲突）。
- 蓝图采用 `CM1.<base64url(json)>` 纯客户端短码导出/导入，导入前执行严格边界与固定地形冲突校验。
- 提供标准 `manifest.webmanifest`、程序生成的本地 SVG 图标与安全缓存的 Service Worker（`dist/` 离线可开），本次交付仅限本地构建与浏览器实机验收，不推送远程或部署公网。
