// 巡检探针：逐关逐角色推进，检测卡死 / 嵌入实心 / 越界 / 推进率 / 绘制异常
// 用法：node tests/probe.js [帧数] [角色]
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

const FRAMES = Number(process.argv[2]) || 3000;
const ROLES = process.argv[3] ? [process.argv[3]] : ['lulu', 'lumei', 'niuniu'];

function sample(world) {
  const p = world.player;
  const map = world.map;
  return {
    x: p.x, y: p.y,
    col: Math.floor(p.x / 16),
    row: Math.floor(p.y / 16),
    solid: p.overlapsSolid(map, p.y, p.h),
    below: p.y > map.rows * 16 + 16,
    left: p.x < -24,
    right: p.x > map.cols * 16 + 8,
    status: world.status,
    state: null
  };
}

async function runLevel(h, index, role) {
  const Game = h.window.Game;
  const Levels = h.window.Levels;
  Game.save.selectedCharacter = role;
  Game.save.currentLevel = index;
  Game.save.lives = 3;
  Game.save.checkpoint = null;
  h.click('btn-continue');
  if (Game.state !== 'playing' || !Game.world) return { error: '开局失败 state=' + Game.state };

  const stats = { deaths: 0, stuck: 0, embedded: 0, fellOut: 0, maxCol: 0, frames: 0,
    clear: false, stuckAt: [], embeddedAt: [], fellAt: [] };
  let lastX = Game.world.player.x;
  let stillFrames = 0;
  const I = h.window.Engine.Input;

  for (let f = 0; f < FRAMES; f++) {
    I.keyboard.right = true;
    I.keyboard.left = false;
    I.keyboard.jump = f % 48 < 18;
    I.keyboard.fire = f % 120 === 0;
    I.keyboard.phase = f % 110 === 0;      // 单帧按下，制造切界边沿
    I.sync();
    h.tick(1);
    stats.frames++;
    if (!h.hasPendingFrame) { stats.error = '主循环死亡'; break; }

    const Game2 = h.window.Game;
    if (Game2.state === 'gameover') {
      stats.deaths++;
      if (stats.deaths > 20) { stats.error = '死亡次数过多'; break; }
      h.click('btn-gameover-continue');
      lastX = Game2.world ? Game2.world.player.x : 0;
      stillFrames = 0;
      continue;
    }
    if (Game2.state === 'clear') { stats.clear = true; break; }
    const world = Game2.world;
    if (!world) continue;
    const s = sample(world);
    s.state = Game2.state;
    if (world.status === 'playing') {
      stats.maxCol = Math.max(stats.maxCol, s.col);
      if (s.solid) {
        stats.embedded++;
        if (stats.embeddedAt.length < 3) stats.embeddedAt.push(s.col + ',' + s.row);
      }
      if (s.below || s.left || s.right) {
        stats.fellOut++;
        if (stats.fellAt.length < 3) stats.fellAt.push(s.col + ',' + s.row);
      }
      if (Math.abs(world.player.x - lastX) < 0.4) stillFrames++;
      else { stillFrames = 0; lastX = world.player.x; }
      if (stillFrames === 90) {
        stats.stuck++;
        if (stats.stuckAt.length < 3) stats.stuckAt.push(s.col + ',' + s.row);
      }
    }
  }
  I.keyboard.right = false; I.keyboard.jump = false; I.keyboard.fire = false;
  I.keyboard.phase = false; I.sync();

  const lv = Levels[index];
  stats.cols = lv ? lv.cols : 1;
  stats.pct = Math.round((stats.maxCol / stats.cols) * 100);
  return stats;
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(80);
  const Game = h.window.Game;
  if (!Game.levelsReady) { console.error('关卡未就绪'); process.exitCode = 2; return; }

  const rows = [];
  for (const role of ROLES) {
    for (let i = 0; i < 12; i++) {
      const errBefore = h.ctxErrors.length;
      const toastBefore = h.toasts.length;
      let r;
      try {
        r = await runLevel(h, i, role);
      } catch (e) {
        r = { error: '测试抛错：' + e.message };
      }
      r.ctx = h.ctxErrors.slice(errBefore);
      r.toasts = h.toasts.slice(toastBefore).filter((t) => /异常|失败/.test(t));
      r.level = i + 1;
      r.role = role;
      rows.push(r);
      // 回菜单，避免状态污染下一关
      h.window.Game.state = 'menu';
      h.window.Game.world = null;
    }
  }

  console.log('\n关卡 角色   结局      推进   死亡 卡死 嵌入 越界  问题');
  console.log('---------------------------------------------------------------');
  let bad = 0;
  for (const r of rows) {
    if (r.error) {
      console.log((r.level + '').padEnd(4) + ' ' + r.role.padEnd(7) + ' 错误      -      -    -    -    -    ' + r.error);
      bad++;
      continue;
    }
    const issues = [];
    if (r.stuck) issues.push('卡死@' + r.stuckAt.join(' '));
    if (r.embedded) issues.push('嵌入@' + r.embeddedAt.join(' '));
    if (r.fellOut) issues.push('越界@' + r.fellAt.join(' '));
    if (r.ctx.length) issues.push('绘制:' + r.ctx[0]);
    if (r.toasts.length) issues.push('toast:' + r.toasts[0]);
    if (issues.length) bad++;
    console.log(
      (r.level + '').padEnd(4) + ' ' + r.role.padEnd(7) + ' ' +
      (r.clear ? '通关    ' : '未通关  ') + ' ' +
      String(r.pct + '%').padEnd(5) + ' ' +
      String(r.deaths).padEnd(4) + ' ' +
      String(r.stuck).padEnd(4) + ' ' +
      String(r.embedded).padEnd(4) + ' ' +
      String(r.fellOut).padEnd(4) + ' ' +
      issues.slice(0, 2).join(' | ')
    );
  }
  console.log('---------------------------------------------------------------');
  console.log('异常项：' + bad + ' / ' + rows.length + '（帧数 ' + FRAMES + '）');

  // 报告写到 /tmp：中间产物不入库
  fs.writeFileSync('/tmp/pa_probe_report.json', JSON.stringify(rows, null, 2));
  h.cleanup();
  if (bad) process.exitCode = 1;
}

main().catch((e) => { console.error('探针自身异常：', e); process.exitCode = 2; });
