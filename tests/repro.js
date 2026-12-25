// 最小复现：固定输入序列推进单关，异常时打印前后帧与地图局部
// 用法：node tests/repro.js <关卡号> <角色> [帧数]
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

const LEVEL = Number(process.argv[2] || 2);
const ROLE = process.argv[3] || 'lumei';
const FRAMES = Number(process.argv[4] || 3000);

function mapWindow(world, col, row, rx, ry) {
  const lines = [];
  const T = 16;
  const c0 = Math.max(0, col - rx), c1 = Math.min(world.map.cols - 1, col + rx);
  const r0 = Math.max(0, row - ry), r1 = Math.min(world.map.rows - 1, row + ry);
  lines.push('   列 ' + c0 + '..' + c1 + ' / 行 ' + r0 + '..' + r1 + '  (P=玩家所在格, realm=' + world.realm + ')');
  for (let r = r0; r <= r1; r++) {
    let s = '   r' + String(r).padStart(2) + ' ';
    for (let c = c0; c <= c1; c++) {
      const t = world.map.get(c, r);
      s += (c === col && r === row) ? 'P' : (t === '.' ? '.' : t);
    }
    lines.push(s + '   ' + (world.map.layerGrid && world.map.layerGrid[r]
      ? world.map.layerGrid[r].slice(c0, c1 + 1).map((v) => v === 'both' ? '=' : v).join('') : ''));
  }
  return lines.join('\n');
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(80);
  const W = h.window;
  const Game = W.Game;
  const I = W.Engine.Input;

  Game.save.selectedCharacter = ROLE;
  Game.save.currentLevel = LEVEL - 1;
  Game.save.lives = 3;
  Game.save.checkpoint = null;
  h.click('btn-continue');
  if (Game.state !== 'playing') { console.error('开局失败 state=' + Game.state); process.exitCode = 2; return; }

  const log = [];
  let firstEmbed = null;
  let firstStuck = null;
  let still = 0;
  let lastX = Game.world.player.x;
  const T = 16;

  for (let f = 0; f < FRAMES; f++) {
    I.keyboard.right = true;
    I.keyboard.left = false;
    I.keyboard.jump = f % 48 < 18;
    I.keyboard.fire = f % 120 === 0;
    I.keyboard.phase = f % 110 === 0;
    I.sync();
    h.tick(1);
    if (Game.state === 'gameover') {
      h.click('btn-gameover-continue');
      lastX = Game.world ? Game.world.player.x : 0;
      still = 0;
      continue;
    }
    if (Game.state === 'clear') { console.log('通关于第 ' + f + ' 帧'); break; }
    const world = Game.world;
    if (!world || world.status !== 'playing') continue;
    const p = world.player;
    const snap = {
      f, x: +p.x.toFixed(2), y: +p.y.toFixed(2), vx: +p.vx.toFixed(2), vy: +p.vy.toFixed(2),
      col: Math.floor(p.x / T), row: Math.floor(p.y / T),
      realm: world.realm, eject: world.phase && world.phase.eject ? JSON.stringify(world.phase.eject) : 'null',
      hitStun: world.phase ? world.phase.hitStun : 0,
      big: p.big, fire: p.fire, onGround: p.onGround, jumpsUsed: p.jumpsUsed,
      inWater: p.inWater, status: world.status, gameState: Game.state,
      solid: p.overlapsSolid(world.map, p.y, p.h)
    };
    log.push(snap);
    if (log.length > 90) log.shift();

    if (snap.solid && !firstEmbed) {
      firstEmbed = snap;
      console.log('\n=== 首次嵌入实心瓦片 @第 ' + f + ' 帧 ===');
      console.log(JSON.stringify(snap));
      console.log(mapWindow(world, snap.col, snap.row, 5, 3));
      console.log('--- 前 6 帧 ---');
      log.slice(-7, -1).forEach((s) => console.log(JSON.stringify(s)));
    }
    if (Math.abs(p.x - lastX) < 0.4) still++; else { still = 0; lastX = p.x; }
    if (still === 90 && !firstStuck) {
      firstStuck = snap;
      console.log('\n=== 首次卡死（90 帧无位移且按右）@第 ' + f + ' 帧 ===');
      console.log(JSON.stringify(snap));
      console.log(mapWindow(world, snap.col, snap.row, 6, 4));
      console.log('--- 前 10 帧 ---');
      log.slice(-11, -1).forEach((s) => console.log(JSON.stringify(s)));
    }
  }

  const p = Game.world && Game.world.player;
  console.log('\n结束：帧=' + FRAMES + ' 位置=' + (p ? Math.floor(p.x / T) + ',' + Math.floor(p.y / T) : '?') +
    ' 状态=' + Game.state + ' world.status=' + (Game.world && Game.world.status));
  console.log('首次嵌入：' + (firstEmbed ? '第 ' + firstEmbed.f + ' 帧 @' + firstEmbed.col + ',' + firstEmbed.row : '无'));
  console.log('首次卡死：' + (firstStuck ? '第 ' + firstStuck.f + ' 帧 @' + firstStuck.col + ',' + firstStuck.row : '无'));

  fs.writeFileSync('/tmp/pa_repro_log.json', JSON.stringify(log, null, 2));
  h.cleanup();
}

main().catch((e) => { console.error('复现脚本异常：', e); process.exitCode = 2; });
