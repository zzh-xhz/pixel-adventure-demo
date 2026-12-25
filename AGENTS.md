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
- 手感参数（重力、跳跃、速度上限、土狼时间、跳跃缓冲、二段跳初速）集中放在 `js/entities.js` 顶部常量，关卡数据集中在 `js/levels.js` 的声明式 builder；后续迁移到 Cocos Creator 3.8 / Godot 4 时可直接复用这些参数与数据化关卡思路。
- 二段跳：首跳消耗 `jumpsUsed=1`，空中再按跳且 `jumpsUsed<2` 时给一次 `DOUBLE_JUMP_V` 起跳（实测 95px → 164px），落地重置；首跳/跳跃缓冲/土狼时间不受影响。
- 投掷分级：无道具形态扔「能量弹」（贴地平飞、可穿墙反弹、只打板栗仔与幽灵，冷却 26 帧）；火焰花形态扔「火球」（贴地滑行、撞墙散开、可破防全部敌人并伤 Boss，冷却 12 帧）。弹道必须在敌人身高区间内平飞，早期版本因重力下坠从敌人头顶飞过导致打不中。
- 形态链：小 → 大（蘑菇）→ 火力（火焰花）→ 无敌（星星），HUD 常驻显示当前形态；按钮文案在「扔 / 火」之间自动切换。

## 移动端手感与界面排版
- 触屏按键必须按**舞台缩放比例**算尺寸（JS 写 `--btn-dir/--btn-jump/--btn-small/--btn-gap/--btn-font/--btn-pad`，基于 `scale`），不要用 `vw`——竖屏旋转与不同机型下 `vw` 会让按键盖住画面；并在设置里提供小/标准/大三档。
- 右侧按键分两行：上方小号「扔/火」，下方「跑 + 跳」；左侧「◀ ▶」，全部贴底角且不与 HUD 重叠。
- 累积奖励要有明确落点：HUD 常驻「累计金币 / 再收 N 枚 +1 命」进度条，主菜单与过关面板显示累计金币、累计得分、最高连踩；每 20 枚本关金币 +500 分、每累计 100 枚 +1 命。

## 渲染层崩溃排查：必须做「严格 Canvas」压测
- 真实案例 1（用户报「二段跳直接卡死」）：特效圆环半径 `r = 10 - (12 - doubleJumpFx)` 在 `doubleJumpFx=1` 时等于 **-1**，`ctx.arc()` 对负半径抛 `IndexSizeError` → 渲染循环崩 → 画面定格。修法：半径 `Math.max(0, ...)` 且 `r>0` 才绘制。
- 真实案例 2：世界对象里的 `flagProgress` 在大改时**漏了初始化**，`undefined * 100 = NaN` 让终点旗杆的 `moveTo/lineTo` 全部拿到 NaN（浏览器会静默忽略，表现为旗杆不显示）。
- 回归方法：做一个**严格版 2D 上下文桩**——`arc` 半径必须非负且有限，其余绘制 API 参数必须是有限数，否则抛错；再对 12 关 × 3 种形态跑上万帧模拟（含二段跳/投掷/弹簧/Boss/水下），任何非法参数都会被当场抓住。本例一次抓到 2 个 bug，修复后 15120 帧 0 异常。
- 渲染异常在主循环里不能只静默 catch（画面会定格且无线索），要节流弹出错误信息；同时把关卡/特效里所有用于动画的计数器在构造函数中显式初始化。

## 线上健壮性：界面绝不能被一次异常打死
- 症状：手机上「界面啥都用不了」= 页面脚本在启动阶段抛异常，DOM 事件全部没绑上。真实成因是**缓存版本错配**：Service Worker 缓存了旧 `index.html`，浏览器却加载了新的 `js/main.js`，新脚本访问了旧页面里不存在的元素（`menu-total-info`）→ `Cannot set properties of null` → 整个 UI 瘫痪。
- 修复三层：① 所有 DOM 访问走 `setText/toggleClass/onClick` 助手，元素缺失就跳过，绝不抛错；② `boot()` 与每帧的 step/render 都包 try/catch，全局 `error` 事件弹 toast，单帧异常只跳帧、连续 5 帧自动暂停并提示；③ Service Worker 对 **HTML 走网络优先、静态资源走缓存优先**，从根上避免新旧 HTML/JS 混搭。
- 回归方法：用 DOM 桩测试「故意缺少某些元素」（模拟旧页面缓存）时 `main.js` 仍能启动成功。
- 兜底自救：游戏内检测「持续 8 秒无位移」时提示玩家点右上角暂停重玩；HUD 右侧文字需给暂停按钮让位，避免两者重叠导致玩家找不到暂停键。

## 关卡机关设计陷阱
- 任何放在「地面上一行」的实心瓦片都会变成挡路的墙：角色走在地面时身体与之重叠，X 轴碰撞会把角色推回，表现为「一蹦起来就卡住」。传送带必须画在地面行（第 15 行），而不是第 14 行。
- 隐藏砖从下方顶撞时会变成实心「已用砖」，若在角色头还贴着砖块时转换，角色会被封进实心瓦片；正确做法是先把角色顶回砖块下方（`y = (row+1)*T`、上升速度清零）再变砖，并在角色更新里加「嵌入实心瓦片即向下顶出」的安全网。
- 回归测试要专门扫描「角色 AABB 是否嵌入实心瓦片」和「持续按右键却 60 帧以上无位移」，这两项能直接抓出上面两类卡死。

## 关卡金币可达性验证
- 静态启发式（找最近站立面 + 跳高上限）会把「需要极限跳高或只能靠移动平台」的金币误判为可达；实际用「跳跃最高点 = 95px、极限余量不足 2px 即视为拿不到」。
- 最终采用动态探针：从附近站立面以真实物理模拟单跳/二段跳并逐帧检测角色 AABB 是否触达金币格，逐关逐币验证。
- 弧形金币统一下移 1~2 格留出余量；水域用多点采样判定入水，避免金币格替换水格后角色中途失去浮力。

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

