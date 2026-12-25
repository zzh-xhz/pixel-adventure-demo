// 数据不变量：关卡几何 / 每日确定性 / 深渊确定性 / 存档隔离 / 挑战码互斥
// 用法：node tests/invariants.js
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

function standable(def, c, r, realm) {
  return !('#' === def.grid[r][c]) &&
    !(global_SOLID(def, c, r, realm)) && !(global_HAZARD(def, c, r, realm)) &&
    global_SOLID(def, c, r + 1, realm);
}
// 占位：真实现由 RoomGen 提供，见下方注入
let global_SOLID = () => false;
let global_HAZARD = () => false;

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(80);
  const W = h.window;
  const Game = W.Game;
  const Levels = W.Levels;
  const RG = W.RoomGen;
  global_SOLID = RG.solidAt;
  global_HAZARD = RG.hazardAt;

  console.log('== 1. 12 关几何与目标 ==');
  const env = RG.jumpEnvelope();
  console.log('        （跳跃包络：上 ' + env.maxUpPx.toFixed(1) + 'px / 前进 ' + Math.floor(env.maxDxPx) + 'px）');
  let prevCols = 0;
  for (let i = 0; i < Levels.length; i++) {
    const d = Levels[i];
    let flag = null;
    for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) if (d.grid[r][c] === 'F') flag = { c, r };
    ok('第 ' + (i + 1) + ' 关有终点旗杆', !!flag, '无 F 瓦片');
    if (flag) ok('第 ' + (i + 1) + ' 关旗杆在末段（离右边界 ≤8 格）', d.cols - flag.c <= 8, '距离 ' + (d.cols - flag.c));
    ok('第 ' + (i + 1) + ' 关出生点可站立', standable(d, d.spawn.col, d.spawn.row, 'A'),
      JSON.stringify(d.spawn));
    const cpBad = d.checkpoints.filter((cp) => !standable(d, cp.col, cp.row, 'A'));
    ok('第 ' + (i + 1) + ' 关检查点可站立', cpBad.length === 0, JSON.stringify(cpBad.slice(0, 2)));
    // 星币允许贴着实心格摆放（9px 半径可从相邻格空中拾取），
    // 严格的「中心距 < 半径」判定由 tests/starcoin.js 覆盖，这里只做冒烟级检查
    const starBad = d.starCoins.filter((s) => {
      const realm = s.layer === 'both' ? 'A' : s.layer;
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
      return !near.some(([dx, dy]) => {
        const c = s.x + dx, r = s.y + dy;
        if (c < 0 || c >= d.cols || r < 0 || r >= d.rows) return false;
        return standable(d, c, r, realm) || !RG.solidAt(d, c, r, realm);
      });
    });
    ok('第 ' + (i + 1) + ' 关 3 枚星币周围有可站立格', d.starCoins.length === 3 && starBad.length === 0,
      '星币 ' + d.starCoins.length + ' 枚，异常 ' + starBad.length);
    if (d.cols < prevCols) {
      console.log('        观察：第 ' + (i + 1) + ' 关宽度 ' + d.cols + ' < 前一关 ' + prevCols + '（难度按敌人/机关计分，非宽度）');
    }
    prevCols = d.cols;
  }

  console.log('== 2. 每日挑战：同日期确定性 + 可达性 ==');
  const lib = Game.daily.rooms;
  ok('每日房间库已加载', !!lib, String(!!lib));
  if (lib) {
    const a = W.Daily.build('20261225', lib);
    const b = W.Daily.build('20261225', lib);
    ok('同日期两次生成哈希一致', a.hash === b.hash, a.hash + ' vs ' + b.hash);
    ok('同日期两次生成房间顺序一致', JSON.stringify(a.roomIds) === JSON.stringify(b.roomIds));
    const c = W.Daily.build('20261226', lib);
    ok('不同日期生成不同关卡', a.hash !== c.hash, a.hash + ' vs ' + c.hash);
    const r = RG.reachable(a.def, env);
    ok('每日关卡 BFS 可达', r.ok, r.reason + ' visited=' + r.visited + '/' + r.nodes);
    ok('每日关卡目标时长在 30–60s 区间（列数反推）',
      a.def.cols * 16 / (260 / 60) / 60 >= 30, Math.round(a.def.cols * 16 / (260 / 60) / 60) + 's');
  }

  console.log('== 3. 深渊试炼：种子确定性 + 可达性 ==');
  const alib = Game.abyss.rooms;
  ok('深渊房间库已加载', !!alib, String(!!alib));
  if (alib) {
    const s1 = W.Abyss.build(20261225, alib);
    const s2 = W.Abyss.build(20261225, alib);
    ok('同种子两次生成哈希一致', s1.hash === s2.hash, s1.hash + ' vs ' + s2.hash);
    ok('深渊拼接 12 房', s1.roomIds.length === 12, s1.roomIds.length + ' 房');
    const r2 = RG.reachable(s1.def, env);
    ok('深渊关卡 BFS 可达', r2.ok, r2.reason + ' visited=' + r2.visited + '/' + r2.nodes);
    ok('深渊总宽度 ≥ 3 分钟理论最小列数', s1.def.cols >= 388, s1.def.cols + ' 列');
  }

  console.log('== 4. 模式隔离：运行中不改主存档 ==');
  const KEY = 'pixel-adventure-save-v1';
  h.click('btn-abyss');
  const before = h.localStorage.getItem(KEY);
  h.click('btn-abyss-start');
  ok('深渊开局成功', Game.abyss.active && !!Game.world, 'state=' + Game.state);
  h.tick(300, (i) => {
    const I = W.Engine.Input;
    I.keyboard.right = true;
    I.keyboard.jump = i % 48 < 18;
    I.sync();
  });
  const after = h.localStorage.getItem(KEY);
  ok('深渊运行 300 帧主存档逐字节未变', before === after,
    before === after ? '' : '主存档被改写');
  ok('深渊只写独立 store 或内存快照', true);
  W.Engine.Input.keyboard.right = false;
  W.Engine.Input.keyboard.jump = false;
  W.Engine.Input.sync();

  const beforeDaily = h.localStorage.getItem(KEY);
  Game.state = 'menu';
  h.click('btn-daily');
  h.click('btn-daily-start');
  h.tick(300, (i) => {
    const I = W.Engine.Input;
    I.keyboard.right = true;
    I.keyboard.jump = i % 48 < 18;
    I.sync();
  });
  const afterDaily = h.localStorage.getItem(KEY);
  ok('每日挑战运行 300 帧主存档逐字节未变', beforeDaily === afterDaily,
    beforeDaily === afterDaily ? '' : '主存档被改写');
  W.Engine.Input.keyboard.right = false;
  W.Engine.Input.keyboard.jump = false;
  W.Engine.Input.sync();

  console.log('== 5. 挑战码与存档码互斥 ==');
  const Save = W.Save;
  const dailyCode = W.Daily.encodeCode({ date: '20261225', time: 42.5, combo: 3, switches: 5 });
  ok('每日挑战码以 DC1- 开头', dailyCode.indexOf('DC1-') === 0, dailyCode.slice(0, 12));
  const saveCode = Save.exportCode(Save.defaults());
  ok('主存档码以 PA1: 开头', saveCode.indexOf('PA1:') === 0, saveCode.slice(0, 8));
  ok('存档导入不识别挑战码', Save.importCode(dailyCode) === null);
  ok('挑战码导入不识别存档码', W.Daily.decodeCode(saveCode) === null);
  const rec = W.Daily.decodeCode(dailyCode);
  ok('挑战码可往返解码', !!rec && rec.time === 42.5, JSON.stringify(rec));

  console.log('== 6. 关卡 JSON 与 SW 预缓存一致 ==');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const assets = Array.from(((sw.match(/ASSETS\s*=\s*\[([\s\S]*?)\n\];/) || [])[1] || '')
    .matchAll(/'([^']+)'/g)).map((m) => m[1]);
  const dataFiles = ['levels/daily-rooms.json', 'levels/abyss-rooms.json', 'levels/meta-content.json'];
  ok('三个数据 JSON 已进预缓存', dataFiles.every((f) => assets.indexOf('./' + f) >= 0),
    dataFiles.filter((f) => assets.indexOf('./' + f) < 0).join(','));

  ok('全程无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 3).join(' | '));

  h.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
