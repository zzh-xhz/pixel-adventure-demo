(function (global) {
  'use strict';

  // 12 个关卡各自独立可加载；这里只有加载/校验/适配，不出现任何砖块坐标
  const COUNT = 12;
  const PATHS = Array.from({ length: COUNT }, (_, i) =>
    'levels/level-' + String(i + 1).padStart(2, '0') + '.json');
  const LAYERS = ['A', 'B', 'both'];
  const FIELDS = ['solid', 'hazard', 'collectible', 'brittle', 'goal', 'moving'];
  const REQUIRED = ['id', 'chapter', 'theme', 'parTimeSec', 'checkpoints', 'width',
    'height', 'tileSize', 'layers', 'entities', 'starCoins', 'recommendedRole'];
  const ROLES = ['lulu', 'lumei', 'niuniu'];

  // 实体 type → 运行时瓦片字符（瓦片种类，不是坐标）
  const TILE_ENTITY = {
    walker: 'E', turtle: 'K', snapper: 'R', spiky: 'I', cannon: 'A', ghost: 'V',
    statueGuard: 'L', bulletBoss: 'L', coreBoss: 'L'
  };
  // 由 js/mechanics.js 消费的新机制实体，不写进瓦片网格
  const MECHANIC_ENTITY = new Set(['throwPad', 'wind', 'phaseGate',
    'statueGuard', 'bulletBoss', 'coreBoss']);

  function fail(file, msg) { throw new Error(file + ': ' + msg); }
  const isInt = (v) => Number.isInteger(v);

  function validate(j, file) {
    for (const k of REQUIRED) if (!(k in j)) fail(file, '缺少 schema 字段 ' + k);
    if (!isInt(j.id) || j.id < 1 || j.id > COUNT) fail(file, 'id 越界');
    if (!isInt(j.chapter) || j.chapter < 1 || j.chapter > 4) fail(file, 'chapter 越界');
    if (j.world !== j.chapter + '-' + ((j.id - 1) % 3 + 1)) fail(file, 'world 与 4 章×3 关不符');
    if (!isInt(j.parTimeSec) || j.parTimeSec <= 0) fail(file, 'parTimeSec 非法');
    if (!isInt(j.tileSize) || j.tileSize <= 0 || !isInt(j.cols) || !isInt(j.rows)) fail(file, '尺寸非法');
    if (j.width !== j.cols * j.tileSize || j.height !== j.rows * j.tileSize) fail(file, 'width/height 与格数不符');
    if (!Array.isArray(j.checkpoints) || j.checkpoints.length < 2) fail(file, 'checkpoints 少于 2 个');
    for (const cp of j.checkpoints) {
      if (!Array.isArray(cp) || cp.length !== 2 || !isInt(cp[0]) || !isInt(cp[1])) fail(file, 'checkpoint 格式错误');
    }
    if (!j.layers || typeof j.layers !== 'object') fail(file, '缺 layers');
    for (const l of LAYERS) {
      const group = j.layers[l];
      if (!group || typeof group !== 'object') fail(file, '缺 layers.' + l);
      for (const f of FIELDS) if (!Array.isArray(group[f])) fail(file, '缺 layers.' + l + '.' + f);
    }
    if (!Array.isArray(j.entities)) fail(file, 'entities 非数组');
    for (const e of j.entities) {
      if (!e || typeof e.type !== 'string' || !isInt(e.x) || !isInt(e.y) || LAYERS.indexOf(e.layer) < 0) {
        fail(file, 'entities 项缺 type/x/y/layer');
      }
      if (!TILE_ENTITY[e.type] && !MECHANIC_ENTITY.has(e.type)) fail(file, '未知实体 ' + e.type);
    }
    if (!Array.isArray(j.starCoins) || j.starCoins.length !== 3) fail(file, 'starCoins 必须 3 枚');
    for (const s of j.starCoins) {
      if (!Array.isArray(s) || s.length !== 3 || !isInt(s[0]) || !isInt(s[1]) ||
          LAYERS.indexOf(s[2]) < 0) fail(file, 'starCoins 格式错误');
    }
    // 每关至少 1 枚星币须切界才可见/可达
    if (!j.starCoins.some((s) => s[2] !== 'both')) fail(file, '没有必须切界的星币');
    if (ROLES.indexOf(j.recommendedRole) < 0) fail(file, 'recommendedRole 非法');
    return j;
  }

  // JSON 声明式数据 → World 需要的运行时 def（grid / layerGrid / phaseTiles / platforms ...）
  function adapt(j) {
    const cols = j.cols, rows = j.rows;
    const grid = Array.from({ length: rows }, () => Array(cols).fill('.'));
    const layerGrid = Array.from({ length: rows }, () => Array(cols).fill('both'));
    const phaseTiles = {};
    const platforms = [];
    const mechanicEntities = [];
    const put = (x, y, t, layer) => {
      if (x >= 0 && x < cols && y >= 0 && y < rows) {
        grid[y][x] = t;
        layerGrid[y][x] = layer;
      }
    };
    const rect = (x1, y1, x2, y2, t, layer, step) => {
      const sx = Math.max(1, step || 1);
      for (let y = y1; y <= y2; y++) {
        for (let x = x1; x <= x2; x += sx) put(x, y, t, layer);
      }
    };

    for (const layer of ['both', 'A', 'B']) {
      const g = j.layers[layer];
      for (const e of g.solid) rect(e[0], e[1], e[2], e[3], e[4], layer);
      for (const e of g.hazard) rect(e[0], e[1], e[2], e[3], e[4], layer);
      for (const e of g.collectible) rect(e[0], e[1], e[2], e[3], e[4], layer, e[5]);
      for (const e of g.brittle) put(e[0], e[1], e[2], layer);
      for (const e of g.goal) put(e[0], e[1], e[2], layer);
      for (const m of g.moving) {
        platforms.push({ x: m[0], y: m[1], w: m[2] || 3, axis: m[3] || 'x',
          range: m[4] || 0, speed: m[5] || 0.8, phase: m[6] || 0, layer });
      }
    }
    // 同一几何位在 A/B 界是不同瓦片（尖刺变平台）；归属 both，两界各自可见
    for (const s of j.phaseSwap || []) {
      put(s[0], s[1], s[2], 'both');
      phaseTiles[s[0] + ',' + s[1]] = { A: s[2], B: s[3] };
    }
    for (const e of j.entities) {
      if (MECHANIC_ENTITY.has(e.type)) mechanicEntities.push({ type: e.type, x: e.x, y: e.y, layer: e.layer });
      const t = TILE_ENTITY[e.type];
      if (t) put(e.x, e.y, t, e.layer);
    }

    const bossSpec = j.boss || null;
    return {
      id: j.id, chapter: j.chapter, name: j.name, world: j.world, theme: j.theme,
      parTimeSec: j.parTimeSec,
      // 倒计时给宽裕余量，parTimeSec 只用于速通星判定
      time: j.parTimeSec + 120,
      cols, rows, width: j.width, height: j.height, tileSize: j.tileSize,
      grid, layerGrid, phaseTiles,
      phaseSegments: j.phaseSegments || [],
      platforms, warps: (j.warps || []).map((w) => ({
        from: { col: w.from[0], row: w.from[1] },
        to: { col: w.to[0], row: w.to[1] }, bonus: !!w.bonus
      })),
      hiddenContents: j.hiddenContents || {},
      checkpoints: j.checkpoints.map((c) => ({ col: c[0], row: c[1] })),
      starCoins: j.starCoins.map((s) => ({ x: s[0], y: s[1], layer: s[2] })),
      mechanicEntities, mechanic: j.mechanic, bossSpec,
      boss: !!bossSpec, speedrun: !!j.speedrun,
      recommendedRole: j.recommendedRole,
      hints: j.hints || [],
      spawn: { col: j.spawn[0], row: j.spawn[1] }
    };
  }

  // 并行拉取 12 个独立 JSON；任一失败都明确报错，不静默用旧数据
  function load() {
    if (typeof global.fetch !== 'function') return Promise.reject(new Error('环境不支持 fetch'));
    return Promise.all(PATHS.map((p, i) =>
      global.fetch(p).then((r) => {
        if (!r || !r.ok) throw new Error(p + ' HTTP ' + (r ? r.status : '?'));
        return r.json().then((j) => validate(j, p)).then(adapt);
      })
    )).then((defs) => {
      defs.sort((a, b) => a.id - b.id);
      for (let i = 0; i < COUNT; i++) {
        if (defs[i].id !== i + 1) throw new Error('关卡编号不连续，缺 id=' + (i + 1));
      }
      return defs;
    });
  }

  global.LevelLoader = { PATHS, COUNT, validate, adapt, load };
})(typeof window !== 'undefined' ? window : globalThis);
