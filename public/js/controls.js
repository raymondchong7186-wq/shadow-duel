// Street Fighter 2.0 Dual Controls: Left/Right Walk(Back=Block), Up=Jump, Down=Crouch + 5 Right Buttons + Reversal
import { sound } from './audio.js';

export class DualControls {
  constructor(scene, charCfg) {
    this.scene = scene;
    this.charCfg = charCfg;
    this.scene.input.addPointer(3);

    this.touchVisible = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this.joyPointerId = null;
    this.joyCenter = { x: 146, y: 566 };
    this.joyRadius = 74;
    this.jx = 0;
    this.jy = 0;
    this.pendingPresses = [];

    this.container = scene.add.container(0, 0).setScrollFactor(0).setDepth(500);
    this._buildTouchUI();
    this._bindTouchEvents();
    this._bindKeyboard();
    this._applyVisibility();
  }

  _buildTouchUI() {
    const cx = this.joyCenter.x;
    const cy = this.joyCenter.y;

    this.joyRing = this.scene.add.circle(cx, cy, this.joyRadius, 0x0f172a, 0.45)
      .setStrokeStyle(3, 0x94a3b8, 0.78);
    this.joyGuide = this.scene.add.text(cx, cy - this.joyRadius - 14, '上跳 · 下蹲 · 拉后防御', {
      fontSize: '12px', fontStyle: 'bold', color: '#cbd5e1', stroke: '#070a14', strokeThickness: 3,
    }).setOrigin(0.5);
    this.joyKnob = this.scene.add.circle(cx, cy, 30, 0x38bdf8, 0.82)
      .setStrokeStyle(2, 0xffffff, 0.92);

    this.container.add([this.joyRing, this.joyGuide, this.joyKnob]);

    const shortName = (s) => (s || '').slice(0, 4);
    const defs = [
      { id: 'lp', x: 1020, y: 586, r: 46, color: 0x0284c7, title: '快 拳', sub: '抢招' },
      { id: 'hk', x: 1146, y: 580, r: 48, color: 0xea580c, title: '慢踢/扫', sub: '蹲按扫腿' },
      { id: 's1', x: 1012, y: 472, r: 38, color: 0x7c3aed, title: shortName(this.charCfg.skill1.name), sub: '技能1' },
      { id: 's2', x: 1126, y: 462, r: 38, color: 0xdb2777, title: shortName(this.charCfg.skill2.name), sub: '技能2' },
      { id: 'super', x: 1212, y: 492, r: 40, color: 0xca8a04, title: '大 招', sub: '满4气' },
      { id: 'rev', x: 912, y: 540, r: 34, color: 0x0d9488, title: '震 开', sub: '1气解围' },
    ];

    this.buttons = {};
    for (const d of defs) {
      const bg = this.scene.add.circle(d.x, d.y, d.r, d.color, 0.80)
        .setStrokeStyle(3, 0xf8fafc, 0.88);
      const cdMask = this.scene.add.circle(d.x, d.y, d.r - 2, 0x020617, 0.72).setVisible(false);
      const txt = this.scene.add.text(d.x, d.y - 4, d.title, {
        fontSize: (d.id === 'lp' || d.id === 'hk') ? '18px' : '13px',
        fontStyle: 'bold',
        color: '#ffffff',
      }).setOrigin(0.5);
      const subTxt = this.scene.add.text(d.x, d.y + 15, d.sub, {
        fontSize: '10px', color: '#e2e8f0',
      }).setOrigin(0.5);
      const cdTxt = this.scene.add.text(d.x, d.y, '', {
        fontSize: '17px', fontStyle: 'bold', color: '#fde047',
      }).setOrigin(0.5).setVisible(false);

      this.container.add([bg, cdMask, txt, subTxt, cdTxt]);
      this.buttons[d.id] = { ...d, bg, cdMask, txt, subTxt, cdTxt, pointerId: null };
    }
  }

  _bindTouchEvents() {
    this.scene.input.on('pointerdown', (pointer) => {
      sound.unlock();
      if (!this.touchVisible) {
        this.touchVisible = true;
        this._applyVisibility();
      }
      const x = pointer.x;
      const y = pointer.y;

      for (const id of Object.keys(this.buttons)) {
        const b = this.buttons[id];
        if (Math.hypot(x - b.x, y - b.y) <= b.r + 14) {
          b.pointerId = pointer.id;
          b.bg.setScale(0.90);
          this.pendingPresses.push(id);
          return;
        }
      }

      if (this.joyPointerId === null && x < 500 && y > 300) {
        this.joyPointerId = pointer.id;
        this._updateJoystick(x, y);
      }
    });

    this.scene.input.on('pointermove', (pointer) => {
      if (pointer.id === this.joyPointerId && pointer.isDown) {
        this._updateJoystick(pointer.x, pointer.y);
      }
    });

    const release = (pointer) => {
      if (pointer.id === this.joyPointerId) {
        this.joyPointerId = null;
        this.jx = 0;
        this.jy = 0;
        this.joyKnob.setPosition(this.joyCenter.x, this.joyCenter.y);
      }
      for (const id of Object.keys(this.buttons)) {
        const b = this.buttons[id];
        if (b.pointerId === pointer.id) {
          b.pointerId = null;
          b.bg.setScale(1.0);
        }
      }
    };

    this.scene.input.on('pointerup', release);
    this.scene.input.on('pointerupoutside', release);
  }

