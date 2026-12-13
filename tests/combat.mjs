// Optional developer regression checks: node --test tests/combat.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SFEngine } from '../public/js/sfEngine.js';

const data = JSON.parse(readFileSync(new URL('../shared/characters.json', import.meta.url)));

function match({ id = 'ryu_style', gap = 80, hz = 60, slot = 1, corner = false } = {}) {
  const sim = new SFEngine(data);
  sim.selectChar(slot, id);
  sim.startMatch();
  sim.step(1.6);
  const p = sim.fighters[slot], q = sim.fighters[3 - slot];
  q.x = corner ? (slot === 1 ? 1370 : 70) : 720;
  p.x = q.x - gap * p.facing;
  const step = (key, jy = 0) => {
    sim.setInput(slot, 0, jy, key ? [key] : []);
    return sim.step(1 / hz);
  };
  return { sim, p, q, step };
}

test('both sides can connect jab → heavy/sweep → either skill → super, including at the wall', () => {
  for (const { id } of data.characters) for (const skill of ['s1', 's2']) {
    for (const low of [false, true]) for (const slot of [1, 2]) for (const hz of [30, 60, 120]) {
      for (const corner of [false, true]) {
        const { p, step } = match({ id, slot, hz, corner });
        p.energy = 100;
        const hits = [];
        let key = 'lp';
        for (let frame = 0; frame < hz * 2.5; frame++) {
          const events = step(key, key === 'hk' && low ? 1 : 0);
          key = null;
          for (const ev of events) if (ev.type === 'hit' && !hits.includes(p.moveId)) {
            hits.push(p.moveId);
            key = [null, 'hk', skill, 'super'][hits.length];
          }
        }
        assert.deepEqual(hits, ['lp', low ? 'sweep' : 'hk', skill === 's1' ? 'skill1' : 'skill2', 'super'],
          JSON.stringify({ id, slot, hz, corner, skill, low, hits }));
        assert.ok(p.maxCombo >= 4);
        assert.equal(p.energy, 0);
      }
    }
  }
});

test('a whiff cannot cancel, but a new input within the last 150ms fires on recovery', () => {
  const { p, step } = match({ gap: 400 });
  step('hk');
  step('s1');
  for (let n = 0; n < 14; n++) step();
  assert.equal(p.moveId, 'hk');
  step('s2');
  for (let n = 0; n < 8; n++) step();
  assert.equal(p.moveId, 'skill2');
  assert.equal(p.s1Cd, 0);
});

test('blocked attacks cancel, unlinked sweeps still knock down and low guard stops them', () => {
  for (const low of [false, true]) {
    const { sim, p, q, step } = match();
    sim.setInput(2, 1, low ? 1 : 0);
    step('hk', 1);
    step('s1');
    for (let n = 0; n < 12; n++) step();
    assert.equal(p.moveId, 'skill1');
    assert.equal(q.hp === q.maxHp, low);
  }
  const { q, step } = match();
  step('hk', 1);
  for (let n = 0; n < 26; n++) step();
  assert.equal(q.state, 'knockdown');
});

test('jump-in carries a grounded follow-up through landing', () => {
  for (const key of ['s1', 's2', 'lp', 'hk', 'super']) {
    const { p, step } = match();
    p.energy = 100;
    step(null, -1);
    for (let n = 0; n < 45 && p.vy > -450; n++) step();
    step('hk');
    for (let n = 0; n < 10 && !p.hasHit; n++) step();
    assert.ok(p.hasHit);
    step(key);
    for (let n = 0; n < 30; n++) step();
    assert.ok(p.maxCombo >= 2, key);
  }
});

test('hitstop holds the contact frame on both screens and preserves a buffered sweep', () => {
  const { sim, p, step } = match();
  const guest = new SFEngine(data);
  step('lp');
  for (let n = 0; n < 8 && !p.hasHit; n++) step();
  const contact = p.stateTimer;
  step('hk', 1);
  step();
  guest.importState(JSON.parse(JSON.stringify(sim.exportState())));
  assert.ok(guest.hitstopTimer > 0);
  const mirrored = guest.fighters[1];
  assert.equal(mirrored.castId, p.castId);
  assert.ok(mirrored.hasHit);
  assert.ok(Math.abs(mirrored.stateTimer - contact) < 0.001);
  assert.equal(mirrored.stateDuration, p.stateDuration);
  step();
  step();
  assert.equal(p.moveId, 'sweep');
});

test('buffering respects meter, cooldown and the one-bar defensive reversal', () => {
  const { sim, p, step } = match();
  p.s1Cd = 2;
  step('s1');
  step('super');
  assert.equal(p.state, 'idle');
  p.energy = 25;
  sim.setInput(2, 0, 0, ['lp']);
  for (let n = 0; n < 6; n++) {
    sim.setInput(1, -1, 0);
    sim.step(1 / 60);
  }
  assert.equal(p.state, 'blockstun');
  step('rev');
  for (let n = 0; n < 4; n++) step();
  assert.equal(p.moveId, 'reversal');
  assert.equal(p.energy, data.matchConfig.energyPerBlock);
});
