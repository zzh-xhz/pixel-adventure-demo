(function (global) {
  'use strict';

  const E = global.Engine;
  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = E.TILE;

  const FLOAT_FRAMES = Math.ceil(P(T.floatMs, 250) / P(T.FRAME_MS, 1000 / 60));
  const FLOAT_SCALE = P(T.floatFallScale, 0.55);
  const AIR_JUMP_MAX = P(T.airJumpMaxPerAir, 1);
  const RADIUS = P(T.shatterRadius, 1);
  const BRITTLE = P(T.shatterTile, 'B');
  const PARTICLES = P(T.shatterParticleCount, 6);
  const CHARACTER_IDS = ['lulu', 'lumei', 'niuniu'];

  // 每关推荐角色：按该关的核心解法匹配，只作选关信息，不锁角色
  const RECOMMEND = {
    1: 'lulu', 2: 'lumei', 3: 'niuniu', 4: 'lumei', 5: 'lulu', 6: 'niuniu',
    7: 'lulu', 8: 'lumei', 9: 'lumei', 10: 'niuniu', 11: 'niuniu', 12: 'lulu'
  };

  function nameOf(id) {
    const cs = global.Entities && global.Entities.CHARACTERS;
    return (cs && cs[id] && cs[id].name) || '噜噜';
  }

  // JSON 外置后以关卡的 recommendedRole 为准；旧 def 才回退到 v8 映射
  function recommendFor(level) {
    const id = level && level.recommendedRole;
    return CHARACTER_IDS.indexOf(id) >= 0 ? id : (RECOMMEND[level && level.id] || 'lulu');
  }

  // 切界成功时按角色派发解法；回滚与受击硬直不会走到这里
  function onPhaseSuccess(world) {
    if (world && world.addChain) world.addChain('phase');
    if (F.ROLE_COUPLING === false) return;
    const pl = world.player;
    if (!pl || pl.dead) return;
    switch (pl.char.id) {
      case 'lulu': grantFloat(pl); break;
      case 'lumei': grantAirJump(pl); break;
      case 'niuniu': shatter(world, pl); break;
      default: break;
    }
  }

  // 噜噜：0.25s 悬浮窗口，但受「每次离地预算」约束，反复切界不能无限悬浮
  function grantFloat(pl) {
    if (pl.onGround) return;
    pl.floatFrames = Math.min(FLOAT_FRAMES, pl.floatBudgetThisAir);
  }

  // 噜妹：返还一次空中跳，库存最多 1 次；本次离地已消费过则不再返还
  function grantAirJump(pl) {
    if (pl.onGround || pl.airJumpUsedThisAir >= AIR_JUMP_MAX) return;
    pl.airJumpRefresh = true;
  }

  // 牛牛：震碎周围 1 格内的 brittle 砖。grid 单份、两界共享，set 后 A/B 同时生效
  function shatter(world, pl, radius) {
    const rad = radius == null ? RADIUS : Math.max(0, Math.min(4, radius));
    const pc = Math.floor((pl.x + pl.w / 2) / TILE);
    const pr = Math.floor((pl.y + pl.h / 2) / TILE);
    let n = 0;
    for (let r = pr - rad; r <= pr + rad; r++) {
      for (let c = pc - rad; c <= pc + rad; c++) {
        if (world.map.get(c, r) !== BRITTLE) continue;
        world.map.set(c, r, '.');
        world.addParticles(c * TILE + 8, r * TILE + 8, '#c86a2c', PARTICLES, 2);
        n++;
      }
    }
    if (n) {
      world.game.audio.play('break');
      world.addShake(3, 2);
    }
  }

  function recordClear(save, idx, charId) {
    if (!save || !save.clearedBy || !save.clearedBy[idx]) return;
    if (CHARACTER_IDS.indexOf(charId) < 0) return;
    save.clearedBy[idx][charId] = true;
  }

  function clearedNames(save, idx) {
    const row = save && save.clearedBy && save.clearedBy[idx];
    if (!row) return '—';
    const names = CHARACTER_IDS.filter((id) => row[id]).map(nameOf);
    return names.length ? names.join('/') : '—';
  }

  global.Role = {
    onPhaseSuccess, grantFloat, grantAirJump, shatter, recordClear,
    recommendFor, nameOf, clearedNames,
    CHARACTER_IDS, FLOAT_FRAMES, FLOAT_SCALE, AIR_JUMP_MAX
  };
})(typeof window !== 'undefined' ? window : globalThis);
