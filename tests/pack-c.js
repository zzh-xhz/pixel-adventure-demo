// C 包回归：完美连段 / 角色大招能量槽 / 深渊贪婪之门
// 用法：node tests/pack-c.js
'use strict';

const { createHarness } = require('./harness');

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

async function enterLevel(h, charId, idx) {
  const Game = h.window.Game;
  Game.state = 'menu';
  Game.world = null;
  Game.save.selectedCharacter = charId;
  Game.save.currentLevel = idx == null ? 0 : idx;
  Game.save.lives = 3;
  h.click('btn-continue');
  return Game.state === 'playing' && !!Game.world;
}

function pressUlt(h) {
  const I = h.window.Engine.Input;
  h.tick(1);              // 预热固定步长累加器，确保按键帧一定执行到 step
  I.keyboard.ult = true;
  I.sync();
  h.tick(2);
  I.keyboard.ult = false;
  I.sync();
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(120);
  const W = h.window, Game = W.Game;
  const T = W.Config.TUNING;

  console.log('== 1. 完美连段 ==');
  ok('进入 1-1', await enterLevel(h, 'lulu', 0), 'state=' + Game.state);
  let world = Game.world;
  const score0 = world.score;
  world.addChain('stomp');
  world.addChain('stomp');
  world.addChain('stomp');
  ok('连续 3 次动作累积连段', world.chainCount === 3 && world.chainBest === 3,
    'count=' + world.chainCount + ' best=' + world.chainBest);
  ok('连段刷新窗口为 chainWindowFrames', world.chainTimer === T.chainWindowFrames,
    'timer=' + world.chainTimer);
  const expected = Math.floor(3 * T.chainBonusPerHit * 1);
  world.chainTimer = 1;
  world.updateChain();
  ok('断档时结算连段加成', world.score === score0 + expected && world.chainCount === 0,
    'score ' + score0 + '→' + world.score + ' 期望 +' + expected + ' count=' + world.chainCount);
  ok('断档结算给出连段弹字', world.popups.some((q) => /连段 x3/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  world.chainCount = 0;
  world.chainBest = 0;
  const score1 = world.score;
  world.addChain('stomp');
  world.addChain('stomp');
  world.chainTimer = 1;
  world.updateChain();
  ok('低于 chainMin 不结算奖励', world.score === score1, 'score=' + world.score);

  W.Config.FEATURES.PERFECT_CHAIN = false;
  world.addChain('stomp');
  ok('关闭 PERFECT_CHAIN 后不累积', world.chainCount === 0, 'count=' + world.chainCount);
  W.Config.FEATURES.PERFECT_CHAIN = true;

  console.log('== 2. 角色大招能量槽 ==');
  ok('初始能量为 0', world.player.ultCharge === 0, 'charge=' + world.player.ultCharge);
  world.grantCoin(10, 8);
  ok('收金币充能', world.player.ultCharge === T.ultGainCoin, 'charge=' + world.player.ultCharge);
  world.player.ultCharge = 0;
  world.killEnemy(world.makeEnemy('walker', 10, 12), 200);
  ok('击杀充能', world.player.ultCharge === T.ultGainStomp, 'charge=' + world.player.ultCharge);

  world.player.ultCharge = T.ultMaxCharge;
  pressUlt(h);
  ok('满槽按大招触发（噜噜·守护结界）', world.player.ultActive > 0 && world.player.ultChar === 'lulu',
    'active=' + world.player.ultActive + ' char=' + world.player.ultChar);
  ok('释放后清空能量槽', world.player.ultCharge === 0, 'charge=' + world.player.ultCharge);
  ok('噜噜大招给无敌帧', world.player.invuln >= T.ultLuluFrames - 2, 'invuln=' + world.player.invuln);
  ok('释放期间不再充能', (() => {
    world.grantCoin(10, 8);
    return world.player.ultCharge === 0;
  })(), 'charge=' + world.player.ultCharge);
  ok('大招弹字提示', world.popups.some((q) => /守护结界/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  // 噜妹：疾风步
  ok('切换到噜妹关卡', await enterLevel(h, 'lumei', 0), 'state=' + Game.state);
  world = Game.world;
  world.player.ultCharge = T.ultMaxCharge;
  pressUlt(h);
  ok('噜妹大招激活', world.player.ultActive > 0 && world.player.ultChar === 'lumei',
    'active=' + world.player.ultActive + ' char=' + world.player.ultChar);
  ok('噜妹大招提升移速', W.Ult.speedScale(world.player) === T.ultLumeiSpeedScale,
    String(W.Ult.speedScale(world.player)));
  ok('噜妹大招空中跳上限 +1', W.Ult.extraAirJump(world.player) === 1,
    String(W.Ult.extraAirJump(world.player)));
  world.player.ultActive = 1;
  h.tick(2);
  ok('持续时间结束后增益归零', W.Ult.speedScale(world.player) === 1 &&
    W.Ult.extraAirJump(world.player) === 0 && world.player.ultChar === '',
    'speed=' + W.Ult.speedScale(world.player) + ' air=' + W.Ult.extraAirJump(world.player));

  // 牛牛：崩地
  ok('切换到牛牛关卡', await enterLevel(h, 'niuniu', 0), 'state=' + Game.state);
  world = Game.world;
  const p = world.player;
  const ec = Math.floor(p.x / 16) + 2;
  const er = Math.floor((p.y + p.h) / 16) - 1;
  const near = world.makeEnemy('walker', ec, er);
  world.enemies.push(near);
  p.ultCharge = T.ultMaxCharge;
  pressUlt(h);
  ok('牛牛大招击杀范围内敌人', near.dead === true, 'dead=' + near.dead);
  ok('牛牛大招有屏震与粒子', world.shake > 0 && world.particles.length > 0,
    'shake=' + world.shake + ' particles=' + world.particles.length);

  // 关闭开关
  W.Config.FEATURES.ULTIMATE = false;
  world.player.ultCharge = T.ultMaxCharge;
  world.player.ultActive = 0;
  pressUlt(h);
  ok('关闭 ULTIMATE 后无法释放', world.player.ultActive === 0, 'active=' + world.player.ultActive);
  W.Config.FEATURES.ULTIMATE = true;

  // 输入与触屏按钮
  ok('触屏大招按钮存在且绑定 data-key', (() => {
    const b = h.byId.get('btn-ult');
    return !!b && b.getAttribute('data-key') === 'ult';
  })());
  h.key('KeyR', true);
  ok('键盘 R 映射到大招', W.Engine.Input.keyboard.ult === true, String(W.Engine.Input.keyboard.ult));
  h.key('KeyR', false);
  ok('松开 R 后复位', W.Engine.Input.keyboard.ult === false, String(W.Engine.Input.keyboard.ult));

  console.log('== 3. 深渊贪婪之门 ==');
  W.Game.state = 'menu'; W.Game.world = null;
  h.click('btn-abyss');
  h.click('btn-abyss-start');
  ok('深渊开局', Game.abyss.active && !!Game.world, 'state=' + Game.state);
  const run = Game.abyss.run;
  run.pendingChoices = ['coyote'];
  run.event = 'buffChoice';
  h.tick(1);
  ok('进入三选一界面', Game.state === 'buff', 'state=' + Game.state);
  const choicesEl = h.byId.get('abyss-choices');
  const greedBtn = (choicesEl.children || []).find((c) =>
    (c.children || []).some((x) => /贪婪之门/.test(x.textContent)));
  ok('三选一面板出现「贪婪之门」选项', !!greedBtn, '子项=' + (choicesEl.children || []).length);
  if (greedBtn) {
    const abyssWorld = Game.world;
    const enemiesBefore = abyssWorld.enemies.length;
    const timeBefore = abyssWorld.timeLeft;
    greedBtn.click();
    ok('点击后回到游戏', Game.state === 'playing', 'state=' + Game.state);
    ok('标记贪婪之门生效', run.greedActive === true, 'greedActive=' + run.greedActive);
    ok('限时压到 abyssGreedTimeLimitSec', abyssWorld.timeLeft <= T.abyssGreedTimeLimitSec * 60 &&
      abyssWorld.timeLeft <= timeBefore, 'timeLeft=' + abyssWorld.timeLeft);
    ok('追加敌人', abyssWorld.enemies.length > enemiesBefore,
      enemiesBefore + '→' + abyssWorld.enemies.length);
    ok('跳过增益（choicesDone 记 1 次）', run.choicesDone === 1 && run.pendingChoices === null,
      'choicesDone=' + run.choicesDone);
    const base = T.abyssStardustPerRoom + T.abyssStardustPerDepth * run.depth;
    const gain = W.Abyss.awardRoom(abyssWorld, run);
    ok('贪婪之门该房星尘翻倍', gain === base * T.abyssGreedStardustMult,
      gain + ' vs 期望 ' + (base * T.abyssGreedStardustMult));
    ok('结算后贪婪状态清除', run.greedActive === false, 'greedActive=' + run.greedActive);
    run.greedActive = true;
    W.Abyss.writeSnapshot(abyssWorld);
    const stored = JSON.parse(h.localStorage.getItem(W.Abyss.KEY) || '{}');
    ok('快照保存贪婪状态', !!(stored.snapshot && stored.snapshot.greedActive === true),
      String(stored.snapshot && stored.snapshot.greedActive));
    run.pendingChoices = ['coyote'];
    W.Config.FEATURES.ABYSS_GREED = false;
    ok('关闭 ABYSS_GREED 后不再提供选项', W.Abyss.greedAvailable(run) === false,
      String(W.Abyss.greedAvailable(run)));
    W.Config.FEATURES.ABYSS_GREED = true;
  }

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
