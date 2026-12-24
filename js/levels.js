(function (global) {
  'use strict';

  // 关卡数据已全部外置到 levels/level-01..12.json。
  // 这里只保留运行时容器：js/level-loader.js 加载完成后 push 进同一数组引用，
  // main.js 持有的 Levels 引用因此始终有效，且代码中不再有任何硬编码砖块坐标。
  global.Levels = global.Levels || [];
})(typeof window !== 'undefined' ? window : globalThis);
