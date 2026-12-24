(function (global) {
  'use strict';

  const ROWS = 17;

  function createLevel(cfg) {
    const cols = cfg.cols;
    const g = Array.from({ length: ROWS }, () => Array(cols).fill('.'));
    // 每格的 layer 归属：'A' / 'B' / 'both'；旧关卡不调用 a.layer 即全部 both
    const lg = Array.from({ length: ROWS }, () => Array(cols).fill('both'));
    const swaps = Object.assign({}, cfg.phaseTiles || {});
    let curLayer = 'both';
    const put = (x, y, t) => {
      if (x >= 0 && x < cols && y >= 0 && y < ROWS) { g[y][x] = t; lg[y][x] = curLayer; }
    };
    const fill = (x1, y1, x2, y2, t) => {
      for (let y = Math.max(0, y1); y <= Math.min(ROWS - 1, y2); y++) {
        for (let x = Math.max(0, x1); x <= Math.min(cols - 1, x2); x++) put(x, y, t);
      }
    };
    const api = {
      put, fill,
      ground: (x1, x2, y) => fill(x1, y == null ? 15 : y, x2, ROWS - 1, '#'),
      gap: (x1, x2, y) => fill(x1, y == null ? 15 : y, x2, ROWS - 1, '.'),
      lava: (x1, x2, y) => fill(x1, y == null ? 16 : y, x2, 16, '~'),
      water: (x1, x2, y1, y2) => fill(x1, y1, x2, y2 == null ? 16 : y2, 'W'),
      bricks: (x1, x2, y, pattern) => {
        const p = pattern || 'B?B?';
        for (let x = x1; x <= x2; x++) {
          const t = p[(x - x1) % p.length];
          if (t !== '.') put(x, y, t);
        }
      },
      pipe: (x, h, gy, withPlant) => {
        const base = gy == null ? 15 : gy;
        for (let i = 0; i < h; i++) {
          put(x, base - h + i, i === 0 ? 'T' : 'P');
          put(x + 1, base - h + i, i === 0 ? 't' : 'p');
        }
        if (withPlant) put(x, base - h - 1, 'R');
      },
      coins: (x1, x2, y, step) => { for (let x = x1; x <= x2; x += step || 1) put(x, y, 'C'); },
      coinArc: (cx, topY, n) => {
        for (let i = 0; i < n; i++) {
          const dy = Math.round(Math.abs(i - (n - 1) / 2) * 0.7);
          put(cx + i, topY + dy, 'C');
        }
      },
      enemy: (type, x, y) => put(x, y, ({ koopa: 'K', piranha: 'R', spiky: 'I', cannon: 'A', ghost: 'V' })[type] || 'E'),
      cannon: (x, y) => put(x, y, 'A'),
      platform: (x, y, w, axis, range, speed, phase) => {
        (cfg.platforms || (cfg.platforms = [])).push({ x, y, w, axis, range, speed, phase });
      },
      spring: (x, y) => put(x, y, '^'),
      conveyor: (x1, x2, y, dir) => { for (let x = x1; x <= x2; x++) put(x, y, dir === 'left' ? '<' : '>'); },
      hidden: (x, y, content) => { put(x, y, 'N'); (cfg.hiddenContents || (cfg.hiddenContents = {}))[x + ',' + y] = content || '1up'; },
      coinBrick: (x, y) => put(x, y, 'O'),
      fireBlock: (x, y) => put(x, y, 'f'),
      oneUp: (x, y) => put(x, y, '1'),
      key: (x, y) => put(x, y, 'Y'),
      door: (x, y) => put(x, y, 'D'),
      warp: (fc, fr, tc, tr, bonus) => {
        (cfg.warps || (cfg.warps = [])).push({ from: { col: fc, row: fr }, to: { col: tc, row: tr }, bonus: !!bonus });
      },
      boss: (x, y) => { put(x, y, 'L'); cfg.boss = true; },
      checkpoint: (x, y) => put(x, y == null ? 14 : y, 'H'),
      flag: (x, y) => put(x, y == null ? 4 : y, 'F'),
      // layer 作用域：之后写入的格子归属该界，直到再次调用
      layer: (l) => { curLayer = (l === 'A' || l === 'B' || l === 'both') ? l : 'both'; },
      // 同一几何位在 A/B 界是不同瓦片（尖刺变平台）
      phaseSwap: (x, y, tileA, tileB) => {
        put(x, y, tileA);
        swaps[x + ',' + y] = { A: tileA, B: tileB };
      },
      // 双界教学段：x 为触发列，hint 为是否做首次呼吸高亮
      phaseSegment: (x, kind, hint) => {
        (cfg.phaseSegments || (cfg.phaseSegments = [])).push({ x, kind, hint: !!hint });
      }
    };
    cfg.build(api);
    // 开局 1 秒就能吃到金币，立刻给正反馈
    for (let c = 4; c <= 9; c++) if (g[13][c] === '.') { g[13][c] = 'C'; lg[13][c] = 'both'; }
    return {
      id: cfg.id, name: cfg.name, world: cfg.world, theme: cfg.theme,
      time: cfg.time, cols, rows: ROWS, grid: g,
      layerGrid: lg, phaseTiles: swaps, phaseSegments: cfg.phaseSegments || [],
      platforms: cfg.platforms || [], warps: cfg.warps || [],
      hiddenContents: cfg.hiddenContents || {}, boss: !!cfg.boss,
      spawn: { col: 2, row: 14 }
    };
  }

  const LEVELS = [
    createLevel({
      id: 1, name: '绿野初程', world: '1-1', theme: 'grass', time: 300, cols: 108,
      build(a) {
        a.ground(0, 107);
        // 前半段纯传统跳跃：砖块、管道、敌人布局沿用 v6
        a.gap(76, 78);
        a.bricks(10, 17, 11, 'B?BB'); a.put(13, 7, 'm'); a.coins(10, 17, 10);
        a.hidden(20, 11, '1up');
        a.pipe(23, 2); a.pipe(54, 3); a.pipe(84, 2);
        a.bricks(32, 38, 11, 'B?B?B'); a.coinArc(32, 8, 7);
        a.enemy('goomba', 19, 14); a.enemy('goomba', 35, 14);
        a.enemy('goomba', 56, 14); a.enemy('goomba', 66, 14); a.enemy('goomba', 92, 14);
        a.coins(76, 78, 12);
        a.fireBlock(19, 10);
        a.bricks(60, 66, 10, 'B?B'); a.fireBlock(63, 10); a.coins(60, 66, 9);
        a.checkpoint(58, 14); a.flag(102, 4);

        // 中段无文字教学：both 层深坑 + B 界桥，A 界只能看到 25% 轮廓
        a.gap(44, 51); a.lava(44, 51);
        a.layer('B'); a.fill(44, 15, 51, 15, 'S'); a.layer('both');
        a.coins(44, 51, 10);
        a.phaseSegment(42, 'firstPit', true);
      }
    }),
    createLevel({
      id: 2, name: '砖块迷阵', world: '1-2', theme: 'grass', time: 300, cols: 116,
      build(a) {
        a.ground(0, 115);
        a.gap(36, 47); a.gap(70, 73); a.gap(96, 98);
        // 顶点切界：B 界桥面正好位于跳跃最高点，A 界封顶且坑宽超过单跳射程
        a.lava(36, 47);
        // A 界只封住起跳侧顶部，逼出固定跳跃弧线
        a.layer('A'); a.fill(36, 7, 38, 7, 'S'); a.layer('both');
        // B 界是一条只容纳跳跃最高点的通道：上下厚壁让早/晚切界的推出必然失败而回滚
        a.layer('B');
        a.fill(36, 6, 38, 14, 'S');
        a.fill(39, 6, 47, 7, 'S');
        a.fill(39, 9, 47, 14, 'S');
        a.layer('both');
        a.coins(39, 47, 8);
        a.phaseSegment(34, 'apex', false);
        a.bricks(8, 22, 11, 'B?BB?B'); a.put(15, 7, 's'); a.coins(8, 22, 10);
        a.coinBrick(18, 11); a.hidden(24, 11, 'star');
        a.pipe(27, 3); a.pipe(54, 2); a.pipe(86, 3);
        a.spring(88, 14);
        a.enemy('koopa', 30, 14); a.enemy('goomba', 48, 14);
        a.enemy('koopa', 62, 14); a.enemy('spiky', 80, 14); a.enemy('koopa', 104, 14);
        a.bricks(42, 49, 10, 'B?B?B?'); a.coins(42, 49, 9);
        a.bricks(60, 66, 7, 'B?B?B'); a.coins(60, 66, 6);
        a.coins(70, 73, 12);
        a.bricks(76, 83, 11, 'B?B?B'); a.put(79, 7, 'm');
        a.checkpoint(56, 14); a.flag(110, 4);
      }
    }),
    createLevel({
      id: 3, name: '地下洞窟', world: '1-3', theme: 'cave', time: 320, cols: 122,
      build(a) {
        a.ground(0, 121); a.fill(0, 0, 121, 0, '#');
        a.gap(22, 25); a.lava(22, 25);
        a.gap(52, 56); a.lava(52, 56);
        a.gap(84, 88); a.lava(84, 88);
        a.bricks(8, 18, 11, 'B?B?'); a.put(12, 7, 'm'); a.hidden(16, 11, '1up');
        a.pipe(32, 3, 15, true); a.pipe(66, 3, 15, true); a.pipe(98, 3, 15, true);
        a.fill(50, 14, 58, 14, 'X'); a.fill(82, 14, 90, 14, 'X');
        // 尖刺变平台：同一几何位 A 界是危险、B 界是可行走地面
        for (let x = 22; x <= 25; x++) a.phaseSwap(x, 15, '!', 'S');
        a.phaseSegment(20, 'spikes', false);
        a.coins(22, 25, 11); a.coins(52, 56, 11); a.coins(84, 88, 11);
        a.bricks(38, 46, 9, 'B?B?B'); a.coins(38, 46, 8);
        a.enemy('goomba', 16, 14); a.enemy('goomba', 44, 14);
        a.enemy('koopa', 72, 14); a.enemy('goomba', 108, 14);
        // 管道传送到高空隐藏奖励房，再从右端返回主路
        a.pipe(40, 3);
        a.warp(40, 12, 96, 8, true);
        a.fill(94, 8, 104, 8, 'S'); a.coins(95, 102, 6); a.oneUp(100, 6);
        a.warp(103, 8, 50, 15, false);
        a.checkpoint(60, 14); a.flag(116, 4);
      }
    }),
    createLevel({
      id: 4, name: '高空跳台', world: '1-4', theme: 'sky', time: 320, cols: 126,
      build(a) {
        a.ground(0, 24); a.ground(30, 48); a.ground(55, 72);
        a.ground(78, 102); a.ground(108, 125);
        a.gap(25, 29); a.gap(49, 54); a.gap(73, 77); a.gap(103, 107);
        a.platform(25, 13, 3, 'x', 2, 0.9, 0);
        a.platform(50, 12, 3, 'x', 2, 1.0, 1.2);
        a.platform(74, 11, 3, 'x', 3, 0.8, 0.5);
        a.platform(103, 12, 3, 'y', 2, 0.9, 0);
        a.bricks(8, 16, 10, 'B?B?'); a.coins(8, 16, 9); a.fireBlock(12, 10);
        a.coinArc(25, 9, 6); a.coinArc(49, 9, 7); a.coinArc(73, 9, 6); a.coinArc(103, 9, 6);
        a.bricks(36, 44, 10, 'B?B?B'); a.put(40, 6, 'm');
        a.bricks(60, 68, 9, 'B?B?'); a.hidden(64, 9, 'star');
        a.enemy('goomba', 14, 14); a.enemy('koopa', 39, 14);
        a.enemy('goomba', 64, 14); a.enemy('koopa', 90, 14); a.enemy('ghost', 94, 12);
        a.checkpoint(62, 14); a.flag(120, 4);
      }
    }),
    createLevel({
      id: 5, name: '沙漠遗迹', world: '1-5', theme: 'desert', time: 320, cols: 130,
      build(a) {
        a.ground(0, 129);
        a.gap(30, 32); a.gap(74, 76); a.gap(108, 109);
        a.conveyor(12, 22, 15, 'right'); a.conveyor(48, 58, 15, 'left');
        a.conveyor(88, 98, 15, 'right');
        a.bricks(8, 20, 10, 'B?B?B'); a.coins(8, 20, 9); a.fireBlock(15, 10);
        a.pipe(26, 3, 15, true); a.pipe(64, 3, 15, true); a.pipe(102, 3, 15, true);
        a.spring(36, 14); a.spring(80, 14);
        a.coinArc(30, 9, 6); a.coinArc(74, 9, 6); a.coinArc(108, 10, 5);
        a.coinBrick(44, 10); a.hidden(52, 10, '1up');
        a.enemy('cannon', 42, 14); a.enemy('spiky', 56, 14);
        a.enemy('koopa', 70, 14); a.enemy('cannon', 92, 14); a.enemy('goomba', 116, 14);
        a.checkpoint(66, 14); a.flag(124, 4);
      }
    }),
    createLevel({
      id: 6, name: '蘑菇峡谷', world: '2-1', theme: 'grass', time: 320, cols: 132,
      build(a) {
        a.ground(0, 131);
        a.gap(28, 29); a.gap(64, 66); a.gap(100, 101);
        a.pipe(12, 2); a.pipe(22, 3, 15, true); a.pipe(46, 3, 15, true);
        a.pipe(82, 3, 15, true); a.pipe(112, 3);
        a.bricks(34, 42, 11, 'B?B?B'); a.put(38, 7, 's'); a.fireBlock(40, 11);
        a.bricks(72, 80, 10, 'B?B?B'); a.coinBrick(76, 10);
        a.fill(63, 14, 69, 14, 'X'); a.fill(99, 14, 104, 14, 'X');
        a.coins(28, 29, 11); a.coins(64, 66, 11); a.coins(100, 101, 11);
        a.coinArc(34, 8, 9); a.spring(54, 14);
        a.enemy('koopa', 17, 14); a.enemy('goomba', 38, 14);
        a.enemy('koopa', 56, 14); a.enemy('spiky', 76, 14);
        a.enemy('koopa', 92, 14); a.enemy('goomba', 118, 14);
        a.checkpoint(70, 14); a.flag(126, 4);
      }
    }),
    createLevel({
      id: 7, name: '深渊回廊', world: '2-2', theme: 'cave', time: 340, cols: 138,
      build(a) {
        a.ground(0, 137); a.fill(0, 0, 137, 0, '#');
        a.gap(18, 21); a.lava(18, 21); a.gap(40, 45); a.lava(40, 45);
        a.gap(66, 70); a.lava(66, 70); a.gap(92, 97); a.lava(92, 97);
        a.gap(116, 120); a.lava(116, 120);
        a.platform(40, 12, 3, 'x', 2, 1.0, 0);
        a.platform(92, 11, 3, 'x', 3, 0.85, 1);
        a.fill(17, 14, 22, 14, 'X'); a.fill(65, 14, 71, 14, 'X'); a.fill(115, 14, 121, 14, 'X');
        a.bricks(10, 16, 10, 'B?B?'); a.put(13, 6, 'm'); a.fireBlock(15, 10);
        a.bricks(50, 58, 9, 'B?B?B'); a.coins(50, 58, 8);
        a.pipe(30, 3, 15, true); a.pipe(80, 3, 15, true); a.pipe(106, 3, 15, true);
        a.coins(40, 45, 9); a.coins(66, 70, 9); a.coins(92, 97, 8);
        a.enemy('goomba', 14, 14); a.enemy('koopa', 52, 14); a.enemy('ghost', 62, 11);
        a.enemy('goomba', 85, 14); a.enemy('spiky', 110, 14);
        a.checkpoint(74, 14); a.flag(132, 4);
      }
    }),
    createLevel({
      id: 8, name: '水下世界', world: '2-3', theme: 'water', time: 340, cols: 130,
      build(a) {
        a.ground(0, 129);
        a.gap(24, 48); a.ground(24, 48, 16); a.water(24, 48, 5, 15);
        a.gap(74, 100); a.ground(74, 100, 16); a.water(74, 100, 5, 15);
        a.bricks(8, 18, 10, 'B?B?B'); a.coins(8, 18, 9); a.oneUp(13, 10);
        a.coins(25, 47, 11, 2); a.coins(27, 45, 7, 3);
        a.coins(75, 99, 11, 2); a.coins(77, 97, 7, 3);
        a.bricks(55, 68, 9, 'B?B?B'); a.coins(55, 68, 8); a.fireBlock(61, 9);
        a.enemy('goomba', 15, 14); a.enemy('koopa', 58, 14);
        a.enemy('ghost', 32, 9); a.enemy('ghost', 86, 9);
        a.enemy('goomba', 112, 14); a.enemy('spiky', 118, 14);
        a.checkpoint(70, 14); a.flag(124, 4);
      }
    }),
    createLevel({
      id: 9, name: '云端要塞', world: '2-4', theme: 'sky', time: 340, cols: 142,
      build(a) {
        a.ground(0, 23); a.ground(28, 54); a.ground(59, 82);
        a.ground(87, 118); a.ground(123, 141);
        a.platform(24, 12, 3, 'x', 2, 1.0, 0);
        a.platform(55, 11, 3, 'y', 2, 0.9, 0.6);
        a.platform(83, 12, 3, 'x', 2, 0.85, 1.4);
        a.platform(119, 11, 3, 'y', 2, 1.0, 0);
        a.bricks(8, 18, 10, 'B?B?B'); a.put(13, 6, 's'); a.fireBlock(16, 10);
        a.bricks(32, 44, 9, 'B?B?B?'); a.coins(32, 44, 8);
        a.bricks(62, 74, 10, 'B?B?B'); a.put(68, 6, 'm'); a.coinBrick(71, 10);
        a.bricks(94, 108, 9, 'B?B?B?'); a.coins(94, 108, 8);
        a.coinArc(23, 9, 6); a.coinArc(54, 9, 6); a.coinArc(82, 9, 6); a.coinArc(118, 9, 6);
        a.enemy('koopa', 15, 14); a.enemy('goomba', 38, 14);
        a.enemy('koopa', 68, 14); a.enemy('ghost', 92, 11); a.enemy('koopa', 100, 14);
        a.enemy('spiky', 130, 14);
        a.checkpoint(64, 14); a.flag(136, 4);
      }
    }),
    createLevel({
      id: 10, name: '蒸汽工厂', world: '3-1', theme: 'castle', time: 350, cols: 144,
      build(a) {
        a.ground(0, 143); a.fill(0, 0, 143, 0, '#');
        a.gap(38, 42); a.lava(38, 42); a.gap(88, 92); a.lava(88, 92);
        a.fill(36, 14, 44, 14, 'X'); a.fill(86, 14, 94, 14, 'X');
        a.conveyor(10, 24, 15, 'right'); a.conveyor(52, 66, 15, 'left'); a.conveyor(104, 118, 15, 'right');
        a.bricks(8, 20, 10, 'B?B?B'); a.fireBlock(14, 10);
        a.bricks(48, 60, 9, 'B?B?B'); a.coins(48, 60, 8);
        a.bricks(98, 110, 10, 'B?B?B'); a.hidden(104, 10, 'star');
        a.cannon(30, 14); a.cannon(76, 14); a.cannon(122, 14);
        a.enemy('spiky', 46, 14); a.enemy('koopa', 72, 14); a.enemy('spiky', 114, 14);
        a.key(56, 8); a.door(82, 14);
        a.spring(26, 14); a.spring(96, 14);
        a.checkpoint(70, 14); a.flag(138, 4);
      }
    }),
    createLevel({
      id: 11, name: '熔岩城堡', world: '3-2', theme: 'castle', time: 360, cols: 148,
      build(a) {
        a.ground(0, 147); a.fill(0, 0, 147, 0, '#');
        a.gap(22, 26); a.lava(22, 26); a.gap(56, 61); a.lava(56, 61);
        a.gap(90, 94); a.lava(90, 94); a.gap(120, 124); a.lava(120, 124);
        a.platform(56, 12, 3, 'x', 2, 1.0, 0);
        a.platform(90, 11, 3, 'x', 3, 0.9, 1.2);
        a.fill(21, 14, 27, 14, 'X'); a.fill(55, 14, 62, 14, 'X');
        a.fill(89, 14, 95, 14, 'X'); a.fill(119, 14, 125, 14, 'X');
        a.bricks(8, 18, 10, 'B?B?B?'); a.put(13, 6, 'm'); a.fireBlock(17, 10);
        a.bricks(42, 50, 9, 'B?B?B'); a.put(46, 5, 's');
        a.bricks(70, 82, 9, 'B?B?B'); a.coins(70, 82, 8); a.coinBrick(76, 9);
        a.bricks(104, 114, 9, 'B?B?B'); a.coins(104, 114, 8);
        a.pipe(34, 3, 15, true); a.pipe(100, 3, 15, true);
        a.coinArc(56, 8, 7); a.coinArc(90, 8, 6); a.coinArc(120, 8, 6);
        a.enemy('koopa', 16, 14); a.enemy('spiky', 44, 14);
        a.enemy('ghost', 68, 11); a.enemy('cannon', 84, 14);
        a.enemy('spiky', 110, 14); a.enemy('koopa', 136, 14);
        a.checkpoint(74, 14); a.flag(142, 4);
      }
    }),
    createLevel({
      id: 12, name: '最终决战', world: '3-3', theme: 'castle', time: 360, cols: 132,
      build(a) {
        a.ground(0, 131); a.fill(0, 0, 131, 0, '#');
        a.gap(26, 29); a.lava(26, 29); a.gap(58, 62); a.lava(58, 62);
        a.fill(25, 14, 30, 14, 'X'); a.fill(57, 14, 63, 14, 'X');
        a.bricks(8, 18, 10, 'B?B?B'); a.fireBlock(13, 10); a.coins(8, 18, 9);
        a.bricks(36, 46, 9, 'B?B?B'); a.put(41, 5, 'm'); a.coinBrick(44, 9);
        a.pipe(50, 3, 15, true);
        a.bricks(72, 82, 9, 'B?B?B'); a.fireBlock(77, 9); a.coins(72, 82, 8);
        a.spring(68, 14); a.spring(106, 14);
        a.coinArc(26, 8, 6); a.coinArc(58, 8, 6);
        a.enemy('goomba', 15, 14); a.enemy('spiky', 40, 14);
        a.enemy('cannon', 70, 14); a.enemy('koopa', 90, 14);
        a.checkpoint(66, 14);
        a.boss(114, 14);
        a.flag(126, 4);
      }
    })
  ];

  global.Levels = LEVELS;
})(typeof window !== 'undefined' ? window : globalThis);
