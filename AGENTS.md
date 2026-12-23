# 项目工程经验（像素大冒险）

## 移动端 H5 游戏架构
- 纯静态 HTML5 Canvas + 原生 JS，零依赖零构建；逻辑分辨率 `480x272`、瓦片 `16x16`，CSS 按视口等比缩放并保持 `image-rendering: pixelated`。
- 固定步长 60fps 累加器循环，物理与输入在同一帧步进；`Input` 统一键盘与 Pointer Events 多点触控，按钮 pointerId 计数避免多指冲突。
- PWA（manifest + Service Worker）离线缓存需要 HTTPS 或 localhost；局域网 `http://` 下不能安装为离线 App。公开部署用原创角色与像素素材（不复制任天堂精灵/Logo/音乐），保留经典玩法机制。

## 碰撞与状态机踩坑
- 改变角色碰撞盒（`setBig`）必须逐像素检测天花板净空，空间不足时拒绝变大并保留道具，否则角色会嵌入实心瓦片卡死。
- 碰撞引擎在调用 `onLand` / `onHead` 回调**之前**把 `vy` 清零，回调才能覆盖速度（弹簧反弹）；若清零在回调之后，反弹速度会被静默覆盖为 0。
- 放在地面通道行的实心机关（如弹簧）会变成挡路的墙；弹性机关应做成非实心瓦片 + 脚底跨越检测触发。
- 钥匙门若是实心瓦片，带钥匙撞门会先被 X 轴碰撞弹回，AABB 开门判定永远不触发；需在 `onWall` 回调里开门。
- 水域区域底部要有实心池底，否则玩家会沉出关卡；高台/隐藏奖励房平台不可压在主路水管上方，否则堵死起跳弧线。
- 手机触屏手感：主路坑宽不超过 4 格、水管高度不超过 3 格，跳跃保留土狼时间与跳跃缓冲。

## 手感与「即时爽感」设计
- 开局 1 秒必给金币引导；高频小奖励（金币连收升调、每 10 枚额外加分）、连踩连击倍增与升调音效、屏幕震动、命中停顿、飘字、闪光、进度条和 25%/50%/75% 里程碑提示，构成碎片时间即玩的正反馈循环。
- 手感参数（重力、跳跃、速度上限、土狼时间、跳跃缓冲）集中放在 `js/entities.js` 顶部常量，关卡数据集中在 `js/levels.js` 的声明式 builder；后续迁移到 Cocos Creator 3.8 / Godot 4 时可直接复用这些参数与数据化关卡思路。

## 竖屏强制横屏显示
- 网页无法旋转手机硬件（iOS 禁止 `screen.orientation.lock`，安卓需全屏+用户手势）；可靠做法是在 `@media (orientation: portrait) and (pointer: coarse)` 下对 `#app` 设 `width:100dvh; height:100dvw; left/top:50%; transform:translate(-50%,-50%) rotate(90deg)`，让竖屏进入也显示横屏画面。
- CSS 旋转后 `getBoundingClientRect()` 返回旋转外接框，画布缩放必须用 `offsetWidth/offsetHeight`；同时在用户手势里 best-effort 调用 `screen.orientation.lock('landscape')`，失败则由 CSS 兜底。

## 部署
- 本 Demo 已推送到 `https://github.com/zzh-xhz/pixel-adventure-demo` 并启用 GitHub Pages，公网 HTTPS 地址为 `https://zzh-xhz.github.io/pixel-adventure-demo/`（手机点开即玩、可添加到主屏幕离线玩）。
- 使用 `git credential` 的 osxkeychain 凭据推送；改完代码后 `git add -A && git commit && git push` 即可更新 Pages。

## 无浏览器回归验证方法
- 用 Node `vm` 加载各模块，注入 `localStorage` / `AudioContext` / 2D ctx 代理，可在没有浏览器二进制的环境跑完整逻辑与渲染冒烟测试。
- 关卡可达性用「参数搜索机器人」验证：扫描跳跃保持帧数、坑洞预判距离、高墙预判距离的组合，确认每关存在可行通关节奏；比单条固定启发式更可靠（避免误判为关卡不可达）。
- 每次改动存档结构都要测旧版本迁移、脏数据清洗和导出/导入码往返；`sw.js`、`manifest.json` 与图标变更需同步校验 HTTP 200。
