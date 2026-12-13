// Character Select Scene: 5 Street Fighter pixel characters + waiting/lock sync
import { net } from './net.js';
import { sound } from './audio.js';
import { SFEngine } from './sfEngine.js';

export class LobbyScene extends Phaser.Scene {
  constructor() {
    super('LobbyScene');
    this.gameData = null;
    this.selectedCharId = 'ryu_style';
    this.cards = {};
    this.roomReady = false;
  }

  preload() {
    this.load.json('gameData', '/shared/characters.json');
    this.load.image('bg_arena', '/assets/bg_arena.png');
    this.load.spritesheet('vfx_sheet', '/assets/vfx_sheet.png', { frameWidth: 64, frameHeight: 64 });
    const keys = ['char_ryu_style', 'char_ken_style', 'char_chun_style', 'char_titan_style', 'char_crow_style'];
    for (const k of keys) {
      this.load.spritesheet(k, `/assets/${k}.png`, { frameWidth: 64, frameHeight: 64 });
    }
  }

  create() {
    this.gameData = this.cache.json.get('gameData');
    this._registerAnimations();

    if (!window.sfSession) {
      window.sfSession = new SFEngine(this.gameData, net.botMode);
    }
    this.roomReady = net.botMode || Boolean(net.p1Name && net.p2Name);

    this.add.image(640, 360, 'bg_arena').setDisplaySize(1280, 720).setAlpha(0.34);

    this.headerTxt = this.add.text(640, 44, '', {
      fontSize: '28px', fontStyle: 'bold', color: '#facc15', stroke: '#070a14', strokeThickness: 5,
    }).setOrigin(0.5);

    this.subTxt = this.add.text(640, 84, '', {
      fontSize: '15px', color: '#cbd5e1',
    }).setOrigin(0.5);

    this._buildCharacterCards();

    this.detailPanel = this.add.rectangle(460, 565, 760, 145, 0x0f172a, 0.90).setStrokeStyle(2, 0x38bdf8);
    this.detailTitle = this.add.text(104, 508, '', { fontSize: '20px', fontStyle: 'bold', color: '#fb923c' });
    this.detailText = this.add.text(104, 538, '', {
      fontSize: '14px', color: '#e2e8f0', lineSpacing: 6, wordWrap: { width: 710 },
    });

    this.lockBtnBg = this.add.rectangle(1040, 565, 240, 86, 0xea580c, 1)
      .setStrokeStyle(3, 0xfef08a)
      .setInteractive({ useHandCursor: true });
    this.lockBtnTxt = this.add.text(1040, 565, '确认出战！', {
      fontSize: '24px', fontStyle: 'bold', color: '#ffffff',
    }).setOrigin(0.5);

    this.lockBtnBg.on('pointerdown', () => {
      sound.unlock();
      if (!this.roomReady) return;
      sound.playSkill();
      this._chooseChar(this.selectedCharId, true);
    });

    this._updateDetailBox();
    this._wireNetwork();
    this._refreshUI();
  }

