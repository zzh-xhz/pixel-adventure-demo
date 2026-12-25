(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const E = global.Engine;

  const PATH = 'levels/abyss-rooms.json';
  // 独立存储键：不访问主存档对象，也不写每日挑战的存储键
  const KEY = 'pixel-adventure-abyss-v1';
  const VERSION = 1;
  const TILE = 16;
  const ROOM_COUNT = P(T.abyssRoomCount, 12);
  const BUFF_EVERY = P(T.abyssBuffEveryRooms, 3);
  const CHOICE_COUNT = P(T.abyssBuffChoiceCount, 3);
  const DUST_ROOM = P(T.abyssStardustPerRoom, 6);
  const DUST_DEPTH = P(T.abyssStardustPerDepth, 2);
  const DUST_CLEAR = P(T.abyssStardustClearBonus, 40);
  const DUST_CAP = P(T.abyssStardustMultCap, 4);
  const TIME_LIMIT = P(T.abyssTimeLimitSec, 420);

  // 确定性 PRNG：拼接链与三选一链都不读取浏览器随机源
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  function hashOf(seed, roomIds, grid, layerGrid, phaseTiles) {
    return fnv1a([
      seed, roomIds.join('/'),
      grid.map((r) => r.join('')).join('\n'),
      layerGrid.map((r) => r.join('')).join('\n'),
      JSON.stringify(phaseTiles)
    ].join('|'));
  }

  function enabled() { return F.ABYSS_TRIAL !== false; }

  function validateLib(lib) {
    if (!lib || !Array.isArray(lib.rooms) || lib.rooms.length < ROOM_COUNT) {
      throw new Error('深渊房间模块库不足 ' + ROOM_COUNT + ' 段');
    }
    const rows = lib.rows;
    for (const r of lib.rooms) {
      if (!r || typeof r.id !== 'string' || !Number.isInteger(r.cols) || !Number.isInteger(r.tier)) {
        throw new Error('深渊房间字段非法');
      }
      if (!Array.isArray(r.tiles) || r.tiles.length !== rows) throw new Error(r.id + ' 瓦片行数错');
      if (!Array.isArray(r.layers) || r.layers.length !== rows) throw new Error(r.id + ' 层行数错');
      for (let y = 0; y < rows; y++) {
        if (r.tiles[y].length !== r.cols || r.layers[y].length !== r.cols) throw new Error(r.id + ' 列数错');
      }
    }
    return lib;
  }

  function loadRooms() {
    if (typeof global.fetch !== 'function') return Promise.reject(new Error('环境不支持 fetch'));
    return global.fetch(PATH).then((res) => {
      if (!res || !res.ok) throw new Error(PATH + ' HTTP ' + (res ? res.status : '?'));
      return res.json().then(validateLib);
    });
  }

  // 分层洗牌：每层内部顺序由种子决定，层与层之间难度递增；
  // prio 是已解锁房间模块，解锁项在同一层内优先出场（12 房库不减量，只改顺序）
  function pickRooms(lib, seed, prio) {
    const rng = mulberry32(seed);
    const tiers = [1, 2, 3].map((t) => lib.rooms.filter((r) => r.tier === t));
    for (const group of tiers) {
      for (let i = group.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = group[i]; group[i] = group[j]; group[j] = tmp;
      }
      // 洗牌后把已解锁模块稳定地提到本层前段：解锁项确实更早出场，且顺序仍完全确定
      if (prio && prio.length) {
        const rank = (r) => { const i = prio.indexOf(r.id); return i < 0 ? 999 : i; };
        group.sort((a, b) => rank(a) - rank(b));
      }
    }
    const out = [];
    for (const group of tiers) for (const r of group) {
      if (out.length < ROOM_COUNT) out.push(r);
    }
    if (out.length < ROOM_COUNT) {
      for (const r of lib.rooms) {
        if (out.length >= ROOM_COUNT) break;
        if (out.indexOf(r) < 0) out.push(r);
      }
    }
    return out;
  }

  // 拼接一次房间组合；build 负责校验失败后确定性重生成
  function assemble(rooms, lib, s) {
    const rows = lib.rows;
    const cols = rooms.reduce((a, r) => a + r.cols, 0);
    const grid = Array.from({ length: rows }, () => Array(cols).fill('.'));
    const layerGrid = Array.from({ length: rows }, () => Array(cols).fill('both'));
    const phaseTiles = {};
    const roomBounds = [0];
    let off = 0;
    for (const r of rooms) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < r.cols; x++) {
          grid[y][off + x] = r.tiles[y][x];
          const l = r.layers[y][x];
          layerGrid[y][off + x] = l === 'A' ? 'A' : (l === 'B' ? 'B' : 'both');
        }
      }
      for (const sw of r.phaseSwap || []) phaseTiles[(off + sw[0]) + ',' + sw[1]] = { A: sw[2], B: sw[3] };
      off += r.cols;
      roomBounds.push(off);
    }
    // 旗杆贴最后一列：右边界把玩家钳在 8px 判定窗口内，避免高空越过导致永不结算
    grid[4][cols - 1] = 'F';
    layerGrid[4][cols - 1] = 'both';
    const roomIds = rooms.map((r) => r.id);
    const hash = hashOf(s, roomIds, grid, layerGrid, phaseTiles);
    return {
      def: {
        id: 'abyss-' + s, chapter: 0, name: '深渊试炼', world: '深渊',
        theme: 'castle', parTimeSec: P(T.abyssMaxTargetSec, 300),
        time: TIME_LIMIT,
        cols, rows, width: cols * TILE, height: rows * TILE, tileSize: TILE,
        grid, layerGrid, phaseTiles,
        phaseSegments: [], platforms: [], warps: [], hiddenContents: {},
        checkpoints: [], starCoins: [], mechanicEntities: [],
        mechanic: 'abyss', bossSpec: null, boss: false, speedrun: false,
        recommendedRole: 'lulu', spawn: { col: 2, row: 14 },
        abyss: true, date: null, seed: s, hash, roomIds, roomBounds
      },
      seed: s, hash, roomIds, roomBounds
    };
  }

  // 纯函数：同一种子 + 同一房间库 → 完全相同的 def；可达性不通过则确定性换组合重生成
  function build(seed, lib) {
    validateLib(lib);
    const RG = global.RoomGen, on = !!(RG && RG.enabled());
    if (on) RG.validateLib(lib);
    const s = (Number(seed) >>> 0) || 1;
    const tries = on ? RG.MAX_TRIES : 1;
    const prio = (global.Meta && global.Meta.enabled() && global.Meta.roomPriority)
      ? global.Meta.roomPriority() : [];
    let last = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      const built = assemble(pickRooms(lib, on ? RG.attemptSeed(s, attempt) : s, prio), lib, s);
      if (!on) return built;
      const v = RG.verify(built);
      built.reachability = {
        ok: v.ok, reason: v.reason, visited: v.visited, nodes: v.nodes, attempt,
        maxUpCols: v.envelope ? v.envelope.maxUpCols : 0,
        maxDxCols: v.envelope ? v.envelope.maxDxCols : 0
      };
      if (v.ok) return built;
      last = built;
    }
    throw new Error('深渊房间拼接可达性校验失败：' +
      (last && last.reachability ? last.reachability.reason : '未知'));
  }

  // ===== 独立存储：星尘与最深层数持久，局内增益与快照只作会话态 =====
  function defaultStore() {
    return { version: VERSION, stardust: 0, bestDepth: 0, runs: 0, snapshot: null, updatedAt: 0 };
  }
  function num(v, min, max, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  }
  function sanitize(raw) {
    const out = defaultStore();
    if (!raw || typeof raw !== 'object') return out;
    out.stardust = Math.floor(num(raw.stardust, 0, 9999999, 0));
    out.bestDepth = Math.floor(num(raw.bestDepth, 0, 999, 0));
    out.runs = Math.floor(num(raw.runs, 0, 999999, 0));
    out.snapshot = raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : null;
    out.updatedAt = num(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0);
    return out;
  }
  function store() {
    try {
      const text = global.localStorage.getItem(KEY);
      return text ? sanitize(JSON.parse(text)) : defaultStore();
    } catch (e) { return defaultStore(); }
  }
  function saveStore(s) {
    const clean = sanitize(s);
    clean.updatedAt = Date.now();
    try { global.localStorage.setItem(KEY, JSON.stringify(clean)); return clean; }
    catch (e) { return null; }
  }
  function addStardust(n) {
    const s = store();
    s.stardust += Math.max(0, Math.floor(n));
    saveStore(s);
    return s.stardust;
  }
  function info() {
    const s = store();
    return { stardust: s.stardust, bestDepth: s.bestDepth, runs: s.runs, snapshot: s.snapshot };
  }

  function newRun(seed, built) {
    return {
      seed, hash: built.hash, roomIds: built.roomIds.slice(),
      roomCount: ROOM_COUNT, roomIndex: 0, depth: 0,
      buffs: {}, pendingChoices: null, choicesDone: 0,
      stardustEarned: 0, event: null, restored: false,
      greedActive: false
    };
  }

  // 贪婪之门：跳过本次三选一，换「限时 + 追加敌人 + 该房星尘翻倍」
  function greedAvailable(run) {
    return !!(run && run.pendingChoices && F.ABYSS_GREED !== false);
  }
  function groundRow(world, c) {
    for (let r = world.rows - 2; r >= 3; r--) {
      if (!world.map.isSolid(c, r + 1)) continue;
      if (world.map.isSolid(c, r) || world.map.isSolid(c, r - 1)) continue;
      if (world.map.isHazard(c, r) || world.map.isHazard(c, r - 1)) continue;
      return r;
    }
    return null;
  }
  function spawnGreedEnemies(world, n) {
    const p = world.player;
    const startCol = Math.floor((p.x + 120) / TILE);
    let spawned = 0;
    for (let c = startCol; c < world.cols - 4 && spawned < n; c += 6) {
      const r = groundRow(world, c);
      if (r == null) continue;
      world.enemies.push(world.makeEnemy('walker', c, r));
      spawned++;
    }
    return spawned;
  }
  function applyGreed(world) {
    const run = world && world.abyss;
    if (!run || !greedAvailable(run)) return false;
    run.pendingChoices = null;
    run.choicesDone = (run.choicesDone || 0) + 1;
    run.greedActive = true;
    const sec = P(T.abyssGreedTimeLimitSec, 25);
    world.timeLeft = Math.min(world.timeLeft, sec * 60);
    spawnGreedEnemies(world, P(T.abyssGreedExtraEnemies, 3));
    world.addShake(6, 2.4);
    world.addPopup(world.player.x + 6, world.player.y - 18,
      '贪婪之门 · 限时 ' + sec + ' 秒', '#ffd84d', true);
    if (world.game && world.game.audio) world.game.audio.play('warp');
    return true;
  }

  // 三选一：种子 + 房间序号决定候选，未满级且同批不重复
  function choices(seed, roomIndex, buffs, pool) {
    const list = (pool || (global.AbyssBuffs ? global.AbyssBuffs.POOL : [])).filter((b) =>
      (buffs[b.id] || 0) < b.max);
    const rng = mulberry32((seed ^ Math.imul(roomIndex + 1, 0x9E3779B1)) >>> 0);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list.slice(0, CHOICE_COUNT).map((b) => b.id);
  }

  function comboTags(buffs) {
    return global.AbyssBuffs ? global.AbyssBuffs.combos(buffs) : [];
  }

  // 每通过一房就落袋星尘：死亡/进程被回收都不会丢已赚的星尘
  function awardRoom(world, run) {
    let mult = Math.min(DUST_CAP, 1 + (run.buffs.stardustMult || 0));
    const greed = !!run.greedActive;
    if (greed) {
      mult *= P(T.abyssGreedStardustMult, 2);
      run.greedActive = false;
    }
    const gain = Math.floor((DUST_ROOM + DUST_DEPTH * run.depth) * mult);
    run.stardustEarned += gain;
    addStardust(gain);
    if (global.Meta && global.Meta.enabled()) global.Meta.addStardust(gain);
    if (global.AbyssBuffs) global.AbyssBuffs.onRoom(world);
    if (world.addPopup) {
      world.addPopup(world.player.x + 6, world.player.y - 16,
        (greed ? '贪婪之门 ×' + P(T.abyssGreedStardustMult, 2) + ' · ' : '') + '第 ' + run.depth + ' 层 +' + gain + ' 星尘',
        greed ? '#ffd84d' : '#ffe066', greed);
    }
    return gain;
  }

  // 每个固定步长末尾由 AbyssBuffs.update 调用：只做房间进度与增益触发，不碰 UI
  function onFrame(world) {
    const run = world.abyss;
    if (!run || !enabled() || world.status !== 'playing' || run.pendingChoices) return;
    const bounds = world.def.roomBounds || [];
    const col = Math.floor(world.player.x / TILE);
    while (run.roomIndex < run.roomCount && col >= bounds[run.roomIndex + 1]) {
      run.roomIndex++;
      run.depth = run.roomIndex;
      awardRoom(world, run);
      if (run.roomIndex % BUFF_EVERY === 0 && run.roomIndex < run.roomCount) {
        run.pendingChoices = choices(run.seed, run.roomIndex, run.buffs);
        run.event = 'buffChoice';
        return;
      }
    }
  }

  function attach(world, run) {
    world.abyss = run;
    if (global.AbyssBuffs) global.AbyssBuffs.attach(world);
  }

  // 结算：星尘早已逐房落袋，这里只清增益与快照，并记录最深层数
  function settle(world, dead) {
    const run = world && world.abyss;
    const s = store();
    const depth = run ? run.depth : 0;
    s.bestDepth = Math.max(s.bestDepth, depth);
    s.runs++;
    s.snapshot = null;
    let gain = 0;
    if (!dead) {
      const mult = Math.min(DUST_CAP, 1 + (run && run.buffs ? (run.buffs.stardustMult || 0) : 0));
      gain = DUST_CLEAR * mult;
      s.stardust += gain;
      if (run) run.stardustEarned += gain;
      if (global.Meta && global.Meta.enabled()) global.Meta.addStardust(gain);
    }
    saveStore(s);
    const out = {
      depth, bestDepth: s.bestDepth, stardust: s.stardust, gained: gain,
      earned: run ? run.stardustEarned : 0, cleared: !dead,
      combos: comboTags(run ? run.buffs : {})
    };
    if (run) { run.buffs = {}; run.pendingChoices = null; run.event = null; }
    return out;
  }

  // ===== 局面快照：按种子重建 def，只灌回局内可变状态，不序列化整张地图 =====
  const PLAYER_KEYS = ['x', 'y', 'w', 'h', 'vx', 'vy', 'facing', 'big', 'fire', 'invuln',
    'starTimer', 'fireCooldown', 'throwCooldown', 'jumpsUsed', 'doubleJumpFx', 'onGround',
    'inWater', 'coyote', 'jumpBuffer', 'jumpHeld', 'anim', 'skid', 'dead', 'hasKey', 'combo',
    'floatFrames', 'floatBudgetThisAir', 'airJumpRefresh', 'airJumpUsedThisAir',
    'ultCharge', 'ultActive', 'ultChar'];
  const WORLD_KEYS = ['frame', 'timeLeft', 'cameraX', 'status', 'statusTimer', 'flagProgress',
    'flagLocked', 'warpCooldown', 'shake', 'shakeMag', 'flash', 'hitStop', 'coinStreak',
    'coinTimer', 'progressStep', 'maxCombo', 'stuckFrames', 'lastX', 'score', 'coinsCollected',
    'chainCount', 'chainTimer', 'chainBest'];

  function snapshot(world) {
    const run = world.abyss;
    if (!run) return null;
    const snap = {
      v: VERSION, seed: run.seed, hash: run.hash, roomIds: run.roomIds.slice(),
      roomIndex: run.roomIndex, depth: run.depth, buffs: Object.assign({}, run.buffs),
      pendingChoices: run.pendingChoices ? run.pendingChoices.slice() : null,
      choicesDone: run.choicesDone, stardustEarned: run.stardustEarned,
      greedActive: !!run.greedActive,
      realm: world.realm,
      phase: world.phase ? {
        switches: world.phase.switches, fails: world.phase.fails,
        hinted: world.phase.hinted, hintFrames: world.phase.hintFrames
      } : null,
      player: {}, world: {},
      mutations: [], phaseTiles: Object.assign({}, world.map.phaseTiles),
      enemies: world.enemies.map((e) => Object.assign({}, e)),
      projectiles: world.projectiles.map((e) => Object.assign({}, e)),
      bullets: world.bullets.map((e) => Object.assign({}, e)),
      powerups: world.powerups.map((e) => Object.assign({}, e)),
      platforms: world.platforms.map((e) => Object.assign({}, e)),
      crumbles: Array.from(world.crumbles.entries()),
      brickCoins: Array.from(world.brickCoins.entries()),
      bumps: world.bumps.map((b) => Object.assign({}, b)),
      checkpoints: world.checkpoints.map((c) => Object.assign({}, c))
    };
    for (const k of PLAYER_KEYS) snap.player[k] = world.player[k];
    for (const k of WORLD_KEYS) snap.world[k] = world[k];
    for (let r = 0; r < world.rows; r++) {
      for (let c = 0; c < world.cols; c++) {
        if (world.map.grid[r][c] !== world.def.grid[r][c]) snap.mutations.push([c, r, world.map.grid[r][c]]);
      }
    }
    return snap;
  }

  function writeSnapshot(world) {
    const s = store();
    s.snapshot = snapshot(world);
    return !!saveStore(s);
  }

  // 恢复：def 由种子确定性重建，快照只是「把局内状态灌回去」
  function restore(snap, lib, adapter, built) {
    if (!snap || snap.v !== VERSION || !built || built.hash !== snap.hash) return null;
    const Entities = global.Entities;
    if (!Entities) return null;
    const world = new Entities.World(built.def, adapter, null);
    for (const k of PLAYER_KEYS) if (k in snap.player) world.player[k] = snap.player[k];
    for (const k of WORLD_KEYS) if (k in snap.world) world[k] = snap.world[k];
    for (const [c, r, v] of snap.mutations || []) world.map.set(c, r, v);
    world.map.phaseTiles = Object.assign({}, snap.phaseTiles || {});
    world.map.rebuildPhaseIndex();
    world.enemies = (snap.enemies || []).map((e) => Object.assign({}, e));
    world.projectiles = (snap.projectiles || []).map((e) => Object.assign({}, e));
    world.bullets = (snap.bullets || []).map((e) => Object.assign({}, e));
    world.powerups = (snap.powerups || []).map((e) => Object.assign({}, e));
    world.platforms = (snap.platforms || []).map((e) => Object.assign({}, e));
    world.crumbles = new Map(snap.crumbles || []);
    world.brickCoins = new Map(snap.brickCoins || []);
    world.bumps = (snap.bumps || []).map((b) => Object.assign({}, b));
    world.checkpoints = (snap.checkpoints || []).map((c) => Object.assign({}, c));
    world.realm = snap.realm === 'B' ? 'B' : 'A';
    world.map.setRealm(world.realm);
    if (world.phase && snap.phase) {
      world.phase.switches = snap.phase.switches || 0;
      world.phase.fails = snap.phase.fails || 0;
      world.phase.hinted = !!snap.phase.hinted;
      world.phase.hintFrames = snap.phase.hintFrames || 0;
      world.phase.eject = null;
      world.phase.buffer = 0;
      world.phase.hitStun = 0;
    }
    const run = newRun(snap.seed, built);
    run.roomIndex = Math.floor(num(snap.roomIndex, 0, ROOM_COUNT, 0));
    run.depth = Math.floor(num(snap.depth, 0, ROOM_COUNT, 0));
    run.buffs = snap.buffs && typeof snap.buffs === 'object' ? snap.buffs : {};
    run.pendingChoices = Array.isArray(snap.pendingChoices) ? snap.pendingChoices.slice() : null;
    run.choicesDone = Math.floor(num(snap.choicesDone, 0, 999, 0));
    run.stardustEarned = Math.floor(num(snap.stardustEarned, 0, 9999999, 0));
    run.greedActive = !!snap.greedActive;
    run.restored = true;
    attach(world, run);
    if (run.pendingChoices) run.event = 'buffChoice';
    const vw = E ? E.WIDTH : 480;
    world.cameraX = E ? E.clamp(world.player.x - vw * 0.36, 0,
      Math.max(0, world.cols * TILE - vw)) : world.cameraX;
    return { world, run };
  }

  global.Abyss = {
    PATH, KEY, VERSION, ROOM_COUNT, BUFF_EVERY, CHOICE_COUNT, TIME_LIMIT,
    mulberry32, fnv1a, hashOf, validateLib, loadRooms, pickRooms, build,
    defaultStore, sanitize, store, saveStore, addStardust, info,
    newRun, choices, comboTags, awardRoom, onFrame, attach, settle,
    greedAvailable, applyGreed,
    snapshot, writeSnapshot, restore, enabled
  };
})(typeof window !== 'undefined' ? window : globalThis);
