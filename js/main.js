(function (global) {
  'use strict';

  const E = global.Engine;
  const Save = global.Save;
  const Audio = global.GameAudio;
  const Render = global.Render;
  const Levels = global.Levels;
  const Entities = global.Entities;
  const Daily = global.Daily;
  const Abyss = global.Abyss;
  const AbyssBuffs = global.AbyssBuffs;
  const Meta = global.Meta;
  const Telemetry = global.Telemetry;
  const Difficulty = global.Difficulty;
  const Accessibility = global.Accessibility;
  const Hints = global.Hints;
  const Bestiary = global.Bestiary;
  const Tutorial = global.Tutorial;

  const $ = (id) => document.getElementById(id);
  const BUILD = 'v23';
  const CFG = global.Config || {};
  const F = CFG.FEATURES || {};
  const TU = CFG.TUNING || {};
  const canvasEl = $('game');
  const ctx = canvasEl ? canvasEl.getContext('2d') : null;
  // 安全 DOM 访问：页面版本与脚本版本不一致时（缓存错配）不得让整个界面瘫痪
  function setText(id, text) { const el = $(id); if (el) el.textContent = text; }
  function toggleClass(id, cls, force) { const el = $(id); if (el) el.classList.toggle(cls, force); }
  function onClick(id, fn) { const el = $(id); if (el) el.addEventListener('click', fn); }

  const loaded = Save.load();
  const Game = {
    state: 'menu',
    prevState: 'menu',
    save: loaded.data,
    degraded: loaded.degraded,
    audio: Audio,
    world: null,
    levelIndex: 0,
    attemptDeaths: 0,
    toastTimer: null,
    rotateDismissed: false,
    menuFrame: 0,
    levelsReady: false,
    // 每日挑战：房间库、专用 game adapter 与结算结果，与主存档完全隔离
    daily: { active: false, rooms: null, adapter: null, result: null, built: null },
    // 深渊试炼：独立 adapter + 局内增益/房间进度；局面快照只写独立 store
    abyss: { active: false, rooms: null, adapter: null, run: null, built: null,
      result: null, pausedByHide: false },
    // 新手教学：独立 adapter + 步骤状态机，不写关卡进度/星级
    tutorial: { active: false, adapter: null, state: null },
    // 局外成长/埋点：内容来自 JSON，账本与事件都在独立 key
    meta: { ready: false, kind: 'skins', clearArmed: false, lastCombo: 0 },
    perf: { last: 0, samples: [], fps: 60, low: false }
  };
  global.Game = Game;

  Audio.setSettings(Game.save.settings);

  function toast(msg, ms) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(Game.toastTimer);
    Game.toastTimer = setTimeout(() => el.classList.remove('show'), ms || 1800);
  }

  function persist() {
    const ok = Save.save(Game.save);
    if (!ok && !Game.degraded) {
      Game.degraded = true;
      toast('浏览器存储不可用，本次进度仅保存在内存中');
    }
    return !!ok;
  }

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    if (id) { const el = $(id); if (el) el.classList.remove('hidden'); }
    const playing = Game.state === 'playing';
    toggleClass('touch-controls', 'hidden', !playing);
    toggleClass('pause-btn', 'hidden', !playing);
    syncFireButton();
  }

  // 非阻塞提示横幅：仅显示 Hints 状态机返回的当前提示，不暂停不写存档
  let hintVisible = null;
  function renderHint(h) {
    const show = !!h;
    if (show !== hintVisible) {
      hintVisible = show;
      toggleClass('hint-banner', 'hidden', !show);
    }
    if (h) { setText('hint-title', h.title); setText('hint-text', h.text); }
  }

  // 每步都会调用：仅在状态变化时写 DOM，避免每帧无意义的 classList 操作与样式重算
  const btnState = { fireHidden: null, fireLabel: '', phaseHidden: null, phaseHint: null,
    ultHidden: null, ultReady: null };
  function syncFireButton() {
    const playing = Game.state === 'playing';
    const btn = $('btn-fire') || document.querySelector('.tbtn.fire');
    if (btn) {
      const hidden = !playing;
      if (btnState.fireHidden !== hidden) {
        btnState.fireHidden = hidden;
        btn.classList.toggle('hidden', hidden);
      }
      if (playing) {
        const label = Game.world && Game.world.player.fire ? '火' : '扔';
        if (btnState.fireLabel !== label) {
          btnState.fireLabel = label;
          btn.textContent = label;
        }
      }
    }
    const pb = $('btn-phase');
    if (pb) {
      const hidden = !playing;
      if (btnState.phaseHidden !== hidden) {
        btnState.phaseHidden = hidden;
        pb.classList.toggle('hidden', hidden);
      }
      const w = Game.world;
      // 首次靠近教学段、且尚未切过界时只高亮一次
      const hint = playing && !!(w && w.phase && w.phase.hintFrames > 0 && w.phase.switches === 0);
      if (btnState.phaseHint !== hint) {
        btnState.phaseHint = hint;
        pb.classList.toggle('hint', hint);
      }
    }
    // 大招按钮：能量槽满且未在释放中才高亮 ready
    const ub = $('btn-ult');
    if (ub) {
      const hidden = !playing;
      if (btnState.ultHidden !== hidden) {
        btnState.ultHidden = hidden;
        ub.classList.toggle('hidden', hidden);
      }
      const pl = Game.world && Game.world.player;
      const ready = playing && !!pl && !(pl.ultActive > 0) &&
        (pl.ultCharge || 0) >= (global.Ult ? global.Ult.MAX : 100);
      if (btnState.ultReady !== ready) {
        btnState.ultReady = ready;
        ub.classList.toggle('ready', ready);
      }
    }
  }

  // 帧耗时采样：低于阈值自动降级特效，物理步长不受影响
  function sampleFps() {
    const now = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    if (Game.perf.last) {
      const dt = now - Game.perf.last;
      if (dt > 0 && dt < 1000) {
        const s = Game.perf.samples;
        s.push(dt);
        if (s.length > (TU.fpsSampleFrames || 60)) s.shift();
        if (s.length >= 20) {
          const avg = s.reduce((a, b) => a + b, 0) / s.length;
          Game.perf.fps = 1000 / avg;
          Game.perf.low = F.PERF_DEGRADE !== false && Game.perf.fps < (TU.lowFpsThreshold || 45);
        }
      }
    }
    Game.perf.last = now;
  }

  function resize() {
    const app = $('app');
    if (!app) return;
    // 竖屏时 #app 经 CSS 旋转，getBoundingClientRect 返回旋转后的外接框，
    // 必须用未旋转的布局尺寸 offsetWidth/offsetHeight 计算画布缩放
    const scale = Math.min(app.offsetWidth / E.WIDTH, app.offsetHeight / E.HEIGHT);
    const stage = $('stage');
    if (!stage) return;
    stage.style.width = Math.floor(E.WIDTH * scale) + 'px';
    stage.style.height = Math.floor(E.HEIGHT * scale) + 'px';
    stage.style.setProperty('--btn-opacity', Game.save.settings.opacity);
    if (Accessibility) Accessibility.applyCss(Game.save, stage);
    // 按键尺寸按舞台缩放，避免在手机上过大遮挡画面
    const bs = Game.save.settings.btnScale || 1;
    const px = (n) => Math.max(20, Math.round(n * scale * bs)) + 'px';
    // 等比放大 20–30%：仍按舞台 scale 计算，配合设置中的小/标准/大三档
    stage.style.setProperty('--btn-dir', px(32));
    stage.style.setProperty('--btn-jump', px(40));
    stage.style.setProperty('--btn-small', px(28));
    stage.style.setProperty('--btn-gap', px(9));
    // 触屏按键标签同样跟随字号缩放
    const fscale = Accessibility ? Accessibility.get(Game.save).fontScale : 1;
    stage.style.setProperty('--btn-font', px(12 * fscale));
    stage.style.setProperty('--btn-pad', px(11));
  }

  function tryLockLandscape() {
    const so = global.screen && global.screen.orientation;
    if (so && typeof so.lock === 'function') {
      try { Promise.resolve(so.lock('landscape')).catch(() => {}); } catch (e) {}
    }
  }

  // 怪物图鉴：卡片式列出「作用 / 怎么处理 / 奖励」，与首次遭遇提示共用 Bestiary 数据
  function renderBestiary() {
    const list = $('bestiary-list');
    if (!list || !Bestiary) return;
    list.innerHTML = '';
    for (const e of Bestiary.all()) {
      const card = document.createElement('div');
      card.className = 'bestiary-card' + (e.canStomp ? '' : ' danger');
      const head = document.createElement('div');
      head.className = 'bestiary-head';
      const name = document.createElement('span');
      name.className = 'bestiary-name';
      name.textContent = e.name;
      const tag = document.createElement('span');
      tag.className = 'bestiary-tag';
      tag.textContent = e.tag;
      head.appendChild(name);
      head.appendChild(tag);
      const role = document.createElement('p');
      role.className = 'bestiary-role';
      role.textContent = '作用：' + e.role;
      const how = document.createElement('p');
      how.className = 'bestiary-how';
      how.textContent = '处理：' + e.how;
      const reward = document.createElement('p');
      reward.className = 'bestiary-reward';
      reward.textContent = '奖励：' + e.reward;
      card.appendChild(head); card.appendChild(role); card.appendChild(how); card.appendChild(reward);
      list.appendChild(card);
    }
  }

  function openBestiary() {
    if (!Bestiary) return;
    Game.bestiaryReturn = Game.state === 'paused' ? 'paused' : 'menu';
    Game.state = 'bestiary';
    renderBestiary();
    showScreen('screen-bestiary');
  }

  function closeBestiary() {
    const back = Game.bestiaryReturn === 'paused' ? 'paused' : 'menu';
    Game.state = back;
    showScreen(back === 'paused' ? 'screen-pause' : 'screen-menu');
    if (back === 'menu') renderMenu();
  }

  function renderMenu() {
    const picker = $('char-picker');
    if (!picker) return;
    picker.innerHTML = '';
    Object.values(Entities.CHARACTERS).forEach((c) => {
      const card = document.createElement('button');
      card.className = 'char-card' + (Game.save.selectedCharacter === c.id ? ' selected' : '');
      const cv = document.createElement('canvas');
      const name = document.createElement('div');
      name.className = 'char-name';
      name.textContent = c.name;
      const desc = document.createElement('div');
      desc.className = 'char-desc';
      desc.textContent = c.desc;
      card.appendChild(cv);
      card.appendChild(name);
      card.appendChild(desc);
      card.addEventListener('click', () => {
        Game.save.selectedCharacter = c.id;
        persist();
        renderMenu();
        Audio.ensure();
        Audio.play('coin');
      });
      picker.appendChild(card);
      Render.drawPortrait(cv, c.id);
    });
    const lv = Levels[Game.save.currentLevel] || Levels[0];
    const totalStars = Game.save.stars.reduce((a, b) => a + b, 0);
    const toNextLife = 100 - ((Game.save.totalCoins || 0) % 100);
    setText('menu-save-info',
      '存档进度：' + (lv ? lv.world + ' ' + lv.name : '关卡数据加载中') +
      (Game.save.checkpoint ? '（检查点）' : '') +
      ' · ★ ' + totalStars + '/' + (Levels.length * 3));
    setText('menu-total-info',
      '累计金币 ' + (Game.save.totalCoins || 0) +
      ' · 累计得分 ' + (Game.save.totalScore || 0) +
      ' · 最高连踩 x' + (Game.save.bestCombo || 0) +
      ' · 再收 ' + toNextLife + ' 枚金币 +1 命' +
      (growthEnabled() ? ' · 星尘 ' + Meta.balance() : '') +
      (growthEnabled() && Meta.talentKind('titleSlot')
        ? ' · 称号 ' + (Meta.titleOf(Game.save.bestCombo || 0) || '暂无') : ''));
    // 新手引导：只在「没玩过教学 + 还没有任何进度」时把教学做成主入口，避免打扰老玩家
    const trueBeginner = Game.save.tutorialDone !== true &&
      (Game.save.unlockedLevel || 0) === 0 && totalStars === 0;
    const tbtn = $('btn-tutorial');
    if (tbtn) tbtn.classList.toggle('primary', trueBeginner);
    const tip = $('menu-newbie-tip');
    if (tip) tip.classList.toggle('hidden', !trueBeginner);
  }

  function renderLevels() {
    const grid = $('level-grid');
    if (!grid) return;
    grid.innerHTML = '';
    if (!Levels.length) return; // 关卡 JSON 未就绪时不渲染旧数据选关格
    Levels.forEach((lv, i) => {
      const cell = document.createElement('button');
      const locked = i > Game.save.unlockedLevel;
      cell.className = 'level-cell' + (locked ? ' locked' : '') + (i === Game.save.currentLevel ? ' current' : '');
      cell.disabled = locked;
      const num = document.createElement('div');
      num.className = 'lv-num';
      num.textContent = locked ? '🔒' : lv.world;
      const nm = document.createElement('div');
      nm.className = 'lv-name';
      nm.textContent = lv.name;
      const st = document.createElement('div');
      st.className = 'lv-stars';
      st.textContent = '★'.repeat(Game.save.stars[i]) + '☆'.repeat(3 - Game.save.stars[i]);
      const rec = document.createElement('div');
      rec.className = 'lv-recommend';
      rec.textContent = '推荐 ' + (global.Role ? global.Role.nameOf(global.Role.recommendFor(lv)) : '噜噜');
      const used = document.createElement('div');
      used.className = 'lv-cleared';
      used.textContent = '已通关 ' + (global.Role ? global.Role.clearedNames(Game.save, i) : '—');
      cell.appendChild(num);
      cell.appendChild(nm);
      cell.appendChild(st);
      cell.appendChild(rec);
      cell.appendChild(used);
      cell.addEventListener('click', () => startLevel(i, null));
      grid.appendChild(cell);
    });
  }

  function renderSettings() {
    const list = $('settings-list');
    if (!list) return;
    list.innerHTML = '';
    const s = Game.save.settings;
    const items = [
      { key: 'sfx', label: '音效', on: s.sfx },
      { key: 'bgm', label: '背景音乐', on: s.bgm },
      { key: 'haptic', label: '震动反馈', on: s.haptic },
      { key: 'reduceFlash', label: '降低闪光', on: s.reduceFlash },
      { key: 'colorBlind', label: '色盲高对比', on: s.colorBlind },
      { key: 'lowFx', label: '特效降级', on: s.lowFx }
    ];
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const label = document.createElement('span');
      label.textContent = it.label;
      const btn = document.createElement('button');
      btn.textContent = it.on ? '开' : '关';
      btn.className = it.on ? 'on' : '';
      btn.addEventListener('click', () => {
        s[it.key] = !s[it.key];
        persist();
        Audio.setSettings(s);
        if (Game.state === 'playing' && s.bgm) {
          if (Game.abyss.active) { Audio.startBgm('castle'); }
          else if (Game.daily.active) { Audio.startBgm('grass'); }
          else {
            const lv = Levels[Game.levelIndex];
            if (lv) Audio.startBgm(lv.boss ? 'boss' : (lv.theme === 'water' ? 'water' : lv.theme));
          }
        }
        renderSettings();
      });
      row.appendChild(label);
      row.appendChild(btn);
      list.appendChild(row);
    });
    const row = document.createElement('div');
    row.className = 'setting-row';
    const label = document.createElement('span');
    label.textContent = '按键不透明度';
    const btn = document.createElement('button');
    const levels = [0.3, 0.46, 0.62, 0.8, 0.92];
    btn.textContent = Math.round(s.opacity * 100) + '%';
    btn.addEventListener('click', () => {
      const idx = levels.findIndex((v) => v > s.opacity + 0.01);
      s.opacity = idx < 0 ? levels[0] : levels[idx];
      persist();
      resize();
      renderSettings();
    });
    row.appendChild(label);
    row.appendChild(btn);
    list.appendChild(row);

    const sizeRow = document.createElement('div');
    sizeRow.className = 'setting-row';
    const sizeLabel = document.createElement('span');
    sizeLabel.textContent = '按键大小';
    const sizeBtn = document.createElement('button');
    const sizeMap = { 0.8: '小', 1: '标准', 1.25: '大' };
    sizeBtn.textContent = sizeMap[s.btnScale] || '标准';
    sizeBtn.addEventListener('click', () => {
      const sizes = [0.8, 1, 1.25];
      const i = sizes.indexOf(s.btnScale);
      s.btnScale = sizes[(i + 1) % sizes.length];
      persist();
      resize();
      renderSettings();
    });
    sizeRow.appendChild(sizeLabel);
    sizeRow.appendChild(sizeBtn);
    list.appendChild(sizeRow);

    const fontRow = document.createElement('div');
    fontRow.className = 'setting-row';
    const fontLabel = document.createElement('span');
    fontLabel.textContent = '字号缩放';
    const fontBtn = document.createElement('button');
    const fontMap = { 0.9: '小', 1: '标准', 1.15: '大', 1.3: '特大' };
    fontBtn.textContent = fontMap[s.fontScale] || '标准';
    fontBtn.addEventListener('click', () => {
      const scales = Accessibility ? Accessibility.SCALES : [0.9, 1, 1.15, 1.3];
      const i = scales.indexOf(s.fontScale);
      s.fontScale = scales[(i + 1) % scales.length];
      persist();
      resize();
      renderSettings();
    });
    fontRow.appendChild(fontLabel);
    fontRow.appendChild(fontBtn);
    list.appendChild(fontRow);
    renderLocalData();
  }

  // ===== 局外成长：内容全部来自 meta-content.json，UI 只读独立元账本 =====
  const GROWTH_KINDS = [
    { kind: 'skins', label: '皮肤' }, { kind: 'talents', label: '天赋' },
    { kind: 'roomUnlocks', label: '房间' }, { kind: 'themes', label: '主题色' },
    { kind: 'titles', label: '称号' }
  ];
  function growthEnabled() { return !!(Meta && Meta.enabled() && Telemetry && Telemetry.enabled()); }

  // ===== 只读事件通道：埋点写独立 key，成长目标写独立账本，两者都不碰主存档 =====
  function modeOf(world) {
    if (world && world.def) {
      if (world.def.abyss) return 'abyss';
      if (world.def.daily) return 'daily';
    }
    return 'level';
  }
  function gridOf(world) {
    const p = world && world.player;
    return { col: p ? Math.floor(p.x / E.TILE) : 0, row: p ? Math.floor(p.y / E.TILE) : 0 };
  }
  function switchCount(world) { return (world && world.phase && world.phase.switches) || 0; }
  function trackStart(world) {
    if (!world || !Telemetry || !Telemetry.enabled()) return;
    const g = gridOf(world);
    Telemetry.resetObserve(switchCount(world));
    Telemetry.track('levelStart', { mode: modeOf(world), col: g.col, row: g.row });
    Game.meta.lastStatus = '';
    Game.meta.lastCombo = 0;
  }
  // 连败放宽只更新世界快照里的系数，不弹提示、不写存档、不进埋点
  function syncDifficulty() {
    const w = Game.world;
    if (!w || !Difficulty || !Difficulty.enabled()) return;
    const s = Difficulty.snapshot();
    w.coyoteFrames = s.coyoteFrames;
    w.periodScale = s.periodScale;
  }
  function trackRetry(world) {
    if (!Telemetry || !Telemetry.enabled()) return;
    Telemetry.track('retry', { mode: modeOf(world) });
  }
  function trackClear(world, time) {
    if (!Telemetry || !Telemetry.enabled()) return;
    Telemetry.track('clear', { mode: modeOf(world), time, switches: switchCount(world) });
    Telemetry.flush();
  }
  // 固定步长里唯一的可观测入口：死亡坐标取 dying 首帧，切界/连踩走变化沿
  function observeWorld(world) {
    if (!world || !Telemetry || !Telemetry.enabled()) return;
    const status = world.status || '';
    if (status === 'dying' && Game.meta.lastStatus !== 'dying') {
      const g = gridOf(world);
      Telemetry.track('death', { mode: modeOf(world), col: g.col, row: g.row, switches: switchCount(world) });
    }
    Game.meta.lastStatus = status;
    Telemetry.observe(world);   // 内部同时把切界增量喂给 Meta 每日目标
    if (Meta && Meta.enabled()) {
      const combo = world.maxCombo || 0;
      if (combo > Game.meta.lastCombo) Meta.onEvent('combo', combo);
      Game.meta.lastCombo = combo;
    }
  }
  // 房间池受解锁与内容 JSON 标签约束；深渊库必须保持 12 房，故只作用于每日
  function dailyLib() {
    const lib = Game.daily.rooms;
    return (Meta && growthEnabled() && typeof Meta.roomLib === 'function')
      ? Meta.roomLib(lib, Daily && Daily.ROOM_COUNT ? Daily.ROOM_COUNT : 3) : lib;
  }

  function roomLabel(id) {
    const libs = [Game.daily.rooms, Game.abyss.rooms];
    for (const lib of libs) {
      const r = lib && lib.rooms && lib.rooms.find((x) => x.id === id);
      if (r) return '难度 ' + r.difficulty + ' · ' + r.mechanic + ' · ' + r.length +
        ' · 入/出 ' + r.entry + '/' + r.exit;
    }
    return '';
  }

  function renderGrowth() {
    if (!growthEnabled()) return;
    const c = Meta.getContent();
    const g = Meta.goals();
    setText('growth-sub', '星尘 ' + Meta.balance() + ' · 唯一解锁货币' +
      (c ? '' : '（内容加载中）'));
    const hint = Meta.talentLevel('goalHint') > 0;
    setText('growth-goals', '每日小目标 ' + g.date + '\n' + g.list.map((x) =>
      x.name + ' · ' + (hint ? x.progress + '/' + x.target : (x.done ? '达成' : '未达成')) +
      (x.claimed ? ' · 已领 +' + x.reward + ' 星尘' : '')).join('\n'));

    const tabs = $('growth-tabs');
    if (tabs) {
      tabs.innerHTML = '';
      for (const k of GROWTH_KINDS) {
        const b = document.createElement('button');
        b.className = 'btn' + (Game.meta.kind === k.kind ? ' on' : '');
        b.textContent = k.label;
        b.addEventListener('click', () => { Game.meta.kind = k.kind; renderGrowth(); });
        tabs.appendChild(b);
      }
    }
    const list = $('growth-list');
    if (list) {
      list.innerHTML = '';
      const items = c && c[Game.meta.kind] ? c[Game.meta.kind] : [];
      const kind = Game.meta.kind;
      const activeKind = kind === 'skins' ? 'skins' : (kind === 'themes' ? 'themes' : (kind === 'titles' ? 'titles' : ''));
      const activeId = activeKind ? Meta.active()[kind === 'skins' ? 'skin' : (kind === 'themes' ? 'theme' : 'title')] : '';
      for (const it of items) {
        const lv = kind === 'talents' ? Meta.talentLevel(it.id) : 0;
        const owned = kind === 'talents' ? lv > 0 : Meta.isUnlocked(kind, it.id);
        const full = kind === 'talents' && lv >= it.maxLevel;
        const row = document.createElement('div');
        row.className = 'growth-item' + (owned ? ' owned' : '');
        const name = document.createElement('span');
        name.className = 'g-name';
        name.textContent = it.name +
          (kind === 'titles' ? '（x' + it.comboAt + ' 连踩）' : '') +
          (kind === 'talents' ? ' Lv' + lv + '/' + it.maxLevel : '');
        const desc = document.createElement('span');
        desc.className = 'g-desc';
        desc.textContent = it.desc ||
          (kind === 'roomUnlocks' && Meta.talentLevel('roomPreview') ? roomLabel(it.id) :
            (kind === 'roomUnlocks' ? '解锁后加入房间模块池' : ''));
        name.appendChild(desc);
        const btn = document.createElement('button');
        if (kind === 'roomUnlocks') {
          btn.textContent = owned ? '已解锁' : it.cost + ' 星尘';
          btn.disabled = owned;
        } else if (activeId === it.id && owned) {
          btn.textContent = '使用中';
          btn.disabled = true;
        } else if (kind === 'talents') {
          btn.textContent = full ? '已满级' : '升级 ' + it.cost * (lv + 1);
          btn.disabled = full;
        } else {
          btn.textContent = owned ? '启用' : it.cost + ' 星尘';
        }
        btn.addEventListener('click', () => {
          if (owned && kind !== 'talents') {
            Meta.setActive(kind, it.id);
            toast('已启用 ' + it.name, 1200);
          } else {
            const r = Meta.unlock(kind, it.id);
            toast(r.ok ? ('解锁成功 · -' + r.cost + ' 星尘') : r.reason, 1600);
          }
          renderGrowth();
          renderMenu();
        });
        row.appendChild(name); row.appendChild(btn);
        list.appendChild(row);
      }
    }
    setText('growth-title', Meta.talentKind('titleSlot')
      ? '当前称号：' + (Meta.titleOf(Game.save.bestCombo || 0) || '暂无') : '');
  }

  // 「查看本地数据」：只读各独立 key 体量与聚合，不上传、不联网
  function renderLocalData() {
    const v = $('local-data-view');
    if (!v || !Telemetry) return;
    v.innerHTML = '';
    const s = Telemetry.summary();
    const lines = [
      '本地埋点（不上传、不联网）',
      '主存档 ' + s.mainKey + ' · ' + s.mainBytes + ' 字节 · 不受清除影响'
    ];
    for (const k of s.keys) lines.push(k.key + ' · ' + k.bytes + ' 字节');
    lines.push('事件 ' + s.events + ' 条 · 开始 ' + s.totals.starts + ' · 死亡 ' + s.totals.deaths +
      ' · 重试 ' + s.totals.retries + ' · 通关 ' + s.totals.clears +
      ' · 切界 ' + s.totals.switches + ' · 三选一 ' + s.totals.choices);
    // 「热区洞察」只改查看粒度与条数，不进入任何玩法判定
    const lv = growthEnabled() ? Meta.talentLevel('heatmap') : 0;
    const heat = (lv > 0
      ? Telemetry.heat(Math.max(1, Telemetry.HEAT_COLS - lv * 2))
      : s.heat).slice(0, 3 + lv);
    lines.push(heat.length ? '死亡热区 ' + heat.map((h) => h.bucket + '×' + h.count).join('  ') : '死亡热区 暂无');
    for (const text of lines) {
      const row = document.createElement('div');
      row.className = 'daily-row';
      row.textContent = text;
      v.appendChild(row);
    }
  }

  // 两次确认后清除：只清局外与两种模式的独立 key
  function clearLocalData() {
    if (!Game.meta.clearArmed) {
      Game.meta.clearArmed = true;
      setText('btn-localdata-clear', '确认清除？');
      toast('再点一次确认清除（主存档保留）', 2400);
      setTimeout(() => {
        Game.meta.clearArmed = false;
        setText('btn-localdata-clear', '清除本地数据');
      }, 4000);
      return;
    }
    Game.meta.clearArmed = false;
    setText('btn-localdata-clear', '清除本地数据');
    if (!Telemetry) return;
    const r = Telemetry.clearLocalData();
    Game.meta.lastStatus = '';
    Game.meta.lastCombo = 0;
    leaveDaily(); leaveAbyss(); leaveTutorial();
    Audio.stopBgm();
    // 若从暂停中的每日/深渊进入设置，清除会结束该局；返回时回主菜单，避免停在无 World 的暂停态
    Game.prevState = 'menu';
    Game.state = 'settings';
    showScreen('screen-settings');
    renderLocalData();
    renderGrowth();
    toast('已清除 ' + r.cleared.length + ' 项局外/模式数据，主存档保留', 2600);
  }

  // ===== 新手教学：训练营 + 7 步引导，独立 adapter 不写关卡进度 =====
  function makeTutorialAdapter() {
    const a = {
      save: Object.assign({}, Game.save, { lives: 3, checkpoint: null }),
      audio: Audio,
      persist() {},
      onMilestone() {}, onReward() {}, onStuck() {}, onBossDefeated() {},
      onCheckpoint() {},
      onPlayerDead() { tutorialDead(); },
      onLevelClear(w) { tutorialClear(w); }
    };
    return a;
  }

  function leaveTutorial() {
    if (!Game.tutorial.active) return;
    Game.tutorial.active = false;
    Game.tutorial.adapter = null;
    Game.tutorial.state = null;
    Game.world = null;
  }

  function startTutorial() {
    if (!Tutorial || !Tutorial.enabled()) { toast('新手教学未启用'); return; }
    leaveDaily(); leaveAbyss();
    const adapter = makeTutorialAdapter();
    Game.tutorial.active = true;
    Game.tutorial.adapter = adapter;
    if (Difficulty) Difficulty.setLevel(null);
    Game.world = new Entities.World(Tutorial.buildDef(), adapter, null);
    Game.tutorial.state = Tutorial.createState(Game.world);
    trackStart(Game.world);
    Game.state = 'playing';
    E.Input.releaseAll();
    showScreen(null);
    Audio.ensure();
    tryLockLandscape();
    Audio.startBgm('grass');
    resize();
    renderTutorialBar(Tutorial.current(Game.tutorial.state), Game.tutorial.state);
    toast('新手教学：跟着顶部提示一步步来，不会掉命', 2400);
  }

  function tutorialDead() {
    const w = Game.world;
    if (!w) return;
    trackRetry(w);
    w.respawnAt(null);
    E.Input.releaseAll();
    toast('教学不会掉命，再来一次', 1500);
  }

  function tutorialClear(world) {
    Audio.stopBgm();
    Audio.play('clear');
    trackClear(world, 0);
    // 完成奖励：+星尘，立刻能在局外成长里消费，形成第一个目标梯度
    let reward = 0;
    if (Meta && Meta.enabled()) {
      reward = Math.max(0, Math.floor(TU.tutorialStardustReward == null ? 30 : TU.tutorialStardustReward));
      if (reward > 0) Meta.addStardust(reward);
    }
    Game.save.tutorialDone = true;
    persist();
    leaveTutorial();
    // 自动进入 1-1，并给出首关目标提示
    startLevel(0, null);
    if (Game.world && Hints) {
      Hints.show(Game.world, 'first-level', '目标：抵达终点旗帜',
        '踩怪、顶砖、吃金币都会加分；卡住时屏幕上方会给提示，按「切」可以换世界');
    }
    toast('教学完成！奖励 +' + reward + ' 星尘，开始 1-1 绿野初程', 2800);
  }

  // 每完成一步：弹字 + 粒子 + 音效，给即时正反馈
  function onTutorialStep(st, state) {
    const w = Game.world;
    if (!w || !w.player) return;
    const p = w.player;
    w.addPopup(p.x + p.w / 2, p.y - 20, '完成！', '#7ef08e', true);
    w.addParticles(p.x + p.w / 2, p.y + p.h / 2, '#7ef08e', 12, 2.4);
    w.addShake(3, 1.4);
    Audio.play('checkpoint');
  }

  const tutorialBarState = { visible: null, key: '' };
  function renderTutorialBar(step, state) {
    const bar = $('tutorial-bar');
    if (!bar) return;
    const show = !!(Game.tutorial.active && Game.state === 'playing' && step && state);
    if (tutorialBarState.visible !== show) {
      tutorialBarState.visible = show;
      bar.classList.toggle('hidden', !show);
    }
    if (!show) { tutorialBarState.key = ''; return; }
    const list = Tutorial.steps();
    const idx = Math.min(state.index, list.length - 1) + 1;
    const key = idx + '|' + step.title;
    if (tutorialBarState.key === key) return;
    tutorialBarState.key = key;
    setText('tutorial-step', idx + '/' + list.length + '  ' + step.title);
    setText('tutorial-text', step.text);
    const dots = $('tutorial-dots');
    if (dots) {
      dots.innerHTML = '';
      for (let i = 0; i < list.length; i++) {
        const d = document.createElement('span');
        d.className = 'tdot' + (i < state.index ? ' done' : (i === state.index ? ' cur' : ''));
        dots.appendChild(d);
      }
    }
  }

  // ===== 每日挑战：独立 game adapter，World 拿不到 Game/Game.save，主存档零写入 =====
  function makeDailyAdapter() {
    const a = {
      save: Object.assign({}, Game.save, { lives: 3, checkpoint: null }),
      audio: Audio,
      persist() {},                       // 明确不写主存档
      onMilestone() {}, onReward() {}, onStuck() {}, onBossDefeated() {},
      onCheckpoint(col, row) { a.save.checkpoint = { col, row }; },
      onPlayerDead() { dailyDead(); },
      onLevelClear(w) { dailyClear(w); }
    };
    return a;
  }

  function renderDaily() {
    const sub = $('daily-sub'), stats = $('daily-stats'), board = $('daily-board'), cmp = $('daily-compare');
    if (!Daily || !sub || !stats || !board || !cmp) return;
    const info = Daily.info();
    const built = Game.daily.rooms ? Daily.build(info.date, dailyLib()) : null;
    sub.textContent = info.date + ' · 种子 ' + info.seed + (built ? ' · 关卡 ' + built.hash : ' · 房间加载中');
    const r = info.record;
    stats.textContent =
      '星尘 ' + info.stardust + '\n' +
      '今日最佳 ' + (r && r.bestTime != null ? r.bestTime + 's' : '—') +
      ' · 最大连踩 x' + (r ? r.maxCombo : 0) +
      ' · 切界 ' + (r ? r.maxSwitches : 0) + ' 次' +
      ' · 已玩 ' + (r ? r.plays : 0) + ' 局\n' +
      (built ? '房间 ' + built.roomIds.join(' / ') : '房间加载中') +
      (Game.daily.result ? '\n本局 ' + Game.daily.result.time + 's · +' + Game.daily.result.gain + ' 星尘' : '') +
      (info.shared.length ? '\n分享记录 ' + info.shared.length + ' 条' : '');
    board.innerHTML = '';
    for (const d of info.board) {
      const row = document.createElement('div');
      row.className = 'daily-row' + (d.isToday ? ' today' : '');
      const date = document.createElement('span');
      date.className = 'd-date';
      date.textContent = d.date.slice(4, 6) + '/' + d.date.slice(6, 8) + (d.isToday ? ' 今日' : '');
      const val = document.createElement('span');
      val.className = 'd-time';
      val.textContent = d.bestTime != null
        ? d.bestTime + 's · 连踩 x' + d.maxCombo + ' · 切界 ' + d.maxSwitches
        : '—';
      row.appendChild(date); row.appendChild(val);
      board.appendChild(row);
    }
    cmp.textContent = info.compare.text;
  }

  function leaveDaily() {
    if (!Game.daily.active) return;
    Game.daily.active = false;
    Game.daily.adapter = null;
    Game.world = null;
  }

  function startDaily() {
    if (!Daily || !Daily.enabled()) { toast('每日挑战未启用'); return; }
    if (!Game.daily.rooms) { toast('房间数据加载中，请稍候', 1600); return; }
    const info = Daily.info();
    const built = Daily.build(info.date, dailyLib());
    const adapter = makeDailyAdapter();
    Game.daily.active = true;
    Game.daily.adapter = adapter;
    Game.daily.built = built;
    Game.daily.result = null;
    if (Difficulty) Difficulty.setLevel(null);
    Game.world = new Entities.World(built.def, adapter, null);
    trackStart(Game.world);
    Game.state = 'playing';
    E.Input.releaseAll();
    showScreen(null);
    Audio.ensure();
    tryLockLandscape();
    Audio.startBgm('grass');
    resize();
  }

  function dailyDead() {
    const a = Game.daily.adapter;
    if (!a) return;
    a.save.lives = Math.max(0, a.save.lives - 1);
    if (a.save.lives <= 0) {
      leaveDaily();
      Audio.stopBgm();
      Game.state = 'daily';
      renderDaily();
      showScreen('screen-daily');
      toast('今日挑战失败，可以再来一次', 2200);
      return;
    }
    const cp = a.save.checkpoint;
    if (Game.world && typeof Game.world.respawnAt === 'function') {
      trackRetry(Game.world);
      Game.world.respawnAt(cp);
      E.Input.releaseAll();
      toast(cp ? '回到检查点' : '重新出发', 1400);
    }
  }

  function dailyClear(world) {
    Audio.stopBgm();
    Audio.play('clear');
    const res = Daily.settle(world);
    trackClear(world, res.time);
    let goalReward = 0;
    if (Meta && Meta.enabled()) {
      const g = Meta.onEvent('clear', 1);
      if (g && g.reward) goalReward = g.reward;
    }
    Game.daily.result = res;
    leaveDaily();
    Game.state = 'daily';
    renderDaily();
    showScreen('screen-daily');
    toast('挑战完成 ' + res.time + 's · +' + res.gain + ' 星尘' +
      (goalReward ? ' · 每日目标 +' + goalReward : ''), 2600);
  }

  // ===== 深渊试炼：独立 game adapter，World 拿不到 Game/Game.save =====
  function makeAbyssAdapter() {
    const a = {
      save: Object.assign({}, Game.save, { lives: 1, checkpoint: null }),
      audio: Audio,
      persist() {},                       // 明确不写主存档
      onMilestone() {}, onReward() {}, onStuck() {}, onBossDefeated() {},
      onCheckpoint(col, row) { a.save.checkpoint = { col, row }; },
      onPlayerDead() { abyssDead(); },
      onLevelClear(w) { abyssClear(w); }
    };
    return a;
  }

  function leaveAbyss() {
    if (!Game.abyss.active && !Game.abyss.run) return;
    Game.abyss.active = false;
    Game.abyss.adapter = null;
    Game.abyss.run = null;
    Game.abyss.built = null;
    Game.abyss.pausedByHide = false;
    Game.world = null;
  }

  function renderAbyss() {
    if (!Abyss) return;
    const info = Abyss.info();
    const run = Game.abyss.run;
    const live = Game.abyss.active && Game.world && run;
    const res = Game.abyss.result;
    setText('abyss-sub', live
      ? '种子 ' + run.seed + ' · 关卡 ' + run.hash + ' · 第 ' + run.depth + '/' + Abyss.ROOM_COUNT + ' 层'
      : '程序拼接 ' + Abyss.ROOM_COUNT + ' 房 · 每 ' + Abyss.BUFF_EVERY + ' 层三选一 · 死亡保留星尘');
    setText('abyss-stats',
      '星尘 ' + info.stardust + '\n' +
      '历史最深 ' + info.bestDepth + ' 层 · 已完成 ' + info.runs + ' 局\n' +
      (res ? '本次最深 ' + res.depth + ' 层 · 本局星尘 +' + res.earned +
        (res.cleared ? ' · 已抵达最底层' : ' · 试炼中断') :
        (live ? '本次最深 ' + run.depth + ' 层 · 已选 ' + run.choicesDone + ' 项增益' :
          (info.snapshot ? '有未完成的局面，可继续试炼' : '还没有进行中的试炼'))));
    const board = $('abyss-buffs');
    if (board) {
      board.innerHTML = '';
      const buffs = live ? run.buffs : {};
      const ids = Object.keys(buffs);
      if (!ids.length) {
        const row = document.createElement('div');
        row.className = 'daily-row';
        row.textContent = '局内增益：无（死亡后清空）';
        board.appendChild(row);
      } else {
        for (const id of ids) {
          const b = AbyssBuffs && AbyssBuffs.BY_ID[id];
          if (!b) continue;
          const row = document.createElement('div');
          row.className = 'daily-row';
          const name = document.createElement('span');
          name.className = 'd-date';
          name.textContent = b.name;
          const val = document.createElement('span');
          val.className = 'd-time';
          val.textContent = 'x' + buffs[id];
          row.appendChild(name); row.appendChild(val);
          board.appendChild(row);
        }
      }
    }
    const cs = Abyss.comboTags(live ? run.buffs : {});
    setText('abyss-combo', cs.length ? cs.map((c) => c.name + '：' + c.text).join('\n') : '');

    const choices = $('abyss-choices');
    const actions = $('abyss-actions');
    const pending = live && run.pendingChoices;
    if (choices) {
      choices.innerHTML = '';
      if (pending) {
        for (const id of run.pendingChoices) {
          const b = AbyssBuffs && AbyssBuffs.BY_ID[id];
          if (!b) continue;
          const btn = document.createElement('button');
          btn.className = 'btn';
          const name = document.createElement('span');
          name.className = 'abyss-choice-name';
          name.textContent = b.name;
          const desc = document.createElement('span');
          desc.className = 'abyss-choice-desc';
          desc.textContent = b.desc;
          btn.appendChild(name); btn.appendChild(desc);
          btn.addEventListener('click', () => chooseBuff(id));
          choices.appendChild(btn);
        }
        // 贪婪之门：跳过增益换限时高危 + 星尘翻倍
        if (Abyss.greedAvailable && Abyss.greedAvailable(run)) {
          const btn = document.createElement('button');
          btn.className = 'btn greed';
          const name = document.createElement('span');
          name.className = 'abyss-choice-name';
          name.textContent = '贪婪之门';
          const desc = document.createElement('span');
          desc.className = 'abyss-choice-desc';
          desc.textContent = '跳过增益：本房限时 ' + (TU.abyssGreedTimeLimitSec || 25) +
            ' 秒并追加敌人，通过后星尘 ×' + (TU.abyssGreedStardustMult || 2);
          btn.appendChild(name); btn.appendChild(desc);
          btn.addEventListener('click', chooseGreed);
          choices.appendChild(btn);
        }
      }
      choices.classList.toggle('hidden', !pending);
    }
    if (actions) actions.classList.toggle('hidden', !!pending);
    toggleClass('btn-abyss-resume', 'hidden', !info.snapshot);
    toggleClass('btn-abyss-giveup', 'hidden', !info.snapshot && !live);
  }

  function startAbyss(fromSnapshot) {
    if (!Abyss || !Abyss.enabled()) { toast('深渊试炼未启用'); return; }
    if (!Game.abyss.rooms) { toast('房间数据加载中，请稍候', 1600); return; }
    const snap = fromSnapshot ? Abyss.info().snapshot : null;
    const info = Abyss.info();
    const seed = snap ? snap.seed : ((Date.now() ^ Math.imul(info.runs + 1, 2654435761)) >>> 0);
    const built = Abyss.build(seed, Game.abyss.rooms);
    const adapter = makeAbyssAdapter();
    if (Difficulty) Difficulty.setLevel(null);
    let world = null, run = null;
    if (snap) {
      const r = Abyss.restore(snap, Game.abyss.rooms, adapter, built);
      if (r) { world = r.world; run = r.run; }
      else {
        const s = Abyss.store();
        s.snapshot = null;
        Abyss.saveStore(s);
        toast('旧局面已失效，开始新试炼', 2000);
      }
    }
    if (!world) {
      world = new Entities.World(built.def, adapter, null);
      run = Abyss.newRun(seed, built);
      Abyss.attach(world, run);
    }
    Game.abyss.active = true;
    Game.abyss.adapter = adapter;
    Game.abyss.built = built;
    Game.abyss.run = run;
    Game.abyss.result = null;
    Game.abyss.pausedByHide = false;
    Game.world = world;
    trackStart(world);
    Game.state = 'playing';
    E.Input.releaseAll();
    setText('btn-resume', '继续游戏');
    showScreen(null);
    Audio.ensure();
    tryLockLandscape();
    Audio.startBgm('castle');
    resize();
    if (run.pendingChoices) openBuffChoice();
  }

  function abyssDead() {
    if (Telemetry && Telemetry.enabled()) Telemetry.flush();
    const res = Abyss.settle(Game.world, true);
    Game.abyss.result = res;
    leaveAbyss();
    Audio.stopBgm();
    Game.state = 'abyss';
    renderAbyss();
    showScreen('screen-abyss');
    toast('试炼结束 · 第 ' + res.depth + ' 层（历史最深 ' + res.bestDepth + ' 层）', 2800);
  }

  function abyssClear(world) {
    Audio.stopBgm();
    Audio.play('clear');
    trackClear(world, Math.round((world.frame || 0) / 6) / 10);
    const res = Abyss.settle(world, false);
    Game.abyss.result = res;
    leaveAbyss();
    Game.state = 'abyss';
    renderAbyss();
    showScreen('screen-abyss');
    toast('抵达最底层 · +' + res.gained + ' 星尘', 2800);
  }

  function openBuffChoice() {
    const run = Game.abyss.run;
    if (!run || !run.pendingChoices) return;
    Game.state = 'buff';
    E.Input.releaseAll();
    Audio.stopBgm();
    if (Game.world) Abyss.writeSnapshot(Game.world);
    renderAbyss();
    showScreen('screen-abyss');
  }

  function chooseBuff(id) {
    if (Game.state !== 'buff' || !Game.abyss.active || !Game.world) return;
    if (!AbyssBuffs || !AbyssBuffs.apply(Game.world, id)) return;
    if (Telemetry && Telemetry.enabled()) Telemetry.track('buffChoice', {
      mode: 'abyss', id, switches: switchCount(Game.world)
    });
    Game.abyss.run.event = null;
    Game.state = 'playing';
    E.Input.releaseAll();
    showScreen(null);
    Audio.ensure();
    Audio.startBgm('castle');
    Abyss.writeSnapshot(Game.world);
    toast('获得增益', 1200);
  }

  function chooseGreed() {
    if (Game.state !== 'buff' || !Game.abyss.active || !Game.world) return;
    if (!Abyss.applyGreed(Game.world)) return;
    if (Telemetry && Telemetry.enabled()) Telemetry.track('buffChoice', {
      mode: 'abyss', id: 'greed', switches: switchCount(Game.world)
    });
    Game.abyss.run.event = null;
    Game.state = 'playing';
    E.Input.releaseAll();
    showScreen(null);
    Audio.ensure();
    Audio.startBgm('castle');
    Abyss.writeSnapshot(Game.world);
    toast('贪婪之门开启：限时 ' + (TU.abyssGreedTimeLimitSec || 25) + ' 秒，星尘 ×' +
      (TU.abyssGreedStardustMult || 2), 1600);
  }

  function handleAbyssEvent() {
    const run = Game.abyss.run;
    if (!Game.abyss.active || !run || !run.event) return;
    const ev = run.event;
    run.event = null;
    if (ev === 'buffChoice') openBuffChoice();
  }

  // 切后台：自动暂停 + 写局面快照，返回后由暂停面板的「继续试炼」恢复
  function autoPauseAbyss() {
    if (!Game.abyss.active || !Game.world) return;
    Game.abyss.pausedByHide = true;
    pauseGame();
    setText('btn-resume', '继续试炼');
  }

  function giveUpAbyss() {
    if (Game.abyss.active && Game.world) {
      const res = Abyss.settle(Game.world, true);
      Game.abyss.result = res;
    } else {
      const s = Abyss.store();
      s.snapshot = null;
      Abyss.saveStore(s);
      Game.abyss.result = null;
    }
    leaveAbyss();
    Game.state = 'abyss';
    renderAbyss();
    showScreen('screen-abyss');
    toast('已放弃本局，星尘保留', 1800);
  }

  function startLevel(index, checkpoint) {
    // 就绪门禁：12 个 JSON 全部加载完成前不允许用旧/空关卡数据开局
    if (!Game.levelsReady || Levels.length < 12) { toast('关卡数据加载中，请稍候', 1600); return; }
    leaveTutorial();
    const idx = E.clamp(index, 0, Levels.length - 1);
    Game.levelIndex = idx;
    Game.attemptDeaths = 0;
    Game.save.currentLevel = idx;
    Game.save.checkpoint = checkpoint || null;
    persist();
    if (Difficulty) Difficulty.setLevel(idx);
    Game.world = new Entities.World(Levels[idx], Game, checkpoint);
    trackStart(Game.world);
    Game.state = 'playing';
    E.Input.releaseAll();
    showScreen(null);
    Audio.ensure();
    tryLockLandscape();
    const lv = Levels[idx];
    const bgm = lv.boss ? 'boss' : (lv.theme === 'water' ? 'water' : lv.theme);
    Audio.startBgm(bgm);
    resize();
  }

  function pauseGame() {
    if (Game.state !== 'playing') return;
    // 深渊暂停即落一次局面快照：手动暂停与切后台都走同一条保存链路
    if (Game.abyss.active && Game.world) Abyss.writeSnapshot(Game.world);
    if (Telemetry && Telemetry.enabled()) Telemetry.flush();
    Game.state = 'paused';
    E.Input.releaseAll();
    Audio.stopBgm();
    setText('btn-resume', '继续游戏');
    showScreen('screen-pause');
  }

  function resumeGame() {
    if (Game.state !== 'paused') return;
    Game.state = 'playing';
    showScreen(null);
    Audio.ensure();
    if (Game.abyss.active) {
      Game.abyss.pausedByHide = false;
      setText('btn-resume', '继续游戏');
      Audio.startBgm('castle');
      return;
    }
    if (Game.daily.active) { Audio.startBgm('grass'); return; }
    if (Game.tutorial.active) { Audio.startBgm('grass'); return; }
    const lv = Levels[Game.levelIndex];
    if (lv) Audio.startBgm(lv.boss ? 'boss' : (lv.theme === 'water' ? 'water' : lv.theme));
  }

  function onCheckpoint(col, row) {
    Game.save.checkpoint = { col, row };
    Game.save.currentLevel = Game.levelIndex;
    persist();
    toast('已到达检查点，自动存档');
  }

  function onPlayerDead() {
    Game.attemptDeaths++;
    if (Difficulty) { Difficulty.onFail(); syncDifficulty(); }
    Game.save.lives = Math.max(0, Game.save.lives - 1);
    persist();
    if (Game.save.lives <= 0) {
      Game.state = 'gameover';
      Audio.stopBgm();
      setText('gameover-info', '本次收集 ' + (Game.world ? Game.world.coinsCollected : 0) + ' 枚金币，再试一次吧！');
      showScreen('screen-gameover');
    } else {
      const cp = Game.save.checkpoint;
      // 不重建 World：回到最近检查点，关内已吃金币/星币/机关进度不清空
      if (Game.world && typeof Game.world.respawnAt === 'function') {
        trackRetry(Game.world);
        Game.world.respawnAt(cp);
        E.Input.releaseAll();
        toast(cp ? '回到检查点，关内进度保留' : '重新出发，关内进度保留', 1600);
      } else {
        startLevel(Game.levelIndex, null);
      }
    }
  }

  function onLevelClear(world) {
    // 防御式分流：正常路径下 World 拿到的是模式专用 adapter，不会走到这里
    if (Game.abyss.active) { abyssClear(world); return; }
    if (Game.daily.active) { dailyClear(world); return; }
    if (Difficulty) { Difficulty.onClear(); syncDifficulty(); }
    Audio.stopBgm();
    Audio.play('clear');
    const idx = Game.levelIndex;
    // timeLeft 单位为帧；/6 得十分之一秒，/10 得秒，保证 parTimeSec 判定用真实秒数
    const elapsed = Math.round((world.def.time * 60 - world.timeLeft) / 6) / 10;
    trackClear(world, elapsed);
    const par = world.def.parTimeSec || 300;
    const coinFlags = (world.mech && world.mech.starCoins || []).map((s) => !!s.got);
    const gotCoins = coinFlags.filter(Boolean).length;
    // 三星 = 三个独立目标：通关 / 集齐 3 枚星币 / parTimeSec 内通关；可跨多次通关累加
    const earned = [true, gotCoins >= 3, elapsed <= par];
    const bits = Game.save.starBits && Game.save.starBits[idx]
      ? Game.save.starBits[idx].slice() : [false, false, false];
    for (let k = 0; k < 3; k++) if (earned[k]) bits[k] = true;
    Game.save.starBits[idx] = bits;
    Game.save.stars[idx] = bits.filter(Boolean).length;
    Game.save.starCoins[idx] = [0, 1, 2].map((k) =>
      !!((Game.save.starCoins[idx] || [])[k] || coinFlags[k]));
    const stars = Game.save.stars[idx];
    const prev = Game.save.bestTimes[idx];
    Game.save.bestTimes[idx] = prev == null ? elapsed : Math.min(prev, elapsed);
    Game.save.coins = Math.min(999999, Game.save.coins + world.coinsCollected);
    Game.save.totalCoins = Math.min(9999999, (Game.save.totalCoins || 0) + world.coinsCollected);
    Game.save.totalScore = Math.min(99999999, (Game.save.totalScore || 0) + world.score);
    Game.save.bestCombo = Math.max(Game.save.bestCombo || 0, world.maxCombo || 0);
    Game.save.unlockedLevel = Math.max(Game.save.unlockedLevel, Math.min(Levels.length - 1, idx + 1));
    Game.save.currentLevel = Math.min(Levels.length - 1, idx + 1);
    Game.save.checkpoint = null;
    if (global.Role) global.Role.recordClear(Game.save, idx, world.player.char.id);
    persist();

    setText('clear-title', idx === Levels.length - 1 ? '全部通关！' : '第 ' + world.def.world + ' 关 过关！');
    setText('clear-stars', '★'.repeat(stars) + '☆'.repeat(3 - stars));
    // 结算徽章：首通/破纪录/满星/零死亡，给一次明确的「我做到了」反馈
    const newRecord = prev == null || elapsed < prev;
    toggleClass('badge-record', 'hidden', !newRecord);
    toggleClass('badge-perfect', 'hidden', stars !== 3);
    toggleClass('badge-nodeath', 'hidden', (Game.attemptDeaths || 0) > 0);
    setText('clear-stats',
      '★ 通关：达成\n' +
      '★ 星币：' + gotCoins + '/3（' + (earned[1] ? '达成' : '未达成') + '，需切界才可见 1 枚）\n' +
      '★ 速通：' + elapsed + 's / ' + par + 's（' + (earned[2] ? '达成' : '未达成') + '）\n' +
      '本关金币 ' + world.coinsCollected + ' · 得分 ' + world.score + ' · 最高连踩 x' + (world.maxCombo || 0) + '\n' +
      '累计金币 ' + (Game.save.totalCoins || 0) + ' · 累计得分 ' + (Game.save.totalScore || 0) +
      ' · 再收 ' + (100 - ((Game.save.totalCoins || 0) % 100)) + ' 枚 +1 命' +
      (world.def.speedrun && Game.save.speedrunUnlocked ? '\n速通挑战：已解锁' : ''));
    toggleClass('btn-next', 'hidden', idx >= Levels.length - 1);
    Game.state = 'clear';
    showScreen('screen-clear');
  }

  function onBossDefeated() {
    Audio.startBgm('castle');
    const w = Game.world;
    if (w && w.def && w.def.speedrun && !Game.save.speedrunUnlocked) {
      Game.save.speedrunUnlocked = true;
      persist();
      toast('终局 Boss 已击败 · 速通挑战解锁！', 2800);
    } else {
      toast('守卫已被击败！快去终点旗杆', 2600);
    }
  }

  function onMilestone(pct) {
    toast('已推进 ' + pct + '% · +200 分', 1100);
  }

  function onReward(total) {
    toast('累计 ' + total + ' 枚金币！奖励 +1 条命', 2200);
  }

  function onStuck() {
    toast('卡住了？点右上角 Ⅱ 可暂停并重玩本关', 2600);
  }

  Game.onMilestone = onMilestone;
  Game.onReward = onReward;
  Game.onStuck = onStuck;
  Game.onCheckpoint = onCheckpoint;
  Game.onPlayerDead = onPlayerDead;
  Game.onLevelClear = onLevelClear;
  Game.onBossDefeated = onBossDefeated;
  Game.persist = persist;

  function wireUI() {
    onClick('btn-continue', () => startLevel(Game.save.currentLevel, Game.save.checkpoint));
    onClick('btn-tutorial', startTutorial);
    onClick('btn-new', () => {
      const keep = { selectedCharacter: Game.save.selectedCharacter, settings: Game.save.settings };
      Game.save = Object.assign(Save.defaults(), keep);
      persist();
      startLevel(0, null);
    });
    onClick('btn-levels', () => { Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    onClick('btn-daily', () => {
      if (!Daily || !Daily.enabled()) { toast('每日挑战未启用'); return; }
      Game.state = 'daily'; renderDaily(); showScreen('screen-daily');
    });
    onClick('btn-daily-back', () => {
      leaveDaily(); Game.state = 'menu'; renderMenu(); showScreen('screen-menu');
    });
    onClick('btn-daily-start', startDaily);
    onClick('btn-abyss', () => {
      if (!Abyss || !Abyss.enabled()) { toast('深渊试炼未启用'); return; }
      Game.state = 'abyss'; renderAbyss(); showScreen('screen-abyss');
    });
    onClick('btn-abyss-start', () => startAbyss(false));
    onClick('btn-abyss-resume', () => startAbyss(true));
    onClick('btn-abyss-giveup', giveUpAbyss);
    onClick('btn-abyss-back', () => {
      leaveAbyss(); Game.state = 'menu'; renderMenu(); showScreen('screen-menu');
    });
    // 复用存档码的 prompt 复制/粘贴交互范式；只读独立 store，不碰主存档
    onClick('btn-daily-copy', () => {
      const code = Daily && Daily.bestCode();
      if (!code) { toast('今天还没有成绩，先完成一局吧'); return; }
      if (global.prompt) global.prompt('复制下方挑战码，可分享给朋友：', code);
      else toast('当前环境不支持弹窗复制');
    });
    onClick('btn-daily-import', () => {
      if (!global.prompt) return;
      const code = global.prompt('粘贴挑战码：', '');
      if (!code) return;
      const rec = Daily && Daily.importCode(code);
      if (!rec) { toast('挑战码无效'); return; }
      renderDaily();
      toast('已收录分享记录：' + rec.time + 's');
    });
    onClick('btn-levels-back', () => {
      // 退出选关即释放上一局，避免「暂停→选关→返回」后 Game.world 残留
      leaveTutorial();
      Game.world = null;
      Game.state = 'menu'; renderMenu(); showScreen('screen-menu');
    });
    onClick('btn-growth', () => {
      if (!growthEnabled()) { toast('局外成长未启用'); return; }
      Game.state = 'growth'; renderGrowth(); showScreen('screen-growth');
    });
    onClick('btn-growth-back', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });
    onClick('btn-localdata-view', renderLocalData);
    onClick('btn-localdata-clear', clearLocalData);
    onClick('btn-settings', () => { Game.prevState = 'menu'; Game.state = 'settings'; renderSettings(); showScreen('screen-settings'); });
    onClick('btn-bestiary', openBestiary);
    onClick('btn-pause-bestiary', openBestiary);
    onClick('btn-bestiary-back', closeBestiary);
    onClick('btn-pause-settings', () => { Game.prevState = 'paused'; Game.state = 'settings'; renderSettings(); showScreen('screen-settings'); });
    onClick('btn-settings-back', () => {
      Game.state = Game.prevState;
      showScreen(Game.state === 'paused' ? 'screen-pause' : 'screen-menu');
      if (Game.state === 'menu') renderMenu();
    });
    onClick('btn-export', () => {
      const code = Save.exportCode(Game.save);
      if (global.prompt) global.prompt('复制下方存档码，可在另一台设备导入：', code);
      else toast('当前环境不支持弹窗导出');
    });
    onClick('btn-import', () => {
      if (!global.prompt) return;
      const code = global.prompt('粘贴存档码：', '');
      if (!code) return;
      const data = Save.importCode(code);
      if (!data) { toast('存档码无效'); return; }
      Game.save = data;
      persist();
      Audio.setSettings(data.settings);
      renderMenu();
      toast('存档导入成功');
    });

    onClick('pause-btn', pauseGame);
    onClick('btn-resume', resumeGame);
    onClick('btn-restart', () => {
      trackRetry(Game.world);
      if (Game.abyss.active) startAbyss(false);
      else if (Game.daily.active) startDaily();
      else if (Game.tutorial.active) startTutorial();
      else startLevel(Game.levelIndex, null);
    });
    onClick('btn-pause-levels', () => { leaveDaily(); leaveAbyss(); leaveTutorial(); Audio.stopBgm(); Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    onClick('btn-pause-menu', () => { leaveDaily(); leaveAbyss(); leaveTutorial(); Audio.stopBgm(); Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });

    onClick('btn-next', () => startLevel(Math.min(Levels.length - 1, Game.levelIndex + 1), null));
    onClick('btn-clear-retry', () => { trackRetry(Game.world); startLevel(Game.levelIndex, null); });
    onClick('btn-clear-levels', () => { Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    onClick('btn-clear-menu', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });

    onClick('btn-gameover-continue', () => {
      trackRetry(Game.world);
      Game.save.lives = 3;
      persist();
      startLevel(Game.save.currentLevel, Game.save.checkpoint);
    });
    onClick('btn-gameover-menu', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });
    onClick('btn-rotate-dismiss', () => { Game.rotateDismissed = true; resize(); });

    global.addEventListener('resize', resize);
    global.addEventListener('orientationchange', () => setTimeout(resize, 120));
    global.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (Game.state === 'playing') pauseGame();
        else if (Game.state === 'paused') resumeGame();
        else if (Game.state === 'bestiary') closeBestiary();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        E.Input.releaseAll();
        if (Telemetry && Telemetry.enabled()) Telemetry.flush();
        if (Game.state === 'playing') {
          if (Game.abyss.active) autoPauseAbyss();
          else persist();
        }
      } else if (Game.abyss.pausedByHide && Game.state === 'paused') {
        setText('btn-resume', '继续试炼');
      }
    });
    global.addEventListener('pagehide', () => {
      if (Telemetry && Telemetry.enabled()) Telemetry.flush();
      if (Game.abyss.active && Game.world) Abyss.writeSnapshot(Game.world);
      else if (Game.state === 'playing') persist();
    });
  }

  function drawMenuBackdrop() {
    Game.menuFrame++;
    const p = Render.THEMES.grass;
    Render.drawBackground(ctx, 'grass', Game.menuFrame * 0.35);
    Render.rect(ctx, 0, 236, E.WIDTH, 36, p.ground);
    Render.rect(ctx, 0, 236, E.WIDTH, 4, p.top);
    Render.drawCharacter(ctx, Game.save.selectedCharacter, 40, 218, 12, 18, 1, Game.menuFrame * 0.25, false);
    Render.drawCharacter(ctx, 'lulu', 420, 216, 12, 20, -1, Game.menuFrame * 0.2, true);
  }

  function boot() {
    if (!ctx) {
      if (document.body) {
        const tip = document.createElement('p');
        tip.textContent = '页面加载异常，请刷新重试。';
        tip.setAttribute('style', 'color:#fff;padding:24px;font:16px sans-serif');
        document.body.appendChild(tip);
      }
      return;
    }
    // 全局兜底：任何未捕获异常都不允许把界面搞死
    global.addEventListener('error', (e) => {
      if (Game.errorShown) return;
      Game.errorShown = true;
      toast('出现异常，已自动恢复（' + ((e && e.message) || '未知') + '）', 2600);
      setTimeout(() => { Game.errorShown = false; }, 3000);
    });
    try {
      E.Input.bind();
      if (Difficulty) Difficulty.initFromSave(Game.save);
      wireUI();
      renderMenu();
      showScreen('screen-menu');
      resize();
      setText('build-info', '版本 ' + BUILD);
      if (Game.degraded) toast('浏览器存储不可用，进度不会持久保存', 3000);
    } catch (e) {
      toast('初始化异常：' + ((e && e.message) || e), 3000);
    }
    let stepErrors = 0;
    E.createLoop(
      () => {
        if (Game.state === 'playing' && Game.world) {
          try {
            Game.world.update(E.Input);
            observeWorld(Game.world);
            if (Game.abyss.active) handleAbyssEvent();
            syncFireButton();
            // 教学期间由顶部教学条接管引导，避免与提示横幅重叠
            renderHint(Game.tutorial.active ? null : (Hints ? Hints.update(Game.world) : null));
            if (Game.tutorial.active && Tutorial) {
              const cur = Tutorial.update(Game.world, Game.tutorial.state, onTutorialStep);
              renderTutorialBar(cur, Game.tutorial.state);
            } else renderTutorialBar(null, null);
          } catch (e) {
            stepErrors++;
            if (stepErrors < 5) toast('本帧异常已跳过', 1200);
            else if (stepErrors === 5) { Game.state = 'paused'; showScreen('screen-pause'); toast('检测到异常，已暂停', 2400); }
          }
        } else { renderHint(null); renderTutorialBar(null, null); }
      },
      () => {
        sampleFps();
        try {
          if (Game.world && (Game.state === 'playing' || Game.state === 'paused' || Game.state === 'buff' ||
                             Game.state === 'clear' || Game.state === 'gameover')) {
            Render.drawWorld(ctx, Game.world,
              Game.abyss.active && Game.abyss.adapter ? Game.abyss.adapter :
                (Game.daily.active && Game.daily.adapter ? Game.daily.adapter : Game));
          } else {
            drawMenuBackdrop();
          }
        } catch (e) {
          // 渲染异常不中断主循环，但要给出可诊断提示（静默吞错会让画面定格）
          if (!Game.renderWarned) {
            Game.renderWarned = true;
            toast('绘制异常已恢复：' + ((e && e.message) || e), 3000);
            setTimeout(() => { Game.renderWarned = false; }, 5000);
          }
        }
      }
    ).start();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    // 关卡 JSON 异步就绪门禁：全部 12 个加载并校验完成后才允许开局
    if (global.LevelLoader) {
      global.LevelLoader.load().then((defs) => {
        Levels.push.apply(Levels, defs);
        Game.levelsReady = true;
        // 旧存档的检查点列可能超出新关卡宽度，直接丢弃避免继续冒险卡在旧几何上
        const cp = Game.save.checkpoint;
        const lv = Levels[Game.save.currentLevel];
        if (cp && lv && (cp.col >= lv.cols || cp.row >= lv.rows)) {
          Game.save.checkpoint = null;
          persist();
        }
        renderMenu();
        if (Game.state === 'levels') renderLevels();
      }).catch((e) => {
        toast('关卡数据加载失败：' + ((e && e.message) || e) + '，请联网刷新', 6000);
      });
    }
    // 局外成长内容异步就绪：失败只影响成长面板，不阻塞主流程
    if (Meta && Meta.enabled()) {
      Meta.loadContent().then(() => {
        Game.meta.ready = true;
        if (Game.state === 'growth') renderGrowth();
        if (Game.state === 'daily') renderDaily();
        renderMenu();
      }).catch((e) => {
        toast('成长内容加载失败：' + ((e && e.message) || e), 4000);
      });
    }
    // 房间模块库异步就绪；失败只影响各自模式，不阻塞主流程
    if (Daily && Daily.enabled()) {
      Daily.loadRooms().then((lib) => {
        Game.daily.rooms = lib;
        if (Game.state === 'daily') renderDaily();
      }).catch((e) => {
        toast('每日房间加载失败：' + ((e && e.message) || e), 4000);
      });
    }
    if (Abyss && Abyss.enabled()) {
      Abyss.loadRooms().then((lib) => {
        Game.abyss.rooms = lib;
        if (Game.state === 'abyss') renderAbyss();
      }).catch((e) => {
        toast('深渊房间加载失败：' + ((e && e.message) || e), 4000);
      });
    }
  }

  boot();
})(typeof window !== 'undefined' ? window : globalThis);
