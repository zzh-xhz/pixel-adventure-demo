// 深渊局面快照：模拟「切后台 → 进程被回收 → 重新打开继续试炼」
// 用法：node tests/resume.js
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

const SAVE_KEY = 'pixel-adventure-save-v1';
const ABYSS_KEY = 'pixel-adventure-abyss-v1';

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

async function boot(store) {
  const h = createHarness({ store, fixedNow: 1798627200000 });
  h.loadGame();
  await h.flush(80);
  return h;
}

async function main() {
  console.log('== 第一会话：进入深渊并推进 ==');
  const h1 = await boot();
  const G1 = h1.window.Game;
  h1.click('btn-abyss');
  h1.click('btn-abyss-start');
  ok('深渊开局', G1.abyss.active && !!G1.world, 'state=' + G1.state);
  const I = h1.window.Engine.Input;
  h1.tick(240, (i) => {
    I.keyboard.right = true;
    I.keyboard.jump = i % 48 < 18;
    I.keyboard.phase = i % 110 === 0;
    I.sync();
  });
  const world1 = G1.world;
  const before = {
    x: Math.round(world1.player.x), y: Math.round(world1.player.y),
    frame: world1.frame, score: world1.score, coins: world1.coinsCollected,
    room: world1.abyss ? world1.abyss.roomIndex : -1
  };
  ok('推进后帧数增长', before.frame > 100, 'frame=' + before.frame);
  console.log('        （快照前：' + JSON.stringify(before) + '）');

  const mainSaveBefore = h1.localStorage.getItem(SAVE_KEY);
  const abyssBefore = h1.localStorage.getItem(ABYSS_KEY);

  console.log('== 模拟切后台：hidden + pagehide ==');
  h1.window.document.hidden = true;
  h1.document.dispatch('visibilitychange');
  ok('切后台后自动暂停', G1.state === 'paused', 'state=' + G1.state);
  ok('暂停面板按钮改为「继续试炼」', h1.byId.get('btn-resume').textContent === '继续试炼',
    h1.byId.get('btn-resume').textContent);
  h1.document.dispatch('pagehide');

  const abyssAfter = h1.localStorage.getItem(ABYSS_KEY);
  ok('快照已落盘到独立 store', !!abyssAfter && abyssAfter !== abyssBefore && abyssAfter.indexOf('"snapshot"') > 0);
  const snapObj = JSON.parse(abyssAfter || '{}');
  ok('快照含种子与哈希', !!(snapObj.snapshot && snapObj.snapshot.seed != null && snapObj.snapshot.hash),
    snapObj.snapshot ? 'seed=' + snapObj.snapshot.seed : '无 snapshot');
  ok('快照含玩家与地图增量', !!(snapObj.snapshot && snapObj.snapshot.player && snapObj.snapshot.mutations),
    'player=' + !!(snapObj.snapshot && snapObj.snapshot.player));
  ok('切后台未改主存档', h1.localStorage.getItem(SAVE_KEY) === mainSaveBefore,
    '主存档被改写');
  h1.cleanup();

  console.log('== 第二会话：重新打开并「继续试炼」 ==');
  const h2 = await boot(h1.store);
  const G2 = h2.window.Game;
  ok('新会话主存档与第一会话一致', h2.localStorage.getItem(SAVE_KEY) === mainSaveBefore);
  h2.click('btn-abyss');
  h2.click('btn-abyss-resume');
  ok('恢复成功进入试炼', G2.abyss.active && !!G2.world, 'state=' + G2.state);
  if (G2.abyss.active && G2.world) {
    const w = G2.world;
    const after = { x: Math.round(w.player.x), y: Math.round(w.player.y), frame: w.frame, score: w.score,
      coins: w.coinsCollected, room: w.abyss ? w.abyss.roomIndex : -1 };
    console.log('        （恢复后：' + JSON.stringify(after) + '）');
    ok('玩家横坐标恢复', Math.abs(after.x - before.x) <= 1, before.x + ' vs ' + after.x);
    ok('玩家纵坐标恢复', Math.abs(after.y - before.y) <= 1, before.y + ' vs ' + after.y);
    ok('帧数恢复', after.frame === before.frame, before.frame + ' vs ' + after.frame);
    ok('分数与金币恢复', after.score === before.score && after.coins === before.coins,
      'score ' + before.score + '/' + after.score + ' coins ' + before.coins + '/' + after.coins);
    ok('房间进度恢复', after.room === before.room, before.room + ' vs ' + after.room);
    ok('恢复后深渊标记为已恢复', !!(w.abyss && w.abyss.restored), 'restored=' + (w.abyss && w.abyss.restored));
    h2.tick(120, (i) => {
      const I2 = h2.window.Engine.Input;
      I2.keyboard.right = true;
      I2.keyboard.jump = i % 48 < 18;
      I2.sync();
    });
    ok('恢复后可继续推进 120 帧', w.frame > after.frame && h2.hasPendingFrame && h2.ctxErrors.length === 0,
      'frame ' + after.frame + '→' + w.frame + ' err=' + h2.ctxErrors[0]);
    ok('恢复运行未改主存档', h2.localStorage.getItem(SAVE_KEY) === mainSaveBefore);
  }

  console.log('== 负对照：快照哈希被篡改时应拒绝恢复 ==');
  const h3 = await boot(h1.store);
  const s3 = JSON.parse(h3.localStorage.getItem(ABYSS_KEY) || '{}');
  if (s3.snapshot) { s3.snapshot.hash = 'tampered'; h3.localStorage.setItem(ABYSS_KEY, JSON.stringify(s3)); }
  const G3 = h3.window.Game;
  h3.click('btn-abyss');
  h3.click('btn-abyss-resume');
  ok('篡改快照后仍可开局（回退为新试炼）', G3.abyss.active && !!G3.world, 'state=' + G3.state);
  ok('篡改快照被拒绝且有提示', h3.toasts.some((t) => t.indexOf('旧局面已失效') >= 0),
    h3.toasts.slice(-2).join(' | '));
  ok('拒绝恢复后帧数从头开始', G3.world.frame < 30, 'frame=' + G3.world.frame);

  h2.cleanup();
  h3.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
