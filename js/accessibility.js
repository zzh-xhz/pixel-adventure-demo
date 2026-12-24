(function (global) {
  'use strict';

  const C = global.Config || {};
  const F = C.FEATURES || {};
  const T = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const SCALES = Array.isArray(T.fontScales) ? T.fontScales : [0.9, 1, 1.15, 1.3];
  const FLASH_ALPHA = P(T.reduceFlashAlphaScale, 0.25);
  const FLASH_SHAKE = P(T.reduceFlashShakeScale, 0.3);
  const CB_ALPHA = P(T.colorBlindAlpha, 0.9);

  function enabled() { return F.ACCESSIBILITY !== false; }
  function fxToggleEnabled() { return F.FX_DEGRADE_TOGGLE !== false; }

  // 唯一读取点：所有表现分支都从这里拿开关，避免散落魔法判断
  function get(save) {
    const s = (save && save.settings) || {};
    const on = enabled();
    return {
      reduceFlash: on && s.reduceFlash === true,
      colorBlind: on && s.colorBlind === true,
      fontScale: on && SCALES.indexOf(Number(s.fontScale)) >= 0 ? Number(s.fontScale) : 1,
      haptic: s.haptic !== false,
      lowFx: on && fxToggleEnabled() && s.lowFx === true
    };
  }
  // 手动降级开关与自动 fps 降级合并为同一个 lowFx 开关
  function fxLow(save, perf) {
    return !!(get(save).lowFx || (F.PERF_DEGRADE !== false && perf && perf.low));
  }
  function flashAlpha(opt) { return opt.reduceFlash ? FLASH_ALPHA : 1; }
  function shakeScale(opt) { return opt.reduceFlash ? FLASH_SHAKE : 1; }
  function markAlpha(opt) { return opt.colorBlind ? CB_ALPHA : 0.55; }

  function applyCss(save, stage) {
    if (!stage || !stage.style || typeof stage.style.setProperty !== 'function') return 1;
    const scale = get(save).fontScale;
    stage.style.setProperty('--ui-font-scale', scale);
    return scale;
  }

  global.Accessibility = {
    SCALES, FLASH_ALPHA, FLASH_SHAKE, CB_ALPHA,
    enabled, fxToggleEnabled, get, fxLow, flashAlpha, shakeScale, markAlpha, applyCss
  };
})(typeof window !== 'undefined' ? window : globalThis);
