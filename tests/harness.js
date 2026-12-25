// 无浏览器回归测试基建：Node vm + DOM/Canvas/音频桩
// 目的：在没有浏览器二进制的环境里跑真实主循环、渲染与关卡加载，任何非法绘制参数当场报错
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const FRAME_MS = 1000 / 60;

// 严格 Canvas 2D 桩：所有数值参数必须是有限数，arc 半径必须非负且有限。
// 历史上「二段跳卡死」就是 arc 负半径抛 IndexSizeError；这里把同类问题提前暴露。
const NUMERIC_PROPS = new Set(['globalAlpha', 'lineWidth', 'shadowBlur', 'shadowOffsetX',
  'shadowOffsetY', 'miterLimit', 'lineDashOffset']);

function createCtx(errors, label) {
  const state = {
    globalAlpha: 1, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000',
    font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic',
    globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
    filter: 'none', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    miterLimit: 10, lineDashOffset: 0
  };
  const unknown = new Set();
  const stack = [];

  function checkNums(fn, args, skip) {
    for (let i = skip || 0; i < args.length; i++) {
      const v = args[i];
      // 严格口径：绘制坐标/尺寸必须是有限数字，undefined 与 NaN 一样会静默毁掉画面
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        errors.push(label + '.' + fn + ' 第 ' + (i + 1) + ' 个参数不是有限数：' + String(v));
      }
    }
  }

  const methods = {
    save() { stack.push(Object.assign({}, state)); },
    restore() { const s = stack.pop(); if (s) Object.assign(state, s); },
    translate(...a) { checkNums('translate', a); },
    scale(...a) { checkNums('scale', a); },
    rotate(...a) { checkNums('rotate', a); },
    beginPath() {}, closePath() {},
    moveTo(...a) { checkNums('moveTo', a); },
    lineTo(...a) { checkNums('lineTo', a); },
    rect(...a) { checkNums('rect', a); },
    arc(x, y, r, start, end) {
      checkNums('arc', [x, y, r, start, end]);
      if (typeof r === 'number' && r < 0) errors.push(label + '.arc 半径为负数：' + r);
    },
    ellipse(x, y, rx, ry) {
      checkNums('ellipse', [x, y, rx, ry]);
      if (rx < 0 || ry < 0) errors.push(label + '.ellipse 半径为负数：' + rx + '/' + ry);
    },
    fill() {}, stroke() {},
    fillRect(...a) { checkNums('fillRect', a); },
    strokeRect(...a) { checkNums('strokeRect', a); },
    clearRect(...a) { checkNums('clearRect', a); },
    fillText(text, x, y) {
      if (typeof text !== 'string' && typeof text !== 'number') errors.push(label + '.fillText 文本非法');
      checkNums('fillText', [x, y], 0);
    },
    drawImage(img, ...a) {
      if (!img) errors.push(label + '.drawImage 图像为空');
      checkNums('drawImage', a);
    },
    createLinearGradient(...a) { checkNums('createLinearGradient', a); return gradient(); },
    createRadialGradient(...a) { checkNums('createRadialGradient', a); return gradient(); },
    measureText(t) { return { width: String(t).length * 6 }; },
    setLineDash(a) { if (!Array.isArray(a)) errors.push(label + '.setLineDash 参数非数组'); },
    getLineDash() { return []; },
    setTransform(...a) { checkNums('setTransform', a); }
  };

  function gradient() {
    return { addColorStop(offset) { checkNums('addColorStop', [offset]); } };
  }

  const target = { canvas: null, __label: label };
  Object.assign(target, methods);

  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k in state) return state[k];
      if (typeof k === 'symbol') return undefined;
      // 未实现的绘制 API 不应打断测试：返回 noop，但记录下来便于补桩
      if (!unknown.has(k)) { unknown.add(k); errors.push(label + ' 未实现的绘制 API：' + String(k)); }
      return function () {};
    },
    set(t, k, v) {
      if (k === 'canvas') return true;
      if (NUMERIC_PROPS.has(k)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) {
          errors.push(label + '.' + String(k) + ' 被赋非有限数：' + v);
        }
      }
      state[k] = v;
      return true;
    }
  });
}

