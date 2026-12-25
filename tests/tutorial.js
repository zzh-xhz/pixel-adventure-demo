// 新手教学回归：训练营安全性 / 7 步引导 / 死亡不扣命 / 完成奖励与进 1-1 / 存档迁移
// 用法：node tests/tutorial.js
'use strict';

const { createHarness } = require('./harness');

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

function hold(h, key, frames) {
  const I = h.window.Engine.Input;
  h.tick(1);
  I.keyboard[key] = true;
  I.sync();
  h.tick(frames || 20);
  I.keyboard[key] = false;
  I.sync();
}

function press(h, key) {
  const I = h.window.Engine.Input;
  h.tick(1);
  I.keyboard[key] = true;
  I.sync();
  h.tick(2);
  I.keyboard[key] = false;
  I.sync();
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(120);
  const W = h.window, Game = W.Game;
  const T = W.Tutorial;
  const E = W.Engine;

  console.log('== 1. 训练营关卡安全性 ==');
  ok('Tutorial 已挂载且启用', !!T && T.enabled(), String(!!T && T.enabled()));
  const def = T.buildDef();
  ok('关卡带 tutorial 标记', def.tutorial === true && def.mechanic === 'tutorial');
  const solidCount = { ground: 0 };
  let gapCols = 0;
  for (let c = 0; c < def.cols; c++) {
    if (def.grid[15][c] === '#' && def.grid[16][c] === '#') solidCount.ground++;
    else gapCols++;
  }
  ok('地面全程实心，没有深坑', gapCols === 0, gapCols + ' 列缺地面');
  let hazards = 0;
  for (let r = 0; r < def.rows; r++) {
    for (let c = 0; c < def.cols; c++) {
      const t = def.grid[r][c];
      if (t === '~' || E.HAZARD.has(t)) hazards++;
    }
  }
  ok('没有火海/尖刺等危险格', hazards === 0, hazards + ' 个危险格');
  const enemyTiles = 'KRIAVL'.split('').filter((t) =>
    def.grid.some((row) => row.indexOf(t) >= 0));
  ok('只有可踩的步行者，没有不可踩怪', enemyTiles.length === 0, enemyTiles.join(','));
  const walkerCount = def.grid.reduce((n, row) => n + row.filter((ch) => ch === 'E').length, 0);
  ok('安排 2 只步行者（踩踏 + 投掷练习）', walkerCount === 2, walkerCount + ' 只');
  ok('有 3 枚星币、2 个检查点、1 个终点', def.starCoins.length === 3 && def.checkpoints.length === 2 &&
    def.grid.some((row) => row.indexOf('F') >= 0));
  ok('A 界有高墙挡路且单跳翻不过去', (() => {
    let hgt = 0;
    for (let r = 0; r < def.rows; r++) if (def.grid[r][50] === '#' && def.layerGrid[r][50] === 'A') hgt++;
    const env = W.RoomGen.jumpEnvelope();
    return hgt * 16 > env.maxUpPx && def.grid[14][50] === '#' && def.layerGrid[14][51] === 'A';
  })());

  console.log('== 2. 主菜单新手入口 ==');
  Game.save.tutorialDone = false;
  Game.save.unlockedLevel = 0;
  Game.save.stars = new Array(12).fill(0);
  W.Game.state = 'menu';
  h.click('btn-levels'); h.click('btn-levels-back');
  ok('真新手时教学按钮高亮且显示提示', (() => {
    const b = h.byId.get('btn-tutorial');
    const tip = h.byId.get('menu-newbie-tip');
    return b.classList.contains('primary') && !tip.classList.contains('hidden');
  })());

  console.log('== 3. 开始教学与步骤推进 ==');
  h.click('btn-tutorial');
  ok('教学开局成功', Game.state === 'playing' && Game.tutorial.active && !!Game.world,
    'state=' + Game.state);
  const world = Game.world;
  ok('世界使用训练营关卡', world.def.tutorial === true && world.def.name === '新手训练营');
  const st = Game.tutorial.state;
  ok('教学条可见并显示 1/7', !h.byId.get('tutorial-bar').classList.contains('hidden') &&
    /1\/7/.test(h.byId.get('tutorial-step').textContent),
    h.byId.get('tutorial-step').textContent);
  ok('教学关不弹新怪提示（避免与教学条重叠）', (() => {
    world.hints.active = null; world.hints.cooldown = 0;
    const r = W.Hints.update(world);
    return !r || !/新怪/.test(r.title);
  })());

  // 第 1 步：向右移动
  hold(h, 'right', 40);
  ok('第 1 步：向右移动完成', st.index >= 1, 'index=' + st.index + ' x=' + Math.round(world.player.x));
  ok('每步完成有「完成！」弹字', world.popups.some((q) => /完成/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  // 第 2 步：跳过小台阶
  press(h, 'jump');
  ok('第 2 步：跳过台阶完成', st.index >= 2, 'index=' + st.index + ' jumped=' + st.jumped);

  // 第 3 步：解决步行者（踩踏路径：直接调用 killEnemy 模拟踩死）
  const walker = world.enemies[0];
  world.killEnemy(walker, 200);
  h.tick(2);
  ok('第 3 步：解决步行者完成', st.index >= 3, 'index=' + st.index);

  // 第 4 步：顶问号砖（需要按住跳多帧才能顶到头顶的砖）
  const p = world.player;
  p.x = 27 * 16; p.y = 15 * 16 - p.h; p.vx = 0; p.vy = 0;
  h.tick(2);
  hold(h, 'jump', 26);
  ok('第 4 步：顶问号砖完成', st.index >= 4, 'index=' + st.index + ' bumps=' + world.bumps.length +
    ' coins=' + world.coinsCollected);

  // 第 5 步：投掷能量弹
  press(h, 'fire');
  ok('第 5 步：投掷完成', st.index >= 5, 'index=' + st.index);

  // 第 6 步：切界
  press(h, 'phase');
  ok('第 6 步：切界完成', st.index >= 6, 'index=' + st.index +
    ' switches=' + (world.phase && world.phase.switches));

  console.log('== 4. 切界是过墙的必要操作 ==');
  // 新开一局验证几何：A 界撞墙，B 界通过
  h.click('pause-btn');
  h.click('btn-pause-menu');
  h.click('btn-tutorial');
  const w2 = Game.world;
  const p2 = w2.player;
  p2.x = 47 * 16; p2.y = 15 * 16 - p2.h; p2.vx = 0; p2.vy = 0;
  h.tick(2);
  hold(h, 'right', 60);
  ok('A 界被高墙挡住', p2.x < 50 * 16, 'x=' + Math.round(p2.x) + ' (墙在 ' + 50 * 16 + ')');
  press(h, 'phase');
  ok('切到 B 界', w2.realm === 'B', 'realm=' + w2.realm);
  hold(h, 'right', 22);
  ok('B 界可以通过高墙', p2.x > 52 * 16, 'x=' + Math.round(p2.x));
  // 拉回墙后安全位置，避免直接走进终点旗杆
  p2.x = 54 * 16; p2.y = 15 * 16 - p2.h; p2.vx = 0; p2.vy = 0;
  h.tick(2);

  console.log('== 5. 死亡不扣命、原地复活 ==');
  const livesBefore = Game.tutorial.adapter.save.lives;
  w2.killPlayer();
  h.tick(90);
  ok('教学死亡后仍可继续（不进入 gameover）', Game.state === 'playing' && w2.status === 'playing',
    'state=' + Game.state + ' status=' + w2.status);
  ok('教学死亡不扣命', Game.tutorial.adapter.save.lives === livesBefore,
    Game.tutorial.adapter.save.lives + ' vs ' + livesBefore);
  ok('复活回出生点', Math.abs(w2.player.x - w2.def.spawn.col * 16) < 8,
    'x=' + Math.round(w2.player.x));

  console.log('== 6. 完成教学：写档 + 奖励 + 自动进 1-1 ==');
  const dustBefore = W.Meta.balance();
  const flag = w2.flag;
  w2.player.x = flag.x - 2;
  w2.player.y = (15 * 16) - w2.player.h;
  w2.player.vx = 0; w2.player.vy = 0;
  h.tick(140);
  ok('抵达旗杆后完成教学', Game.save.tutorialDone === true, 'tutorialDone=' + Game.save.tutorialDone);
  ok('教学完成发放星尘奖励', W.Meta.balance() === dustBefore + W.Config.TUNING.tutorialStardustReward,
    W.Meta.balance() + ' vs ' + (dustBefore + W.Config.TUNING.tutorialStardustReward));
  ok('自动进入 1-1', Game.state === 'playing' && Game.levelIndex === 0 && !Game.tutorial.active &&
    Game.world && Game.world.def.world === '1-1', 'state=' + Game.state + ' lv=' + (Game.world && Game.world.def.world));
  ok('教学条隐藏', h.byId.get('tutorial-bar').classList.contains('hidden'));
  ok('首关给出目标提示', (() => {
    const act = Game.world.hints && Game.world.hints.active;
    return !!act && /目标/.test(act.title);
  })(), JSON.stringify(Game.world.hints && Game.world.hints.active));
  ok('完成后存档已落盘', (() => {
    const raw = h.localStorage.getItem('pixel-adventure-save-v1');
    return !!raw && JSON.parse(raw).tutorialDone === true;
  })());

  console.log('== 7. 完成后主菜单不再打扰 ==');
  W.Game.state = 'menu'; W.Game.world = null;
  h.click('btn-levels'); h.click('btn-levels-back');
  ok('教学完成后新手提示隐藏、按钮不再高亮', (() => {
    const b = h.byId.get('btn-tutorial');
    const tip = h.byId.get('menu-newbie-tip');
    return !b.classList.contains('primary') && tip.classList.contains('hidden');
  })());

  console.log('== 8. 存档字段迁移与往返 ==');
  const Save = W.Save;
  ok('默认存档含 tutorialDone=false', Save.defaults().tutorialDone === false);
  const v6 = { version: 6, stars: new Array(12).fill(3), totalCoins: 100, unlockedLevel: 11, currentLevel: 11 };
  ok('v6 旧档迁移补 tutorialDone=false', Save.migrate(v6).tutorialDone === false);
  ok('脏值被清洗为布尔', Save.sanitize({ tutorialDone: 'yes' }).tutorialDone === false &&
    Save.sanitize({ tutorialDone: true }).tutorialDone === true);
  const code = Save.exportCode(Object.assign(Save.defaults(), { tutorialDone: true }));
  ok('存档码往返保留 tutorialDone', Save.importCode(code).tutorialDone === true);

  console.log('== 9. 暂停重玩教学仍从头开始 ==');
  W.Game.state = 'menu';
  h.click('btn-tutorial');
  ok('可重复进入教学', Game.tutorial.active && Game.world.def.tutorial === true);
  h.tick(5);
  h.click('pause-btn');
  h.click('btn-restart');
  ok('暂停重玩后仍处于教学且步骤重置', Game.tutorial.active && Game.tutorial.state.index === 0 &&
    Game.world.def.tutorial === true, 'index=' + (Game.tutorial.state && Game.tutorial.state.index));
  h.click('pause-btn');
  h.click('btn-pause-menu');
  ok('暂停退出教学回到主菜单', Game.state === 'menu' && !Game.tutorial.active && Game.world === null,
    'state=' + Game.state);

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