## 双界切换：碰撞层抽象与几何教学
- 双界**不要做两张 grid**：`World` 构造会用 `forEachTile` 把敌人/旗杆/检查点从 grid 抠成实体，运行时又到处 `map.set` 改砖；两层独立矩阵会让实体反解与可变状态不同步。正确做法是单 grid + 平行 `layerGrid`（每格 `A/B/both`）+ `phaseTiles`（同一几何位 A/B 不同瓦片），只让 `TileMap.isSolid/isHazard/get` 按 `realm` 过滤，`moveAndCollide` 与所有调用点一行不改。
- 旧关卡默认 `both`：切界不改变任何实心判定，可通性回归直接复用既有参数搜索机器人，无需为旧关写新机器人。
- `render.js` 的 `tileCache[theme]` 按主题名分桶，双界新增 `phaseA/phaseB` 两个主题即自动获得独立离屏瓦片缓存；若复用同一主题名改调色板，缓存不会失效、会串色。
- `phase_eject` 是"救玩家"的机制：只要附近 72px（6px/帧 × 12 帧）内有空隙，切进实心块就会被推出并继续游戏。因此靠"切界时嵌入实心块"来强制"必须在跳跃最高点切界"是做不到的，几何必须靠"推出后仍无出路"或如实接受窗口偏宽；不要用放宽判定/锁帧作弊来收窄验收窗口。
- 固定步长桩的边沿检测：`pj = jump` 必须写在 `w.update(inp)` **之后**，否则 `pressed('jump')` 永远为 false，参数搜索会得出"关卡不可达"的假结论（本次曾据此误判 1-2 顶点窗口不存在）。
- 切界状态机要放在 `World.update` 开头、`hitStop` 递减之前；硬直期的切界输入不能用 80ms 缓冲过期，要单独标记存活到脱离硬直当帧消费，否则硬直 10 帧、缓冲 5 帧时输入会被吞掉。
- 新增 JS 模块必须同步 `index.html` 脚本顺序与 `sw.js` ASSETS 白名单，并同时升 `?v=` 与 `CACHE_NAME`；每加一个脚本都要跑一遍"完整顺序 + DOM 缺元素桩"启动测试。

## 角色解法耦合与压测口径
- 角色「解法」要挂在切界**成功**事件上（`phase.js` 的 `feedback`，含 eject 成功），回滚路径绝不派发，否则失败切换也能白拿能力；`CHARACTERS` 原有数值倍率可保留作为次要手感差异，不必删。
- 无冷却切界 +「每次成功切界返还一次空中跳 / 重置悬浮窗口」必然产生「切→跳→切→跳」无限滞空。必须用**每次离地预算制**：本次离地最多消费 N 次返还跳、最多 15 帧悬浮，落地才重置；在 `Player.update` 的 `onGround` 分支统一清空，不要改 `jumpsUsed/coyote/jumpBuffer` 语义，返还跳只作为 `jumpsUsed>=2` 之后的额外分支。
- 漏洞压测的判定必须**按落地次数归一**：`返还跳次数 ≤ 落地次数+1`、`悬浮帧 ≤ 15×(落地次数+1)`；用固定总阈值会因落地次数不同而误判。且 `status!=='playing'` 要立刻 break，否则死亡后的 `dying` 下坠帧会被算成「连续滞空」几百帧（本次实测假失败 252/304 帧，真实最长滞空只有 45/54 帧）。
- 测试场景也会制造假失败：把玩家放在砖块上方测悬浮，会在 15 帧窗口内落地并重置预算；测落地清空时若 input 仍持续按跳，会立刻触发首跳把 `jumpsUsed` 变 1。先清空输入边沿再断言。
- 存档 schema 升版本（v2→v3）时，`/tmp` 测试桩里硬编码的 `version===2`、`?v=7`、脚本数量断言会集体失败——这是**测试工具校准**，不是代码回归；同步更新期望值并保留 v1/v2 旧码导入与 36 星无损验证。
- 单 grid 架构下「两界同时生效」不需要写两遍：`map.set` 改的是两界共享的 grid 并清 `phaseTiles`，范围扫描用 `map.get` 一次即可。
- DOM 桩默认把 `addEventListener` 写成 noop，无法实测动态面板；要在桩里存回调并模拟 `btn-levels` 的 click，再检查 `level-grid` 子元素的 `className/textContent`。

