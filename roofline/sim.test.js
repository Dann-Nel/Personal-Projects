import assert from 'node:assert/strict';
import { Match, makeTown, castWorld, move, flowAt, idle, DAM_R, EYE } from './sim.js';

const town = makeTown();
// Every spawn can walk to the node.
for (const c of new Match().chars) assert.ok(flowAt(town.flow, c.pos.x, c.pos.z) < Infinity, `spawn ${c.id} is cut off`);

// Rays: straight down finds the ground, sideways finds the dam, and a house blocks.
assert.equal(castWorld([], { x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 50).t, 5);
assert.ok(Math.abs(castWorld([], { x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }, 200).t - DAM_R) < 1e-6);
const h = town.solids.find(s => s.kind === 'house'), l = Math.hypot(h.x, h.z);
const ray = castWorld([h], { x: 0, y: 2, z: 0 }, { x: h.x / l, y: 0, z: h.z / l }, 200);
assert.ok(ray.hit === h && Math.abs(ray.t - (l - h.hd)) < 0.01);

// Fuzz: random keys never push a player through a wall or out of the dam.
const m = new Match(), p = m.me, R = m.rand;
for (let k = 0; k < 40000; k++) {
  if (k % 20 === 0) { Object.assign(p.inp, idle(), { f: R() * 2 - 1, r: R() * 2 - 1, jump: R() < 0.6, dash: R() < 0.2 }); p.yaw = R() * 6.28; }
  if (k % 300 === 0) p.vel = { x: (R() - 0.5) * 54, y: 20 * R(), z: (R() - 0.5) * 54 };
  move(p, p.inp, 1 / 60, m.solids);
  assert.ok(Math.hypot(p.pos.x, p.pos.z) < DAM_R && p.pos.y >= 0 && Number.isFinite(p.vel.x));
  for (const s of m.solids) {
    const dx = p.pos.x - s.x, dz = p.pos.z - s.z, lx = Math.abs(dx * s.c - dz * s.s), lz = Math.abs(dx * s.s + dz * s.c);
    assert.ok(!(lx < s.hw - 1 && lz < s.hd - 1 && p.pos.y + EYE < s.h && s.kind === 'house'), `inside a house at step ${k}`);
  }
}

// Holding jump against a wall with an empty tank is one steady slide.
const w = new Match().me; Object.assign(w, { pos: { x: DAM_R - 1, y: 25, z: 0 }, vel: { x: 6, y: -4, z: 0 }, fuel: 0, jumpHeld: true, ground: false, air: 1, yaw: -Math.PI / 2 }); Object.assign(w.inp, idle(), { f: 1, jump: true });
for (let k = 0; k < 90; k++) { move(w, w.inp, 1 / 60, []); if (k > 20) assert.ok(w.sliding, `slide broke at step ${k}`); }

// The hook reaches a wall and moves the player towards it.
const g = new Match(); g.me.pos = { x: 0, y: 0, z: 0 }; g.me.yaw = Math.atan2(-h.x, -h.z); g.me.pitch = 0.2; g.me.inp.hook = true;
for (let k = 0; k < 40; k++) g.act(g.me, 1 / 60);
assert.ok(Math.hypot(g.me.pos.x, g.me.pos.z) > 8, 'hook did not pull');

// Six bots finish matches, both sides can win, and nobody gets stuck off the node.
const wins = [0, 0], sum = { t: 0, kills: 0, floods: 0 };
for (let seed = 1; seed <= 12; seed++) {
  const b = new Match({ human: false, seed });
  while (b.winner < 0 && b.time < 900) {
    b.step(1 / 60);
    for (const e of b.events) { if (e.type === 'kill') sum.kills++; if (e.type === 'flood') sum.floods++; }
    b.events.length = 0;
  }
  assert.ok(b.winner >= 0, `seed ${seed} never ended: ${b.score}`);
  assert.ok(b.chars.every(c => c.dealt > 0), `seed ${seed}: a bot never hit anyone`);
  wins[b.winner]++; sum.t += b.time;
}
assert.ok(wins[0] && wins[1], `one side always wins: ${wins}`);
console.log('ok. wins', wins, 'mean match', Math.round(sum.t / 12) + 's', 'kills/match', Math.round(sum.kills / 12), 'floods/match', Math.round(sum.floods / 12));
