// 回归冒烟：启动 / 12 主关 / 每日 / 深渊 / 存档 / 静态一致性
// 用法：node tests/smoke.js
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++;
  failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

const BAD_TOAST = ['本帧异常已跳过', '检测到异常，已暂停', '绘制异常已恢复', '出现异常', '初始化异常'];

function toastProblems(h) {
  return h.toasts.filter((t) => BAD_TOAST.some((b) => t.indexOf(b) >= 0));
}

// 主关推进：按「一直右跑 + 周期跳跃」的固定策略；死亡自动继续
function runLevel(h, frames, startColRatio) {
  const Game = h.window.Game;
  if (startColRatio != null && Game.world) {
    const w = Game.world;
    w.player.x = Math.floor(w.map.cols * startColRatio) * 16;
    w.player.y = 40;
    w.player.vx = 0;
    w.player.vy = 0;
  }
  let deaths = 0;
  h.tick(frames, (i) => {
    const I = h.window.Engine.Input;
    I.keyboard.right = true;
    I.keyboard.left = false;
    const phase = i % 48;
    I.keyboard.jump = phase < 18;      // 长按跳 18 帧，模拟跳跃保持
    I.keyboard.fire = i % 90 === 0;
    I.sync();
    if (Game.state === 'gameover' || Game.state === 'clear') {
      deaths++;
      if (Game.state === 'clear') return;
      if (deaths > 4) return;
      h.click('btn-gameover-continue');
    }
  });
  const I = h.window.Engine.Input;
  I.keyboard.right = false; I.keyboard.jump = false; I.keyboard.fire = false; I.sync();
  return deaths;
}