## 关卡 JSON 外置与四章机制（v9）
- `levels.js` 降级为**只导出容器数组**，加载完成后用 `Levels.push.apply(Levels, defs)` 填充同一个数组引用；`main.js` 顶部 `const Levels = global.Levels` 是引用快照，绝不能替换成新数组，否则全局拿到空数组。
- `fetch` 12 个独立 JSON 后必须有就绪门禁：`Game.levelsReady` + `startLevel` 早退提示；`renderMenu` 对空 `Levels` 显示「加载中」，`renderLevels` 空数组直接返回，避免用旧数据开局。DOM 桩测试要等一次 `setTimeout 0` 让 `boot()` 的 `load().then` 先跑完，否则测试自己再 push 一遍会得到 24 关的**假失败**——这是测试工具校准，不是代码回归。
- `Phase.attach` 原先用 `phaseSegments.length` 判定是否启用切界；JSON 化后靠 `layerGrid` 的 `A/B` 归属声明双界几何的关卡没有教学段，会被静默关掉切界。启用条件必须同时看 `layerGrid` 是否存在 A/B 格。
- 三星改成三个独立目标后不能再 `save.stars[idx]=Math.max(old,stars)`：两次各得 2 星会永远停在 2。用 `starBits[12][3]` 位掩码做并集、`stars` 由位数派生；`migrate` 对没有 `starBits` 的 v6 档按「前 n 颗已达成」补全，36 星才一项不差。
- `world.timeLeft` 单位是**帧**，`parTimeSec` 是**秒**：`frames/6` 得十分之一秒，再 `/10` 得秒。v6 沿用的 `frames/10/10` 只有真实时间的 0.6 倍，拿它和 `parTimeSec` 比会让速通星白送。
- 「死亡回最近检查点且不清空进度」的最小改法是**不重建 World**：`World.respawnAt(cp)` 只重置玩家坐标/速度/跳跃预算/状态机；`Mechanics.onRespawn` 清空子弹、投掷物、粒子这些临时物，但保留已吃金币、星币、检查点、投掷平台、Boss 血量。`map` 上已打开的砖和机关状态自然保留。
- 新机制不要往 `World` 里堆字段：全部挂 `world.mech`，对外只留 `attach / update / draw / canDamageBoss / onRespawn / starCoinCount` 几个钩子。Boss 破绽判定要收口在 `damageBoss()` 一处，否则踩踏、火球、星星、滑壳四条伤害路径都要各写一遍。
- 「扔出的物件在另一界变可站立平台」复用 `world.platforms` 的单向平台结构即可：`range:0` 让 `updatePlatforms` 算出的偏移恒为 0（静止），`layer` 设为投掷时的**另一界**。用「上一帧见过、这一帧消失」追踪投掷物落点，只有 1 帧延迟且不用改碰撞层；记得设数量上限并从 `world.platforms` 里同步移除旧对象。
- 相位门直接写 `map.grid[r][c]` 与 `map.layerGrid[r][c]`，`attach` 时先缓存原瓦片与原归属，开门时还原；不要用 `map.set`，它会顺手删 `phaseTiles`。A 列与 B 列用不同周期（180/150 帧）+ 不同 offset 才能真正「相位不同步」。
- 新增 JS 模块必须同步 `index.html` 脚本顺序、`sw.js` ASSETS、`?v=` 与 `CACHE_NAME`；12 个关卡 JSON 也要加入 SW 预缓存，否则离线首次进入会卡在就绪门禁上。
- 难度曲线**不要拿界专属格数当难度分**：1-2 的顶点通道是 108 个 B 界墙格，会被误判成全章最难。用「敌人 + 危险格/2 + 移动平台×2 + 相位门×2 + Boss×5 + 机关实体 + 换相×2 + 界专属格/20」这类组合分更能反映体感。
- 自动驾驶可通性脚本的「进度」必须记**最大推进列**：死亡回检查点后玩家会退回起点，用最终位置会误报「只推进 5%」。固定策略机器人无法证明 12 关真人可通性，只能作为冒烟证据，交付时要如实写明。

## 每日挑战：确定性生成与主存档隔离（v10）
- 确定性生成链必须零浏览器随机源：`mulberry32(Number(YYYYMMDD))` + 房间库纯函数 `build(date, lib)`；静态检查直接搜 `Math.random` 字面量，连注释里都不要出现，否则证据不成立。关卡哈希要覆盖 `date/seed/roomIds/grid/layerGrid/phaseTiles` 全部内容，只哈希房间 id 会漏掉房间库内容变更。
- 「与主存档完全隔离」的最强做法是**根本不把 Game 传给 World**：构造一个 daily game adapter（`save` 是主存档的浅拷贝 + 独立 `lives/checkpoint`，`persist` 空实现，回调全部指向每日结算），`new Entities.World(def, adapter, null)`。`Phase`/`Mechanics`/`updatePowerups` 都经 `world.game` 取存档，于是 `lives++`、`persist()` 天然只落在 adapter 上；`Render.drawWorld` 的 `game` 参数要显式换成 adapter，否则 HUD 仍读主存档。
- 挑战码前缀要与主存档码 `PA1:` 明确区分（`DC1-`），加一位校验字符防串改；两套 `importCode` 互不识别。导入只追加到独立 `shared` 列表，绝不并入自己的 `records`，这样分享别人的成绩也不会顶掉今日最佳。
- 30–60 秒标定不能靠「拉长平地」：实测把房间从 100 列加到 110 列，机器人通关反而从 28.3s 变 25.1s（切界节奏被改变）。用「基础图案 + 尾部机关块」把障碍分布到整段，并按满跑速度 3.45 px/帧反推理论最小列数（30s ⇒ ≥388 列），最终 3×150=450 列；用连续 7 日确定性机器人标定 7/7 落在 34.7–58.3s。
- 终点旗杆的横向判定窗口只有 8px，高空二段跳能整段越过，撞右墙后永久卡死（实测 20261223 关卡 223 次切界、200s 不结算）。正确修法是把旗杆贴在最后一列，让 `TileMap.get` 的右边界实心格把玩家钳在窗口内；**不要**为此放宽引擎判定或加文字提示。段尾压低天花板只能挡住从下面起跳，挡不住从远处飞过来的弧线。
- daily def 要给 `Mechanics.attach` 一个关闭开关（`!def.daily`），并且 `render.js` 的 HUD 条件带 `world.mech.enabled`，否则每日关会显示无关的「★币 0/3」。
- 测试桩校准：新增 `levels/daily-rooms.json` 后，断言「levels 目录 .json 数为 12」会假失败，应按 `/^level-\d+\.json$/` 过滤；`BUILD` 断言随 `?v=` 同步更新。这些是工具期望值变化，不是代码回归。

