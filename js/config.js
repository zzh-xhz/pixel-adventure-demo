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
    DAILY_CHALLENGE: true    // 每日挑战：确定性生成 + 独立存档，置 false 隐藏入口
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

    // 双界切换
    phaseBufferMs: 80,          // 预输入缓冲时长
    phaseHitStunFrames: 12,      // 受击硬直，期间只缓存不切
    ejectStepPx: 6,              // phase_eject 每帧最大推出距离
    ejectMaxFrames: 12,          // 推出尝试上限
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
    dailyRoomCount: 3,           // 每天组合的房间段数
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

    // 性能降级
    lowFpsThreshold: 45,
    fpsSampleFrames: 60
  };

  global.Config = { FEATURES, TUNING };
})(typeof window !== 'undefined' ? window : globalThis);
