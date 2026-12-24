(function (global) {
  'use strict';

  const E = global.Engine;
  const Save = global.Save;
  const Audio = global.GameAudio;
  const Render = global.Render;
  const Levels = global.Levels;
  const Entities = global.Entities;

  const $ = (id) => document.getElementById(id);
  const ctx = $('game').getContext('2d');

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
    menuFrame: 0
  };
  global.Game = Game;

  Audio.setSettings(Game.save.settings);

  function toast(msg, ms) {
    const el = $('toast');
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
    if (id) $(id).classList.remove('hidden');
    const playing = Game.state === 'playing';
    $('touch-controls').classList.toggle('hidden', !playing);
    $('pause-btn').classList.toggle('hidden', !playing);
    syncFireButton();
  }

  function syncFireButton() {
    const btn = $('btn-fire') || document.querySelector('.tbtn.fire');
    if (!btn) return;
    const playing = Game.state === 'playing';
    btn.classList.toggle('hidden', !playing);
    if (!playing) return;
    const label = Game.world && Game.world.player.fire ? '火' : '扔';
    if (btn.textContent !== label) btn.textContent = label;
  }

  function resize() {
    const app = $('app');
    // 竖屏时 #app 经 CSS 旋转，getBoundingClientRect 返回旋转后的外接框，
    // 必须用未旋转的布局尺寸 offsetWidth/offsetHeight 计算画布缩放
    const scale = Math.min(app.offsetWidth / E.WIDTH, app.offsetHeight / E.HEIGHT);
    const stage = $('stage');
    stage.style.width = Math.floor(E.WIDTH * scale) + 'px';
    stage.style.height = Math.floor(E.HEIGHT * scale) + 'px';
    stage.style.setProperty('--btn-opacity', Game.save.settings.opacity);
    // 按键尺寸按舞台缩放，避免在手机上过大遮挡画面
    const bs = Game.save.settings.btnScale || 1;
    const px = (n) => Math.max(18, Math.round(n * scale * bs)) + 'px';
    stage.style.setProperty('--btn-dir', px(26));
    stage.style.setProperty('--btn-jump', px(32));
    stage.style.setProperty('--btn-small', px(23));
    stage.style.setProperty('--btn-gap', px(7));
    stage.style.setProperty('--btn-font', px(10));
    stage.style.setProperty('--btn-pad', px(9));
  }

  function tryLockLandscape() {
    const so = global.screen && global.screen.orientation;
    if (so && typeof so.lock === 'function') {
      try { Promise.resolve(so.lock('landscape')).catch(() => {}); } catch (e) {}
    }
  }

  function renderMenu() {
    const picker = $('char-picker');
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
    $('menu-save-info').textContent =
      '存档进度：' + lv.world + ' ' + lv.name +
      (Game.save.checkpoint ? '（检查点）' : '') +
      ' · ★ ' + totalStars + '/' + (Levels.length * 3);
    $('menu-total-info').textContent =
      '累计金币 ' + (Game.save.totalCoins || 0) +
      ' · 累计得分 ' + (Game.save.totalScore || 0) +
      ' · 最高连踩 x' + (Game.save.bestCombo || 0) +
      ' · 再收 ' + toNextLife + ' 枚金币 +1 命';
  }

  function renderLevels() {
    const grid = $('level-grid');
    grid.innerHTML = '';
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
      cell.appendChild(num);
      cell.appendChild(nm);
      cell.appendChild(st);
      cell.addEventListener('click', () => startLevel(i, null));
      grid.appendChild(cell);
    });
  }

  function renderSettings() {
    const list = $('settings-list');
    list.innerHTML = '';
    const s = Game.save.settings;
    const items = [
      { key: 'sfx', label: '音效', on: s.sfx },
      { key: 'bgm', label: '背景音乐', on: s.bgm },
      { key: 'haptic', label: '震动反馈', on: s.haptic }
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
          const lv = Levels[Game.levelIndex];
          Audio.startBgm(lv.boss ? 'boss' : (lv.theme === 'water' ? 'water' : lv.theme));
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
  }

  function startLevel(index, checkpoint) {
    const idx = E.clamp(index, 0, Levels.length - 1);
    Game.levelIndex = idx;
    Game.attemptDeaths = 0;
    Game.save.currentLevel = idx;
    Game.save.checkpoint = checkpoint || null;
    persist();
    Game.world = new Entities.World(Levels[idx], Game, checkpoint);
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
    Game.state = 'paused';
    E.Input.releaseAll();
    Audio.stopBgm();
    showScreen('screen-pause');
  }

  function resumeGame() {
    if (Game.state !== 'paused') return;
    Game.state = 'playing';
    showScreen(null);
    Audio.ensure();
    const lv = Levels[Game.levelIndex];
    Audio.startBgm(lv.boss ? 'boss' : (lv.theme === 'water' ? 'water' : lv.theme));
  }

  function onCheckpoint(col, row) {
    Game.save.checkpoint = { col, row };
    Game.save.currentLevel = Game.levelIndex;
    persist();
    toast('已到达检查点，自动存档');
  }

  function onPlayerDead() {
    Game.attemptDeaths++;
    Game.save.lives = Math.max(0, Game.save.lives - 1);
    persist();
    if (Game.save.lives <= 0) {
      Game.state = 'gameover';
      Audio.stopBgm();
      $('gameover-info').textContent = '本次收集 ' + (Game.world ? Game.world.coinsCollected : 0) + ' 枚金币，再试一次吧！';
      showScreen('screen-gameover');
    } else {
      const cp = Game.save.checkpoint;
      const keepCheckpoint = !!cp;
      startLevel(Game.levelIndex, keepCheckpoint ? cp : null);
    }
  }

  function onLevelClear(world) {
    Audio.stopBgm();
    Audio.play('clear');
    const idx = Game.levelIndex;
    const coinTarget = Math.max(8, Math.floor(world.def.time / 30));
    const s1 = 1;
    const s2 = world.coinsCollected >= coinTarget ? 1 : 0;
    const s3 = world.timeLeft >= (world.def.time * 60) / 2 ? 1 : 0;
    const stars = s1 + s2 + s3;
    Game.save.stars[idx] = Math.max(Game.save.stars[idx], stars);
    const elapsed = Math.round((world.def.time * 60 - world.timeLeft) / 10) / 10;
    const prev = Game.save.bestTimes[idx];
    Game.save.bestTimes[idx] = prev == null ? elapsed : Math.min(prev, elapsed);
    Game.save.coins = Math.min(999999, Game.save.coins + world.coinsCollected);
    Game.save.totalCoins = Math.min(9999999, (Game.save.totalCoins || 0) + world.coinsCollected);
    Game.save.totalScore = Math.min(99999999, (Game.save.totalScore || 0) + world.score);
    Game.save.bestCombo = Math.max(Game.save.bestCombo || 0, world.maxCombo || 0);
    Game.save.unlockedLevel = Math.max(Game.save.unlockedLevel, Math.min(Levels.length - 1, idx + 1));
    Game.save.currentLevel = Math.min(Levels.length - 1, idx + 1);
    Game.save.checkpoint = null;
    persist();

    $('clear-title').textContent = idx === Levels.length - 1 ? '全部通关！' : '第 ' + world.def.world + ' 关 过关！';
    $('clear-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    $('clear-stats').textContent =
      '本关金币：' + world.coinsCollected + ' / ' + coinTarget + '（' + (s2 ? '达成' : '未达成') + '）\n' +
      '用时：' + elapsed + 's（半程内 ' + (s3 ? '达成' : '未达成') + '）\n' +
      '本关得分：' + world.score + ' · 最高连踩 x' + (world.maxCombo || 0) + '\n' +
      '累计金币 ' + (Game.save.totalCoins || 0) + ' · 累计得分 ' + (Game.save.totalScore || 0) +
      ' · 再收 ' + (100 - ((Game.save.totalCoins || 0) % 100)) + ' 枚 +1 命';
    $('btn-next').classList.toggle('hidden', idx >= Levels.length - 1);
    Game.state = 'clear';
    showScreen('screen-clear');
  }

  function onBossDefeated() {
    toast('铁甲大王已被击败！快去终点旗杆', 2600);
    Audio.startBgm('castle');
  }

  function onMilestone(pct) {
    toast('已推进 ' + pct + '% · +200 分', 1100);
  }

  function onReward(total) {
    toast('累计 ' + total + ' 枚金币！奖励 +1 条命', 2200);
  }

  Game.onMilestone = onMilestone;
  Game.onReward = onReward;
  Game.onCheckpoint = onCheckpoint;
  Game.onPlayerDead = onPlayerDead;
  Game.onLevelClear = onLevelClear;
  Game.onBossDefeated = onBossDefeated;
  Game.persist = persist;

  function wireUI() {
    $('btn-continue').addEventListener('click', () => startLevel(Game.save.currentLevel, Game.save.checkpoint));
    $('btn-new').addEventListener('click', () => {
      const keep = { selectedCharacter: Game.save.selectedCharacter, settings: Game.save.settings };
      Game.save = Object.assign(Save.defaults(), keep);
      persist();
      startLevel(0, null);
    });
    $('btn-levels').addEventListener('click', () => { Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    $('btn-levels-back').addEventListener('click', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });
    $('btn-settings').addEventListener('click', () => { Game.prevState = 'menu'; Game.state = 'settings'; renderSettings(); showScreen('screen-settings'); });
    $('btn-pause-settings').addEventListener('click', () => { Game.prevState = 'paused'; Game.state = 'settings'; renderSettings(); showScreen('screen-settings'); });
    $('btn-settings-back').addEventListener('click', () => {
      Game.state = Game.prevState;
      showScreen(Game.state === 'paused' ? 'screen-pause' : 'screen-menu');
      if (Game.state === 'menu') renderMenu();
    });
    $('btn-export').addEventListener('click', () => {
      const code = Save.exportCode(Game.save);
      if (global.prompt) global.prompt('复制下方存档码，可在另一台设备导入：', code);
      else toast('当前环境不支持弹窗导出');
    });
    $('btn-import').addEventListener('click', () => {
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

    $('pause-btn').addEventListener('click', pauseGame);
    $('btn-resume').addEventListener('click', resumeGame);
    $('btn-restart').addEventListener('click', () => startLevel(Game.levelIndex, null));
    $('btn-pause-levels').addEventListener('click', () => { Audio.stopBgm(); Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    $('btn-pause-menu').addEventListener('click', () => { Audio.stopBgm(); Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });

    $('btn-next').addEventListener('click', () => startLevel(Math.min(Levels.length - 1, Game.levelIndex + 1), null));
    $('btn-clear-retry').addEventListener('click', () => startLevel(Game.levelIndex, null));
    $('btn-clear-levels').addEventListener('click', () => { Game.state = 'levels'; renderLevels(); showScreen('screen-levels'); });
    $('btn-clear-menu').addEventListener('click', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });

    $('btn-gameover-continue').addEventListener('click', () => {
      Game.save.lives = 3;
      persist();
      startLevel(Game.save.currentLevel, Game.save.checkpoint);
    });
    $('btn-gameover-menu').addEventListener('click', () => { Game.state = 'menu'; renderMenu(); showScreen('screen-menu'); });
    $('btn-rotate-dismiss').addEventListener('click', () => { Game.rotateDismissed = true; resize(); });

    global.addEventListener('resize', resize);
    global.addEventListener('orientationchange', () => setTimeout(resize, 120));
    global.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (Game.state === 'playing') pauseGame();
        else if (Game.state === 'paused') resumeGame();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        E.Input.releaseAll();
        if (Game.state === 'playing') persist();
      }
    });
    global.addEventListener('pagehide', () => { if (Game.state === 'playing') persist(); });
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
    E.Input.bind();
    wireUI();
    renderMenu();
    showScreen('screen-menu');
    resize();
    if (Game.degraded) toast('浏览器存储不可用，进度不会持久保存', 3000);
    E.createLoop(
      () => {
        if (Game.state === 'playing' && Game.world) {
          Game.world.update(E.Input);
          syncFireButton();
        }
      },
      () => {
        if (Game.world && (Game.state === 'playing' || Game.state === 'paused' || Game.state === 'clear' || Game.state === 'gameover')) {
          Render.drawWorld(ctx, Game.world, Game);
        } else {
          drawMenuBackdrop();
        }
      }
    ).start();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  boot();
})(typeof window !== 'undefined' ? window : globalThis);
