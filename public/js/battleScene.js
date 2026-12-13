// Main 2.5D Battle Scene: Z-order sorting, hitstop, shake, white flash, damage-trail HP, 4-bean HUD & BO3 rematch
import { net } from './net.js';
import { sound } from './audio.js';
import { DualControls } from './controls.js';

export class BattleScene extends Phaser.Scene {
  constructor() {
    super('BattleScene');
    this.gameData = null;
    this.latestState = null;
    this.inputTimer = 0;
    this.prevBeans = { 1: 0, 2: 0 };
  }

  init(data) {
    this.gameData = data.gameData;
    this.latestState = data.initialState;
  }

  create() {
    const worldW = this.gameData.matchConfig.worldWidth;
    this.cameras.main.setBounds(0, 0, worldW, 720);
    this.add.image(worldW / 2, 360, 'bg_arena').setDepth(0);

    // Darkening overlay for Ultimates
    this.ultDimmer = this.add.rectangle(640, 360, 1280, 720, 0x020617, 0.58)
      .setScrollFactor(0).setDepth(260).setVisible(false);

    this.charMap = {};
    for (const c of this.gameData.characters) this.charMap[c.id] = c;

    this.actors = {
      1: this._createActor(1, this.latestState.fighters['1']),
      2: this._createActor(2, this.latestState.fighters['2']),
    };

    this.projSprites = new Map();
    this.markMarkers = {
      1: this.add.sprite(0, 0, 'vfx_sheet', 20).setScale(1.3).setVisible(false).setDepth(320),
      2: this.add.sprite(0, 0, 'vfx_sheet', 20).setScale(1.3).setVisible(false).setDepth(320),
    };

    const myCharCfg = this.charMap[this.latestState.fighters[String(net.mySlot)].charId] || this.gameData.characters[0];
    this.controls = new DualControls(this, myCharCfg);
    this._buildHUD();

    net.offAll('state');
    net.on('state', (st) => this._onStateUpdate(st));

    this._renderState(this.latestState, 0.016);
  }

  _createActor(slot, fState) {
    const cfg = this.charMap[fState.charId] || this.gameData.characters[0];
    const isMe = slot === net.mySlot;
    const ringColor = isMe ? 0x22d3ee : 0xf43f5e;

    const shadow = this.add.ellipse(fState.x, fState.z, 62, 22, 0x020617, 0.55);
    const idRing = this.add.ellipse(fState.x, fState.z, 74, 26, ringColor, 0)
      .setStrokeStyle(3, ringColor, 0.92);
    const meTag = this.add.text(fState.x, fState.z - 122, isMe ? '▼ 我' : '对手', {
      fontSize: '12px', fontStyle: 'bold', color: isMe ? '#67e8f9' : '#fda4af',
      stroke: '#0f172a', strokeThickness: 3,
    }).setOrigin(0.5);

    const sprite = this.add.sprite(fState.x, fState.z, cfg.spriteKey).setScale(2.0).setOrigin(0.5, 0.92);
    sprite.play(`${cfg.spriteKey}_idle`);

    const armorAura = this.add.ellipse(fState.x, fState.z - 40, 82, 100, 0xef4444, 0.25)
      .setStrokeStyle(3, 0xf87171, 0.85).setVisible(false);
    const sandShield = this.add.ellipse(fState.x, fState.z - 40, 96, 112, 0xeab308, 0.24)
      .setStrokeStyle(4, 0xfde047, 0.9).setVisible(false);

    return {
      slot, cfg, shadow, idRing, meTag, sprite, armorAura, sandShield,
      trailHp: fState.hp, trailHold: 0, lastAnim: '',
    };
  }

