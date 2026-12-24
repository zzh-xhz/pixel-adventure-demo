(function (global) {
  'use strict';

  let ctx = null;
  let master = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmTheme = null;
  let settings = { sfx: true, bgm: true };
  // 两界各一路环境音层，切界用 gain 做交叉淡入
  let ambGains = null;
  let ambRealm = 'A';
  const AMB_VOL = 0.04;

  const NOTE = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
    C3: 130.81, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
    _: 0
  };

  const MELODIES = {
    grass: ['E5','E5','_','E5','_','C5','E5','_','G5','_','_','_','G4','_','_','_',
            'C5','_','_','G4','_','_','E4','_','_','A4','_','B4','_','A4','G4','_'],
    cave:  ['C4','_','E4','_','G4','_','E4','_','F4','_','A4','_','G4','_','E4','_',
            'C4','_','G3','_','C4','_','E4','_','D4','_','F4','_','D4','_','B3','_'],
    sky:   ['G4','B4','D5','G5','_','F5','D5','_','E5','G5','B5','_','A5','G5','E5','_',
            'C5','E5','G5','C6','_','B5','G5','_','A5','G5','E5','D5','C5','_','_','_'],
    castle:['C4','C4','_','D4','E4','_','F4','E4','D4','_','B3','C4','_','_','_','_',
            'G3','G3','_','A3','B3','_','C4','B3','A3','_','G3','F3','E3','_','_','_'],
    water: ['G4','_','C5','_','E5','_','D5','_','C5','_','A4','_','G4','_','_','_',
            'F4','_','A4','_','C5','_','B4','_','A4','_','E4','_','G4','_','_','_'],
    boss:  ['C4','C4','C5','_','B4','_','C5','_','G4','G4','G5','_','F5','_','E5','_',
            'A3','A3','A4','_','G4','_','F4','_','E4','E4','D4','_','C4','_','_','_'],
    menu:  ['C5','E5','G5','E5','A4','C5','E5','C5','F4','A4','C5','A4','G4','B4','D5','_']
  };

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
      return true;
    } catch (e) {
      return false;
    }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || !freq) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol == null ? 0.25 : vol, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function play(name, pitch) {
    if (!settings.sfx) return;
    const m = Math.max(0.5, Math.min(2.2, Number(pitch) || 1));
    switch (name) {
      case 'jump': tone(330 * m, 0.14, 'square', 0.2, 660 * m); break;
      case 'bigjump': tone(260 * m, 0.16, 'square', 0.2, 560 * m); break;
      case 'coin': tone(988 * m, 0.07, 'square', 0.18); setTimeout(() => tone(1319 * m, 0.14, 'square', 0.16), 65); break;
      case 'bump': tone(160, 0.08, 'triangle', 0.28, 90); break;
      case 'break': tone(220, 0.12, 'sawtooth', 0.22, 70); break;
      case 'stomp': tone(240 * m, 0.1, 'square', 0.22, 110 * m); break;
      case 'kick': tone(420, 0.09, 'square', 0.2, 180); break;
      case 'powerup': [523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,0.1,'square',0.18),i*70)); break;
      case 'hurt': tone(440, 0.28, 'sawtooth', 0.2, 110); break;
      case 'die': [392,330,262,196].forEach((f,i)=>setTimeout(()=>tone(f,0.16,'square',0.2),i*110)); break;
      case 'checkpoint': [523,659,784].forEach((f,i)=>setTimeout(()=>tone(f,0.12,'triangle',0.22),i*80)); break;
      case 'flag': [523,659,784,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,0.14,'square',0.18),i*90)); break;
      case 'clear': [523,659,784,1047,784,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,0.18,'square',0.18),i*130)); break;
      case '1up': [659,784,1047,1319,1568].forEach((f,i)=>setTimeout(()=>tone(f,0.1,'square',0.18),i*70)); break;
      case 'fire': tone(880, 0.09, 'square', 0.16, 320); break;
      case 'spring': tone(220, 0.22, 'square', 0.22, 980); break;
      case 'warp': [392,523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,0.08,'triangle',0.18),i*55)); break;
      case 'key': tone(1047, 0.09, 'square', 0.18); setTimeout(() => tone(1568, 0.16, 'square', 0.16), 75); break;
      case 'door': tone(180, 0.18, 'triangle', 0.22, 90); break;
      case 'bosshit': tone(300, 0.16, 'sawtooth', 0.24, 90); break;
      case 'swim': tone(240, 0.1, 'sine', 0.12, 420); break;
      case 'doublejump': tone(440, 0.1, 'square', 0.18, 880); setTimeout(() => tone(660, 0.1, 'square', 0.14), 55); break;
      case 'throw': tone(620, 0.08, 'square', 0.16, 260); break;
      case 'pop': tone(760, 0.07, 'triangle', 0.2, 240); break;
      case 'phase': tone(1180, 0.035, 'square', 0.16, 260); break;   // 短促「咔」
      case 'phaseFail': tone(190, 0.12, 'sawtooth', 0.18, 90); break; // 失效
      default: break;
    }
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    bgmTheme = null;
    bgmStep = 0;
  }

  function startBgm(theme) {
    stopBgm();
    if (!settings.bgm) return;
    bgmTheme = MELODIES[theme] ? theme : 'grass';
    if (!ensure()) return;
    bgmTimer = setInterval(() => {
      if (!settings.bgm || !ctx || ctx.state !== 'running') return;
      const seq = MELODIES[bgmTheme];
      const freq = NOTE[seq[bgmStep % seq.length]] || 0;
      if (freq) tone(freq, 0.13, 'triangle', 0.08);
      if (bgmStep % 4 === 0) {
        const bass = [NOTE.C3, NOTE.F3, NOTE.G3, NOTE.A3][(bgmStep / 4) % 4];
        if (bass) tone(bass, 0.2, 'sine', 0.07);
      }
      bgmStep++;
    }, 165);
  }

  // 两路持续低音 pad，各自挂独立 gain；无第三方音频依赖
  function ensureAmbience() {
    if (ambGains || !ensure()) return;
    try {
      const freq = { A: 110, B: 146.83 };
      ambGains = {};
      for (const id of ['A', 'B']) {
        const g = ctx.createGain();
        g.gain.value = id === ambRealm ? AMB_VOL : 0;
        g.connect(master);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq[id];
        o.connect(g);
        o.start();
        ambGains[id] = g;
      }
    } catch (e) { ambGains = null; }
  }

  function crossFade(realm, ms) {
    ambRealm = realm === 'B' ? 'B' : 'A';
    if (!settings.bgm) return;
    ensureAmbience();
    if (!ambGains || !ctx) return;
    const t = ctx.currentTime;
    const dur = Math.max(0.01, (ms || 120) / 1000);
    for (const id of ['A', 'B']) {
      const g = ambGains[id];
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(id === ambRealm ? AMB_VOL : 0, t + dur);
    }
  }

  function setRealm(realm) { crossFade(realm, 120); }

  function setSettings(s) {
    settings = { sfx: s.sfx !== false, bgm: s.bgm !== false };
    if (!settings.bgm) {
      stopBgm();
      if (ambGains && ctx) {
        for (const id of ['A', 'B']) ambGains[id].gain.setValueAtTime(0, ctx.currentTime);
      }
    } else if (ambGains) crossFade(ambRealm, 120);
  }

  function haptic(enabled, ms) {
    if (enabled && global.navigator && navigator.vibrate) {
      try { navigator.vibrate(ms || 12); } catch (e) {}
    }
  }

  global.GameAudio = { ensure, play, startBgm, stopBgm, setSettings, haptic, crossFade, setRealm };
})(typeof window !== 'undefined' ? window : globalThis);
