// A+B 包回归：吸附粒子 / 星币顿帧 / 幸运砖保底与星尘 / 连踩断档提示 / 结算徽章
// 用法：node tests/juice.js
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(90);
  const W = h.window;
  const Game = W.Game;
  const T = W.Config.TUNING;

  Game.save.selectedCharacter = 'lulu';
  Game.save.currentLevel = 0;
  h.click('btn-continue');
  ok('进入 1-1', Game.state === 'playing' && !!Game.world, 'state=' + Game.state);
  const world = Game.world;
  const p = world.player;

  console.log('== 1. 拾取吸附粒子 ==');
  const n0 = world.flyers.length;
  world.grantCoin(10, 8);
  ok('收金币生成 1 个吸附粒子', world.flyers.length === n0 + 1, world.flyers.length + ' 个');
  ok('吸附粒子不改变玩家位置', p.x === world.player.x && p.vx === world.player.vx);
  for (let i = 0; i < 40; i++) world.grantCoin(11, 8);
  ok('粒子数量封顶在 juiceFlyerMax', world.flyers.length <= T.juiceFlyerMax, world.flyers.length + ' 个');
  ok('粒子在 juiceFlyerLife 帧内全部回收', (() => {
    h.tick(T.juiceFlyerLife + 2);
    return world.flyers.length === 0;
  })(), world.flyers.length + ' 个残留');
  W.Config.FEATURES.JUICE = false;
  const n1 = world.flyers.length;
  world.grantCoin(12, 8);
  ok('关闭 JUICE 开关后不再生成粒子', world.flyers.length === n1, world.flyers.length + ' 个');
  W.Config.FEATURES.JUICE = true;

  console.log('== 2. 星币顿帧 ==');
  const s = world.mech.starCoins[0];
  if (s && !s.got) {
    world.realm = s.layer === 'B' ? 'B' : 'A';
    p.x = s.x * 16 + 8 - p.w / 2;
    p.y = s.y * 16 + 8 - p.h / 2;
    p.vx = 0; p.vy = 0;
    world.hitStop = 0;
    h.tick(1);
    ok('拾取星币触发顿帧（2–3 帧）', world.hitStop >= 2 && world.hitStop <= T.juiceStarHitStop,
      'hitStop=' + world.hitStop);
    ok('星币计数增加', world.mech.gotCount >= 1, 'got=' + world.mech.gotCount);
    ok('星币生成吸附粒子', world.flyers.length > 0, world.flyers.length + ' 个');
  } else {
    ok('1-1 星币可定位', false, '未找到可拾取星币');
  }

  console.log('== 3. 幸运砖：随机 + 保底 + 星尘入账 ==');
  const dust0 = W.Meta.balance();
  const oldChance = T.luckyBrickChance;
  T.luckyBrickChance = 0;            // 关掉随机，只验证保底路径
  world.luckyPity = 0;
  for (let i = 0; i < T.luckyBrickPity - 1; i++) world.tryLuckyBrick(10, 8);
  ok('保底前累计未中次数正确', world.luckyPity === T.luckyBrickPity - 1, 'pity=' + world.luckyPity);
  ok('保底前未发放星尘', W.Meta.balance() === dust0, W.Meta.balance() + ' vs ' + dust0);
  world.tryLuckyBrick(10, 8);
  ok('第 ' + T.luckyBrickPity + ' 次必出并清零计数', world.luckyPity === 0, 'pity=' + world.luckyPity);
  ok('幸运砖星尘入账', W.Meta.balance() === dust0 + T.luckyStardust,
    W.Meta.balance() + ' vs ' + (dust0 + T.luckyStardust));
  T.luckyBrickChance = oldChance;
  const before2 = W.Meta.balance();
  W.Config.FEATURES.LUCKY_BRICK = false;
  world.luckyPity = T.luckyBrickPity - 1;
  world.tryLuckyBrick(10, 8);
  ok('关闭 LUCKY_BRICK 后不发放星尘且不推进保底',
    W.Meta.balance() === before2 && world.luckyPity === T.luckyBrickPity - 1,
    'dust=' + W.Meta.balance() + ' pity=' + world.luckyPity);
  W.Config.FEATURES.LUCKY_BRICK = true;

  // 每局上限：防止重玩同一关无限刷星尘
  const dustCap = W.Meta.balance();
  world.luckyHits = 0;
  world.luckyPity = T.luckyBrickPity - 1;
  const oldChance2 = T.luckyBrickChance;
  T.luckyBrickChance = 1;            // 必中，快速打满上限
  for (let i = 0; i < T.luckyBrickMaxPerRun + 5; i++) {
    world.luckyPity = T.luckyBrickPity - 1;
    world.tryLuckyBrick(10, 8);
  }
  T.luckyBrickChance = oldChance2;
  ok('每局幸运砖最多命中 ' + T.luckyBrickMaxPerRun + ' 次',
    world.luckyHits === T.luckyBrickMaxPerRun, 'hits=' + world.luckyHits);
  ok('上限后星尘只增加 ' + (T.luckyBrickMaxPerRun * T.luckyStardust) + ' 枚',
    W.Meta.balance() === dustCap + T.luckyBrickMaxPerRun * T.luckyStardust,
    (W.Meta.balance() - dustCap) + ' 枚');

  console.log('== 4. 连踩断档提示 ==');
  // 放到出生点并自由下落，确保 onGround 由真实碰撞判定为真
  p.x = world.def.spawn.col * 16;
  p.y = world.def.spawn.row * 16 - p.h - 8;
  p.vx = 0; p.vy = 0;
  h.tick(45);
  ok('玩家已落到地面', p.onGround === true, 'onGround=' + p.onGround + ' y=' + p.y.toFixed(1));
  p.combo = 5;
  world.maxCombo = 7;
  world.popups.length = 0;
  h.tick(2);
  ok('落地时提示本次与最佳差距', world.popups.some((q) => /最佳 x7/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无 popup');
  ok('提示后连踩清零', p.combo === 0, 'combo=' + p.combo);
  world.popups.length = 0;
  p.combo = 2;
  p.onGround = true;
  h.tick(2);
  ok('低于 comboBreakMin 不提示（防刷屏）', !world.popups.some((q) => /连踩 x2/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无 popup');

  console.log('== 5. 结算徽章 ==');
  ok('结算面板含 3 个徽章元素', ['badge-record', 'badge-perfect', 'badge-nodeath']
    .every((id) => h.byId.has(id)), ['badge-record', 'badge-perfect', 'badge-nodeath']
    .filter((id) => !h.byId.has(id)).join(','));
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  ok('徽章有弹入动画', /@keyframes badgeIn/.test(css));
  const mainSrc2 = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
  ok('结算处按条件切换徽章', /badge-record[\s\S]{0,80}badge-perfect[\s\S]{0,80}badge-nodeath/.test(mainSrc2));

  ok('全程无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 3).join(' | '));
  ok('主循环存活', h.hasPendingFrame);

  h.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
