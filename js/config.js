(function (global) {
  'use strict';

  // 新特性总开关：置 false 即回到 v6 行为，保证每阶段可回滚
  const FEATURES = {
    PHASE_SHIFT: true,
    OBJECT_POOL: true,
    PERF_DEGRADE: true,
    ROLE_COUPLING: true,
    LEVEL_JSON: true,        // 12 关独立 JSON + 就绪门禁
    LEVEL_MECHANICS: true,   // 星币 / 扔出物平台 / 相位门 / 弹幕 Boss / 连踩补时
    DAILY_CHALLENGE: true,   // 每日挑战：确定性生成 + 独立存档，置 false 隐藏入口
    ABYSS_TRIAL: true,       // 深渊试炼：12 房拼接 + 局面快照 + 局内增益，置 false 隐藏入口
    META_PROGRESSION: true,  // 局外成长：唯一星尘账本 + 纯外观解锁 + 每日小目标
    ROOM_BFS: true,          // 房间拼接后的跳跃可达性 BFS 校验与确定性重生成
    TELEMETRY: true,         // 本地埋点（不上传、不联网）与死亡热区
    ADAPTIVE_DIFFICULTY: true, // 主关连败暗中放宽（无任何玩家侧提示）
    ACCESSIBILITY: true,     // 降低闪光 / 色盲高对比 / 震动 / 字号缩放
    FX_DEGRADE_TOGGLE: true, // 特效降级手动开关（与自动 fps 降级并存）
    ENEMY_HARD_SPEC: true,   // 敌人与碰撞硬规格：单一匀速 + 巡逻折返 + 先踩踏后致死
    LEVEL_HINTS: true,       // 高难关/卡关自适应提示横幅（非阻塞，不写存档）
    JUICE: true,             // 即时反馈：拾取吸附粒子 / 星币顿帧 / 结算徽章
    LUCKY_BRICK: true,       // 幸运砖：随机掉星尘，带保底
    COMBO_BREAK_HINT: true,  // 连踩断档时提示本次与个人最佳差距
    PERFECT_CHAIN: true,     // 完美连段：窗口内连续踩敌/切界/拾星币累积连段，断档结算加成
    ULTIMATE: true,          // 角色大招能量槽：击杀/收集/切界充能，满槽按「大」释放
    ABYSS_GREED: true,       // 深渊贪婪之门：跳过增益换限时高危 + 星尘翻倍
    BESTIARY: true,          // 怪物图鉴：图鉴界面 + 首次遭遇提示 + 死亡复盘解法 + 首次击败收录
    COMBAT_TWEAKS: true,     // 战斗规则反馈：能量弹被硬壳弹开、火球可击落炮弹、火球/龟壳击杀计入连段
    TUTORIAL: true           // 新手教学：训练营关卡 + 7 步引导 + 完成奖励
  };

  // 手感与表现参数集中地；逻辑里不再散落魔法数字
  const TUNING = {
    // 从 v6 原值收编，数值一律不动
    GRAVITY: 0.42,
    MAX_FALL: 7.2,
    WATER_GRAVITY: 0.14,
    WATER_MAX_FALL: 2.0,
    DOUBLE_JUMP_V: -6.15,
    ORB_COOLDOWN: 26,
    FIRE_COOLDOWN: 12,
    FRAME_MS: 1000 / 60,

    // 敌人与碰撞硬规格（单位 px/s，固定步长 1/60s 下 ÷60 落帧；remove「跑」档）
    moveSpeed: 260,              // 唯一水平速度上限，无跑/走双档，不设加速替代输入
    patrolSpeed: 60,             // 巡逻敌人往复速度
    stompTolerancePx: 6,         // 顶部踩踏接触点容差
    stompBounceSpeed: 320,       // 踩踏后小幅弹起速度
    enemyTurnOnLedge: true,      // 巡逻走到平台边缘默认折返，不掉坑
    phaseGhostMs: 60,            // 切界后短暂不做致死判定的配置预留（本条不实现切界行为）

    // 双界切换
    phaseBufferMs: 80,          // 预输入缓冲时长
    phaseHitStunFrames: 12,      // 受击硬直，期间只缓存不切
    ejectStepPx: 3,              // phase_eject 每帧最大推出距离（收紧到最高点窗口）
    ejectMaxFrames: 3,           // 推出尝试上限：过深的冲突直接回滚，不靠推出救回下降段切界
    ejectInvulnFrames: 24,       // 推出期间无敌
    inactiveAlpha: 0.25,         // 非激活层轮廓透明度
    invertFrames: 3,            // 切界全屏反色帧数
    shakePx: 2,                 // 切界屏震像素
    fadeMs: 120,                // 两界环境音交叉淡入
    hintRange: 96,              // 首次靠近教学段触发呼吸高亮的距离
    hintFrames: 120,             // 呼吸高亮持续帧数

    // 角色解法耦合（每次离地预算制，防止反复切界造成无限滞空/无限跳）
    floatMs: 250,               // 噜噜切界后悬浮窗口
    floatFallScale: 0.55,        // 窗口内下落速度系数
    airJumpMaxPerAir: 1,         // 噜妹每次离地最多消费的返还跳次数
    shatterRadius: 1,            // 牛牛震碎半径（格）
    shatterTile: 'B',            // brittle 砖
    shatterParticleCount: 6,

    // 关卡 JSON 化后的四章机制
    starCoinSize: 10,            // 星币绘制边长
    starCoinRadius: 9,           // 拾取半径
    throwPlatformTiles: 3,       // 扔出物在另一界生成的平台宽度（格）
    throwPlatformMax: 8,         // 同屏最多保留的投掷平台数
    throwPlatformSnap: 16,       // 落点吸附到瓦片
    windAccel: 0.09,             // 风向区每帧水平加速度
    windMaxSpeed: 3.2,           // 风区最大水平速度
    windRadiusCols: 7,           // 风区作用半径（格）
    gatePeriodFrames: 180,       // A 界切换门周期
    gatePeriodFramesB: 150,      // B 界切换门周期（与 A 不同步）
    gateRows: 3,                 // 门柱高度（格）
    gateGapCols: 2,              // A/B 两扇门的列间距
    bossBulletPeriod: 90,        // 弹幕 Boss 基础发射间隔
    bossBulletPeriodFast: 55,    // 高阶段发射间隔
    bossArenaCols: 20,           // Boss 进入弹幕阶段的触发距离
    bossStageCount: 3,
    comboTimeBonusFrames: 120,   // 连踩达标补时（帧）
    comboBonusAt: 3,             // 触发补时的连踩数
    respawnInvulnFrames: 90,     // 检查点复活无敌帧

    // 每日挑战（单日可重复循环模式）
    dailyRoomCount: 4,           // 每天组合的房间段数（moveSpeed 260 下 4×150 列落在 30–60s）
    dailyTimeLimitSec: 90,       // 单局倒计时上限（秒）
    dailyParTimeSec: 50,         // 速通星尘奖励线（秒）
    dailyMinTargetSec: 30,       // 目标单局时长下限
    dailyMaxTargetSec: 60,       // 目标单局时长上限
    dailyLeaderboardDays: 7,     // 本地榜单保留天数
    dailyStardustBase: 20,       // 通关基础星尘
    dailyStardustPerCombo: 4,    // 每级最大连踩星尘
    dailyStardustPerSwitch: 2,   // 每次切界星尘（有上限，防刷）
    dailyStardustSwitchCap: 12,  // 切界星尘计入上限次数
    dailyStardustSpeedBonus: 15, // par 内通关奖励
    dailyCodePrefix: 'DC1',      // 挑战码前缀，与主存档 PA1: 完全区分

    // 深渊试炼（第二条可重复循环模式）
    abyssRoomCount: 12,          // 单局拼接房间数（9–12 区间上沿）
    abyssMinTargetSec: 180,      // 目标单局时长下限
    abyssMaxTargetSec: 300,      // 目标单局时长上限
    abyssTimeLimitSec: 420,      // 单局倒计时上限（秒），不参与 3–5 分钟标定
    abyssBuffEveryRooms: 3,      // 每通过几个房间弹一次三选一
    abyssStardustPerRoom: 6,     // 每通过一房的基础星尘
    abyssStardustPerDepth: 2,    // 每层深度额外星尘
    abyssStardustClearBonus: 40, // 通关额外星尘
    abyssBuffChoiceCount: 3,     // 三选一
    abyssBaseCoyoteFrames: 7,    // 与 Player.update 的土狼时间基准一致
    abyssCoyoteBonusFrames: 3,   // 每层「土狼时间 +40ms」约 2.4 帧，取 3 帧
    abyssJumpLimitBase: 2,       // 原生二段跳上限
    abyssSpeedScale: 0.08,       // 每层移速加成
    abyssJumpScale: 0.06,        // 每层跳跃力加成
    abyssFloatBonusFrames: 5,    // 每层悬浮窗口 +80ms
    abyssThrowScale: 0.2,        // 每层投掷冷却缩减
    abyssScoreScale: 0.5,        // 每层得分加成
    abyssCoinScoreScale: 1,      // 每层金币得分加成
    abyssTimeBonusFrames: 600,   // 每层每房补时 +10s
    abyssMagnetTilePerLevel: 2,  // 每层金币磁吸半径（格）
    abyssBumpRadiusPerLevel: 1,  // 每层顶砖范围（格）
    abyssPhaseInvulnFrames: 36,  // 切界无敌基础帧数
    abyssPhaseInvulnPerLevel: 18,// 每层切界无敌追加帧数
    abyssShockRadiusPx: 48,      // 落地冲击波半径
    abyssShockPerLevel: 16,      // 每层冲击波半径追加
    abyssShatterRadiusBase: 1,   // 切界碎砖基础半径（格）
    abyssStardustMultCap: 4,     // 星尘倍数上限
    abyssAirJumpPerLevel: 1,     // 每层切界返还空中跳预算（每次离地）
    abyssComboTags: ['charge', 'air', 'greed'], // 可辨识 combo 流派标签

    // 局外成长与房间生成器（BFS 用与 Player.update 一致的真实跳跃参数）
    bfsJumpTakeoffV: -7.15,      // 与 Player.update 起跳初速一致
    bfsRunSpeed: 260 / 60,       // 与 Player.update 单一速度上限 moveSpeed 一致
    bfsJumpHoldGravityScale: 0.62,
    bfsDoubleJumpV: -6.15,       // 与 TUNING.DOUBLE_JUMP_V 一致
    bfsMaxFall: 7.2,
    bfsMaxFrames: 120,           // 单次跳跃包络模拟上限（帧）
    bfsRegenTries: 8,            // 校验失败后的确定性重生成次数上限
    metaMaxEvents: 500,          // 本地埋点事件滚动上限
    metaHeatBucketCols: 8,       // 死亡热区分桶宽度（格）
    telemetryFlushEvents: 40,    // 内存缓冲落盘阈值

    // 性能降级
    lowFpsThreshold: 45,
    fpsSampleFrames: 60,

    // 动态难度（仅 12 个主关；玩家侧不显示、不提示、不进埋点）
    coyoteBaseMs: 116.7,           // 7 帧 @60fps，与 Player.update 的土狼时间基准一致
    coyoteStepMs: 15,              // 每次连败追加
    coyoteMaxMs: 160,              // 上限
    difficultyFailThreshold: 3,    // 连续失败达到 3 次后开始生效
    difficultyPeriodStep: 0.10,    // 机关触发间隔每次 +10%
    difficultyPeriodMaxScale: 1.30,// 上限 +30%

    // 无障碍与特效降级
    fontScales: [0.9, 1, 1.15, 1.3],
    reduceFlashAlphaScale: 0.25,   // 降低闪光：反色/闪白强度系数
    reduceFlashShakeScale: 0.3,    // 降低闪光：屏震幅度系数
    colorBlindAlpha: 0.9,          // 色盲高对比：纹理/边框不透明度

    // 输入缓冲与卡关提示
    inputBufferFrames: 10,         // 跳/扔边沿跨 hitStop/eject 早退帧的缓冲帧数
    hintDisplayFrames: 420,        // 提示横幅展示时长（7 秒）
    hintCooldownFrames: 600,       // 同一提示最短间隔（10 秒）
    hintDeathThreshold: 2,         // 同一位置连续死亡达到该次数触发自适应提示
    hintDeathSpanCols: 6,          // 死亡热区合并宽度（格）
    hintScanCols: 14,              // 向前扫描地形/敌人的列数

    // 即时反馈（v20 多巴胺层）：全部只影响表现，不改物理与判定
    juiceFlyerLife: 42,            // 吸附粒子存活帧数
    juiceFlyerMax: 24,             // 同屏吸附粒子上限（防爆量）
    juiceFlyerPull: 0.16,          // 每帧向 HUD 靠拢的比例
    juiceStarHitStop: 3,           // 拾取星币的顿帧帧数（只此一处用顿帧）
    juiceBadgeFrames: 60,          // 结算徽章依次弹入的间隔帧数

    // 幸运砖：随机性有保底，避免连续空手
    luckyBrickChance: 0.06,        // 普通砖顶撞出星尘的概率
    luckyBrickPity: 8,             // 连续多少次未中后必出
    luckyStardust: 3,              // 单次幸运砖星尘
    luckyBrickMaxPerRun: 3,        // 每局命中上限，防止反复重玩同一关刷星尘
    luckyBrickPopChance: 0.02,     // 幸运砖额外掉 1UP 的概率

    // 连踩断档提示
    comboBreakMin: 3,              // 本次连踩达到该值才提示，避免刷屏

    // 完美连段（v21）：窗口内连续踩敌/切界/拾星币累积连段，断档时结算分数加成
    chainWindowFrames: 180,        // 每段动作刷新窗口（3 秒）
    chainMin: 3,                   // 断档时达到该段数才结算奖励
    chainBonusPerHit: 40,          // 每段基础加成分数
    chainMultStep: 5,              // 每多少段提升一档倍率
    chainMultMax: 4,               // 倍率上限（额外 +4 档）

    // 角色大招能量槽（v21）
    ultMaxCharge: 100,             // 满槽所需能量
    ultGainStomp: 12,              // 踩敌充能
    ultGainCoin: 2,                // 收金币充能
    ultGainStar: 20,               // 拾星币充能
    ultGainPhase: 4,               // 切界充能
    ultLuluFrames: 300,            // 噜噜：守护结界无敌帧数
    ultLumeiFrames: 480,           // 噜妹：疾风步持续帧数
    ultLumeiSpeedScale: 1.35,      // 噜妹：疾风步移速倍率
    ultNiuniuRadiusPx: 72,         // 牛牛：崩地击杀半径
    ultNiuniuShatterRadius: 2,     // 牛牛：崩地碎砖半径（格）

    // 深渊贪婪之门（v21）
    abyssGreedTimeLimitSec: 25,    // 选择贪婪之门后的限时（秒）
    abyssGreedStardustMult: 2,     // 该房星尘倍率
    abyssGreedExtraEnemies: 3,     // 追加敌人数

    // 战斗规则反馈（v22）
    orbDeflectMax: 3,              // 能量弹被硬壳弹开的最大次数，超过即消散
    orbDeflectCooldown: 6,         // 弹开后的免重复碰撞帧数

    // 新手教学（v23）
    tutorialStardustReward: 30     // 完成教学奖励星尘（走局外账本，立即可消费）
  };
  // v6 手感对照开关：?v6=1（或 Config.setCompareV6(true)）关闭全部影响手感/表现的新特性。
  // LEVEL_JSON 不在其列：v9 起关卡数据已完全外置，关掉它就没有关卡可加载，不属于手感开关。
  const COMPARE_KEYS = ['PHASE_SHIFT', 'OBJECT_POOL', 'PERF_DEGRADE', 'ROLE_COUPLING',
    'LEVEL_MECHANICS', 'DAILY_CHALLENGE', 'ABYSS_TRIAL', 'META_PROGRESSION',
    'ROOM_BFS', 'TELEMETRY', 'ADAPTIVE_DIFFICULTY', 'ACCESSIBILITY', 'FX_DEGRADE_TOGGLE',
    'ENEMY_HARD_SPEC', 'LEVEL_HINTS', 'JUICE', 'LUCKY_BRICK', 'COMBO_BREAK_HINT',
    'PERFECT_CHAIN', 'ULTIMATE', 'ABYSS_GREED', 'BESTIARY', 'COMBAT_TWEAKS', 'TUTORIAL'];
  let compareV6 = false;
  function setCompareV6(on) {
    compareV6 = !!on;
    for (const k of COMPARE_KEYS) FEATURES[k] = !compareV6;
    return compareV6;
  }
  try {
    const q = (global.location && global.location.search) || '';
    if (/[?&]v6=1(?:&|$)/.test(q)) setCompareV6(true);
  } catch (e) { /* 无 location 的环境按默认全开 */ }

  global.Config = { FEATURES, TUNING, COMPARE_KEYS,
    isCompareV6: () => compareV6, setCompareV6 };
})(typeof window !== 'undefined' ? window : globalThis);
