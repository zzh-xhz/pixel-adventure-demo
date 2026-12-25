// 新手教学：程序生成的训练营关卡 + 7 步引导状态机。
// 训练营全程实心地面（无深坑/火海/不可踩怪），死亡不扣命；
// 每完成一步立刻给反馈，全部完成后发奖励并自动进入 1-1。
(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};

  const COLS = 66;
  const ROWS = 17;
  const GROUND_ROW = 15;

  function enabled() { return F.TUTORIAL !== false; }

  // 训练营关卡：直接产出运行时 def（与 LevelLoader.adapt 输出同形），不占用正式关卡 JSON
  function buildDef() {
    const grid = [];
    const layerGrid = [];
    for (let r = 0; r < ROWS; r++) {
      grid.push(new Array(COLS).fill('.'));
      layerGrid.push(new Array(COLS).fill('both'));
    }
    const set = (c, r, ch, layer) => {
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
      grid[r][c] = ch;
      layerGrid[r][c] = layer || 'both';
    };
    // 地面：全程实心，不设深坑与火海
    for (let c = 0; c < COLS; c++) { set(c, GROUND_ROW, '#'); set(c, GROUND_ROW + 1, '#'); }
    // 第 2 步：1 格高小台阶
    set(10, 14, '#');
    set(11, 14, '#');
    // 第 3 步：可踩的步行者
    set(20, 14, 'E');
    // 第 4 步：问号砖，站下面顶出金币
    set(27, 11, '?');
    set(28, 11, '?');
    // 第 5 步：再一只步行者练投掷
    set(38, 14, 'E');
    // 第 6 步：A 界 13 格高墙（单跳约 170px 翻不过去），必须切到 B 界通过
    for (let r = 2; r <= 14; r++) { set(50, r, '#', 'A'); set(51, r, '#', 'A'); }
    // 检查点与终点
    set(2, 14, 'H');
    set(34, 14, 'H');
    set(60, 14, 'F');

    return {
      id: 0, chapter: 0, name: '新手训练营', world: '0-0', theme: 'grass',
      parTimeSec: 120, time: 240, cols: COLS, rows: ROWS, tileSize: 16,
      width: COLS * 16, height: ROWS * 16,
      grid, layerGrid, phaseTiles: {},
      phaseSegments: [], platforms: [], warps: [], hiddenContents: {},
      checkpoints: [{ col: 2, row: 14 }, { col: 34, row: 14 }],
      starCoins: [
        { x: 12, y: 13, layer: 'both' },
        { x: 27, y: 9, layer: 'both' },
        { x: 44, y: 13, layer: 'both' }
      ],
      mechanicEntities: [], mechanic: 'tutorial', bossSpec: null, boss: false,
      speedrun: false, recommendedRole: 'lulu', hints: [],
      spawn: { col: 2, row: 14 }, tutorial: true
    };
  }

  // 7 步教学：按地形顺序推进，条件都写成「做过就算」，避免玩家提前操作后卡死
  function steps() {
    return [
      {
        id: 'move', title: '向右移动',
        text: '按住右方向键（或触屏 ▶）往前走 3 格',
        done: (w, s) => w.player.x > s.spawnX + 48
      },
      {
        id: 'jump', title: '跳过小台阶',
        text: '按「跳」（空格 / 触屏 ▲）跳过面前的台阶',
        done: (w, s) => s.jumped
      },
      {
        id: 'stomp', title: '解决一只步行者',
        text: '从上方落下踩它；正面撞上会掉命，也可以按「扔」投掷',
        done: (w, s) => w.maxCombo >= 1 || s.sawKill
      },
      {
        id: 'brick', title: '顶问号砖拿金币',
        text: '站在问号砖下方按「跳」顶它，金币会自己飞出来',
        done: (w, s) => s.sawBump || w.coinsCollected > 0
      },
      {
        id: 'fire', title: '投掷能量弹',
        text: '按「扔」（F / 触屏 扔）发射能量弹，能打死前面的步行者',
        done: (w, s) => s.sawProjectile
      },
      {
        id: 'phase', title: '切换世界',
        text: 'A 界有高墙挡路：按「切」（C / 触屏 切）换到 B 界，墙就消失了',
        done: (w) => !!(w.phase && w.phase.switches >= 1)
      },
      {
        id: 'goal', title: '抵达终点旗帜',
        text: '一路向右走到旗杆，教学完成！',
        done: (w) => w.status === 'clearing' || w.status === 'clear' ||
          !!(w.flag && w.player.x >= w.flag.x - 14)
      }
    ];
  }

  function createState(world) {
    const p = world.player;
    return {
      index: 0,
      spawnX: p.x,
      groundY: p.y,
      jumped: false,
      sawKill: false,
      sawBump: false,
      sawProjectile: false,
      finished: false
    };
  }

  function current(state) {
    const list = steps();
    const i = Math.min(state ? state.index : 0, list.length - 1);
    return list[i];
  }

  // 每帧调用：刷新观察量 → 推进当前步骤；每完成一步回调 onStepDone
  function update(world, state, onStepDone) {
    if (!enabled() || !world || !world.player || !state || state.finished) return current(state);
    const p = world.player;
    // 观察量只增不减：玩家提前做对的动作不会因为步骤顺序而失效
    if (!p.onGround && p.y < state.groundY - 4) state.jumped = true;
    if (world.maxCombo >= 1) state.sawKill = true;
    if (world.seenKills && Object.keys(world.seenKills).length > 0) state.sawKill = true;
    if (world.bumps && world.bumps.length > 0) state.sawBump = true;
    if (world.projectiles && world.projectiles.length > 0) state.sawProjectile = true;

    const list = steps();
    while (state.index < list.length) {
      const st = list[state.index];
      if (!st.done(world, state)) break;
      state.index++;
      if (state.index >= list.length) state.finished = true;
      if (onStepDone) onStepDone(st, state);
    }
    return current(state);
  }

  global.Tutorial = { enabled, buildDef, steps, createState, current, update, COLS, ROWS };
})(typeof window !== 'undefined' ? window : globalThis);
