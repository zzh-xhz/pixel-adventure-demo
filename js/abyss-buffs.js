(function (global) {
  'use strict';

  const E = global.Engine;
  const C = global.Config || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = E ? E.TILE : 16;

  const COYOTE_BASE = P(T.abyssBaseCoyoteFrames, 7);
  const COYOTE_BONUS = P(T.abyssCoyoteBonusFrames, 3);
  const JUMP_LIMIT_BASE = P(T.abyssJumpLimitBase, 2);
  const SPEED_SCALE = P(T.abyssSpeedScale, 0.08);
  const JUMP_SCALE = P(T.abyssJumpScale, 0.06);
  const FLOAT_BONUS = P(T.abyssFloatBonusFrames, 5);
  const THROW_SCALE = P(T.abyssThrowScale, 0.2);
  const SCORE_SCALE = P(T.abyssScoreScale, 0.5);
  const COIN_SCORE_SCALE = P(T.abyssCoinScoreScale, 1);
  const TIME_BONUS = P(T.abyssTimeBonusFrames, 600);
  const MAGNET_TILES = P(T.abyssMagnetTilePerLevel, 2);
  const BUMP_TILES = P(T.abyssBumpRadiusPerLevel, 1);
  const INVULN_BASE = P(T.abyssPhaseInvulnFrames, 36);
  const INVULN_PER = P(T.abyssPhaseInvulnPerLevel, 18);
  const SHOCK_BASE = P(T.abyssShockRadiusPx, 48);
  const SHOCK_PER = P(T.abyssShockPerLevel, 16);
  const SHATTER_BASE = P(T.abyssShatterRadiusBase, 1);
  const AIR_PER = P(T.abyssAirJumpPerLevel, 1);
  const FLOAT_FRAMES = Math.ceil(P(T.floatMs, 250) / P(T.FRAME_MS, 1000 / 60));

  // 增益池：20 种，tag 用于流派判定，max 限制叠加上限防止数值失控
  const POOL = [
    { id: 'coyote', name: '土狼时间 +40ms', desc: '离地后仍可起跳的窗口更长', tag: 'air', max: 3 },
    { id: 'airJumpPlus', name: '空中跳 +1', desc: '在原生二段跳之上追加一次空中跳', tag: 'air', max: 2 },
    { id: 'phaseAirJump', name: '切界返还空中跳', desc: '每次离地有预算，切界返还一次空中跳', tag: 'air', max: 3 },
    { id: 'floatWindow', name: '悬浮窗口 +80ms', desc: '切界后下落更慢，仍受每次离地预算约束', tag: 'air', max: 3 },
    { id: 'phaseBuffer', name: '切界预输入 +40ms', desc: '硬直中按下的切界键活得更久', tag: 'air', max: 2 },
    { id: 'jumpUp', name: '跳跃力 +6%', desc: '起跳初速提升', tag: 'air', max: 4 },
    { id: 'phaseInvuln', name: '切界短暂无敌', desc: '每次成功切界获得短暂无敌', tag: 'charge', max: 3 },
    { id: 'phaseShatter', name: '切界碎砖', desc: '切界时震碎周围砖块（两界同时生效）', tag: 'charge', max: 3 },
    { id: 'landShock', name: '落地冲击波', desc: '落地瞬间震倒周围敌人', tag: 'charge', max: 3 },
    { id: 'bumpRadius', name: '顶砖范围 +1', desc: '顶到砖块时连带触发相邻砖', tag: 'charge', max: 3 },
    { id: 'comboShield', name: '连踩护盾', desc: '连踩达标积攒一层护盾，抵挡一次伤害', tag: 'charge', max: 3 },
    { id: 'shieldCharge', name: '护盾充能 +1', desc: '开局额外带一层护盾充能', tag: 'charge', max: 2 },
    { id: 'speedUp', name: '移速 +8%', desc: '水平最大速度提升', tag: 'charge', max: 4 },
    { id: 'throwCool', name: '投掷冷却 -20%', desc: '扔出物恢复更快', tag: 'charge', max: 3 },
    { id: 'magnet', name: '金币磁吸 +2 格', desc: '范围内金币自动收取', tag: 'greed', max: 3 },
    { id: 'magnetPlus', name: '磁吸范围 +1 格', desc: '进一步扩大磁吸半径', tag: 'greed', max: 3 },
    { id: 'coinScore', name: '金币得分 ×2', desc: '每枚金币额外得分', tag: 'greed', max: 3 },
    { id: 'scoreMult', name: '全局得分 +50%', desc: '所有得分来源额外加成', tag: 'greed', max: 3 },
    { id: 'stardustMult', name: '星尘掉落 ×2', desc: '每层与通关的星尘翻倍', tag: 'greed', max: 3 },
    { id: 'timeBonus', name: '每房补时 +10s', desc: '通过房间时追加倒计时', tag: 'greed', max: 2 }
  ];
  const BY_ID = {};
  for (const b of POOL) BY_ID[b.id] = b;

  function levels(run) {
    const out = {};
    const raw = (run && run.buffs) || {};
    for (const b of POOL) {
      const n = Math.floor(Number(raw[b.id]) || 0);
      if (n > 0) out[b.id] = Math.min(n, b.max);
    }
    return out;
  }

  // 可辨识流派：只由增益组合决定，不写死结果
  function combos(buffs) {
    const raw = buffs || {};
    const lv = (k) => Number(raw[k]) || 0;
    const out = [];
    if (lv('phaseInvuln') >= 1 && lv('phaseShatter') >= 1) {
      out.push({ id: 'charge', name: '冲撞流',
        text: '切界无敌 + 切界碎砖' + (lv('landShock') ? ' + 落地冲击波' : '') + '：切界穿砖、无敌撞敌、落地清场' });
    }
    if ((lv('coyote') >= 1 || lv('phaseAirJump') >= 1) &&
        (lv('airJumpPlus') >= 1 || lv('floatWindow') >= 1)) {
      out.push({ id: 'air', name: '空舞流',
        text: '土狼时间/切界返还空中跳 + 空中跳 +1/悬浮窗口：长滞空连续切界' });
    }
    if (lv('magnet') >= 1 && (lv('stardustMult') >= 1 || lv('coinScore') >= 1)) {
      out.push({ id: 'greed', name: '淘金流',
        text: '金币磁吸 + 星尘掉落 ×2/金币得分 ×2：资源滚雪球' });
    }
    return out;
  }

  // 把派生值写进 player 字段；非深渊时这些字段恒为 undefined，既有行为不变
  function recompute(world) {
    const run = world.abyss;
    if (!run) return;
    const L = levels(run);
    const pl = world.player;
    pl.coyoteBonusFrames = COYOTE_BASE + (L.coyote || 0) * COYOTE_BONUS;
    pl.jumpLimit = JUMP_LIMIT_BASE + (L.airJumpPlus || 0);
    pl.speedScale = 1 + (L.speedUp || 0) * SPEED_SCALE;
    pl.jumpScale = 1 + (L.jumpUp || 0) * JUMP_SCALE;
    const b = world.buffs || (world.buffs = {});
    b.levels = L;
    b.shield = Math.min(L.comboShield || 0, b.shield == null ? (L.shieldCharge || 0) : b.shield);
    if (b.shield == null) b.shield = 0;
    if (b.lastSwitches == null) b.lastSwitches = world.phase ? world.phase.switches : 0;
    b.prevGround = pl.onGround;
  }

  function attach(world) {
    if (!world.abyss) return;
    world.buffs = {};
    recompute(world);
  }

  function apply(world, id) {
    const run = world.abyss;
    if (!run || !BY_ID[id]) return false;
    const now = run.buffs[id] || 0;
    if (now >= BY_ID[id].max) return false;
    run.buffs[id] = now + 1;
    run.pendingChoices = null;
    run.choicesDone = (run.choicesDone || 0) + 1;
    recompute(world);
    if (world.addPopup) world.addPopup(world.player.x + 6, world.player.y - 18, BY_ID[id].name, '#c9b4ff');
    return true;
  }

  // 受伤拦截：只有真的会受伤时才消耗护盾，不与既有 invuln 判定冲突
  function absorbHit(world) {
    const b = world.buffs, pl = world.player;
    if (!b || !b.levels || !b.levels.comboShield || b.shield <= 0) return false;
    b.shield--;
    pl.invuln = Math.max(pl.invuln, 60);
    if (world.addPopup) world.addPopup(pl.x + 6, pl.y - 16, '护盾!', '#7ef08e');
    if (world.addParticles) world.addParticles(pl.x + 6, pl.y + 7, '#7ef08e', 8, 2);
    if (world.game && world.game.audio) world.game.audio.play('coin');
    return true;
  }

  function onRoom(world) {
    const b = world.buffs;
    if (!b || !b.levels) return;
    if (b.levels.timeBonus) world.timeLeft += b.levels.timeBonus * TIME_BONUS;
  }

  function onPhaseEdge(world, L, b) {
    const pl = world.player;
    if (L.phaseInvuln) {
      pl.invuln = Math.max(pl.invuln, INVULN_BASE + (L.phaseInvuln - 1) * INVULN_PER);
    }
    if (L.phaseShatter && global.Role && global.Role.shatter) {
      global.Role.shatter(world, pl, SHATTER_BASE + L.phaseShatter - 1);
    }
    if (L.phaseAirJump && !pl.onGround && b.airBudget > 0) {
      pl.airJumpRefresh = true;
      pl.airJumpUsedThisAir = 0;   // 与 v8 一样按「每次离地预算」消费，不能无限跳
      b.airBudget--;
    }
    if (L.floatWindow && !pl.onGround) {
      pl.floatFrames = Math.min(FLOAT_FRAMES + L.floatWindow * FLOAT_BONUS, pl.floatBudgetThisAir);
    }
  }

  function doMagnet(world, L) {
    const r = (L.magnet || 0) * MAGNET_TILES + (L.magnetPlus || 0);
    if (r <= 0) return;
    const pl = world.player;
    const pc = Math.floor((pl.x + pl.w / 2) / TILE), pr = Math.floor((pl.y + pl.h / 2) / TILE);
    for (let y = pr - r; y <= pr + r; y++) {
      for (let c = pc - r; c <= pc + r; c++) {
        if (!world.map.active(c, y) || world.map.get(c, y) !== 'C') continue;
        world.map.set(c, y, '.');
        world.grantCoin(c, y);
      }
    }
  }

  function doShock(world, L) {
    const radius = SHOCK_BASE + ((L.landShock || 1) - 1) * SHOCK_PER;
    const pl = world.player;
    let n = 0;
    for (const e of world.enemies) {
      if (e.dead || Math.abs(e.x - pl.x) > radius || Math.abs(e.y - pl.y) > radius) continue;
      world.killEnemy(e, 200);
      n++;
    }
    if (n) {
      world.addShake(4, 2);
      world.addParticles(pl.x + 6, pl.y + pl.h, '#c9b4ff', 10, 2.2);
    }
  }

  function doBumpRadius(world, L, b) {
    const r = (L.bumpRadius || 0) * BUMP_TILES;
    if (r <= 0) return;
    const seen = b.bumpSeen || (b.bumpSeen = new Set());
    // 固定本帧初始快照：传播新产生的 bump 当帧标记为已见，避免逐帧连锁放大
    const initial = world.bumps.slice();
    for (const bump of initial) {
      const key = bump.col + ',' + bump.row;
      if (seen.has(key)) continue;
      seen.add(key);
      for (let y = bump.row - r; y <= bump.row + r; y++) {
        for (let c = bump.col - r; c <= bump.col + r; c++) {
          if (c === bump.col && y === bump.row) continue;
          if (!world.map.active(c, y)) continue;
          const tile = world.map.get(c, y);
          if (!E.BUMPABLE.has(tile)) continue;
          const before = world.bumps.length;
          world.onPlayerHead(world.player, tile, c, y);
          for (let i = before; i < world.bumps.length; i++) {
            const nb = world.bumps[i];
            seen.add(nb.col + ',' + nb.row);
          }
        }
      }
    }
    const live = new Set(world.bumps.map((x) => x.col + ',' + x.row));
    b.bumpSeen = new Set(Array.from(seen).filter((k) => live.has(k)));
  }

  // 固定步长末尾钩子：只读世界状态 + 调用既有 API，不改引擎判定
  function update(world, input) {
    const b = world.buffs;
    if (!b || !b.levels || !world.abyss) { if (global.Abyss) global.Abyss.onFrame(world); return; }
    const L = b.levels, pl = world.player;

    // 逐帧同步派生值：复活/快照恢复后也不会丢增益
    pl.coyoteBonusFrames = COYOTE_BASE + (L.coyote || 0) * COYOTE_BONUS;
    pl.jumpLimit = JUMP_LIMIT_BASE + (L.airJumpPlus || 0);
    pl.speedScale = 1 + (L.speedUp || 0) * SPEED_SCALE;
    pl.jumpScale = 1 + (L.jumpUp || 0) * JUMP_SCALE;

    const sw = world.phase ? world.phase.switches : 0;
    if (sw > b.lastSwitches) onPhaseEdge(world, L, b);
    b.lastSwitches = sw;

    if (b.prevGround && !pl.onGround) b.airBudget = (L.phaseAirJump || 0) * AIR_PER;
    if (!b.prevGround && pl.onGround && L.landShock) doShock(world, L);
    b.prevGround = pl.onGround;

    if (L.comboShield) {
      if (pl.combo >= 3 && !b.comboShieldGiven) {
        b.shield = Math.min(L.comboShield, (b.shield || 0) + 1);
        b.comboShieldGiven = true;
      }
      if (pl.combo < 3) b.comboShieldGiven = false;
    }

    if (L.throwCool && pl.throwCooldown > 0) {
      pl.throwCooldown = Math.max(0, pl.throwCooldown - L.throwCool * THROW_SCALE);
    }
    if (L.phaseBuffer && input && input.pressed && input.pressed('phase') && world.phase) {
      world.phase.buffer = Math.max(world.phase.buffer,
        (global.Phase ? global.Phase.BUFFER_FRAMES : 5) + L.phaseBuffer * COYOTE_BONUS);
    }

    doMagnet(world, L);
    doBumpRadius(world, L, b);

    if (b.lastScore == null) b.lastScore = world.score;
    if (L.scoreMult && world.score > b.lastScore) {
      world.score += Math.floor((world.score - b.lastScore) * L.scoreMult * SCORE_SCALE);
    }
    b.lastScore = world.score;
    if (b.lastCoins == null) b.lastCoins = world.coinsCollected;
    if (L.coinScore && world.coinsCollected > b.lastCoins) {
      world.addScore((world.coinsCollected - b.lastCoins) * 100 * L.coinScore * COIN_SCORE_SCALE);
    }
    b.lastCoins = world.coinsCollected;

    if (global.Abyss) global.Abyss.onFrame(world);
  }

  global.AbyssBuffs = {
    POOL, BY_ID, levels, combos, attach, recompute, apply,
    absorbHit, onRoom, update
  };
})(typeof window !== 'undefined' ? window : globalThis);
