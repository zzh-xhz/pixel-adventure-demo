// 怪物图鉴：集中维护每种敌人的「作用 / 处理方式 / 奖励」，供图鉴界面、首次遭遇提示、
// 死亡复盘与卡关建议共用同一份数据，避免提示与真实判定不一致。
(function (global) {
  'use strict';

  const LIST = [
    {
      id: 'walker', tile: 'E', name: '步行者', canStomp: true,
      role: '地面来回巡逻，正面碰到就掉命。',
      how: '从上方落下踩死（连踩会弹得更高）；能量弹、火球都能击杀。',
      reward: '踩踏 100 分起，连踩翻倍；投掷命中 200 分。',
      tag: '踩踏 / 投掷'
    },
    {
      id: 'turtle', tile: 'K', name: '铁壳龟', canStomp: true,
      role: '地面巡逻，硬壳护身，普通能量弹打不穿。',
      how: '踩一下让它缩壳，再踢/踩一下让龟壳滑行撞死沿途敌人；火球可以直接击杀。',
      reward: '滑行撞怪 200 分/只，龟壳还能撞伤 BOSS。',
      tag: '踩→踢 / 火球'
    },
    {
      id: 'spiky', tile: 'I', name: '尖刺兽', canStomp: false,
      role: '地面巡逻，浑身尖刺，不能踩。',
      how: '用火球、星力、牛牛大招「崩地」或龟壳滑行解决；能量弹会被尖刺弹开。',
      reward: '火球/大招 200–400 分。',
      tag: '火球 / 大招'
    },
    {
      id: 'ghost', tile: 'V', name: '游魂', canStomp: true,
      role: '上下浮动巡逻，轨迹难预判。',
      how: '看准下落时机可以踩；能量弹、火球同样有效。',
      reward: '踩踏 100 分起，连踩翻倍。',
      tag: '踩踏 / 投掷'
    },
    {
      id: 'snapper', tile: 'R', name: '噬地花', canStomp: false,
      role: '靠近时从地里钻出，扎人就掉命。',
      how: '不能踩：保持距离等它缩回，或用火球、星力、牛牛大招、龟壳解决。',
      reward: '火球命中 400 分。',
      tag: '火球 / 保持距离'
    },
    {
      id: 'cannon', tile: 'A', name: '守门炮', canStomp: false,
      role: '原地不动，定时朝你发射子弹。',
      how: '不能踩：火球可以直接击杀，也能把它的子弹打掉；或者跳过绕开。',
      reward: '火球击杀 400 分。',
      tag: '火球 / 绕过'
    },
    {
      id: 'boss', tile: 'L', name: '守关 BOSS', canStomp: false,
      role: '关卡守卫，3 点血，破绽只在指定界。',
      how: '切界到破绽界后，用火球、星力、龟壳或踩头命中 3 次。',
      reward: '每次命中 500 分，击败后开启终点。',
      tag: '切界 + 命中'
    }
  ];

  const BY_ID = {};
  for (const e of LIST) BY_ID[e.id] = e;

  function get(id) { return BY_ID[id] || null; }
  function byTile(tile) {
    for (const e of LIST) if (e.tile === tile) return e;
    return null;
  }
  function all() { return LIST; }

  // 首次遭遇 / 卡关提示统一用这个标题：一句话说清能不能踩
  function hintTitle(e) {
    if (!e) return '';
    return '新怪 · ' + e.name + '（' + (e.canStomp ? '可踩' : '不能踩') + '）';
  }
  function hintText(e) {
    if (!e) return '';
    return e.how;
  }

  global.Bestiary = { LIST, get, byTile, all, hintTitle, hintText };
})(typeof window !== 'undefined' ? window : globalThis);