// ---------- DOM 桩 ----------
function makeClassList(el) {
  const set = new Set();
  const sync = () => { el._className = Array.from(set).join(' '); };
  return {
    add(...c) { c.forEach((x) => x && set.add(x)); sync(); },
    remove(...c) { c.forEach((x) => set.delete(x)); sync(); },
    toggle(c, force) {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      sync();
      return on;
    },
    contains(c) { return set.has(c); },
    get value() { return Array.from(set).join(' '); },
    _init(cls) {
      String(cls || '').split(/\s+/).filter(Boolean).forEach((c) => set.add(c));
      sync();
    }
  };
}

function makeElement(tag, attrs) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: (attrs && attrs.id) || '',
    children: [],
    listeners: {},
    attributes: Object.assign({}, attrs),
    textHistory: [],
    _text: '',
    disabled: false,
    offsetWidth: 1280,
    offsetHeight: 720,
    width: 480,
    height: 272,
    dataset: {},
    _className: ''
  };
  el.classList = makeClassList(el);
  el.classList._init(attrs && attrs.class);
  Object.defineProperty(el, 'className', {
    get() { return el.classList.value; },
    set(v) { el.classList._init(''); el.classList.add(...String(v || '').split(/\s+/).filter(Boolean)); }
  });
  Object.defineProperty(el, 'textContent', {
    configurable: true,
    get() { return el._text; },
    set(v) { el._text = String(v); el.textHistory.push(el._text); }
  });
  Object.defineProperty(el, 'innerHTML', {
    get() { return ''; },
    set(v) { el._text = String(v || ''); el.children.length = 0; }
  });
  el.style = {
    _props: {},
    setProperty(k, v) { this._props[k] = String(v); },
    getPropertyValue(k) { return this._props[k] || ''; },
    removeProperty(k) { delete this._props[k]; }
  };
  el.getAttribute = (k) => (k in el.attributes ? String(el.attributes[k]) : null);
  el.setAttribute = (k, v) => { el.attributes[k] = String(v); if (k === 'id') el.id = String(v); };
  el.removeAttribute = (k) => { delete el.attributes[k]; };
  el.appendChild = (child) => { el.children.push(child); return child; };
  el.removeChild = (child) => {
    const i = el.children.indexOf(child);
    if (i >= 0) el.children.splice(i, 1);
    return child;
  };
  el.addEventListener = (type, fn) => {
    (el.listeners[type] = el.listeners[type] || []).push(fn);
  };
  el.removeEventListener = (type, fn) => {
    const list = el.listeners[type] || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  };
  el.dispatch = (type, ev) => {
    const list = (el.listeners[type] || []).slice();
    const event = Object.assign({ type, target: el, preventDefault() {} }, ev || {});
    list.forEach((fn) => fn(event));
    return list.length;
  };
  el.click = () => el.dispatch('click');
  el.getBoundingClientRect = () => ({ width: el.offsetWidth, height: el.offsetHeight, left: 0, top: 0 });
  el.setPointerCapture = () => {};
  el.releasePointerCapture = () => {};
  el.focus = () => {};
  if (el.tagName === 'CANVAS') {
    el._ctx = null;
    el.getContext = () => el._ctx;
  }
  return el;
}

// 从 index.html 提取元素（扁平注册，够用于 id/class/data-key 查询）
function parseHtmlElements(html) {
  const list = [];
  const re = /<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[1];
    if (tag === '!doctype' || tag[0] === '!') continue;
    const attrs = {};
    const ar = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let a;
    while ((a = ar.exec(m[2]))) {
      attrs[a[1]] = a[3] != null ? a[3] : (a[4] != null ? a[4] : (a[5] != null ? a[5] : ''));
    }
    if (attrs.class && /^(meta|link|title|script)$/i.test(tag)) continue;
    list.push({ tag, attrs });
  }
  return list;
}

