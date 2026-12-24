(function (global) {
  'use strict';

  const KEY = 'pixel-adventure-save-v1';
  const VERSION = 3;
  const LEVEL_COUNT = 12;
  const CHARACTERS = ['lulu', 'lumei', 'niuniu'];

  function defaults() {
    return {
      version: VERSION,
      selectedCharacter: 'lulu',
      unlockedLevel: 0,
      currentLevel: 0,
      checkpoint: null,
      coins: 0,
      lives: 3,
      totalCoins: 0,
      totalScore: 0,
      bestCombo: 0,
      stars: new Array(LEVEL_COUNT).fill(0),
      bestTimes: new Array(LEVEL_COUNT).fill(null),
      // v3：每关按角色记录是否已通关，旧档通过 sanitize 自动补全
      clearedBy: Array.from({ length: LEVEL_COUNT }, () => ({ lulu: false, lumei: false, niuniu: false })),
      settings: { sfx: true, bgm: true, haptic: true, opacity: 0.62, btnScale: 1 },
      updatedAt: 0
    };
  }

  function clampInt(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }

  function sanitize(raw) {
    const d = defaults();
    if (!raw || typeof raw !== 'object') return d;
    const out = {};
    out.version = VERSION;
    out.selectedCharacter = CHARACTERS.indexOf(raw.selectedCharacter) >= 0 ? raw.selectedCharacter : d.selectedCharacter;
    out.unlockedLevel = clampInt(raw.unlockedLevel, 0, LEVEL_COUNT - 1, 0);
    out.currentLevel = clampInt(raw.currentLevel, 0, Math.min(out.unlockedLevel, LEVEL_COUNT - 1), 0);
    out.coins = clampInt(raw.coins, 0, 999999, 0);
    out.lives = clampInt(raw.lives, 0, 99, 3);
    out.totalCoins = clampInt(raw.totalCoins, 0, 9999999, 0);
    out.totalScore = clampInt(raw.totalScore, 0, 99999999, 0);
    out.bestCombo = clampInt(raw.bestCombo, 0, 999, 0);
    out.checkpoint = null;
    if (raw.checkpoint && typeof raw.checkpoint === 'object') {
      const col = clampInt(raw.checkpoint.col, 0, 999, -1);
      const row = clampInt(raw.checkpoint.row, 0, 30, -1);
      if (col >= 0 && row >= 0) out.checkpoint = { col, row };
    }
    out.stars = d.stars.map((_, i) => clampInt(raw.stars && raw.stars[i], 0, 3, 0));
    out.bestTimes = d.bestTimes.map((_, i) => {
      const t = Number(raw.bestTimes && raw.bestTimes[i]);
      return Number.isFinite(t) && t > 0 ? Math.round(t * 10) / 10 : null;
    });
    // v1/v2 旧档没有 clearedBy：按三角色全 false 补全，绝不裁剪 36 星与选关进度
    out.clearedBy = d.clearedBy.map((_, i) => {
      const row = raw.clearedBy && raw.clearedBy[i] && typeof raw.clearedBy[i] === 'object' ? raw.clearedBy[i] : {};
      const o = {};
      for (const id of CHARACTERS) o[id] = row[id] === true;
      return o;
    });
    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    out.settings = {
      sfx: s.sfx !== false,
      bgm: s.bgm !== false,
      haptic: s.haptic !== false,
      opacity: Number.isFinite(Number(s.opacity)) ? Math.max(0.2, Math.min(0.95, Number(s.opacity))) : d.settings.opacity,
      btnScale: [0.8, 1, 1.25].indexOf(Number(s.btnScale)) >= 0 ? Number(s.btnScale) : d.settings.btnScale
    };
    out.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0;
    return out;
  }

  function load() {
    try {
      const text = global.localStorage.getItem(KEY);
      if (!text) return { data: defaults(), fresh: true, degraded: false };
      return { data: sanitize(JSON.parse(text)), fresh: false, degraded: false };
    } catch (e) {
      return { data: defaults(), fresh: true, degraded: true };
    }
  }

  function save(data) {
    const clean = sanitize(data);
    clean.updatedAt = Date.now();
    try {
      global.localStorage.setItem(KEY, JSON.stringify(clean));
      return clean;
    } catch (e) {
      return null;
    }
  }

  function toBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function fromBase64(b64) {
    const bin = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function exportCode(data) {
    return 'PA1:' + toBase64(JSON.stringify(sanitize(data)));
  }

  function importCode(code) {
    try {
      const text = String(code || '').trim();
      if (!text.startsWith('PA1:')) return null;
      const parsed = JSON.parse(fromBase64(text.slice(4)));
      if (!parsed || typeof parsed !== 'object' || [1, 2, 3].indexOf(parsed.version) < 0) return null;
      return sanitize(parsed); // v1 / v2 旧档自动迁移到 v3
    } catch (e) {
      return null;
    }
  }

  global.Save = {
    KEY, VERSION, LEVEL_COUNT, CHARACTERS,
    defaults, sanitize, load, save, exportCode, importCode
  };
})(typeof window !== 'undefined' ? window : globalThis);
