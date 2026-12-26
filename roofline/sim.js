// Map, physics, bots and match rules. No DOM and no three.js, so `npm test` can play whole matches.
export const DAM_R = 84, DAM_H = 38, PLAZA_R = 21, NODE_R = 6, EYE = 1.62, TALL = 1.8, RAD = 0.45;
const { PI, sin, cos, abs, min, max, hypot, atan2, sqrt, exp } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROLES = {
  kestrel: { name: 'Kestrel', hp: 110, shield: 50, speed: 8.4, fuel: 100, dmg: 14, rate: 11, mag: 45 },
  anvil: { name: 'Anvil', hp: 210, shield: 80, speed: 6.4, fuel: 45, dmg: 6.4, rate: 14, mag: 100, breach: 1.6, power: 8 },
  mender: { name: 'Mender', hp: 140, shield: 50, speed: 7.2, fuel: 60, dmg: 12, rate: 8, mag: 40 },
  cipher: { name: 'Cipher', hp: 100, shield: 60, speed: 7.8, fuel: 80, dmg: 17, rate: 7.5, mag: 32, power: 14 },
};
// breach: how hard bullets hit walls. power: seconds between uses of the class ability (Anvil's grenade, Cipher's pulse).

/* ---------- map ---------- */
// A solid is a box turned by `ry`, optionally with a gable (slopes along local z) or a hip (both axes).
function solid(o) {
  o.s = sin(o.ry); o.c = cos(o.ry); o.y0 ??= 0; o.rh ??= 0;
  const p = [[1, 0, 0, o.hw], [-1, 0, 0, o.hw], [0, 0, 1, o.hd], [0, 0, -1, o.hd], [0, -1, 0, -o.y0]];
  if (o.rh) {
    const k = o.rh / o.hd, t = o.y0 + o.h + o.rh;
    p.push([0, 1, k, t], [0, 1, -k, t]);
    if (o.hip) { const q = o.rh / o.hw; p.push([q, 1, 0, t], [-q, 1, 0, t]); }
  } else p.push([0, 1, 0, o.y0 + o.h]);
  o.planes = p;
  return o;
}
const topAt = (o, lx, lz) => !o.rh ? o.y0 + o.h
  : o.y0 + o.h + o.rh * max(0, 1 - max(abs(lz) / o.hd, o.hip ? abs(lx) / o.hw : 0));

/* ---------- houses that break ----------
   A house is one solid until its first wall section goes. From then on it is a set of boxes in its own axes: wall rows,
   posts and lintels round each hole, floors and the roof. A section is one window bay wide and one storey high.
   Sides: 0 front (+z), 1 back, 2 the +x end, 3 the -x end. Only sides that face a street can break. */
export const FLOOR = 3.2, WALL = 0.3, POST = 0.24, HEAD = 2.85, STEP = 0.2, WALL_HP = 160;
export const SIDES = [0, PI, PI / 2, -PI / 2];
function makeSides(o) {
  o.floors = Math.round((o.h - 0.6) / FLOOR); o.base = o.floors * FLOOR; o.parts = null;
  o.sides = SIDES.map((ry, k) => {
    const hw = k < 2 ? o.hw : o.hd, hd = k < 2 ? o.hd : o.hw, n = max(1, Math.floor(hw * 2 / 2.75));
    return { ry, hw, hd, n, step: hw * 2 / n, street: k < 2 || (k === 2 ? o.first : o.last), hp: new Float32Array(n * o.floors).fill(WALL_HP), gone: new Uint8Array(n * o.floors) };
  });
}
const toSide = (k, x, z) => k === 0 ? [x, z] : k === 1 ? [-x, -z] : k === 2 ? [-z, x] : [z, -x];
const fromSide = (k, x, z) => k === 0 ? [x, z] : k === 1 ? [-x, -z] : k === 2 ? [z, -x] : [-z, x];
export const local = (s, x, z) => { const dx = x - s.x, dz = z - s.z; return [dx * s.c - dz * s.s, dx * s.s + dz * s.c]; };
export function onSide(s, k, x, z) { const [a, b] = fromSide(k, x, z); return { x: s.x + a * s.c + b * s.s, z: s.z - a * s.s + b * s.c }; } // a point given along a side, in the world
function makeParts(o) {
  const P = [], box = (k, x0, x1, z0, z1, y0, y1, kind) => { const [a, b] = fromSide(k, x0, z0), [c, d] = fromSide(k, x1, z1); P.push({ x0: min(a, c), x1: max(a, c), z0: min(b, d), z1: max(b, d), y0, y1, kind }); };
  o.sides.forEach((q, k) => {
    const a = q.hd - WALL, b = q.hd;
    if (!q.street) return box(k, -q.hw, q.hw, a, b, 0, o.base, 'wall');
    for (let f = 0; f < o.floors; f++) {
      const y = f * FLOOR;
      for (let i = 0, from = 0; i <= q.n; i++) { // whole sections in a row are one box, so nobody snags on the joints
        const hole = i < q.n && q.gone[i * o.floors + f]; if (i < q.n && !hole) continue;
        const u = -q.hw + i * q.step, end = hole ? u + POST : u; box(k, -q.hw + from * q.step - (from ? POST : 0), end, a, b, y, y + FLOOR, 'wall'); from = i + 1;
        if (hole) { box(k, u + POST, u + q.step - POST, a, b, y + HEAD, y + FLOOR, 'head'); if (f) box(k, u + POST, u + q.step - POST, a, b, y - 0.1, y + STEP, 'sill'); }
      }
    }
  });
  for (let f = 1; f < o.floors; f++) P.push({ x0: WALL - o.hw, x1: o.hw - WALL, z0: WALL - o.hd, z1: o.hd - WALL, y0: f * FLOOR - 0.1, y1: f * FLOOR + STEP, kind: 'floor' });
  o.roof = o.planes.map(p => p[1] === -1 ? [0, -1, 0, -o.base] : p);
  return P;
}
// Which section holds a point on or in a wall. Returns [side, index] or null.
export function sectionAt(s, p) {
  if (!s.sides || p.y >= s.base || p.y < -0.1) return null;
  const [lx, lz] = local(s, p.x, p.z); let best = null, near = 0.45;
  s.sides.forEach((q, k) => {
    const [x, z] = toSide(k, lx, lz), d = min(abs(z - q.hd), abs(z - q.hd + WALL)); if (!q.street || d > near || abs(x) > q.hw + 0.1) return;
    near = d; best = [k, clamp(Math.floor((x + q.hw) / q.step), 0, q.n - 1) * s.floors + clamp(Math.floor(p.y / FLOOR), 0, s.floors - 1)];
  });
  return best;
}
export const inside = (s, p) => { if (!s.parts || p.y >= s.base) return false; const [x, z] = local(s, p.x, p.z); return abs(x) < s.hw - WALL && abs(z) < s.hd - WALL; };