## 深渊试炼：局面快照与增益流派（v11）
- 跨会话「局面恢复」不要序列化整张地图：12 房 2640 列的 `grid` 有 4.5 万格。正确做法是**按种子确定性重建 def**，快照只存「玩家字段 + world 标量 + `grid` 相对 `def.grid` 的 mutations + 实体数组 + `phaseTiles` + 界/切界状态 + 局内增益/房间进度」，恢复时 `new World(built.def, adapter, null)` 再灌回。快照必须校验 `built.hash === snap.hash`，房间库一变就拒绝旧局面并清快照，否则会把玩家恢复到另一套几何里。
- `visibilitychange` 的 hidden 分支原来只有 `releaseAll()+persist()`（写主存档），局面只活在内存 `Game.world` 里；进程被回收即丢失。自动暂停要同时做三件事：落快照到独立 store、`Game.state='paused'`、暂停面板按钮改「继续试炼」；`pagehide` 也要单独落一次快照。三选一面板打开时同样要落快照，并在恢复时 `pendingChoices` 非空即重新弹面板。
- 增益不要改引擎判定：把 `coyote=7`、`jumpsUsed<2`、`maxSpeed`、`-7.15*c.jump` 这些硬编码常量**字段化**为 `this.coyoteBonusFrames||7`、`this.jumpLimit||2`、`this.speedScale||1`、`this.jumpScale||1`，非深渊时字段 undefined、行为逐字节不变（每日 7/7 标定与主关回归可直接验证）。逐帧增益钩子放 `World.update` 末尾，能读到本帧碰撞后的 `p.onGround` 真实值，用「离地/落地边沿」实现土狼时间、悬浮、落地冲击波。
- 「切界无敌 + 切界碎砖」用 `world.phase.switches` 的**变化沿**挂钩，不用改 `phase.js`；碎砖复用 `Role.shatter(world, pl, radius)` 加一个可选半径参数（默认仍是 v8 的 1 格）。返还空中跳与悬浮同样按「每次离地预算」发放，避免无冷却切界造成无限跳。
- **范围类增益会自我连锁放大**：`顶砖范围 +1` 若把 `onPlayerHead` 新产生的 `bumps` 当作下一帧的新事件再传播，bumps 数组指数增长，实测 Node 4GB 堆 OOM。修法是固定本帧初始快照，传播产生的新 bump 当帧就标为已见，并用「当前仍存活的 key」裁剪 seen 集合。凡是「扫描可变数组并调用会往该数组 push 的 API」都要做这个保护。
- 12 房 × 220 列 = 2640 列，按满跑 3.45 px/帧反推 ≈ 12243 帧 ≈ 204s，实测确定性机器人完整通关 199.3–219.1s，落在 3–5 分钟。房间图案**必须复用已验证的每日图案再填平加长段的深坑**：自造密集机关会让固定策略机器人在坑沿反复死亡，切界次数从 7 次涨到 180 次、500s 不结算；这不是游戏不可通，但会让标定失去意义。
- 标定口径要写清楚：死亡从最近检查点复活并固定小体型（排除 `respawnAt` 的 `setBig` 形态差异）得 6/7 通关 199.3–219.1s；严格按游戏行为（复活后大体型）只有 3/7 通关 205.1–205.2s。两种口径都落在 3–5 分钟，但**固定策略机器人无法证明真人可通性**，交付时要如实写为「没做到的部分」。
- 主存档隔离要测「磁盘逐字节」：深渊全流程前后比对 `pixel-adventure-save-v1` 与 `pixel-adventure-daily-v1` 的字符串；`save.js` 与 `daily.js` 一行不改就是最强证据。星尘逐房落袋（`awardRoom` 直接写独立 store），死亡 `settle` 只清 `run.buffs` 和快照、绝不减星尘，因此进程被回收也不丢已赚收益。
- 测试桩校准（非代码回归）：`BUILD` 断言随 `?v=11` 更新；DOM 桩的 `addEventListener` 要记录回调才能派发 `visibilitychange`/`pagehide`；`World` 拿到的 adapter 回调会清空 `Game.world`，长时间推进的测试桩要覆盖 `onPlayerDead` 或给机器人加坑沿跳跃，否则 `Game.world.update` 会中途读到 null。

## 局外成长、房间 BFS 与本地埋点（v12）
- 「后续新增内容只改 JSON」的落地方式是把**内容契约**放进校验器而不是把条目写进逻辑：`meta.js::validateContent` 校验六个内容组 + `dailyGoals` 恰好 3 + 天赋必须带 `maxLevel/kind`，`room-gen.js::validateTags` 校验 `difficulty/mechanic/length/entry/exit` 与行列长度。新增皮肤/天赋/房间只需追加 JSON 条目；专项测试用「逻辑源码里不出现任何内容 id」来证明这条边界没被破坏。
- 跨模式的元状态必须**独立账本 + 显示字段分离**：`pixel-adventure-meta-v1` 是唯一星尘货币，daily/abyss 结算把 `gain` 汇入 `Meta.addStardust`，各自 store 仍保留 `stardust/records` 供面板展示。别把两个旧账本改成只读汇总再按池扣减，那样清除数据会连带丢掉模式成绩。
- 「天赋不改变数值平衡」的最硬证据是**同输入双态逐字段比对**：全解锁皮肤/主题色/天赋后跑 240 帧，比较 `player.x/y/vx/vy/jumpsUsed/speedScale/jumpLimit/jumpScale` 与 `world.score/coins`，并比对 `CHARACTERS`、`Config.TUNING` 与同日期关卡哈希。皮肤只在 `render.js::drawCharacter` 覆盖色板（`Object.assign` 到局部 `pal`），主题色用 `themeOf()` 局部覆盖；`getTileCanvas` 的缓存键必须带 `activeThemeId()`，否则换主题后离屏 tile 缓存会串色。
- 拼接后可达性 BFS 的节点是 `(col,row,realm)`，**可站立格**定义为「本格非实心/非危险且下一格实心」，两界各建一张按列分桶的索引。连边用 `jumpEnvelope()` 按 `Player.update` 同参数（`-7.15` 起跳、`GRAVITY*0.62` 按住跳、`-6.15` 二段、`3.45` 满跑、`MAX_FALL 7.2`）模拟出 `maxUpCols=11 / maxDxCols=18` 的位移上界，再叠加行走与原地/落点切界。切界必须校验目标界同样可站立，否则 BFS 会给出玩家根本落不下的假通路。
- BFS 失败重生成不能破坏「同日期同输入一致」：`attemptSeed(seed, attempt)` 的 **attempt 0 必须返回原种子**，后续用 `seed ^ imul(attempt+1, 0x9E3779B1)` 派生；换的是房间组合，日期种子与关卡哈希口径不变。实测 v10 每日 7/7、v11 深渊 7/7 哈希与标定全部不变，BFS 一次通过。
- BFS 验收必须带**负对照**：只跑 100 次随机生成看「失败率 0」无法排除校验恒真；把 `def.grid` 的 15/16 行全挖空后 `RoomGen.reachable` 应返回 `出生点不可站立`。另需检查 `nodes/visited` 与终点旗杆，才算「无死图」证据完整。
- 房间解锁要真正改变房间池才有意义：`Meta.roomLib(lib, minRooms)` 按 `roomPool` 标签规则过滤，并把 `roomUnlocks` 里的 id 作为**门禁**（未解锁不进池）。`minRooms` 是安全阀——深渊库必须保 12 房，过滤后不足就返回原库，否则 `validateLib` 直接抛错。`dailyLib()` 在 `renderDaily` 与 `startDaily` 用同一个过滤结果，面板显示的哈希才会与实际开局一致。
- 埋点事件的采集点选在**变化沿**而非每帧：`Telemetry.observe(world)` 比较 `phase.switches`，死亡坐标取 `status==='dying'` 的首帧（死亡动画会把玩家往下抛 75 帧，之后取坐标热区会整体偏移），连踩取 `maxCombo` 增量。事件写内存缓冲，满 `telemetryFlushEvents=40` 或暂停/切后台/结算时 `flush()`，避免 60fps 主循环里写 localStorage。
- 「清除本地数据」要显式列出被清的 4 个独立 key 并保留 `Save.KEY`，清除前后比对**主存档磁盘字符串逐字节**与 `Save.load().data` 逐字段。若从暂停中的每日/深渊进入设置再清除，`leaveDaily/leaveAbyss` 会置空 `Game.world`，必须把 `Game.prevState` 改成 `menu`，否则返回按钮会停在无 World 的暂停态。
- 测试桩校准（非代码回归）：DOM 桩的 `localStorage` 要补 `removeItem`，否则 `clearLocalData` 的 try/catch 会静默吞掉移除动作、隔离测试假通过；`BUILD`/`CACHE_NAME`/脚本数断言随 `?v=12`、`pixel-adventure-v13`、18 个脚本更新。v8 时代直接加载 `levels.js` 的 `pa_phase_accept`/`pa_role_test`/`pa_role_ui` 自 v9 关卡 JSON 化后就是空数组，属已知陈旧桩，不计入本轮回归。

