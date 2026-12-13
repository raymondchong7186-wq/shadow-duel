import { sound } from './audio.js';

// Positions are in the 1280 × 720 game viewport, shared by drawing and hit tests.
// Each action keeps the same accent on its arcade button and keyboard cap.
const ACTIONS = [
  { id: 'lp', key: 'J', x: 1052, y: 630, r: 56, color: 0x57d7ff, base: 0x075484, width: 128 },
  { id: 'hk', key: 'K', x: 1182, y: 615, r: 57, color: 0xffa35c, base: 0x8c3419, width: 150 },
  { id: 's1', key: 'U', x: 913, y: 510, r: 50, color: 0xb5a2ff, base: 0x4c349f, width: 188 },
  { id: 's2', key: 'I', x: 1035, y: 492, r: 50, color: 0xff91cb, base: 0x8c245f, width: 182 },
  { id: 'super', key: 'O', x: 1160, y: 478, r: 53, color: 0xffdb55, base: 0x865107, width: 208 },
  { id: 'rev', key: 'SPACE', x: 922, y: 635, r: 48, color: 0x63f6cc, base: 0x076453, width: 144 },
];
const SKILL_LABELS = {
  ryu_style: ['波动波', '升龙拳'],
  ken_style: ['旋风踢', '升龙膝'],
  chun_style: ['百裂踢', '飞燕踢'],
  titan_style: ['冲锋拳', '贴身摔'],
  crow_style: ['刺拳', '重勾拳'],
};
const MOVE = { id: 'move', key: 'WASD', color: 0xb6d4eb, base: 0x304a61, width: 186 };
const DIRECTIONS = ['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
const STICK = { x: 153, y: 574, r: 105 };
const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';

export class DualControls {
  constructor(scene, charCfg) {
    this.scene = scene;
    this.cfg = scene.gameData.matchConfig;
    this.char = charCfg;
    this.shortNames = SKILL_LABELS[charCfg.id] || ['技能 1', '技能 2'];
    this.enabled = true;
    this.touchVisible = window.matchMedia('(pointer: coarse)').matches ||
      (!window.matchMedia('(pointer: fine)').matches && navigator.maxTouchPoints > 0);
    this.pendingPresses = [];
    this.joyPointerId = null;
    this.jx = this.jy = 0;
    this.jumpEdge = false;
    this.flashUntil = {};
    this.root = scene.add.container(0, 0).setScrollFactor(0).setDepth(500);
    this.pad = scene.add.container(0, 0);
    this.bar = scene.add.container(0, 0);
    this.root.add([this.pad, this.bar]);
    this._buildPad();
    this._buildBar();
    this.layout(1280, 0);
    this._setMode(this.touchVisible);
    this._bindTouch();
    this._bindKeyboard();

    scene.game.events.on('blur', this._resetInput, this);
    scene.events.once('shutdown', () => {
      scene.game.events.off('blur', this._resetInput, this);
    });
  }

  _text(x, y, text, size, color = '#ffffff', align = 0.5) {
    return this.scene.add.text(x, y, text, {
      fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color,
      stroke: '#050c1e', strokeThickness: size >= 18 ? 3 : 2,
    }).setOrigin(align, 0.5);
  }

  _buildPad() {
    const add = this.scene.add;
    const { x, y, r } = STICK;
    this.guide = this._text(x, y - r - 28, '', 22, '#a5f3fc');
    this.pad.add([this.guide, add.circle(x,y,25,0x0e1b35).setStrokeStyle(2,0x507499)]);
    this.directions = [
      [-76, 0, 94, 94, '◀'], [76, 0, 94, 94, '▶'],
      [0, -73, 76, 72, '▲ 跳'], [0, 73, 76, 72, '▼ 蹲'],
    ].map(([dx,dy,w,h,text]) => {
      const face = add.rectangle(x+dx,y+dy,w,h,0x123453,.98).setStrokeStyle(4,0x79e5ff);
      this.pad.add([face, this._text(x+dx,y+dy,text,dx ? 34 : 21)]);
      return face;
    });

    this.leftPad = this.pad.list.slice();
    this.buttons = {};
    for (const d of ACTIONS) {
      const group = add.container(d.x, d.y);
      const glow = add.circle(0, 0, d.r + 9, d.color, 0.22);
      const face = add.circle(0, 0, d.r, d.base, 0.96).setStrokeStyle(4, d.color);
      const title = this._text(0, -10, '', 23);
      const note = this._text(0, 17, '', 17, '#ffffff');
      group.add([
        glow, add.circle(0, 4, d.r + 3, 0x020617, 0.94), face,
        add.circle(0, 0, d.r - 6, 0, 0).setStrokeStyle(2, 0xffffff, 0.26),
        title, note,
      ]);
      this.pad.add(group);
      this.buttons[d.id] = { group, glow, face, title, note, pointers: new Set() };
    }
  }

  _buildBar() {
    const add = this.scene.add;
    const entries = [MOVE, ...ACTIONS];
    const width = entries.reduce((sum, d) => sum + d.width, 0);
    const y = 671;
    this.bar.add(add.rectangle(640, y, width + 14, 72, 0x050c1c, 0.91)
      .setStrokeStyle(2, 0x536680));
    let x = 640 - width / 2;
    this.slots = {};
    for (const d of entries) {
      const w = d === MOVE ? 70 : d.id === 'rev' ? 56 : 38;
      const cap = add.rectangle(x + 12 + w / 2, y, w, 38, d.base, 0.8)
        .setStrokeStyle(2, d.color);
      const key = this._text(cap.x, y, d.id === 'rev' ? '空格' : d.key, w === 38 ? 22 : 17);
      const title = this._text(x + w + 23, y - 11, '', 18, '#f8fafc', 0);
      const note = this._text(x + w + 23, y + 13, '', 15, '#bdd1eb', 0);
      const rail = add.rectangle(x + 7, y + 31, d.width - 14, 3, d.color).setOrigin(0, 0.5);
      this.bar.add([cap, key, title, note, rail]);
      this.slots[d.id] = { cap, title, note, rail };
      x += d.width;
    }
  }

  _setMode(touch) {
    this.touchVisible = touch;
    this.pad.setVisible(touch);
    this.bar.setVisible(!touch);
  }

  _resetInput() {
    this.pendingPresses.length = 0;
    this.jumpEdge = false;
    this.flashUntil = {};
    this.joyPointerId = null;
    this.jx = this.jy = 0;
    this._highlight();
    for (const b of Object.values(this.buttons)) b.pointers.clear();
  }

  setEnabled(enabled) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.root.setVisible(enabled);
    if (!enabled) this._resetInput();
  }

  _press(id) {
    this.flashUntil[id] = this.scene.time.now + 100;
    this.pendingPresses.push(id);
  }

  _bindTouch() {
    const input = this.scene.input;
    // Phaser's game config already allocates four pointers across all scenes.
    input.on('pointerdown', p => {
      if (!this.enabled || !p.wasTouch) return;
      sound.unlock();
      if (!this.touchVisible) {
        this.jx = this.jy = 0;
        this._setMode(true);
      }
      // Allow a generous margin, resolving shared edges by nearest centre.
      let nearest = null;
      let distance = Infinity;
      for (const d of ACTIONS) {
        const dist = Math.hypot(p.x - this.buttons[d.id].group.x, p.y - d.y);
        if (dist <= d.r + 18 && dist < distance) {
          nearest = d;
          distance = dist;
        }
      }
      if (nearest) {
        this.buttons[nearest.id].pointers.add(p.id);
        this._press(nearest.id);
      } else if (this.joyPointerId === null && Math.abs(p.x - STICK.x - this.inset) <= 136 && Math.abs(p.y - STICK.y) <= 122) {
        this.joyPointerId = p.id;
        this._updateStick(p);
      }
    });
    input.on('pointermove', p => {
      if (p.id === this.joyPointerId && p.isDown) this._updateStick(p);
    });
    const release = p => {
      if (p.id === this.joyPointerId) {
        this.joyPointerId = null;
        this.jx = this.jy = 0;
        this._highlight();
      }
      for (const b of Object.values(this.buttons)) b.pointers.delete(p.id);
    };
    input.on('pointerup', release);
    input.on('pointerupoutside', release);
  }

  layout(width, inset) {
    this.inset = inset;
    for (const item of this.leftPad) {
      item.baseX ??= item.x;
      item.x = item.baseX + inset;
    }
    for (const d of ACTIONS) this.buttons[d.id].group.x = d.x + width - 1280 - inset;
    this.bar.x = (width - 1280) / 2;
  }

  _updateStick(p) {
    const dx = p.x - STICK.x - this.inset;
    const dy = p.y - STICK.y;
    const dist = Math.hypot(dx, dy);
    // Narrow vertical cones, with hysteresis so a thumb near the edge doesn't chatter.
    const vertical = Math.abs(dy) / (dist || 1);
    const onVertical = Math.abs(dx) <= 38 && Math.abs(dy) >= 37;
    const held = this.jy === Math.sign(dy);
    const next = onVertical || (Math.abs(dx) > 38 && Math.abs(dy) >= (held ? 55 : 65) && vertical >= (held ? .78 : .86))
      ? Math.sign(dy) : 0;
    if (next < 0 && this.jy >= 0) this.jumpEdge = true;
    this.jy = next;
    this.jx = Math.abs(dx) > (next ? 38 : 27) ? Math.sign(dx) : 0;
    this._highlight();
  }

  _highlight() {
    const active = [this.jx < 0, this.jx > 0, this.jy < 0, this.jy > 0];
    this.directions.forEach((face,i) => {
      face.setFillStyle(active[i] ? 0x009edd : 0x123453, .98)
        .setStrokeStyle(4, active[i] ? 0xffffff : 0x79e5ff);
    });
  }

  _bindKeyboard() {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    const names = [...DIRECTIONS, ...ACTIONS.map(d => d.key)];
    const codes = names.map(k => Phaser.Input.Keyboard.KeyCodes[k]);
    const owned = codes.filter(code => !kb.getCaptures().includes(code));
    this.keys = kb.addKeys(names.join(','), true, false);
    this.scene.events.once('shutdown', () => kb.removeCapture(owned));
    for (const k of names) {
      const action = ACTIONS.find(d => d.key === k);
      this.keys[k].on('down', () => {
        if (!this.enabled) return;
        sound.unlock();
        if (this.touchVisible) {
          this._resetInput();
          this._setMode(false);
        }
        if (action) this._press(action.id);
      });
    }
  }

  consumeInput() {
    if (!this.enabled) return { jx: 0, jy: 0, presses: [] };
    if (!this.touchVisible && this.keys) {
      const k = this.keys;
      this.jx = Number(k.D.isDown || k.RIGHT.isDown) - Number(k.A.isDown || k.LEFT.isDown);
      this.jy = Number(k.S.isDown || k.DOWN.isDown) - Number(k.W.isDown || k.UP.isDown);
    }
    const jy = this.touchVisible ? (this.jumpEdge ? -1 : Math.max(0, this.jy)) : this.jy;
    this.jumpEdge = false;
    return { jx: this.jx, jy, presses: this.pendingPresses.splice(0) };
  }

  _show(d, title, note, fraction = 1, ready = true) {
    const pressed = this.scene.time.now < this.flashUntil[d.id] ||
      (this.touchVisible ? this.buttons[d.id].pointers.size > 0 :
        d === MOVE ? this.jx || this.jy : this.keys?.[d.key].isDown);
    const view = this.touchVisible ? this.buttons[d.id] : this.slots[d.id];
    if (view.pressed === pressed && view.ready === ready && view.title.text === title &&
        view.note.text === note && (this.touchVisible || view.fraction === fraction)) return;
    Object.assign(view, { pressed, ready, fraction });
    view.title.setText(title);
    view.note.setText(note);
    const color = ready ? '#d7faff' : '#ffdf8d';
    if (view.note.style.color !== color) view.note.setColor(color);
    if (this.touchVisible) {
      view.group.setScale(pressed ? 0.92 : 1);
      view.face.setFillStyle(pressed ? d.color : ready ? d.base : 0x17243a, 0.96)
        .setStrokeStyle(pressed ? 6 : 4, pressed ? 0xffffff : d.color);
      view.glow.setAlpha(pressed ? 0.65 : d.id === 'super' && ready ? 0.48 : 0.22);
    } else {
      view.cap.setFillStyle(pressed ? d.color : ready ? d.base : 0x17243a)
        .setStrokeStyle(2, pressed ? 0xffffff : d.color);
      view.rail.setScale(Math.max(0, Math.min(1, fraction)), 1).setAlpha(pressed || ready ? 1 : 0.65);
    }
  }

  updateVisualState(f) {
    if (!f || !this.enabled) return;
    const touch = this.touchVisible;
    const back = f.facing < 0 ? '拉后防 ▶' : '◀ 拉后防';
    if (touch) this.guide.setText(back);
    else this._show(MOVE, '移动跳蹲', back);
    const crouch = this.jy > 0.45;
    const bars = Math.floor(f.energy / this.cfg.energyPerBar);
    const cost = this.cfg.driveReversalCost;
    const full = f.energy >= this.char.super.cost;
    for (const d of ACTIONS) {
      switch (d.id) {
        case 'lp':
          this._show(d, '快拳', '抢招');
          break;
        case 'hk':
          this._show(d, crouch ? '扫腿' : '重踢', crouch ? '下段' : '蹲下扫腿');
          break;
        case 's1':
        case 's2': {
          const skill = d.id === 's1' ? this.char.skill1 : this.char.skill2;
          const cd = d.id === 's1' ? f.s1Cd : f.s2Cd;
          const label = d.id === 's1' ? '技能 1' : '技能 2';
          const countdown = `${(Math.ceil(cd * 10) / 10).toFixed(1)}s`;
          const status = cd > 0 ? countdown : '就绪';
          const short = this.shortNames[d.id === 's1' ? 0 : 1];
          this._show(d, touch ? short : skill.name, touch ? status : `${label} · ${status}`,
            1 - cd / skill.cooldown, cd <= 0);
          break;
        }
        case 'super':
          this._show(d, touch ? '大招' : this.char.super.name,
            (touch ? '' : '大招 · ') + (full ? '已满气' : `${bars}/4 气`),
            f.energy / this.char.super.cost, full);
          break;
        case 'rev':
          this._show(d, '震开', f.energy >= cost ? '耗 1 气' : '需 1 气', f.energy / cost, f.energy >= cost);
          break;
      }
    }
  }
}
