(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  // 本地埋点：只写自己的独立 key，不上传、不联网
  const KEY = 'pixel-adventure-telemetry-v1';
  const VERSION = 1;
  const MAX_EVENTS = P(T.metaMaxEvents, 500);
  const HEAT_COLS = P(T.metaHeatBucketCols, 8);
  const FLUSH_AT = P(T.telemetryFlushEvents, 40);
  const TYPES = ['levelStart', 'death', 'retry', 'clear', 'phase', 'buffChoice'];

  function enabled() { return F.TELEMETRY !== false; }

  function defaultStore() {
    return {
      version: VERSION, events: [], heat: {},
      totals: { starts: 0, deaths: 0, retries: 0, clears: 0, switches: 0, choices: 0 },
      updatedAt: 0
    };
  }
  function num(v, min, max, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
  }
  function sanitize(raw) {
    const out = defaultStore();
    if (!raw || typeof raw !== 'object') return out;
    out.events = (Array.isArray(raw.events) ? raw.events : []).slice(-MAX_EVENTS).map((e) => ({
      type: typeof (e && e.type) === 'string' ? e.type.slice(0, 24) : '',
      at: Math.floor(num(e && e.at, 0, Number.MAX_SAFE_INTEGER, 0)),
      mode: typeof (e && e.mode) === 'string' ? e.mode.slice(0, 16) : '',
      col: Math.floor(num(e && e.col, 0, 99999, 0)),
      row: Math.floor(num(e && e.row, 0, 999, 0)),
      time: Math.round(num(e && e.time, 0, 36000, 0) * 10) / 10,
      switches: Math.floor(num(e && e.switches, 0, 99999, 0)),
      id: typeof (e && e.id) === 'string' ? e.id.slice(0, 32) : ''
    })).filter((e) => TYPES.indexOf(e.type) >= 0);
    const h = raw.heat && typeof raw.heat === 'object' ? raw.heat : {};
    for (const k of Object.keys(h)) {
      if (!/^\d+\/\d+$/.test(k)) continue;
      out.heat[k] = Math.floor(num(h[k], 0, 999999, 0));
    }
    const t = raw.totals || {};
    for (const k of Object.keys(out.totals)) out.totals[k] = Math.floor(num(t[k], 0, 9999999, 0));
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

  let buffer = null;      // 内存缓冲：避免每帧写盘
  let dirty = 0;
  let lastSwitches = 0;
  function buf() { return buffer || (buffer = store()); }

  // 6 类事件：关卡开始 / 死亡坐标 / 重试 / 通关用时 / 切界次数 / 三选一选择
  function track(type, payload) {
    if (!enabled() || TYPES.indexOf(type) < 0) return false;
    const s = buf(), p = payload || {};
    s.events.push({
      type, at: Date.now(), mode: p.mode || '',
      col: Math.floor(num(p.col, 0, 99999, 0)), row: Math.floor(num(p.row, 0, 999, 0)),
      time: Math.round(num(p.time, 0, 36000, 0) * 10) / 10,
      switches: Math.floor(num(p.switches, 0, 99999, 0)), id: p.id || ''
    });
    if (s.events.length > MAX_EVENTS) s.events = s.events.slice(-MAX_EVENTS);
    if (type === 'levelStart') s.totals.starts++;
    else if (type === 'death') {
      s.totals.deaths++;
      const b = Math.floor(p.col / HEAT_COLS) + '/' + Math.floor(p.row / HEAT_COLS);
      s.heat[b] = (s.heat[b] || 0) + 1;
    } else if (type === 'retry') s.totals.retries++;
    else if (type === 'clear') s.totals.clears++;
    else if (type === 'phase') s.totals.switches++;
    else if (type === 'buffChoice') s.totals.choices++;
    dirty++;
    if (dirty >= FLUSH_AT) flush();
    return true;
  }

  // 每帧只读：切界次数变化时记一条事件，不触发磁盘写入
  function observe(world) {
    if (!enabled() || !world || !world.phase) return 0;
    const n = world.phase.switches || 0;
    if (n === lastSwitches) return 0;
    const delta = n - lastSwitches;
    lastSwitches = n;
    for (let i = 0; i < delta; i++) {
      track('phase', { mode: world.def && world.def.abyss ? 'abyss' : (world.def && world.def.daily ? 'daily' : 'level'), switches: n });
    }
    if (global.Meta && global.Meta.enabled()) global.Meta.onEvent('switches', delta);
    return delta;
  }
  function resetObserve(n) { lastSwitches = n || 0; }

  function flush() {
    if (!enabled() || !buffer) return false;
    dirty = 0;
    return !!saveStore(buffer);
  }
  function tick() { if (dirty > 0) flush(); }

  // 死亡热区：按列/行分桶聚合，粒度只影响查看，不进入任何玩法判定
  function heat(bucketCols) {
    const n = Math.max(1, Math.floor(bucketCols || HEAT_COLS));
    const s = buf(), merged = {};
    for (const k of Object.keys(s.heat)) {
      const [c, r] = k.split('/').map(Number);
      const nk = Math.floor(c * HEAT_COLS / n) + '/' + Math.floor(r * HEAT_COLS / n);
      merged[nk] = (merged[nk] || 0) + s.heat[k];
    }
    return Object.keys(merged).map((k) => ({ bucket: k, count: merged[k] }))
      .sort((a, b) => b.count - a.count);
  }

  function keySize(k) {
    try {
      const v = global.localStorage.getItem(k);
      return v == null ? 0 : v.length;
    } catch (e) { return 0; }
  }
  // 「查看本地数据」：只读各独立 key 的体量与聚合结果
  function summary() {
    const s = buf();
    const keys = [KEY, global.Meta && global.Meta.KEY, global.Daily && global.Daily.KEY,
      global.Abyss && global.Abyss.KEY].filter((k) => typeof k === 'string');
    const main = global.Save && global.Save.KEY;
    return {
      keys: keys.map((k) => ({ key: k, bytes: keySize(k) })),
      mainKey: main, mainBytes: keySize(main),
      events: s.events.length, totals: Object.assign({}, s.totals),
      heat: heat().slice(0, 8)
    };
  }

  function clear() {
    buffer = null; dirty = 0;
    try { global.localStorage.removeItem(KEY); return true; }
    catch (e) { return false; }
  }

  // 「清除本地数据」：只清局外与两种模式的独立 key，主存档与存档码绝不触碰
  function clearLocalData() {
    const main = global.Save && global.Save.KEY;
    const keys = [KEY, global.Meta && global.Meta.KEY, global.Daily && global.Daily.KEY,
      global.Abyss && global.Abyss.KEY].filter((k) => typeof k === 'string' && k !== main);
    for (const k of keys) {
      try { global.localStorage.removeItem(k); } catch (e) {}
    }
    buffer = null; dirty = 0; lastSwitches = 0;
    return { cleared: keys, kept: main || null };
  }

  global.Telemetry = {
    KEY, VERSION, TYPES, MAX_EVENTS, HEAT_COLS, enabled,
    defaultStore, sanitize, store, saveStore,
    track, observe, resetObserve, flush, tick, heat, summary, clear, clearLocalData
  };
})(typeof window !== 'undefined' ? window : globalThis);