## 打磨：暗中动态难度、无障碍与低配兜底（v13）
- 「玩家侧完全无感知」的动态难度要单独建**会话态模块**，不写存档、不进埋点、不出现任何 UI 文案：连败序列按关卡 id 存放，`setLevel(id)` 换关才清零（同关 `startLevel` 重开必须保留连败，否则 `btn-restart` 永远凑不满 3 次），`onClear()` 把该关永久标记为基础值；重载页面时由 `initFromSave(save)` 按 `stars/starBits` 复原「已通关」集合。专项测试要断言难度模块源码里不出现 `document/toast/addPopup/localStorage/Telemetry`。
- 手感与机关的运行时覆盖不要改 `TUNING` 常量：`World` 构造时取一次 `Difficulty.snapshot()` 存成 `world.coyoteFrames/world.periodScale`，`Player.update` 读 `world.coyoteFrames`，`mechanics.js` 每次算周期时读 `world.periodScale`，炮台/食人花/Boss 定时器在重置时读 `this.periodScale`。这样死亡后只需 `syncDifficulty()` 改两个字段，不重建 World 也能立即生效（检查点复活本来就不重建 World）。每日/深渊入口要 `setLevel(null)` 让两种模式始终拿基准值，关卡哈希与 v10/v11 标定才不变。
- ms 级参数落在 60fps 固定步长上必须**帧量化且不得超上限**：7 帧=116.7ms 是基准，+15ms/次但上限 160ms；用 `Math.round(ms/FRAME_MS)` 并 `Math.min(Math.floor(160/FRAME_MS)=9, ...)`，否则 `Math.ceil(116.7/16.67)=8` 会让基准值凭空多 1 帧。上限处实际为 9 帧=150ms ≤160ms，交付要写清量化口径。
- 「机关触发间隔」的白盒证据比读常量更强：3-2 的 A 列相位门在 `(52,12)`、`offsetA=0`，基础周期 180 帧，取 `world.frame=190` 时基础已开门（非 `S`）、`periodScale=1.3` 时仍关闭（`S`）。这能证明缩放真的进入了机关行为，而不只是字段变了。
- 无障碍与降级开关要有**单一读取点**（`Accessibility.get(save)`），手动 `lowFx` 与自动 `perf.low` 合并成 `fxLow()` 再赋给 `world.lowFx`；`render.js` 只认 `world.lowFx/world.accColorBlind`。字号缩放用 `calc(clamp(...) * var(--ui-font-scale, 1))` 乘在每条 `font-size` 上，比 `transform: scale()` 安全（不撑破布局），触屏按键标签的 `--btn-font` 也要同步乘。
- 「色盲高对比」必须**降级时仍保留纹理/边框**：`drawRealmMark` 在 `world.lowFx && !world.accColorBlind` 才跳过；高对比时强制画 A 界横线 / B 界斜线与加粗边框。降低闪光不能只关闪白，还要把 3 帧 `difference` 全屏反色与屏震幅度一起乘系数（反色用 `ctx.globalAlpha` 即可部分混合）。
- 低配瓶颈往往是**遍历量而不是绘制量**：`map.forEachTile` 每帧扫全图 150×17 格，收窄到 `c0=floor(cam/T)-1 .. c1=ceil((cam+E.WIDTH)/T)+1` 后，40× CPU 节流下仍未降级的帧率就能稳在 50fps 以上；这属于「不改变可观察输出的重构」，因为 `drawTile/drawGhostTile` 本来就按屏幕坐标裁切。非激活层再改成**离屏缓存轮廓位图**（`ghostCache[A/B|hi/lo]`），逐格只做一次 `drawImage`，不再 `save/restore/strokeRect`。
- 浏览器帧率基准要用 `Emulation.setCPUThrottlingRate` + `Runtime.evaluate(awaitPromise)` 跑真实 `requestAnimationFrame` 采样，并**先预热 120 帧**：冷启动/JIT 未预热时能差出 20fps（实测 39.6 → 预热后 52–58）。后台标签页的 rAF 会被挂起导致 CDP 120s 超时，测量前必须把标签页 `select` 为 active。同一档位用 off→on→off 三次采样排除顺序影响；报告里注明是 CPU 节流模拟档（40×）、不是实体真机，并给出更极端档（60×）未达标的数据。
- 部署检查要能逐条输出 PASS：无 package/lock/构建配置、无 `type=module`/import/require、HTML 全部资源本地相对路径（校验存在性时要先剥掉 `?v=`）、无外部域名、`fetch` 只指向 `levels/*.json`、SW 预缓存脚本清单与 HTML 顺序完全一致、`CACHE_NAME` 与 `?v=` 同步、15 个 JSON 全预缓存。`file://` 双击打开受浏览器 CORS 限制无法 `fetch` 本地 JSON，只能保证「静态 HTTP（Pages/本地服务器）打开即玩」，交付要如实说明。

