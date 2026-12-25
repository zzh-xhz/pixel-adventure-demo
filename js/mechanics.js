(function (global) {
  'use strict';

  const E = global.Engine;
  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = E.TILE;
  const SIZE = P(T.starCoinSize, 10);
  const RADIUS = P(T.starCoinRadius, 9);
  const THROW_TILES = P(T.throwPlatformTiles, 3);
  const THROW_MAX = P(T.throwPlatformMax, 8);
  const THROW_SNAP = P(T.throwPlatformSnap, 16);
  const WIND_ACCEL = P(T.windAccel, 0.09);
  const WIND_MAX = P(T.windMaxSpeed, 3.2);
  const WIND_R = P(T.windRadiusCols, 7);
  const GATE_A = P(T.gatePeriodFrames, 180);
  const GATE_B = P(T.gatePeriodFramesB, 150);
  const GATE_ROWS = P(T.gateRows, 3);
  const GATE_GAP = P(T.gateGapCols, 2);
  const BOSS_ARENA = P(T.bossArenaCols, 20);
  const COMBO_AT = P(T.comboBonusAt, 3);
  const COMBO_BONUS = P(T.comboTimeBonusFrames, 120);

  const active = (layer, realm) => layer === 'both' || layer === realm;

  // 关卡新机制状态全部挂在 world.mech，不往 World 里堆字段
  function attach(world) {
    const def = world.def;
    const ents = (def.mechanicEntities || []).map((e) => Object.assign({}, e));
    const m = {
      // 每日挑战与深渊试炼只用双界碰撞，不叠四章机关与星币
      enabled: F.LEVEL_MECHANICS !== false && !def.daily && !def.abyss,
      mechanic: def.mechanic,
      bossSpec: def.bossSpec || null,
      weakLayer: def.bossSpec ? def.bossSpec.weakLayer : null,
      starCoins: (def.starCoins || []).map((s, i) => ({
        x: s.x, y: s.y, layer: s.layer, index: i, got: false
      })),
      gotCount: 0,
      pads: ents.filter((e) => e.type === 'throwPad'),
      winds: ents.filter((e) => e.type === 'wind'),
      gates: ents.filter((e) => e.type === 'phaseGate'),
      guards: ents.filter((e) => e.type === 'statueGuard'),
      bulletBosses: ents.filter((e) => e.type === 'bulletBoss' || e.type === 'coreBoss'),
      throwPlatforms: [],
      tracked: new Set(),
      gateCells: [],
      behindGuard: false,
      bossTimer: 0,
      bossStage: 1,
      comboRewarded: 0,
      hintFrame: -999
    };
    world.mech = m;
    if (!m.enabled) return;

    // Boss 血量/阶段由 JSON 决定；破绽层仅由 bossSpec.weakLayer 决定
    if (m.bossSpec && world.boss) {
      world.boss.hp = Math.max(1, m.bossSpec.hp);
      world.boss.maxHp = world.boss.hp;
      world.boss.stage = 1;
    }
    // 相位门：A 列与 B 列分别按不同周期开合，形成两界相位不同步的定时门
    for (const g of m.gates) {
      for (const [c, layer] of [[g.x, 'A'], [g.x + GATE_GAP, 'B']]) {
        for (let r = g.y; r < g.y + GATE_ROWS; r++) {
          if (c < 0 || c >= world.cols || r < 0 || r >= world.rows) continue;
          m.gateCells.push({
            c, r, layer, gate: g,
            tile: world.map.grid[r][c], origin: world.map.layerGrid[r][c]
          });
        }
      }
    }
  }

  function starCoinCount(world) {
    const m = world.mech;
    return m ? m.gotCount : 0;
  }

  // 扔出的物件消失时，在「另一界」留下可站立的单向平台
  function spawnThrowPlatform(world, f) {
    const m = world.mech;
    if (!m.pads.length) return;
    const other = f._mechRealm === 'A' ? 'B' : 'A';
    const c = Math.round((f._mx + (f.w || 5) / 2) / THROW_SNAP);
    const r = Math.round((f._my + (f.h || 5) / 2) / THROW_SNAP);
    const x = (c - Math.floor(THROW_TILES / 2)) * THROW_SNAP;
    const y = r * THROW_SNAP - 4;
    if (x < 0 || x > world.cols * THROW_SNAP || y < 0 || y > E.HEIGHT) return;
    const pl = {
      x, y, w: THROW_TILES * THROW_SNAP, h: 8,
      axis: 'x', range: 0, speed: 0, phase: 0,
      layer: other, dx: 0, dy: 0, thrown: true
    };
    world.platforms.push(pl);
    m.throwPlatforms.push(pl);
    if (m.throwPlatforms.length > THROW_MAX) {
      const old = m.throwPlatforms.shift();
      const i = world.platforms.indexOf(old);
      if (i >= 0) world.platforms.splice(i, 1);
    }
    world.addParticles(x + THROW_TILES * THROW_SNAP / 2, y, '#c9b4ff', 8, 2);
    if (world.game.audio && world.game.audio.play) world.game.audio.play('phase');
  }

  function updateGates(world) {
    const m = world.mech;
    // 机关触发间隔按世界快照里的难度系数缩放，基础周期不变
    const scale = world.periodScale || 1;
    const gateA = Math.round(GATE_A * scale), gateB = Math.round(GATE_B * scale);
    for (const cell of m.gateCells) {
      const g = cell.gate;
      const closed = cell.layer === 'A'
        ? Math.floor((world.frame + P(g.offsetA, 0)) / gateA) % 2 === 0
        : Math.floor((world.frame + P(g.offsetB, 0)) / gateB) % 2 === 0;
      const t = closed ? 'S' : cell.tile;
      const l = closed ? cell.layer : cell.origin;
      if (world.map.grid[cell.r][cell.c] !== t) world.map.grid[cell.r][cell.c] = t;
      if (world.map.layerGrid[cell.r][cell.c] !== l) world.map.layerGrid[cell.r][cell.c] = l;
    }
  }

  function updateBossBullets(world) {
    const m = world.mech, b = world.boss, p = world.player;
    if (!b || b.dead || !m.bulletBosses.length) return;
    if (Math.abs(p.x - b.x) > BOSS_ARENA * TILE) return;
    const ratio = b.hp / (b.maxHp || b.hp || 1);
    m.bossStage = ratio > 0.66 ? 1 : (ratio > 0.33 ? 2 : 3);
    b.stage = m.bossStage;
    const scale = world.periodScale || 1;
    const period = Math.max(40, (P(T.bossBulletPeriod, 90) - (m.bossStage - 1) * 17) * scale);
    m.bossTimer--;
    if (m.bossTimer > 0) return;
    m.bossTimer = Math.min(period, (P(T.bossBulletPeriodFast, 55) + (3 - m.bossStage) * 17) * scale);
    const dir = p.x > b.x ? 1 : -1;
    const bx = b.x + (dir > 0 ? 24 : -6), by = b.y + 12;
    const count = m.bossStage === 1 ? 1 : (m.bossStage === 2 ? 3 : 5);
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 0.42;
      world.bullets.push({
        x: bx, y: by, w: 6, h: 6,
        vx: dir * (1.8 + m.bossStage * 0.25),
        vy: spread * 1.5, life: 150
      });
    }
    if (m.bossStage === 3) {
      // 第三阶段追加天降落弹，逼出切界走位
      world.bullets.push({ x: p.x + 4, y: 30, w: 6, h: 6, vx: 0, vy: 2.2, life: 110 });
    }
  }

  function update(world, input) {
    const m = world.mech;
    if (!m || !m.enabled || world.status !== 'playing') return;
    const p = world.player;

    // 三枚星币：只在所属界可见可拾，捡到后不再刷新
    for (const s of m.starCoins) {
      if (s.got || !active(s.layer, world.realm)) continue;
      const cx = s.x * TILE + TILE / 2, cy = s.y * TILE + TILE / 2;
      if (Math.abs(p.x + p.w / 2 - cx) < RADIUS && Math.abs(p.y + p.h / 2 - cy) < RADIUS) {
        s.got = true;
        m.gotCount++;
        world.addScore(800, cx, cy - 8);
        world.addPopup(cx, cy - 14, '星币 ' + m.gotCount + '/3', '#ffd84d', true);
        world.addParticles(cx, cy, '#ffe066', 12, 2.4);
        world.addShake(4, 1.6);
        world.spawnFlyer(cx, cy, 'star');
        world.hitStop = Math.max(world.hitStop, P(T.juiceStarHitStop, 3));
        if (world.addChain) world.addChain('star');
        if (global.Ult) global.Ult.chargeStar(world);
        if (world.game.audio) world.game.audio.play('coin');
      }
    }

    // 投掷物追踪：上一帧存在、这一帧消失即视为落点
    const seen = new Set();
    for (const f of world.projectiles) {
      if (f._mechRealm == null) f._mechRealm = world.realm;
      f._mx = f.x; f._my = f.y;
      seen.add(f);
    }
    for (const old of m.tracked) if (!seen.has(old)) spawnThrowPlatform(world, old);
    m.tracked = seen;

    // 风向区：按 JSON 中的 dir 施加水平加速度
    if (!p.dead) {
      for (const w of m.winds) {
        if (!active(w.layer, world.realm)) continue;
        if (Math.abs(p.x / TILE - w.x) > WIND_R) continue;
        p.vx = E.clamp(p.vx + (w.dir || 1) * WIND_ACCEL, -WIND_MAX, WIND_MAX);
      }
    }

    updateGates(world);

    // 石像守卫：必须切界绕到其身后才可破防
    if (m.bossSpec && m.bossSpec.type === 'statue' && world.boss) {
      const b = world.boss;
      if (!m.behindGuard && p.x > b.x + 8 && world.phase && world.phase.switches > 0) {
        m.behindGuard = true;
        world.addPopup(b.x + 12, b.y - 16, '破绽!', '#c9b4ff', true);
        world.game.audio.play('phase');
      }
    }

    updateBossBullets(world);

    // 连踩补时：第 4 章「连踩 + 限时」的正反馈，每档只奖励一次
    if (world.maxCombo >= COMBO_AT && m.comboRewarded < world.maxCombo - COMBO_AT + 1) {
      m.comboRewarded++;
      world.timeLeft += COMBO_BONUS;
      world.addPopup(p.x + 6, p.y - 18, '连踩 +2 秒!', '#7ef08e', true);
    }
  }

  // 破绽仅在 B 界暴露：非破绽界任何伤害来源都不扣血
  function canDamageBoss(world) {
    const m = world.mech;
    if (!m || !m.enabled) return true;
    if (m.weakLayer && m.weakLayer !== 'both' && world.realm !== m.weakLayer) {
      if (world.frame - m.hintFrame > 60 && world.boss) {
        m.hintFrame = world.frame;
        world.addPopup(world.boss.x + 12, world.boss.y - 16, '护盾', '#c9b4ff');
      }
      return false;
    }
    if (m.bossSpec && m.bossSpec.type === 'statue' && !m.behindGuard) return false;
    return true;
  }

  // 检查点复活：关内进度（星币/金币/检查点/投掷平台/Boss 血量）全部保留
  function onRespawn(world) {
    const m = world.mech;
    if (!m) return;
    world.bullets.length = 0;
    world.projectiles.length = 0;
    m.tracked.clear();
    world.particles.length = 0;
    if (world.phase) { world.phase.eject = null; world.phase.hitStun = 0; }
  }

  function draw(ctx, world, cam) {
    const m = world.mech;
    if (!m || !m.enabled) return;
    const R = global.Render;
    if (!R) return;
    // 星币：激活界全亮，非激活界只留 25% 轮廓（无文字提示，靠视觉引导切界）
    for (const s of m.starCoins) {
      if (s.got) continue;
      const x = s.x * TILE + 3 - cam, y = s.y * TILE + 3;
      const on = active(s.layer, world.realm);
      ctx.save();
      ctx.globalAlpha = on ? 1 : 0.25;
      R.rect(ctx, x, y, SIZE, SIZE, on ? '#ffd84d' : '#8c7bb8');
      if (on) {
        R.rect(ctx, x + 2, y + 1, SIZE - 4, SIZE - 2, '#ff9a3c');
        R.rect(ctx, x + 1, y + 2, SIZE - 2, SIZE - 4, '#ff9a3c');
        R.rect(ctx, x + 4, y + 4, 2, 2, '#fff8d0');
      }
      ctx.restore();
    }
    // 扔点标记 / 风向箭头：不用文字，靠图形告知机制位置
    for (const e of m.pads) {
      if (!active(e.layer, world.realm)) continue;
      const x = e.x * TILE + 4 - cam, y = e.y * TILE - 12;
      R.rect(ctx, x, y + 3, 8, 3, '#8cf0ff');
      R.rect(ctx, x + 3, y, 3, 9, '#8cf0ff');
    }
    for (const e of m.winds) {
      if (!active(e.layer, world.realm)) continue;
      const x = e.x * TILE - cam, y = e.y * TILE + 2;
      const d = e.dir || 1;
      for (let i = 0; i < 3; i++) {
        ctx.save(); ctx.globalAlpha = 0.45;
        R.rect(ctx, x + i * 7 * d, y + (i % 2) * 5, 5, 2, '#b9e8ff');
        ctx.restore();
      }
    }
    // 破绽环：只在指定界显示，切错界看不到
    const b = world.boss;
    if (b && !b.dead && m.weakLayer && m.weakLayer !== 'both' && world.realm === m.weakLayer) {
      R.rect(ctx, b.x - cam + 6, b.y + 6, 12, 12, '#ff6b2c');
      R.rect(ctx, b.x - cam + 9, b.y + 9, 6, 6, '#fff8d0');
    }
  }

  global.Mechanics = { attach, update, canDamageBoss, onRespawn, draw, starCoinCount };
})(typeof window !== 'undefined' ? window : globalThis);
