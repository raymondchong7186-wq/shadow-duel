// Street Fighter 2.0 Battle Scene: Single-plane 2D Footsies, 0ms Local Prediction, P2P Sync & Arcade HUD
import { net } from './net.js';
import { sound } from './audio.js';
import { DualControls } from './controls.js';
import { drawPose } from './motion.js';
import { clamp } from './sfEngine.js';

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.gameData = null;
    this.syncAccum = 0;
    this.p2PredGrace = 0;
    this.p2PredState = '';
    this.p2PredMove = '';
  }

  init(data) {
    this.gameData = data.gameData;
  }

  create() {
    const sim = window.sfSession;
    const cfg = this.gameData.matchConfig;
    this.cameras.main.setBounds(0, 0, cfg.worldWidth, 720);
    this.syncAccum = this.p2PredGrace = 0;
    this.predictedSound = this.comboTimeout = null;
    this.lift = null;
    this.frameId = this.inputId = this.ack = 0;
    this.moves = [];
    this.ackAge = this.correction = 0;
    this.pendingJump = this.localJump = this.lastSent = null;
    this.sky = this.add.image(680, 0, 'bg_arena').setOrigin(0.5, 0).setScrollFactor(0.5, 1);
    this.deck = this.add.image(cfg.worldWidth / 2, 0, 'harbour').setOrigin(0.5, 0).setDepth(2);
    this.deck.setCrop(0, 0, cfg.worldWidth, 548);
    this.floor = this.add.image(cfg.worldWidth / 2, 0, 'harbour')
      .setOrigin(0.5, 0).setCrop(0, 548, cfg.worldWidth, 340).setDepth(2);
    this.motes = Array.from({ length: navigator.maxTouchPoints ? 10 : 28 }, (_, i) =>
      this.add.rectangle((i * 307) % cfg.worldWidth, 0, 3, 3, i % 3 ? 0xffb778 : 0x65efff)
        .setDepth(3).setBlendMode(Phaser.BlendModes.ADD));

    this.superDimmer = this.add.rectangle(640, 360, 1280, 720, 0x020617, 0.62)
      .setScrollFactor(0).setDepth(8).setVisible(false);

    this.charMap = {};
    for (const c of this.gameData.characters) this.charMap[c.id] = c;

    const mySlot = net.botMode ? 1 : (net.mySlot || 1);
    this.mySlot = mySlot;

    this.actors = {
      1: this._createActor(1, sim.fighters[1]),
      2: this._createActor(2, sim.fighters[2]),
    };

    this.projSprites = new Map();
    this.controls = new DualControls(this, this.charMap[sim.fighters[mySlot].charId] || this.gameData.characters[0]);
    this._buildHUD();
    this._wireNetwork();
    this.fixedUI = [this.hud, this.netBadge, this.bannerTxt, this.comboTxt, this.superDimmer,
      this.endModal, this.rematchBtn, this.rematchTxt, this.backBtn, this.backTxt]
      .map(item => ({ item, x: item.x }));
    this._layout();
    this.resizeObserver = new ResizeObserver(() => this._layout());
    this.resizeObserver.observe(document.getElementById('game-root'));
    this.events.once('shutdown', () => {
      this.resizeObserver.disconnect();
      if (this.scale.width !== 1280) this.scale.setGameSize(1280, 720);
      net.offAll('game_msg');
      net.offAll('peer_left');
    });

    this._renderAll(sim, 0.016, 0);
    if (sim.phase === 'round_intro') this._handleEvent({ type: 'round_start', round: sim.roundNum });
  }

  _layout() {
    const root = document.getElementById('game-root');
    const ratio = root.clientWidth / Math.max(1, root.clientHeight);
    const width = navigator.maxTouchPoints ? clamp(Math.round(360 * ratio) * 2, 1280, 2160) : 1280;
    if (this.scale.width !== width) this.scale.setGameSize(width, 720);
    const style = getComputedStyle(root);
    const edge = Math.max(...['--edge-left','--edge-right'].map(k => parseFloat(style.getPropertyValue(k)) || 0));
    const inset = Math.max(0, Math.ceil(edge * width / root.clientWidth) - 26);
    this.controls.layout(width, inset);
    this.extra = (width - 1280) / 2;
    for (const { item, x } of this.fixedUI) item.x = x + this.extra;
    this.superDimmer.setDisplaySize(width, 720);
    this.endModal.list[0].setDisplaySize(width, 720);
    this.lift = null;
  }

  _createActor(slot, f) {
    const cfg = this.charMap[f.charId] || this.gameData.characters[0];
    const groundY = this.gameData.matchConfig.groundY;
    const isMe = slot === this.mySlot;
    const ringCol = isMe ? 0x22d3ee : 0xf43f5e;

    const shadow = this.add.ellipse(f.x, groundY + 6, 78, 18, 0x020617, 0.58).setDepth(5);
    const idRing = this.add.ellipse(f.x, groundY + 6, 88, 22, ringCol, 0)
      .setStrokeStyle(2, ringCol, 0.85).setDepth(6);
    const sprite = this.add.sprite(f.x, groundY - f.y, cfg.spriteKey)
      .setScale(2.85).setOrigin(0.5, 0.92).setDepth(10 + slot);
    sprite.play(`${cfg.spriteKey}_idle`);

    const armorGlow = this.add.ellipse(f.x, groundY - 68, 100, 130, 0xf59e0b, 0.22)
      .setStrokeStyle(3, 0xfbbf24, 0.9).setVisible(false).setDepth(9);

    const ghosts = [0, 1].map(() => this.add.image(0, 0, cfg.spriteKey)
      .setScale(2.85).setOrigin(0.5, 0.92).setDepth(9).setTint(ringCol).setVisible(false));
    const swipe = this.add.graphics().setDepth(12);
    const reflection = this.add.image(0, 0, cfg.spriteKey).setOrigin(0.5, 0.08)
      .setFlipY(true).setScale(2.85, 1.05).setDepth(4).setTint(0xaab3ed);
    return { slot, cfg, swipe, ghosts, nextGhost: 0, reflection, shadow, idRing, sprite, armorGlow, trailHp: f.hp, trailHold: 0, lastAnim: '' };
  }

  _buildHUD() {
    this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(400);
    this.hud.add(this.add.rectangle(640, 48, 1250, 84, 0x090d1a, 0.78).setStrokeStyle(2, 0x334155));

    this.timerBg = this.add.circle(640, 42, 30, 0x1e293b, 0.96).setStrokeStyle(3, 0xfacc15);
    this.timerTxt = this.add.text(640, 42, '60', { fontSize: '26px', fontStyle: 'bold', color: '#f8fafc' }).setOrigin(0.5);
    this.roundBadge = this.add.text(640, 79, '第 1 局 · BO3', { fontSize: '11px', fontStyle: 'bold', color: '#cbd5e1' }).setOrigin(0.5);
    this.hud.add([this.timerBg, this.timerTxt, this.roundBadge]);

    this.p1Dots = [
      this.add.circle(576, 70, 7, 0x334155).setStrokeStyle(2, 0x38bdf8),
      this.add.circle(554, 70, 7, 0x334155).setStrokeStyle(2, 0x38bdf8),
    ];
    this.p2Dots = [
      this.add.circle(704, 70, 7, 0x334155).setStrokeStyle(2, 0xf43f5e),
      this.add.circle(726, 70, 7, 0x334155).setStrokeStyle(2, 0xf43f5e),
    ];
    this.hud.add([...this.p1Dots, ...this.p2Dots]);

    this.hudPlayers = {};
    for (const slot of [1, 2]) {
      const f = window.sfSession.fighters[slot];
      const cfg = this.charMap[f.charId] || this.gameData.characters[0];
      const isLeft = slot === 1;
      const barW = 460;
      const barX = isLeft ? 75 : 1205;
      const ox = isLeft ? 0 : 1;

      const labelName = slot === 1 ? (net.p1Name || cfg.name) : (net.botMode ? 'AI陪练' : (net.p2Name || cfg.name));
      const nameLbl = this.add.text(barX, 9, `${slot === this.mySlot ? '[我] ' : ''}${labelName} · ${cfg.name}`, {
        fontSize: '18px', fontStyle: 'bold', color: isLeft ? '#7dd3fc' : '#fda4af',
      }).setOrigin(ox, 0);

      const hpBg = this.add.rectangle(barX, 42, barW, 20, 0x1e293b).setOrigin(ox, 0.5).setStrokeStyle(2, 0x475569);
      const hpTrail = this.add.rectangle(barX, 42, barW, 16, 0xfef08a).setOrigin(ox, 0.5);
      const hpFill = this.add.rectangle(barX, 42, barW, 16, isLeft ? 0x22c55e : 0xef4444).setOrigin(ox, 0.5);

      // 4-Bar Super Meter
      const bars = [];
      for (let i = 0; i < 4; i++) {
        const bx = isLeft ? (barX + i * 74) : (barX - i * 74);
        const bg = this.add.rectangle(bx, 68, 68, 12, 0x1e293b).setOrigin(ox, 0.5).setStrokeStyle(1, 0x64748b);
        const fill = this.add.rectangle(bx, 68, 66, 10, 0x38bdf8).setOrigin(ox, 0.5);
        bars.push({ bg, fill });
        this.hud.add([bg, fill]);
      }

      this.hud.add([nameLbl, hpBg, hpTrail, hpFill]);
      this.hudPlayers[slot] = { barW, hpTrail, hpFill, bars };
    }

    this.netBadge = this.add.text(24, 96, '', {
      fontSize: '12px', fontStyle: 'bold', color: '#6ee7b7', backgroundColor: '#0f172a', padding: { x: 8, y: 4 },
    }).setScrollFactor(0).setDepth(420);

    this.bannerTxt = this.add.text(640, 240, '', {
      fontSize: '54px', fontStyle: 'bold', color: '#facc15', stroke: '#070a14', strokeThickness: 8,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(450).setVisible(false);

    this.comboTxt = this.add.text(90, 145, '', {
      fontSize: '28px', fontStyle: 'bold', color: '#fb923c', stroke: '#070a14', strokeThickness: 6,
    }).setScrollFactor(0).setDepth(450).setVisible(false);

    // Match Over Modal
    this.endModal = this.add.container(0, 0).setScrollFactor(0).setDepth(600).setVisible(false);
    const modalBg = this.add.rectangle(640, 360, 560, 320, 0x0f172a, 0.95).setStrokeStyle(3, 0xf97316);
    this.endTitle = this.add.text(640, 245, 'VICTORY!', { fontSize: '42px', fontStyle: 'bold', color: '#facc15' }).setOrigin(0.5);
    this.endStats = this.add.text(640, 325, '', { fontSize: '17px', color: '#e2e8f0', align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    const keys = this.add.text(640, 394, 'Enter / 空格  再来一局       Esc  返回大厅', {
      fontSize: '21px', fontStyle: 'bold', color: '#7dd3fc',
    }).setOrigin(0.5);
    this.endKeys = keys;
    this.endModal.add([this.add.rectangle(640, 360, 1280, 720, 0x05081a, 0.52),
      modalBg, this.endTitle, this.endStats, keys]);

    this.rematchBtn = this.add.rectangle(525, 462, 180, 56, 0xea580c).setStrokeStyle(2, 0xfef08a)
      .setScrollFactor(0).setDepth(605).setInteractive({ useHandCursor: true }).setVisible(false);
    this.rematchTxt = this.add.text(525, 462, '再来一局', { fontSize: '20px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(606).setVisible(false);
    this.backBtn = this.add.rectangle(755, 462, 180, 56, 0x334155).setStrokeStyle(2, 0x94a3b8)
      .setScrollFactor(0).setDepth(605).setInteractive({ useHandCursor: true }).setVisible(false);
    this.backTxt = this.add.text(755, 462, '返回大厅', { fontSize: '20px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(606).setVisible(false);

    this.input.keyboard?.on('keydown', e => {
      if (e.repeat || window.sfSession?.phase !== 'match_over') return;
      if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) {
        e.preventDefault();
        this.rematchBtn.emit('pointerdown');
      } else if (e.code === 'Escape') {
        document.getElementById('btn-leave-room').click();
      }
    });
    this.rematchBtn.on('pointerdown', () => {
      if (window.sfSession?.phase !== 'match_over') return;
      sound.unlock();
      if (net.botMode || this.mySlot === 1) {
        window.sfSession.requestRematch();
        if (!net.botMode) net.sendGame({ t: 'state', s: window.sfSession.exportState() });
        this.scene.start('LobbyScene');
      } else {
        this.rematchTxt.setText('已请求重赛…');
        net.sendGame({ t: 'rematch' });
      }
    });
    this.backBtn.on('pointerdown', () => {
      document.getElementById('btn-leave-room').click();
    });
  }

  _wireNetwork() {
    net.offAll('peer_left');
    net.offAll('game_msg');

    net.on('peer_left', () => {
      this._setEndModalVisible(false);
      window.sfSession = null;
      this.scene.start('LobbyScene');
    });

    net.on('game_msg', (msg) => {
      const sim = window.sfSession;
      if (!sim) return;

      if (this.mySlot === 1) {
        if (msg.t === 'inp') {
          // Capture the stick direction of each press before a newer packet arrives.
          if (msg.id && msg.id <= this.ack) return;
          this.ack = msg.id || 0;
          this.ackAge = 0;
          // A fast upward flick and release can arrive within one host frame.
          if (msg.jy < -.45) this.pendingJump = { x: msg.jx, ttl: .15 };
          sim.setInput(2, msg.jx, msg.jy, msg.pr);
        } else if (msg.t === 'rematch' && sim.phase === 'match_over') {
          sim.requestRematch();
          net.sendGame({ t: 'state', s: sim.exportState() });
          this.scene.start('LobbyScene');
        }
      } else {
        if (msg.t === 'state') {
          if (msg.frame && msg.frame <= this.frameId) return;
          this.frameId = msg.frame || 0;
          const snap = msg.s;
          // 0ms Local Prediction Reconciliation for P2's own fighter:
          // Keep smooth visual interpolation if delta X is tiny during walking, snap if hit/skill/large diff
          const { x, y, vx, vy, state, stateTimer, stateDuration } = sim.fighters[2];
          const prevMe = { x, y, vx, vy, state, stateTimer, stateDuration };
          sim.importState(snap);
          if (sim.phase === 'char_select') {
            this.scene.start('LobbyScene');
            return;
          }
          const authMe = sim.fighters[2];
          if (authMe.state === 'attack' && this.p2PredGrace > 0 && authMe.moveId === this.p2PredMove) {
            authMe.stateTimer = Math.max(authMe.stateTimer, prevMe.stateTimer);
          }
          const isStunned = authMe.state === 'hitstun' || authMe.state === 'blockstun' || authMe.state === 'knockdown';
          const jump = this.localJump;
          const airborne = authMe.state === 'jump' || (authMe.state === 'attack' && authMe.moveId === 'airAtk');
          const waiting = jump && (msg.ack ?? 0) < jump.id && jump.age < .5 &&
            ['idle','walk','crouch','block_crouch'].includes(authMe.state);
          if (jump && sim.phase === 'fighting' && (waiting || airborne)) {
            // Stay on the locally integrated arc. A late snapshot must not
            // replay takeoff or lift a player who just landed a second time.
            if (waiting) authMe.state = 'jump';
            authMe.y = prevMe.y;
            authMe.vy = prevMe.vy;
            authMe.x = Math.abs(prevMe.x - authMe.x) < 120 ? prevMe.x : authMe.x;
            authMe.vx = prevMe.vx;
          } else {
            this.localJump = null;
          }
          this.correction = 0;
          const free = ['idle','walk','crouch','block_crouch'];
          if (sim.phase === 'fighting' && !sim.hitstopTimer && free.includes(authMe.state) &&
              (free.includes(prevMe.state) || this.p2PredGrace > 0)) {
            // Replay only the movement not yet simulated by the host. Its
            // clock starts at receipt of the acknowledged direction change.
            const index = this.moves.findIndex(m => m.id === msg.ack);
            if (index >= 0) {
              const now = performance.now();
              let target = authMe.x;
              let from = Math.max(now - 450, this.moves[index].time + 1000 * (msg.age || 0));
              for (let i = index; i < this.moves.length; i++) {
                const until = this.moves[i+1]?.time ?? now;
                target += this.moves[i].speed * Math.max(0, until - from) / 1000;
                from = Math.max(from, until);
              }
              if (Math.abs(target - x) < 130) {
                this.correction = target - x;
                authMe.x = x;
                if (free.includes(state)) authMe.state = state;
                authMe.moveId = prevMe.state === 'attack' ? this.p2PredMove : '';
                authMe.stateTimer = stateTimer;
                authMe.stateDuration = stateDuration;
              }
            }
          }
          if (isStunned || authMe.state === 'attack' || authMe.state.startsWith('skill') || authMe.state === 'super') {
            this.p2PredGrace = 0;
          } else if (this.p2PredGrace > 0 && (authMe.state === 'idle' || authMe.state === 'walk' || authMe.state === 'crouch')) {
            authMe.state = this.p2PredState;
            authMe.moveId = this.p2PredMove;
            authMe.stateTimer = prevMe.stateTimer;
            authMe.stateDuration = prevMe.stateDuration;
            if (prevMe.y > 0) {
              authMe.y = prevMe.y;
              authMe.vy = prevMe.vy;
            }
          }
          if (snap.ev && snap.ev.length) {
            for (const ev of snap.ev) this._handleEvent(ev);
          }
        }
      }
    });
  }

  _handleEvent(ev) {
    const groundY = this.gameData.matchConfig.groundY;
    if (ev.type === 'hit') {
      sound.playHit(ev.shake);
      // Short directional recoil; repeated light hits shouldn't rattle the HUD.
      if (ev.shake >= 5) this.cameras.main.shake(ev.shake >= 9 ? 108 : 65,
        { x: ev.shake * 0.00052, y: ev.shake * 0.00034 });
      const impact = this.add.sprite(ev.x, groundY - ev.y, 'spark')
        .setScale(ev.shake >= 5 ? 5 : 3.25).setDepth(301).setBlendMode(Phaser.BlendModes.ADD);
      impact.play('impact').once('animationcomplete', () => impact.destroy());
      const actor = this.actors[ev.target];
      if (actor) {
        actor.sprite.setTintFill(0xffffff);
        this.time.delayedCall(55, () => actor.sprite.clearTint());
      }
      const sp = this.add.sprite(ev.x, groundY - ev.y, 'vfx_sheet', 12).setScale(1.75).setDepth(300);
      sp.play('vfx_hit');
      sp.once('animationcomplete', () => sp.destroy());

      const dmgTxt = this.add.text(ev.x + (ev.target === 2 ? 32 : -32), groundY - ev.y - 54, `-${ev.damage}`, {
        fontSize: ev.damage >= 90 ? '24px' : '18px', fontStyle: 'bold',
        color: ev.damage >= 90 ? '#facc15' : '#ffffff', stroke: '#070a14', strokeThickness: 4,
      }).setOrigin(0.5).setDepth(420);
      this.tweens.add({ targets: dmgTxt, y: dmgTxt.y - 36, alpha: 0, duration: 480, onComplete: () => dmgTxt.destroy() });

      if (ev.combo >= 2) {
        this.comboTimeout?.remove();
        this.comboTimeout = this.time.delayedCall(850, () => this.comboTxt.setVisible(false));
        this.comboTxt.setText(`${ev.combo} HIT!`).setVisible(true).setScale(1.22);
        this.tweens.add({ targets: this.comboTxt, scale: 1, duration: 110 });
      }
    } else if (ev.type === 'block') {
      sound.playBlock();
      const sp = this.add.sprite(ev.x, groundY - ev.y, 'vfx_sheet', 16).setScale(1.85).setDepth(300);
      sp.play('vfx_block');
      sp.once('animationcomplete', () => sp.destroy());
      const blkTxt = this.add.text(ev.x, groundY - ev.y - 26, ev.chip > 0 ? `防御 -${ev.chip}` : '完美防御!', {
        fontSize: '15px', fontStyle: 'bold', color: '#38bdf8', stroke: '#070a14', strokeThickness: 4,
      }).setOrigin(0.5).setDepth(420);
      this.tweens.add({ targets: blkTxt, y: blkTxt.y - 28, alpha: 0, duration: 420, onComplete: () => blkTxt.destroy() });
    } else if (ev.type === 'sfx') {
      if (this.mySlot === 2 && ev.slot === 2 && this.predictedSound === ev.kind &&
          this.time.now - this.predictedAt < 240) {
        this.predictedSound = null;
        return;
      }
      if (ev.kind === 'whoosh') sound.playWhoosh(false);
      else if (ev.kind === 'heavy_whoosh') sound.playWhoosh(true);
      else if (ev.kind === 'jump') sound.playJump();
      else if (ev.kind === 'skill') sound.playSkill();
      else if (ev.kind === 'super') sound.playSuper();
      else if (ev.kind === 'reversal') sound.playReversal();
    } else if (ev.type === 'vfx') {
      const animMap = { flame: 'vfx_flame', rapid_kicks: 'vfx_kicks', dust: 'vfx_dust', reversal: 'vfx_rev' };
      const sp = this.add.sprite(ev.x, groundY - ev.y, 'vfx_sheet', 12)
        .setScale(ev.kind === 'reversal' ? 2.6 : 2.1).setFlipX((ev.facing || 1) < 0).setDepth(290);
      sp.play(animMap[ev.kind] || 'vfx_hit');
      sp.once('animationcomplete', () => sp.destroy());
    } else if (ev.type === 'super_flash') {
      this.superDimmer.setVisible(true);
      this.bannerTxt.setText(ev.name).setColor('#38bdf8').setVisible(true).setScale(1.15);
      this.time.delayedCall(620, () => {
        this.superDimmer.setVisible(false);
        if (window.sfSession?.phase === 'fighting') this.bannerTxt.setVisible(false);
      });
    } else if (ev.type === 'round_start') {
      this._setEndModalVisible(false);
      this.comboTxt.setVisible(false);
      this.bannerTxt.setText(`ROUND ${ev.round} · FIGHT!`).setColor('#facc15').setVisible(true).setScale(1.1);
      this.time.delayedCall(1100, () => this.bannerTxt.setVisible(false));
    } else if (ev.type === 'ko') {
      sound.playKO();
      const label = ev.reason === 'draw' ? 'DRAW!' : (ev.reason === 'timeover' ? 'TIME OVER!' : 'K.O.!');
      this.bannerTxt.setText(label).setColor('#f43f5e').setVisible(true).setScale(1.25);
    }
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    const sim = window.sfSession;
    if (!sim) return;

    this.controls.setEnabled(sim.phase !== 'match_over');
    const myInp = this.controls.consumeInput();

    if (net.botMode || this.mySlot === 1) {
      // Host / Solo Authoritative simulation at full 60fps
      sim.setInput(1, myInp.jx, myInp.jy, myInp.presses);
      const stick = sim.fighters[2].input;
      const x = stick.jx, y = stick.jy;
      if (this.pendingJump && sim.phase === 'fighting') {
        stick.jx = this.pendingJump.x;
        stick.jy = -1;
        this.pendingJump.ttl -= dt;
      }
      const evs = sim.step(dt);
      if (!net.botMode) { stick.jx = x; stick.jy = y; }
      if (!sim.hitstopTimer || this.pendingJump?.ttl <= 0 || sim.phase !== 'fighting') this.pendingJump = null;
      for (const ev of evs) this._handleEvent(ev);

      if (!net.botMode) {
        this.ackAge += dt;
        this.syncAccum += dt;
        if (this.syncAccum >= 1 / 30 || evs.length > 0 || this.ackAge === dt && (stick.jx !== this.lastDir || stick.jy !== this.lastY)) {
          this.syncAccum = Math.max(0, this.syncAccum - 1 / 30);
          this.lastDir = stick.jx;
          this.lastY = stick.jy;
          net.sendGame({ t: 'state', age: this.ackAge, frame: ++this.frameId, ack: this.ack, s: sim.exportState() });
        }
      }
    } else {
      // P2 Guest: send input immediately AND apply 0ms local prediction to P2's own fighter!
      this.p2PredGrace = Math.max(0, this.p2PredGrace - dt);
      if (sim.phase === 'fighting') {
        const me = sim.fighters[2];
        const c = this.charMap[me.charId] || this.gameData.characters[0];

        if (this.localJump) this.localJump.age += dt;
        const shift = this.correction * (1 - Math.exp(-10 * dt));
        this.correction -= shift;
        me.x = clamp(me.x + shift, 70, 1370);
        let speed = 0;
        if (this.p2PredGrace > 0 && me.state === 'attack') {
          me.stateTimer = Math.min(c[me.moveId].startup, me.stateTimer + dt);
        }
        if (!sim.hitstopTimer && (me.y > 0 || me.vy !== 0)) {
          me.vy -= this.gameData.matchConfig.gravity * dt;
          me.y = Math.max(0, me.y + me.vy * dt);
          if (this.localJump) me.x = clamp(me.x + me.vx * dt, 70, 1370);
          if (me.y <= 0) { me.y = 0; me.vy = 0; }
        }

        // Instant 0ms local feedback on P2's own movement, jump, crouch, and attack sounds!
        if (!sim.hitstopTimer && ['idle', 'walk', 'crouch', 'block_crouch'].includes(me.state)) {
          if (myInp.jy < -0.45 && me.y <= 0 && !myInp.presses.length) {
            this.localJump = { id: this.inputId + 1, age: 0 };
            me.y = 2;
            me.vx = Math.sign(myInp.jx) * c.jumpVx;
            me.vy = c.jumpVy;
            me.state = 'jump';
            this.p2PredGrace = 0;
            this.p2PredMove = '';
            this.predictedSound = 'jump';
            this.predictedAt = time;
            sound.playJump();
          } else if (myInp.jy > 0.45) {
            me.state = 'crouch';
          } else if (Math.abs(myInp.jx) > 0.2) {
            const fwd = Math.sign(myInp.jx) === me.facing;
            speed = Math.sign(myInp.jx) * (fwd ? c.walkFwd : c.walkBack);
            const other = sim.fighters[1];
            const limit = other.x + Math.sign(me.x - other.x) * 56;
            let dest = me.x + speed * dt;
            if (me.y < 36 && other.y < 36 && Math.abs(dest - other.x) < 56) dest = limit;
            me.x = clamp(dest, Math.max(70, other.x - 960), Math.min(1370, other.x + 960));
            me.vx = speed;
            me.state = 'walk';
          } else {
            me.state = 'idle';
          }
          if (myInp.presses.includes('lp')) {
            me.stateTimer = 0;
            me.state = 'attack';
            me.moveId = 'lp';
            this.p2PredGrace = 0.45;
            this.p2PredState = 'attack';
            this.p2PredMove = 'lp';
            sound.playWhoosh(false);
          } else if (myInp.presses.includes('hk')) {
            me.stateTimer = 0;
            me.state = 'attack';
            me.moveId = myInp.jy > 0.45 ? 'sweep' : 'hk';
            this.p2PredGrace = 0.45;
            this.p2PredState = 'attack';
            this.p2PredMove = me.moveId;
            sound.playWhoosh(true);
          }
          if (me.state === 'attack') {
            this.predictedSound = me.moveId === 'lp' ? 'whoosh' : 'heavy_whoosh';
            this.predictedAt = time;
            const m = c[me.moveId];
            me.stateDuration = m.startup + m.active + m.recovery;
          }
        }
        const { jx, jy, presses: pr } = myInp;
        if (pr.length || this.lastSent?.jx !== jx || this.lastSent?.jy !== jy ||
            time - this.lastSent.time >= 100 || this.localJump?.age === 0) {
          net.sendGame({ t: 'inp', id: ++this.inputId, jx, jy, pr });
          this.moves.push({ id: this.inputId, speed, time: performance.now() });
          if (this.moves.length > 40) this.moves.shift();
          this.lastSent = { jx, jy, time };
        }
      } else {
        this.lastSent = this.localJump = null;
        this.moves.length = this.correction = 0;
      }
    }

    this._renderAll(sim, dt, time);
  }

  _renderAll(sim, dt, time) {
    const f1 = sim.fighters[1];
    const f2 = sim.fighters[2];
    const cfg = this.gameData.matchConfig;
    const groundY = cfg.groundY;

    const camCenter = Phaser.Math.Clamp((f1.x + f2.x) / 2, 640, cfg.worldWidth - 640);
    const cam = this.cameras.main;
    cam.scrollX = Phaser.Math.Linear(cam.scrollX, camCenter - 640 - this.extra, 1 - Math.exp(-16 * dt));
    // Raise the playfield on phones so both thumbs stay below the fighters.
    const lift = this.controls.touchVisible ? 168 : 0;
    if (this.lift !== lift) {
      this.lift = lift;
      cam.setBounds(-this.extra, 0, cfg.worldWidth + this.extra * 2, 720 + lift);
      cam.scrollX = camCenter - 640 - this.extra;
      const stretch = 1 + 2 * this.extra / cfg.worldWidth;
      this.floor.setScale(stretch, 1);
      cam.scrollY = lift;
      this.sky.setTexture(lift ? 'sky_touch' : 'bg_arena').setPosition(680 + this.extra / 2, lift).setScale(stretch, 1);
      this.deck.setY(lift).setScale(stretch, 1 - lift / 548);
    }
    this.motes.forEach((dot, i) => {
      const age = (i * 0.37 + time * 0.00016) % 1;
      dot.setY(560 - age * 275).setAlpha(Math.sin(age * Math.PI) * 0.68);
    });

    for (const slot of [1, 2]) {
      const a = this.actors[slot];
      const f = sim.fighters[slot];
      // Render the remote opponent between network updates without changing combat state.
      const smooth = this.mySlot === 2 && slot === 1 && sim.phase === 'fighting' &&
        !sim.hitstopTimer && Math.abs(a.sprite.x - f.x) < 70 && Math.abs(groundY - a.sprite.y - f.y) < 70;
      const mix = smooth ? 1 - Math.exp(-47 * dt) : 1;
      const px = a.sprite.x + (f.x - a.sprite.x) * mix;
      const py = a.sprite.y + (groundY - f.y - a.sprite.y) * mix;
      drawPose(a, f, time, sim.hitstopTimer > 0);
      a.sprite.setPosition(px, py);
      a.swipe.setPosition(px, py);
      a.reflection.setFrame(a.sprite.frame.name).setFlipX(f.facing < 0)
        .setPosition(px, groundY + 3 + f.y * 0.35).setAlpha(Math.max(0, 0.17 - f.y / 680));
      a.sprite.setFlipX(f.facing < 0);

      const sc = Math.max(0.45, 1.0 - f.y / 320);
      a.shadow.setPosition(px, groundY + 6).setScale(sc);
      a.idRing.setPosition(px, groundY + 6).setScale(sc);
      a.armorGlow.setPosition(px, py - 68).setVisible(f.armorTimer > 0);
      a.sprite.setAlpha(f.invTimer > 0 ? 0.86 + Math.sin(time * 0.045) * 0.12 : 1);

      const hpHud = this.hudPlayers[slot];
      const ratio = Phaser.Math.Clamp(f.hp / f.maxHp, 0, 1);
      hpHud.hpFill.setDisplaySize(hpHud.barW * ratio, 16);

      if (a.trailHp > f.hp) {
        a.trailHold += dt;
        if (a.trailHold > 0.24) a.trailHp = Math.max(f.hp, a.trailHp - f.maxHp * 0.55 * dt);
      } else {
        a.trailHp = f.hp;
        a.trailHold = 0;
      }
      hpHud.hpTrail.setDisplaySize(hpHud.barW * Phaser.Math.Clamp(a.trailHp / f.maxHp, 0, 1), 16);

      if (hpHud.energy === f.energy) continue;
      hpHud.energy = f.energy;
      for (let i = 0; i < 4; i++) {
        const b = hpHud.bars[i];
        const seg = Phaser.Math.Clamp((f.energy - i * 25) / 25, 0, 1);
        b.fill.setDisplaySize(66 * seg, 10);
        b.fill.setFillStyle(f.energy >= 100 ? 0xfacc15 : 0x38bdf8);
      }
    }

    // Projectiles
    const active = new Set();
    for (const p of sim.projectiles) {
      active.add(p.uid);
      let sp = this.projSprites.get(p.uid);
      if (!sp) {
        sp = this.add.sprite(p.x, groundY - p.y, 'vfx_sheet', 0)
          .setScale(p.kind === 'super_beam' ? 2.6 : 1.75).setDepth(280);
        sp.play(p.kind === 'super_beam' ? 'vfx_super' : 'vfx_wave');
        this.projSprites.set(p.uid, sp);
      }
      sp.setPosition(p.x, groundY - p.y).setFlipX(p.facing < 0);
    }
    for (const [uid, sp] of this.projSprites.entries()) {
      if (!active.has(uid)) {
        sp.destroy();
        this.projSprites.delete(uid);
      }
    }

    // Phaser setColor uploads a new text texture, even if the color didn't change.
    const seconds = String(Math.ceil(sim.roundTimer));
    if (this.timerTxt.text !== seconds) {
      this.timerTxt.setText(seconds).setColor(sim.roundTimer <= 10 ? '#f43f5e' : '#f8fafc');
    }
    this.roundBadge.setText(`第 ${sim.roundNum} 局 · BO3`);
    this.p1Dots.forEach((d, i) => d.setFillStyle(i < sim.p1Wins ? 0x38bdf8 : 0x334155));
    this.p2Dots.forEach((d, i) => d.setFillStyle(i < sim.p2Wins ? 0xf43f5e : 0x334155));
    const badge = net.botMode ? '单人练习 · 本地' : net.rtcReady ?
      `P2P 直连 · ${net.pingMs ? net.pingMs + ' ms' : '测速中'}` : '服务器中继';
    if (this.netBadge.text !== badge) {
      this.netBadge.setText(badge).setColor(net.botMode || net.rtcReady ? '#6ee7b7' : '#fbbf24');
    }

    this.controls.updateVisualState(sim.fighters[this.mySlot], time);

    if (sim.phase === 'match_over' && !this.endModal.visible) {
      this.bannerTxt.setVisible(false);
      this._setEndModalVisible(true);
      const iWon = sim.winnerSlot === this.mySlot;
      this.endTitle.setText(iWon ? '获胜！VICTORY' : '惜败！DEFEAT').setColor(iWon ? '#facc15' : '#94a3b8');
      this.endStats.setText(
        `最终比分：P1 (${sim.p1Wins}) : (${sim.p2Wins}) P2\n` +
        `P1 总伤害 ${Math.round(f1.totalDamage)} · 最大连击 ${f1.maxCombo} HIT\n` +
        `P2 总伤害 ${Math.round(f2.totalDamage)} · 最大连击 ${f2.maxCombo} HIT`
      );
    }
  }

  _setEndModalVisible(v) {
    this.controls.setEnabled(!v);
    this.endKeys.setVisible(!this.controls.touchVisible);
    this.endModal.setVisible(v);
    this.rematchBtn.setVisible(v);
    this.rematchTxt.setVisible(v);
    this.backBtn.setVisible(v);
    this.backTxt.setVisible(v);
  }
}
