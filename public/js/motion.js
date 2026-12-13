import { STRIKES, clamp } from './sfEngine.js';

// The seven action rows share a cadence: wind up, extend, recoil, recover.
// Sample simulation time, so hitstop and guest snapshots also freeze the pose.
const ROW = { lp: 32, hk: 40, sweep: 48, airAtk: 56, skill1: 64, skill2: 72, super: 80 };
export function actionFrame(f, cfg) {
  const id = f.moveId;
  const t = f.stateTimer;
  if (id === 'reversal') return 32 + Math.min(7, Math.floor(t * 28));
  const m = cfg[id];
  if (!m || ROW[id] === undefined) return 0;
  const strikes = STRIKES[f.charId]?.[id];
  let start = strikes?.[0] ?? m.startup;
  if (f.charId === 'chun_style' && id === 'skill2') start = 0.22;
  if (f.charId === 'titan_style' && id === 'super') {
    if (t < 0.20) return 80 + Math.floor(t * 10);
    if (f.y > 0) return f.vy > 0 ? 83 : 84;
    return t < 0.78 ? 85 : t < 0.82 ? 86 : 87;
  }
  if (t < start) return ROW[id] + Math.floor(3 * t / start);
  if (strikes) {
    for (let i = 1; i < strikes.length; i++) {
      if (t < strikes[i]) {
        const phase = (t - strikes[i-1]) / (strikes[i] - strikes[i-1]);
        return ROW[id] + [3, 4, 5, 2][Math.floor(phase * 4)];
      }
    }
    start = strikes[strikes.length - 1];
  }
  const duration = Math.max(0.05, f.stateDuration - start);
  const active = m.active ?? Math.min(duration * 0.53, f.y > 0 ? 0.25 : 0.17);
  const progress = t - start;
  if (progress < active) return ROW[id] + (progress < active * 0.48 ? 3 : 4);
  return ROW[id] + 5 + clamp(Math.floor(3 * (progress - active) / (duration - active)), 0, 2);
}

export function drawPose(actor, f, time, frozen) {
  const { sprite, cfg } = actor;
  const attacking = ['attack', 'skill1', 'skill2', 'super'].includes(f.state);
  actor.swipe.clear();
  if (attacking) {
    const frame = actionFrame(f, cfg);
    if (actor.lastAnim) sprite.stop();
    if (['hk', 'sweep', 'airAtk'].includes(f.moveId)) {
      const m = cfg[f.moveId];
      const phase = (f.stateTimer - m.startup) / m.active;
      if (phase >= -0.25 && phase < 1.15) {
        const low = f.moveId === 'sweep';
        const air = f.moveId === 'airAtk';
        const trail = actor.swipe.setScale(f.facing, 1);
        const tip = low ? -15 : air ? -28 : -108;
        const arc = low ? -15 : air ? -55 : 65;
        const alpha = Math.min(1, 1.15 - phase);
        const reach = m.rangeX - 5;
        const color = actor.slot === 1 ? 0x85eeff : 0xffb15e;
        for (let j = 0; j < 9; j++) {
          const k = j / 9;
          const x = 39 + k * (reach - 39);
          const y = tip + (1-k*k) * arc;
          trail.lineStyle(1 + j * 0.55, j > 6 ? 0xffefd6 : color, alpha * (0.14 + k * 0.64))
            .lineBetween(x, y, x + (reach - 39) / 9, tip + (1 - (k + 1/9)**2) * arc);
        }
      }
    }
    actor.lastAnim = '';
    if (sprite.frame.name !== frame) {
      const index = frame % 8;
      if (index >= 2 && index <= 5 && actor.lastCast === f.castId && f.moveId !== 'lp') {
        // Reuse two silhouettes, including the old location and facing.
        const ghost = actor.ghosts[actor.nextGhost];
        actor.nextGhost ^= 1;
        ghost.setFrame(sprite.frame.name).setFlipX(sprite.flipX)
          .setPosition(sprite.x, sprite.y).setVisible(true);
        ghost.born = time;
      }
      sprite.setFrame(frame);
    }
    actor.lastCast = f.castId;
  } else {
    const key = f.state === 'blockstun' ? (f.input.jy > 0.45 ? 'block_crouch' : 'block_stand')
      : f.state === 'hitstun' ? 'hit' : f.state;
    const anim = cfg.spriteKey + '_' + key;
    if (actor.lastAnim !== anim) {
      actor.lastAnim = anim;
      sprite.play(anim);
    }
    if (frozen) sprite.anims.pause();
    else if (sprite.anims.isPaused) sprite.anims.resume();
    if (key === 'walk') sprite.anims.forward = f.vx * f.facing >= 0;
  }
  for (const ghost of actor.ghosts) {
    if (!ghost.visible) continue;
    const age = time - ghost.born;
    if (age >= 115) ghost.setVisible(false);
    else ghost.setAlpha((1 - age / 115) * 0.29);
  }
}
