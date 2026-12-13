// Dual-input controller: Multi-touch Mobile Virtual Joystick + Fan Buttons & PC Keyboard
import { sound } from './audio.js';

export class DualControls {
  constructor(scene, charCfg) {
    this.scene = scene;
    this.charCfg = charCfg;
    this.scene.input.addPointer(3);

    this.touchVisible = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this.joyPointerId = null;
    this.joyCenter = { x: 145, y: 568 };
    this.joyRadius = 72;
    this.jx = 0;
    this.jz = 0;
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

    this.joyRing = this.scene.add.circle(cx, cy, this.joyRadius, 0x0f172a, 0.42)
      .setStrokeStyle(3, 0x94a3b8, 0.75);
    this.joyCrossH = this.scene.add.rectangle(cx, cy, 24, 2, 0xcbd5e1, 0.45);
    this.joyCrossV = this.scene.add.rectangle(cx, cy, 2, 24, 0xcbd5e1, 0.45);
    this.joyKnob = this.scene.add.circle(cx, cy, 30, 0xf97316, 0.78)
      .setStrokeStyle(2, 0xffffff, 0.9);
    this.joyHint = this.scene.add.text(cx, cy + this.joyRadius + 16, '上下纵深 · 左右平移', {
      fontSize: '12px', color: '#cbd5e1', fontStyle: 'bold',
    }).setOrigin(0.5);

    this.container.add([this.joyRing, this.joyCrossH, this.joyCrossV, this.joyKnob, this.joyHint]);

    const shortName = (s) => (s || '').slice(0, 4);
    const defs = [
      { id: 'atk', x: 1136, y: 586, r: 52, color: 0xea580c, title: '平 A', sub: '连击' },
      { id: 's1', x: 1004, y: 606, r: 39, color: 0x0284c7, title: shortName(this.charCfg.skill1.name), sub: '技能1' },
      { id: 's2', x: 1042, y: 496, r: 39, color: 0x7c3aed, title: shortName(this.charCfg.skill2.name), sub: '技能2' },
      { id: 's3', x: 1152, y: 456, r: 42, color: 0xca8a04, title: '奥 义', sub: '4豆' },
      { id: 'sub', x: 920, y: 522, r: 40, color: 0x0d9488, title: '替 身', sub: '受击解控' },
    ];

    this.buttons = {};
    for (const d of defs) {
      const bg = this.scene.add.circle(d.x, d.y, d.r, d.color, 0.78)
        .setStrokeStyle(3, 0xf8fafc, 0.85);
      const cdMask = this.scene.add.circle(d.x, d.y, d.r - 2, 0x020617, 0.72).setVisible(false);
      const txt = this.scene.add.text(d.x, d.y - 4, d.title, {
        fontSize: d.id === 'atk' ? '22px' : '14px',
        fontStyle: 'bold',
        color: '#ffffff',
      }).setOrigin(0.5);
      const subTxt = this.scene.add.text(d.x, d.y + 15, d.sub, {
        fontSize: '10px',
        color: '#e2e8f0',
      }).setOrigin(0.5);
      const cdTxt = this.scene.add.text(d.x, d.y, '', {
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#fde047',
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

      // Check action buttons first
      for (const id of Object.keys(this.buttons)) {
        const b = this.buttons[id];
        const dist = Math.hypot(x - b.x, y - b.y);
        if (dist <= b.r + 14) {
          b.pointerId = pointer.id;
          b.bg.setScale(0.91);
          this.pendingPresses.push(id);
          return;
        }
      }

      // Check virtual joystick zone (bottom-left half)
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
        this.jz = 0;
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

    if (dist < this.joyRadius * 0.15) {
      this.jx = 0;
      this.jz = 0;
    } else {
      this.jx = Math.cos(angle);
      this.jz = Math.sin(angle);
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
      u: Phaser.Input.Keyboard.KeyCodes.U,
      k: Phaser.Input.Keyboard.KeyCodes.K,
      i: Phaser.Input.Keyboard.KeyCodes.I,
      l: Phaser.Input.Keyboard.KeyCodes.L,
      o: Phaser.Input.Keyboard.KeyCodes.O,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
    });

    const mapPress = (keyObj, btnId) => {
      keyObj.on('down', () => {
        sound.unlock();
        if (this.touchVisible) {
          this.touchVisible = false;
          this._applyVisibility();
        }
        this.pendingPresses.push(btnId);
      });
    };

    mapPress(this.keys.j, 'atk');
    mapPress(this.keys.u, 's1');
    mapPress(this.keys.k, 's1');
    mapPress(this.keys.i, 's2');
    mapPress(this.keys.l, 's2');
    mapPress(this.keys.o, 's3');
    mapPress(this.keys.space, 'sub');
  }

  _applyVisibility() {
    this.container.setVisible(this.touchVisible);
  }

  consumeInput() {
    let kx = 0;
    let kz = 0;
    if (this.keys) {
      if (this.keys.a.isDown || this.keys.left.isDown) kx -= 1;
      if (this.keys.d.isDown || this.keys.right.isDown) kx += 1;
      if (this.keys.w.isDown || this.keys.up.isDown) kz -= 1;
      if (this.keys.s.isDown || this.keys.down.isDown) kz += 1;
    }
    const mag = Math.hypot(kx, kz);
    if (mag > 1) {
      kx /= mag;
      kz /= mag;
    }

    const outJx = this.joyPointerId !== null ? this.jx : kx;
    const outJz = this.joyPointerId !== null ? this.jz : kz;
    const presses = this.pendingPresses.splice(0, this.pendingPresses.length);
    return { jx: outJx, jz: outJz, presses };
  }

  updateVisualState(myFighter, time) {
    if (!myFighter) return;
    const locked = myFighter.state === 'hitstun' || myFighter.state === 'knockdown' || myFighter.state === 'getup';
    const canSub = myFighter.state === 'hitstun' && myFighter.subCd <= 0;

    // Dim joystick and attack skills when hitstunned!
    const dimAlpha = locked ? 0.25 : 0.82;
    this.joyRing.setAlpha(locked ? 0.2 : 0.45);
    this.joyKnob.setAlpha(locked ? 0.25 : 0.85);

    const setCd = (btn, cdVal) => {
      if (cdVal > 0) {
        btn.cdMask.setVisible(true);
        btn.cdTxt.setVisible(true).setText(String(Math.ceil(cdVal)));
        btn.bg.setAlpha(0.45);
      } else {
        btn.cdMask.setVisible(false);
        btn.cdTxt.setVisible(false);
        btn.bg.setAlpha(dimAlpha);
      }
    };

    this.buttons.atk.bg.setAlpha(dimAlpha);
    setCd(this.buttons.s1, myFighter.hasMark ? 0 : myFighter.s1Cd);
    if (myFighter.hasMark) {
      this.buttons.s1.txt.setText('瞬移斩');
      this.buttons.s1.bg.setFillStyle(0xfacc15, dimAlpha);
    } else {
      this.buttons.s1.txt.setText(this.charCfg.skill1.name.slice(0, 4));
      this.buttons.s1.bg.setFillStyle(0x0284c7, myFighter.s1Cd > 0 ? 0.45 : dimAlpha);
    }
    setCd(this.buttons.s2, myFighter.s2Cd);

    // Ultimate (4 beans required)
    const beans = Math.floor(myFighter.energy / 25);
    const ultReady = myFighter.energy >= 100 && !locked;
    this.buttons.s3.subTxt.setText(myFighter.energy >= 100 ? '4豆就绪' : `${beans}/4豆`);
    if (ultReady) {
      const pulse = 1 + Math.sin(time * 0.01) * 0.06;
      this.buttons.s3.bg.setAlpha(0.95).setScale(pulse).setStrokeStyle(4, 0xfef08a, 1);
      this.buttons.s3.cdMask.setVisible(false);
    } else {
      this.buttons.s3.bg.setAlpha(0.32).setScale(1).setStrokeStyle(2, 0x94a3b8, 0.5);
      this.buttons.s3.cdMask.setVisible(true);
    }

    // Substitution button: glows intensely ONLY during hitstun when ready!
    const subBtn = this.buttons.sub;
    if (myFighter.subCd > 0) {
      subBtn.cdMask.setVisible(true);
      subBtn.cdTxt.setVisible(true).setText(String(Math.ceil(myFighter.subCd)));
      subBtn.bg.setAlpha(0.35).setScale(1);
    } else if (canSub) {
      const pulse = 1.08 + Math.sin(time * 0.018) * 0.09;
      subBtn.cdMask.setVisible(false);
      subBtn.cdTxt.setVisible(false);
      subBtn.bg.setAlpha(1).setScale(pulse).setFillStyle(0x14b8a6, 1).setStrokeStyle(4, 0xfef08a, 1);
    } else {
      subBtn.cdMask.setVisible(false);
      subBtn.cdTxt.setVisible(false);
      subBtn.bg.setAlpha(0.45).setScale(1).setFillStyle(0x0d9488, 0.45).setStrokeStyle(2, 0x94a3b8, 0.6);
    }
  }
}