  _registerAnimations() {
    for (const c of this.gameData.characters) {
      const k = c.spriteKey;
      if (this.anims.exists(`${k}_idle`)) continue;
      this.anims.create({ key: `${k}_idle`, frames: this.anims.generateFrameNumbers(k, { start: 0, end: 3 }), frameRate: 7, repeat: -1 });
      this.anims.create({ key: `${k}_walk`, frames: this.anims.generateFrameNumbers(k, { start: 4, end: 7 }), frameRate: 9, repeat: -1 });
      this.anims.create({ key: `${k}_crouch`, frames: this.anims.generateFrameNumbers(k, { start: 8, end: 9 }), frameRate: 5, repeat: -1 });
      this.anims.create({ key: `${k}_block_stand`, frames: [{ key: k, frame: 10 }], frameRate: 1 });
      this.anims.create({ key: `${k}_block_crouch`, frames: [{ key: k, frame: 11 }], frameRate: 1 });
      this.anims.create({ key: `${k}_jump`, frames: [{ key: k, frame: 12 }], frameRate: 1 });
      this.anims.create({ key: `${k}_air_atk`, frames: [{ key: k, frame: 13 }], frameRate: 1 });
      this.anims.create({ key: `${k}_lp`, frames: this.anims.generateFrameNumbers(k, { start: 14, end: 15 }), frameRate: 18, repeat: 0 });
      this.anims.create({ key: `${k}_hk`, frames: this.anims.generateFrameNumbers(k, { start: 16, end: 17 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: `${k}_sweep`, frames: this.anims.generateFrameNumbers(k, { start: 18, end: 19 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: `${k}_skill1`, frames: this.anims.generateFrameNumbers(k, { start: 20, end: 21 }), frameRate: 10, repeat: 0 });
      this.anims.create({ key: `${k}_skill2`, frames: this.anims.generateFrameNumbers(k, { start: 22, end: 23 }), frameRate: 10, repeat: 0 });
      this.anims.create({ key: `${k}_super`, frames: this.anims.generateFrameNumbers(k, { start: 24, end: 25 }), frameRate: 10, repeat: -1 });
      this.anims.create({ key: `${k}_hit`, frames: this.anims.generateFrameNumbers(k, { start: 26, end: 27 }), frameRate: 10, repeat: -1 });
      this.anims.create({ key: `${k}_knockdown`, frames: [{ key: k, frame: 28 }], frameRate: 1 });
      this.anims.create({ key: `${k}_getup`, frames: [{ key: k, frame: 29 }], frameRate: 1 });
      this.anims.create({ key: `${k}_victory`, frames: this.anims.generateFrameNumbers(k, { start: 30, end: 31 }), frameRate: 4, repeat: -1 });
    }
    if (!this.anims.exists('vfx_hit')) {
      this.anims.create({ key: 'vfx_wave', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 0, end: 3 }), frameRate: 14, repeat: -1 });
      this.anims.create({ key: 'vfx_flame', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 4, end: 7 }), frameRate: 16, repeat: 0 });
      this.anims.create({ key: 'vfx_kicks', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 8, end: 11 }), frameRate: 18, repeat: 0 });
      this.anims.create({ key: 'vfx_hit', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 12, end: 15 }), frameRate: 20, repeat: 0 });
      this.anims.create({ key: 'vfx_block', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 16, end: 19 }), frameRate: 20, repeat: 0 });
      this.anims.create({ key: 'vfx_dust', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 20, end: 23 }), frameRate: 14, repeat: 0 });
      this.anims.create({ key: 'vfx_super', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 24, end: 27 }), frameRate: 18, repeat: -1 });
      this.anims.create({ key: 'vfx_rev', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 28, end: 31 }), frameRate: 18, repeat: 0 });
    }
  }

  _buildCharacterCards() {
    const chars = this.gameData.characters;
    chars.forEach((c, idx) => {
      const cx = 160 + idx * 240;
      const cy = 295;
      const cardBg = this.add.rectangle(cx, cy, 214, 310, 0x1e293b, 0.92)
        .setStrokeStyle(3, 0x475569)
        .setInteractive({ useHandCursor: true });

      const sprite = this.add.sprite(cx, cy - 42, c.spriteKey).setScale(2.35);
      sprite.play(`${c.spriteKey}_idle`);

      this.add.text(cx, cy + 56, c.name, { fontSize: '19px', fontStyle: 'bold', color: '#f8fafc' }).setOrigin(0.5);
      this.add.text(cx, cy + 84, c.archetype, { fontSize: '12px', color: '#94a3b8' }).setOrigin(0.5);
      this.add.text(cx, cy + 112, `HP ${c.maxHp} · 难度 ${'★'.repeat(c.difficulty)}`, {
        fontSize: '12px', color: '#facc15',
      }).setOrigin(0.5);

      const tagP1 = this.add.text(cx - 56, cy - 134, 'P1', {
        fontSize: '13px', fontStyle: 'bold', color: '#38bdf8', backgroundColor: '#0f172a', padding: { x: 6, y: 3 },
      }).setOrigin(0.5).setVisible(false);
      const tagP2 = this.add.text(cx + 56, cy - 134, 'P2', {
        fontSize: '13px', fontStyle: 'bold', color: '#f87171', backgroundColor: '#0f172a', padding: { x: 6, y: 3 },
      }).setOrigin(0.5).setVisible(false);

      cardBg.on('pointerdown', () => {
        sound.unlock();
        sound.playWhoosh(false);
        this.selectedCharId = c.id;
        this._updateDetailBox();
        this._chooseChar(c.id, false);
      });

      this.cards[c.id] = { cardBg, tagP1, tagP2 };
    });
  }

  _chooseChar(charId, lock) {
    const mySlot = net.botMode ? 1 : (net.mySlot || 1);
    if (net.botMode || net.mySlot === 1) {
      window.sfSession.selectChar(mySlot, charId, lock);
      if (!net.botMode && this.roomReady) {
        net.sendGame({ t: 'state', s: window.sfSession.exportState() });
      }
      if (window.sfSession.phase !== 'char_select') {
        this.scene.start('BattleScene', { gameData: this.gameData });
        return;
      }
    } else {
      net.sendGame({ t: 'char_sel', slot: 2, charId, lock });
    }
    this._refreshUI();
  }

  _wireNetwork() {
    net.offAll('room_ready');
    net.offAll('peer_left');
    net.offAll('game_msg');

    net.on('room_ready', () => {
      this.roomReady = true;
      window.sfSession = new SFEngine(this.gameData, false);
      if (net.mySlot === 1) {
        window.sfSession.selectChar(1, this.selectedCharId, false);
        net.sendGame({ t: 'state', s: window.sfSession.exportState() });
      }
      this._refreshUI();
    });

    net.on('peer_left', () => {
      this.roomReady = false;
      window.sfSession = new SFEngine(this.gameData, false);
      this._refreshUI();
    });

    net.on('game_msg', (msg) => {
      if (!window.sfSession) return;
      if (msg.t === 'char_sel' && net.mySlot === 1) {
        window.sfSession.selectChar(msg.slot, msg.charId, msg.lock);
        net.sendGame({ t: 'state', s: window.sfSession.exportState() });
        if (window.sfSession.phase !== 'char_select') {
          this.scene.start('BattleScene', { gameData: this.gameData });
          return;
        }
        this._refreshUI();
      } else if (msg.t === 'state' && net.mySlot === 2) {
        window.sfSession.importState(msg.s);
        if (window.sfSession.phase !== 'char_select') {
          this.scene.start('BattleScene', { gameData: this.gameData });
          return;
        }
        this._refreshUI();
      }
    });
  }

  _updateDetailBox() {
    const c = this.gameData.characters.find((x) => x.id === this.selectedCharId) || this.gameData.characters[0];
    this.detailTitle.setText(`${c.name}  [${c.title}]`);
    this.detailText.setText(
      `技能1「${c.skill1.name}」: ${c.skill1.desc}\n` +
      `技能2「${c.skill2.name}」: ${c.skill2.desc}\n` +
      `大招(满4气)「${c.super.name}」: ${c.super.desc}`
    );
  }

  _refreshUI() {
    const sim = window.sfSession;
    const f1 = sim.fighters[1];
    const f2 = sim.fighters[2];
    const mySlot = net.botMode ? 1 : (net.mySlot || 1);
    const me = sim.fighters[mySlot];

    if (!this.roomReady) {
      this.headerTxt.setText(`房间 #${net.roomCode} (${net.roomName}) · 等待朋友加入...`);
      this.subTxt.setText(`该房间已在大厅显示为「1/2 等待挑战」，好友在大厅点一下即可进房对打！`);
      this.lockBtnBg.setAlpha(0.45);
      this.lockBtnTxt.setText('等待对手...');
    } else {
      const p2Label = net.botMode ? 'AI 陪练' : (net.p2Name || 'P2');
      this.headerTxt.setText(`选择格斗家 (${Math.ceil(sim.phaseTimer)}s)`);
      this.subTxt.setText(
        `房间 #${net.roomCode} · P1(${net.p1Name || '我'}):${f1.locked ? '已锁定' : '挑选中'}  vs  P2(${p2Label}):${f2.locked ? '已锁定' : '挑选中'}`
      );
      this.lockBtnBg.setAlpha(1);
      if (me.locked) {
        this.lockBtnBg.setFillStyle(0x16a34a, 1);
        this.lockBtnTxt.setText('已锁定 · 等对手');
      } else {
        this.lockBtnBg.setFillStyle(0xea580c, 1);
        this.lockBtnTxt.setText('确认出战！');
      }
    }

    for (const cid of Object.keys(this.cards)) {
      const card = this.cards[cid];
      card.tagP1.setVisible(f1.charId === cid);
      card.tagP2.setVisible(f2.charId === cid);
      const isMine = this.selectedCharId === cid;
      card.cardBg.setStrokeStyle(isMine ? 4 : 2, isMine ? 0xfacc15 : 0x475569);
    }
  }

  update(_t, delta) {
    if (!this.roomReady || !window.sfSession) return;
    if (net.botMode || net.mySlot === 1) {
      if (window.sfSession.phase === 'char_select') {
        const prevT = Math.ceil(window.sfSession.phaseTimer);
        window.sfSession.step(delta / 1000);
        if (window.sfSession.phase !== 'char_select') {
          if (!net.botMode) net.sendGame({ t: 'state', s: window.sfSession.exportState() });
          this.scene.start('BattleScene', { gameData: this.gameData });
          return;
        }
        if (Math.ceil(window.sfSession.phaseTimer) !== prevT) {
          this._refreshUI();
        }
      }
    }
  }
}
