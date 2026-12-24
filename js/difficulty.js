(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const FRAME_MS = P(T.FRAME_MS, 1000 / 60);
  const BASE_MS = P(T.coyoteBaseMs, 116.7);
  const STEP_MS = P(T.coyoteStepMs, 15);
  const MAX_MS = P(T.coyoteMaxMs, 160);
  const BASE_FRAMES = Math.max(1, Math.round(BASE_MS / FRAME_MS));
  const MAX_FRAMES = Math.max(BASE_FRAMES, Math.floor(MAX_MS / FRAME_MS));
  const THRESHOLD = Math.max(1, Math.floor(P(T.difficultyFailThreshold, 3)));
  const PER_STEP = P(T.difficultyPeriodStep, 0.10);
  const MAX_SCALE = P(T.difficultyPeriodMaxScale, 1.30);

  // 会话态：按关卡记录连败，绝不写存档、不出 UI、不进埋点
  let current = null;
  let fails = 0;
  const cleared = Object.create(null);

  function enabled() { return F.ADAPTIVE_DIFFICULTY !== false; }
  function isCleared() { return current != null && !!cleared[current]; }

  function snapshot() {
    const done = isCleared();
    const active = enabled() && current != null && !done;
    const steps = active ? Math.max(0, fails - THRESHOLD + 1) : 0;
    const coyoteMs = Math.min(MAX_MS, BASE_MS + STEP_MS * steps);
    return {
      levelId: current, fails, steps, active, cleared: done,
      coyoteMs,
      // 帧量化后仍不超过 160ms 上限
      coyoteFrames: Math.min(MAX_FRAMES, Math.max(BASE_FRAMES, Math.round(coyoteMs / FRAME_MS))),
      periodScale: Math.min(MAX_SCALE, 1 + PER_STEP * steps)
    };
  }

  // 换关即重置连败；同一关重开保留连败（含 Game Over 后继续）
  function setLevel(id) {
    const next = (typeof id === 'number' || typeof id === 'string') ? id : null;
    if (next !== current) { current = next; fails = 0; }
    return snapshot();
  }
  function onFail() {
    if (enabled() && current != null && !isCleared()) fails++;
    return snapshot();
  }
  // 首次通关后该关永久回到基础值，不再暗中放宽
  function onClear() {
    if (current != null) cleared[current] = true;
    fails = 0;
    return snapshot();
  }
  function markCleared(id) { if (id != null) cleared[id] = true; }
  function initFromSave(save) {
    const stars = save && save.stars, bits = save && save.starBits;
    for (let i = 0; i < 12; i++) {
      if ((stars && stars[i] > 0) || (bits && bits[i] && bits[i][0])) markCleared(i);
    }
    return snapshot();
  }
  function reset() {
    current = null; fails = 0;
    for (const k of Object.keys(cleared)) delete cleared[k];
    return snapshot();
  }

  global.Difficulty = {
    FRAME_MS, BASE_MS, STEP_MS, MAX_MS, BASE_FRAMES, MAX_FRAMES,
    THRESHOLD, PER_STEP, MAX_SCALE,
    enabled, snapshot, setLevel, onFail, onClear, markCleared, initFromSave, reset
  };
})(typeof window !== 'undefined' ? window : globalThis);
