// 怪物图鉴与战斗规则反馈回归：数据完整性 / 图鉴界面 / 首次遭遇提示 / 弹开 / 挡弹 / 收录
// 用法：node tests/bestiary.js
'use strict';

const { createHarness } = require('./harness');

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

const SCREENS = ['screen-menu', 'screen-levels', 'screen-daily', 'screen-abyss', 'screen-growth',
  'screen-pause', 'screen-clear', 'screen-gameover', 'screen-settings', 'screen-bestiary'];
function visibleScreens(h) {
  return SCREENS.filter((id) => {
    const el = h.byId.get(id);
    return el && !el.classList.contains('hidden');
  });
}

// 找玩家脚下可站立的一行（r 为空、r+1 为实心）
function groundRow(world, c, fromRow) {
  for (let r = fromRow; r < world.rows - 1; r++) {
    if (!world.map.isSolid(c, r + 1)) continue;
    if (world.map.isSolid(c, r) || world.map.isSolid(c, r - 1)) continue;
    return r;
  }
  return null;
}

function makeProj(kind, x, y, vx) {
  return { x, y, w: 6, h: 6, vx: vx == null ? 3 : vx, vy: 0, gravity: 0, life: 60, kind, bounces: 0 };
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(120);
  const W = h.window, Game = W.Game;
  const B = W.Bestiary;
  const T = W.Config.TUNING;

  console.log('== 1. 图鉴数据完整性 ==');
  ok('Bestiary 已挂载', !!B && Array.isArray(B.LIST), String(!!B));
  const ids = B.all().map((e) => e.id);
  const expected = ['walker', 'turtle', 'spiky', 'ghost', 'snapper', 'cannon', 'boss'];
  ok('覆盖全部 7 种敌人（6 种怪 + BOSS）', expected.every((id) => ids.indexOf(id) >= 0), ids.join(','));
  ok('每条都写清 作用/处理/奖励/标签', B.all().every((e) =>
    e.name && e.role && e.how && e.reward && e.tag), B.all().filter((e) =>
    !(e.name && e.role && e.how && e.reward && e.tag)).map((e) => e.id).join(','));
  ok('可踩标记与真实规则一致', B.get('walker').canStomp === true && B.get('turtle').canStomp === true &&
    B.get('ghost').canStomp === true && B.get('spiky').canStomp === false &&
    B.get('snapper').canStomp === false && B.get('cannon').canStomp === false &&
    B.get('boss').canStomp === false);
  ok('地图瓦片字母映射正确', B.byTile('E').id === 'walker' && B.byTile('K').id === 'turtle' &&
    B.byTile('I').id === 'spiky' && B.byTile('V').id === 'ghost' &&
    B.byTile('R').id === 'snapper' && B.byTile('A').id === 'cannon' && B.byTile('L').id === 'boss');

  console.log('== 2. 图鉴界面 ==');
  ok('主菜单有图鉴按钮', !!h.byId.get('btn-bestiary'));
  h.click('btn-bestiary');
  ok('点击后进入图鉴屏且只显示图鉴', Game.state === 'bestiary' &&
    JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-bestiary']),
    'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
  const list = h.byId.get('bestiary-list');
  ok('图鉴渲染 7 张卡片', (list.children || []).length === 7, (list.children || []).length + ' 张');
  const allText = (list.children || []).map((c) => (c.children || []).map((x) => x.textContent).join('|')).join('\n');
  ok('卡片包含「作用 / 处理 / 奖励」', /作用：/.test(allText) && /处理：/.test(allText) && /奖励：/.test(allText));
  h.click('btn-bestiary-back');
  ok('返回后回到主菜单', Game.state === 'menu' &&
    JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-menu']),
    'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));

  console.log('== 3. 首次遭遇提示 ==');
  Game.save.selectedCharacter = 'lulu';
  Game.save.currentLevel = 0;
  h.click('btn-continue');
  ok('进入 1-1', Game.state === 'playing' && !!Game.world, 'state=' + Game.state);
  const world = Game.world;
  const p = world.player;
  // 清掉关卡自带怪，只放一只刺猬到视野内，验证首次遭遇提示
  world.enemies.length = 0;
  const c0 = Math.floor(p.x / 16) + 2;
  const r0 = groundRow(world, c0, Math.floor(p.y / 16));
  ok('找到可站立地面', r0 != null, String(r0));
  const spiky = world.makeEnemy('spiky', c0, r0 == null ? 12 : r0);
  world.enemies.push(spiky);
  world.hints.active = null;
  world.hints.timer = 0;
  world.hints.cooldown = 0;
  const hint = W.Hints.update(world);
  ok('新怪进入视野弹出提示', !!hint && /尖刺兽/.test(hint.title) && /不能踩/.test(hint.title),
    hint ? hint.title : '无提示');
  ok('提示里写明处理方法', !!hint && /火球/.test(hint.text), hint ? hint.text : '');
  ok('同一类怪只提示一次', (() => {
    world.hints.active = null;
    world.hints.timer = 0;
    world.hints.cooldown = 0;
    const again = W.Hints.update(world);
    return !again || !/尖刺兽/.test(again.title);
  })());

  W.Config.FEATURES.BESTIARY = false;
  world.hints.shown = {};
  world.hints.active = null;
  world.hints.timer = 0;
  world.hints.cooldown = 0;
  const offHint = W.Hints.update(world);
  ok('关闭 BESTIARY 后不再弹新怪提示', !offHint || !/尖刺兽/.test(offHint.title),
    offHint ? offHint.title : '无提示');
  W.Config.FEATURES.BESTIARY = true;

  console.log('== 4. 卡关建议按怪物类型给解法 ==');
  const adv = W.Hints.analyze(world, Math.floor(p.x / 16));
  ok('附近有尖刺兽时给专属解法', /尖刺兽/.test(adv.title) && /火球/.test(adv.text),
    adv.title + ' / ' + adv.text);
  // 移走怪物，只保留「致死怪」记录
  world.enemies.length = 0;
  world.hints.lastKiller = 'cannon';
  const adv2 = W.Hints.analyze(world, Math.floor(p.x / 16));
  ok('被守门炮打死后复盘它的解法', /守门炮/.test(adv2.title) && /子弹|火球/.test(adv2.text),
    adv2.title + ' / ' + adv2.text);

  console.log('== 5. 能量弹被硬壳弹开 ==');
  world.enemies.length = 0;
  world.projectiles.length = 0;
  world.popups.length = 0;
  world.cameraX = p.x - 168;
  const tc = Math.floor(p.x / 16) + 4;
  const tr = groundRow(world, tc, Math.floor(p.y / 16)) || 12;
  const turtle = world.makeEnemy('turtle', tc, tr);
  world.enemies.push(turtle);
  const orb = makeProj('orb', turtle.x - 8, turtle.y + 4, 3);
  world.projectiles.push(orb);
  world.updateProjectiles();
  ok('能量弹不会杀死铁壳龟', turtle.dead === false, 'dead=' + turtle.dead);
  ok('能量弹被弹开（速度反向）', orb.vx < 0, 'vx=' + orb.vx);
  ok('弹出「免疫 · 弹开」提示', world.popups.some((q) => /免疫/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  // 负对照：关闭 COMBAT_TWEAKS 后恢复旧行为（无声穿过）
  W.Config.FEATURES.COMBAT_TWEAKS = false;
  world.projectiles.length = 0;
  world.popups.length = 0;
  const orb2 = makeProj('orb', turtle.x - 8, turtle.y + 4, 3);
  world.projectiles.push(orb2);
  world.updateProjectiles();
  ok('关闭 COMBAT_TWEAKS 后能量弹直接穿过', orb2.vx > 0 && turtle.dead === false, 'vx=' + orb2.vx);
  W.Config.FEATURES.COMBAT_TWEAKS = true;

  console.log('== 6. 能量弹仍可击杀步行者 / 游魂 ==');
  world.enemies.length = 0;
  world.projectiles.length = 0;
  const wc = Math.floor(p.x / 16) + 4;
  const walker = world.makeEnemy('walker', wc, tr);
  world.enemies.push(walker);
  const orb3 = makeProj('orb', walker.x - 8, walker.y + 4, 3);
  world.projectiles.push(orb3);
  world.updateProjectiles();
  ok('能量弹击杀步行者', walker.dead === true, 'dead=' + walker.dead);
  ok('首次击败弹出「图鉴收录」', world.popups.some((q) => /图鉴收录/.test(q.text) && /步行者/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  console.log('== 7. 火球击杀尖刺兽并计入连段 ==');
  world.enemies.length = 0;
  world.projectiles.length = 0;
  world.popups.length = 0;
  world.chainCount = 0;
  world.chainTimer = 0;
  const spiky2 = world.makeEnemy('spiky', wc, tr);
  world.enemies.push(spiky2);
  const fire = makeProj('fire', spiky2.x - 8, spiky2.y + 4, 3);
  world.projectiles.push(fire);
  world.updateProjectiles();
  ok('火球击杀尖刺兽', spiky2.dead === true, 'dead=' + spiky2.dead);
  ok('火球击杀计入完美连段', world.chainCount >= 1, 'chain=' + world.chainCount);
  ok('火球击杀给出击退弹字', world.popups.some((q) => /击退/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  console.log('== 8. 火球击落守门炮子弹 ==');
  world.enemies.length = 0;
  world.projectiles.length = 0;
  world.bullets.length = 0;
  world.popups.length = 0;
  const bx = p.x + 90, by = p.y + 4;
  const fire2 = makeProj('fire', bx - 6, by, 3);
  world.projectiles.push(fire2);
  const bullet = { x: bx, y: by, w: 6, h: 6, vx: -2.4, life: 100 };
  world.bullets.push(bullet);
  world.updateProjectiles();
  ok('火球打掉子弹', bullet.life <= 0, 'life=' + bullet.life);
  ok('火球同时消散', fire2.life <= 0, 'life=' + fire2.life);
  ok('弹出「挡下!」提示', world.popups.some((q) => /挡下/.test(q.text)),
    world.popups.map((q) => q.text).join(' | ') || '无');

  console.log('== 9. 龟壳滑行撞怪计入连段 ==');
  world.enemies.length = 0;
  world.chainCount = 0;
  world.chainTimer = 0;
  const sc = Math.floor(p.x / 16) + 6;
  const sr = groundRow(world, sc, Math.floor(p.y / 16)) || tr;
  const shell = world.makeEnemy('turtle', sc, sr);
  shell.state = 'sliding'; shell.vx = 4.1;
  const victim = world.makeEnemy('walker', sc + 1, sr);
  world.enemies.push(shell, victim);
  world.updateEnemies();
  ok('滑行龟壳撞死沿途敌人', victim.dead === true, 'dead=' + victim.dead);
  ok('龟壳撞杀计入完美连段', world.chainCount >= 1, 'chain=' + world.chainCount);

  console.log('== 10. 暂停 → 图鉴 → 返回暂停 ==');
  Game.state = 'playing';
  h.click('pause-btn');
  ok('暂停成功', Game.state === 'paused', 'state=' + Game.state);
  h.click('btn-pause-bestiary');
  ok('暂停中打开图鉴', Game.state === 'bestiary' &&
    JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-bestiary']),
    'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
  h.click('btn-bestiary-back');
  ok('返回后回到暂停屏', Game.state === 'paused' &&
    JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-pause']),
    'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));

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
