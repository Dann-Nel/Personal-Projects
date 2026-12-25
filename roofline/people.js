// The six operators: one skinned body per class, painted by its Figma sheet, moved by a small two-bone solver.
import * as THREE from 'three';
import BODY from './assets/characters/bodies.js';

const { PI, sin, cos, min, max, abs, hypot } = Math, V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head'], PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' };
for (const s of 'LR') for (const [b, p] of [['clav', 'chest'], ['arm', 'clav' + s], ['fore', 'arm' + s], ['hand', 'fore' + s], ['thigh', 'hips'], ['shin', 'thigh' + s], ['foot', 'shin' + s]]) { NAMES.push(b + s); PARENT[b + s] = p; }

const cache = {};
function load(kind) { // one geometry per class, unpacked the first time it is needed
  if (cache[kind]) return cache[kind];
  const d = BODY[kind], raw = Uint8Array.from(atob(d.data), c => c.charCodeAt(0)).buffer, g = new THREE.BufferGeometry(); let at = 0;
  const take = (T, n) => { const a = new T(raw, at, n); at += a.byteLength; at += -at & 3; return a; }, q = take(Uint16Array, d.nv * 3), p = new Float32Array(d.nv * 3);
  for (let i = 0; i < p.length; i++) p[i] = d.lo[i % 3] + q[i] / 65535 * (d.hi[i % 3] - d.lo[i % 3]);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(take(Int8Array, d.nv * 3), 3, true)); g.setAttribute('sheet', new THREE.BufferAttribute(take(Uint16Array, d.nv * 4), 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(take(Uint8Array, d.nv * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(take(Uint8Array, d.nv * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(take(Uint16Array, d.ni), 1)); g.setAttribute('front', new THREE.BufferAttribute(take(Uint8Array, d.nv), 1, true));
  let back = 0; const y = d.joints.chest[1] + 0.12; for (let i = 0; i < p.length; i += 3) if (abs(p[i]) < 0.08 && abs(p[i + 1] - y) < 0.08) back = max(back, p[i + 2]);
  const at3 = Object.fromEntries(NAMES.map(n => [n, new V3(...d.joints[n])]));
  return cache[kind] = { g, at: at3, back, hand: d.hand };
}

export function makeBody(kind, skin, line) {
  const { g, at, back, hand } = load(kind), bones = NAMES.map(n => { const b = new THREE.Bone(); b.name = n; return b; }), B = Object.fromEntries(bones.map(b => [b.name, b]));
  for (const n of NAMES) { const p = PARENT[n]; B[n].position.copy(at[n]); if (p) { B[n].position.sub(at[p]); B[p].add(B[n]); } }
  const mesh = new THREE.SkinnedMesh(g, skin), hull = new THREE.SkinnedMesh(g, line), sk = new THREE.Skeleton(bones, NAMES.map(n => new THREE.Matrix4().makeTranslation(at[n].clone().negate())));
  const root = new THREE.Group(); root.add(B.hips, mesh, hull); for (const m of [mesh, hull]) { m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; } mesh.castShadow = mesh.receiveShadow = true;
  const legs = at.thighL.y - at.footL.y;
  return { root, B, at, back, hand, legs, W: Object.fromEntries(NAMES.map(n => [n, new Q4()])), run: 0, air: 0, phase: 0, lean: 0, dir: new V3(0, 0, -1) };
}

const a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), a5 = new V3(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const turn = (f, n, x, y, z) => { const p = PARENT[n]; f.W[n].setFromEuler(e1.set(x, y, z)); if (p) f.W[n].premultiply(f.W[p]); }; // local turn, kept as a figure-space rotation
const where = (f, n, out) => { const p = PARENT[n]; if (!p) return out.copy(f.B.hips.position); where(f, p, out); return out.add(a5.copy(f.B[n].position).applyQuaternion(f.W[p])); };
// Bend a two-bone limb so its end reaches `goal`, with the joint pointing towards `pole`.
function reach(f, A, C, D, goal, pole) {
  const s = where(f, A, new V3()), la = f.B[C].position.length(), lb = f.B[D].position.length(), to = a1.copy(goal).sub(s), d = min(max(to.length(), 0.08), (la + lb) * 0.998); to.normalize();
  const side = a2.copy(pole).addScaledVector(to, -pole.dot(to)).normalize(), c = (la * la + d * d - lb * lb) / (2 * la * d), k = Math.sqrt(max(0, 1 - c * c));
  const mid = a3.copy(to).multiplyScalar(c * la).addScaledVector(side, k * la), end = a4.copy(to).multiplyScalar(d).sub(mid);
  f.W[A].setFromUnitVectors(a5.copy(f.B[C].position).normalize(), mid.normalize()); f.W[C].setFromUnitVectors(a5.copy(f.B[D].position).normalize(), end.normalize());
}
const basis = (m, x, y) => { const X = new V3(...x).normalize(), Y = new V3(...y); Y.addScaledVector(X, -Y.dot(X)).normalize(); return m.makeBasis(X, Y, new V3().crossVectors(X, Y)); };
function grab(f, S, point, fingers, palm, tilt, pole) { // put a closed hand on the gun
  const [bf, bp] = f.hand[S], q = f.W['hand' + S]; q.setFromRotationMatrix(basis(m1, fingers, palm).multiply(basis(m2, bf, bp).transpose())).premultiply(tilt);
  reach(f, 'arm' + S, 'fore' + S, 'hand' + S, new V3(...bf).multiplyScalar(-0.085).addScaledVector(new V3(...bp), -0.03).applyQuaternion(q).add(point), pole);
  // Share the wrist's twist with the forearm, as real arms do.
  const F = f.W['fore' + S], ax = a1.copy(f.B['hand' + S].position).normalize(); q1.copy(F).invert().multiply(q); const t = 2 * Math.atan2(a2.set(q1.x, q1.y, q1.z).dot(ax), q1.w), w = Math.atan2(sin(t), cos(t)); F.multiply(q2.setFromAxisAngle(ax, w * 0.55)); f.W['arm' + S].multiply(q2.setFromAxisAngle(a2.copy(f.B['fore' + S].position).normalize(), w * 0.2));
}

const HOLD = { // gun place from the chest, then where each hand sits on it
  rifle: { at: [0.1, 0.03, -0.29], turn: -0.5, R: [[0, -0.115, 0.075], [0, -0.35, -1], [-1, 0, 0]], L: [[0, -0.035, -0.27], [0.55, 0.12, -0.8], [0.25, 1, 0.1]] },
  heavy: { at: [0.27, -0.3, -0.2], turn: -0.25, R: [[0, -0.12, 0.075], [0, -0.35, -1], [-1, 0, 0]], L: [[-0.02, 0.08, -0.2], [0.75, -0.1, -0.7], [0.1, -1, 0]] },
};
// v: velocity in the figure's own axes. Every angle below is in figure space, facing -z.
export function poseBody(f, dt, { v, ground, pitch = 0, wall = 0, t = 0 }) {
  const B = f.B, sp = hypot(v.x, v.z), k = min(1, dt * 9), H = HOLD[f.heavy ? 'heavy' : 'rifle'], rate = 5.2 + sp * 0.62;
  f.run += (min(1, sp / 6) - f.run) * k; f.air += ((ground ? 0 : 1) - f.air) * k; f.phase += dt * rate * min(1, sp / 1.5); if (sp > 0.6) f.dir.lerp(a1.set(v.x / sp, 0, v.z / sp), k).normalize();
  const run = f.run * (1 - f.air), bob = abs(sin(f.phase)), sway = sin(t * 1.7 + f.at.head.y * 40) * (1 - run), lean = f.lean += (max(-0.25, min(0.5, -v.z * (ground ? 0.022 : 0.03))) - f.lean) * k, roll = max(-0.3, min(0.3, -v.x * 0.018));
  B.hips.position.copy(f.at.hips); B.hips.position.y += -0.035 - run * (0.075 - bob * 0.06) + sway * 0.004; B.hips.position.x += sway * 0.006;
  turn(f, 'hips', -lean * 0.45, H.turn * 0.45 + sin(f.phase) * 0.14 * run, roll); turn(f, 'spine', -lean * 0.3 + sway * 0.008, H.turn * 0.25 - sin(f.phase) * 0.1 * run, 0); turn(f, 'chest', -lean * 0.25 + pitch * 0.35, H.turn * 0.3 - sin(f.phase) * 0.1 * run, 0);
  // head looks where the gun points
  f.W.head.setFromEuler(e1.set(pitch * 0.8 - 0.04, 0, -roll * 0.3 - (f.heavy ? 0 : 0.07))); f.W.neck.copy(f.W.chest).slerp(f.W.head, 0.5); for (const s of 'LR') f.W['clav' + s].copy(f.W.chest);
  // gun and hands
  const tilt = q3.setFromEuler(e1.set(pitch, 0, 0)), chest = where(f, 'chest', new V3()), up = f.at.armL.y - f.at.chest.y; f.gun.position.set(...H.at).add(a1.set(0, bob * 0.02 * run, 0)).applyQuaternion(tilt).add(chest).add(a1.set(0, up, 0)); f.gun.quaternion.copy(tilt);
  for (const s of 'LR') { const [p, fi, pa] = H[s]; grab(f, s, new V3(...p).multiplyScalar(f.gun.scale.x).applyQuaternion(tilt).add(f.gun.position), fi, pa, tilt, s === 'L' ? new V3(-0.55, -1, 0.1) : new V3(0.6, -0.9, 0.45)); }
  // feet: a running circle on the ground, tucked in the air
  for (const s of 'LR') {
    const o = s === 'L' ? 0 : PI, side = s === 'L' ? -1 : 1, c = cos(f.phase + o), h = max(0, sin(f.phase + o)), stand = 1 - f.run, stride = 0.36 * f.run * f.legs / 0.8, up = f.at['foot' + s].y;
    const goal = new V3(side * (0.13 + 0.03 * stand), up + h * 0.3 * f.run, 0.06 * f.run + (s === 'L' ? -0.13 : 0.12) * stand).addScaledVector(f.dir, -c * stride);
    const tuck = new V3(side * 0.13, B.hips.position.y - f.legs * (s === 'L' ? 0.66 : 0.86) + sin(t * 5 + o) * 0.02, s === 'L' ? -0.08 : 0.34); goal.lerp(tuck, f.air);
    reach(f, 'thigh' + s, 'shin' + s, 'foot' + s, goal, new V3(side * 0.18, 0.1, -1)); const drop = (h * 0.7 * f.run + max(0, c) * -0.15 * f.run) * (1 - f.air) + f.air * 0.65; f.W['foot' + s].setFromEuler(e1.set(-drop, H.turn * 0.25 - side * 0.12, 0));
  }
  for (const n of NAMES) { const p = PARENT[n]; if (p) B[n].quaternion.copy(q1.copy(f.W[p]).invert()).multiply(f.W[n]); else B[n].quaternion.copy(f.W[n]); }
}