## 最终整合交付（v14）
- **改了 JS / JSON 但 SW 文件没变 = 老用户拿到旧代码**：静态资源是缓存优先，浏览器只在 `sw.js` 字节变化时更新 SW；`CACHE_NAME` 不变就不会重新 `addAll`，于是 `js/*.js?v=13` 与 12 个关卡 JSON 继续从旧缓存返回。每次改动发布资源都要同时升三处：`index.html` 的 `?v=`、`js/main.js` 的 `BUILD`、`sw.js` 的 `CACHE_NAME`（这里统一 `?v=14` / `版本 v14` / `pixel-adventure-v15`），并把所有断言版本号/脚本数的测试桩一起校准。
- **安全机制的余量会偷偷决定关卡时机窗口**：1-2「必须在跳跃最高点切界」自 v7 起一直差 2 条验收，根因不是关卡几何，而是 `phase_eject` 允许 6px/帧 × 12 帧 = 72px 的推出，下降段切界嵌进 B 界平台后被推回 row 8 走廊救活。把 `TUNING.ejectStepPx/ejectMaxFrames` 收紧到 `3/3`（仍在用户规定的「≤6px/帧、≤12 帧」内），通过窗口从 f22–f36 收敛到 f25–f31、全部 `|vy|<1.6`，且不用改判定、不用写死结果、不用重画关卡。结论：**遇到时机类关卡验收不达标，先量安全机制的容差，再改关卡几何**。
- **阶段验收脚本会随架构演进而「架构过期」**：v6–v8 的 6 个自造沙箱直接读 `levels.js` 的 `Levels`（v9 后是空数组）并断言 `version===3`。修法不是删测试，而是写 `/tmp/pa_legacy_shim.js` 用 `LevelLoader.validate + adapt` **同步**适配 12 个 JSON 注入旧沙箱的同一数组引用，再把期望值校准到 v7 / 当前 `?v=`。真正无承载的旧机制（当前关卡无 `W` 水格、`D` 门格）要改成显式断言「数据不含该机制」并写清由哪一项现代用例覆盖，不能假造通过。
- **命名合规要查发布资源而不是只查美术文件**：`goomba/koopa/piranha` 是任天堂敌人角色名，作为实体 type / ART 键散落在 `js/` 与 12 个 JSON 里，纯自绘像素矩阵也洗不掉这个风险。统一改成中性行为名 `walker/turtle/snapper`，瓦片字符 `E/K/R` 与存档格式保持不变；用「与 v6 的 ART 矩阵逐字符比对 + 发布资源零命中关键词」证明是纯重命名、没有重绘美术。
- **`migrate` 的「幂等」要按逐字段定义**：`migratedFrom` 在第二次调用时从 1 变成 7，虽然 `sanitize` 会丢掉这个诊断字段，严格幂等仍不成立。改为仅 `from !== VERSION` 时写入，再用 `JSON.stringify(migrate(migrate(v6)))` 断言，比只比 `version/stars[0]` 的阶段旧验收更硬。
- **局外解锁必须落到实际生成链**：`roomUnlocks` 原先只影响每日房间池，深渊仍是纯种子洗牌。`Meta.roomPriority()` 导出已解锁 id 后，`Abyss.pickRooms(lib, seed, prio)` 在同层内稳定提前解锁项；关键边界是「解锁 id 可能属于另一个房间库」（G2/G6 只在每日库），`indexOf < 0` 返回 999 保证无副作用，且 12 房数量、房间集合、关卡哈希、BFS 全部不变，只改顺序。
- **对照开关不要一键关掉基础设施**：`Config.setCompareV6()` 关闭 13 个手感/表现开关，但必须保留 `LEVEL_JSON`——v9 起关卡数据完全外置，关掉就无关卡可加载。`?v6=1` 实测 `featuresOn=1`、`Levels=12`、零控制台错误，是「可回退至 v6 手感」最省事且不动存档的形态。
- 收尾验收要同时在**无浏览器 vm 桩**与**真实浏览器**两侧取证：21 个回归脚本全绿之外，静态 HTTP 起服务后点「继续冒险」，确认 37 个请求 0 失败、12 个 `levels/level-*.json` 全 200、0 条 console error、`Game.levelsReady=true / Levels=12 / world=1-1`；后台标签页截图会返回空，这是 IDE 内置浏览器限制，不是页面缺陷。

