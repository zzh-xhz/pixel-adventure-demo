(function (global) {
  'use strict';

  const E = global.Engine;
  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);
  const TILE = E.TILE;
  const MECHANICS = ['phase', 'throw', 'moving', 'combat'];
  const LENGTHS = ['short', 'mid'];
  const MAX_TRIES = P(T.bfsRegenTries, 8);

  function enabled() { return F.ROOM_BFS !== false; }

  // ===== 房间模块契约：标签全部来自 JSON，新增房间只需追加 JSON 条目 =====
  function validateTags(r) {
    if (!r || typeof r.id !== 'string') throw new Error('房间缺少 id');
    if (!Number.isInteger(r.cols) || r.cols < 1 || !Number.isInteger(r.rows) || r.rows < 1) {
      throw new Error(r.id + ' 尺寸非法');
    }
    if (!Number.isInteger(r.difficulty) || r.difficulty < 1 || r.difficulty > 5) {
      throw new Error(r.id + ' difficulty 必须是 1-5');
    }
    if (MECHANICS.indexOf(r.mechanic) < 0) throw new Error(r.id + ' mechanic 非法');
    if (LENGTHS.indexOf(r.length) < 0) throw new Error(r.id + ' length 非法');
    for (const k of ['entry', 'exit']) {
      if (!Number.isInteger(r[k]) || r[k] < 0 || r[k] >= r.rows) throw new Error(r.id + ' ' + k + ' 高度非法');
    }
    if (!Array.isArray(r.tiles) || r.tiles.length !== r.rows ||
        !Array.isArray(r.layers) || r.layers.length !== r.rows) throw new Error(r.id + ' 行数据错');
    for (let y = 0; y < r.rows; y++) {
      if (r.tiles[y].length !== r.cols || r.layers[y].length !== r.cols) throw new Error(r.id + ' 列数错');
    }
    for (const s of r.phaseSwap || []) {
      if (!Array.isArray(s) || s.length !== 4 || !Number.isInteger(s[0]) || !Number.isInteger(s[1])) {
        throw new Error(r.id + ' phaseSwap 非法');
      }
    }
    return r;
  }
  function validateLib(lib) {
    if (!lib || !Array.isArray(lib.rooms) || !lib.rooms.length) throw new Error('房间模块库为空');
    for (const r of lib.rooms) validateTags(r);
    return lib;
  }

  // ===== 真实跳跃参数模拟：与 Player.update 同参数，取「按住跳 + 二段跳」的位移上界 =====
  function jumpEnvelope() {
    const g = P(T.GRAVITY, 0.42);
    const hold = P(T.bfsJumpHoldGravityScale, 0.62);
    const v0 = P(T.bfsJumpTakeoffV, -7.15);
    const dj = P(T.bfsDoubleJumpV, -6.15);
    const maxFall = P(T.bfsMaxFall, 7.2);
    const speed = P(T.bfsRunSpeed, 3.45);
    const maxFrames = P(T.bfsMaxFrames, 120);
    let x = 0, y = 0, vy = v0, minY = 0, usedDouble = false;
    for (let f = 0; f < maxFrames; f++) {
      const grav = vy < 0 ? g * hold : g;
      vy = Math.min(maxFall, vy + grav);
      if (!usedDouble && vy >= 0) { vy = dj; usedDouble = true; }
      y += vy;
      x += speed;
      if (y < minY) minY = y;
      if (y >= 0 && vy > 0) break;
    }
    return {
      maxUpPx: -minY, maxDxPx: x,
      maxUpCols: Math.ceil(-minY / TILE),
      maxDxCols: Math.floor(x / TILE)
    };
  }

  function tileAt(def, c, r, realm) {
    if (r < 0 || r >= def.rows) return '.';
    if (c < 0 || c >= def.cols) return 'S';
    const swap = def.phaseTiles && def.phaseTiles[c + ',' + r];
    if (swap) return (realm === 'B' ? swap.B : swap.A) || '.';
    return def.grid[r][c] || '.';
  }
  function activeAt(def, c, r, realm) {
    const l = def.layerGrid && def.layerGrid[r] ? def.layerGrid[r][c] : 'both';
    return l === 'both' || l === realm;
  }
  function solidAt(def, c, r, realm) {
    return E.SOLID.has(tileAt(def, c, r, realm)) && activeAt(def, c, r, realm);
  }
  function hazardAt(def, c, r, realm) {
    return E.HAZARD.has(tileAt(def, c, r, realm)) && activeAt(def, c, r, realm);
  }
  function other(realm) { return realm === 'A' ? 'B' : 'A'; }
  function key(c, r, realm) { return c + ',' + r + ',' + realm; }

  // ===== 拼接后一次性 BFS：可站立格 (col,row,realm) 为节点，跳跃包络约束连边 =====
  // 生成器预留：敌人数量按 difficulty 预算，BFS 将巡逻敌人视作动态障碍做保守判定。
  // 本条只落字段与接口，实际房间模块尚未产出巡逻敌人，conservativeEnemyBoxes 返回空集。
  function enemyBudget(difficulty, pool) {
    const map = pool && pool.enemyBudgetByDifficulty;
    const d = Math.max(1, Math.min(5, Number(difficulty) || 1));
    return map && map[d] != null ? Number(map[d]) : Math.max(0, d - 1);
  }
  function conservativeEnemyBoxes(def, opts) {
    const pad = opts && opts.paddingPx != null ? Number(opts.paddingPx) : 16;
    const list = Array.isArray(def && def.patrolEnemies) ? def.patrolEnemies : [];
    return list.map((e) => ({
      x: e.x - pad, y: e.y - pad, w: e.w + pad * 2, h: e.h + pad * 2, layer: e.layer || 'both'
    }));
  }

  function reachable(def, env, opts) {
    env = env || jumpEnvelope();
    const enemyBoxes = F.ENEMY_HARD_SPEC !== false ? conservativeEnemyBoxes(def, opts) : [];
    const cols = def.cols, rows = def.rows;
    const buckets = { A: new Map(), B: new Map() };
    let nodeCount = 0;
    for (const realm of ['A', 'B']) {
      for (let c = 0; c < cols; c++) {
        const list = [];
        for (let r = 0; r < rows; r++) {
          if (solidAt(def, c, r, realm) || hazardAt(def, c, r, realm)) continue;
          if (!solidAt(def, c, r + 1, realm)) continue;
          list.push(r);
          nodeCount++;
        }
        if (list.length) buckets[realm].set(c, list);
      }
    }
    const spawn = def.spawn || { col: 2, row: 14 };
    const start = key(spawn.col, spawn.row, 'A');
    // 巡逻敌人按保守盒（含安全外扩）视为动态障碍：同界格一律不可落脚
    const blockedByEnemy = (c, r, realm) => enemyBoxes.some((b) =>
      (b.layer === 'both' || b.layer === realm) &&
      c >= Math.floor(b.x / TILE) && c <= Math.floor((b.x + b.w) / TILE) &&
      r >= Math.floor(b.y / TILE) && r <= Math.floor((b.y + b.h) / TILE));
    const isNode = (c, r, realm) => {
      const list = buckets[realm].get(c);
      return !!list && list.indexOf(r) >= 0 && !blockedByEnemy(c, r, realm);
    };
    if (!isNode(spawn.col, spawn.row, 'A')) {
      return { ok: false, reason: '出生点不可站立', visited: 0, nodes: nodeCount, envelope: env };
    }
    const goalCol = Math.max(0, cols - 3);   // 旗杆贴最后一列，右边界把玩家钳在判定窗口内
    const seen = new Set([start]);
    const queue = [[spawn.col, spawn.row, 'A']];
    let head = 0;
    const dxMax = Math.max(1, env.maxDxCols);
    const upMax = Math.max(1, env.maxUpCols);
    while (head < queue.length) {
      const [c, r, realm] = queue[head++];
      if (c >= goalCol) {
        return { ok: true, reason: '可达', visited: seen.size, nodes: nodeCount, envelope: env };
      }
      const push = (nc, nr, nrealm) => {
        if (nc < 0 || nc >= cols || !isNode(nc, nr, nrealm)) return;
        const k = key(nc, nr, nrealm);
        if (seen.has(k)) return;
        seen.add(k);
        queue.push([nc, nr, nrealm]);
      };
      // 水平行走
      push(c - 1, r, realm);
      push(c + 1, r, realm);
      // 跳跃/下落：只在跳跃包络覆盖的列窗口内寻找落脚点
      for (let dc = -dxMax; dc <= dxMax; dc++) {
        const nc = c + dc;
        if (nc < 0 || nc >= cols) continue;
        const list = buckets[realm].get(nc);
        if (!list) continue;
        for (const nr of list) {
          if (nr < r - upMax || nr > r + upMax) continue;
          push(nc, nr, realm);
        }
        // 切界：无冷却，但目标界必须同样可站立
        const otherList = buckets[other(realm)].get(nc);
        if (otherList) for (const nr of otherList) push(nc, nr, other(realm));
      }
      // 原地切界
      push(c, r, other(realm));
    }
    return { ok: false, reason: '终点不可达', visited: seen.size, nodes: nodeCount, envelope: env };
  }

  function verify(built) {
    if (!enabled()) return { ok: true, skipped: true, reason: '开关关闭' };
    if (!built || !built.def) throw new Error('缺少拼接结果');
    const env = jumpEnvelope();
    const res = reachable(built.def, env);
    return res;
  }

  // 失败时用确定性子种子换房间组合，不换日期/局种子，保住「同输入生成一致」
  function attemptSeed(seed, attempt) {
    // attempt 0 保持原种子，既有每日/深渊关卡哈希与标定结果不变
    return attempt === 0 ? (Number(seed) >>> 0) :
      ((Number(seed) ^ Math.imul(attempt + 1, 0x9E3779B1)) >>> 0);
  }

  global.RoomGen = {
    MECHANICS, LENGTHS, MAX_TRIES, enabled, validateTags, validateLib,
    jumpEnvelope, reachable, verify, attemptSeed, enemyBudget, conservativeEnemyBoxes,
    tileAt, activeAt, solidAt, hazardAt
  };
})(typeof window !== 'undefined' ? window : globalThis);
