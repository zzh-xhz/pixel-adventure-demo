// 星币可达性：用真实碰撞几何计算「玩家中心到星币中心的最近可达距离」
// 判定口径与 mechanics.js 一致：两轴中心距都 < starCoinRadius(9px) 才能拾取
// 用法：node tests/starcoin.js
'use strict';

const fs = require('fs');
const path = require('path');
const { createHarness, ROOT } = require('./harness');

const T = 16;

let pass = 0; let fail = 0; const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  PASS  ' + name); return true; }
  fail++; failures.push(name + (detail ? ' → ' + detail : ''));
  console.log('  FAIL  ' + name + (detail ? ' → ' + detail : ''));
  return false;
}

// 玩家 AABB（小体型 12×14）是否与实心/危险格重叠
function blocked(def, x, y, w, h, realm) {
  const c0 = Math.floor(x / T), c1 = Math.floor((x + w - 0.001) / T);
  const r0 = Math.floor(y / T), r1 = Math.floor((y + h - 0.001) / T);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const tile = def.grid[r] ? def.grid[r][c] : null;
      const layer = def.layerGrid && def.layerGrid[r] ? def.layerGrid[r][c] : 'both';
      if (layer !== 'both' && layer !== realm) continue;
      const swap = def.phaseTiles && def.phaseTiles[c + ',' + r];
      const t2 = swap ? (realm === 'B' ? swap.B : swap.A) : tile;
      if (t2 && (global_SOLID.has(t2) || global_HAZARD.has(t2))) return true;
    }
  }
  return false;
}
let global_SOLID = new Set();
let global_HAZARD = new Set();

// 在星币周围 ±4 格内扫描玩家所有可占据位置，返回中心点距星币中心的最近「切比雪夫」距离
function nearestReach(def, s, realm) {
  const cx = s.x * T + T / 2, cy = s.y * T + T / 2;
  const W = 12, H = 14;
  let best = Infinity, bestPos = null;
  const c0 = Math.max(0, s.x - 4), c1 = Math.min(def.cols - 1, s.x + 4);
  const r0 = Math.max(0, s.y - 4), r1 = Math.min(def.rows - 1, s.y + 4);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      for (let oy = 0; oy <= T - H; oy++) {
        for (let ox = 0; ox <= T - W; ox++) {
          const x = c * T + ox, y = r * T + oy;
          if (blocked(def, x, y, W, H, realm)) continue;
          const px = x + W / 2, py = y + H / 2;
          const dx = Math.abs(px - cx), dy = Math.abs(py - cy);
          const d = Math.max(dx, dy);
          if (d < best) { best = d; bestPos = { x: +x.toFixed(1), y: +y.toFixed(1), dx: +dx.toFixed(1), dy: +dy.toFixed(1) }; }
        }
      }
    }
  }
  return { best, bestPos, cx, cy };
}

async function main() {
  const h = createHarness();
  h.loadGame();
  await h.flush(80);
  const W = h.window;
  const E = W.Engine;
  global_SOLID = E.SOLID;
  global_HAZARD = E.HAZARD;
  const RADIUS = W.Config.TUNING.starCoinRadius || 9;
  console.log('拾取判定：两轴中心距都必须 < ' + RADIUS + 'px\n');

  const rows = [];
  for (const def of W.Levels) {
    for (let i = 0; i < def.starCoins.length; i++) {
      const s = def.starCoins[i];
      const realm = s.layer === 'both' ? 'A' : s.layer;
      const r = nearestReach(def, s, realm);
      rows.push({ level: def.world, idx: i, s, r });
      const reachable = r.best < RADIUS;
      const tag = reachable ? '可获得' : '不可获得';
      console.log('  ' + def.world + ' 星币' + (i + 1) + ' (' + s.x + ',' + s.y + ',' + s.layer + ') ' +
        '最近中心距 ' + (r.best === Infinity ? '∞' : r.best.toFixed(1) + 'px') + ' → ' + tag);
    }
  }

  console.log('');
  const bad = rows.filter((x) => !(x.r.best < RADIUS));
  ok('36 枚星币全部在拾取半径内可达', bad.length === 0,
    bad.map((b) => b.level + ' 星币' + (b.idx + 1) + '@' + b.s.x + ',' + b.s.y + ' 最近 ' +
      (b.r.best === Infinity ? '∞' : b.r.best.toFixed(1)) + 'px').join(' | '));

  // 负对照：把星币挪到空中后同一函数应判定可达，证明检测不是恒假
  const l3 = W.Levels[2];
  const probe = nearestReach(l3, { x: 100, y: 5, layer: 'both' }, 'A');
  ok('负对照：同列上方一格判为可达', probe.best < RADIUS, probe.best.toFixed(1) + 'px');

  fs.writeFileSync('/tmp/pa_starcoin_report.json',
    JSON.stringify(rows.map((x) => ({ level: x.level, idx: x.idx, star: x.s, best: x.r.best, pos: x.r.bestPos })), null, 2));

  h.cleanup();
  console.log('\n===== 汇总：' + pass + ' PASS / ' + fail + ' FAIL =====');
  if (fail) {
    failures.forEach((f) => console.log(' - ' + f));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('测试自身异常：', e); process.exitCode = 2; });