export function makeTown(seed = 7) {
  const r = rng(seed), solids = [];
  const polar = (a, d) => ({ x: cos(a) * d, z: sin(a) * d, ry: PI / 2 - a, a, d });
  const add = o => (solids.push(solid(o)), o);
  const rings = [
    { d: 28, hd: 5.4, n: 2, gap: 6.4, off: 0, h: [8, 13] },
    { d: 45.5, hd: 5.8, n: 3, gap: 6.6, off: PI / 6, h: [10, 17] },
    { d: 63.5, hd: 5.6, n: 4, gap: 7, off: 0, h: [12, 22] },
  ];
  rings.forEach((g, ri) => {
    for (let s = 0; s < 6; s++) {
      const span = PI / 3 - g.gap / g.d, a0 = g.off + s * PI / 3 + g.gap / g.d / 2;
      for (let i = 0; i < g.n; i++) {
        const a = a0 + span * (i + 0.5) / g.n, w = span * g.d / g.n;
        if ((ri === 0 && s === 1 && i === 0) || (ri === 2 && s === 4 && i === 1)) {
          add({ ...polar(a, g.d), hw: 3.6, hd: 3.6, h: ri ? 34 : 30, rh: 4, hip: true, kind: 'tower' });
          continue;
        }
        if (ri === 1 && s === 3 && i === 1) { // a small open garden
          add({ ...polar(a, g.d), hw: 2.6, hd: 2.6, h: 0.8, kind: 'planter' });
          continue;
        }
        const h = g.h[0] + r() * (g.h[1] - g.h[0]);
        add({
          ...polar(a, g.d + (r() - 0.5) * 0.8), hw: w / 2, hd: g.hd, h: Math.round(h / 3.2) * 3.2 + 0.6,
          rh: r() < 0.16 ? 0 : 1.8 + r() * 1.1, kind: 'house', tint: (r() * 8) | 0, ring: ri, first: i === 0, last: i === g.n - 1, v: r(),
        });
        const o = solids[solids.length - 1]; o.id = solids.filter(s => s.sides).length; makeSides(o);
      }
    }
  });
  for (let i = 0; i < 6; i++) add({ ...polar(i * PI / 3 + PI / 6, 11.5), hw: 1.9, hd: 0.45, h: 1.15, kind: 'wall' });
  for (let i = 0; i < 10; i++) {
    const a = i * PI / 5 + 0.3 + r() * 0.1;
    add({ ...polar(a, 18.2), hw: 1.5, hd: 1, h: 2.5, kind: 'stall', hp: 50, tint: i });
  }
  for (let i = 0; i < 12; i++) add({ ...polar(i * PI / 6 + 0.12, 71.5), hw: 0.7, hd: 0.7, h: 0.8, kind: 'planter' });
  return { solids, flow: makeFlow(solids) };
}

// One flood fill from the node gives every ground bot its route.
const CELL = 1.5, N = 114, idx = v => clamp(Math.floor(v / CELL + N / 2), 0, N - 1);
function makeFlow(solids) {
  const D = new Float32Array(N * N).fill(Infinity), open = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5 - N / 2) * CELL, z = (j + 0.5 - N / 2) * CELL;
    open[j * N + i] = hypot(x, z) < DAM_R - 1 && !solids.some(o => {
      const dx = x - o.x, dz = z - o.z;
      return abs(dx * o.c - dz * o.s) < o.hw + 0.7 && abs(dx * o.s + dz * o.c) < o.hd + 0.7;
    });
  }
  const start = (N / 2) * N + N / 2, q = [start];
  D[start] = 0;
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    for (const s of [1, -1, N, -N]) if (open[c + s] && D[c + s] === Infinity) { D[c + s] = D[c] + 1; q.push(c + s); }
  }
  return { D, open };
}
export const flowAt = (f, x, z) => f.D[idx(z) * N + idx(x)];
function flowDir(f, x, z) {
  const ci = idx(x), cj = idx(z);
  let best = Infinity, bx = -x, bz = -z;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const a = ci + i, b = cj + j;
    if ((!i && !j) || a < 0 || b < 0 || a >= N || b >= N) continue;
    // Skip cells reached by cutting across a corner.
    if (f.D[cj * N + ci] < Infinity && !f.open[(cj + (j / 2 | 0)) * N + ci + (i / 2 | 0)]) continue;
    const v = f.D[b * N + a] + hypot(i, j) * 0.6;
    if (v < best) { best = v; bx = (a + 0.5 - N / 2) * CELL - x; bz = (b + 0.5 - N / 2) * CELL - z; }
  }
  const l = hypot(bx, bz) || 1;
  return [bx / l, bz / l];
}