function matchSimple(el, selector) {
  const s = selector.trim();
  if (!s) return false;
  if (s.startsWith('#')) return el.id === s.slice(1);
  const cls = s.match(/\.([\w-]+)/g) || [];
  const attr = s.match(/\[([\w-]+)(?:="([^"]*)")?\]/);
  const tag = s.match(/^([a-zA-Z][\w-]*)/);
  if (tag && el.tagName !== tag[1].toUpperCase()) return false;
  for (const c of cls) if (!el.classList.contains(c.slice(1))) return false;
  if (attr) {
    const v = el.getAttribute(attr[1]);
    if (v == null) return false;
    if (attr[2] != null && v !== attr[2]) return false;
  }
  return true;
}

function createHarness(opts) {
  opts = opts || {};
  const errors = [];
  const toasts = [];
  const timers = new Set();
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  const byId = new Map();
  const all = [];
  const body = makeElement('body', {});

  for (const { tag, attrs } of parseHtmlElements(html)) {
    if (tag === 'html' || tag === 'head' || tag === 'body' || tag === 'meta' ||
        tag === 'link' || tag === 'title' || tag === 'script') continue;
    const el = makeElement(tag, attrs);
    if (el.tagName === 'CANVAS') el._ctx = createCtx(errors, 'ctx#' + (attrs.id || 'canvas'));
    all.push(el);
    if (el.id) byId.set(el.id, el);
    if (tag === 'body') continue;
    body.children.push(el);
  }

  // toast 内容落历史：用于断言「异常被吞掉」
  const toastEl = byId.get('toast');
  if (toastEl) {
    const origSet = Object.getOwnPropertyDescriptor(toastEl, 'textContent').set;
    Object.defineProperty(toastEl, 'textContent', {
      get() { return toastEl._text; },
      set(v) { toasts.push(String(v)); origSet.call(toastEl, v); }
    });
  }

  const document = {
    body,
    hidden: false,
    listeners: {},
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => all.find((el) => matchSimple(el, sel)) || null,
    querySelectorAll: (sel) => all.filter((el) => matchSimple(el, sel)),
    createElement: (tag) => {
      const el = makeElement(tag, {});
      if (el.tagName === 'CANVAS') el._ctx = createCtx(errors, 'ctx#offscreen');
      return el;
    },
    addEventListener: (type, fn) => { (document.listeners[type] = document.listeners[type] || []).push(fn); },
    removeEventListener: () => {},
    dispatch: (type, ev) => {
      const list = (document.listeners[type] || []).slice();
      const event = Object.assign({ type, target: document, preventDefault() {} }, ev || {});
      list.forEach((fn) => fn(event));
      return list.length;
    }
  };

  // localStorage：可通过 opts.store 在多个 harness 实例间共享，模拟「页面被系统回收后重开」
  const store = (opts && opts.store) || new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] || null,
    get length() { return store.size; }
  };

  // 音频桩：频率/增益必须是有限数，否则记录错误（NaN 频率在真机上会静默失效）
  function audioParam(name) {
    return {
      value: 0,
      setValueAtTime(v, t) { finiteAudio(name + '.setValueAtTime', v, t); },
      linearRampToValueAtTime(v, t) { finiteAudio(name + '.linearRamp', v, t); },
      exponentialRampToValueAtTime(v, t) { finiteAudio(name + '.expRamp', v, t); },
      cancelScheduledValues() {}
    };
  }
  function finiteAudio(fn, ...vals) {
    vals.forEach((v) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) errors.push('audio.' + fn + ' 非有限数：' + v);
    });
  }
  class AudioContextStub {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { return { gain: audioParam('gain'), connect() {}, disconnect() {} }; }
    createOscillator() {
      return {
        type: 'square',
        frequency: Object.assign(audioParam('frequency'), { value: 440 }),
        connect() {},
        start(t) { finiteAudio('osc.start', t === undefined ? 0 : t); },
        stop(t) { finiteAudio('osc.stop', t === undefined ? 0 : t); }
      };
    }
  }

  // rAF：不自动跑，由 tick() 手动驱动，保证帧序确定
  let pendingFrame = null;
  let rafId = 0;
  let clock = 0;

  // 固定时钟：深渊种子取自 Date.now()，固定后同一测试可复现
  const DateCtor = opts && opts.fixedNow
    ? class extends Date { static now() { return opts.fixedNow; } }
    : Date;
  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    btoa: (s) => Buffer.from(String(s), 'binary').toString('base64'),
    atob: (s) => Buffer.from(String(s), 'base64').toString('binary'),
    Math,
    Date: DateCtor,
    JSON,
    Promise,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    TypeError,
    RangeError,
    isFinite,
    setTimeout: (fn, ms) => {
      const id = setTimeout(() => { timers.delete(id); try { fn(); } catch (e) { errors.push('setTimeout 回调异常：' + e.message); } }, ms || 0);
      timers.add(id);
      return id;
    },
    clearTimeout: (id) => { clearTimeout(id); timers.delete(id); },
    setInterval: () => 0,      // BGM 定时器不真跑，避免测试挂起
    clearInterval: () => {},
    requestAnimationFrame: (fn) => { pendingFrame = fn; rafId++; return rafId; },
    cancelAnimationFrame: () => { pendingFrame = null; },
    localStorage,
    document,
    location: { protocol: 'http:', search: '', href: 'http://127.0.0.1:8123/' },
    navigator: { vibrate: () => true, userAgent: 'node-vm-harness' },
    performance: { now: () => clock },
    screen: { orientation: { lock: () => Promise.resolve() } },
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    AudioContext: AudioContextStub,
    fetch: (url) => {
      const clean = String(url).split('?')[0].replace(/^\.?\//, '');
      const file = path.join(ROOT, clean);
      return new Promise((resolve) => {
        fs.readFile(file, 'utf8', (err, text) => {
          if (err) { resolve({ ok: false, status: 404, json: () => Promise.reject(err) }); return; }
          resolve({
            ok: true, status: 200,
            json: () => new Promise((res) => res(JSON.parse(text))),
            text: () => new Promise((res) => res(text))
          });
        });
      });
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.addEventListener = (type, fn) => { (document.listeners[type] = document.listeners[type] || []).push(fn); };
  sandbox.removeEventListener = () => {};

  const context = vm.createContext(sandbox);

  function loadScript(rel) {
    const file = path.join(ROOT, rel);
    const code = fs.readFileSync(file, 'utf8');
    try {
      vm.runInContext(code, context, { filename: rel });
    } catch (e) {
      errors.push('加载 ' + rel + ' 抛错：' + e.message);
      throw e;
    }
  }

  function loadGame() {
    const srcs = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    const order = [];
    for (const src of srcs) {
      const rel = src.split('?')[0];
      order.push(rel);
      loadScript(rel);
    }
    return order;
  }

  function tick(frames, onFrame) {
    for (let i = 0; i < (frames || 1); i++) {
      clock += FRAME_MS;
      if (!pendingFrame) break;
      const fn = pendingFrame;
      pendingFrame = null;
      try {
        fn(clock);
      } catch (e) {
        errors.push('帧回调抛错：' + e.message);
        break;
      }
      if (onFrame) onFrame(i);
    }
  }

  function click(id) {
    const el = byId.get(id);
    if (!el) { errors.push('点击不存在的元素 #' + id); return 0; }
    return el.dispatch('click');
  }

  function key(code, down) {
    const list = (document.listeners[down ? 'keydown' : 'keyup'] || []).slice();
    list.forEach((fn) => fn({ code, preventDefault() {} }));
  }

  function flush(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms == null ? 25 : ms));
  }

  function cleanup() {
    timers.forEach((id) => clearTimeout(id));
    timers.clear();
    pendingFrame = null;
  }

  return {
    ROOT, FRAME_MS, html, sandbox, document, errors, toasts, byId, all, localStorage, store,
    loadScript, loadGame, tick, click, key, flush, cleanup,
    get window() { return sandbox; },
    get ctxErrors() { return errors.filter((e) => e.startsWith('ctx')); },
    // 主循环是否还活着：render 抛错会让 createLoop 不再注册下一帧（历史「画面定格」）
    get hasPendingFrame() { return typeof pendingFrame === 'function'; }
  };
}

module.exports = { createHarness, createCtx, parseHtmlElements, ROOT, FRAME_MS };