  _updateJoystick(px, py) {
    const dx = px - this.joyCenter.x;
    const dy = py - this.joyCenter.y;
    const dist = Math.hypot(dx, dy);
    const maxR = this.joyRadius - 10;
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);

    this.joyKnob.setPosition(
      this.joyCenter.x + Math.cos(angle) * clamped,
      this.joyCenter.y + Math.sin(angle) * clamped
    );

    if (dist < this.joyRadius * 0.16) {
      this.jx = 0;
      this.jy = 0;
    } else {
      this.jx = Math.cos(angle);
      this.jy = Math.sin(angle);
    }
  }

  _bindKeyboard() {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    this.keys = kb.addKeys({
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      j: Phaser.Input.Keyboard.KeyCodes.J,
      k: Phaser.Input.Keyboard.KeyCodes.K,
      u: Phaser.Input.Keyboard.KeyCodes.U,
      i: Phaser.Input.Keyboard.KeyCodes.I,
      o: Phaser.Input.Keyboard.KeyCodes.O,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
    });

    const mapPress = (kObj, id) => {
      kObj.on('down', () => {
        sound.unlock();
        if (this.touchVisible) {
          this.touchVisible = false;
          this._applyVisibility();
        }
        this.pendingPresses.push(id);
      });
    };

    mapPress(this.keys.j, 'lp');
    mapPress(this.keys.k, 'hk');
    mapPress(this.keys.u, 's1');
    mapPress(this.keys.i, 's2');
    mapPress(this.keys.o, 'super');
    mapPress(this.keys.space, 'rev');
  }

  _applyVisibility() {
    this.container.setVisible(this.touchVisible);
  }

  consumeInput() {
    let kx = 0;
    let ky = 0;
    if (this.keys) {
      if (this.keys.a.isDown || this.keys.left.isDown) kx -= 1;
      if (this.keys.d.isDown || this.keys.right.isDown) kx += 1;
      if (this.keys.w.isDown || this.keys.up.isDown) ky -= 1;
      if (this.keys.s.isDown || this.keys.down.isDown) ky += 1;
    }
    const outJx = this.joyPointerId !== null ? this.jx : kx;
    const outJy = this.joyPointerId !== null ? this.jy : ky;
    const presses = this.pendingPresses.splice(0, this.pendingPresses.length);
    return { jx: outJx, jy: outJy, presses };
  }

  updateVisualState(myFighter, time) {
    if (!myFighter) return;

    const setCd = (btn, cdVal) => {
      if (cdVal > 0) {
        btn.cdMask.setVisible(true);
        btn.cdTxt.setVisible(true).setText(String(Math.ceil(cdVal)));
        btn.bg.setAlpha(0.45);
      } else {
        btn.cdMask.setVisible(false);
        btn.cdTxt.setVisible(false);
        btn.bg.setAlpha(0.85);
      }
    };

    setCd(this.buttons.s1, myFighter.s1Cd);
    setCd(this.buttons.s2, myFighter.s2Cd);

    // Crouch changes HK label to Sweep
    this.buttons.hk.txt.setText(this.jy > 0.45 || (this.keys && (this.keys.s.isDown || this.keys.down.isDown)) ? '下扫腿' : '慢踢/扫');

    const bars = Math.floor(myFighter.energy / 25);
    const superReady = myFighter.energy >= 100;
    this.buttons.super.subTxt.setText(superReady ? '已满4气' : `${bars}/4气`);
    if (superReady) {
      const pulse = 1 + Math.sin(time * 0.01) * 0.07;
      this.buttons.super.bg.setAlpha(0.95).setScale(pulse).setStrokeStyle(4, 0xfef08a, 1);
      this.buttons.super.cdMask.setVisible(false);
    } else {
      this.buttons.super.bg.setAlpha(0.35).setScale(1).setStrokeStyle(2, 0x94a3b8, 0.5);
      this.buttons.super.cdMask.setVisible(true);
    }

    const revReady = myFighter.energy >= 25;
    this.buttons.rev.bg.setAlpha(revReady ? 0.90 : 0.30);
    this.buttons.rev.cdMask.setVisible(!revReady);
  }
}