/* ---------- rays ---------- */
// Clip a ray against a convex set of planes. T0 is where it enters; MISS says it does not touch.
let T0 = 0, MISS = false;
const AXES = [[[1, 0, 0], [-1, 0, 0]], [[0, 1, 0], [0, -1, 0]], [[0, 0, 1], [0, 0, -1]]];
function clip(planes, x, y, z, vx, vy, vz, far) {
  let t1 = far, pl = null; T0 = 0; MISS = false;
  for (const p of planes) {
    const den = p[0] * vx + p[1] * vy + p[2] * vz, num = p[3] - (p[0] * x + p[1] * y + p[2] * z);
    if (abs(den) < 1e-9) { if (num < 0) { MISS = true; return null; } continue; }
    const k = num / den;
    if (den < 0) { if (k > T0) { T0 = k; pl = p; } } else if (k < t1) t1 = k;
    if (T0 > t1) { MISS = true; return null; }
  }
  return pl;
}
export function castWorld(solids, o, d, far) {
  let t = far, n = null, hit = null;
  if (d.y < 0 && -o.y / d.y < t) { t = -o.y / d.y; n = { x: 0, y: 1, z: 0 }; hit = 'ground'; }
  const a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z, c = o.x * o.x + o.z * o.z - DAM_R * DAM_R;
  if (a > 1e-9) {
    const k = (-b + sqrt(max(0, b * b - a * c))) / a;
    if (k < t && o.y + d.y * k < DAM_H + 13) {
      t = k; n = { x: -(o.x + d.x * k) / DAM_R, y: 0, z: -(o.z + d.z * k) / DAM_R }; hit = 'dam';
    }
  }
  for (const s of solids) {
    if (s.dead) continue;
    const dx = o.x - s.x, dz = o.z - s.z;
    const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c, vx = d.x * s.c - d.z * s.s, vz = d.x * s.s + d.z * s.c;
    let pl = clip(s.planes, lx, o.y, lz, vx, d.y, vz, t);
    if (s.parts && !MISS) { // the ray enters a house with holes in it: look at what is left standing
      pl = clip(s.roof, lx, o.y, lz, vx, d.y, vz, t); let k = pl ? T0 : t;
      if (!pl || MISS) { pl = null; k = t; }
      for (const b of s.parts) {
        let a = 0, z = k, ax = null;
        for (const [o1, v, lo, hi, ux] of [[lx, vx, b.x0, b.x1, 0], [o.y, d.y, b.y0, b.y1, 1], [lz, vz, b.z0, b.z1, 2]]) {
          if (abs(v) < 1e-9) { if (o1 < lo || o1 > hi) { z = -1; break; } continue; }
          let p = (lo - o1) / v, q = (hi - o1) / v; if (p > q) { const w = p; p = q; q = w; }
          if (p > a) { a = p; ax = ux; } if (q < z) z = q; if (a > z) break;
        }
        if (ax !== null && a <= z && a < k) { k = a; pl = AXES[ax][(ax ? ax === 1 ? d.y : vz : vx) > 0 ? 1 : 0]; }
      }
      T0 = k; MISS = !pl;
    }
    if (pl && !MISS && T0 < t) {
      t = T0; hit = s;
      const l = hypot(pl[0], pl[1], pl[2]);
      n = { x: (pl[0] * s.c + pl[2] * s.s) / l, y: pl[1] / l, z: (-pl[0] * s.s + pl[2] * s.c) / l };
    }
  }
  return { t, n, hit };
}
function castBody(c, o, d, far) {
  let best = null;
  for (const [y, r, head] of [[1.62, 0.3, true], [1.1, 0.5, false], [0.45, 0.42, false]]) {
    const x = c.pos.x - o.x, yy = c.pos.y + y - o.y, z = c.pos.z - o.z, b = x * d.x + yy * d.y + z * d.z;
    const q = r * r - (x * x + yy * yy + z * z - b * b);
    if (q < 0 || b < 0) continue;
    const t = b - sqrt(q);
    if (t < far && (!best || t < best.t)) best = { t, head };
  }
  return best;
}
export const lookDir = (yaw, pitch) => ({ x: -sin(yaw) * cos(pitch), y: sin(pitch), z: -cos(yaw) * cos(pitch) });
const eye = c => ({ x: c.pos.x, y: c.pos.y + EYE, z: c.pos.z });

