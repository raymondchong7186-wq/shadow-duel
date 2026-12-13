// Pure deterministic Street Fighter 2D Combat Engine
// Used identically for: Solo AI Practice, P1 WebRTC Host, and P2 0ms Client Prediction

export function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

export class SFEngine {
  constructor(gameData, botMode = false) {
    this.gameData = gameData;
    this.cfg = gameData.matchConfig;
    this.charMap = {};
    for (const c of gameData.characters) {
      this.charMap[c.id] = c;
    }
    this.botMode = botMode;
    this.phase = 'char_select'; // char_select -> round_intro -> fighting -> round_over -> match_over
    this.roundNum = 1;
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.phaseTimer = 30.0;
    this.roundTimer = this.cfg.roundSeconds;
    this.hitstopTimer = 0;
    this.winnerSlot = 0;
    this.lastRoundWinner = 0;
    this.lastRoundReason = '';

    this.fighters = {
      1: this._makeFighter(1, 'ryu_style', false),
      2: this._makeFighter(2, 'ken_style', botMode),
    };
    this.projectiles = [];
    this._projUid = 1;
    this.events = [];
  }

  _makeFighter(slot, charId, isBot) {
    const c = this.charMap[charId] || this.gameData.characters[0];
    return {
      slot,
      charId: c.id,
      isBot,
      locked: isBot,
      x: slot === 1 ? 470 : 970,
      y: 0, // Height above ground (>= 0)
      vx: 0,
      vy: 0,
      facing: slot === 1 ? 1 : -1,
      hp: c.maxHp,
      maxHp: c.maxHp,
      energy: 0,
      state: 'idle', // idle|walk|crouch|jump|block_stand|block_crouch|attack|skill1|skill2|super|hitstun|blockstun|knockdown|getup
      moveId: '', // lp|hk|sweep|airAtk|skill1|skill2|super
      stateTimer: 0,
      stateDuration: 0,
      hasHit: false,
      hitFlags: {},
      castId: 0,
      s1Cd: 0,
      s2Cd: 0,
      invTimer: 0,
      projInvTimer: 0,
      armorTimer: 0,
      hitstunTimer: 0,
      blockstunTimer: 0,
      crouchBlockFlag: false,
      comboHits: 0,
      totalDamage: 0,
      maxCombo: 0,
      currentComboDealt: 0,
      input: { jx: 0, jy: 0, presses: [] },
      botTimer: 0,
    };
  }

  selectChar(slot, charId, lock = false) {
    if (this.phase !== 'char_select') return;
    const f = this.fighters[slot];
    if (!f) return;
    if (this.charMap[charId]) {
      f.charId = charId;
      f.maxHp = this.charMap[charId].maxHp;
      f.hp = f.maxHp;
    }
    if (lock) f.locked = true;
    if (this.fighters[1].locked && this.fighters[2].locked) {
      this.startMatch();
    }
  }

  startMatch() {
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.roundNum = 1;
    this.winnerSlot = 0;
    for (const s of [1, 2]) {
      const f = this.fighters[s];
      f.energy = 0;
      f.totalDamage = 0;
      f.maxCombo = 0;
      f.currentComboDealt = 0;
    }
    this._beginRound();
  }

  _beginRound() {
    for (const s of [1, 2]) {
      const f = this.fighters[s];
      const c = this.charMap[f.charId] || this.gameData.characters[0];
      f.maxHp = c.maxHp;
      f.hp = c.maxHp;
      f.x = s === 1 ? 470 : 970;
      f.y = 0;
      f.vx = 0;
      f.vy = 0;
      f.facing = s === 1 ? 1 : -1;
      f.state = 'idle';
      f.moveId = '';
      f.stateTimer = 0;
      f.stateDuration = 0;
      f.hasHit = false;
      f.hitFlags = {};
      f.s1Cd = 0;
      f.s2Cd = 0;
      f.invTimer = 0;
      f.projInvTimer = 0;
      f.armorTimer = 0;
      f.hitstunTimer = 0;
      f.blockstunTimer = 0;
      f.comboHits = 0;
      f.currentComboDealt = 0;
      f.input = { jx: 0, jy: 0, presses: [] };
    }
    this.projectiles = [];
    this.hitstopTimer = 0;
    this.roundTimer = this.cfg.roundSeconds;
    this.phase = 'round_intro';
    this.phaseTimer = 1.5;
    this.events.push({ type: 'round_start', round: this.roundNum });
  }

  requestRematch() {
    if (this.phase !== 'match_over') return;
    this.phase = 'char_select';
    this.phaseTimer = 30.0;
    this.fighters[1].locked = false;
    this.fighters[2].locked = this.botMode;
    if (this.botMode) {
      const pool = this.gameData.characters;
      this.fighters[2].charId = pool[Math.floor(Math.random() * pool.length)].id;
    }
  }

