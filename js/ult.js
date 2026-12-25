// 角色大招能量槽：击杀/收集/切界充能，满槽按「大」释放。
// 只组合既有 API（无敌、移速、碎砖、击杀），不修改任何物理常量与碰撞判定。
(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const MAX = P(T.ultMaxCharge, 100);
  const GAIN_STOMP = P(T.ultGainStomp, 12);
  const GAIN_COIN = P(T.ultGainCoin, 2);
  const GAIN_STAR = P(T.ultGainStar, 20);
  const GAIN_PHASE = P(T.ultGainPhase, 4);
  const DUR_LULU = P(T.ultLuluFrames, 300);
  const DUR_LUMEI = P(T.ultLumeiFrames, 480);
  const LUMEI_SPEED = P(T.ultLumeiSpeedScale, 1.35);
  const NIU_RADIUS = P(T.ultNiuniuRadiusPx, 72);
  const NIU_SHATTER = P(T.ultNiuniuShatterRadius, 2);

  function enabled() { return F.ULTIMATE !== false; }

  // 充能：死亡/释放中不累积；上限封顶
  function charge(world, n) {
    if (!enabled() || !world || !world.player) return;
    const p = world.player;
    if (p.dead || p.ultActive > 0) return;
    const cur = p.ultCharge || 0;
    if (cur >= MAX) return;
    p.ultCharge = Math.min(MAX, cur + (n || 0));
  }

  function chargeStomp(world) { charge(world, GAIN_STOMP); }
  function chargeCoin(world) { charge(world, GAIN_COIN); }
  function chargeStar(world) { charge(world, GAIN_STAR); }
  function chargePhase(world) { charge(world, GAIN_PHASE); }

  function tryActivate(world) {
    if (!enabled() || !world || !world.player) return false;
    const p = world.player;
    if (p.dead || (p.ultCharge || 0) < MAX || p.ultActive > 0) return false;
    const id = (p.char && p.char.id) || 'lulu';
    p.ultCharge = 0;
    if (id === 'lulu') {
      // 噜噜：守护结界，短时间无敌
      p.ultActive = DUR_LULU;
      p.ultChar = 'lulu';
      p.invuln = Math.max(p.invuln || 0, DUR_LULU);
      world.addPopup(p.x + p.w / 2, p.y - 18, '噜噜 · 守护结界', '#7ef08e', true);
    } else if (id === 'lumei') {
      // 噜妹：疾风步，短时间移速提升 + 空中跳上限 +1
      p.ultActive = DUR_LUMEI;
      p.ultChar = 'lumei';
      p.airJumpRefresh = true;
      p.airJumpUsedThisAir = 0;
      world.addPopup(p.x + p.w / 2, p.y - 18, '噜妹 · 疾风步', '#ff9ad8', true);
    } else {
      // 牛牛：崩地，震碎周围脆砖并清掉范围内敌人
      p.ultActive = 60;
      p.ultChar = 'niuniu';
      if (global.Role && global.Role.shatter) global.Role.shatter(world, p, NIU_SHATTER);
      let killed = 0;
      for (const e of world.enemies) {
        if (e.dead) continue;
        if (Math.abs(e.x - p.x) <= NIU_RADIUS && Math.abs(e.y - p.y) <= 56) {
          world.killEnemy(e, 300);
          killed++;
        }
      }
      world.addShake(8, 3);
      world.addPopup(p.x + p.w / 2, p.y - 18, '牛牛 · 崩地' + (killed ? ' x' + killed : ''), '#ffd84d', true);
    }
    world.addParticles(p.x + p.w / 2, p.y + p.h / 2, '#ffffff', 16, 3);
    world.addShake(5, 2);
    if (world.game && world.game.audio) world.game.audio.play('powerup');
    if (world.game && world.game.audio && world.game.audio.haptic) {
      const haptic = world.game.save && world.game.save.settings && world.game.save.settings.haptic;
      world.game.audio.haptic(haptic, 30);
    }
    return true;
  }

  // 每个固定步长调用：释放输入边沿 + 持续时间倒计时 + 切界充能
  function update(world, input) {
    if (!enabled() || !world || !world.player) return;
    const p = world.player;
    if (p.ultActive > 0) {
      p.ultActive--;
      if (p.ultActive === 0) p.ultChar = '';
    }
    if (world.phase) {
      const sw = world.phase.switches || 0;
      if (world.ultLastSwitches == null) world.ultLastSwitches = sw;
      if (sw > world.ultLastSwitches) {
        const delta = sw - world.ultLastSwitches;
        world.ultLastSwitches = sw;
        for (let i = 0; i < delta; i++) chargePhase(world);
      }
    }
    if (input && input.pressed && input.pressed('ult')) tryActivate(world);
  }

  // 给渲染层用的派生状态（避免 render 直接读 TUNING 细节）
  function speedScale(p) {
    return (p && p.ultActive > 0 && p.ultChar === 'lumei') ? LUMEI_SPEED : 1;
  }
  function extraAirJump(p) {
    return (p && p.ultActive > 0 && p.ultChar === 'lumei') ? 1 : 0;
  }

  global.Ult = {
    MAX, enabled, charge, chargeStomp, chargeCoin, chargeStar, chargePhase,
    tryActivate, update, speedScale, extraAirJump
  };
})(typeof window !== 'undefined' ? window : globalThis);