/* ---------- movement ---------- */
export function move(c, inp, dt, solids) {
  const v = c.vel, p = c.pos, R = c.role;
  const fx = -sin(c.yaw), fz = -cos(c.yaw);
  let wx = fx * inp.f - fz * inp.r, wz = fz * inp.f + fx * inp.r;
  const wl = hypot(wx, wz);
  if (wl > 1) { wx /= wl; wz /= wl; }
  const tap = inp.jump && !c.jumpHeld;
  c.jumpHeld = inp.jump;
  c.jetting = false; c.sliding = false;
  c.dashT = max(0, c.dashT - dt); c.dashCd = max(0, c.dashCd - dt); c.hookCd = max(0, c.hookCd - dt);

  if (c.ground) {
    const top = R.speed * (inp.aim ? 0.6 : 1), sp = hypot(v.x, v.z);
    const k = exp(-(sp > top + 1 ? 3 : 11) * dt); // landing fast keeps some of the speed
    v.x = v.x * k + wx * top * (1 - k); v.z = v.z * k + wz * top * (1 - k);
    c.fuel = min(R.fuel, c.fuel + 70 * dt);
    if (tap) { v.y = 8.4; c.ground = false; c.air = 0; }
  } else {
    c.air += dt;
    const along = v.x * wx + v.z * wz, room = max(0, 13 - along);
    const a = min(room, 26 * dt);
    v.x += wx * a; v.z += wz * a;
    if (tap && c.wall && c.air > 0.12) {
      v.x += c.wall.x * 8; v.z += c.wall.z * 8; v.y = max(v.y, 8.8); c.wall = null;
    } else if (inp.jump && c.air > 0.18 && c.fuel > 0 && !c.hook) {
      c.jetting = true;
      c.fuel = max(0, c.fuel - 42 * dt);
      if (v.y < 11) v.y = min(11, v.y + 46 * dt);
    } else if (!inp.jump) c.fuel = min(R.fuel, c.fuel + 9 * dt); // a held key on an empty tank must not stutter the jets
  }
  if (inp.dash && c.dashCd <= 0) {
    const d = wl > 0.1 ? [wx, wz] : [fx, fz];
    v.x = d[0] * 21; v.z = d[1] * 21; v.y = 1.5;
    c.dashT = 0.2; c.dashCd = 4; c.hook = null; c.ground = false;
  }
  if (c.hook) {
    const h = c.hook, tp = h.who ? { x: h.who.pos.x, y: h.who.pos.y + 1, z: h.who.pos.z } : h.p;
    const dx = tp.x - p.x, dy = tp.y - p.y - 1.2, dz = tp.z - p.z, l = hypot(dx, dy, dz);
    h.t += dt;
    if (!inp.hook || l < 2.4 || h.t > 3 || (h.who && h.who.dead)) {
      c.hook = null; c.hookCd = 1.6;
      if (l < 3.5) v.y = max(v.y, 7.5); // carry over the lip of a roof
    } else {
      const k = 62 * dt / l;
      v.x += dx * k; v.y += dy * k + 12 * dt; v.z += dz * k;
      const s = hypot(v.x, v.y, v.z);
      if (s > 27) { v.x *= 27 / s; v.y *= 27 / s; v.z *= 27 / s; }
      if (h.who) { h.who.vel.x -= dx * k * 0.5; h.who.vel.z -= dz * k * 0.5; }
    }
  }
  if (c.dashT <= 0) v.y -= 23 * dt;
  if (c.wall && !c.ground && inp.jump && v.y < -2.5 && !c.hook) { v.y = -2.5; c.sliding = true; }
  v.y = max(v.y, -38);

  const steps = Math.ceil(hypot(v.x, v.y, v.z) * dt / 0.3) || 1;
  const was = c.ground, fall = v.y;
  c.ground = false; c.wall = null;
  for (let i = 0; i < steps; i++) {
    p.x += v.x * dt / steps; p.y += v.y * dt / steps; p.z += v.z * dt / steps;
    collide(c, was, solids);
  }
  if (c.ground && !was && fall < -7) c.landed = -fall;
}

function collide(c, was, solids) {
  const p = c.pos, v = c.vel;
  let floor = 0;
  for (const s of solids) {
    if (s.dead) continue;
    const dx = p.x - s.x, dz = p.z - s.z, lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
    const ox = s.hw + RAD - abs(lx), oz = s.hd + RAD - abs(lz);
    if (ox <= 0 || oz <= 0) continue;
    const top = topAt(s, clamp(lx, -s.hw, s.hw), clamp(lz, -s.hd, s.hd));
    if (p.y >= top - 0.6) { floor = max(floor, top); continue; }
    if (p.y + TALL <= s.y0) continue;
    if (s.parts) { floor = max(floor, collideHouse(c, s, lx, lz)); continue; }
    const px = ox < oz ? Math.sign(lx) || 1 : 0, pz = px ? 0 : Math.sign(lz) || 1, m = px ? ox : oz;
    const nx = px * s.c + pz * s.s, nz = -px * s.s + pz * s.c;
    p.x += nx * m; p.z += nz * m;
    const into = v.x * nx + v.z * nz;
    if (into < 0) { v.x -= nx * into; v.z -= nz * into; }
    if (s.h > 2.6) c.wall = { x: nx, z: nz };
  }
  const d = hypot(p.x, p.z), lim = DAM_R - RAD - 0.3;
  if (d > lim) {
    const nx = -p.x / d, nz = -p.z / d, into = v.x * nx + v.z * nz;
    p.x = -nx * lim; p.z = -nz * lim;
    if (into < 0) { v.x -= nx * into; v.z -= nz * into; }
    c.wall = { x: nx, z: nz };
  }
  if (p.y > DAM_H + 14) { p.y = DAM_H + 14; v.y = min(v.y, 0); }
  if (p.y <= floor || (was && v.y <= 0 && p.y - floor < 0.5)) { p.y = floor; if (v.y <= 0) { v.y = 0; c.ground = true; } }
}

