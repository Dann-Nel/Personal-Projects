import assert from 'node:assert/strict';
import { Match, makeTown, castWorld, move, flowAt, idle, onSide, local, inside, sectionAt, KINDS, WALL_HP, DAM_R, EYE, TALL } from './sim.js';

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

// A wall section breaks after enough hits, then shots and people pass through it. Its neighbours still stand.
{
  const b = new Match(), s = b.solids.find(o => o.sides && o.floors > 2), q = s.sides[0], at = (i, z, y) => ({ ...onSide(s, 0, -q.hw + (i + 0.5) * q.step, z), y }), n = { x: onSide(s, 0, 0, 1).x - s.x, z: onSide(s, 0, 0, 1).z - s.z };
  const from = at(1, q.hd + 3, 1.5), d = { x: -n.x, y: 0, z: -n.z }, spot = at(1, q.hd, 1.5);
  assert.ok(Math.abs(castWorld([s], from, d, 50).t - 3) < 1e-6);
  assert.deepEqual(sectionAt(s, spot), [0, s.floors]); b.hitWall(s, sectionAt(s, spot), WALL_HP - 1); assert.ok(!s.parts); b.hitWall(s, sectionAt(s, spot), 2); assert.ok(s.parts && b.events.some(e => e.type === 'breach'));
  assert.ok(castWorld([s], from, d, 50).t > 9, 'the far wall should stop a shot through the hole');
  assert.ok(Math.abs(castWorld([s], at(0, q.hd + 3, 1.5), d, 50).t - 3) < 1e-6, 'the next section should still stand');
  const c = b.me; Object.assign(c.pos, at(1, q.hd + 2, 0)); Object.assign(c.vel, { x: 0, y: 0, z: 0 }); c.yaw = Math.atan2(n.x, n.z); Object.assign(c.inp, idle(), { f: 1 });
  for (let k = 0; k < 60; k++) move(c, c.inp, 1 / 60, b.solids); assert.ok(inside(s, c.pos), 'could not walk in');
  // Upstairs: the floor holds and the ceiling stops the jets.
  b.hitWall(s, [0, s.floors + 1], 999); Object.assign(c.pos, at(1, 0, 3.6)); Object.assign(c.vel, { x: 0, y: 0, z: 0 }); c.inp.f = 0; for (let k = 0; k < 30; k++) move(c, c.inp, 1 / 60, b.solids); assert.ok(c.ground && Math.abs(c.pos.y - 3.4) < 1e-6, `floor at ${c.pos.y}`);
  c.inp.jump = true; c.air = 1; for (let k = 0; k < 60; k++) { move(c, c.inp, 1 / 60, b.solids); assert.ok(c.pos.y + TALL <= 6.4, 'through the ceiling'); }
  // A bot knocked inside comes out again.
  const e = b.chars[1]; Object.assign(e.pos, at(1, -2, 0)); b.chars.forEach(o => { if (o !== e) o.dead = true, o.respawn = 1e9; }); let t = 0; while (t++ < 600 && inside(s, e.pos) | t < 5) b.step(1 / 60); assert.ok(!inside(s, e.pos), 'bot stuck indoors');
}
// Fuzz among ruins: nobody ends up inside a wall, a floor or a roof.
{
  const b = new Match(), p = b.me, R = b.rand, H = b.solids.filter(s => s.sides); let rooms = 0;
  for (const s of H) s.sides.forEach((q, k) => { if (q.street) q.gone.forEach((g, j) => { if (R() < 0.45) b.hitWall(s, [k, j], 999); }); });
  for (let k = 0; k < 60000; k++) {
    if (k % 400 === 0) { const s = H[(R() * H.length) | 0], f = (R() * s.floors) | 0; Object.assign(p.pos, { x: s.x, y: f * 3.2 + 0.2, z: s.z }); p.fuel = 99; }
    if (k % 25 === 0) { Object.assign(p.inp, idle(), { f: R() * 2 - 1, r: R() * 2 - 1, jump: R() < 0.5, dash: R() < 0.2 }); p.yaw = R() * 6.28; if (R() < 0.1) p.vel = { x: (R() - 0.5) * 54, y: 20 * R(), z: (R() - 0.5) * 54 }; }
    move(p, p.inp, 1 / 60, b.solids); if (k % 400 < 2) continue;
    assert.ok(Math.hypot(p.pos.x, p.pos.z) < DAM_R && p.pos.y >= 0 && Number.isFinite(p.vel.x));
    for (const s of H) { const [x, z] = local(s, p.pos.x, p.pos.z); if (Math.abs(x) > s.hw || Math.abs(z) > s.hd) continue; if (inside(s, p.pos)) rooms++;
      for (const w of s.parts) assert.ok(!(x > w.x0 + 0.02 && x < w.x1 - 0.02 && z > w.z0 + 0.02 && z < w.z1 - 0.02 && p.pos.y + 0.9 > w.y0 && p.pos.y + 0.9 < w.y1), `in a ${w.kind} at step ${k}`); }
  }
  assert.ok(rooms > 5000, 'the fuzz hardly went indoors');
}
// Every class can be played; Anvil's grenade breaks walls and Cipher's pulse marks rivals.
for (const kind of KINDS) { const b = new Match({ kind }); assert.equal(b.me.kind, kind); assert.equal(new Set(b.chars.slice(0, 3).map(c => c.kind)).size, 3); b.me.inp.power = true; b.act(b.me, 1 / 60); assert.equal(b.grenades.length, +(kind === 'anvil')); assert.equal(b.events.some(e => e.type === 'pulse'), kind === 'cipher'); }

// Six bots finish matches, both sides can win, and nobody gets stuck off the node.
const wins = [0, 0], sum = { t: 0, kills: 0, floods: 0, breaches: 0 }, best = {};
for (let seed = 1; seed <= 12; seed++) {
  const b = new Match({ human: false, seed });
  while (b.winner < 0 && b.time < 900) {
    b.step(1 / 60);
    for (const e of b.events) { if (e.type === 'kill') sum.kills++; if (e.type === 'flood') sum.floods++; if (e.type === 'breach') sum.breaches++; }
    b.events.length = 0;
  }
  assert.ok(b.winner >= 0, `seed ${seed} never ended: ${b.score}`);
  assert.ok(b.chars.every(c => c.dealt > 0), `seed ${seed}: a bot never hit anyone`);
  wins[b.winner]++; sum.t += b.time; for (const c of b.chars) { const r = best[c.kind] ??= [0, 0]; r[0] += c.kills; r[1] += c.deaths; }
}
assert.ok(wins[0] && wins[1], `one side always wins: ${wins}`);
console.log('ok. wins', wins, 'mean match', Math.round(sum.t / 12) + 's', 'kills/match', Math.round(sum.kills / 12), 'floods/match', Math.round(sum.floods / 12), 'walls/match', Math.round(sum.breaches / 12), 'kills:deaths', JSON.stringify(best));
