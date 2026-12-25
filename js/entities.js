(function (global) {
  'use strict';

  const E = global.Engine;
  const T = E.TILE;
  // 手感参数统一来自 Config.TUNING；缺省值仅为无浏览器测试桩独立加载时的兼容
  const C = global.Config || {};
  const F = C.FEATURES || {};
  const TU = C.TUNING || {};
  const P = (v, d) => (v == null ? d : v);

  const CHARACTERS = {
    lulu:   { id: 'lulu',   name: '噜噜', desc: '均衡型 · 经典冒险', accel: 1.00, jump: 1.00, djump: 1.00, breakSmall: false },
    lumei:  { id: 'lumei',  name: '噜妹', desc: '敏捷型 · 跳得更高', accel: 1.10, jump: 1.07, djump: 1.12, breakSmall: false },
    niuniu: { id: 'niuniu', name: '牛牛', desc: '力量型 · 能顶碎砖', accel: 0.92, jump: 0.97, djump: 0.96, breakSmall: true }
  };

  // 修订补丁硬规格：px/s 在 1/60s 固定步长下 ÷60 落帧；ENEMY_HARD_SPEC 关闭时回退 v6 手感
  const MOVE_SPEED = P(TU.moveSpeed, 260) / 60;
  const PATROL_SPEED = P(TU.patrolSpeed, 60) / 60;
  const STOMP_TOLERANCE = P(TU.stompTolerancePx, 6);
  const STOMP_BOUNCE = P(TU.stompBounceSpeed, 320) / 60;
  const TURN_ON_LEDGE = TU.enemyTurnOnLedge !== false;
  const INPUT_BUFFER = Math.max(1, Math.round(P(TU.inputBufferFrames, 10)));
  const hardSpec = () => F.ENEMY_HARD_SPEC !== false;
  // 仅 ?v6=1 对照时使用的旧三角色速度系数，硬规格开启后一律单一 moveSpeed
  const V6_SPEED = {
    lulu:   { walk: 1.00, run: 1.00 },
    lumei:  { walk: 1.08, run: 1.06 },
    niuniu: { walk: 0.96, run: 0.96 }
  };

  const GRAVITY = P(TU.GRAVITY, 0.42);
  const MAX_FALL = P(TU.MAX_FALL, 7.2);
  const WATER_GRAVITY = P(TU.WATER_GRAVITY, 0.14);
  const WATER_MAX_FALL = P(TU.WATER_MAX_FALL, 2.0);
  const DOUBLE_JUMP_V = P(TU.DOUBLE_JUMP_V, -6.15);   // 二段跳初速度（叠加后总高度约 11 格）
  const ORB_COOLDOWN = P(TU.ORB_COOLDOWN, 26);        // 基础投掷冷却
  const FIRE_COOLDOWN = P(TU.FIRE_COOLDOWN, 12);       // 火球冷却
  const HIT_STUN = P(TU.phaseHitStunFrames, 12);
  // 角色解法参数同样来自 TUNING；预算制保证反复切界不会无限滞空/无限跳
  const FLOAT_FRAMES = Math.ceil(P(TU.floatMs, 250) / P(TU.FRAME_MS, 1000 / 60));
  const FLOAT_SCALE = P(TU.floatFallScale, 0.55);
  const AIR_JUMP_MAX = P(TU.airJumpMaxPerAir, 1);

  function makeParticle(x, y, vx, vy, color, life, size) {
    return { x, y, vx, vy, color, life, maxLife: life, size: size || 2 };
  }

  // 粒子 / 飘字对象池：只在分配与回收处接入，行为与 v6 一致
  const particlePool = new E.Pool(
    () => ({ x: 0, y: 0, vx: 0, vy: 0, color: '#fff', life: 0, maxLife: 1, size: 2 }),
    (o) => { o.life = 0; o.maxLife = 1; }
  );
  const popupPool = new E.Pool(
    () => ({ x: 0, y: 0, text: '', color: '#fff', life: 0, big: false }),
    (o) => { o.life = 0; o.text = ''; }
  );

  function newParticle(x, y, vx, vy, color, life, size) {
    if (F.OBJECT_POOL === false) return makeParticle(x, y, vx, vy, color, life, size);
    const o = particlePool.get();
    o.x = x; o.y = y; o.vx = vx; o.vy = vy; o.color = color;
    o.life = life; o.maxLife = life; o.size = size || 2;
    return o;
  }

  function newPopup(x, y, text, color, life, big) {
    if (F.OBJECT_POOL === false) return { x, y, text, color, life, big };
    const o = popupPool.get();
    o.x = x; o.y = y; o.text = text; o.color = color; o.life = life; o.big = big;
    return o;
  }

  class Player {
    constructor(x, y, characterId) {
      this.char = CHARACTERS[characterId] || CHARACTERS.lulu;
      this.x = x; this.y = y;
      this.w = 12; this.h = 14;
      this.vx = 0; this.vy = 0;
      this.facing = 1;
      this.big = false;
      this.fire = false;
      this.invuln = 0;
      this.starTimer = 0;
      this.fireCooldown = 0;
      this.throwCooldown = 0;
      this.jumpsUsed = 0;
      this.doubleJumpFx = 0;
      this.onGround = false;
      this.inWater = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumpHeld = false;
      this.anim = 0;
      this.skid = false;
      this.dead = false;
      this.hasKey = false;
      this.combo = 0;
      // 角色解法状态：落地清空，切界只能在本预算内发放
      this.floatFrames = 0;
      this.floatBudgetThisAir = FLOAT_FRAMES;
      this.airJumpRefresh = false;
      this.airJumpUsedThisAir = 0;
      // 大招能量槽（v21）：击杀/收集/切界充能，满槽释放
      this.ultCharge = 0;
      this.ultActive = 0;
      this.ultChar = '';
    }

    overlapsSolid(map, y, h) {
      if (!map) return false;
      const c0 = Math.floor(this.x / T), c1 = Math.floor((this.x + this.w - 0.001) / T);
      const r0 = Math.floor(y / T), r1 = Math.floor((y + h - 0.001) / T);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) if (map.isSolid(c, r)) return true;
      }
      return false;
    }

    // 变大需向上扩展 10px；逐像素检测净空，空间不足则保持小形态并返回 false
    setBig(v, map) {
      if (v === this.big) return true;
      const dh = 10;
      if (v) {
        for (let dy = 1; dy <= dh; dy++) {
          if (this.overlapsSolid(map, this.y - dy, this.h + dy)) return false;
        }
        this.y -= dh;
        this.h = 24;
        this.big = true;
      } else {
        this.y += dh;
        this.h = 14;
        this.big = false;
        this.fire = false;
      }
      return true;
    }

    setFire(v, map) {
      if (!v) { this.fire = false; return true; }
      if (!this.big && !this.setBig(true, map)) return false;
      this.fire = true;
      return true;
    }

    // 安全网：任何原因导致角色嵌入实心瓦片时，立即向下顶出，绝不卡死
    resolveOverlap(world) {
      const c0 = Math.floor(this.x / T), c1 = Math.floor((this.x + this.w - 0.001) / T);
      const r0 = Math.floor(this.y / T), r1 = Math.floor((this.y + this.h - 0.001) / T);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (!world.map.isSolid(c, r)) continue;
          this.y = (r + 1) * T;
          if (this.vy < 0) this.vy = 0;
          this.onGround = false;
          return true;
        }
      }
      return false;
    }

    // 假离地自愈：脚下紧贴实心格且已停止上升时，恢复着地并重置跳跃预算，
    // 防止 resolveOverlap / 移动平台挤压把 onGround 误清为 false 后永久无法起跳
    ensureGround(world) {
      if (this.onGround || this.vy < 0 || !world || !world.map) return;
      const r = Math.floor((this.y + this.h + 1) / T);
      const c0 = Math.floor((this.x + 2) / T), c1 = Math.floor((this.x + this.w - 2) / T);
      for (let c = c0; c <= c1; c++) {
        if (!world.map.isSolid(c, r)) continue;
        this.y = r * T - this.h;
        this.vy = 0;
        // 不直接置 onGround=true：让本帧 moveAndCollide 正常落地后再统一重置
        // 每次离地预算，避免假离地自愈在中途刷新悬浮/返还跳额度
        this.onGround = false;
        this.coyote = this.coyoteBonusFrames || world.coyoteFrames || 7;
        this.jumpsUsed = 0;
        return;
      }
    }

    update(world, input) {
      const c = this.char;
      this.ensureGround(world);
      if (this.invuln > 0) this.invuln--;
      if (this.starTimer > 0) this.starTimer--;
      if (this.fireCooldown > 0) this.fireCooldown--;

      this.inWater = world.isPlayerInWater(this);
      const waterFactor = this.inWater ? 0.72 : 1;
      const running = !hardSpec() && input.down('run');
      // 单一速度上限：无跑/走双档，也无按住方向加速的替代输入
      const ultSpeed = global.Ult ? global.Ult.speedScale(this) : 1;
      const maxSpeed = hardSpec()
        ? MOVE_SPEED * waterFactor * (this.speedScale || 1) * ultSpeed
        : (running ? 3.45 * V6_SPEED[c.id].run : 2.15 * V6_SPEED[c.id].walk) * waterFactor * (this.speedScale || 1) * ultSpeed;
      const jumpLim = (this.jumpLimit || 2) + (global.Ult ? global.Ult.extraAirJump(this) : 0);
      const accel = (running ? 0.55 : 0.42) * c.accel * waterFactor;
      const dir = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);

      if (dir !== 0) {
        if (Math.sign(this.vx) !== dir || Math.abs(this.vx) < maxSpeed) {
          this.vx = E.clamp(this.vx + dir * accel, -maxSpeed, maxSpeed);
        } else {
          this.vx = dir * Math.max(maxSpeed, Math.abs(this.vx) - 0.28);
        }
        this.facing = dir;
        this.skid = (dir * this.vx < -0.4) && this.onGround;
      } else {
        if (this.onGround) {
          if (Math.abs(this.vx) <= 0.35) this.vx = 0;
          else this.vx += (this.vx > 0 ? -0.55 : 0.55);
        } else {
          this.vx *= 0.97;
        }
        this.skid = false;
      }

      // 传送带推力
      if (this.onGround && !this.inWater) {
        const belt = world.map.get(Math.floor((this.x + this.w / 2) / T), Math.floor((this.y + this.h + 1) / T));
        const beltCap = hardSpec() ? MOVE_SPEED : 3.6;
        if (belt === '>') this.vx = Math.min(beltCap, this.vx + 0.28);
        else if (belt === '<') this.vx = Math.max(-beltCap, this.vx - 0.28);
      }

      // 投掷：火力形态扔火球（可破防），其余形态扔能量弹（弱但通用）
      if (this.throwCooldown > 0) this.throwCooldown--;
      const fireEdge = input.pressed('fire') || (world.pendingInput && world.pendingInput.fire > 0);
      if (fireEdge && this.throwCooldown <= 0) {
        if (this.fire) {
          world.spawnProjectile(this, 'fire');
          this.throwCooldown = FIRE_COOLDOWN;
          this.fireCooldown = FIRE_COOLDOWN;
        } else {
          world.spawnProjectile(this, 'orb');
          this.throwCooldown = ORB_COOLDOWN;
        }
        if (world.pendingInput) world.pendingInput.fire = 0;
      }

      const jumpEdge = input.pressed('jump') || (world.pendingInput && world.pendingInput.jump > 0);
      if (jumpEdge) {
        this.jumpBuffer = 8;
        if (world.pendingInput) world.pendingInput.jump = 0;
      }
      else if (this.jumpBuffer > 0) this.jumpBuffer--;
      if (this.onGround) {
        this.coyote = this.coyoteBonusFrames || world.coyoteFrames || 7; this.jumpsUsed = 0;
        // 落地清空：悬浮预算与返还跳额度按「每次离地」重置
        this.floatFrames = 0; this.floatBudgetThisAir = FLOAT_FRAMES;
        this.airJumpRefresh = false; this.airJumpUsedThisAir = 0;
      } else if (this.coyote > 0) this.coyote--;
      if (this.doubleJumpFx > 0) this.doubleJumpFx--;

      if (this.inWater) {
        this.coyote = 0;
        if (input.down('jump')) {
          this.vy = Math.max(-2.4, this.vy - 0.26);
          if (world.frame % 22 === 0) world.game.audio.play('swim');
        }
      } else if (this.jumpBuffer > 0 && this.coyote > 0) {
        this.vy = -7.15 * c.jump * (this.jumpScale || 1);
        this.onGround = false;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.jumpHeld = true;
        this.jumpsUsed = 1;
        world.game.audio.play(this.big ? 'bigjump' : 'jump');
      } else if (this.jumpBuffer > 0 && this.jumpsUsed < jumpLim) {
        // 二段跳：空中再起跳一次，抬升约 11 格总高
        this.vy = DOUBLE_JUMP_V * c.djump * (this.jumpScale || 1);
        this.jumpBuffer = 0;
        this.jumpHeld = true;
        this.jumpsUsed = 2;
        this.doubleJumpFx = 12;
        world.game.audio.play('doublejump');
        world.addParticles(this.x + this.w / 2, this.y + this.h - 2, '#ffffff', 9, 2);
        world.addShake(2, 1.2);
      } else if (this.jumpBuffer > 0 && this.jumpsUsed >= jumpLim && this.airJumpRefresh &&
                 this.airJumpUsedThisAir < AIR_JUMP_MAX) {
        // 噜妹切界返还的空中跳：只在既有二段跳用尽后触发，不动 jumpsUsed/coyote/jumpBuffer 语义
        this.vy = DOUBLE_JUMP_V * c.djump * (this.jumpScale || 1);
        this.jumpBuffer = 0;
        this.jumpHeld = true;
        this.airJumpRefresh = false;
        this.airJumpUsedThisAir++;
        this.doubleJumpFx = 12;
        world.game.audio.play('doublejump');
        world.addParticles(this.x + this.w / 2, this.y + this.h - 2, '#c9b4ff', 9, 2);
      }
      if (!input.down('jump') && this.jumpHeld) {
        this.jumpHeld = false;
        if (this.vy < -2.2) this.vy *= 0.52;
      }

      const g = this.inWater ? WATER_GRAVITY : (this.vy < 0 && input.down('jump') ? GRAVITY * 0.62 : GRAVITY);
      const maxFall = this.inWater ? WATER_MAX_FALL : MAX_FALL;
      this.vy = Math.min(maxFall, this.vy + g);
      // 噜噜悬浮窗口：0.25s 时间窗口内只影响下落速度，预算耗尽后不能再靠切界续命
      if (this.floatFrames > 0) {
        this.floatFrames--;
        if (this.floatBudgetThisAir > 0) this.floatBudgetThisAir--;
        if (this.vy > 0) this.vy *= FLOAT_SCALE;
      }

      const prevBottom = this.y + this.h;
      E.moveAndCollide(this, world.map, {
        onHead: (tile, col, row) => world.onPlayerHead(this, tile, col, row),
        onWall: (tile, col, row) => { if (tile === 'D' && this.hasKey) world.openDoor(col, row); },
        onLand: (tile, col, row) => {
          if (tile === 'X') world.triggerCrumble(col, row);
        }
      });

      // 隐藏砖：从下方顶撞时触发（未触发前不实心也不可见）
      if (this.vy < 0 && !this.hitCeiling) world.checkHiddenBlock(this);

      // 安全网：把可能嵌入实心瓦片的角色顶出。
      // eject 期间由 phase.js 限速推出，这里一次顶出 16px 会破坏 6px/帧上限
      if (!(world.phase && world.phase.eject)) this.resolveOverlap(world);

      // 单向移动平台（layer 归属由关卡段决定）
      for (const p of world.platforms) {
        if (p.layer && p.layer !== world.realm && p.layer !== 'both') continue;
        if (this.vy >= 0 && prevBottom <= p.y + 5 && this.y + this.h >= p.y &&
            this.x + this.w > p.x + 2 && this.x < p.x + p.w - 2) {
          this.y = p.y - this.h;
          this.vy = 0;
          this.onGround = true;
          this.x += p.dx || 0;
        }
      }

      if (Math.abs(this.vx) > 0.25 && this.onGround) this.anim += Math.abs(this.vx) * 0.18;
      else this.anim = 0;
    }

  hurt(world) {
    if (global.AbyssBuffs && global.AbyssBuffs.absorbHit(world)) return;
    if (this.invuln > 0 || this.starTimer > 0 || this.dead) return;
    // 受击硬直期间只缓存切界输入，脱离硬直后自动消费
    if (world.phase) world.phase.hitStun = HIT_STUN;
    world.game.audio.play('hurt');
      world.game.audio.haptic(world.game.save.settings.haptic, 25);
      if (this.fire) {
        this.fire = false;
        this.invuln = 100;
      } else if (this.big) {
        this.setBig(false, world.map);
        this.invuln = 100;
      } else {
        world.killPlayer();
      }
    }
  }

  class World {
    constructor(levelDef, game, checkpoint) {
      this.def = levelDef;
      this.game = game;
      this.cols = levelDef.cols;
      this.rows = levelDef.rows;
      this.map = new E.TileMap(this.cols, this.rows, levelDef.grid.map((r) => r.slice()), {
        layerGrid: (levelDef.layerGrid || []).map((r) => r.slice()),
        phaseTiles: Object.assign({}, levelDef.phaseTiles || {})
      });
      this.platforms = (levelDef.platforms || []).map((p) => ({
        x: p.x * T, y: p.y * T, w: (p.w || 3) * T, h: 8,
        axis: p.axis || 'x', range: (p.range || 0) * T,
        speed: p.speed || 0.8, phase: p.phase || 0, layer: p.layer || 'both', dx: 0, dy: 0
      }));
      this.phaseSegments = levelDef.phaseSegments || [];
      this.warps = (levelDef.warps || []).map((w) => ({ ...w, cooldown: 0 }));
      this.hiddenContents = levelDef.hiddenContents || {};
      this.brickCoins = new Map();
      this.enemies = [];
      this.powerups = [];
      this.projectiles = [];
      this.bullets = [];
      this.particles = [];
      this.popups = [];
      this.flyers = [];
      this.bumps = [];
      this.crumbles = new Map();
      this.checkpoints = [];
      this.coinsCollected = 0;
      this.score = 0;
      this.timeLeft = (levelDef.time || 300) * 60;
      this.cameraX = 0;
      this.status = 'playing';
      this.statusTimer = 0;
      this.flag = null;
      this.flagProgress = 0;
      this.flagLocked = !!levelDef.boss;
      this.boss = null;
      this.frame = 0;
      // 动态难度系数只作为世界快照存在；主关之外一律基准值
      const diff = global.Difficulty ? global.Difficulty.snapshot() : null;
      this.coyoteFrames = diff ? diff.coyoteFrames : 7;
      this.periodScale = diff ? diff.periodScale : 1;
      this.warpCooldown = 0;
      this.shake = 0;
      this.shakeMag = 0;
      this.flash = 0;
      this.hitStop = 0;
      this.coinStreak = 0;
      this.coinTimer = 0;
      this.luckyPity = 0;
      this.luckyHits = 0;
      // 完美连段（v21）：窗口内连续动作累积，断档时结算加成
      this.chainCount = 0;
      this.chainTimer = 0;
      this.chainBest = 0;
      this.progressStep = 0;
      this.maxCombo = 0;
      this.stuckFrames = 0;
      this.lastX = 0;
      // 跳/扔边沿缓冲：跨 hitStop / phase.eject / 受击硬直等提前返回帧存活，直到被玩家逻辑消费
      this.pendingInput = { jump: 0, fire: 0 };

      const spawn = checkpoint || levelDef.spawn;
      const px = spawn.col * T;
      const py = (spawn.row + 1) * T - 14;
      this.player = new Player(px, py, game.save.selectedCharacter);
      if (checkpoint) this.player.setBig(true, this.map);

      this.map.forEachTile((tile, c, r) => {
        if (tile === 'C' || tile === 'N' || tile === 'Y') return;
        if (tile === 'E') { this.enemies.push(this.makeEnemy('walker', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'K') { this.enemies.push(this.makeEnemy('turtle', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'R') { this.enemies.push(this.makeEnemy('snapper', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'I') { this.enemies.push(this.makeEnemy('spiky', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'A') { this.enemies.push(this.makeEnemy('cannon', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'V') { this.enemies.push(this.makeEnemy('ghost', c, r)); this.map.set(c, r, '.'); }
        else if (tile === 'L') { this.boss = this.makeBoss(c, r); this.map.set(c, r, '.'); }
        else if (tile === 'H') { this.checkpoints.push({ col: c, row: r, active: !!checkpoint && checkpoint.col === c }); }
        else if (tile === 'F') { this.flag = { col: c, row: r, x: c * T + 6, y: r * T }; }
        else if (tile === 'O') { this.brickCoins.set(c + ',' + r, 10); }
      });
      if (!this.flag) this.flag = { col: this.cols - 5, row: 4, x: (this.cols - 5) * T + 6, y: 4 * T };
      if (global.Phase) global.Phase.attach(this);
      if (global.Mechanics) global.Mechanics.attach(this);
      if (global.Hints) global.Hints.attach(this);
      this.cameraX = E.clamp(this.player.x - E.WIDTH * 0.35, 0, Math.max(0, this.cols * T - E.WIDTH));
    }

    makeEnemy(type, c, r, layer) {
      const e = {
        type, layer: layer || 'both', x: c * T + 2, y: (r + 1) * T - 14,
        w: type === 'snapper' || type === 'cannon' ? 14 : 12,
        h: type === 'snapper' || type === 'cannon' ? 16 : 14,
        vx: hardSpec() ? -PATROL_SPEED : (type === 'turtle' ? -0.75 : -0.62), vy: 0,
        facing: -1, state: 'walk', timer: 0, phase: c * 0.7,
        baseY: (r + 1) * T - 16, homeX: c * T + 2, dead: false, onGround: false
      };
      if (type === 'ghost') { e.vx = hardSpec() ? -PATROL_SPEED : -0.55; e.vy = 0; e.phase = c * 0.5; }
      if (type === 'cannon') { e.vx = 0; e.timer = 90; }
      return e;
    }

    makeBoss(c, r) {
      return {
        x: c * T, y: (r + 1) * T - 26, w: 24, h: 26,
        vx: -0.7, vy: 0, hp: 3, invuln: 0, timer: 120,
        facing: -1, dead: false, onGround: false
      };
    }

    isWaterAt(x, y) {
      const c = Math.floor(x / T), r = Math.floor(y / T);
      return this.map.get(c, r) === 'W';
    }

    // 多点采样判定入水：金币格等空洞不应让角色中途失去浮力
    isPlayerInWater(p) {
      return this.isWaterAt(p.x + p.w / 2, p.y + p.h / 2) ||
             this.isWaterAt(p.x + p.w / 2, p.y + p.h - 3) ||
             this.isWaterAt(p.x + 3, p.y + p.h / 2);
    }

    addParticles(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.5 + Math.random()) * (speed || 1.6);
        this.particles.push(newParticle(x, y, Math.cos(a) * s, Math.sin(a) * s - 1.2,
          color, 20 + Math.floor(Math.random() * 16), 2 + Math.floor(Math.random() * 2)));
      }
    }

    addPopup(x, y, text, color, big) {
      this.popups.push(newPopup(x, y, text, color || '#fff', 42, !!big));
    }

    addShake(frames, mag) {
      this.shake = Math.max(this.shake, frames);
      this.shakeMag = Math.max(this.shakeMag, mag || 2);
    }

    // 即时反馈：拾取物飞向 HUD 的吸附粒子（纯表现，不影响判定）
    spawnFlyer(x, y, kind) {
      if (!(global.Config && global.Config.FEATURES.JUICE)) return;
      const T20 = global.Config.TUNING;
      if (this.flyers.length >= T20.juiceFlyerMax) this.flyers.shift();
      this.flyers.push({ x, y, kind: kind || 'coin', t: 0 });
    }

    updateFlyers() {
      if (!this.flyers) this.flyers = [];
      const T20 = global.Config.TUNING;
      const pull = T20.juiceFlyerPull, life = T20.juiceFlyerLife;
      for (let i = this.flyers.length - 1; i >= 0; i--) {
        const f = this.flyers[i];
        f.t++;
        // HUD 金币区（屏幕坐标）固定，先把世界坐标转屏幕再靠拢
        const sx = f.x - this.cameraX;
        const nx = sx + (250 - sx) * pull;
        const ny = f.y + (8 - f.y) * pull;
        f.x = nx + this.cameraX;
        f.y = ny;
        if (f.t >= life) this.flyers.splice(i, 1);
      }
    }

    addScore(n, x, y) {
      this.score += n;
      if (x != null) this.addPopup(x, y, '+' + n, '#ffd84d');
    }

    // 完美连段：踩敌/切界/拾星币都刷新窗口；断档时按段数结算一次加成
    addChain(kind) {
      if (!(global.Config && global.Config.FEATURES.PERFECT_CHAIN)) return;
      const T3 = global.Config.TUNING;
      this.chainCount++;
      this.chainTimer = T3.chainWindowFrames || 180;
      if (this.chainCount > this.chainBest) this.chainBest = this.chainCount;
      const step = T3.chainMultStep || 5;
      if (this.chainCount > 1 && this.chainCount % step === 0) {
        const p = this.player;
        this.addPopup(p.x + p.w / 2, p.y - 26, '完美连段 x' + this.chainCount + '!', '#ffe066', true);
        this.addParticles(p.x + p.w / 2, p.y + p.h / 2, '#ffe066', 10, 2.4);
        this.game.audio.play('checkpoint');
      }
    }

    updateChain() {
      if (!(global.Config && global.Config.FEATURES.PERFECT_CHAIN)) return;
      if (this.chainTimer <= 0) return;
      this.chainTimer--;
      if (this.chainTimer > 0) return;
      const n = this.chainCount;
      this.chainCount = 0;
      const T3 = global.Config.TUNING;
      if (n < (T3.chainMin || 3)) return;
      const mult = 1 + Math.min(T3.chainMultMax || 4, Math.floor(n / (T3.chainMultStep || 5)));
      const bonus = Math.floor(n * (T3.chainBonusPerHit || 40) * mult);
      this.score += bonus;
      const p = this.player;
      this.addPopup(p.x + p.w / 2, p.y - 14, '连段 x' + n + ' · +' + bonus, '#ffd84d', true);
    }

    // 幸运砖：普通砖顶撞随机掉星尘，连续未中达到保底次数后必出
    tryLuckyBrick(col, row) {
      if (!(global.Config && global.Config.FEATURES.LUCKY_BRICK)) return;
      const T20 = global.Config.TUNING;
      if (this.luckyHits >= T20.luckyBrickMaxPerRun) return;   // 每局上限，防刷星尘
      this.luckyPity++;
      if (this.luckyPity < T20.luckyBrickPity && !(Math.random() < T20.luckyBrickChance)) return;
      this.luckyPity = 0;
      this.luckyHits++;
      const n = T20.luckyStardust;
      const x = col * T + 8, y = row * T;
      this.addScore(300, x, y - 20);
      this.addPopup(x, y - 20, '幸运 +' + n + ' 星尘', '#ffe066', true);
      this.addParticles(x, y + 4, '#ffe066', 10, 2.2);
      this.addShake(4, 1.5);
      this.spawnFlyer(x, y + 4, 'star');
      this.game.audio.play('key');
      if (global.Meta && global.Meta.addStardust) global.Meta.addStardust(n);
    }

    grantCoin(col, row) {
      this.coinsCollected++;
      this.coinStreak++;
      this.coinTimer = 100;
      const pitch = 1 + Math.min(0.6, this.coinStreak * 0.05);
      this.addScore(100, col * T + 8, row * T - 2);
      this.addParticles(col * T + 8, row * T + 4, '#ffd84d', 5, 1.5);
      this.spawnFlyer(col * T + 8, row * T + 4, 'coin');
      if (global.Ult) global.Ult.chargeCoin(this);
      this.game.audio.play('coin', pitch);
      if (this.coinStreak % 10 === 0) {
        this.addScore(500, col * T + 8, row * T - 12);
        this.addPopup(col * T + 8, row * T - 22, '连收 ' + this.coinStreak + '!', '#7ef08e', true);
        this.addParticles(col * T + 8, row * T + 4, '#7ef08e', 12, 2.6);
        this.addShake(5, 2);
        this.game.audio.play('1up');
      }
      // 累积奖励：每 20 枚本关金币 +500 分；累计每 100 枚 +1 命
      if (this.coinsCollected % 20 === 0) {
        this.addScore(500, col * T + 8, row * T - 22);
        this.addPopup(col * T + 8, row * T - 32, '金币 x' + this.coinsCollected + ' +500!', '#ffd84d', true);
        this.addParticles(col * T + 8, row * T + 4, '#ffd84d', 14, 2.4);
        this.addShake(4, 2);
      }
      const total = (this.game.save.totalCoins || 0) + this.coinsCollected;
      if (total % 100 === 0) {
        this.game.save.lives++;
        this.game.persist();
        this.addPopup(col * T + 8, row * T - 42, '累计 ' + total + ' 金币! +1 命', '#ff6b2c', true);
        this.addShake(8, 3);
        this.flash = 10;
        this.game.audio.play('1up');
        if (this.game.onReward) this.game.onReward(total);
      }
    }

    onPlayerHead(player, tile, col, row) {
      if (!E.BUMPABLE.has(tile)) return;
      if (tile === 'B' && (player.big || this.player.char.breakSmall)) {
        this.map.set(col, row, '.');
        this.addScore(50, col * T + 8, row * T);
        this.addParticles(col * T + 8, row * T + 8, '#c86a2c', 9, 2.4);
        this.addShake(3, 1.6);
        this.game.audio.play('break');
        return;
      }
      this.bumps.push({ col, row, t: 10 });
      if (tile === 'B') {
        this.game.audio.play('bump');
        this.tryLuckyBrick(col, row);
        return;
      }
      if (tile === 'O') {
        const key = col + ',' + row;
        const left = this.brickCoins.get(key) || 0;
        if (left > 0) {
          this.brickCoins.set(key, left - 1);
          this.grantCoin(col, row);
          if (left <= 1) this.map.set(col, row, 'U');
        }
        return;
      }
      let spawnType = null;
      if (tile === '?') { this.grantCoin(col, row); }
      else if (tile === 'm') spawnType = 'mushroom';
      else if (tile === 'f') spawnType = 'fire';
      else if (tile === 's') spawnType = 'star';
      else if (tile === '1') spawnType = '1up';
      this.map.set(col, row, 'U');
      if (spawnType) {
        this.powerups.push({
          type: spawnType, x: col * T + 2, y: row * T - 14,
          w: 12, h: 14, vx: 1.15, vy: -1.6, emerge: 14, onGround: false
        });
        this.game.audio.play('powerup');
      }
    }

    checkHiddenBlock(player) {
      const row = Math.floor((player.y - 1) / T);
      const c0 = Math.floor(player.x / T), c1 = Math.floor((player.x + player.w - 0.001) / T);
      for (let c = c0; c <= c1; c++) {
        if (this.map.get(c, row) !== 'N') continue;
        // 先把角色顶回砖块下方再变成实心砖，避免角色被封在实心瓦片里卡死
        player.y = (row + 1) * T;
        if (player.vy < 0) player.vy = 0;
        this.map.set(c, row, 'U');
        this.bumps.push({ col: c, row, t: 10 });
        const type = this.hiddenContents[c + ',' + row] || '1up';
        this.powerups.push({
          type, x: c * T + 2, y: row * T - 14,
          w: 12, h: 14, vx: 1.0, vy: -1.8, emerge: 14, onGround: false
        });
        this.game.audio.play('powerup');
        this.addPopup(c * T + 8, row * T - 6, '隐藏!', '#ffd84d');
        return;
      }
    }

    openDoor(col, row) {
      if (this.map.get(col, row) !== 'D' || !this.player.hasKey) return;
      this.map.set(col, row, '.');
      this.player.hasKey = false;
      this.addScore(500, col * T + 8, row * T);
      this.game.audio.play('door');
    }

    checkSprings() {
      const p = this.player;
      if (p.vy < 0 || p.dead) return;
      const c0 = Math.floor(p.x / T), c1 = Math.floor((p.x + p.w - 0.001) / T);
      const feet = p.y + p.h;
      for (let c = c0; c <= c1; c++) {
        for (let r = Math.floor((feet - 2) / T); r <= Math.floor(feet / T); r++) {
          if (this.map.get(c, r) !== '^') continue;
          const top = r * T;
          if (feet >= top + 2 && feet <= top + T + 2) {
            p.y = top - p.h;
            p.vy = -10.2;
            p.onGround = false;
            this.game.audio.play('spring');
            this.addParticles(c * T + 8, top, '#ffd84d', 5, 1.4);
            return;
          }
        }
      }
    }

    triggerCrumble(col, row) {
      const key = col + ',' + row;
      if (this.crumbles.has(key) || this.map.get(col, row) !== 'X') return;
      this.crumbles.set(key, { col, row, t: 18 });
    }

    // 投掷物：fire = 火球（破防全部敌人 / 可伤 Boss），orb = 能量弹（通用但只打板栗仔与幽灵）
    spawnProjectile(player, kind) {
      const isFire = kind === 'fire';
      this.projectiles.push({
        kind,
        x: player.x + (player.facing > 0 ? player.w : (isFire ? -6 : -5)),
        y: player.y + (player.big ? 7 : 5),
        w: isFire ? 6 : 5, h: isFire ? 6 : 5,
        vx: player.facing * (isFire ? 4.6 : 3.6),
        vy: isFire ? 0 : 0,
        gravity: isFire ? 0.05 : 0,
        life: isFire ? 110 : 96,
        bounces: 0
      });
      this.game.audio.play(isFire ? 'fire' : 'throw');
    }

    // 死亡回到最近检查点：只重置玩家与临时状态，World 不重建，
    // 已吃金币/星币、检查点、投掷平台、Boss 血量等关内进度全部保留
    respawnAt(cp) {
      const spawn = cp || this.def.spawn;
      const p = this.player;
      p.x = spawn.col * T;
      p.y = (spawn.row + 1) * T - p.h;
      p.vx = 0; p.vy = 0;
      p.dead = false;
      p.invuln = P(TU.respawnInvulnFrames, 90);
      p.onGround = false; p.inWater = false;
      p.jumpsUsed = 0; p.coyote = 0; p.jumpBuffer = 0; p.jumpHeld = false;
      p.floatFrames = 0; p.floatBudgetThisAir = FLOAT_FRAMES;
      p.airJumpRefresh = false; p.airJumpUsedThisAir = 0;
      p.combo = 0;
      this.status = 'playing';
      this.statusTimer = 0;
      this.hitStop = 0;
      this.flash = 0;
      this.stuckFrames = 0;
      if (this.pendingInput) { this.pendingInput.jump = 0; this.pendingInput.fire = 0; }
      if (this.phase) { this.phase.eject = null; this.phase.hitStun = 0; this.phase.buffer = 0; }
      if (cp) p.setBig(true, this.map);
      if (global.Mechanics) global.Mechanics.onRespawn(this);
      this.cameraX = E.clamp(p.x - E.WIDTH * 0.36, 0, Math.max(0, this.cols * T - E.WIDTH));
    }

    killPlayer() {
      if (this.status !== 'playing') return;
      this.status = 'dying';
      this.statusTimer = 75;
      this.player.dead = true;
      this.player.vx = 0;
      this.player.vy = -6.2;
      this.addShake(8, 3);
      this.flash = 14;
      this.game.audio.play('die');
      this.game.audio.haptic(this.game.save.settings.haptic, 60);
    }

    update(input) {
      this.frame++;
      // 早退帧之前先捕获跳/扔边沿：hitStop / eject / 过关动画期间 Input.endFrame 会清边沿，
      // 缓冲保证松手前按下的输入不会丢失，且只在 Player.update 真正执行时才逐帧衰减
      if (this.pendingInput && input && input.pressed) {
        if (input.pressed('jump')) this.pendingInput.jump = INPUT_BUFFER;
        if (input.pressed('fire')) this.pendingInput.fire = INPUT_BUFFER;
      }
      // 切界状态机放在 hitStop 之前：硬直期间只缓存，脱离硬直后自动消费
      if (global.Phase) global.Phase.update(this, input);
      if (this.warpCooldown > 0) this.warpCooldown--;
      if (this.shake > 0) this.shake--;
      this.updateFlyers();
      if (this.flash > 0) this.flash--;
      if (this.coinTimer > 0) {
        this.coinTimer--;
        if (this.coinTimer === 0) this.coinStreak = 0;
      }
      this.updateChain();
      if (this.hitStop > 0) { this.hitStop--; return; }
      if (this.status === 'dying') {
        this.statusTimer--;
        this.player.vy = Math.min(MAX_FALL, this.player.vy + GRAVITY);
        this.player.y += this.player.vy;
        this.updateParticles();
        this.updatePopups();
        if (this.statusTimer <= 0) this.game.onPlayerDead();
        return;
      }
      if (this.status === 'clearing') {
        this.statusTimer++;
        this.flagProgress = Math.min(1, this.flagProgress + 0.012);
        const p = this.player;
        p.vx = 0; p.vy = 0;
        p.y = Math.min(p.y + 1.1, (this.def.rows - 2) * T - p.h);
        p.x = E.lerp(p.x, this.flag.x - p.w - 2, 0.18);
        this.updateParticles();
        this.updatePopups();
        if (this.statusTimer > 95) this.game.onLevelClear(this);
        return;
      }

      this.timeLeft--;
      if (this.timeLeft <= 0) { this.killPlayer(); return; }

      this.updatePlatforms();
      if (global.Mechanics) global.Mechanics.update(this, input);
      this.updateCrumble();
      this.bumps = this.bumps.filter((b) => --b.t > 0);

      const p = this.player;
      if (this.phase && this.phase.eject) {
        // phase_eject 限速推出期间冻结玩家物理与致死判定，绝不因切界死亡
        this.updatePlatforms();
        this.updateEnemies();
        this.updateParticles();
        this.updatePopups();
        return;
      }
      p.update(this, input);
      if (global.Ult) global.Ult.update(this, input);
      if (this.pendingInput) {
        if (this.pendingInput.jump > 0) this.pendingInput.jump--;
        if (this.pendingInput.fire > 0) this.pendingInput.fire--;
      }
      if (p.onGround) {
        const min = global.Config ? global.Config.TUNING.comboBreakMin : 3;
        if (p.combo >= min && global.Config && global.Config.FEATURES.COMBO_BREAK_HINT) {
          const best = this.maxCombo || 0;
          this.addPopup(p.x + p.w / 2, p.y - 10,
            best > p.combo ? '连踩 x' + p.combo + ' · 最佳 x' + best : '连踩 x' + p.combo + ' 结束',
            '#ffb347');
        }
        p.combo = 0;
      }
      this.checkSprings();

      // 进度里程碑：持续给正向反馈
      const pct = Math.floor((p.x / (this.cols * T)) * 4);
      if (pct > this.progressStep && pct <= 3) {
        this.progressStep = pct;
        this.addScore(200, p.x + 6, p.y - 10);
        this.addPopup(p.x + 6, p.y - 22, (pct * 25) + '% 冲呀!', '#7ef08e', true);
        this.addParticles(p.x + 6, p.y, '#ffd84d', 10, 2.2);
        this.game.audio.play('checkpoint');
        if (this.game.onMilestone) this.game.onMilestone(pct * 25);
      }

      // 瓦片交互
      const c0 = Math.floor(p.x / T), c1 = Math.floor((p.x + p.w) / T);
      const r0 = Math.floor(p.y / T), r1 = Math.floor((p.y + p.h) / T);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          // 非激活层的收集物/机关不可交互（layer 决定 collectible 归属）
          if (this.map.inactive && this.map.inactive(c, r)) continue;
          const t = this.map.get(c, r);
          if (t === 'C' && E.aabb(p, { x: c * T + 3, y: r * T + 3, w: 10, h: 10 })) {
            this.map.set(c, r, '.');
            this.grantCoin(c, r);
          } else if (t === 'Y' && E.aabb(p, { x: c * T + 2, y: r * T + 2, w: 12, h: 12 })) {
            this.map.set(c, r, '.');
            p.hasKey = true;
            this.addPopup(c * T + 8, r * T, '钥匙!', '#ffd84d');
            this.game.audio.play('key');
          } else if (t === 'D' && p.hasKey && E.aabb(p, { x: c * T, y: r * T, w: T, h: T })) {
            this.map.set(c, r, '.');
            p.hasKey = false;
            this.addScore(500, c * T + 8, r * T);
            this.game.audio.play('door');
          } else if (t === 'H' && E.aabb(p, { x: c * T + 2, y: r * T, w: 12, h: T })) {
            if (!this.checkpoints.some((cp) => cp.col === c && cp.active)) {
              this.checkpoints.forEach((cp) => { cp.active = false; });
              const cp = this.checkpoints.find((x) => x.col === c);
              if (cp) cp.active = true;
              this.game.onCheckpoint(c, r);
              this.game.audio.play('checkpoint');
            }
          }
        }
      }

      // 管道传送
      if (this.warpCooldown === 0) {
        for (const w of this.warps) {
          const sx = w.from.col * T, sy = w.from.row * T;
          if (p.x + p.w > sx && p.x < sx + T && Math.abs((p.y + p.h) - sy) < 6 && p.onGround) {
            p.x = w.to.col * T;
            p.y = w.to.row * T - p.h;
            p.vx = 0; p.vy = 0;
            this.warpCooldown = 60;
            this.cameraX = E.clamp(p.x - E.WIDTH * 0.36, 0, Math.max(0, this.cols * T - E.WIDTH));
            this.game.audio.play('warp');
            this.addPopup(p.x, p.y - 8, w.bonus ? '奖励房!' : '传送!', '#7ef08e');
            break;
          }
        }
      }

      // 危险区或掉落
      if (p.y > E.HEIGHT + 20) { this.killPlayer(); return; }
      const hc0 = Math.floor((p.x + 2) / T), hc1 = Math.floor((p.x + p.w - 2) / T);
      const hr0 = Math.floor((p.y + 2) / T), hr1 = Math.floor((p.y + p.h - 1) / T);
      for (let r = hr0; r <= hr1; r++) {
        for (let c = hc0; c <= hc1; c++) {
          if (this.map.isHazard(c, r)) { this.killPlayer(); return; }
        }
      }

      // 终点旗杆（Boss 关需先击败 Boss）
      if (!this.flagLocked && p.x + p.w >= this.flag.x && p.x <= this.flag.x + 8 && p.y + p.h > this.flag.y + 4) {
        this.status = 'clearing';
        this.statusTimer = 0;
        this.addScore(Math.ceil(this.timeLeft / 60) * 10, p.x, p.y - 10);
        this.addShake(10, 2.5);
        this.addParticles(p.x + 6, p.y, '#ffd84d', 20, 3);
        this.game.audio.play('flag');
        this.game.audio.haptic(this.game.save.settings.haptic, 30);
      }

      this.updateProjectiles();
      this.updateBullets();
      this.updateEnemies();
      this.updateBoss();
      this.updatePowerups();
      this.updateParticles();
      this.updatePopups();

      const target = E.clamp(p.x - E.WIDTH * 0.36, 0, Math.max(0, this.cols * T - E.WIDTH));
      this.cameraX = E.lerp(this.cameraX, target, 0.14);

      // 卡住自检：长时间无法移动时给出自救提示（避免玩家以为界面失灵）
      if (Math.abs(p.x - this.lastX) < 0.05) {
        this.stuckFrames++;
        if (this.stuckFrames === 480 && this.game.onStuck) this.game.onStuck();
      } else {
        this.stuckFrames = 0;
        this.lastX = p.x;
      }
      // 局内增益钩子：放在固定步长末尾，能读到本帧碰撞后的真实状态
      if (global.AbyssBuffs) global.AbyssBuffs.update(this, input);
    }

    updatePlatforms() {
      for (const p of this.platforms) {
        if (p.layer && p.layer !== this.realm && p.layer !== 'both') continue;
        const oldX = p.x, oldY = p.y;
        if (p.baseX == null) p.baseX = p.x;
        if (p.baseY == null) p.baseY = p.y;
        const offset = Math.sin((this.frame * p.speed) / 42 + p.phase) * (p.range / 2);
        if (p.axis === 'y') p.y = p.baseY + offset;
        else p.x = p.baseX + offset;
        p.dx = p.x - oldX;
        p.dy = p.y - oldY;
      }
    }

    updateCrumble() {
      for (const [key, item] of this.crumbles) {
        item.t--;
        if (item.t <= 0) {
          this.map.set(item.col, item.row, '.');
          this.addParticles(item.col * T + 8, item.row * T + 8, '#b87b4a', 6, 1.8);
          this.crumbles.delete(key);
        }
      }
    }

    killEnemy(e, points) {
      e.dead = true;
      this.addScore(points || 200, e.x + 6, e.y);
      this.addParticles(e.x + 6, e.y + 6, '#ffffff', 6, 2);
      if (global.Ult) global.Ult.chargeStomp(this);
      this.game.audio.play('stomp');
      // 首次击败某类怪：图鉴收录提示（仅内存，不写存档）
      const BF = global.Config && global.Config.FEATURES;
      if (global.Bestiary && (!BF || BF.BESTIARY !== false) && e.type) {
        if (!this.seenKills) this.seenKills = {};
        if (!this.seenKills[e.type]) {
          this.seenKills[e.type] = true;
          const info = global.Bestiary.get(e.type);
          if (info) this.addPopup(e.x + 6, e.y - 14, '图鉴收录 · ' + info.name, '#9ad8ff', true);
        }
      }
    }

    updateProjectiles() {
      const CF = global.Config && global.Config.FEATURES;
      const tweaks = !CF || CF.COMBAT_TWEAKS !== false;
      const TU = (global.Config && global.Config.TUNING) || {};
      for (const f of this.projectiles) {
        const prevCy = Math.floor((f.y + f.h / 2) / T);
        if (f.deflectCd > 0) f.deflectCd--;
        f.x += f.vx;
        f.vy += f.gravity;
        f.y += f.vy;
        f.life--;
        const cx = Math.floor((f.x + f.w / 2) / T);
        const cy = Math.floor((f.y + f.h / 2) / T);
        if (this.map.isSolid(cx, cy)) {
          if (f.kind === 'orb') {
            if (this.map.isSolid(cx, prevCy)) { f.vx = -f.vx; f.x -= f.vx; }  // 撞墙反弹
            else { f.vy = -2.8; f.y = prevCy * T - f.h; }                     // 落地弹跳
            f.bounces++;
            if (f.bounces > 3) f.life = 0;
          } else {
            if (this.map.isSolid(cx, prevCy)) {                              // 撞墙即散
              f.life = 0;
              this.addParticles(f.x + 3, f.y + 3, '#ff9a3c', 4, 1.6);
            } else if (this.map.isSolid(cx, cy)) {                             // 贴地滑行
              f.y = prevCy * T - f.h;
              f.vy = 0;
            }
          }
        }
        if (f.x < this.cameraX - 20 || f.x > this.cameraX + E.WIDTH + 20) f.life = 0;
        // 火球可以打掉守门炮的子弹：让火力形态多一种用途
        if (tweaks && f.life > 0 && f.kind === 'fire' && this.bullets.length) {
          for (const b of this.bullets) {
            if (b.life <= 0 || !E.aabb(f, b)) continue;
            b.life = 0;
            f.life = 0;
            this.addPopup(b.x, b.y - 8, '挡下!', '#ffd84d');
            this.addParticles(b.x + 3, b.y + 3, '#ffd84d', 6, 2);
            this.game.audio.play('pop');
            break;
          }
          if (f.life <= 0) continue;
        }
        for (const e of this.enemies) {
          if (e.dead || e.state === 'squashed') continue;
          const weakOnly = f.kind === 'orb' && e.type !== 'walker' && e.type !== 'ghost';
          if (weakOnly) {
            // 硬壳/免疫怪：能量弹被弹开，而不是无声穿过（让规则可见）
            if (tweaks && (f.deflectCd || 0) <= 0 && E.aabb(f, e)) {
              f.vx = -f.vx;
              f.x += f.vx * 3;
              f.bounces = (f.bounces || 0) + 1;
              f.deflectCd = TU.orbDeflectCooldown || 6;
              if (f.bounces > (TU.orbDeflectMax || 3)) f.life = 0;
              this.addPopup(e.x + 6, e.y - 6, '免疫 · 弹开', '#9ad8ff');
              this.addParticles(e.x + 6, e.y + 6, '#9ad8ff', 4, 1.6);
              this.game.audio.play('bump');
            }
            continue;
          }
          if (E.aabb(f, e)) {
            this.killEnemy(e, f.kind === 'fire' ? 400 : 200);
            this.addPopup(e.x + 6, e.y - 6, f.kind === 'fire' ? '击退!' : '命中!', '#ffd84d');
            this.addShake(3, 1.8);
            if (f.kind === 'fire') {
              this.addParticles(e.x + 6, e.y + 6, '#ff9a3c', 10, 2.6);
              this.addShake(4, 2.2);
              this.addChain('fire');
            }
            this.game.audio.play('pop');
            f.life = 0;
            break;
          }
        }
        if (f.life > 0 && f.kind === 'fire' && this.boss && !this.boss.dead && E.aabb(f, this.boss)) {
          this.damageBoss();
          f.life = 0;
        }
      }
      this.projectiles = this.projectiles.filter((f) => f.life > 0);
    }

    updateBullets() {
      const p = this.player;
      for (const b of this.bullets) {
        b.x += b.vx;
        b.y += b.vy || 0; // 弹幕 Boss 的扇形/天降落弹需要纵向速度
        b.life--;
        if (this.map.isSolid(Math.floor((b.x + 3) / T), Math.floor((b.y + 3) / T))) b.life = 0;
        if (b.life > 0 && E.aabb(b, p)) { p.hurt(this); b.life = 0; }
      }
      this.bullets = this.bullets.filter((b) => b.life > 0);
    }

    updateEnemies() {
      const p = this.player;
      const hard = hardSpec();
      const contacts = []; // 硬规格：先收集全部接触，再按「先踩踏后致死、同帧单次」结算
      const hit = (e, canStomp) => {
        if (hard) { if (E.aabb(p, e)) contacts.push({ e, canStomp }); }
        else this.touchEnemy(e, canStomp);
      };
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (e.state === 'squashed') { e.timer--; continue; }

        if (e.type === 'snapper') {
          e.phase += 0.045;
          const near = Math.abs((e.x + 7) - (p.x + 6)) < 150;
          const emerge = near ? Math.max(0, Math.sin(e.phase)) : 0;
          e.y = e.baseY - emerge * 17;
          if (emerge > 0.15) hit(e, false);
          continue;
        }
        if (e.type === 'cannon') {
          e.timer--;
          if (e.timer <= 0 && Math.abs((e.x + 7) - (p.x + 6)) < 230) {
            e.timer = Math.round(150 * (this.periodScale || 1));
            const dir = p.x > e.x ? 1 : -1;
            this.bullets.push({ x: e.x + (dir > 0 ? 14 : -6), y: e.y + 5, w: 6, h: 6, vx: dir * 2.4, life: 160 });
          }
          hit(e, false);
          continue;
        }
        if (e.type === 'ghost') {
          e.phase += 0.04;
          e.x += e.vx;
          e.y = e.baseY + Math.sin(e.phase) * 18;
          if (e.x < e.homeX - 70 || e.x > e.homeX + 70) e.vx = -e.vx;
          hit(e, true);
          continue;
        }

        if (e.state === 'sliding') {
          e.vy += GRAVITY;
          const vx0 = e.vx;
          E.moveAndCollide(e, this.map, {
            onWall: () => {
              // moveAndCollide 回调前已把 vx 置 0，硬规格下用碰墙前速度折返
              e.vx = hard ? -vx0 : -e.vx;
              this.game.audio.play('bump');
            }
          });
          for (const other of this.enemies) {
            if (other !== e && !other.dead && other.state !== 'squashed' && E.aabb(e, other)) {
              this.killEnemy(other, 200);
              this.addChain('shell');
            }
          }
          if (this.boss && !this.boss.dead && E.aabb(e, this.boss)) this.damageBoss();
        } else {
          e.vy = Math.min(MAX_FALL, e.vy + GRAVITY);
          const vx0 = e.vx;
          E.moveAndCollide(e, this.map, {
            onWall: () => {
              e.vx = hard ? (vx0 > 0 ? -PATROL_SPEED : PATROL_SPEED) : -e.vx;
              e.facing = e.vx > 0 ? 1 : -1;
            }
          });
          if (e.state === 'walk' && e.onGround) {
            const ahead = e.vx > 0 ? Math.floor((e.x + e.w + 2) / T) : Math.floor((e.x - 2) / T);
            const below = Math.floor((e.y + e.h + 2) / T);
            if (!this.map.isSolid(ahead, below) && (!hard || TURN_ON_LEDGE)) {
              e.vx = -e.vx; e.facing = e.vx > 0 ? 1 : -1;
            }
          }
        }

        hit(e, true);
      }
      if (hard && contacts.length && this.status === 'playing' && !p.dead) {
        const stomp = contacts.find(({ e, canStomp }) => this.canStompEnemy(e, canStomp));
        const pick = stomp || contacts[0];
        this.touchEnemy(pick.e, pick.canStomp);
      }
      this.enemies = this.enemies.filter((e) => !e.dead && !(e.state === 'squashed' && e.timer <= 0));
    }

    // 踩踏判定：向下速度 > 0 且脚底落在敌人上沿 stompTolerancePx 以内
    canStompEnemy(e, canStomp) {
      const p = this.player;
      return !!(canStomp && e.type !== 'spiky' && p.vy > 0 &&
        (p.y + p.h - e.y) <= STOMP_TOLERANCE);
    }

    touchEnemy(e, canStomp) {
      const p = this.player;
      if (hardSpec()) {
        if (this.status !== 'playing' || p.dead) return;
        if (this.canStompEnemy(e, canStomp)) {
          p.combo++;
          if (p.combo > this.maxCombo) this.maxCombo = p.combo;
          const pts = 100 * Math.min(8, Math.pow(2, p.combo - 1));
          p.vy = -STOMP_BOUNCE;
          this.addScore(pts, e.x + 6, e.y - 4);
          if (p.combo >= 2) this.addPopup(e.x + 6, e.y - 14, '连踩 x' + p.combo + '!', '#ff6b2c', true);
          this.addParticles(e.x + 6, e.y + 6, '#ffffff', 7, 1.8);
          this.addShake(4, 2.2);
          this.game.audio.haptic(this.game.save.settings.haptic, 14);
          this.game.audio.play('stomp', 1 + Math.min(0.7, (p.combo - 1) * 0.12));
          this.addChain('stomp');
          if (global.Ult) global.Ult.chargeStomp(this);
          if (e.type === 'walker' || e.type === 'spiky' || e.type === 'ghost') { e.state = 'squashed'; e.timer = 24; }
          else { e.state = 'shell'; e.vx = 0; e.h = 14; }
          return;
        }
        // 非顶部下落接触即死：无敌闪烁、大体型、星力均不豁免；像素化消散后回检查点
        const pulse = ['#e8443c', '#d83c4c', '#ffd84d', '#ffffff'];
        for (let i = 0; i < 4; i++) {
          this.addParticles(p.x + p.w / 2, p.y + p.h / 2 + i * 3, pulse[i], 6, 2.6);
        }
        p.invuln = 0;
        p.starTimer = 0;
        p.big = false;
        p.fire = false;
        this.killPlayer();
        return;
      }
      if (p.starTimer > 0) { this.killEnemy(e, 200); return; }
      if (e.state === 'sliding') {
        if (Math.abs(e.vx) > 0.1 && e.x + e.w - p.x < 6) return; // 刚踢出的瞬间不反伤
        p.hurt(this);
        return;
      }
      const stomping = canStomp && e.type !== 'spiky' && p.vy > 0.2 && (p.y + p.h - e.y) <= 10;
      if (stomping) {
        p.combo++;
        if (p.combo > this.maxCombo) this.maxCombo = p.combo;
        const pts = 100 * Math.min(8, Math.pow(2, p.combo - 1));
        p.vy = E.Input.down('jump') ? -6.4 : -4.8;
        this.addScore(pts, e.x + 6, e.y - 4);
        if (p.combo >= 2) this.addPopup(e.x + 6, e.y - 14, '连踩 x' + p.combo + '!', '#ff6b2c', true);
        this.addParticles(e.x + 6, e.y + 6, '#ffffff', 7, 1.8);
        this.addShake(4, 2.2);
        this.game.audio.haptic(this.game.save.settings.haptic, 14);
        this.game.audio.play('stomp', 1 + Math.min(0.7, (p.combo - 1) * 0.12));
        this.addChain('stomp');
        if (global.Ult) global.Ult.chargeStomp(this);
        if (e.type === 'walker' || e.type === 'spiky' || e.type === 'ghost') { e.state = 'squashed'; e.timer = 24; }
        else if (e.state === 'shell') { e.state = 'sliding'; e.vx = (p.facing || 1) * 4.1; this.game.audio.play('kick'); }
        else { e.state = 'shell'; e.vx = 0; e.h = 14; }
      } else if (e.type === 'turtle' && e.state === 'shell' && Math.abs(e.vx) < 0.01) {
        e.state = 'sliding';
        e.vx = (p.facing || 1) * 4.1;
        this.game.audio.play('kick');
      } else {
        p.hurt(this);
      }
    }

    damageBoss() {
      const b = this.boss;
      if (!b || b.dead || b.invuln > 0) return;
      // 破绽只在指定界暴露；石像守卫须切界绕后，所有伤害来源统一走这里判定
      if (global.Mechanics && !global.Mechanics.canDamageBoss(this)) return;
      b.hp--;
      b.invuln = 60;
      this.addScore(500, b.x + 12, b.y);
      this.addPopup(b.x + 12, b.y - 8, '命中 BOSS!', '#ff6b2c', true);
      this.addParticles(b.x + 12, b.y + 12, '#ffd84d', 14, 3);
      this.addShake(8, 3.5);
      this.hitStop = 3;
      this.game.audio.haptic(this.game.save.settings.haptic, 35);
      this.game.audio.play('bosshit');
      if (b.hp <= 0) {
        b.dead = true;
        this.flagLocked = false;
        this.addScore(5000, b.x + 12, b.y - 10);
        this.addParticles(b.x + 12, b.y + 12, '#ff6b2c', 24, 3.4);
        this.game.audio.play('clear');
        if (this.game.onBossDefeated) this.game.onBossDefeated();
      }
    }

    updateBoss() {
      const b = this.boss;
      if (!b || b.dead) return;
      if (b.invuln > 0) b.invuln--;
      b.vy = Math.min(MAX_FALL, b.vy + GRAVITY);
      E.moveAndCollide(b, this.map, {
        onWall: () => { b.vx = -b.vx; b.facing = b.vx > 0 ? 1 : -1; },
        onLand: () => { b.timer++; }
      });
      b.timer--;
      if (b.onGround && b.timer <= 0) {
        b.timer = Math.round(110 * (this.periodScale || 1));
        b.vy = -6.0;
        this.bullets.push({ x: b.x + (b.facing > 0 ? 24 : -6), y: b.y + 14, w: 6, h: 6, vx: b.facing * 2.6, life: 150 });
      }
      const p = this.player;
      if (!E.aabb(p, b)) return;
      if (p.starTimer > 0) { this.damageBoss(); return; }
      const stomping = p.vy > 0.2 && (p.y + p.h - b.y) <= 12;
      if (stomping) { p.vy = -6.2; this.damageBoss(); }
      else p.hurt(this);
    }

    updatePowerups() {
      const p = this.player;
      for (const u of this.powerups) {
        if (u.taken) continue;
        if (u.emerge > 0) { u.emerge--; u.y -= 0.5; continue; }
        u.vy = Math.min(MAX_FALL, u.vy + GRAVITY);
        E.moveAndCollide(u, this.map, {
          onWall: () => { u.vx = -u.vx; },
          onLand: () => { if (u.type === 'star') u.vy = -4.6; }
        });
        if (E.aabb(p, u)) {
          if (u.type === 'mushroom') {
            if (!p.setBig(true, this.map)) continue;
            this.game.audio.play('powerup');
          } else if (u.type === 'fire') {
            if (!p.setFire(true, this.map)) continue;
            this.game.audio.play('powerup');
          } else if (u.type === 'star') {
            p.starTimer = 600;
            this.game.audio.play('powerup');
          } else if (u.type === '1up') {
            this.game.save.lives++;
            this.game.persist();
            this.game.audio.play('1up');
          }
          u.taken = true;
          this.addScore(1000, u.x + 6, u.y);
          const label = { mushroom: '变大啦!', fire: '火力全开!', star: '无敌星星!', '1up': '1UP!' }[u.type] || '强化!';
          this.addPopup(u.x + 6, u.y - 10, label, '#7ef08e', true);
          this.addParticles(u.x + 6, u.y + 6, '#ffd84d', 14, 2.4);
          this.addShake(6, 2.5);
          this.flash = 8;
        }
      }
      this.powerups = this.powerups.filter((u) => !u.taken && u.y < E.HEIGHT + 40);
    }

    updateParticles() {
      for (const pt of this.particles) {
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.12;
        pt.life--;
      }
      const alive = [];
      for (const pt of this.particles) {
        if (pt.life > 0) alive.push(pt);
        else if (F.OBJECT_POOL !== false) particlePool.release(pt);
      }
      this.particles = alive;
    }

    updatePopups() {
      for (const q of this.popups) { q.y -= 0.45; q.life--; }
      const alive = [];
      for (const q of this.popups) {
        if (q.life > 0) alive.push(q);
        else if (F.OBJECT_POOL !== false) popupPool.release(q);
      }
      this.popups = alive;
    }
  }

  global.Entities = { CHARACTERS, Player, World, makeParticle };
})(typeof window !== 'undefined' ? window : globalThis);