## 回归脚本入库与星币可达性（v15–v19）
- **历史回归脚本全部散落在 `/tmp` 且随会话丢失**，等于每次改动都没有可复跑的验收。现已在 `tests/` 落地 7 个零依赖 Node 脚本：`harness.js`（vm + 严格 Canvas/DOM/音频桩）、`smoke.js`、`ui-flow.js`、`invariants.js`、`resume.js`、`starcoin.js`、`probe.js`/`repro.js`。改动后至少复跑 `smoke` + `ui-flow` + `invariants` + `starcoin`。
- **星币「可达性」必须用几何/动态探针验证，不能只看坐标是否落在地图里**：真实案例 1-3 第 3 枚星币 `(100,6)` 与 1UP 砖 `'1'` 同格（`'1'` 在 `Engine.SOLID` 里），拾取判定要求两轴中心距都 < `starCoinRadius(9px)`，而实心砖把玩家中心挡在 **14px** 外 → 该星币自 v9 起永久不可得，该关「集齐 3 枚星币」这一星永远拿不到（无法满星）。
- 判定口径：星币**允许贴着实心格摆放**（可从相邻格空中进入 9px），但必须存在「玩家 AABB 不与实心/危险格重叠」的位置使中心进入半径。`tests/starcoin.js` 以 1px 步进扫描星币周围 ±4 格给出最近中心距，并带「挪到同列上方一格后应判定可达」的负对照，防止校验恒真；修关卡只改 JSON 坐标，**不要放宽 `starCoinRadius`**（会同时改 36 枚星币手感）。
- Node vm 桩必须能驱动 `requestAnimationFrame`（测试手动 `tick`）、提供严格 2D 上下文（所有数值参数必须有限数、`arc` 半径非负、未实现 API 直接报错）、并从 `index.html` 解析 id 建 DOM，才能在没有浏览器时跑真实主循环与 12 关渲染。
- 深渊种子取自 `Date.now()`，**快照恢复类测试必须固定时钟**（`createHarness({ fixedNow })`），否则「240 帧内是否死亡」随机，测试会偶发失败。
- 切界 `phase.eject` 期间（≤3 帧）玩家 AABB 会短暂与实心格重叠，这是限速推出的中间态；巡检判「嵌入实心」必须排除 eject 帧，否则 3 角色 × 12 关会得到大量假阳性。
- 动态难度按关卡累积连败，按 1..12 顺序跑机器人会改变后关的土狼时间与机关周期；定位单关问题必须用独立会话（`tests/repro.js`）复现，不能拿连续巡检结果当证据。
- 版本同步三处（`index.html` 的 `?v=`、`js/main.js` 的 `BUILD`、`sw.js` 的 `CACHE_NAME` + ASSETS 里的 `?v=`）已由 `tests/smoke.js` 静态断言检查，忘记升级会直接 FAIL。

## 多巴胺反馈层与经济上限（v20）
- 做「爽感」优化前先 grep 已有实现：v19 已自带 HUD 关卡进度条、连收金币音阶（`grantCoin` 的 `pitch`）、连踩音阶（踩踏处 `play('stomp', 1+combo*0.12)`）、每日小目标（`Meta.goals`）、深渊三选一。v20 实际只补了三处真缺口，避免重建已有系统。
- v20 新增：拾取吸附粒子（`world.flyers` + `spawnFlyer/updateFlyers`，飞向 HUD）、拾取星币 3 帧顿帧（**唯一新增顿帧点**；踩敌/顶砖不顿帧，避免累积拖慢手感）、结算徽章（新纪录/满星/无伤，首通也判新纪录）。
- **任何发放元货币的随机机制必须有「每局上限 + 保底」双保险**：幸运砖 6% 概率、连续 8 次未中必出、每局最多命中 3 次。缺上限时玩家重玩 1-1 反复顶普通砖即可无限刷星尘，直接击穿深渊/每日的产出曲线。
- 吸附粒子必须封顶（`juiceFlyerMax=24`）且在 `juiceFlyerLife` 帧内回收；`updateFlyers()` 必须放在 `hitStop` 早退之前，否则顿帧期间粒子冻结。
- 每个新机制挂独立 `FEATURES` 开关（`JUICE` / `LUCKY_BRICK` / `COMBO_BREAK_HINT`），异常可单点关闭而不回滚整版；`JUICE` 已进 `COMPARE_KEYS`，`?v6=1` 可回到无反馈层行为。
- UI 状态清理：`btn-levels-back` 现在会 `Game.world = null`，修复「暂停→选关→返回菜单」后世界对象残留。
- 回归入口新增 `tests/juice.js`（25 项）：粒子封顶与回收、星币顿帧区间、幸运砖保底/每局上限/星尘入账、断档提示阈值与防刷屏、徽章元素与动画存在性。

## 渲染热路径性能与 C 包（v21）
- **渲染热路径严禁调用 `Meta.*` / `Save.*` 读盘**：`themeOf()`/`themeKey()` 每次都会走 `Meta.store()` 读 localStorage + `JSON.parse` + `sanitize`。v20 前 `drawTile` 对每块瓦片调 2 次，实测 **621 次 getItem + 621 次 JSON.parse/帧**，是「不丝滑」主因。修法：`resolveTheme()` 每帧解析一次主题调色板+瓦片集并下传；`Meta.store()` 按原始文本记忆化（`saveStore` 写入后回填缓存，写盘失败清缓存，`clear()` 清缓存）。
- **离屏精灵缓存**：角色/敌人/道具从逐像素 `fillRect` 改为 `spriteOf()` 缓存 `drawImage`，键含 `id|形态|姿势|朝向|皮肤签名`；`tests/perf.js` 断言预热后 30 帧新建离屏画布数为 0。主题/皮肤切换后键变化自动失效。
- **`TileMap.get()` 不得做字符串拼接**：`phaseTiles[c + ',' + r]` 每帧被调 600+ 次；改为构造时建嵌套数组 `_phaseIdx`，`set()` 同步清空。**外部整体替换 `phaseTiles`（深渊快照恢复）后必须调用 `rebuildPhaseIndex()`**，否则索引陈旧。
- DOM 写入加变化守卫：`syncFireButton`/`renderHint` 每固定步长都会调用，只有状态变化时才 `classList.toggle`/写 `textContent`。
- C 包（v21）三个机制都挂独立 `FEATURES` 开关且已进 `COMPARE_KEYS`：`PERFECT_CHAIN`（180 帧窗口内踩敌/切界/拾星币累积连段，断档按 `n*40*(1+min(4,n/5))` 结算）、`ULTIMATE`（击杀 12/金币 2/星币 20/切界 4 充能，满 100 释放：噜噜无敌 300 帧、噜妹移速 ×1.35 + 空中跳上限 +1 持续 480 帧、牛牛半径 72px 击杀 + 2 格碎砖）、`ABYSS_GREED`（三选一时追加「贪婪之门」：跳过增益，本房限时 25 秒 + 追加 3 只敌人，该房星尘 ×2，状态进快照）。
- 新增输入键 `ult` 必须同步 `Input.state/prev/touchCounts/keyboard/sync/endFrame/releaseAll/KEYMAP`（KeyR/KeyE）与触屏按钮 `#btn-ult[data-key="ult"]`；漏一处就会出现「按了没反应」或 `releaseAll` 后状态残留。
- 测试驱动按键时必须先 `tick(1)` 预热固定步长累加器：首帧 `last=0` 导致 `acc=0` 不执行 step，直接按住键只 tick 1 帧会「看起来按键无效」。
- 回归入口新增 `tests/perf.js`（16 项）与 `tests/pack-c.js`（41 项）；脚本总数 22 个，`tests/smoke.js` 的脚本数量断言需同步。

