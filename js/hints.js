// 卡关 / 高难机关自适应提示：纯状态机，不写 DOM、不写存档，由 main.js 负责渲染横幅。
(function (global) {
  'use strict';

  const C = global.Config || {}, F = C.FEATURES || {}, T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = global.Engine ? global.Engine.TILE : 16;
  const DISPLAY = P(T.hintDisplayFrames, 420);
  const COOLDOWN = P(T.hintCooldownFrames, 600);
  const THRESHOLD = P(T.hintDeathThreshold, 2);
  const SPAN = P(T.hintDeathSpanCols, 6);
  const SCAN = P(T.hintScanCols, 14);

  function enabled() { return F.LEVEL_HINTS !== false; }

  function attach(world) {
    world.hints = { active: null, timer: 0, cooldown: 0, shown: {}, deaths: [], wasDying: false };
    return world.hints;
  }

  function show(world, key, title, text) {
    const s = world && world.hints;
    if (!s || s.cooldown > 0 || s.shown[key]) return false;
    s.active = { title, text };
    s.timer = DISPLAY;
    s.cooldown = COOLDOWN;
    s.shown[key] = true;
    return true;
  }

  // 扫描前方地形与敌人，给出可执行的组合操作建议（火海只是其中一种情形）
  function analyze(world, col) {
    const map = world.map;
    let hazardCols = 0, fire = false, gap = 0, bPlatform = false, enemy = false, phaseSwap = false;
    let nearEnemy = null, nearDist = 1e9;
    for (let c = col; c < col + SCAN; c++) {
      const t = map.get(c, 16); // 火海/深坑危险格在地面下一行
      if (t === '~' || map.isHazard(c, 15) || map.isHazard(c, 16)) {
        hazardCols++; fire = fire || t === '~';
      }
      if (!map.isSolid(c, 15)) gap++;
      if (map.layerGrid && map.layerGrid[9] && map.layerGrid[9][c] === 'B') bPlatform = true;
      if (map.phaseTiles && map.phaseTiles[c + ',15']) phaseSwap = true;
      if (world.enemies.some((e) => !e.dead && Math.abs(Math.floor(e.x / TILE) - c) <= 1)) enemy = true;
    }
    // 就近找一只怪，按图鉴给出「这一种怎么处理」
    for (const e of world.enemies) {
      if (e.dead || e.state === 'squashed') continue;
      const d = Math.abs(Math.floor(e.x / TILE) - col);
      if (d <= 4 && d < nearDist) { nearDist = d; nearEnemy = e; }
    }
    if (fire && hazardCols >= 2) return {
      title: '火海 · 切界 + 二段跳',
      text: '别直冲火海：贴边起跳并全程按住「跳」，到最高点按「切」换到 B 界平台，再按「跳」二段跳落到对岸'
    };
    if (gap >= 5) return {
      title: '距离太远 · 二段跳',
      text: '单跳过不去：站在坑沿起跳、全程按住「跳」，空中再按一次「跳」二段跳'
    };
    if (phaseSwap || bPlatform) return {
      title: '双界平台 · 最高点切界',
      text: '起跳到最高点时按「切」换界，让另一界的平台接住你；落地前可再按「跳」微调'
    };
    if (global.Bestiary && F.BESTIARY !== false) {
      const info = nearEnemy ? global.Bestiary.get(nearEnemy.type) : null;
      if (info) return {
        title: info.name + ' · ' + (info.canStomp ? '可踩' : '不能踩'),
        text: info.how
      };
      // 没有近处怪物但刚被某类怪打死：复盘那只怪的解法
      const killer = world.hints && world.hints.lastKiller;
      const kinfo = killer ? global.Bestiary.get(killer) : null;
      if (kinfo) return {
        title: '被' + kinfo.name + '击败 · 怎么处理',
        text: kinfo.how
      };
    }
    if (enemy) return {
      title: '正面撞怪会死 · 踩踏或投掷',
      text: '从上方落下踩踏敌人（连踩弹得更高），或先按「扔」清掉再前进'
    };
    return {
      title: '过不去？试试组合操作',
      text: '贴边起跳 + 按住「跳」+ 空中再按「跳」二段跳；卡在机关处可按「切」换界绕行'
    };
  }

  // 每帧调用：返回当前应展示的提示 {title,text} 或 null
  function update(world) {
    const s = world && world.hints;
    if (!enabled() || !s) return null;

    // 死亡前沿记录热区（含每日/深渊等所有模式，不写任何存档）
    const dying = world.status === 'dying';
    if (dying && !s.wasDying) {
      s.deaths.push(Math.floor(world.player.x / TILE));
      if (s.deaths.length > 8) s.deaths.shift();
      // 记录致死怪类型：被什么打死就优先教怎么处理它
      let killer = null, kd = 1e9;
      for (const e of world.enemies) {
        if (e.dead) continue;
        const d = Math.abs(e.x + e.w / 2 - (world.player.x + world.player.w / 2));
        if (d < kd) { kd = d; killer = e.type; }
      }
      if (killer && kd < 48) s.lastKiller = killer;
    }
    s.wasDying = dying;
    if (world.status !== 'playing') return null;
    if (s.cooldown > 0) s.cooldown--;
    if (s.timer > 0) { s.timer--; if (s.timer <= 0) s.active = null; }
    const col = Math.floor(world.player.x / TILE);

    // 关卡 JSON 预置节点提示
    const list = world.def && world.def.hints;
    if (list) {
      for (const h of list) {
        if (!s.shown[h.id] && Math.abs(col - h.col) <= (h.range || 6)) {
          show(world, h.id, h.title, h.text);
          break;
        }
      }
    }
    // 首次遭遇：新怪进入视野时，用图鉴说明「它是什么、怎么处理」，每局每类只弹一次
    // 教学关由顶部教学条接管引导，不叠加提示横幅
    if (global.Bestiary && F.BESTIARY !== false && !(world.def && world.def.tutorial)) {
      const cam = world.cameraX || 0;
      const viewW = global.Engine ? global.Engine.WIDTH : 480;
      for (const e of world.enemies) {
        if (e.dead || e.state === 'squashed') continue;
        if (e.x < cam - 16 || e.x > cam + viewW + 16) continue;
        const key = 'enemy:' + e.type;
        if (s.shown[key]) continue;
        const info = global.Bestiary.get(e.type);
        if (info && show(world, key, global.Bestiary.hintTitle(info), global.Bestiary.hintText(info))) break;
      }
      if (world.boss && !world.boss.dead && !s.shown['enemy:boss']) {
        const binfo = global.Bestiary.get('boss');
        if (binfo) show(world, 'enemy:boss', global.Bestiary.hintTitle(binfo), global.Bestiary.hintText(binfo));
      }
    }
    // 自适应：同一位置反复死亡（来回死跳不过去 / 距离太远）时给组合操作建议
    const near = s.deaths.filter((c) => Math.abs(c - col) <= SPAN);
    if (near.length >= THRESHOLD) {
      const info = analyze(world, col);
      show(world, 'stuck@' + Math.floor(col / SPAN), info.title, info.text);
      s.deaths.length = 0;
    }
    return s.active;
  }

  global.Hints = { enabled, attach, update, show, analyze };
})(typeof window !== 'undefined' ? window : globalThis);
