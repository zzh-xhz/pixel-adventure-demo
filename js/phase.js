(function (global) {
  'use strict';

  const E = global.Engine;
  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = E.TILE;
  const FRAME_MS = P(T.FRAME_MS, 1000 / 60);
  const BUFFER_FRAMES = Math.ceil(P(T.phaseBufferMs, 80) / FRAME_MS);
  const STEP = P(T.ejectStepPx, 6);
  const MAX_FRAMES = P(T.ejectMaxFrames, 12);
  const INVULN = P(T.ejectInvulnFrames, 24);
  const HINT_RANGE = P(T.hintRange, 96);
  const HINT_FRAMES = P(T.hintFrames, 120);

  // 双界状态机：只改变 map.realm / world.realm，不碰玩家坐标、速度、动画帧
  function attach(world) {
    world.realm = 'A';
    world.map.setRealm('A');
    // JSON 外置后关卡通过 A/B 归属声明双界几何，不一定再带教学段；两者任一存在即启用切界
    const hasLayers = !!(world.map.layerGrid && world.map.layerGrid.some((row) =>
      row && row.some((l) => l === 'A' || l === 'B')));
    world.phase = {
      enabled: !!(F.PHASE_SHIFT !== false && (hasLayers ||
        (world.phaseSegments && world.phaseSegments.length))),
      buffer: 0,          // 预输入缓冲（帧）
      hitStun: 0,         // 受击硬直
      eject: null,         // 冲突推出状态
      invert: 0,           // 全屏反色剩余帧
      hinted: false,       // 呼吸高亮是否已触发过
      hintFrames: 0,
      switches: 0,
      fails: 0
    };
    const audio = world.game && world.game.audio;
    if (audio && audio.setRealm) audio.setRealm('A');
  }

  function rectTiles(x, y, w, h) {
    const c0 = Math.floor(x / TILE), c1 = Math.floor((x + w - 0.001) / TILE);
    const r0 = Math.floor(y / TILE), r1 = Math.floor((y + h - 0.001) / TILE);
    return { c0, c1, r0, r1 };
  }

  // 返回第一个重叠的实心格；没有重叠返回 null
  function firstSolid(world, box) {
    const b = rectTiles(box.x, box.y, box.w, box.h);
    for (let r = b.r0; r <= b.r1; r++) {
      for (let c = b.c0; c <= b.c1; c++) if (world.map.isSolid(c, r)) return { c, r };
    }
    return null;
  }

  function solidCount(world, box) {
    const b = rectTiles(box.x, box.y, box.w, box.h);
    let n = 0;
    for (let r = b.r0; r <= b.r1; r++) {
      for (let c = b.c0; c <= b.c1; c++) if (world.map.isSolid(c, r)) n++;
    }
    return n;
  }

  // 最近空隙：取四条边界中距离最小的方向，每帧位移上限 STEP 像素
  function nearestGap(world, pl, hit) {
    const opts = [
      { dx: hit.c * TILE - (pl.x + pl.w), dy: 0 },
      { dx: (hit.c + 1) * TILE - pl.x, dy: 0 },
      { dx: 0, dy: hit.r * TILE - (pl.y + pl.h) },
      { dx: 0, dy: (hit.r + 1) * TILE - pl.y }
    ];
    opts.sort((a, b) => Math.abs(a.dx + a.dy) - Math.abs(b.dx + b.dy));
    const before = solidCount(world, pl);
    for (const o of opts) {
      const dx = E.clamp(o.dx, -STEP, STEP);
      const dy = E.clamp(o.dy, -STEP, STEP);
      const probe = { x: pl.x + dx, y: pl.y + dy, w: pl.w, h: pl.h };
      if (solidCount(world, probe) < before) return { dx, dy };
    }
    const f = opts[0];
    return { dx: E.clamp(f.dx, -STEP, STEP), dy: E.clamp(f.dy, -STEP, STEP) };
  }

  function canSwitch(world) {
    const s = world.phase, pl = world.player;
    if (!s || !s.enabled || F.PHASE_SHIFT === false) return false;
    if (world.hitStop > 0 || s.hitStun > 0) return false;           // 受击硬直
    if (world.status !== 'playing' || !pl || pl.dead) return false;
    if (s.eject) return false;                                    // 推出中不二次切换
    return true;
  }

  function feedback(world, realm) {
    const s = world.phase, audio = world.game && world.game.audio;
    s.switches++;
    s.invert = P(T.invertFrames, 3);
    world.addShake(P(T.invertFrames, 3), P(T.shakePx, 2));
    if (audio) {
      if (audio.play) audio.play('phase');
      if (audio.crossFade) audio.crossFade(realm, P(T.fadeMs, 120));
    }
    // 只在切界成功（含 eject 成功）时派发角色解法，回滚路径不会走到这里
    if (global.Role) global.Role.onPhaseSuccess(world);
  }

  function doSwitch(world) {
    const s = world.phase, pl = world.player;
    const from = world.realm;
    const to = from === 'A' ? 'B' : 'A';
    const before = { x: pl.x, y: pl.y, vx: pl.vx, vy: pl.vy, anim: pl.anim, onGround: pl.onGround };

    world.map.setRealm(to);
    world.realm = to;

    const hit = firstSolid(world, pl);
    if (!hit) { feedback(world, to); return; }

    // phase_eject：期间无敌 + 限速推出，失败回滚，绝不直接致死
    s.eject = { frames: 0, from: from, to: to, before: before };
    pl.invuln = Math.max(pl.invuln, INVULN);
  }

  function updateEject(world) {
    const s = world.phase, e = s.eject, pl = world.player;
    e.frames++;
    const hit = firstSolid(world, pl);
    if (hit) {
      const step = nearestGap(world, pl, hit);
      pl.x += step.dx;
      pl.y += step.dy;
    }
    pl.invuln = Math.max(pl.invuln, INVULN);

    if (!firstSolid(world, pl)) {
      s.eject = null;
      feedback(world, e.to);
      return;
    }
    if (e.frames >= MAX_FRAMES) {
      // 回滚本次切换：层、界、坐标全部还原，速度/动画帧本就未被改动
      world.map.setRealm(e.from);
      world.realm = e.from;
      pl.x = e.before.x; pl.y = e.before.y;
      pl.vx = e.before.vx; pl.vy = e.before.vy;
      pl.anim = e.before.anim; pl.onGround = e.before.onGround;
      s.eject = null;
      s.fails++;
      const audio = world.game && world.game.audio;
      if (audio && audio.play) audio.play('phaseFail');
    }
  }

  function updateHint(world) {
    const s = world.phase;
    if (!s.enabled || s.hinted) return;
    const seg = world.phaseSegments.find((g) => g.hint);
    if (!seg) return;
    if (Math.abs(world.player.x - seg.x * TILE) <= HINT_RANGE) {
      s.hinted = true;
      s.hintFrames = HINT_FRAMES;
    }
  }

  function update(world, input) {
    const s = world.phase;
    if (!s) return;
    if (s.hitStun > 0) s.hitStun--;
    if (s.invert > 0) s.invert--;
    if (s.hintFrames > 0) s.hintFrames--;
    if (!s.enabled) return;

    updateHint(world);
    if (s.eject) { updateEject(world); return; }

    const pressed = !!(input && input.pressed && input.pressed('phase'));
    const stunned = world.hitStop > 0 || s.hitStun > 0;
    if (pressed) {
      s.buffer = BUFFER_FRAMES;
      if (stunned) s.stunBuffered = true;   // 硬直期输入必须活到脱离硬直
    }
    if (s.stunBuffered) {
      if (stunned) return;                   // 硬直中不递减、不消费
      s.stunBuffered = false;                // 脱离硬直当帧立即消费
    }
    if (s.buffer > 0) {
      // 空中上升/下落/落地均可切，只受受击硬直限制
      if (canSwitch(world)) { s.buffer = 0; doSwitch(world); }
      else s.buffer--;
    }
  }

  global.Phase = { attach, update, canSwitch, doSwitch, firstSolid, BUFFER_FRAMES };
})(typeof window !== 'undefined' ? window : globalThis);
