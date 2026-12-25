(function (global) {
  'use strict';

  const TILE = 16;
  const WIDTH = 480;
  const HEIGHT = 272;
  const SOLID = new Set(['#', 'S', 'B', '?', 'm', 'f', 's', '1', 'U', 'O', 'T', 't', 'P', 'p', 'X', '>', '<', 'D']);
  const BUMPABLE = new Set(['B', '?', 'm', 'f', 's', '1', 'O']);
  const HAZARD = new Set(['~', '!']);

  function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // 通用对象池：粒子/飘字复用同一批对象，避免每帧产生垃圾
  class Pool {
    constructor(factory, reset, limit) {
      this.factory = factory;
      this.reset = reset;
      this.limit = limit || 512;
      this.free = [];
      this.made = 0;
    }
    get() {
      const o = this.free.pop();
      if (o) return o;
      this.made++;
      return this.factory();
    }
    release(o) {
      if (!o) return;
      if (this.reset) this.reset(o);
      if (this.free.length < this.limit) this.free.push(o);
    }
  }

  // 单张地图 + 每格 layer 归属：'A' / 'B' / 'both'
  // phaseTiles 允许同一几何位在 A/B 界是不同瓦片（如尖刺变平台）
  class TileMap {
    constructor(cols, rows, grid, meta) {
      this.cols = cols;
      this.rows = rows;
      this.grid = grid;
      this.layerGrid = (meta && meta.layerGrid) || null;
      this.phaseTiles = (meta && meta.phaseTiles) || null;
      // 数字索引：get() 在碰撞与渲染里每帧被调用上千次，避免每次 c+','+r 字符串拼接
      this._phaseIdx = null;
      this.rebuildPhaseIndex();
      this.realm = 'A';
    }
    // phaseTiles 被外部整体替换（如深渊快照恢复）后必须重建索引
    rebuildPhaseIndex() {
      if (!this.phaseTiles) { this._phaseIdx = null; return; }
      const idx = [];
      for (const k of Object.keys(this.phaseTiles)) {
        const comma = k.indexOf(',');
        if (comma < 0) continue;
        const c = Number(k.slice(0, comma)), r = Number(k.slice(comma + 1));
        if (!Number.isInteger(c) || !Number.isInteger(r) || r < 0 || r >= this.rows || c < 0 || c >= this.cols) continue;
        if (!idx[r]) idx[r] = [];
        idx[r][c] = this.phaseTiles[k];
      }
      this._phaseIdx = idx;
    }
    setRealm(r) { this.realm = r === 'B' ? 'B' : 'A'; }
    layerAt(c, r) {
      if (!this.layerGrid || !this.layerGrid[r]) return 'both';
      return this.layerGrid[r][c] || 'both';
    }
    active(c, r) {
      const l = this.layerAt(c, r);
      return l === 'both' || l === this.realm;
    }
    inactive(c, r) {
      const l = this.layerAt(c, r);
      return l !== 'both' && l !== this.realm;
    }
    get(c, r) {
      if (r < 0 || r >= this.rows) return '.';
      if (c < 0 || c >= this.cols) return 'S';
      const row = this._phaseIdx && this._phaseIdx[r];
      const swap = row && row[c];
      if (swap) return (this.realm === 'B' ? swap.B : swap.A) || '.';
      return this.grid[r][c] || '.';
    }
    set(c, r, v) {
      if (r >= 0 && r < this.rows && c >= 0 && c < this.cols) {
        this.grid[r][c] = v;
        if (this.phaseTiles && this.phaseTiles[c + ',' + r]) delete this.phaseTiles[c + ',' + r];
        if (this._phaseIdx && this._phaseIdx[r]) this._phaseIdx[r][c] = null;
      }
    }
    isSolid(c, r) { return SOLID.has(this.get(c, r)) && this.active(c, r); }
    isHazard(c, r) { return HAZARD.has(this.get(c, r)) && this.active(c, r); }
    // 遍历全部格子（实体反解与渲染都需要看到非激活层）
    forEachTile(fn) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) fn(this.get(c, r), c, r);
      }
    }
  }

  // 分轴 AABB 瓦片碰撞；回调 onHead(tile,c,r) 可返回 true 表示已处理撞击
  function moveAndCollide(e, map, cb) {
    cb = cb || {};
    e.onGround = false;
    e.hitWall = 0;
    e.hitCeiling = false;

    // X 轴
    e.x += e.vx;
    let c0 = Math.floor(e.x / TILE);
    let c1 = Math.floor((e.x + e.w - 0.001) / TILE);
    let r0 = Math.floor(e.y / TILE);
    let r1 = Math.floor((e.y + e.h - 0.001) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!map.isSolid(c, r)) continue;
        if (e.vx > 0) { e.x = c * TILE - e.w; e.hitWall = 1; }
        else if (e.vx < 0) { e.x = (c + 1) * TILE; e.hitWall = -1; }
        e.vx = 0;
        if (cb.onWall) cb.onWall(map.get(c, r), c, r);
      }
    }

    // Y 轴
    e.y += e.vy;
    c0 = Math.floor(e.x / TILE);
    c1 = Math.floor((e.x + e.w - 0.001) / TILE);
    r0 = Math.floor(e.y / TILE);
    r1 = Math.floor((e.y + e.h - 0.001) / TILE);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!map.isSolid(c, r)) continue;
        const tile = map.get(c, r);
        if (e.vy > 0) {
          e.y = r * TILE - e.h;
          e.onGround = true;
          e.vy = 0;
          if (cb.onLand) cb.onLand(tile, c, r);
          if (e.vy !== 0) break; // 回调（如弹簧）覆盖了纵向速度
        } else if (e.vy < 0) {
          e.y = (r + 1) * TILE;
          e.hitCeiling = true;
          e.vy = 0;
          if (cb.onHead) cb.onHead(tile, c, r);
          if (e.vy !== 0) break;
        }
      }
    }
  }

  const Input = {
    state: { left: false, right: false, jump: false, run: false, fire: false, phase: false, ult: false },
    prev: { left: false, right: false, jump: false, fire: false, phase: false, ult: false },
    touchCounts: { left: 0, right: 0, jump: 0, fire: 0, phase: 0, ult: 0 },
    keyboard: { left: false, right: false, jump: false, fire: false, phase: false, ult: false },
    pointerMap: new Map(),
    bound: false,

    down(key) { return !!this.state[key]; },
    pressed(key) { return !!this.state[key] && !this.prev[key]; },
    endFrame() {
      this.prev.left = this.state.left;
      this.prev.right = this.state.right;
      this.prev.jump = this.state.jump;
      this.prev.fire = this.state.fire;
      this.prev.phase = this.state.phase;
      this.prev.ult = this.state.ult;
    },
    releaseAll() {
      this.touchCounts = { left: 0, right: 0, jump: 0, fire: 0, phase: 0, ult: 0 };
      this.keyboard = { left: false, right: false, jump: false, fire: false, phase: false, ult: false };
      this.pointerMap.clear();
      this.sync();
      this.prev = { left: false, right: false, jump: false, fire: false, phase: false, ult: false };
      if (global.document) {
        document.querySelectorAll('.tbtn.pressed').forEach((b) => b.classList.remove('pressed'));
      }
    },
    sync() {
      for (const k of ['left', 'right', 'jump', 'fire', 'phase', 'ult']) {
        this.state[k] = this.keyboard[k] || this.touchCounts[k] > 0;
      }
    },
    bind() {
      if (this.bound || !global.document) return;
      this.bound = true;
      const KEYMAP = {
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
        Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', KeyZ: 'jump', KeyK: 'jump',
        KeyF: 'fire', KeyQ: 'fire',
        KeyC: 'phase', KeyV: 'phase',
        KeyR: 'ult', KeyE: 'ult'
      };
      global.addEventListener('keydown', (e) => {
        const k = KEYMAP[e.code];
        if (k) {
          e.preventDefault();
          this.keyboard[k] = true;
          this.sync();
        }
      }, { passive: false });
      global.addEventListener('keyup', (e) => {
        const k = KEYMAP[e.code];
        if (k) {
          this.keyboard[k] = false;
          this.sync();
        }
      });
      global.addEventListener('blur', () => this.releaseAll());

      document.querySelectorAll('.tbtn[data-key]').forEach((btn) => {
        const key = btn.getAttribute('data-key');
        const press = (e) => {
          e.preventDefault();
          if (this.pointerMap.has(e.pointerId)) return;
          try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          this.pointerMap.set(e.pointerId, key);
          this.touchCounts[key]++;
          btn.classList.add('pressed');
          this.sync();
        };
        const release = (e) => {
          const k = this.pointerMap.get(e.pointerId);
          if (!k) return;
          this.pointerMap.delete(e.pointerId);
          this.touchCounts[k] = Math.max(0, this.touchCounts[k] - 1);
          if (this.touchCounts[k] === 0) btn.classList.remove('pressed');
          this.sync();
        };
        btn.addEventListener('pointerdown', press, { passive: false });
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
      });
    }
  };

  function createLoop(step, render, fps) {
    const dt = 1000 / (fps || 60);
    let last = 0;
    let acc = 0;
    let raf = 0;
    function frame(now) {
      if (!last) last = now;
      acc += Math.min(now - last, 100);
      last = now;
      let steps = 0;
      while (acc >= dt && steps < 5) {
        step();
        Input.endFrame();
        acc -= dt;
        steps++;
      }
      if (steps === 5) acc = 0;
      render();
      raf = global.requestAnimationFrame(frame);
    }
    return {
      start() { if (!raf) { last = 0; acc = 0; raf = global.requestAnimationFrame(frame); } },
      stop() { if (raf) { global.cancelAnimationFrame(raf); raf = 0; } }
    };
  }

  global.Engine = {
    TILE, WIDTH, HEIGHT, SOLID, BUMPABLE, HAZARD,
    clamp, lerp, aabb, Pool, TileMap, moveAndCollide, Input, createLoop
  };
})(typeof window !== 'undefined' ? window : globalThis);