## 怪物图鉴与战斗规则反馈（v22）
- **敌人克制关系只有一份真相**：`js/bestiary.js` 集中维护 7 种敌人（walker/turtle/spiky/ghost/snapper/cannon/boss）的 `canStomp / role / how / reward / tag`，图鉴界面、首次遭遇提示、死亡复盘、卡关建议全部读同一份数据，避免提示与真实判定不一致。改判定时必须同步改这里。
- 真实规则（写测试时对照）：`canStomp` 只有 walker/turtle/ghost 为真；snapper/cannon 在 `hit(e,false)` 里不可踩；spiky 在 `canStompEnemy` 被排除；能量弹（orb）只伤 walker/ghost，其余 `weakOnly` 免疫；火球伤全部普通怪与 BOSS；龟壳滑行撞死沿途任意怪；BOSS 破绽需切界后命中 3 次（火球/星力/龟壳/踩头）。
- **免疫必须给反馈**：能量弹命中硬壳/免疫怪原先 `continue` 无声穿过，玩家以为「没打中」。v22 改为反弹（`f.vx = -f.vx`、`f.deflectCd` 防同帧重复碰撞、`f.bounces > orbDeflectMax` 消散）并弹「免疫 · 弹开」。任何「规则性失败」都要有可见反馈。
- 火球可击落守门炮子弹（`this.bullets` 与 `fire` 弹 AABB 判定，双方消散 + 「挡下!」）；火球击杀与龟壳撞杀调用 `addChain('fire')/('shell')` 接入完美连段，连段触发点不再只有踩踏/切界/星币。
- 首次遭遇提示复用 `Hints.show`（自带 cooldown 与 `shown` 去重），扫描**镜头视野内**的 `world.enemies`（`e.x` 在 `cameraX-16 .. cameraX+WIDTH+16`）；注意关卡自带怪可能开局就在视野内，测试要先清空 `world.enemies` 再放目标怪。
- 图鉴界面 `screen-bestiary` 支持主菜单与暂停两个入口：`openBestiary()` 用 `Game.bestiaryReturn` 记住来源，`closeBestiary()` 回暂停或主菜单；`Escape` 也能关闭。新增 screen 时记得同步 `tests/ui-flow.js` 的 `SCREENS` 列表（否则「只显示一个屏」断言会漏判）。
- 首次击败某类怪的「图鉴收录」只存 `world.seenKills` 内存对象，**不写存档**（避免为收集度改存档结构）；`world` 每次重开自动重置。
- 回归入口新增 `tests/bestiary.js`（37 项）；脚本总数 23 个，`tests/smoke.js` 的脚本数量与模块列表需同步。

## 新手教学与引导（v23）
- 教学关不走 `levels/*.json`，由 `js/tutorial.js` 的 `buildDef()` 直接产出运行时 def（与 `LevelLoader.adapt` 同形），避免改动 12 关校验与存档星级；`def.tutorial = true` 用于区分。
- 训练营几何红线：**全程实心地面（无深坑/火海）、只有可踩的步行者（无 K/R/I/A/V/L）、死亡不扣命**。`tests/tutorial.js` 直接扫 grid 断言这三条，防止后续改关卡时破坏「零挫败」前提。
- 切界教学用 **A 界 13 格高墙**（208px > 单跳上限约 170px）挡住去路，B 界同位置为空；`tests/tutorial.js` 用真实输入验证「A 界撞墙 → 切界 → B 界通过」。改跳跃/重力参数后要复跑。
- 7 步引导写在 `Tutorial.steps()`，完成条件全部做成**只增不减的观察量**（`jumped/sawKill/sawBump/sawProjectile` + `phase.switches`），玩家提前做对的动作不会因为步骤顺序卡死；`stomp` 步骤同时接受「踩死」与「投掷击杀」。
- 教学使用独立 adapter：`onPlayerDead → tutorialDead()` 只 `respawnAt(null)` 不扣命；`onLevelClear → tutorialClear()` 写 `save.tutorialDone`、发星尘奖励、再 `startLevel(0)` 自动进 1-1，并用 `Hints.show(world,'first-level',...)` 给首关目标。
- 教学期间 `renderHint` 传 `null` 且 `Hints.update` 跳过首次遭遇提示（`!(world.def && world.def.tutorial)`），顶部 `#tutorial-bar` 独占引导位；`renderTutorialBar` 只在步骤/显隐变化时写 DOM。
- 存档新增 `tutorialDone`（默认 false），`migrate` 补字段、`sanitize` 强转布尔，旧存档迁移后为 false 不影响任何既有进度；主菜单只在「未完成教学 + unlockedLevel=0 + 0 星」时把教学按钮设为主按钮并显示提示，避免打扰老玩家。
- 新增/退出教学要像 daily/abyss 一样成对调用 `leaveTutorial()`（暂停→选关/主菜单、清除本地数据、`startLevel` 入口、`btn-restart`/`resumeGame` 分支）。
- 回归入口新增 `tests/tutorial.js`（42 项）；脚本总数 24 个，`tests/smoke.js` 的脚本数量与模块列表需同步。
