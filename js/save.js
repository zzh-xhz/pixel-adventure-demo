(function (global) {
  'use strict';

  const KEY = 'pixel-adventure-save-v1';
  const VERSION = 7;
  const LEVEL_COUNT = 12;
  const STAR_COIN_COUNT = 3;
  const CHARACTERS = ['lulu', 'lumei', 'niuniu'];
  // 允许导入的历史存档码版本：v6 线上版为 1/2/3，v7 为 6/7
  const IMPORTABLE = [1, 2, 3, 6, 7];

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
      // v7：三个独立目标分别记录，跨多次通关可累加
      starBits: Array.from({ length: LEVEL_COUNT }, () => [false, false, false]),
      bestTimes: new Array(LEVEL_COUNT).fill(null),
      clearedBy: Array.from({ length: LEVEL_COUNT }, () => ({ lulu: false, lumei: false, niuniu: false })),
      // v7 新增：每关 3 枚星币的历史最佳收集、速通挑战解锁与最好成绩
      starCoins: Array.from({ length: LEVEL_COUNT }, () => new Array(STAR_COIN_COUNT).fill(false)),
      speedrunUnlocked: false,
      speedrunBest: null,
      // v23：是否完成过新手教学（旧存档缺省为 false，不影响任何既有进度）
      tutorialDone: false,
      settings: { sfx: true, bgm: true, haptic: true, opacity: 0.62, btnScale: 1,
        reduceFlash: false, colorBlind: false, fontScale: 1, lowFx: false },
      updatedAt: 0
    };
  }

  // 显式迁移：只补字段、不改写既有数值，保证 v6 的 36 星/金币/选关进度一项不差。
  // 幂等：已是 v7 时原样返回。
  function migrate(raw) {
    if (!raw || typeof raw !== 'object') return defaults();
    const from = Number(raw.version);
    const out = Object.assign({}, raw);
    out.version = VERSION;
    // 已是 v7 时不再改写 migratedFrom，保证 migrate(migrate(v6)) 逐字段一致
    if (from !== VERSION) out.migratedFrom = Number.isFinite(from) && from > 0 ? from : 1;
    if (!Array.isArray(out.starCoins)) out.starCoins = defaults().starCoins;
    if (typeof out.speedrunUnlocked !== 'boolean') out.speedrunUnlocked = false;
    if (typeof out.speedrunBest !== 'number') out.speedrunBest = null;
    if (!Array.isArray(out.clearedBy)) out.clearedBy = defaults().clearedBy;
    if (!Array.isArray(out.stars)) out.stars = new Array(LEVEL_COUNT).fill(0);
    // v6 只有星数：按「前 n 颗已达成」补全，保证 36 星一项不差
    if (!Array.isArray(out.starBits)) {
      out.starBits = Array.from({ length: LEVEL_COUNT }, (_, i) => {
        const n = clampInt(out.stars[i], 0, 3, 0);
        return [n >= 1, n >= 2, n >= 3];
      });
    }
    if (!Array.isArray(out.bestTimes)) out.bestTimes = new Array(LEVEL_COUNT).fill(null);
    if (typeof out.tutorialDone !== 'boolean') out.tutorialDone = false;
    return out;
  }

  function clampInt(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
  }

  function sanitize(raw) {
    const d = defaults();
    const src = migrate(raw);
    if (!raw || typeof raw !== 'object') return d;
    const out = {};
    out.version = VERSION;
    out.selectedCharacter = CHARACTERS.indexOf(src.selectedCharacter) >= 0 ? src.selectedCharacter : d.selectedCharacter;
    out.unlockedLevel = clampInt(src.unlockedLevel, 0, LEVEL_COUNT - 1, 0);
    out.currentLevel = clampInt(src.currentLevel, 0, Math.min(out.unlockedLevel, LEVEL_COUNT - 1), 0);
    out.coins = clampInt(src.coins, 0, 999999, 0);
    out.lives = clampInt(src.lives, 0, 99, 3);
    out.totalCoins = clampInt(src.totalCoins, 0, 9999999, 0);
    out.totalScore = clampInt(src.totalScore, 0, 99999999, 0);
    out.bestCombo = clampInt(src.bestCombo, 0, 999, 0);
    out.checkpoint = null;
    if (src.checkpoint && typeof src.checkpoint === 'object') {
      const col = clampInt(src.checkpoint.col, 0, 999, -1);
      const row = clampInt(src.checkpoint.row, 0, 30, -1);
      if (col >= 0 && row >= 0) out.checkpoint = { col, row };
    }
    out.stars = d.stars.map((_, i) => clampInt(src.stars && src.stars[i], 0, 3, 0));
    // 三星为三个独立目标：以 starBits 为准，starBits 缺失时由 migrate 从星数补全
    out.starBits = d.starBits.map((_, i) => d.starBits[i].map((__, k) =>
      !!(src.starBits && src.starBits[i] && src.starBits[i][k])));
    out.stars = out.starBits.map((row) => row.filter(Boolean).length);
    out.bestTimes = d.bestTimes.map((_, i) => {
      const t = Number(src.bestTimes && src.bestTimes[i]);
      return Number.isFinite(t) && t > 0 ? Math.round(t * 10) / 10 : null;
    });
    // v1/v2 旧档没有 clearedBy：按三角色全 false 补全，绝不裁剪 36 星与选关进度
    out.clearedBy = d.clearedBy.map((_, i) => {
      const row = src.clearedBy && src.clearedBy[i] && typeof src.clearedBy[i] === 'object' ? src.clearedBy[i] : {};
      const o = {};
      for (const id of CHARACTERS) o[id] = row[id] === true;
      return o;
    });
    // v7 星币记录按 12×3 补全，缺失项一律 false
    out.starCoins = d.starCoins.map((_, i) => d.starCoins[i].map((__, k) =>
      !!(src.starCoins && src.starCoins[i] && src.starCoins[i][k])));
    out.speedrunUnlocked = src.speedrunUnlocked === true;
    const sb = Number(src.speedrunBest);
    out.speedrunBest = Number.isFinite(sb) && sb > 0 ? Math.round(sb * 10) / 10 : null;
    out.tutorialDone = src.tutorialDone === true;
    const s = src.settings && typeof src.settings === 'object' ? src.settings : {};
    out.settings = {
      sfx: s.sfx !== false,
      bgm: s.bgm !== false,
      haptic: s.haptic !== false,
      opacity: Number.isFinite(Number(s.opacity)) ? Math.max(0.2, Math.min(0.95, Number(s.opacity))) : d.settings.opacity,
      btnScale: [0.8, 1, 1.25].indexOf(Number(s.btnScale)) >= 0 ? Number(s.btnScale) : d.settings.btnScale,
      // 无障碍与降级选项：缺失时补默认值，v7 存档码/迁移保持幂等
      reduceFlash: s.reduceFlash === true,
      colorBlind: s.colorBlind === true,
      fontScale: [0.9, 1, 1.15, 1.3].indexOf(Number(s.fontScale)) >= 0 ? Number(s.fontScale) : 1,
      lowFx: s.lowFx === true
    };
    out.updatedAt = Number.isFinite(Number(src.updatedAt)) ? Number(src.updatedAt) : 0;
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
      if (!parsed || typeof parsed !== 'object' || IMPORTABLE.indexOf(Number(parsed.version)) < 0) return null;
      return sanitize(migrate(parsed)); // v6 旧档自动补全字段到 v7
    } catch (e) {
      return null;
    }
  }

  global.Save = {
    KEY, VERSION, LEVEL_COUNT, STAR_COIN_COUNT, CHARACTERS, IMPORTABLE,
    defaults, migrate, sanitize, load, save, exportCode, importCode
  };
})(typeof window !== 'undefined' ? window : globalThis);
