(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const PATH = 'levels/meta-content.json';
  // 唯一星尘账本：不访问主存档对象，也不写每日/深渊的独立存储键
  const KEY = 'pixel-adventure-meta-v1';
  const VERSION = 1;
  const KINDS = ['skins', 'talents', 'themes', 'titles', 'roomUnlocks'];

  let content = null;
  function enabled() { return F.META_PROGRESSION !== false; }

  function validateContent(c) {
    if (!c || c.version !== VERSION) throw new Error('局外成长内容版本不匹配');
    for (const k of KINDS.concat(['dailyGoals', 'roomPool'])) {
      if (!Array.isArray(c[k]) && k !== 'roomPool') throw new Error('局外成长内容缺少 ' + k);
      if (k === 'roomPool' && (!c[k] || typeof c[k] !== 'object')) throw new Error('局外成长内容缺少 roomPool');
    }
    if (c.dailyGoals.length !== 3) throw new Error('每日小目标必须恰好 3 个');
    for (const k of KINDS) {
      for (const it of c[k]) {
        if (!it || typeof it.id !== 'string' || !Number.isFinite(it.cost)) throw new Error(k + ' 条目非法');
      }
    }
    for (const t of c.talents) {
      if (!Number.isInteger(t.maxLevel) || t.maxLevel < 1) throw new Error('天赋必须有等级封顶');
      if (typeof t.kind !== 'string') throw new Error('天赋缺少 kind');
    }
    return c;
  }

  function loadContent() {
    if (typeof global.fetch !== 'function') return Promise.reject(new Error('环境不支持 fetch'));
    return global.fetch(PATH).then((res) => {
      if (!res || !res.ok) throw new Error(PATH + ' HTTP ' + (res ? res.status : '?'));
      return res.json().then((j) => { content = validateContent(j); return content; });
    });
  }
  function setContent(c) { content = validateContent(c); return content; }
  function getContent() { return content; }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function dateKey(now) {
    const d = now instanceof Date ? now : new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }

  // ===== 唯一星尘账本 + 解锁状态 =====
  function defaultStore() {
    return {
      version: VERSION, stardust: 0, spent: 0,
      unlocked: { skins: ['classic'], talents: {}, themes: [], titles: [], rooms: [] },
      active: { skin: 'classic', theme: '', title: '' },
      goals: { date: '', progress: {}, claimed: [] },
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
    out.stardust = Math.floor(num(raw.stardust, 0, 9999999, 0));
    out.spent = Math.floor(num(raw.spent, 0, 9999999, 0));
    const u = raw.unlocked || {}, c = content;
    const valid = (kind, id) => !c || !c[kind] || c[kind].some((x) => x.id === id);
    for (const k of ['skins', 'themes', 'titles', 'rooms']) {
      const arr = Array.isArray(u[k]) ? u[k] : [];
      out.unlocked[k] = arr.filter((x) => typeof x === 'string' && valid(
        k === 'rooms' ? 'roomUnlocks' : k, x)).slice(0, 64);
    }
    if (!out.unlocked.skins.includes('classic')) out.unlocked.skins.unshift('classic');
    const tal = u.talents && typeof u.talents === 'object' ? u.talents : {};
    for (const k of Object.keys(tal)) {
      const item = c && c.talents ? c.talents.find((x) => x.id === k) : null;
      if (item) out.unlocked.talents[k] = Math.floor(num(tal[k], 0, item.maxLevel, 0));
    }
    const a = raw.active || {};
    out.active.skin = typeof a.skin === 'string' ? a.skin.slice(0, 32) : 'classic';
    out.active.theme = typeof a.theme === 'string' ? a.theme.slice(0, 32) : '';
    out.active.title = typeof a.title === 'string' ? a.title.slice(0, 32) : '';
    const g = raw.goals || {};
    out.goals.date = /^\d{8}$/.test(g.date) ? g.date : '';
    out.goals.claimed = Array.isArray(g.claimed) ? g.claimed.filter((x) => typeof x === 'string').slice(0, 16) : [];
    const gp = g.progress && typeof g.progress === 'object' ? g.progress : {};
    for (const k of Object.keys(gp)) out.goals.progress[k] = Math.floor(num(gp[k], 0, 999999, 0));
    out.updatedAt = num(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0);
    return out;
  }
  // 读盘记忆化：渲染热路径会高频读账本，按原始文本比对命中缓存，
  // 既避免每帧重复 JSON.parse + sanitize，又能在外部改写 localStorage 后自动失效
  let cacheRaw = null;
  let cacheObj = null;
  function store() {
    try {
      const text = global.localStorage.getItem(KEY);
      if (!text) { cacheRaw = null; cacheObj = null; return defaultStore(); }
      if (text === cacheRaw && cacheObj) return cacheObj;
      const obj = sanitize(JSON.parse(text));
      cacheRaw = text;
      cacheObj = obj;
      return obj;
    } catch (e) { return defaultStore(); }
  }
  function saveStore(s) {
    const clean = sanitize(s);
    clean.updatedAt = Date.now();
    try {
      const text = JSON.stringify(clean);
      global.localStorage.setItem(KEY, text);
      cacheRaw = text;
      cacheObj = clean;
      return clean;
    } catch (e) {
      // 写盘失败时丢弃缓存，避免内存与 localStorage 不一致
      cacheRaw = null;
      cacheObj = null;
      return null;
    }
  }

  function addStardust(n) {
    const s = store();
    s.stardust += Math.max(0, Math.floor(n));
    saveStore(s);
    return s.stardust;
  }
  function balance() { return store().stardust; }
  function spend(n) {
    const s = store();
    if (s.stardust < n) return false;
    s.stardust -= n;
    s.spent += n;
    saveStore(s);
    return true;
  }

  function itemOf(kind, id) {
    const list = content && content[kind];
    return list ? list.find((x) => x.id === id) : null;
  }
  function isUnlocked(kind, id) {
    const s = store();
    const key = kind === 'roomUnlocks' ? 'rooms' : kind;
    if (kind === 'talents') return (s.unlocked.talents[id] || 0) > 0;
    return (s.unlocked[key] || []).includes(id);
  }
  function talentLevel(id) { return store().unlocked.talents[id] || 0; }

  // 解锁：星尘是唯一货币；天赋按等级递增花费且等级封顶（纯非数值天赋）
  function unlock(kind, id) {
    if (!enabled() || !KINDS.includes(kind)) return { ok: false, reason: '未启用' };
    const item = itemOf(kind, id);
    if (!item) return { ok: false, reason: '内容不存在' };
    const s = store();
    const key = kind === 'roomUnlocks' ? 'rooms' : kind;
    let cost = item.cost;
    if (kind === 'talents') {
      const lv = s.unlocked.talents[id] || 0;
      if (lv >= item.maxLevel) return { ok: false, reason: '已达等级上限' };
      cost = item.cost * (lv + 1);
    } else if ((s.unlocked[key] || []).includes(id)) {
      return { ok: false, reason: '已解锁' };
    }
    if (s.stardust < cost) return { ok: false, reason: '星尘不足', cost };
    s.stardust -= cost;
    s.spent += cost;
    if (kind === 'talents') s.unlocked.talents[id] = (s.unlocked.talents[id] || 0) + 1;
    else s.unlocked[key].push(id);
    saveStore(s);
    return { ok: true, cost, level: kind === 'talents' ? s.unlocked.talents[id] : 1 };
  }

  // 只设置激活外观，不修改任何角色/物理数值
  function setActive(kind, id) {
    const s = store();
    const key = kind === 'skins' ? 'skin' : (kind === 'themes' ? 'theme' : (kind === 'titles' ? 'title' : null));
    if (!key) return false;
    if (id && !isUnlocked(kind, id)) return false;
    s.active[key] = id || (key === 'skin' ? 'classic' : '');
    saveStore(s);
    return true;
  }
  function active() { return store().active; }

  // ===== 每日 3 个小目标 =====
  function goals() {
    const s = store(), c = content;
    const today = dateKey();
    const fresh = s.goals.date !== today;
    const list = (c ? c.dailyGoals : []).map((g) => {
      const cur = fresh ? 0 : (s.goals.progress[g.id] || 0);
      const claimed = !fresh && s.goals.claimed.includes(g.id);
      return { id: g.id, name: g.name, kind: g.kind, target: g.target, reward: g.reward,
        progress: Math.min(cur, g.target), done: cur >= g.target, claimed };
    });
    return { date: today, list };
  }
  // 事件驱动：完成 1 次挑战 / 达成 x5 连踩 / 切界 20 次
  function onEvent(kind, value) {
    if (!enabled() || !content) return null;
    const g = content.dailyGoals.find((x) => x.kind === kind);
    if (!g) return null;
    const s = store(), today = dateKey();
    if (s.goals.date !== today) { s.goals.date = today; s.goals.progress = {}; s.goals.claimed = []; }
    const cur = s.goals.progress[g.id] || 0;
    s.goals.progress[g.id] = (kind === 'combo') ? Math.max(cur, Math.floor(value)) : cur + Math.floor(value);
    let reward = 0;
    if (s.goals.progress[g.id] >= g.target && !s.goals.claimed.includes(g.id)) {
      s.goals.claimed.push(g.id);
      reward = g.reward;
      s.stardust += reward;
    }
    saveStore(s);
    return { id: g.id, progress: Math.min(s.goals.progress[g.id], g.target), reward };
  }

  // 房间池：按内容 JSON 的标签规则 + 已解锁模块过滤；新增房间只改 JSON，不动逻辑
  function roomLib(lib, minRooms) {
    if (!enabled() || !content || !lib || !Array.isArray(lib.rooms)) return lib;
    const cfg = content.roomPool || {};
    const gated = (content.roomUnlocks || []).map((x) => x.id);
    const owned = store().unlocked.rooms || [];
    const dMin = Number.isInteger(cfg.difficultyMin) ? cfg.difficultyMin : 1;
    const dMax = Number.isInteger(cfg.difficultyMax) ? cfg.difficultyMax : 5;
    const rooms = lib.rooms.filter((r) => {
      if (gated.indexOf(r.id) >= 0 && owned.indexOf(r.id) < 0) return false;
      if (Number.isInteger(r.difficulty) && (r.difficulty < dMin || r.difficulty > dMax)) return false;
      if (Array.isArray(cfg.mechanics) && r.mechanic && cfg.mechanics.indexOf(r.mechanic) < 0) return false;
      if (Array.isArray(cfg.lengths) && r.length && cfg.lengths.indexOf(r.length) < 0) return false;
      return true;
    });
    // 过滤后不足以维持模式要求的最短房间数时保留原库，避免生成链断裂
    if (rooms.length < (minRooms || 1)) return lib;
    return Object.assign({}, lib, { rooms });
  }

  // ===== 只读外观配置：皮肤/主题色/称号都不进入物理逻辑 =====
  function skinPalette() {
    const s = store(), it = itemOf('skins', s.active.skin);
    return (it && it.palette) || {};
  }
  function themePalette(target) {
    const s = store(), it = itemOf('themes', s.active.theme);
    return (it && it.target === target && it.colors) || {};
  }
  function titleOf(combo) {
    const s = store(), list = content ? content.titles : [];
    const owned = list.filter((t) => (s.unlocked.titles || []).includes(t.id) && combo >= t.comboAt);
    if (!owned.length) return '';
    const t = owned[owned.length - 1];
    return s.active.title ? (list.find((x) => x.id === s.active.title && owned.includes(x)) || t).name : t.name;
  }
  function talentKind(kind) { return talentLevel(kind) > 0; }

  // 已解锁房间模块：每日按标签过滤进池，深渊用于同层优先出场（12 房库不能减量）
  function roomPriority() { return store().unlocked.rooms.slice(); }

  function clear() {
    // 内容来自 JSON，清除只作用于本地账本
    cacheRaw = null;
    cacheObj = null;
    try { global.localStorage.removeItem(KEY); return true; }
    catch (e) { return false; }
  }

  global.Meta = {
    PATH, KEY, VERSION, KINDS, enabled, loadContent, setContent, getContent,
    dateKey, defaultStore, sanitize, store, saveStore,
    addStardust, balance, spend, itemOf, isUnlocked, talentLevel, unlock, setActive, active,
    goals, onEvent, roomLib, roomPriority, skinPalette, themePalette, titleOf, talentKind, clear
  };
})(typeof window !== 'undefined' ? window : globalThis);
