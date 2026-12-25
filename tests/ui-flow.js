// UI 状态机回归：逐个打开/返回所有面板，校验「只有一个屏可见」与状态字段
// 用法：node tests/ui-flow.js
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

const SCREENS = ['screen-menu', 'screen-levels', 'screen-daily', 'screen-abyss', 'screen-growth',
  'screen-pause', 'screen-clear', 'screen-gameover', 'screen-settings', 'screen-bestiary'];

function visibleScreens(h) {
  return SCREENS.filter((id) => {
    const el = h.byId.get(id);
    return el && !el.classList.contains('hidden');
  });
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(80);
  const W = h.window;
  const Game = W.Game;
  ok('启动后只显示主菜单', JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-menu']),
    visibleScreens(h).join(','));
  ok('游戏状态为 menu', Game.state === 'menu', Game.state);

  const flows = [
    ['选择关卡', 'btn-levels', 'btn-levels-back', 'levels', 'screen-levels'],
    ['每日挑战', 'btn-daily', 'btn-daily-back', 'daily', 'screen-daily'],
    ['深渊试炼', 'btn-abyss', 'btn-abyss-back', 'abyss', 'screen-abyss'],
    ['局外成长', 'btn-growth', 'btn-growth-back', 'growth', 'screen-growth'],
    ['设置', 'btn-settings', 'btn-settings-back', 'settings', 'screen-settings'],
    ['怪物图鉴', 'btn-bestiary', 'btn-bestiary-back', 'bestiary', 'screen-bestiary']
  ];
  for (const [label, enter, back, state, screen] of flows) {
    h.click(enter);
    ok(label + '：进入后状态与唯一的屏正确',
      Game.state === state && JSON.stringify(visibleScreens(h)) === JSON.stringify([screen]),
      'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
    h.click(back);
    ok(label + '：返回后回到主菜单且屏唯一',
      Game.state === 'menu' && JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-menu']),
      'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
  }

  console.log('== 暂停 → 设置 → 返回 的 prevState 往返 ==');
  Game.save.currentLevel = 0;
  h.click('btn-continue');
  const inGame = Game.state === 'playing';
  ok('可以开始第一关', inGame, 'state=' + Game.state);
  if (inGame) {
    h.tick(30);
    h.click('pause-btn');
    ok('暂停后停在暂停屏', Game.state === 'paused' && visibleScreens(h).indexOf('screen-pause') >= 0,
      'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
    h.click('btn-pause-settings');
    ok('暂停中进设置：prevState=paused', Game.state === 'settings' && Game.prevState === 'paused',
      'state=' + Game.state + ' prev=' + Game.prevState);
    h.click('btn-settings-back');
    ok('设置返回后回到暂停屏', Game.state === 'paused' && visibleScreens(h).indexOf('screen-pause') >= 0,
      'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
    h.click('btn-resume');
    ok('继续游戏后恢复 playing 且触屏控件可见', Game.state === 'playing' &&
      !h.byId.get('touch-controls').classList.contains('hidden'),
      'state=' + Game.state);
    h.tick(30);
    ok('恢复后 30 帧无异常', h.ctxErrors.length === 0 && h.hasPendingFrame,
      h.ctxErrors.slice(0, 2).join(' | '));

    // 暂停 → 选关 → 返回主流程
    h.click('pause-btn');
    h.click('btn-pause-levels');
    ok('暂停后可跳到选关屏', Game.state === 'levels' && visibleScreens(h).indexOf('screen-levels') >= 0,
      'state=' + Game.state);
    h.click('btn-levels-back');
    ok('从选关回主菜单', Game.state === 'menu' && JSON.stringify(visibleScreens(h)) === JSON.stringify(['screen-menu']),
      'state=' + Game.state + ' screens=' + visibleScreens(h).join(','));
    console.log('        （观察：回菜单后 Game.world ' + (Game.world ? '仍残留' : '已清空') + '）');
  }

  console.log('== 设置项逐项切换 ==');
  h.click('btn-settings');
  const list = h.byId.get('settings-list');
  const rows = (list && list.children) || [];
  ok('设置面板渲染出条目', rows.length >= 6, rows.length + ' 条');
  let toggled = 0;
  for (const row of rows) {
    const btn = (row.children || []).find((c) => c.tagName === 'BUTTON');
    if (btn) { btn.click(); toggled++; }
  }
  ok('所有设置项可点击且不抛错', toggled === rows.length, toggled + '/' + rows.length);
  ok('切换设置后存档仍可持久化', !!h.localStorage.getItem('pixel-adventure-save-v1'));
  h.click('btn-settings-back');
  ok('设置关闭后回到菜单', Game.state === 'menu', Game.state);

  console.log('== 导出 / 导入存档码 ==');
  h.sandbox.prompt = (msg, def) => def;
  let prompted = '';
  h.sandbox.prompt = (msg, def) => { prompted = def; return null; };
  h.click('btn-settings');
  h.click('btn-export');
  ok('导出存档码前缀为 PA1:', String(prompted).indexOf('PA1:') === 0, String(prompted).slice(0, 10));
  const goodCode = prompted;
  h.click('btn-settings-back');
  Game.save.totalCoins = 1234;
  h.click('btn-settings');
  h.sandbox.prompt = () => goodCode;
  h.click('btn-import');
  ok('导入后存档被覆盖为旧值', Game.save.totalCoins !== 1234, 'totalCoins=' + Game.save.totalCoins);
  h.click('btn-settings-back');

  console.log('== 清除本地数据不删主存档 ==');
  const before = h.localStorage.getItem('pixel-adventure-save-v1');
  h.click('btn-settings');
  const clearBtn = h.byId.get('btn-localdata-clear');
  clearBtn.click();                       // 第一次进入待确认态
  clearBtn.click();                       // 第二次真正清除
  const after = h.localStorage.getItem('pixel-adventure-save-v1');
  ok('主存档 key 在「清除本地数据」后仍存在', !!after, String(after).slice(0, 20));
  ok('主存档内容逐字节未变', before === after, before === after ? '' : '内容被改写');
  h.click('btn-settings-back');

  console.log('== 每日挑战 / 深渊 面板数据 ==');
  h.click('btn-daily');
  const dailyStats = h.byId.get('daily-stats');
  const dailyBoard = h.byId.get('daily-board');
  const dailySub = h.byId.get('daily-sub');
  ok('每日面板统计文本已填充', /星尘/.test(dailyStats.textContent), dailyStats.textContent.slice(0, 40));
  ok('每日面板显示日期与种子', /20\d{6} · 种子 \d+/.test(dailySub.textContent), dailySub.textContent);
  ok('每日面板渲染本地榜单 7 行', (dailyBoard.children || []).length === 7,
    (dailyBoard.children || []).length + ' 行');
  h.click('btn-daily-back');
  h.click('btn-abyss');
  const abyssStats = h.byId.get('abyss-stats');
  const abyssSub = h.byId.get('abyss-sub');
  ok('深渊面板统计文本已填充', abyssStats.textContent.length > 0, abyssStats.textContent.slice(0, 40));
  ok('深渊面板显示房间/层数信息', abyssSub.textContent.length > 0, abyssSub.textContent);
  h.click('btn-abyss-back');

  console.log('== 竖屏/缩放：resize 写入按钮尺寸 ==');
  h.document.dispatch('resize');
  const stage = h.byId.get('stage');
  ok('resize 后写入 --btn-jump 变量', !!stage.style.getPropertyValue('--btn-jump'),
    stage.style.getPropertyValue('--btn-jump'));
  ok('resize 后写入 --btn-font 变量', !!stage.style.getPropertyValue('--btn-font'),
    stage.style.getPropertyValue('--btn-font'));
  const jumpVar = parseFloat(stage.style.getPropertyValue('--btn-jump'));
  ok('按钮尺寸为合法正数（非 NaN）', Number.isFinite(jumpVar) && jumpVar > 0, String(jumpVar));

  ok('全程无异常 toast', !h.toasts.some((t) => /异常|失败/.test(t)), h.toasts.filter((t) => /异常|失败/.test(t))[0] || '');
  ok('全程无绘制异常', h.ctxErrors.length === 0, h.ctxErrors.slice(0, 3).join(' | '));

  h.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
