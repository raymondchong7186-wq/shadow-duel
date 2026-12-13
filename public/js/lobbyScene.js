// Boot & Character Select Scene (handles sprite loading, animation registration, and 30s room select)
import { net } from './net.js';
import { sound } from './audio.js';

export class LobbyScene extends Phaser.Scene {
  constructor() {
    super('LobbyScene');
    this.gameData = null;
    this.selectedCharId = 'naruto_style';
    this.cards = {};
  }

  preload() {
    this.load.json('gameData', '/shared/characters.json');
    this.load.image('bg_arena', '/assets/bg_arena.png');
    this.load.spritesheet('vfx_sheet', '/assets/vfx_sheet.png', { frameWidth: 64, frameHeight: 64 });
    const keys = ['char_naruto_style', 'char_sasuke_style', 'char_minato_style', 'char_guy_style', 'char_gaara_style'];
    for (const k of keys) {
      this.load.spritesheet(k, `/assets/${k}.png`, { frameWidth: 64, frameHeight: 64 });
    }
  }

  create() {
    this.gameData = this.cache.json.get('gameData');
    this._registerAnimations();

    // Dimmed arena backdrop
    this.add.image(640, 360, 'bg_arena').setDisplaySize(1280, 720).setAlpha(0.32);

    this.headerTxt = this.add.text(640, 48, '等待加入房间...', {
      fontSize: '28px', fontStyle: 'bold', color: '#facc15',
    }).setOrigin(0.5);

    this.subTxt = this.add.text(640, 88, '', {
      fontSize: '15px', color: '#cbd5e1',
    }).setOrigin(0.5);

    this._buildCharacterCards();

    // Bottom detail box & lock button
    this.detailPanel = this.add.rectangle(460, 565, 760, 145, 0x0f172a, 0.88)
      .setStrokeStyle(2, 0x475569);
    this.detailTitle = this.add.text(104, 508, '', {
      fontSize: '20px', fontStyle: 'bold', color: '#fb923c',
    });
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
      sound.playAtk();
      net.selectChar(this.selectedCharId, true);
    });

    this._updateDetailBox();

    net.offAll('state');
    net.on('state', (st) => this._onServerState(st));

    if (net.latestState) {
      this._onServerState(net.latestState);
    }
  }

  _registerAnimations() {
    for (const c of this.gameData.characters) {
      const k = c.spriteKey;
      if (this.anims.exists(`${k}_idle`)) continue;
      this.anims.create({ key: `${k}_idle`, frames: this.anims.generateFrameNumbers(k, { start: 0, end: 3 }), frameRate: 6, repeat: -1 });
      this.anims.create({ key: `${k}_run`, frames: this.anims.generateFrameNumbers(k, { start: 4, end: 7 }), frameRate: 12, repeat: -1 });
      this.anims.create({ key: `${k}_atk1`, frames: this.anims.generateFrameNumbers(k, { start: 8, end: 9 }), frameRate: 14, repeat: 0 });
      this.anims.create({ key: `${k}_atk2`, frames: this.anims.generateFrameNumbers(k, { start: 10, end: 11 }), frameRate: 14, repeat: 0 });
      this.anims.create({ key: `${k}_atk3`, frames: this.anims.generateFrameNumbers(k, { start: 12, end: 13 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: `${k}_atk4`, frames: this.anims.generateFrameNumbers(k, { start: 14, end: 15 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: `${k}_atk5`, frames: this.anims.generateFrameNumbers(k, { start: 16, end: 17 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: `${k}_skill1`, frames: this.anims.generateFrameNumbers(k, { start: 18, end: 19 }), frameRate: 10, repeat: 0 });
      this.anims.create({ key: `${k}_skill2`, frames: this.anims.generateFrameNumbers(k, { start: 20, end: 21 }), frameRate: 10, repeat: 0 });
      this.anims.create({ key: `${k}_ultimate`, frames: this.anims.generateFrameNumbers(k, { start: 22, end: 23 }), frameRate: 10, repeat: -1 });
      this.anims.create({ key: `${k}_hit`, frames: this.anims.generateFrameNumbers(k, { start: 24, end: 25 }), frameRate: 10, repeat: -1 });
      this.anims.create({ key: `${k}_knockdown`, frames: [{ key: k, frame: 26 }], frameRate: 1 });
      this.anims.create({ key: `${k}_getup`, frames: [{ key: k, frame: 27 }], frameRate: 1 });
      this.anims.create({ key: `${k}_victory`, frames: this.anims.generateFrameNumbers(k, { start: 28, end: 29 }), frameRate: 4, repeat: -1 });
    }
    if (!this.anims.exists('vfx_smoke')) {
      this.anims.create({ key: 'vfx_smoke', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 1, end: 4 }), frameRate: 12, repeat: 0 });
      this.anims.create({ key: 'vfx_spark', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 5, end: 7 }), frameRate: 18, repeat: 0 });
      this.anims.create({ key: 'vfx_rasengan', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 8, end: 11 }), frameRate: 18, repeat: -1 });
      this.anims.create({ key: 'vfx_chidori', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 12, end: 15 }), frameRate: 20, repeat: -1 });
      this.anims.create({ key: 'vfx_fireball', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 16, end: 19 }), frameRate: 14, repeat: -1 });
      this.anims.create({ key: 'vfx_kunai', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 20, end: 21 }), frameRate: 12, repeat: -1 });
      this.anims.create({ key: 'vfx_slash', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 22, end: 23 }), frameRate: 16, repeat: 0 });
      this.anims.create({ key: 'vfx_sand', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 24, end: 27 }), frameRate: 12, repeat: -1 });
      this.anims.create({ key: 'vfx_tiger', frames: this.anims.generateFrameNumbers('vfx_sheet', { start: 28, end: 31 }), frameRate: 16, repeat: -1 });
    }
  }

  _buildCharacterCards() {
    const chars = this.gameData.characters;
    const startX = 160;
    const gap = 240;
    chars.forEach((c, idx) => {
      const cx = startX + idx * gap;
      const cy = 295;
      const cardBg = this.add.rectangle(cx, cy, 214, 310, 0x1e293b, 0.92)
        .setStrokeStyle(3, 0x475569)
        .setInteractive({ useHandCursor: true });

      const sprite = this.add.sprite(cx, cy - 42, c.spriteKey).setScale(2.3);
      sprite.play(`${c.spriteKey}_idle`);

      const nameTxt = this.add.text(cx, cy + 56, c.name, {
        fontSize: '19px', fontStyle: 'bold', color: '#f8fafc',
      }).setOrigin(0.5);

      const archTxt = this.add.text(cx, cy + 84, c.archetype, {
        fontSize: '12px', color: '#94a3b8',
      }).setOrigin(0.5);

      const statsTxt = this.add.text(cx, cy + 112, `HP ${c.maxHp} · 难度 ${'★'.repeat(c.difficulty)}`, {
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
        sound.playAtk();
        this.selectedCharId = c.id;
        this._updateDetailBox();
        net.selectChar(c.id, false);
      });

      this.cards[c.id] = { cardBg, tagP1, tagP2 };
    });
  }

  _updateDetailBox() {
    const c = this.gameData.characters.find((x) => x.id === this.selectedCharId) || this.gameData.characters[0];
    this.detailTitle.setText(`${c.name}  [${c.title}]`);
    this.detailText.setText(
      `技能1「${c.skill1.name}」: ${c.skill1.desc}\n` +
      `技能2「${c.skill2.name}」: ${c.skill2.desc}\n` +
      `奥义(4豆)「${c.skill3.name}」: ${c.skill3.desc}`
    );
  }

  _onServerState(st) {
    if (st.phase === 'waiting') {
      this.headerTxt.setText(`房间号: ${st.roomCode} — 等待对手加入...`);
      this.subTxt.setText(`你是 P${net.mySlot} · 让同学输入相同房间号「${st.roomCode}」即可开始选人`);
      this.lockBtnBg.setAlpha(0.4);
      return;
    }

    if (st.phase === 'char_select') {
      const f1 = st.fighters['1'];
      const f2 = st.fighters['2'];
      const me = st.fighters[String(net.mySlot)];
      this.headerTxt.setText(`房间 ${st.roomCode} · 选择忍者 (${Math.ceil(st.phaseTimer)}s)`);
      this.subTxt.setText(
        `你是 P${net.mySlot}${st.botMode ? ' (对方为AI陪练)' : ''} · ` +
        `P1:${f1.locked ? '已锁定' : '挑选'} / P2:${f2.locked ? '已锁定' : '挑选'}`
      );

      for (const cid of Object.keys(this.cards)) {
        const card = this.cards[cid];
        const isP1 = f1.charId === cid;
        const isP2 = f2.charId === cid;
        const isMine = this.selectedCharId === cid;
        card.tagP1.setVisible(isP1);
        card.tagP2.setVisible(isP2);
        card.cardBg.setStrokeStyle(isMine ? 4 : 2, isMine ? 0xfacc15 : 0x475569);
      }

      if (me && me.locked) {
        this.lockBtnBg.setFillStyle(0x16a34a, 1);
        this.lockBtnTxt.setText('已锁定 · 等对手');
      } else {
        this.lockBtnBg.setFillStyle(0xea580c, 1);
        this.lockBtnTxt.setText('确认出战！');
      }
      return;
    }

    if (st.phase === 'round_intro' || st.phase === 'fighting' || st.phase === 'round_over' || st.phase === 'match_over') {
      this.scene.start('BattleScene', { gameData: this.gameData, initialState: st });
    }
  }
}