function collideHouse(c, s, lx, lz) { // returns the height of the floor underfoot
  const p = c.pos, v = c.vel; let floor = 0;
  const push = (ax, m) => { // ax: 0 along the house's x, 1 along its z
    if (ax) lz += m; else lx += m;
    const g = Math.sign(m), nx = ax ? s.s * g : s.c * g, nz = ax ? s.c * g : -s.s * g, into = v.x * nx + v.z * nz;
    p.x += nx * abs(m); p.z += nz * abs(m); if (into < 0) { v.x -= nx * into; v.z -= nz * into; }
    return { x: nx, z: nz };
  };
  const out = (x0, x1, z0, z1) => { // the shortest way out of a box grown by the body's radius, or null
    const a = lx - x0 + RAD, b = x1 + RAD - lx, d = lz - z0 + RAD, e = z1 + RAD - lz; if (a <= 0 || b <= 0 || d <= 0 || e <= 0) return null;
    const m = min(a, b, d, e); return m === a ? [0, -a] : m === b ? [0, b] : m === d ? [1, -d] : [1, e];
  };
  const duck = y => { p.y = min(p.y, y - TALL); v.y = min(v.y, 0); };
  for (const b of s.parts) {
    if (p.y + TALL <= b.y0) continue;
    if (b.kind === 'floor' || b.kind === 'sill') {
      const r = b.kind === 'sill' ? RAD : WALL; if (lx <= b.x0 - r || lx >= b.x1 + r || lz <= b.z0 - r || lz >= b.z1 + r) continue;
      if (p.y >= b.y1 - 0.6) floor = max(floor, b.y1); else if (b.kind === 'floor') duck(b.y0);
      continue;
    }
    if (p.y >= b.y1) continue;
    const m = out(b.x0, b.x1, b.z0, b.z1); if (!m) continue;
    if (b.kind === 'head' && p.y + TALL - b.y0 < 0.5) { duck(b.y0); continue; }
    const n = push(...m); if (b.kind === 'wall') c.wall = n;
  }
  if (p.y + TALL > s.base) { // the roof: a ceiling from inside, a wall from outside
    if (abs(lx) < s.hw - 0.1 && abs(lz) < s.hd - 0.1) duck(s.base);
    else { const m = out(-s.hw, s.hw, -s.hd, s.hd); if (m) c.wall = push(...m); }
  }
  return floor;
}

/* ---------- match ---------- */
export const idle = () => ({ f: 0, r: 0, jump: false, hook: false, dash: false, aim: false, fire: false, reload: false, ult: false, power: false });
const NAMES = [{ kestrel: 'Aldo', anvil: 'Bruno', mender: 'Livia', cipher: 'Zeno' }, { kestrel: 'Falco', anvil: 'Orso', mender: 'Nina', cipher: 'Vespa' }];
export const KINDS = ['kestrel', 'anvil', 'mender', 'cipher'];

const R_POWER = c => c.role.power;
export class Match {
  // `skill` scales bot aim: 0.6 easy, 1 normal, 1.5 hard. With `human: false` all six are bots.
  // `kind` is the class you play. Bots fill your crew; each rival crew leaves out one class.
  constructor({ human = true, skill = 1, seed = 1, kind = 'kestrel' } = {}) {
    this.town = makeTown(); this.solids = this.town.solids;
    this.rand = rng(seed); this.skill = skill; this.time = 0; this.events = [];
    this.node = { owner: -1, lead: -1, take: 0, contested: false };
    this.score = [0, 0]; this.winner = -1; this.grenades = []; this.floods = [];
    const crew = team => {
      if (human && !team) return [kind, ...['anvil', 'mender', 'kestrel'].filter(k => k !== kind).slice(0, 2)];
      const out = (this.rand() * 4) | 0; return KINDS.filter((k, i) => i !== out);
    };
    this.chars = [0, 1].flatMap(team => crew(team).map((k, i) => ({
      id: team * 3 + i, team, kind: k, role: ROLES[k], name: human && !team && !i ? 'You' : NAMES[team][k], bot: !(human && team === 0 && i === 0),
      pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, kills: 0, deaths: 0, dealt: 0, healed: 0, ult: 0, inp: idle(), ai: {},
    })));
    this.me = human ? this.chars[0] : null;
    this.chars.forEach(c => this.spawn(c));
  }
  emit(type, o) { this.events.push({ type, ...o }); }
  spawn(c) {
    const a = (c.team ? PI : 0) + (c.id % 3 - 1) * 0.07;
    Object.assign(c.pos, { x: cos(a) * 75, y: 0, z: sin(a) * 75 });
    Object.assign(c.vel, { x: 0, y: 0, z: 0 });
    Object.assign(c, {
      yaw: atan2(cos(a), sin(a)), pitch: 0, hp: c.role.hp, shield: c.role.shield, fuel: c.role.fuel, ammo: c.role.mag,
      hurtT: 9, reloadT: 0, shotT: 0, dashT: 0, dashCd: 0, hookCd: 0, hook: null, wall: null, ground: true, air: 0,
      dead: false, respawn: 0, jumpHeld: false, bloom: 0, healT: 0, powerCd: c.bot ? 5 : 0, powerHeld: false, markT: 0, safe: 2, healing: null,
    });
    c.ai = { think: 0, ex: 0, ey: 0, goal: null, goalT: 0, stuck: 0, burst: 0, high: this.rand() < 0.7, foe: null, seen: 0 };
    this.emit('spawn', { c });
  }

  step(dt) {
    if (this.winner >= 0) return;
    this.time += dt;
    for (const c of this.chars) {
      if (c.dead) { if ((c.respawn -= dt) <= 0) this.spawn(c); continue; }
      if (c.bot) this.think(c, dt);
      this.act(c, dt);
    }
    this.projectiles(dt);
    this.capture(dt);
  }