async function main() {
  console.log('== 1. 启动与模块加载 ==');
  const h = createHarness();
  const order = h.loadGame();
  await h.flush(80);
  const W = h.window;
  const Game = W.Game;
  ok('脚本数量与 index.html 一致', order.length === 24, order.length + ' 个');
  ok('24 个模块全部挂载', ['Engine', 'Save', 'Render', 'Entities', 'Daily', 'Abyss', 'Meta', 'Telemetry', 'Hints', 'Config', 'Phase', 'Role', 'Ult', 'Bestiary', 'Tutorial']
    .every((k) => W[k]), Object.keys(W).filter((k) => ['Engine', 'Save', 'Render', 'Entities'].includes(k)).join(','));
  ok('12 关全部加载并就绪', Game && Game.levelsReady === true && W.Levels.length === 12,
    'levelsReady=' + (Game && Game.levelsReady) + ' Levels=' + W.Levels.length);
  ok('启动无绘制参数异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 3).join(' | '));
  ok('启动无异常 toast', toastProblems(h).length === 0, toastProblems(h).slice(0, 2).join(' | '));
  ok('主循环存活（已注册下一帧）', h.hasPendingFrame);
  ok('主菜单角色卡渲染 3 张', (h.byId.get('char-picker') || { children: [] }).children.length === 3,
    (h.byId.get('char-picker') || { children: [] }).children.length + ' 张');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
  const BUILD = (mainSrc.match(/const BUILD\s*=\s*'([^']+)'/) || [])[1] || '';
  ok('菜单版本号与构建号一致', h.byId.get('build-info').textContent === '版本 ' + BUILD,
    h.byId.get('build-info').textContent + ' vs ' + BUILD);
  ok('BUILD 格式合法', /^v\d+$/.test(BUILD), BUILD);

  // 空跑菜单 60 帧：菜单背景动画
  h.tick(60);
  ok('菜单待机 60 帧无异常', h.ctxErrors.length === 0 && h.hasPendingFrame, h.ctxErrors.slice(0, 2).join(' | '));

  console.log('== 2. 12 个主关推进（每关 600 帧 + 中后段 300 帧）==');
  for (let i = 0; i < 12; i++) {
    const before = h.ctxErrors.length;
    Game.save.currentLevel = i;
    Game.save.lives = 3;
    h.click('btn-continue');
    const started = Game.state === 'playing' && !!Game.world;
    if (!ok('关卡 ' + (i + 1) + ' 开局成功', started, 'state=' + Game.state)) continue;
    runLevel(h, 600);
    // 传送到中后段，覆盖后段机关与 Boss 区（y 高空下落，避免嵌进瓦片）
    if (Game.state === 'playing' || Game.state === 'paused') {
      if (Game.state === 'paused') h.click('btn-resume');
      runLevel(h, 300, 0.62);
    }
    const newErr = h.ctxErrors.slice(before);
    ok('关卡 ' + (i + 1) + ' 900 帧无绘制异常且循环存活',
      newErr.length === 0 && h.hasPendingFrame,
      newErr.slice(0, 2).join(' | ') || 'loop dead');
    // 结束后回菜单，避免影响下一关
    W.Game.state = 'menu';
  }
  ok('主关阶段无异常 toast', toastProblems(h).length === 0, toastProblems(h).slice(0, 3).join(' | '));

  console.log('== 3. 每日挑战 ==');
  h.click('btn-daily');
  const dailyReady = !!Game.daily.rooms;
  ok('每日房间库已加载', dailyReady, 'rooms=' + (Game.daily.rooms ? Game.daily.rooms.rooms.length : 'null'));
  if (dailyReady) {
    Game.state = 'daily';
    h.click('btn-daily-start');
    ok('每日挑战开局成功', Game.daily.active && !!Game.world, 'state=' + Game.state);
    runLevel(h, 1200);
    ok('每日 1200 帧无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 2).join(' | '));
    h.window.Game.state = 'menu';
  }

  console.log('== 4. 深渊试炼（含三选一增益）==');
  h.click('btn-abyss');
  const abyssReady = !!Game.abyss.rooms;
  ok('深渊房间库已加载', abyssReady, 'rooms=' + (Game.abyss.rooms ? Game.abyss.rooms.rooms.length : 'null'));
  if (abyssReady) {
    Game.state = 'abyss';
    h.click('btn-abyss-start');
    ok('深渊试炼开局成功', Game.abyss.active && !!Game.world, 'state=' + Game.state);
    let picks = 0;
    h.tick(1800, (i) => {
      const I = W.Engine.Input;
      I.keyboard.right = true;
      I.keyboard.jump = i % 48 < 18;
      I.sync();
      if (Game.state === 'buff') {
        const box = h.byId.get('abyss-choices');
        const btn = box && box.children.find((c) => c.tagName === 'BUTTON' || (c.children || []).length);
        if (btn) { btn.click(); picks++; }
      } else if (Game.state === 'gameover') {
        // 深渊死亡后停在结算，不再重开，仅记录
      }
    });
    ok('深渊 1800 帧无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 2).join(' | '));
    console.log('        （深渊三选一触发 ' + picks + ' 次，状态=' + Game.state + '）');
  }

  console.log('== 5. 存档：迁移 / 幂等 / 码往返 ==');
  const Save = W.Save;
  const v6 = { version: 6, stars: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3], coins: 77, totalCoins: 500,
    unlockedLevel: 11, currentLevel: 11, selectedCharacter: 'lumei',
    settings: { sfx: false, bgm: true, opacity: 0.5 } };
  const mig = Save.migrate(v6);
  ok('v6 存档迁移后 36 星无损', mig.stars.reduce((a, b) => a + b, 0) === 36, 'stars=' + mig.stars.join(','));
  ok('v6 存档迁移保留金币/进度', mig.totalCoins === 500 && mig.unlockedLevel === 11);
  ok('migrate 幂等（逐字段）', JSON.stringify(Save.migrate(mig)) === JSON.stringify(mig));
  const san = Save.sanitize({ version: 7, coins: -5, lives: 999, stars: 'bad', starBits: null, settings: 'x' });
  ok('脏数据被清洗（负数/越界/类型错）', san.coins === 0 && san.lives === 99 && SanityStars(san));
  function SanityStars(s) { return Array.isArray(s.stars) && s.stars.length === 12 && Array.isArray(s.starBits); }
  const code = Save.exportCode(san);
  const round = Save.importCode(code);
  ok('存档码导出/导入往返一致', !!round && JSON.stringify(round) === JSON.stringify(san),
    code.slice(0, 12) + '…');
  ok('非法存档码被拒绝', Save.importCode('PA1:@@@') === null && Save.importCode('XX') === null);

  console.log('== 6. 静态一致性 ==');
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const scriptSrcs = Array.from(idx.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1].split('?')[0]);
  const assetBlock = (sw.match(/ASSETS\s*=\s*\[([\s\S]*?)\n\];/) || [])[1] || '';
  const assets = Array.from(assetBlock.matchAll(/'([^']+)'/g)).map((m) => m[1].replace(/^\.\//, ''));
  const swScripts = assets.filter((a) => a.split('?')[0].endsWith('.js') && a.indexOf('js/') === 0)
    .map((a) => a.split('?')[0]);
  ok('sw.js 预缓存脚本与 HTML 顺序一致', JSON.stringify(swScripts) === JSON.stringify(scriptSrcs),
    'sw=' + swScripts.length + ' html=' + scriptSrcs.length);
  const swJsVersions = new Set(assets.filter((a) => a.indexOf('js/') === 0 && a.indexOf('?v=') > 0)
    .map((a) => a.split('?v=')[1]));
  const versions = new Set(Array.from(idx.matchAll(/\?v=(\d+)/g)).map((m) => m[1]));
  ok('HTML 只用一个版本号', versions.size === 1, Array.from(versions).join(','));
  const v = Number(Array.from(versions)[0]);
  ok('sw.js 脚本 ?v= 与 HTML 一致', swJsVersions.size === 1 && Array.from(swJsVersions)[0] === String(v),
    Array.from(swJsVersions).join(',') + ' vs ' + v);
  ok('HTML ?v= 与 main.js BUILD 一致', 'v' + v === BUILD, 'v=' + v + ' BUILD=' + BUILD);
  const cache = (sw.match(/CACHE_NAME\s*=\s*'([^']+)'/) || [])[1];
  ok('CACHE_NAME 与版本同步（v 版本+1）', cache === 'pixel-adventure-v' + (v + 1), cache + ' vs v' + v);

  const levelFiles = fs.readdirSync(path.join(ROOT, 'levels')).filter((f) => /^level-\d+\.json$/.test(f));
  ok('levels 目录 12 个关卡 JSON', levelFiles.length === 12, levelFiles.length + ' 个');
  const missingPrecache = levelFiles.map((f) => 'levels/' + f).filter((p) => assets.indexOf(p) < 0);
  ok('12 个关卡 JSON 全部进 SW 预缓存', missingPrecache.length === 0, missingPrecache.join(','));

  // main.js 里引用的 DOM id 必须在 HTML 中存在（缓存错配会让 UI 整体瘫痪）
  const idsUsed = new Set();
  for (const m of mainSrc.matchAll(/\$\('([\w-]+)'\)/g)) idsUsed.add(m[1]);
  for (const m of mainSrc.matchAll(/(?:setText|toggleClass|onClick)\('([\w-]+)'/g)) idsUsed.add(m[1]);
  const missingIds = Array.from(idsUsed).filter((id) => !h.byId.has(id));
  ok('main.js 引用的 DOM id 全部存在', missingIds.length === 0, missingIds.join(','));

  // 发布资源不得引用外部域名
  const ext = [];
  for (const f of ['index.html', 'style.css', 'sw.js', 'manifest.json'].concat(levelFiles.map((x) => 'levels/' + x))) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const m = text.match(/https?:\/\/(?!127\.0\.0\.1|localhost)[a-z0-9.-]+/i);
    if (m) ext.push(f + ':' + m[0]);
  }
  ok('无外部域名依赖', ext.length === 0, ext.slice(0, 3).join(','));

  // 每日/深渊生成链必须确定性（不允许 Math.random）
  const randHits = ['js/daily.js', 'js/abyss.js', 'js/room-gen.js']
    .filter((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').indexOf('Math.random') >= 0);
  ok('生成链无 Math.random（确定性）', randHits.length === 0, randHits.join(','));

  h.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    console.log('失败项：');
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error('测试基建自身异常：', e);
  process.exitCode = 2;
});
