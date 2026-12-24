(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const PATH = 'levels/daily-rooms.json';
  // 独立存储键：与主存档的存储键完全隔离，本模块不访问任何主存档对象
  const KEY = 'pixel-adventure-daily-v1';
  const VERSION = 1;
  const ROOM_COUNT = P(T.dailyRoomCount, 3);
  const DAYS = P(T.dailyLeaderboardDays, 7);
  const PREFIX = P(T.dailyCodePrefix, 'DC1');
  const TILE = 16;

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dateKey(now) {
    const d = now instanceof Date ? now : new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }
  function shiftDate(key, delta) {
    const y = Number(key.slice(0, 4)), m = Number(key.slice(4, 6)) - 1, day = Number(key.slice(6, 8));
    return dateKey(new Date(y, m, day + delta));
  }
  function seedOf(date) { return (Number(date) >>> 0) || 1; }

  // 确定性 PRNG：整个生成链不读取浏览器随机源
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

  function validateLib(lib) {
    if (!lib || !Array.isArray(lib.rooms) || lib.rooms.length < ROOM_COUNT) {
      throw new Error('房间模块库不足 ' + ROOM_COUNT + ' 段');
    }
    const rows = lib.rows;
    for (const r of lib.rooms) {
      if (!r || typeof r.id !== 'string' || !Number.isInteger(r.cols)) throw new Error('房间字段非法');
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

  function pickRooms(lib, seed) {
    const ids = lib.rooms.map((_, i) => i);
    const rng = mulberry32(seed);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
    }
    return ids.slice(0, ROOM_COUNT).map((i) => lib.rooms[i]);
  }

  function levelHash(date, seed, roomIds, grid, layerGrid, phaseTiles) {
    return fnv1a([
      date, seed, roomIds.join('/'),
      grid.map((r) => r.join('')).join('\n'),
      layerGrid.map((r) => r.join('')).join('\n'),
      JSON.stringify(phaseTiles)
    ].join('|'));
  }

  // 拼接一次房间组合；build 负责校验失败后确定性重生成
  function assemble(rooms, lib, date, seed) {
    const rows = lib.rows;
    const cols = rooms.reduce((a, r) => a + r.cols, 0);
    const grid = Array.from({ length: rows }, () => Array(cols).fill('.'));
    const layerGrid = Array.from({ length: rows }, () => Array(cols).fill('both'));
    const phaseTiles = {};
    let off = 0;
    for (const r of rooms) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < r.cols; x++) {
          grid[y][off + x] = r.tiles[y][x];
          const l = r.layers[y][x];
          layerGrid[y][off + x] = l === 'A' ? 'A' : (l === 'B' ? 'B' : 'both');
        }
      }
      for (const s of r.phaseSwap || []) phaseTiles[(off + s[0]) + ',' + s[1]] = { A: s[2], B: s[3] };
      off += r.cols;
    }
    // 终点旗杆贴在最后一列：地图右边界会把玩家钳在旗杆判定窗口内，
    // 否则高空二段跳可能整段越过旗杆的 8px 横向窗口，撞右墙后永远无法结算。
    grid[4][cols - 1] = 'F';
    layerGrid[4][cols - 1] = 'both';
    const roomIds = rooms.map((r) => r.id);
    const hash = levelHash(date, seed, roomIds, grid, layerGrid, phaseTiles);
    return {
      def: {
        id: 'daily-' + date, chapter: 0, name: '每日挑战', world: '每日',
        theme: 'grass', parTimeSec: P(T.dailyParTimeSec, 50),
        time: P(T.dailyTimeLimitSec, 90),
        cols, rows, width: cols * TILE, height: rows * TILE, tileSize: TILE,
        grid, layerGrid, phaseTiles,
        phaseSegments: [], platforms: [], warps: [], hiddenContents: {},
        checkpoints: [], starCoins: [], mechanicEntities: [],
        mechanic: 'daily', bossSpec: null, boss: false, speedrun: false,
        recommendedRole: 'lulu', spawn: { col: 2, row: 14 },
        daily: true, date, seed, hash, roomIds
      },
      seed, hash, roomIds, date
    };
  }

  // 纯函数：同一日期 + 同一房间库 → 完全相同的 def；可达性不通过则确定性换组合重生成
  function build(date, lib) {
    validateLib(lib);
    const RG = global.RoomGen, on = !!(RG && RG.enabled());
    if (on) RG.validateLib(lib);
    const seed = seedOf(date);
    const tries = on ? RG.MAX_TRIES : 1;
    let last = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      const built = assemble(pickRooms(lib, on ? RG.attemptSeed(seed, attempt) : seed), lib, date, seed);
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
    throw new Error('每日房间拼接可达性校验失败：' +
      (last && last.reachability ? last.reachability.reason : '未知'));
  }

  // ===== 独立存储：只用 KEY，不读不写主存档 =====
  function defaultStore() { return { version: VERSION, stardust: 0, records: {}, shared: [], updatedAt: 0 }; }
  function num(v, min, max, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  }
  function sanitize(raw) {
    const out = defaultStore();
    if (!raw || typeof raw !== 'object') return out;
    out.stardust = Math.floor(num(raw.stardust, 0, 9999999, 0));
    const recs = raw.records && typeof raw.records === 'object' ? raw.records : {};
    for (const k of Object.keys(recs)) {
      if (!/^\d{8}$/.test(k)) continue;
      const r = recs[k] || {};
      out.records[k] = {
        bestTime: Number.isFinite(Number(r.bestTime)) && Number(r.bestTime) > 0
          ? Math.round(Number(r.bestTime) * 10) / 10 : null,
        maxCombo: Math.floor(num(r.maxCombo, 0, 999, 0)),
        maxSwitches: Math.floor(num(r.maxSwitches, 0, 9999, 0)),
        plays: Math.floor(num(r.plays, 0, 99999, 0)),
        stardust: Math.floor(num(r.stardust, 0, 9999999, 0)),
        seed: num(r.seed, 0, 4294967295, 0) >>> 0,
        hash: typeof r.hash === 'string' ? r.hash.slice(0, 16) : ''
      };
    }
    out.shared = (Array.isArray(raw.shared) ? raw.shared : []).slice(-30).map((s) => ({
      date: /^\d{8}$/.test(s && s.date) ? s.date : '',
      seed: num(s && s.seed, 0, 4294967295, 0) >>> 0,
      time: Math.round(num(s && s.time, 0, 3600, 0) * 10) / 10,
      combo: Math.floor(num(s && s.combo, 0, 999, 0)),
      switches: Math.floor(num(s && s.switches, 0, 9999, 0)),
      code: typeof (s && s.code) === 'string' ? s.code.slice(0, 64) : ''
    }));
    out.updatedAt = num(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0);
    return out;
  }
  function prune(s, today) {
    const keep = {};
    for (let i = 0; i < DAYS; i++) keep[shiftDate(today, -i)] = true;
    for (const k of Object.keys(s.records)) if (!keep[k]) delete s.records[k];
    return s;
  }
  function store() {
    try {
      const text = global.localStorage.getItem(KEY);
      return text ? sanitize(JSON.parse(text)) : defaultStore();
    } catch (e) { return defaultStore(); }
  }
  function saveStore(s) {
    const clean = prune(sanitize(s), dateKey());
    clean.updatedAt = Date.now();
    try { global.localStorage.setItem(KEY, JSON.stringify(clean)); return clean; }
    catch (e) { return null; }
  }

  function leaderboard(s, today) {
    const days = [];
    for (let i = 0; i < DAYS; i++) {
      const d = shiftDate(today, -i);
      const r = s.records[d];
      days.push({
        date: d, isToday: i === 0,
        bestTime: r ? r.bestTime : null,
        maxCombo: r ? r.maxCombo : 0,
        maxSwitches: r ? r.maxSwitches : 0,
        stardust: r ? r.stardust : 0,
        plays: r ? r.plays : 0
      });
    }
    return days;
  }

  function compare(s, today) {
    const t = s.records[today], y = s.records[shiftDate(today, -1)];
    if (!t || t.bestTime == null) return { hasYesterday: !!(y && y.bestTime != null), better: false, diff: 0, text: '今天还没有成绩' };
    if (!y || y.bestTime == null) return { hasYesterday: false, better: false, diff: 0, text: '昨天没有记录，今天就是新的起点' };
    const diff = Math.round((y.bestTime - t.bestTime) * 10) / 10;
    return {
      hasYesterday: true, better: diff > 0, diff,
      text: diff > 0 ? '你超越了昨天的自己 · 快 ' + diff + 's'
        : (diff === 0 ? '与昨天持平' : '较昨天慢 ' + Math.abs(diff) + 's')
    };
  }

  function stardustFor(time, combo, switches) {
    return Math.floor(P(T.dailyStardustBase, 20)) +
      combo * Math.floor(P(T.dailyStardustPerCombo, 4)) +
      Math.min(switches, Math.floor(P(T.dailyStardustSwitchCap, 12))) *
        Math.floor(P(T.dailyStardustPerSwitch, 2)) +
      (time <= P(T.dailyParTimeSec, 50) ? Math.floor(P(T.dailyStardustSpeedBonus, 15)) : 0);
  }

  // 结算：只写独立 store，返回 UI 需要的成绩
  function settle(world) {
    const today = dateKey();
    const time = Math.round(world.frame / 6) / 10;
    const combo = Math.max(0, world.maxCombo || 0);
    const switches = Math.max(0, (world.phase && world.phase.switches) || 0);
    const gain = stardustFor(time, combo, switches);
    const s = store();
    const rec = s.records[today] || {
      bestTime: null, maxCombo: 0, maxSwitches: 0, plays: 0, stardust: 0,
      seed: seedOf(today), hash: (world.def && world.def.hash) || ''
    };
    rec.plays++;
    rec.bestTime = rec.bestTime == null ? time : Math.min(rec.bestTime, time);
    rec.maxCombo = Math.max(rec.maxCombo, combo);
    rec.maxSwitches = Math.max(rec.maxSwitches, switches);
    rec.stardust += gain;
    rec.seed = seedOf(today);
    rec.hash = (world.def && world.def.hash) || rec.hash;
    s.records[today] = rec;
    s.stardust += gain;
    saveStore(s);
    // 星尘唯一账本在 meta：每日成绩仍留在独立 store，货币只汇入一处
    if (global.Meta && global.Meta.enabled()) global.Meta.addStardust(gain);
    return {
      date: today, time, combo, switches, gain,
      seed: rec.seed, hash: rec.hash, record: rec,
      compare: compare(s, today), board: leaderboard(s, today),
      totalStardust: s.stardust
    };
  }

  // ===== 挑战码：日期 + 种子 + 成绩，短字符串，与主存档 PA1: 码互不识别 =====
  function checksum(body) {
    let n = 0;
    for (let i = 0; i < body.length; i++) n = (n + body.charCodeAt(i) * (i + 1)) % 36;
    return n.toString(36);
  }
  function encodeCode(rec) {
    if (!rec || !/^\d{8}$/.test(rec.date || '')) return null;
    const body = [PREFIX, rec.date, (num(rec.seed, 0, 4294967295, 0) >>> 0).toString(36),
      Math.max(0, Math.round(num(rec.time, 0, 3600, 0) * 10)).toString(36),
      Math.floor(num(rec.combo, 0, 999, 0)).toString(36),
      Math.floor(num(rec.switches, 0, 9999, 0)).toString(36)].join('-');
    return body + '-' + checksum(body);
  }
  function decodeCode(code) {
    try {
      const parts = String(code || '').trim().split('-');
      if (parts.length !== 7 || parts[0] !== PREFIX || !/^\d{8}$/.test(parts[1])) return null;
      if (checksum(parts.slice(0, 6).join('-')) !== parts[6]) return null;
      const seed = parseInt(parts[2], 36), t = parseInt(parts[3], 36),
        combo = parseInt(parts[4], 36), switches = parseInt(parts[5], 36);
      if (![seed, t, combo, switches].every(Number.isFinite)) return null;
      if (seed < 0 || seed > 4294967295 || t < 0 || t > 36000 || combo < 0 || combo > 999 ||
          switches < 0 || switches > 9999) return null;
      return {
        date: parts[1], seed: seed >>> 0, time: Math.round(t / 10 * 10) / 10,
        combo, switches, code: parts.join('-')
      };
    } catch (e) { return null; }
  }
  // 导入只追加到独立分享记录，绝不改动自己的成绩/星尘，也绝不写主存档
  function importCode(code) {
    const rec = decodeCode(code);
    if (!rec) return null;
    const s = store();
    s.shared.push(rec);
    if (s.shared.length > 30) s.shared = s.shared.slice(-30);
    saveStore(s);
    return rec;
  }
  function bestCode(today) {
    const r = store().records[today || dateKey()];
    if (!r || r.bestTime == null) return null;
    return encodeCode({
      date: today || dateKey(), seed: r.seed, time: r.bestTime,
      combo: r.maxCombo, switches: r.maxSwitches
    });
  }
  function info(today) {
    const date = today || dateKey();
    const s = store();
    return {
      date, seed: seedOf(date), stardust: s.stardust,
      record: s.records[date] || null,
      board: leaderboard(s, date), compare: compare(s, date),
      code: bestCode(date), shared: s.shared.slice()
    };
  }

  global.Daily = {
    PATH, KEY, VERSION, ROOM_COUNT, DAYS, PREFIX,
    dateKey, shiftDate, seedOf, mulberry32, fnv1a,
    validateLib, loadRooms, pickRooms, levelHash, build,
    defaultStore, sanitize, store, saveStore, prune,
    leaderboard, compare, stardustFor, settle,
    encodeCode, decodeCode, importCode, bestCode, info,
    enabled: () => F.DAILY_CHALLENGE !== false
  };
})(typeof window !== 'undefined' ? window : globalThis);