  setInput(slot, jx, jy, presses = []) {
    const f = this.fighters[slot];
    if (!f) return;
    f.input.jx = clamp(jx, -1, 1);
    f.input.jy = clamp(jy, -1, 1);
    if (presses && presses.length) {
      for (const p of presses) {
        if (!f.input.presses.includes(p)) f.input.presses.push(p);
      }
    }
  }

  step(dt) {
    this.events = [];

    if (this.phase === 'char_select') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.fighters[1].locked = true;
        this.fighters[2].locked = true;
        this.startMatch();
      }
      return this.events;
    }

    if (this.phase === 'round_intro') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
      }
      return this.events;
    }

    if (this.phase === 'round_over') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.p1Wins >= this.cfg.roundsToWin || this.p2Wins >= this.cfg.roundsToWin) {
          this.phase = 'match_over';
          this.winnerSlot = this.p1Wins >= this.cfg.roundsToWin ? 1 : 2;
          this.events.push({ type: 'match_end', winner: this.winnerSlot });
        } else {
          this.roundNum += 1;
          this._beginRound();
        }
      }
      return this.events;
    }

    if (this.phase !== 'fighting') return this.events;

    if (this.botMode) this._stepBot(dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return this.events;
    }

    this.roundTimer = Math.max(0, this.roundTimer - dt);
    if (this.roundTimer <= 0) {
      this._finishRoundByTime();
      return this.events;
    }

    this._updateFighter(this.fighters[1], this.fighters[2], dt);
    this._updateFighter(this.fighters[2], this.fighters[1], dt);
    this._resolvePushboxes();
    this._updateProjectiles(dt);

    // Check KO
    const dead1 = this.fighters[1].hp <= 0;
    const dead2 = this.fighters[2].hp <= 0;
    if (dead1 || dead2) {
      if (dead1 && dead2) this._awardRound(0, 'draw');
      else if (dead2) this._awardRound(1, 'ko');
      else this._awardRound(2, 'ko');
    }

    return this.events;
  }

  _finishRoundByTime() {
    const r1 = this.fighters[1].hp / this.fighters[1].maxHp;
    const r2 = this.fighters[2].hp / this.fighters[2].maxHp;
    if (Math.abs(r1 - r2) < 1e-6) this._awardRound(0, 'draw');
    else if (r1 > r2) this._awardRound(1, 'timeover');
    else this._awardRound(2, 'timeover');
  }

  _awardRound(winner, reason) {
    if (winner === 1) this.p1Wins += 1;
    else if (winner === 2) this.p2Wins += 1;
    this.lastRoundWinner = winner;
    this.lastRoundReason = reason;
    this.phase = 'round_over';
    this.phaseTimer = 2.3;
    this.events.push({ type: 'ko', winner, reason });
  }

  _isHoldingBack(f) {
    return (f.facing === 1 && f.input.jx < -0.35) || (f.facing === -1 && f.input.jx > 0.35);
  }

  _canBlock(f) {
    if (f.y > 0) return false;
    return f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block_stand' || f.state === 'block_crouch' || f.state === 'blockstun';
  }

  _updateFighter(f, opp, dt) {
    const c = this.charMap[f.charId] || this.gameData.characters[0];
    f.s1Cd = Math.max(0, f.s1Cd - dt);
    f.s2Cd = Math.max(0, f.s2Cd - dt);
    f.invTimer = Math.max(0, f.invTimer - dt);
    f.projInvTimer = Math.max(0, f.projInvTimer - dt);
    f.armorTimer = Math.max(0, f.armorTimer - dt);

    const presses = f.input.presses.splice(0, f.input.presses.length);
    const revCombo = presses.includes('rev') || (presses.includes('lp') && presses.includes('hk'));

    // Auto-facing when grounded in neutral
    if (f.y <= 0 && (f.state === 'idle' || f.state === 'walk' || f.state === 'crouch' || f.state === 'block_stand' || f.state === 'block_crouch')) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Drive Reversal (防御震开: 1 bar = 25 energy)
    if (revCombo && f.y <= 0 && f.energy >= this.cfg.driveReversalCost && (f.state === 'blockstun' || f.state === 'idle' || f.state === 'walk' || f.state === 'crouch')) {
      f.energy -= this.cfg.driveReversalCost;
      f.state = 'attack';
      f.moveId = 'reversal';
      f.stateTimer = 0;
      f.stateDuration = 0.28;
      f.blockstunTimer = 0;
      f.invTimer = 0.30;
      f.vx = 0;
      this.events.push({ type: 'vfx', kind: 'reversal', x: f.x, y: 40, facing: f.facing });
      this.events.push({ type: 'sfx', kind: 'reversal' });
      if (Math.abs(opp.x - f.x) <= 170 && opp.y < 110) {
        opp.vx = (opp.x >= f.x ? 1 : -1) * 420;
        opp.state = 'hitstun';
        opp.hitstunTimer = 0.28;
      }
      return;
    }

    if (f.state === 'hitstun') {
      f.hitstunTimer = Math.max(0, f.hitstunTimer - dt);
      this._applyPhysics(f, dt);
      if (f.y <= 0 && f.hitstunTimer <= 0) {
        f.state = 'idle';
        f.comboHits = 0;
        opp.currentComboDealt = 0;
      }
      return;
    }

    if (f.state === 'blockstun') {
      f.blockstunTimer = Math.max(0, f.blockstunTimer - dt);
      this._applyPhysics(f, dt);
      if (f.blockstunTimer <= 0) {
        f.state = f.input.jy > 0.45 ? 'crouch' : 'idle';
      }
      return;
    }

    if (f.state === 'knockdown') {
      f.stateTimer += dt;
      this._applyPhysics(f, dt);
      if (f.y <= 0 && f.stateTimer >= f.stateDuration) {
        f.state = 'getup';
        f.stateTimer = 0;
        f.stateDuration = 0.26;
        f.invTimer = 0.45;
      }
      return;
    }

    if (f.state === 'getup') {
      f.stateTimer += dt;
      if (f.stateTimer >= f.stateDuration) {
        f.state = 'idle';
        f.comboHits = 0;
        opp.currentComboDealt = 0;
      }
      return;
    }

    // Active attack / jump-attack / skills / super
    if (f.state === 'attack' || f.state === 'skill1' || f.state === 'skill2' || f.state === 'super') {
      f.stateTimer += dt;

      if (f.moveId === 'reversal') {
        if (f.stateTimer >= f.stateDuration) f.state = 'idle';
        return;
      }

      if (f.state === 'attack') {
        const m = c[f.moveId];
        if (!f.hasHit && f.stateTimer >= m.startup && f.stateTimer <= m.startup + m.active) {
          if (this._checkMelee(f, opp, m, false)) {
            f.hasHit = true;
          }
        }
        // Fast LP chain cancel into HK/Sweep or Special on hit/block!
        if (f.moveId === 'lp' && f.stateTimer >= m.startup + 0.04) {
          if (this._tryStartSkill(f, opp, c, presses)) return;
          if (presses.includes('hk')) {
            this._startNormal(f, c, f.input.jy > 0.45 ? 'sweep' : 'hk');
            return;
          }
        }
        this._applyPhysics(f, dt);
        if (f.moveId === 'airAtk' && f.y <= 0) {
          f.state = 'idle';
          f.moveId = '';
          f.vx = 0;
          return;
        }
        if (f.stateTimer >= f.stateDuration) {
          f.state = f.y > 0 ? 'jump' : (f.input.jy > 0.45 ? 'crouch' : 'idle');
          f.moveId = '';
        }
        return;
      }

      this._stepSpecial(f, opp, c, dt);
      this._applyPhysics(f, dt);
      if (f.stateTimer >= f.stateDuration && f.y <= 0) {
        f.state = 'idle';
        f.moveId = '';
        f.vx = 0;
      }
      return;
    }

    // Airborne jump state (allows airAtk!)
    if (f.state === 'jump' || f.y > 0) {
      if ((presses.includes('lp') || presses.includes('hk')) && f.moveId !== 'airAtk') {
        const m = c.airAtk;
        f.state = 'attack';
        f.moveId = 'airAtk';
        f.stateTimer = 0;
        f.stateDuration = m.startup + m.active + m.recovery;
        f.hasHit = false;
        this.events.push({ type: 'sfx', slot: f.slot, kind: 'whoosh' });
      }
      this._applyPhysics(f, dt);
      if (f.y <= 0) {
        f.state = 'idle';
        f.moveId = '';
        f.vx = 0;
      }
      return;
    }

    // Ground Neutral: Check Skills -> Normals -> Jump -> Crouch -> Walk/Block
    if (this._tryStartSkill(f, opp, c, presses)) return;

    if (presses.includes('lp')) {
      this._startNormal(f, c, 'lp');
      return;
    }
    if (presses.includes('hk')) {
      this._startNormal(f, c, f.input.jy > 0.45 ? 'sweep' : 'hk');
      return;
    }

    // Jump UP!
    if (f.input.jy < -0.45) {
      f.state = 'jump';
      f.y = 2;
      f.vy = c.jumpVy;
      f.vx = Math.abs(f.input.jx) > 0.25 ? Math.sign(f.input.jx) * c.jumpVx : 0;
      this.events.push({ type: 'sfx', slot: f.slot, kind: 'jump' });
      return;
    }

    // Crouch / Crouch Block
    if (f.input.jy > 0.45) {
      f.vx = 0;
      f.state = this._isHoldingBack(f) ? 'block_crouch' : 'crouch';
      return;
    }

    // Walk Forward / Walk Back (Hold Back = Auto-Stand Block ready!)
    if (Math.abs(f.input.jx) > 0.2) {
      const movingFwd = Math.sign(f.input.jx) === f.facing;
      const spd = movingFwd ? c.walkFwd : c.walkBack;
      f.vx = Math.sign(f.input.jx) * spd;
      f.state = 'walk';
    } else {
      f.vx = 0;
      f.state = 'idle';
    }

    this._applyPhysics(f, dt);
  }

  _startNormal(f, c, moveId) {
    const m = c[moveId];
    f.state = 'attack';
    f.moveId = moveId;
    f.stateTimer = 0;
    f.stateDuration = m.startup + m.active + m.recovery;
    f.hasHit = false;
    f.vx = 0;
    this.events.push({ type: 'sfx', slot: f.slot, kind: moveId === 'lp' ? 'whoosh' : 'heavy_whoosh' });
  }

  _tryStartSkill(f, opp, c, presses) {
    if (f.y > 0) return false;
    if (presses.includes('super') && f.energy >= this.cfg.maxEnergy) {
      f.energy = 0;
      f.castId += 1;
      f.state = 'super';
      f.moveId = 'super';
      f.stateTimer = 0;
      f.stateDuration = c.super.startup + c.super.recovery + 0.35;
      f.hitFlags = {};
      f.invTimer = 0.45;
      f.vx = 0;
      f.facing = opp.x >= f.x ? 1 : -1;
      this.events.push({ type: 'super_flash', slot: f.slot, name: c.super.name });
      this.events.push({ type: 'sfx', kind: 'super' });
      return true;
    }
    if (presses.includes('s1') && f.s1Cd <= 0) {
      f.s1Cd = c.skill1.cooldown;
      f.castId += 1;
      f.state = 'skill1';
      f.moveId = 'skill1';
      f.stateTimer = 0;
      f.stateDuration = c.skill1.startup + c.skill1.recovery;
      f.hitFlags = {};
      f.vx = 0;
      f.facing = opp.x >= f.x ? 1 : -1;
      this.events.push({ type: 'sfx', kind: 'skill' });
      return true;
    }
    if (presses.includes('s2') && f.s2Cd <= 0) {
      f.s2Cd = c.skill2.cooldown;
      f.castId += 1;
      f.state = 'skill2';
      f.moveId = 'skill2';
      f.stateTimer = 0;
      f.stateDuration = c.skill2.startup + c.skill2.recovery;
      f.hitFlags = {};
      f.vx = 0;
      f.facing = opp.x >= f.x ? 1 : -1;
      this.events.push({ type: 'sfx', kind: 'skill' });
      return true;
    }
    return false;
  }

  _stepSpecial(f, opp, c, dt) {
    const t = f.stateTimer;
    const fl = f.hitFlags;
    const cid = f.charId;

    // --- RYU ---
    if (cid === 'ryu_style') {
      if (f.state === 'skill1' && t >= c.skill1.startup && !fl.fired) {
        fl.fired = true;
        this._spawnProj(f.slot, 'hadouken', f.x + f.facing * 56, 48, f.facing * 490, 0, 38, c.skill1.damage, 'mid', 120, 0.28, 0.16, 0.06, 2.0, false);
      } else if (f.state === 'skill2') {
        if (t < 0.16) f.invTimer = Math.max(f.invTimer, 0.05);
        if (t >= c.skill2.startup && !fl.leap) {
          fl.leap = true;
          f.y = 4;
          f.vy = 630;
          f.vx = f.facing * 175;
          f.stateDuration = 0.68;
        }
        if (fl.leap && !fl.hit && t <= 0.34) {
          if (this._checkMelee(f, opp, { rangeX: 105, damage: c.skill2.damage, hitLevel: 'mid', pushHit: 165, pushBlock: 135, hitstun: 0.45, blockstun: 0.18, hitstop: 0.09, knockdown: true, launchY: 420 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'super' && t >= c.super.startup && !fl.beam) {
        fl.beam = true;
        this._spawnProj(f.slot, 'super_beam', f.x + f.facing * 65, 52, f.facing * 720, 0, 56, 80, 'mid', 130, 0.34, 0.20, 0.05, 1.4, true, 0.12);
      }
    }
    // --- KEN ---
    else if (cid === 'ken_style') {
      if (f.state === 'skill1') {
        if (t >= 0.10 && t <= 0.44) f.vx = f.facing * 355;
        if (t >= 0.14 && !fl.h1) {
          fl.h1 = true;
          this.events.push({ type: 'vfx', kind: 'flame', x: f.x, y: 45, facing: f.facing });
          this._checkMelee(f, opp, { rangeX: 112, damage: 50, hitLevel: 'mid', pushHit: 75, pushBlock: 60, hitstun: 0.30, blockstun: 0.16, hitstop: 0.05 }, true);
        }
        if (t >= 0.30 && !fl.h2) {
          fl.h2 = true;
          this._checkMelee(f, opp, { rangeX: 118, damage: 55, hitLevel: 'mid', pushHit: 165, pushBlock: 130, hitstun: 0.38, blockstun: 0.18, hitstop: 0.075, knockdown: true, launchY: 260 }, true);
        }
      } else if (f.state === 'skill2') {
        if (t >= c.skill2.startup && !fl.leap) {
          fl.leap = true;
          f.y = 4;
          f.vy = 600;
          f.vx = f.facing * 215;
          f.stateDuration = 0.66;
          this.events.push({ type: 'vfx', kind: 'flame', x: f.x, y: 55, facing: f.facing });
        }
        if (fl.leap && !fl.hit && t <= 0.36) {
          if (this._checkMelee(f, opp, { rangeX: 108, damage: c.skill2.damage, hitLevel: 'mid', pushHit: 170, pushBlock: 135, hitstun: 0.45, blockstun: 0.18, hitstop: 0.09, knockdown: true, launchY: 410 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'super') {
        if (t >= 0.18 && t <= 0.56) f.vx = f.facing * 480;
        for (const [idx, stamp] of [[0, 0.20], [1, 0.36], [2, 0.52]]) {
          const k = `k${idx}`;
          if (t >= stamp && !fl[k]) {
            fl[k] = true;
            this.events.push({ type: 'vfx', kind: 'flame', x: f.x + f.facing * 40, y: 45, facing: f.facing });
            const fin = idx === 2;
            this._checkMelee(f, opp, { rangeX: 122, damage: fin ? 105 : 70, hitLevel: 'mid', pushHit: fin ? 210 : 60, pushBlock: 90, hitstun: 0.40, blockstun: 0.18, hitstop: fin ? 0.12 : 0.05, knockdown: fin, launchY: fin ? 380 : 0 }, false, true);
          }
        }
      }
    }
    // --- CHUN ---
    else if (cid === 'chun_style') {
      if (f.state === 'skill1') {
        for (const [idx, stamp] of [[0, 0.11], [1, 0.22], [2, 0.33]]) {
          const k = `c${idx}`;
          if (t >= stamp && !fl[k]) {
            fl[k] = true;
            this.events.push({ type: 'vfx', kind: 'rapid_kicks', x: f.x + f.facing * 52, y: 44, facing: f.facing });
            const fin = idx === 2;
            this._checkMelee(f, opp, { rangeX: 118, damage: fin ? 38 : 32, hitLevel: 'mid', pushHit: fin ? 150 : 35, pushBlock: fin ? 120 : 25, hitstun: 0.30, blockstun: 0.16, hitstop: 0.04 }, true);
          }
        }
      } else if (f.state === 'skill2') {
        if (t >= c.skill2.startup && !fl.leap) {
          fl.leap = true;
          f.y = 6;
          f.vy = 470;
          f.vx = f.facing * 390;
          f.stateDuration = 0.62;
        }
        if (fl.leap && !fl.hit && t >= 0.22 && t <= 0.48) {
          if (this._checkMelee(f, opp, { rangeX: 115, damage: c.skill2.damage, hitLevel: 'overhead', pushHit: 145, pushBlock: 115, hitstun: 0.38, blockstun: 0.18, hitstop: 0.08 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'super') {
        if (t >= 0.16 && t <= 0.56) f.vx = f.facing * 450;
        for (const [idx, stamp] of [[0, 0.18], [1, 0.30], [2, 0.42], [3, 0.54]]) {
          const k = `s${idx}`;
          if (t >= stamp && !fl[k]) {
            fl[k] = true;
            this.events.push({ type: 'vfx', kind: 'rapid_kicks', x: f.x + f.facing * 52, y: 44, facing: f.facing });
            const fin = idx === 3;
            this._checkMelee(f, opp, { rangeX: 122, damage: fin ? 85 : 50, hitLevel: 'mid', pushHit: fin ? 190 : 40, pushBlock: 75, hitstun: 0.36, blockstun: 0.18, hitstop: fin ? 0.11 : 0.04, knockdown: fin, launchY: fin ? 340 : 0 }, false, true);
          }
        }
      }
    }
    // --- TITAN ---
    else if (cid === 'titan_style') {
      if (f.state === 'skill1') {
        if (t <= 0.26) f.armorTimer = Math.max(f.armorTimer, 0.06);
        if (t >= c.skill1.startup && t <= 0.44) f.vx = f.facing * 420;
        if (t >= c.skill1.startup && !fl.hit) {
          if (this._checkMelee(f, opp, { rangeX: 118, damage: c.skill1.damage, hitLevel: 'mid', pushHit: 210, pushBlock: 150, hitstun: 0.40, blockstun: 0.18, hitstop: 0.09, knockdown: true, launchY: 220 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'skill2') {
        if (t >= c.skill2.startup && !fl.grab) {
          fl.grab = true;
          if (opp.y <= 35 && Math.abs(opp.x - f.x) <= 118 && opp.invTimer <= 0) {
            this._checkMelee(f, opp, { rangeX: 124, damage: c.skill2.damage, hitLevel: 'grab', pushHit: 220, pushBlock: 0, hitstun: 0.50, blockstun: 0, hitstop: 0.12, knockdown: true, launchY: 360 }, true);
          }
        }
      } else if (f.state === 'super') {
        if (t >= 0.20 && !fl.jump) {
          fl.jump = true;
          f.y = 6;
          f.vy = 560;
          f.vx = f.facing * 180;
          f.stateDuration = 0.72;
        }
        if (fl.jump && f.y <= 0 && !fl.slam) {
          fl.slam = true;
          this.events.push({ type: 'vfx', kind: 'dust', x: f.x, y: 10, facing: f.facing });
          this._checkMelee(f, opp, { rangeX: 340, damage: c.super.damage, hitLevel: 'low', pushHit: 250, pushBlock: 180, hitstun: 0.50, blockstun: 0.22, hitstop: 0.14, knockdown: true, launchY: 420 }, false, true);
        }
      }
    }
    // --- CROW ---
    else if (cid === 'crow_style') {
      if (f.state === 'skill1') {
        if (t >= c.skill1.startup && t <= 0.34) f.vx = f.facing * 560;
        if (t >= c.skill1.startup && !fl.hit) {
          if (this._checkMelee(f, opp, { rangeX: 112, damage: c.skill1.damage, hitLevel: 'mid', pushHit: 165, pushBlock: 130, hitstun: 0.36, blockstun: 0.18, hitstop: 0.08 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'skill2') {
        if (t < 0.24) f.projInvTimer = Math.max(f.projInvTimer, 0.06);
        if (t >= c.skill2.startup && t <= 0.38) f.vx = f.facing * 430;
        if (t >= 0.16 && !fl.hit) {
          if (this._checkMelee(f, opp, { rangeX: 114, damage: c.skill2.damage, hitLevel: 'mid', pushHit: 175, pushBlock: 135, hitstun: 0.42, blockstun: 0.18, hitstop: 0.09, knockdown: true, launchY: 360 }, true)) {
            fl.hit = true;
          }
        }
      } else if (f.state === 'super') {
        if (t >= 0.17 && t <= 0.55) f.vx = f.facing * 440;
        for (const [idx, stamp] of [[0, 0.19], [1, 0.29], [2, 0.39], [3, 0.51]]) {
          const k = `b${idx}`;
          if (t >= stamp && !fl[k]) {
            fl[k] = true;
            const fin = idx === 3;
            this._checkMelee(f, opp, { rangeX: 115, damage: fin ? 90 : 50, hitLevel: 'mid', pushHit: fin ? 200 : 40, pushBlock: 75, hitstun: 0.38, blockstun: 0.18, hitstop: fin ? 0.12 : 0.04, knockdown: fin, launchY: fin ? 380 : 0 }, false, true);
          }
        }
      }
    }
  }

  _spawnProj(ownerSlot, kind, x, y, vx, vy, radius, damage, hitLevel, pushHit, hitstun, blockstun, hitstop, ttl, pierce = false, multiInterval = 0) {
    this.projectiles.push({
      uid: this._projUid++,
      ownerSlot,
      kind,
      x,
      y,
      vx,
      vy,
      facing: vx >= 0 ? 1 : -1,
      radius,
      damage,
      hitLevel,
      pushHit,
      pushBlock: pushHit * 0.78,
      hitstun,
      blockstun,
      hitstop,
      ttl,
      pierce,
      multiInterval,
      hitCd: 0,
    });
  }

  _updateProjectiles(dt) {
    const next = [];
    for (const p of this.projectiles) {
      p.ttl -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.hitCd = Math.max(0, p.hitCd - dt);
      const attacker = this.fighters[p.ownerSlot];
      const opp = this.fighters[3 - p.ownerSlot];
      let dead = p.ttl <= 0 || p.x < 30 || p.x > this.cfg.worldWidth - 30;

      if (!dead && p.hitCd <= 0 && opp.invTimer <= 0 && opp.projInvTimer <= 0) {
        const oppHeight = (opp.state === 'crouch' || opp.state === 'block_crouch') ? 54 : 86;
        if (Math.abs(p.x - opp.x) <= p.radius + 26 && p.y >= opp.y && p.y <= opp.y + oppHeight) {
          this._resolveHit(attacker, opp, p, p.kind !== 'super_beam', p.kind === 'super_beam');
          if (p.multiInterval > 0) p.hitCd = p.multiInterval;
          else if (!p.pierce) dead = true;
        }
      }
      if (!dead) next.push(p);
    }
    this.projectiles = next;
  }

  _checkMelee(attacker, defender, move, isSkill, isSuper = false) {
    if (defender.invTimer > 0) return false;
    if (defender.state === 'knockdown' || defender.state === 'getup') return false;
    const hitX = attacker.x + attacker.facing * (move.rangeX * 0.5);
    const dist = Math.abs(defender.x - hitX);
    const dy = Math.abs(attacker.y - defender.y);
    if (dist <= move.rangeX * 0.58 + 26 && dy <= 95) {
      this._resolveHit(attacker, defender, move, isSkill, isSuper);
      return true;
    }
    return false;
  }

  _resolveHit(attacker, defender, move, isSkill, isSuper) {
    const level = move.hitLevel || 'mid';
    let blocked = false;

    if (level !== 'grab' && this._canBlock(defender) && this._isHoldingBack(defender)) {
      const crouching = defender.input.jy > 0.45 || defender.state === 'block_crouch';
      if (level === 'low' && crouching) blocked = true;
      else if (level === 'overhead' && !crouching) blocked = true;
      else if (level === 'mid') blocked = true;
    }

    if (blocked) {
      const chip = (isSkill || isSuper) ? Math.max(0, Math.round(move.damage * 0.10)) : 0;
      if (chip > 0 && defender.hp > 1) {
        defender.hp = Math.max(1, defender.hp - chip);
        attacker.totalDamage += chip;
      }
      defender.energy = Math.min(this.cfg.maxEnergy, defender.energy + this.cfg.energyPerBlock);
      defender.state = 'blockstun';
      defender.blockstunTimer = move.blockstun || 0.16;
      const push = (move.pushBlock || 80);
      this._applyPushback(attacker, defender, push);
      this.hitstopTimer = Math.max(this.hitstopTimer, (move.hitstop || 0.04) * 0.7);
      this.events.push({ type: 'block', target: defender.slot, x: (attacker.x + defender.x) / 2, y: defender.y + 46, chip });
      return;
    }

    // Combo Scaling (prevents 1-combo kill!)
    const scaleIdx = Math.min(defender.comboHits, this.cfg.comboScaling.length - 1);
    const scaledDmg = Math.max(4, Math.round(move.damage * this.cfg.comboScaling[scaleIdx]));

    defender.hp = Math.max(0, defender.hp - scaledDmg);
    attacker.totalDamage += scaledDmg;
    defender.comboHits += 1;
    attacker.currentComboDealt += 1;
    if (attacker.currentComboDealt > attacker.maxCombo) attacker.maxCombo = attacker.currentComboDealt;

    // Energy gain
    if (!isSuper) {
      const gain = isSkill ? this.cfg.energyPerSkillHit : this.cfg.energyPerNormalHit;
      attacker.energy = Math.min(this.cfg.maxEnergy, attacker.energy + gain);
    }

    this._applyPushback(attacker, defender, move.pushHit || 100);
    this.hitstopTimer = Math.max(this.hitstopTimer, move.hitstop || 0.05);

    // Super armor check (Titan Skill 1 resists stun from normals)
    if (defender.armorTimer > 0 && !isSuper && level !== 'grab') {
      this.events.push({ type: 'hit', target: defender.slot, x: defender.x, y: defender.y + 46, damage: scaledDmg, combo: attacker.currentComboDealt, shake: 4 });
      return;
    }

    if (move.knockdown) {
      defender.state = 'knockdown';
      defender.stateTimer = 0;
      defender.stateDuration = 0.55;
      if (move.launchY) {
        defender.y = Math.max(defender.y, 4);
        defender.vy = move.launchY;
      }
    } else {
      defender.state = 'hitstun';
      defender.hitstunTimer = move.hitstun || 0.25;
      if (defender.y > 0) defender.vy = Math.max(defender.vy, 260);
    }

    const shake = isSuper ? 10 : (move.damage >= 60 ? 5 : 2);
    this.events.push({
      type: 'hit', target: defender.slot, x: defender.x, y: defender.y + 48,
      damage: scaledDmg, combo: attacker.currentComboDealt, shake,
    });
  }

  _applyPushback(attacker, defender, amount) {
    const dir = defender.x >= attacker.x ? 1 : -1;
    const prevX = defender.x;
    defender.x = clamp(defender.x + dir * amount, this.cfg.stageLeft, this.cfg.stageRight);
    const moved = Math.abs(defender.x - prevX);
    // Corner pushback pushes attacker back if defender hit wall!
    if (moved < amount * 0.85) {
      const remain = amount - moved;
      attacker.x = clamp(attacker.x - dir * remain, this.cfg.stageLeft, this.cfg.stageRight);
    }
  }

  _applyPhysics(f, dt) {
    f.x = clamp(f.x + f.vx * dt, this.cfg.stageLeft, this.cfg.stageRight);
    if (f.y <= 0 && (f.state === 'hitstun' || f.state === 'blockstun')) {
      f.vx *= Math.max(0, 1 - 6.5 * dt);
    }
    if (f.y > 0 || f.vy !== 0) {
      f.vy -= this.cfg.gravity * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        f.vx = 0;
      }
    }
    const other = this.fighters[3 - f.slot];
    if (Math.abs(f.x - other.x) > this.cfg.maxSeparation) {
      const mid = (f.x + other.x) / 2;
      f.x = clamp(mid + Math.sign(f.x - other.x) * (this.cfg.maxSeparation / 2), this.cfg.stageLeft, this.cfg.stageRight);
    }
  }

  _resolvePushboxes() {
    const p1 = this.fighters[1];
    const p2 = this.fighters[2];
    if (p1.y < 36 && p2.y < 36) {
      const dist = Math.abs(p1.x - p2.x);
      if (dist < 56) {
        const push = (56 - dist) * 0.5;
        const dir = p1.x <= p2.x ? -1 : 1;
        p1.x = clamp(p1.x + dir * push, this.cfg.stageLeft, this.cfg.stageRight);
        p2.x = clamp(p2.x - dir * push, this.cfg.stageLeft, this.cfg.stageRight);
      }
    }
  }

  _stepBot(dt) {
    const bot = this.fighters[2];
    const p1 = this.fighters[1];
    bot.botTimer -= dt;
    if (bot.botTimer > 0) return;
    bot.botTimer = 0.14 + Math.random() * 0.14;

    const dx = p1.x - bot.x;
    const dist = Math.abs(dx);
    const dirToP1 = dx >= 0 ? 1 : -1;
    let jx = 0;
    let jy = 0;
    const presses = [];

    // Occasionally block when P1 attacks nearby
    if ((p1.state === 'attack' || p1.state === 'skill1' || p1.state === 'skill2') && dist < 175 && Math.random() < 0.62) {
      jx = -dirToP1;
      jy = p1.moveId === 'sweep' ? 0.8 : 0;
    } else if (bot.energy >= 100 && dist < 340 && Math.random() < 0.55) {
      presses.push('super');
    } else if (p1.y > 40 && dist < 160 && bot.s2Cd <= 0 && Math.random() < 0.50) {
      presses.push('s2'); // Anti-air!
    } else if (dist > 280) {
      jx = dirToP1;
      if (bot.s1Cd <= 0 && Math.random() < 0.30) presses.push('s1');
      else if (Math.random() < 0.12) jy = -0.9;
    } else if (dist > 115) {
      jx = Math.random() < 0.7 ? dirToP1 : -dirToP1;
      if (Math.random() < 0.25) presses.push('hk');
      else if (bot.s1Cd <= 0 && Math.random() < 0.20) presses.push('s1');
    } else {
      const r = Math.random();
      if (r < 0.38) presses.push('lp');
      else if (r < 0.58) { jy = 0.8; presses.push('hk'); } // Sweep mixup
      else if (bot.s2Cd <= 0 && r < 0.74) presses.push('s2');
      else jx = -dirToP1;
    }

    this.setInput(2, jx, jy, presses);
  }

  exportState() {
    return {
      phase: this.phase,
      roundNum: this.roundNum,
      p1Wins: this.p1Wins,
      p2Wins: this.p2Wins,
      phaseTimer: Math.round(this.phaseTimer * 100) / 100,
      roundTimer: Math.ceil(this.roundTimer),
      winner: this.winnerSlot,
      lastRoundWinner: this.lastRoundWinner,
      lastRoundReason: this.lastRoundReason,
      f: {
        1: this._packFighter(this.fighters[1]),
        2: this._packFighter(this.fighters[2]),
      },
      p: this.projectiles.map((pr) => ({
        u: pr.uid, k: pr.kind, x: Math.round(pr.x), y: Math.round(pr.y), fx: pr.facing,
      })),
      ev: this.events,
    };
  }

  _packFighter(f) {
    return {
      c: f.charId, l: f.locked, x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx), vy: Math.round(f.vy),
      fx: f.facing, hp: f.hp, mhp: f.maxHp, en: Math.round(f.energy),
      st: f.state, mv: f.moveId, cd1: Math.round(f.s1Cd * 10) / 10, cd2: Math.round(f.s2Cd * 10) / 10,
      arm: f.armorTimer > 0, inv: f.invTimer > 0, td: f.totalDamage, mc: f.maxCombo,
    };
  }

  importState(snap) {
    this.phase = snap.phase;
    this.roundNum = snap.roundNum;
    this.p1Wins = snap.p1Wins;
    this.p2Wins = snap.p2Wins;
    this.phaseTimer = snap.phaseTimer;
    this.roundTimer = snap.roundTimer;
    this.winnerSlot = snap.winner;
    this.lastRoundWinner = snap.lastRoundWinner;
    this.lastRoundReason = snap.lastRoundReason;
    for (const s of [1, 2]) {
      const d = snap.f[s];
      const f = this.fighters[s];
      f.charId = d.c;
      f.locked = d.l;
      f.x = d.x;
      f.y = d.y;
      f.vx = d.vx;
      f.vy = d.vy;
      f.facing = d.fx;
      f.hp = d.hp;
      f.maxHp = d.mhp;
      f.energy = d.en;
      f.state = d.st;
      f.moveId = d.mv;
      f.s1Cd = d.cd1;
      f.s2Cd = d.cd2;
      f.armorTimer = d.arm ? 0.1 : 0;
      f.invTimer = d.inv ? 0.1 : 0;
      f.totalDamage = d.td;
      f.maxCombo = d.mc;
    }
    this.projectiles = (snap.p || []).map((pr) => ({
      uid: pr.u, kind: pr.k, x: pr.x, y: pr.y, facing: pr.fx,
    }));
  }
}