  act(c, dt) {
    const i = c.inp, R = c.role;
    if (i.hook && !c.hook && c.hookCd <= 0 && !c.hookHeld) this.throwHook(c);
    c.hookHeld = i.hook;
    if (i.dash && c.dashCd <= 0) this.emit('dash', { c });
    move(c, i, dt, this.solids);
    if (c.landed) { this.emit('land', { c, v: c.landed }); c.landed = 0; }
    c.hurtT += dt; c.safe = max(0, c.safe - dt); c.shotT = max(0, c.shotT - dt); c.bloom = max(0, c.bloom - dt * 3.2);
    c.powerCd = max(0, c.powerCd - dt); c.markT = max(0, c.markT - dt);
    if (c.hurtT > 3.5) c.shield = min(R.shield, c.shield + 26 * dt);
    c.ult = min(100, c.ult + 1.1 * dt);
    if (c.reloadT > 0) { if ((c.reloadT -= dt) <= 0) { c.reloadT = 0; c.ammo = R.mag; } }
    else if ((i.reload && c.ammo < R.mag) || c.ammo <= 0) { c.reloadT = 1.5; this.emit('reload', { c }); }
    else if (i.fire && c.shotT <= 0) this.shoot(c);
    if (i.ult && c.ult >= 100) this.flood(c);
    if (i.power && !c.powerHeld && c.powerCd <= 0 && !c.bot) {
      if (c.kind === 'anvil') { const d = lookDir(c.yaw, c.pitch); this.lob(c, { x: d.x * 23 + c.vel.x * 0.4, y: d.y * 23 + 4.5, z: d.z * 23 + c.vel.z * 0.4 }, 1.3); }
      if (c.kind === 'cipher') this.pulse(c);
    }
    c.powerHeld = i.power;
    if (c.kind === 'mender') this.heal(c, dt);
  }

  lob(c, v, t) { c.powerCd = R_POWER(c); c.safe = 0; this.grenades.push({ p: eye(c), v, t, by: c }); this.emit('lob', { c }); }
  pulse(c) { // rivals nearby show through walls to the whole crew
    c.powerCd = R_POWER(c); const found = this.chars.filter(e => e.team !== c.team && !e.dead && hypot(e.pos.x - c.pos.x, e.pos.y - c.pos.y, e.pos.z - c.pos.z) < 48);
    for (const e of found) e.markT = 4.5;
    this.emit('pulse', { c, found });
  }

  shoot(c) {
    c.shotT += 1 / c.role.rate; c.ammo--; c.safe = 0;
    const spread = (c.inp.aim ? 0.004 : 0.012) + c.bloom * (c.inp.aim ? 0.008 : 0.02) + (c.ground ? 0 : 0.006);
    c.bloom = min(1, c.bloom + 0.16);
    const a = this.rand() * 2 * PI, k = sqrt(this.rand()) * spread;
    const d = lookDir(c.yaw + cos(a) * k, c.pitch + sin(a) * k), o = eye(c);
    const w = castWorld(this.solids, o, d, 160);
    let t = w.t, who = null, head = false;
    for (const e of this.chars) {
      if (e.team === c.team || e.dead) continue;
      const h = castBody(e, o, d, t);
      if (h) { t = h.t; who = e; head = h.head; }
    }
    const p = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    this.emit('shot', { c, p, n: who ? null : w.n, who, wet: w.hit === 'dam' });
    // Bots hit for less so that three of them on you is survivable.
    if (who) this.hurt(who, c.role.dmg * (head ? 1.6 : 1) * (c.bot ? 0.6 : 1), c, head);
    else if (w.hit?.kind === 'stall') this.hitStall(w.hit, c.role.dmg);
    else if (w.hit?.sides) this.hitWall(w.hit, sectionAt(w.hit, p), c.role.dmg * (c.role.breach || 1) * (c.bot ? 0.35 : 1));
  }
  hitWall(s, at, dmg) {
    if (!at) return; const [k, j] = at, q = s.sides[k]; if (q.gone[j]) return;
    const was = q.hp[j], i = (j / s.floors) | 0, f = j % s.floors; q.hp[j] -= dmg;
    const o = { s, k, j, i, f, p: { ...onSide(s, k, -q.hw + (i + 0.5) * q.step, q.hd), y: f * FLOOR + 1.5 }, n: { x: sin(s.ry + q.ry), y: 0, z: cos(s.ry + q.ry) } };
    if (q.hp[j] > 0) { if (was > WALL_HP * 0.55 && q.hp[j] <= WALL_HP * 0.55) this.emit('crack', o); return; }
    q.gone[j] = 1; s.parts = makeParts(s); this.emit('breach', o);
  }
  // Break walls round a point. `tall` makes it a column that ignores height up to that many metres.
  batter(p, r, dmg, tall = 0) {
    for (const s of this.solids) {
      if (!s.sides || hypot(s.x - p.x, s.z - p.z) > r + hypot(s.hw, s.hd)) continue;
      s.sides.forEach((q, k) => {
        if (q.street) for (let i = 0; i < q.n; i++) {
          const w = onSide(s, k, -q.hw + (i + 0.5) * q.step, q.hd), flat = hypot(w.x - p.x, w.z - p.z); if (flat > r) continue;
          for (let f = 0; f < s.floors; f++) { const y = f * FLOOR + 1.5, l = tall ? (y < tall ? flat : 99) : hypot(flat, y - p.y); if (l < r) this.hitWall(s, [k, i * s.floors + f], dmg * (1 - l / r)); }
        }
      });
    }
  }
  hitStall(s, dmg) {
    if ((s.hp -= dmg) <= 0 && !s.dead) { s.dead = true; this.emit('smash', { s }); }
  }

  hurt(c, dmg, by, head = false) {
    if (c.dead || c.safe > 0) return;
    const s = min(c.shield, dmg);
    c.shield -= s; c.hp -= dmg - s; c.hurtT = 0;
    if (by !== c) { by.ult = min(100, by.ult + dmg * 0.13); by.dealt += dmg; }
    this.emit('hurt', { c, by, dmg, head, broke: s > 0 && c.shield <= 0 });
    if (c.hp <= 0) {
      c.hp = 0; c.dead = true; c.respawn = 5; c.deaths++; c.hook = null;
      if (by !== c) by.kills++;
      this.emit('kill', { c, by, head });
    }
  }

