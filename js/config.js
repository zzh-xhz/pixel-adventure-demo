(function (global) {
  'use strict';

  // 新特性总开关：置 false 即回到 v6 行为，保证每阶段可回滚
  const FEATURES = {
    PHASE_SHIFT: true,
    OBJECT_POOL: true,
    PERF_DEGRADE: true,
    ROLE_COUPLING: true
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

    // 性能降级
    lowFpsThreshold: 45,
    fpsSampleFrames: 60
  };

  global.Config = { FEATURES, TUNING };
})(typeof window !== 'undefined' ? window : globalThis);