  _buildHUD() {
    this.hud = this.add.container(0, 0).setScrollFactor(0).setDepth(400);

    // Top bar backing
    this.hud.add(this.add.rectangle(640, 48, 1250, 84, 0x0f172a, 0.72).setStrokeStyle(2, 0x334155));

    // Timer & BO3 round score dots
    this.timerBg = this.add.circle(640, 42, 30, 0x1e293b, 0.95).setStrokeStyle(3, 0xfacc15);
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

    // P1 & P2 Bars
    this.hudPlayers = {};
    for (const slot of [1, 2]) {
      const f = this.latestState.fighters[String(slot)];
      const cfg = this.charMap[f.charId] || this.gameData.characters[0];
      const isLeft = slot === 1;
      const barW = 450;
      const barX = isLeft ? 85 : 1195;
      const originX = isLeft ? 0 : 1;

      const nameLbl = this.add.text(barX, 16, `${slot === net.mySlot ? '[我] ' : ''}${cfg.name}`, {
        fontSize: '15px', fontStyle: 'bold', color: isLeft ? '#7dd3fc' : '#fda4af',
      }).setOrigin(originX, 0);

      const hpBg = this.add.rectangle(barX, 42, barW, 20, 0x1e293b).setOrigin(originX, 0.5).setStrokeStyle(2, 0x475569);
      const hpTrail = this.add.rectangle(barX, 42, barW, 16, 0xfef08a).setOrigin(originX, 0.5);
      const hpFill = this.add.rectangle(barX, 42, barW, 16, isLeft ? 0x22c55e : 0xef4444).setOrigin(originX, 0.5);

      const beans = [];
      for (let i = 0; i < 4; i++) {
        const bx = isLeft ? (barX + 18 + i * 36) : (barX - 18 - i * 36);
        const bg = this.add.circle(bx, 68, 12, 0x1e293b).setStrokeStyle(2, 0x64748b);
        const fill = this.add.circle(bx, 68, 9, 0x38bdf8).setScale(0);
        beans.push({ bg, fill });
        this.hud.add([bg, fill]);
      }

      const subLbl = this.add.text(isLeft ? barX + 170 : barX - 170, 68, '替身就绪', {
        fontSize: '12px', fontStyle: 'bold', color: '#2dd4bf',
      }).setOrigin(originX, 0.5);

      this.hud.add([nameLbl, hpBg, hpTrail, hpFill, subLbl]);
      this.hudPlayers[slot] = { barW, hpTrail, hpFill, beans, subLbl };
    }

    // Center Banner (Round 1 / Fight / KO / Ult Callout)
    this.bannerTxt = this.add.text(640, 250, '', {
      fontSize: '56px', fontStyle: 'bold', color: '#facc15',
      stroke: '#0f172a', strokeThickness: 8,
    }).setOrigin(0.5).setScrollFactor(0).setDepth(450).setVisible(false);

    this.comboTxt = this.add.text(110, 155, '', {
      fontSize: '28px', fontStyle: 'bold', color: '#fb923c',
      stroke: '#0f172a', strokeThickness: 6,
    }).setScrollFactor(0).setDepth(450).setVisible(false);

    // Match Over Summary + Rematch Button (buttons directly on scene with scrollFactor(0) for exact hit-testing)
    this.endModal = this.add.container(0, 0).setScrollFactor(0).setDepth(600).setVisible(false);
    const modalBg = this.add.rectangle(640, 360, 560, 320, 0x0f172a, 0.94).setStrokeStyle(3, 0xf97316);
    this.endTitle = this.add.text(640, 245, '胜利！', { fontSize: '42px', fontStyle: 'bold', color: '#facc15' }).setOrigin(0.5);
    this.endStats = this.add.text(640, 325, '', { fontSize: '17px', color: '#e2e8f0', align: 'center', lineSpacing: 8 }).setOrigin(0.5);
    this.endModal.add([modalBg, this.endTitle, this.endStats]);

    this.rematchBtn = this.add.rectangle(535, 440, 180, 56, 0xea580c).setStrokeStyle(2, 0xfef08a)
      .setScrollFactor(0).setDepth(605).setInteractive({ useHandCursor: true }).setVisible(false);
    this.rematchTxt = this.add.text(535, 440, '再来一局', { fontSize: '20px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(606).setVisible(false);
    this.backBtn = this.add.rectangle(745, 440, 180, 56, 0x334155).setStrokeStyle(2, 0x94a3b8)
      .setScrollFactor(0).setDepth(605).setInteractive({ useHandCursor: true }).setVisible(false);
    this.backTxt = this.add.text(745, 440, '退出大厅', { fontSize: '20px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5).setScrollFactor(0).setDepth(606).setVisible(false);

    this.rematchBtn.on('pointerdown', () => {
      sound.unlock();
      net.requestRematch();
    });
    this.backBtn.on('pointerdown', () => {
      document.getElementById('btn-leave-room').click();
    });
  }

  _onStateUpdate(st) {
    this.latestState = st;
    if (st.phase === 'waiting' || st.phase === 'char_select') {
      this.scene.start('LobbyScene');
      return;
    }

    if (st.events && st.events.length) {
      for (const ev of st.events) this._handleEvent(ev);
    }
  }

  _handleEvent(ev) {
    if (ev.type === 'hit') {
      sound.playHit(ev.shake);
      this.cameras.main.shake(ev.shake >= 10 ? 280 : (ev.shake >= 5 ? 140 : 75), ev.shake * 0.0012);
      const actor = this.actors[ev.target];
      if (actor) {
        actor.sprite.setTintFill(0xffffff);
        this.time.delayedCall(55, () => actor.sprite.clearTint());
      }
      const sp = this.add.sprite(ev.x, ev.z - ev.h, 'vfx_sheet', 5).setScale(1.6).setDepth(ev.z + 20);
      sp.play('vfx_spark');
      sp.once('animationcomplete', () => sp.destroy());

      // Floating damage number
      const dmgTxt = this.add.text(ev.x, ev.z - ev.h - 24, `-${ev.damage}`, {
        fontSize: ev.damage >= 120 ? '26px' : '18px',
        fontStyle: 'bold',
        color: ev.damage >= 120 ? '#facc15' : '#ffffff',
        stroke: '#0f172a',
        strokeThickness: 4,
      }).setOrigin(0.5).setDepth(420);
      this.tweens.add({
        targets: dmgTxt, y: dmgTxt.y - 38, alpha: 0, duration: 520,
        onComplete: () => dmgTxt.destroy(),
      });

      if (ev.combo >= 2) {
        this.comboTxt.setText(`${ev.combo} HIT!`).setVisible(true).setScale(1.25);
        this.tweens.add({ targets: this.comboTxt, scale: 1, duration: 120 });
      }
    } else if (ev.type === 'substitute') {
      sound.playSubstitute();
      const log = this.add.sprite(ev.x, ev.z, 'vfx_sheet', 0).setScale(1.6).setOrigin(0.5, 0.85).setDepth(ev.z - 1);
      const smoke = this.add.sprite(ev.x, ev.z - 28, 'vfx_sheet', 1).setScale(2.3).setDepth(ev.z + 25);
      smoke.play('vfx_smoke');
      smoke.once('animationcomplete', () => smoke.destroy());
      this.tweens.add({ targets: log, alpha: 0, delay: 420, duration: 280, onComplete: () => log.destroy() });

      const subMsg = this.add.text(ev.x, ev.z - 80, '替身术!', {
        fontSize: '20px', fontStyle: 'bold', color: '#2dd4bf', stroke: '#0f172a', strokeThickness: 5,
      }).setOrigin(0.5).setDepth(430);
      this.tweens.add({ targets: subMsg, y: subMsg.y - 40, alpha: 0, duration: 750, onComplete: () => subMsg.destroy() });
    } else if (ev.type === 'cast_sfx') {
      if (ev.kind === 'atk') sound.playAtk();
      else sound.playSkill(ev.kind);
    } else if (ev.type === 'ult_flash') {
      this.ultDimmer.setVisible(true);
      this.bannerTxt.setText(ev.name).setColor('#fde047').setVisible(true).setScale(1.2);
      this.time.delayedCall(650, () => {
        this.ultDimmer.setVisible(false);
        this.bannerTxt.setVisible(false);
      });
    } else if (ev.type === 'vfx') {
      this._spawnTransientVfx(ev);
    } else if (ev.type === 'round_start') {
      this._setEndModalVisible(false);
      this.comboTxt.setVisible(false);
      this.bannerTxt.setText(`第 ${ev.round} 局 · FIGHT!`).setColor('#facc15').setVisible(true).setScale(1.1);
      this.time.delayedCall(1200, () => this.bannerTxt.setVisible(false));
    } else if (ev.type === 'ko') {
      sound.playKO();
      const label = ev.reason === 'draw' ? '平局 DRAW!' : (ev.reason === 'timeover' ? '时间到 TIME OVER!' : 'K.O.!');
      this.bannerTxt.setText(label).setColor('#f43f5e').setVisible(true).setScale(1.25);
    }
  }

  _spawnTransientVfx(ev) {
    const animMap = {
      rasengan: 'vfx_rasengan', chidori: 'vfx_chidori', raijin_slash: 'vfx_slash',
      smoke: 'vfx_smoke', wind_spin: 'vfx_spark', gate_burst: 'vfx_fireball',
      kirin: 'vfx_chidori', sand_shield: 'vfx_sand', sand_burial: 'vfx_sand',
      tiger_boom: 'vfx_tiger',
    };
    const key = animMap[ev.kind] || 'vfx_spark';
    const scale = (ev.kind === 'kirin' || ev.kind === 'sand_burial' || ev.kind === 'tiger_boom') ? 3.2 : 1.9;
    const sp = this.add.sprite(ev.x, ev.z - (ev.h || 15), 'vfx_sheet', 1).setScale(scale).setDepth(ev.z + 30);
    sp.play(key);
    this.time.delayedCall((ev.ttl || 0.4) * 1000, () => sp.destroy());
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.inputTimer += dt;
    if (this.inputTimer >= 1 / 60) {
      this.inputTimer = 0;
      const inp = this.controls.consumeInput();
      if (this.latestState && this.latestState.phase === 'fighting') {
        net.sendInput(inp.jx, inp.jz, inp.presses);
      }
    }
    if (this.latestState) {
      this._renderState(this.latestState, dt, time);
    }
  }

  _renderState(st, dt, time = 0) {
    const f1 = st.fighters['1'];
    const f2 = st.fighters['2'];

    // Shared CameraX across both mobile/PC devices
    const worldW = this.gameData.matchConfig.worldWidth;
    const camCenter = Phaser.Math.Clamp((f1.x + f2.x) / 2, 640, worldW - 640);
    this.cameras.main.scrollX = Phaser.Math.Linear(this.cameras.main.scrollX, camCenter - 640, 0.25);

    // Update both fighters
    for (const slot of [1, 2]) {
      const f = st.fighters[String(slot)];
      const a = this.actors[slot];
      a.sprite.setPosition(f.x, f.z - f.h);
      a.sprite.setFlipX(f.facing < 0);
      a.sprite.setDepth(f.z);

      const shadowScale = Math.max(0.45, 1.0 - f.h / 260);
      a.shadow.setPosition(f.x, f.z).setScale(shadowScale).setDepth(f.z - 2);
      a.idRing.setPosition(f.x, f.z).setScale(shadowScale).setDepth(f.z - 1);
      a.meTag.setPosition(f.x, f.z - f.h - 122).setDepth(f.z + 2);

      // Invincibility blink after substitution (0.9s)
      if (f.invincible) {
        a.sprite.setAlpha(Math.sin(time * 0.045) > 0 ? 0.35 : 0.95);
        a.sprite.setTint(0xfef08a);
      } else {
        a.sprite.setAlpha(1);
        if (f.rooted) a.sprite.setTint(0xeab308);
        else a.sprite.clearTint();
      }

      a.armorAura.setPosition(f.x, f.z - f.h - 42).setVisible(f.superArmor).setDepth(f.z - 1);
      a.sandShield.setPosition(f.x, f.z - f.h - 42).setVisible(f.shield).setDepth(f.z + 1);

      // Animation state mapping
      let animName = `${a.cfg.spriteKey}_idle`;
      if (f.state === 'move') animName = `${a.cfg.spriteKey}_run`;
      else if (f.state === 'attack') animName = `${a.cfg.spriteKey}_atk${Math.min(5, f.comboStep + 1)}`;
      else if (f.state === 'skill1') animName = `${a.cfg.spriteKey}_skill1`;
      else if (f.state === 'skill2') animName = `${a.cfg.spriteKey}_skill2`;
      else if (f.state === 'ultimate') animName = `${a.cfg.spriteKey}_ultimate`;
      else if (f.state === 'hitstun') animName = `${a.cfg.spriteKey}_hit`;
      else if (f.state === 'knockdown') animName = `${a.cfg.spriteKey}_knockdown`;
      else if (f.state === 'getup') animName = `${a.cfg.spriteKey}_getup`;

      if (a.lastAnim !== animName) {
        a.lastAnim = animName;
        a.sprite.play(animName, true);
      }

      // Flying Raijin kunai mark
      const m = this.markMarkers[slot];
      if (f.hasMark && f.markX !== null) {
        m.setPosition(f.markX, f.markZ - 14).setVisible(true).setAngle((time * 0.3) % 360);
      } else {
        m.setVisible(false);
      }

      // HUD HP + Trail + 4 Energy Beans + Substitution CD
      const hpHud = this.hudPlayers[slot];
      const ratio = Phaser.Math.Clamp(f.hp / f.maxHp, 0, 1);
      hpHud.hpFill.setDisplaySize(hpHud.barW * ratio, 16);

      if (a.trailHp > f.hp) {
        a.trailHold += dt;
        if (a.trailHold > 0.25) {
          a.trailHp = Math.max(f.hp, a.trailHp - f.maxHp * 0.55 * dt);
        }
      } else {
        a.trailHp = f.hp;
        a.trailHold = 0;
      }
      hpHud.hpTrail.setDisplaySize(hpHud.barW * Phaser.Math.Clamp(a.trailHp / f.maxHp, 0, 1), 16);

      const beans = Math.floor(f.energy / 25);
      if (slot === net.mySlot && beans === 4 && this.prevBeans[slot] < 4) {
        sound.playBeanFull();
      }
      this.prevBeans[slot] = beans;

      for (let i = 0; i < 4; i++) {
        const b = hpHud.beans[i];
        const segPct = Phaser.Math.Clamp((f.energy - i * 25) / 25, 0, 1);
        b.fill.setScale(segPct);
        b.fill.setFillStyle(f.energy >= 100 ? 0xfacc15 : 0x38bdf8);
        b.bg.setStrokeStyle(2, segPct >= 1 ? 0xfef08a : 0x64748b);
      }

      if (f.subCd > 0) {
        hpHud.subLbl.setText(`替身 ${Math.ceil(f.subCd)}s`).setColor('#94a3b8');
      } else {
        hpHud.subLbl.setText('替身就绪').setColor('#2dd4bf');
      }
    }

    // Projectiles sync
    const activeIds = new Set();
    for (const p of st.projectiles || []) {
      activeIds.add(p.uid);
      let sp = this.projSprites.get(p.uid);
      if (!sp) {
        const animKey = {
          fireball: 'vfx_fireball', big_rasengan: 'vfx_rasengan',
          raijin_kunai: 'vfx_kunai', tiger_cannon: 'vfx_tiger',
          sand_trap: 'vfx_sand', sand_wave: 'vfx_sand',
          clone: null,
        }[p.kind];
        if (p.kind === 'clone') {
          const ownerCfg = this.charMap[st.fighters[String(p.owner)].charId];
          sp = this.add.sprite(p.x, p.z - p.h, ownerCfg.spriteKey).setScale(1.85).setAlpha(0.8);
          sp.play(`${ownerCfg.spriteKey}_run`);
        } else {
          const sc = (p.kind === 'big_rasengan' || p.kind === 'tiger_cannon') ? 3.2 : (p.kind === 'sand_trap' ? 2.4 : 2.0);
          sp = this.add.sprite(p.x, p.z - p.h, 'vfx_sheet', 16).setScale(sc);
          if (animKey) sp.play(animKey);
        }
        this.projSprites.set(p.uid, sp);
      }
      sp.setPosition(p.x, p.z - p.h).setFlipX(p.facing < 0).setDepth(p.z + 5);
    }
    for (const [uid, sp] of this.projSprites.entries()) {
      if (!activeIds.has(uid)) {
        sp.destroy();
        this.projSprites.delete(uid);
      }
    }

    // Timer & BO3 score dots
    this.timerTxt.setText(String(st.roundTimer)).setColor(st.roundTimer <= 10 ? '#f43f5e' : '#f8fafc');
    this.roundBadge.setText(`第 ${st.roundNum} 局 · BO3`);
    this.p1Dots.forEach((d, idx) => d.setFillStyle(idx < st.p1Wins ? 0x38bdf8 : 0x334155));
    this.p2Dots.forEach((d, idx) => d.setFillStyle(idx < st.p2Wins ? 0xf43f5e : 0x334155));

    // Update Touch Button Lock / Glow
    const me = st.fighters[String(net.mySlot)];
    this.controls.updateVisualState(me, time);

    // Match Over Modal
    if (st.phase === 'match_over') {
      this.bannerTxt.setVisible(false);
      this._setEndModalVisible(true);
      const iWon = st.winner === net.mySlot;
      this.endTitle.setText(iWon ? '获胜！VICTORY' : '惜败！DEFEAT').setColor(iWon ? '#facc15' : '#94a3b8');
      this.endStats.setText(
        `最终比分：P1 (${st.p1Wins}) : (${st.p2Wins}) P2\n` +
        `P1 总伤害 ${f1.totalDamage} · 最大连击 ${f1.maxCombo} HIT\n` +
        `P2 总伤害 ${f2.totalDamage} · 最大连击 ${f2.maxCombo} HIT`
      );
    }
  }

  _setEndModalVisible(visible) {
    this.endModal.setVisible(visible);
    this.rematchBtn.setVisible(visible);
    this.rematchTxt.setVisible(visible);
    this.backBtn.setVisible(visible);
    this.backTxt.setVisible(visible);
  }
}