  throwHook(c) {
    const o = eye(c), d = lookDir(c.yaw, c.pitch), w = castWorld(this.solids, o, d, 62);
    let t = w.t, who = null;
    for (const e of this.chars) {
      if (e.team === c.team || e.dead) continue;
      const h = castBody(e, o, d, min(t, 40));
      if (h) { t = h.t; who = e; }
    }
    if (!who && (!w.hit || w.hit === 'ground')) { this.emit('miss', { c }); return; }
    c.hook = { p: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }, who, t: 0 };
    this.emit('hook', { c });
  }

  flood(c) {
    c.ult = 0;
    const o = eye(c), d = lookDir(c.yaw, c.pitch), w = castWorld(this.solids, o, d, 90);
    const p = { x: o.x + d.x * w.t, y: 0, z: o.z + d.z * w.t }, l = hypot(p.x, p.z);
    if (l > 80) { p.x *= 80 / l; p.z *= 80 / l; }
    this.floods.push({ p, by: c, t: 0.9 });
    this.emit('sluice', { p, c });
  }
  blast(p, r, dmg, by, up) {
    for (const e of this.chars) {
      if (e.dead || (e.team === by.team && e !== by)) continue;
      const dx = e.pos.x - p.x, dy = e.pos.y + 0.9 - p.y, dz = e.pos.z - p.z, l = hypot(dx, dy, dz) || 1;
      if (l > r) continue;
      const k = 1 - 0.6 * l / r;
      e.vel.x += dx / l * 9 * k; e.vel.z += dz / l * 9 * k; e.vel.y += up * k; e.ground = false;
      if (e !== by) this.hurt(e, dmg * k, by);
    }
    for (const s of this.solids) if (s.kind === 'stall' && !s.dead && hypot(s.x - p.x, s.z - p.z) < r + 1) this.hitStall(s, 99);
  }
  projectiles(dt) {
    this.floods = this.floods.filter(f => {
      if ((f.t -= dt) > 0) return true;
      this.emit('flood', { p: f.p });
      // A tall column: test it against each body at its own height.
      for (const e of this.chars) {
        if (e.dead || e.team === f.by.team || e.pos.y > 22 || hypot(e.pos.x - f.p.x, e.pos.z - f.p.z) > 7.5) continue;
        e.vel.y = 17; e.ground = false; this.hurt(e, 130, f.by);
      }
      this.blast(f.p, 7.5, 0, f.by, 0); this.batter(f.p, 9, 260, 10);
      return false;
    });
    this.grenades = this.grenades.filter(g => {
      const l = hypot(g.v.x, g.v.y, g.v.z), d = { x: g.v.x / l, y: g.v.y / l, z: g.v.z / l };
      const w = castWorld(this.solids, g.p, d, l * dt + 0.1);
      if (w.n) {
        const k = 1.45 * (g.v.x * w.n.x + g.v.y * w.n.y + g.v.z * w.n.z);
        g.v.x = (g.v.x - w.n.x * k) * 0.7; g.v.y = (g.v.y - w.n.y * k) * 0.7 + 0.01; g.v.z = (g.v.z - w.n.z * k) * 0.7;
      } else { g.p.x += g.v.x * dt; g.p.y += g.v.y * dt; g.p.z += g.v.z * dt; }
      g.v.y -= 18 * dt;
      if ((g.t -= dt) > 0) return true;
      this.emit('boom', { p: { ...g.p } });
      this.blast(g.p, 6, 70, g.by, 7); this.batter(g.p, 7, 270);
      return false;
    });
  }

  heal(c, dt) {
    let best = null, low = 0.98;
    for (const e of this.chars) {
      if (e.team !== c.team || e.dead || e === c || hypot(e.pos.x - c.pos.x, e.pos.y - c.pos.y, e.pos.z - c.pos.z) > 13) continue;
      if (e.hp / e.role.hp < low) { low = e.hp / e.role.hp; best = e; }
    }
    c.healing = best;
    if (best) { const n = min(best.role.hp - best.hp, 15 * dt); best.hp += n; c.healed += n; best.healT = 0.3; }
    for (const e of this.chars) e.healT = max(0, (e.healT || 0) - dt / 2);
  }

  capture(dt) {
    const n = this.node, on = [0, 0];
    for (const c of this.chars) if (!c.dead && c.pos.y < 4 && hypot(c.pos.x, c.pos.z) < NODE_R) on[c.team]++;
    n.on = on;
    n.contested = on[0] > 0 && on[1] > 0;
    if (!n.contested) {
      const t = on[0] ? 0 : on[1] ? 1 : -1;
      if (t >= 0 && t !== n.owner) {
        if (n.lead !== t) { n.take -= dt * 0.7; if (n.take <= 0) { n.take = 0; n.lead = t; } }
        else if ((n.take += dt * (0.22 + 0.08 * on[t])) >= 1) { n.owner = t; n.take = 0; n.lead = -1; this.emit('taken', { team: t }); }
      } else n.take = max(0, n.take - dt * 0.2);
    }
    if (n.owner >= 0) {
      const was = this.score[n.owner];
      // The last percent waits until nobody is contesting.
      this.score[n.owner] = min(n.contested ? 99 : 100, max(was, was + dt));
      if (was < 80 && this.score[n.owner] >= 80) this.emit('nearly', { team: n.owner });
      if (this.score[n.owner] >= 100) { this.winner = n.owner; this.emit('end', { team: n.owner }); }
    }
  }

  /* ---------- bots ---------- */
  sees(c, e) {
    const o = eye(c), dx = e.pos.x - o.x, dy = e.pos.y + 1.2 - o.y, dz = e.pos.z - o.z, l = hypot(dx, dy, dz);
    return l < 65 && castWorld(this.solids, o, { x: dx / l, y: dy / l, z: dz / l }, l).hit === null;
  }
  wayOut(s, p) {
    const [lx, lz] = local(s, p.x, p.z), f = clamp(Math.floor((p.y + 0.3) / FLOOR), 0, s.floors - 1); let best = null, bd = 1e9;
    s.sides.forEach((q, k) => q.gone.forEach((g, j) => {
      if (!g) return; const [x, z] = toSide(k, lx, lz), u = -q.hw + (((j / s.floors) | 0) + 0.5) * q.step, d = hypot(x - u, q.hd - z) + abs(j % s.floors - f) * 50;
      if (d < bd) { bd = d; best = onSide(s, k, u, abs(x - u) > 0.5 && z < q.hd - 0.9 ? q.hd - 1.1 : q.hd + 2); } // line up first, then step out
    }));
    if (!best) return [0, 0]; const dx = best.x - p.x, dz = best.z - p.z, l = hypot(dx, dz) || 1; return [dx / l, dz / l];
  }
  think(c, dt) {
    const a = c.ai, i = c.inp, p = c.pos, R = this.rand, dist = hypot(p.x, p.z);
    if ((a.think -= dt) <= 0) {
      a.think = 0.18 + R() * 0.12;
      let best = null, bd = 1e9;
      for (const e of this.chars) {
        if (e.team === c.team || e.dead) continue;
        const d = hypot(e.pos.x - p.x, e.pos.y - p.y, e.pos.z - p.z) * (e === a.foe ? 0.75 : 1);
        if (d < bd && this.sees(c, e)) { bd = d; best = e; }
      }
      if (best !== a.foe) a.seen = 0;
      a.foe = best;
      const wob = 0.05 / this.skill;
      a.ex = (R() - 0.5) * 2 * wob; a.ey = (R() - 0.5) * 1.3 * wob;
      a.stuck = hypot(p.x - (a.px ?? 1e3), p.z - (a.pz ?? 1e3)) < 0.35 && dist > 16 ? a.stuck + 1 : 0;
      a.px = p.x; a.pz = p.z;
    }
    // where to go
    let gx, gz;
    i.jump = false;
    const fly = (c.kind === 'kestrel' || c.kind === 'cipher') && a.high, room = this.solids.find(s => inside(s, p));
    if (room) [gx, gz] = this.wayOut(room, p); // knocked through a wall: leave by the nearest hole
    else if (dist > 17 && !(fly && p.y > 7)) {
      if (fly && c.fuel > 60) a.lift = 1.7;
      [gx, gz] = flowDir(this.town.flow, p.x, p.z);
    } else if (dist > 15) { gx = -p.x / dist; gz = -p.z / dist; } else {
      if ((a.goalT -= dt) <= 0 || !a.goal) {
        const hurt = c.kind === 'mender' && this.chars.find(e => e.team === c.team && e !== c && !e.dead && e.hp < e.role.hp * 0.7);
        const t = R() * 2 * PI, r = 1.5 + R() * (this.node.owner === c.team ? 9 : 4);
        a.goal = hurt ? { x: hurt.pos.x, z: hurt.pos.z } : { x: cos(t) * r, z: sin(t) * r };
        a.goalT = 0.7 + R() * 1.4;
        if (R() < 0.18) a.lift = 0.5;
      }
      const dx = a.goal.x - p.x, dz = a.goal.z - p.z, l = hypot(dx, dz);
      gx = l > 0.6 ? dx / l : 0; gz = l > 0.6 ? dz / l : 0;
    }
    if (a.stuck > 4 && !room) { a.lift = 1.2; a.stuck = 0; const t = R() * 2 * PI; a.goal = { x: cos(t) * 5, z: sin(t) * 5 }; }
    if ((a.lift = (a.lift || 0) - dt) > 0) i.jump = c.ground ? !c.jumpHeld : true;
    // where to look
    const e = a.foe;
    let yaw = atan2(-gx, -gz), pitch = 0, want = false;
    if (e) {
      a.seen += dt;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, dy = e.pos.y + 1.1 - p.y - EYE, l = hypot(dx, dz);
      const lag = 0.0035 * hypot(e.vel.x, e.vel.y, e.vel.z) / this.skill;
      yaw = atan2(-dx, -dz) + a.ex + a.ex * lag * 30; pitch = atan2(dy, l) + a.ey + a.ey * lag * 30;
      want = a.seen > 0.35 / this.skill;
      if (c.kind === 'anvil' && c.powerCd <= 0 && l > 7 && l < 34) {
        const T = 0.45 + l / 28;
        this.lob(c, { x: dx / T, y: 9 * T + (dy - 1) / T, z: dz / T }, T + 0.55); c.powerCd += R() * 4;
      }
      if (c.ult >= 100 && l < 45 && e.pos.y < 8 && R() < dt) i.ult = true;
    } else a.seen = 0;
    if (c.kind === 'cipher' && c.powerCd <= 0 && dist < 45 && R() < dt * 0.6) this.pulse(c);
    if (c.ult < 100) i.ult = false;
    let dy = ((yaw - c.yaw + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
    const turn = 9 * dt;
    c.yaw += clamp(dy, -turn, turn); c.pitch += clamp(pitch - c.pitch, -turn, turn);
    a.burst -= dt;
    if (a.burst < -0.4) a.burst = 0.5 + R() * 0.5;
    i.fire = want && abs(dy) < 0.12 && a.burst > 0;
    i.dash = !!e && (c.kind === 'kestrel' || c.kind === 'cipher') && c.hurtT < 0.3 && R() < dt * 1.5;
    i.reload = !e && c.ammo < c.role.mag * 0.5;
    // turn the wanted direction into forward/right keys
    const fx = -sin(c.yaw), fz = -cos(c.yaw);
    i.f = gx * fx + gz * fz; i.r = -gx * fz + gz * fx;
  }
}
