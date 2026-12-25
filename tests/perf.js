// 性能回归：渲染热路径不得再读盘 / 不得每帧拼接 phaseTiles 字符串 / DOM 写入有守卫
// 用法：node tests/perf.js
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
  // 带星尘账本启动：这是最容易触发读盘缓存的真实场景
  const store = new Map();
  store.set('pixel-adventure-meta-v1', JSON.stringify({
    version: 1, stardust: 42, spent: 0,
    unlocked: { skins: ['classic'], talents: {}, themes: [], titles: [], rooms: [] },
    active: { skin: 'classic', theme: '', title: '' },
    goals: { date: '', progress: {}, claimed: [] }, updatedAt: 1
  }));
  const h = createHarness({ store });
  h.loadGame();
  await h.flush(120);
  const W = h.window, Game = W.Game;

  let lsGet = 0, parse = 0;
  const ls = h.sandbox.localStorage;
  const origGet = ls.getItem;
  ls.getItem = function (k) { lsGet++; return origGet.call(ls, k); };
  const origParse = h.sandbox.JSON.parse;
  h.sandbox.JSON.parse = function (s) { parse++; return origParse(s); };

  Game.save.selectedCharacter = 'lulu';
  Game.save.currentLevel = 0;
  h.click('btn-continue');
  ok('进入 1-1', Game.state === 'playing' && !!Game.world, 'state=' + Game.state);
  h.tick(30);
  lsGet = 0; parse = 0;
  h.tick(60, (i) => {
    const I = W.Engine.Input;
    I.keyboard.right = true; I.keyboard.jump = i % 48 < 18; I.sync();
  });
  W.Engine.Input.keyboard.right = false; W.Engine.Input.keyboard.jump = false; W.Engine.Input.sync();
  const lsPerFrame = lsGet / 60;
  const parsePerFrame = parse / 60;
  ok('游戏中 localStorage.getItem ≤ 8 次/帧（修复前 621）', lsPerFrame <= 8, lsPerFrame.toFixed(1) + ' 次/帧');
  ok('游戏中 JSON.parse ≤ 2 次/帧（修复前 621）', parsePerFrame <= 2, parsePerFrame.toFixed(1) + ' 次/帧');

  console.log('== TileMap phaseTiles 数字索引 ==');
  const E = W.Engine;
  const map = new E.TileMap(4, 4,
    [['.', '.', '.', '.'], ['.', '.', '.', '.'], ['.', '.', '.', '.'], ['.', '.', '.', '.']],
    { phaseTiles: { '1,1': { A: '!', B: 'S' } } });
  ok('构造即建立数字索引', !!map._phaseIdx && !!map._phaseIdx[1] && !!map._phaseIdx[1][1]);
  map.setRealm('A');
  ok('A 界读到交换瓦片', map.get(1, 1) === '!', map.get(1, 1));
  map.setRealm('B');
  ok('B 界读到交换瓦片', map.get(1, 1) === 'S', map.get(1, 1));
  map.set(1, 1, '.');
  ok('set 后索引与对象同时失效', map.get(1, 1) === '.' && !map.phaseTiles['1,1'] && !map._phaseIdx[1][1],
    'get=' + map.get(1, 1));
  map.phaseTiles = { '2,2': { A: '~', B: '.' } };
  map.rebuildPhaseIndex();
  ok('外部替换 phaseTiles 后重建索引生效', map.get(2, 2) === '.', map.get(2, 2));

  console.log('== 渲染主题解析每帧只读一次 ==');
  lsGet = 0;
  for (let i = 0; i < 10; i++) h.tick(1);
  const idleGet = lsGet / 10;
  ok('待机 10 帧读取 ≤ 6 次/帧', idleGet <= 6, idleGet.toFixed(1) + ' 次/帧');

  console.log('== 精灵/瓦片离屏缓存命中 ==');
  const doc = h.document;
  const origCreate = doc.createElement;
  let canvases = 0;
  doc.createElement = function (tag) { if (String(tag).toLowerCase() === 'canvas') canvases++; return origCreate(tag); };
  h.tick(30, (i) => {
    const I = W.Engine.Input;
    I.keyboard.right = true; I.keyboard.jump = i % 48 < 18; I.sync();
  });
  W.Engine.Input.keyboard.right = false; W.Engine.Input.keyboard.jump = false; W.Engine.Input.sync();
  doc.createElement = origCreate;
  ok('预热后 30 帧不再新建离屏画布（瓦片/角色/敌人全部命中缓存）', canvases === 0,
    canvases + ' 个新画布');

  console.log('== DOM 写入守卫 ==');
  const hintEl = h.byId.get('hint-banner');
  let hintToggles = 0;
  const origToggle = hintEl.classList.toggle.bind(hintEl.classList);
  hintEl.classList.toggle = function (c, f) { if (c === 'hidden') hintToggles++; return origToggle(c, f); };
  h.tick(10);
  ok('无提示变化时不再每帧 toggle 横幅', hintToggles === 0, hintToggles + ' 次/10 帧');
  hintEl.classList.toggle = origToggle;

  console.log('== 静态约束：渲染热路径不得直接调 Meta / themeOf 逐瓦片 ==');
  const renderSrc = fs.readFileSync(path.join(ROOT, 'js/render.js'), 'utf8');
  ok('drawTile 内不再调用 themeOf', !/function drawTile[\s\S]*?themeOf\(/.test(renderSrc.slice(
    renderSrc.indexOf('function drawTile'), renderSrc.indexOf('function drawCharacter'))));
  ok('resolveTheme 存在且被 drawWorld 使用', /function resolveTheme/.test(renderSrc) &&
    /resolveTheme\(theme\)/.test(renderSrc));
  ok('角色/敌人使用精灵缓存', /function spriteOf/.test(renderSrc) && /blitSprite/.test(renderSrc));
  const engineSrc = fs.readFileSync(path.join(ROOT, 'js/engine.js'), 'utf8');
  ok('TileMap.get 不再做 c+","+r 拼接', !/phaseTiles\[c \+ ',' \+ r\]/.test(
    engineSrc.slice(engineSrc.indexOf('get(c, r)'), engineSrc.indexOf('set(c, r, v)'))));

  ok('全程无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 3).join(' | '));
  h.cleanup();

  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
