// Draws a Match: input, camera, effects, HUD and sound.
import * as THREE from 'three';
import { Match, sectionAt, castWorld, lookDir, EYE, DAM_R, NODE_R } from './sim.js';
import { buildWorld, loadArt, lumps, makeFigure, makeViewmodel, TEAM } from './world.js';
import { poseBody } from './people.js';
import { makePost } from './post.js';
import { MOVES } from './shade.js';
import { carve } from './materials.js';

const $ = s => document.querySelector(s), { PI, sin, cos, abs, min, max, hypot, atan2, exp, random } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), V3 = THREE.Vector3, body = document.body;
const lite = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Controls follow whatever touched the screen last, so tablets and touch laptops can switch freely.
let touch = lite;
body.classList.toggle('touch', touch);
addEventListener('pointerdown', e => { const t = e.pointerType === 'touch'; if (t !== touch) { touch = t; body.classList.toggle('touch', t); } }, true);

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('#view'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.98;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(74, 1, 0.08, 700);
scene.add(camera);
const post = makePost(renderer, scene, camera, lite);
// Picture quality, best first: resolution, smoothing samples, contact shadows, blur when fast or aiming, depth in the brickwork. A steady frame rate matters more than any of them.
const TIERS = [[1, lite ? 2 : 4, 1, 1, 1], [1, 0, 1, 1, 1], [1, 0, 0, 0, 0], [0.85, 0, 0, 0, 0], [0.7, 0, 0, 0, 0], [0.58, 0, 0, 0, 0], [0.5, 0, 0, 0, 0]], PICK = { high: 0, medium: 3, low: 5 };
let tier = 0, ratio = 1, fancy = 1;
function quality(n) {
  const [scale, samples, ao, fx, deep] = TIERS[tier = n]; ratio = min(devicePixelRatio, 2) * scale; fancy = fx; carve.value = deep; post.main.ao = !!ao; post.edges(!n); world.sharp(lite || n > 1 ? 2048 : 4096);
  if (post.main.rt.samples !== samples) { post.main.rt.samples = samples; post.main.rt.dispose(); }
  fit();
}
function fit() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); post.size(w, h, ratio); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', () => quality(tier));

let match = new Match({ human: false, seed: 3 }), me = null, playing = false, paused = false;
const art = loadArt(renderer, lite), world = buildWorld(scene, renderer, match.town, lite), vm = makeViewmodel();
camera.add(vm.root);
quality(0);

/* ---------- effects ---------- */
const v1 = new V3(), v2 = new V3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), UP = new V3(0, 1, 0), c3 = new V3(), c1 = new THREE.Color();
const PN = lite ? 700 : 1400, P = { pos: new Float32Array(PN * 3), col: new Float32Array(PN * 4), size: new Float32Array(PN), v: new Float32Array(PN * 3), life: new Float32Array(PN), max: new Float32Array(PN), a: new Float32Array(PN), grow: new Float32Array(PN), g: new Float32Array(PN), i: 0 };
const pg = new THREE.BufferGeometry();
pg.setAttribute('position', new THREE.BufferAttribute(P.pos, 3)); pg.setAttribute('col', new THREE.BufferAttribute(P.col, 4)); pg.setAttribute('size', new THREE.BufferAttribute(P.size, 1));
const pm = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { k: { value: 1 } },
  vertexShader: 'attribute vec4 col;attribute float size;varying vec4 c;uniform float k;void main(){c=col;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(size*k/-p.z,420.);}',
  fragmentShader: 'varying vec4 c;void main(){float d=length(gl_PointCoord-.5);float a=c.a*smoothstep(.5,.12,d);if(a<.01)discard;gl_FragColor=vec4(c.rgb,a);}',
});
const points = new THREE.Points(pg, pm); points.frustumCulled = false; points.renderOrder = 4; scene.add(points);
function puff(p, o) { // o: n, spread, tall, speed, up, dir, size, grow, life, color, alpha, g
  c1.set(o.color).multiplyScalar(o.glow || 0.9);
  for (let k = 0; k < o.n; k++) {
    const i = P.i = (P.i + 1) % PN, a = random() * 6.28, b = random() * 2 - 1, r = Math.sqrt(1 - b * b), s = o.speed * (0.4 + random() * 0.8), w = o.spread || 0, d = o.dir;
    P.pos.set([p.x + (random() - 0.5) * w, p.y + (random() - 0.5) * w * (o.tall || 1), p.z + (random() - 0.5) * w], i * 3);
    P.v.set([cos(a) * r * s + (d ? d.x * o.speed : 0), b * s + (o.up || 0) + (d ? d.y * o.speed : 0), sin(a) * r * s + (d ? d.z * o.speed : 0)], i * 3);
    const t = 0.85 + random() * 0.3; P.col.set([c1.r * t, c1.g * t, c1.b * t, 0], i * 4);
    P.a[i] = o.alpha ?? 1; P.size[i] = o.size * (0.6 + random() * 0.8); P.grow[i] = o.grow || 0; P.g[i] = o.g || 0; P.life[i] = P.max[i] = o.life * (0.7 + random() * 0.6);
  }
}
const pool = (n, geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m1.makeScale(0, 0, 0); for (let i = 0; i < n; i++) m.setMatrixAt(i, m1); scene.add(m); return m; };
const white = m => { for (let i = 0; i < m.count; i++) m.setColorAt(i, c1.set(0xffffff)); };
const DN = 260, debris = pool(DN, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 })), chunks = Array(DN).fill(null); let di = 0;
debris.castShadow = true; debris.layers.enable(MOVES); white(debris);
function burst(p, n, colors, size, speed, wide = 1.4) {
  for (let k = 0; k < n; k++) {
    di = (di + 1) % DN; const long = random() < 0.5;
    chunks[di] = { p: new V3(p.x + (random() - 0.5) * wide, p.y + random() * wide * 0.7, p.z + (random() - 0.5) * wide), v: new V3((random() - 0.5) * speed, random() * speed * 0.8, (random() - 0.5) * speed), s: new V3(size * (long ? 5 : 1) * (0.5 + random()), size * (0.4 + random()), size * (0.5 + random())), r: new THREE.Euler(random() * 6, random() * 6, 0), w: (random() - 0.5) * 16, t: 2.5 + random() };
    debris.setColorAt(di, c1.set(colors[k % colors.length]));
  }
  debris.instanceColor.needsUpdate = true;
}
// Pieces of wall, modelled in Blender: plaster and brick. Made once the models are in.
const RN = lite ? 40 : 90; let rocks = [], ri = 0;
const makeRocks = () => { rocks = lumps().map(m => { const mesh = pool(RN, m.geometry, m.material); mesh.castShadow = !lite; mesh.layers.enable(MOVES); return { mesh, list: Array(RN).fill(null) }; }); };
function crumble(p, n, side, count) { // thrown out of a wall section, both ways
  for (let i = 0; i < count; i++) {
    ri = (ri + 1) % (RN * 2); const s = 0.08 + random() ** 2 * 0.24, u = (random() - 0.5) * 2.4, out = random() < 0.7 ? 1 : -1, a = (random() - 0.5) * 4, w = (1 + random() * 5) * out;
    rocks[ri % 2].list[ri >> 1] = { p: new V3(p.x + side.x * u, p.y + (random() - 0.5) * 2.4, p.z + side.z * u), v: new V3(n.x * w + side.x * a, random() * 4, n.z * w + side.z * a), s: new V3(s, s, s), r: new THREE.Euler(random() * 6, random() * 6, 0), w: (random() - 0.5) * 14, t: 2.2 + random() * 1.6 };
  }
}
function tumble(list, mesh, dt) {
  list.forEach((c, i) => {
    if (!c) return; c.t -= dt; c.v.y -= 20 * dt; c.p.addScaledVector(c.v, dt);
    if (c.p.y < 0.06) { c.p.y = 0.06; c.v.y *= -0.3; c.v.x *= 0.6; c.v.z *= 0.6; c.w *= 0.5; }
    c.r.x += c.w * dt; m1.compose(c.p, q1.setFromEuler(c.r), v1.copy(c.s).multiplyScalar(clamp(c.t * 3, 0, 1))); mesh.setMatrixAt(i, m1); if (c.t <= 0) list[i] = null;
  }); mesh.instanceMatrix.needsUpdate = true;
}
const rings = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 } },
  vertexShader: 'varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);f=pow(1.-abs(dot(n,normalize(p.xyz))),3.);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float f;uniform float a;void main(){gl_FragColor=vec4(vec3(.75,.35,1.3)*(f+.06),a*(f+.06));}' })); m.visible = false; m.t = 9; scene.add(m); return m; }); // Cipher's pulse spreading out
const TN = 48, tracers = pool(TN, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })), shots = Array(TN).fill(null); let ti = 0;
white(tracers);
const HN = 140, holes = pool(HN, new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshStandardMaterial({ map: markTex(), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })), marks = Array(HN).fill(null); let hi = 0;
function markTex() { // chipped stone around a hole
  const k = document.createElement('canvas'); k.width = k.height = 128; const c = k.getContext('2d'); c.translate(64, 64);
  const blob = (r, w, f) => { c.fillStyle = f; c.beginPath(); for (let i = 0; i < 22; i++) { const a = i / 22 * 2 * PI, q = r * (1 - w + random() * w * 2); c.lineTo(cos(a) * q, sin(a) * q); } c.fill(); };
  const g = c.createRadialGradient(0, 0, 6, 0, 0, 60); g.addColorStop(0, 'rgba(40,32,24,.55)'); g.addColorStop(1, 'rgba(40,32,24,0)'); c.fillStyle = g; c.fillRect(-64, -64, 128, 128);
  blob(27, 0.3, 'rgba(196,182,158,.9)'); blob(17, 0.3, 'rgba(120,104,84,1)'); blob(9, 0.2, '#120e0b');
  c.strokeStyle = 'rgba(40,32,26,.7)'; for (let i = 0; i < 7; i++) { let a = random() * 7, q = 12; c.lineWidth = 1.6; c.beginPath(); c.moveTo(cos(a) * q, sin(a) * q); for (let j = 0; j < 4; j++) { a += (random() - 0.5) * 0.5; q += 5 + random() * 7; c.lineTo(cos(a) * q, sin(a) * q); } c.stroke(); }
  const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}
const SN = 24, shellG = new THREE.CylinderGeometry(0.0055, 0.0065, 0.03, 10), shells = pool(SN, shellG, new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: 0.28 })), brass = Array(SN).fill(null); let si = 0;
// Wind: thin streaks that rush past while you move fast.
const WN = 70, wind3 = pool(WN, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xdfeef8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false })), gusts = Array.from({ length: WN }, () => ({ p: new V3(1e3, 0, 0) })); wind3.renderOrder = 7;
const ropeG = new THREE.CylinderGeometry(0.022, 0.022, 1, 6).translate(0, 0.5, 0), ropeM = new THREE.MeshStandardMaterial({ color: 0x4a3d2c, roughness: 0.9 });
const nadeG = new THREE.SphereGeometry(0.16, 12, 10), nades = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(nadeG, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xff5a1a, emissiveIntensity: 1.6 })); m.visible = false; scene.add(m); return m; });
const columns = Array.from({ length: 4 }, () => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 7.4, 24, 32, 1, true).translate(0, 12, 0), world.fallMat);
  const w = new THREE.Mesh(new THREE.RingGeometry(6.9, 7.5, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  m.visible = w.visible = false; scene.add(m, w); return { m, w, t: 0, warn: 0 };
});
let figs = [], shake = 0, kick = 0, step = 0, lastY = 0, stood = false;

function dress() { // one figure, rope and name tag per character
  for (const f of figs) { scene.remove(f.g, f.rope); f.g.traverse(o => { o.geometry?.dispose(); o.skeleton?.dispose(); }); f.tag.remove(); }
  figs = match.chars.map(c => {
    const f = makeFigure(c.kind, c.team); f.c = c; f.rope = new THREE.Mesh(ropeG, ropeM); f.rope.visible = false; f.rope.frustumCulled = false;
    f.tag = document.createElement('div'); f.tag.className = `tag t${c.team}`; f.tag.innerHTML = '<span></span><i><u></u></i>'; f.tag.firstChild.textContent = c.name;
    f.bar = f.tag.querySelector('u'); f.bar.style.background = c.team ? 'var(--them)' : 'var(--us)';
    $('#tags').append(f.tag); scene.add(f.g, f.rope); f.g.traverse(o => o.layers.enable(MOVES)); return f;
  });
  // The new match has its own stalls, in the same order as the ones on screen.
  const meshes = [...world.stalls.values()]; world.stalls.clear();
  match.solids.filter(s => s.kind === 'stall').forEach((s, i) => { meshes[i].visible = true; world.stalls.set(s, meshes[i]); });
  for (const c of columns) c.t = c.warn = 0;
  world.breakable.restore(); m1.makeScale(0, 0, 0); marks.forEach((m, i) => { if (m) holes.setMatrixAt(i, m1); marks[i] = null; }); holes.instanceMatrix.needsUpdate = true;
  ['us', 'them'].forEach((k, t) => { $('.' + k).innerHTML = match.chars.filter(c => c.team === t).map(c => `<i><img src="assets/characters/${c.kind}-face.jpg" alt=""></i>`).join(''); });
}

/* ---------- sound, all synthesised ---------- */
let ac, out, buf, jet, wind;
const store = { get: (k, d) => { try { return localStorage.getItem('roofline.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('roofline.' + k, v); } catch { /* storage may be blocked */ } } };
function audio() {
  if (ac) return ac.resume();
  ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = $('#vol').value; ac.resume();
  out.connect(ac.createDynamicsCompressor()).connect(ac.destination);
  buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
  const loop = (f, type) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(); return { g: g.gain, f: b.frequency }; };
  jet = loop(700, 'bandpass'); wind = loop(420, 'lowpass');
}
function spot(p) { // volume and side for a point in the world
  if (!p) return [1, 0];
  const v = new V3(p.x, p.y || 0, p.z).sub(camera.position), d = v.length(); v.applyQuaternion(camera.quaternion.clone().invert());
  return [1 / (1 + (d / 11) ** 1.6), clamp(v.x / (d + 1), -0.8, 0.8)];
}
function sound({ p, noise, tone, to, dur, vol = 0.3, type = 'sine', filt = 'lowpass', delay = 0 }) {
  if (!me || !ac || ac.state !== 'running') return;
  const [k, pan] = spot(p); if (k * vol < 0.004) return;
  const t = ac.currentTime + delay, g = ac.createGain(), s = ac.createStereoPanner(); s.pan.value = pan;
  g.gain.setValueAtTime(vol * k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(s).connect(out);
  let src;
  if (noise) { src = ac.createBufferSource(); src.buffer = buf; const b = ac.createBiquadFilter(); b.type = filt; b.frequency.setValueAtTime(noise, t); b.frequency.exponentialRampToValueAtTime(max(40, to || noise / 4), t + dur); src.connect(b).connect(g); src.start(t, random() * 0.4); }
  else { src = ac.createOscillator(); src.type = type; src.frequency.setValueAtTime(tone, t); src.frequency.exponentialRampToValueAtTime(to || tone, t + dur); src.connect(g); src.start(t); }
  src.stop(t + dur);
}
const notes = (list, vol = 0.18) => list.forEach((f, i) => sound({ tone: f, dur: 0.35, vol, type: 'triangle', delay: i * 0.1 }));

/* ---------- input ---------- */
const keys = new Set(), look = { yaw: 0, pitch: 0 }, stick = { id: null, x: 0, y: 0 }; let locked = false;
const down = (k, on) => on ? keys.add(k) : keys.delete(k), LIVE = () => playing && !paused;
addEventListener('keydown', e => {
  if (!LIVE()) return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') return pause();
  down(e.code, true); if (e.code === 'Tab') board(true);
});
addEventListener('keyup', e => { down(e.code, false); if (LIVE() && e.code === 'Tab') board(false); });
addEventListener('blur', () => { keys.clear(); if (LIVE()) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && LIVE()) pause(); });
function turn(dx, dy, k) { k *= $('#sens').value * (keys.has('aim') ? 0.6 : 1); look.yaw -= dx * k; look.pitch = clamp(look.pitch - dy * k, -1.52, 1.52); }
addEventListener('mousemove', e => { if (LIVE() && !touch) turn(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250), 0.0021); });
$('#view').addEventListener('mousedown', e => { if (!LIVE() || touch) return; if (!locked) grab(); down(e.button === 2 ? 'aim' : 'fire', true); });
addEventListener('mouseup', e => { if (!touch) down(e.button === 2 ? 'aim' : 'fire', false); });
addEventListener('contextmenu', e => e.preventDefault());
// A sandboxed frame may refuse the lock. The game then still turns with the free mouse and arrow keys.
function grab() { try { $('#view').requestPointerLock()?.catch?.(() => {}); } catch { /* refused */ } }
document.addEventListener('pointerlockchange', () => { const was = locked; locked = !!document.pointerLockElement; if (was && !locked && LIVE()) pause(); });

const fingers = new Map();
$('#touch').addEventListener('pointerdown', e => {
  e.preventDefault(); const t = e.target.dataset.t;
  if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
  if (t === 'pause') return pause();
  if (t === 'aim') { down('aim', !keys.has('aim')); e.target.classList.toggle('on', keys.has('aim')); return; }
  if (!t && e.clientX < innerWidth * 0.42 && stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY }); return; }
  if (t) { down(t, true); e.target.classList.add('on'); }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t, el: e.target });
});
addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    const x = (e.clientX - stick.ox) / 46, y = (e.clientY - stick.oy) / 46, l = max(1, hypot(x, y)); stick.x = x / l; stick.y = y / l;
    $('#stick i').style.transform = `translate(${stick.x * 40}px,${stick.y * 40}px)`;
  }
  const f = fingers.get(e.pointerId); if (f) { turn(e.clientX - f.x, e.clientY - f.y, 0.0062); f.x = e.clientX; f.y = e.clientY; }
});
const lift = e => {
  if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; $('#stick i').style.transform = ''; }
  const f = fingers.get(e.pointerId); if (f) { if (f.t) { down(f.t, false); f.el.classList.remove('on'); } fingers.delete(e.pointerId); }
};
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
function release() { keys.clear(); fingers.clear(); Object.assign(stick, { id: null, x: 0, y: 0 }); $('#stick i').style.transform = ''; document.querySelectorAll('#touch .on').forEach(b => b.classList.remove('on')); }

function read(dt) {
  const i = me.inp, k = (...c) => c.some(x => keys.has(x)), n = (...c) => +k(...c);
  i.f = clamp(n('KeyW', 'ArrowUp') - n('KeyS', 'ArrowDown') - stick.y, -1, 1); i.r = clamp(n('KeyD') - n('KeyA') + stick.x, -1, 1);
  look.yaw += (n('ArrowLeft') - n('ArrowRight')) * dt * 2.4;
  i.jump = k('Space', 'jump'); i.hook = k('KeyE', 'hook'); i.dash = k('ShiftLeft', 'ShiftRight', 'dash'); i.ult = k('KeyX', 'ult'); i.power = k('KeyQ', 'power');
  i.reload = k('KeyR'); i.fire = k('fire'); i.aim = k('aim') && me.reloadT <= 0;
  if (touch && i.fire) for (const e of match.chars) { // thumbs get a gentle pull towards a rival near the sight
    if (e.team === me.team || e.dead) continue;
    const dx = e.pos.x - me.pos.x, dy = e.pos.y + 1.1 - me.pos.y - EYE, dz = e.pos.z - me.pos.z, a = atan2(-dx, -dz) - look.yaw;
    const y = atan2(sin(a), cos(a)), p = atan2(dy, hypot(dx, dz)) - look.pitch;
    if (hypot(y, p) < 0.16 && match.sees(me, e)) { look.yaw += y * min(1, dt * 7); look.pitch += p * min(1, dt * 7); break; }
  }
  me.yaw = look.yaw; me.pitch = look.pitch;
}

/* ---------- match flow ---------- */
const LEAD = $('#lead').textContent, who = () => $('#who input:checked').value;
const POWER = { anvil: ['Grenade', '#i-nade'], cipher: ['Pulse', '#i-pulse'] };
const BIO = {
  kestrel: () => 'Quick flyer with the most jet fuel. Rifle for medium range.',
  anvil: () => `Slow and very tough. The minigun chews through walls, and ${touch ? 'the grenade button' : 'Q'} throws a grenade.`,
  mender: () => 'Heals crew members nearby without lifting a finger. Stay close to them.',
  cipher: () => `Hits hard but has little health. ${touch ? 'The pulse button' : 'Q'} shows nearby rivals through walls to your whole crew.`,
};
const bio = () => { $('#bio').textContent = BIO[who()](); };
for (const el of document.querySelectorAll('#who input')) { el.checked = el.value === store.get('who', 'kestrel'); el.onchange = () => { store.set('who', el.value); bio(); }; }
if (!$('#who input:checked')) $('#who input').checked = true;
bio();
function outfit() { // the HUD and first-person gear for the class you picked
  const p = POWER[me.kind]; vm.wear(me.kind); $('#life .face').src = `assets/characters/${me.kind}-face.jpg`; kit.power.e.hidden = $('[data-t=power]').hidden = !p;
  if (p) { kit.power.e.querySelector('span').textContent = p[0]; for (const u of document.querySelectorAll('[data-k=power] use, [data-t=power] use')) u.setAttribute('href', p[1]); }
}
function start() {
  audio(); release();
  if (!touch) grab(); else document.documentElement.requestFullscreen?.().catch(() => {});
  if (paused) { paused = false; body.classList.remove('menu'); return; }
  board(false);
  match = new Match({ kind: who(), skill: +$('#skill input:checked').value, seed: random() * 1e9 | 0 }); me = match.me; playing = true;
  look.yaw = me.yaw; look.pitch = 0.12; dress(); outfit(); $('#feed').textContent = ''; body.classList.remove('menu'); call('Take the Cistern');
}
function pause() {
  paused = true; release(); board(false); document.exitPointerLock?.(); ac?.suspend();
  $('h1').textContent = 'Paused'; $('#lead').hidden = $('#skill').hidden = $('#who').hidden = true; $('#quit').hidden = false; $('#play').textContent = 'Resume'; body.classList.add('menu');
}
function menu(title, lead, label) {
  playing = paused = false; me = null; release(); document.exitPointerLock?.(); $('h1').textContent = title; $('#lead').textContent = lead; $('#lead').hidden = $('#skill').hidden = $('#who').hidden = false; bio();
  $('#quit').hidden = true; $('#play').textContent = label; body.classList.add('menu'); vm.root.visible = false;
}
function demo() { match = new Match({ human: false, seed: random() * 1e9 | 0 }); dress(); }
const table = () => '<table><tr><th></th><th>Downs</th><th>Lost</th><th>Damage</th><th>Healed</th></tr>' + match.chars.map(c => `<tr class="t${c.team}"><td>${c.name}, ${c.role.name}</td><td>${c.kills}</td><td>${c.deaths}</td><td>${Math.round(c.dealt)}</td><td>${Math.round(c.healed)}</td></tr>`).join('') + '</table>';
function board(on) { const s = $('#scores'); s.innerHTML = on ? table() : ''; on ? $('#hud').append(s) : $('#lead').after(s); }
$('#play').onclick = start;
$('#quit').onclick = () => { demo(); menu('Roofline', LEAD, 'Play'); };
for (const id of ['sens', 'vol']) { const el = $('#' + id); el.value = store.get(id, el.value); el.oninput = () => { store.set(id, el.value); if (id === 'vol' && out) out.gain.value = el.value; }; }
if (touch) $('#sk-e').checked = true;

/* ---------- HUD ---------- */
const call = t => { $('#call').innerHTML = '<div></div>'; $('#call').firstChild.textContent = t; };
function feed(by, c) {
  const d = document.createElement('div'); d.innerHTML = `<span class="t${by.team}">${by.name}</span> downed <span class="t${c.team}">${c.name}</span>`;
  $('#feed').append(d); while ($('#feed').children.length > 4) $('#feed').firstChild.remove(); setTimeout(() => d.remove(), 5600);
}
function project(p, el, edge) {
  v1.set(p.x, p.y, p.z).project(camera); const behind = v1.z > 1; let { x, y } = v1; if (behind) { x = -x; y = -1; }
  if (!edge && (behind || abs(x) > 1.1 || abs(y) > 1.1)) { el.style.display = 'none'; return; }
  if (edge) { x = clamp(x, -0.88, 0.88); y = clamp(y, -0.4, 0.66); }
  el.style.display = ''; el.style.transform = `translate(${(x + 1) / 2 * innerWidth}px,${(1 - y) / 2 * innerHeight}px)`;
}
function number(p, n, head) { const d = document.createElement('div'); d.className = 'num' + (head ? ' h' : ''); d.textContent = Math.round(n); project({ x: p.x + (random() - 0.5) * 0.8, y: p.y + 1.9 + random() * 0.4, z: p.z }, d); $('#tags').append(d); setTimeout(() => d.remove(), 700); }
const mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 720;
{
  const c = mapBase.getContext('2d'), k = 4, dot = (r, f) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.fill(); };
  c.translate(360, 360); dot(DAM_R, '#3c6f73'); dot(78, '#4b5558');
  for (const s of match.solids) { if (s.kind === 'stall') continue; c.save(); c.translate(s.x * k, s.z * k); c.rotate(-s.ry); c.fillStyle = s.kind === 'tower' ? '#ffd23f' : s.h > 2 ? '#c9d2d3' : '#8b979a'; c.fillRect(-s.hw * k, -s.hd * k, s.hw * 2 * k, s.hd * 2 * k); c.restore(); }
  c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, NODE_R * k, 0, 7); c.stroke();
}
const mc = $('#map').getContext('2d');
function minimap() {
  mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, 300, 300); mc.translate(150, 150); mc.rotate(look.yaw); mc.translate(-me.pos.x * 4, -me.pos.z * 4); mc.drawImage(mapBase, -360, -360);
  for (const c of match.chars) { // rivals show only while your crew sees them or they fire
    if (c.dead || (c.team !== me.team && c.shotT <= 0 && !figs[c.id].seen && !match.chars.some(a => a.team === me.team && a.ai.foe === c))) continue;
    mc.save(); mc.translate(c.pos.x * 4, c.pos.z * 4); mc.rotate(-c.yaw); mc.fillStyle = c === me ? '#fff' : c.team ? '#ff2f62' : '#12c9ba'; mc.strokeStyle = '#10181b'; mc.lineWidth = 3;
    mc.beginPath(); mc.moveTo(0, -15); mc.lineTo(11, 11); mc.lineTo(0, 5); mc.lineTo(-11, 11); mc.closePath(); mc.stroke(); mc.fill(); mc.restore();
  }
}
const kit = Object.fromEntries([...document.querySelectorAll('#kit [data-k]')].map(e => [e.dataset.k, { e, i: e.querySelector('i') }])), ticks = document.querySelectorAll('#cross i');
function hud() {
  const n = match.node, R = me.role;
  $('#s0').textContent = Math.floor(match.score[0]); $('#s1').textContent = Math.floor(match.score[1]);
  const lead = n.take > 0 ? n.lead : n.owner, u = $('#node u'); u.style.width = (n.take > 0 ? n.take : n.owner >= 0 ? 1 : 0) * 100 + '%'; u.style.background = lead < 0 ? '#fff' : lead ? 'var(--them)' : 'var(--us)';
  $('#node span').textContent = n.contested ? 'Contested' : n.owner < 0 ? 'The Cistern' : n.owner ? 'Rivals hold it' : 'You hold it';
  match.chars.forEach((c, i) => { $(i < 3 ? '.us' : '.them').children[i % 3].className = c.dead ? 'x' : ''; });
  const L = $('#life'), low = me.hp < R.hp * 0.35; L.className = me.healT > 0 ? 'heal' : low ? 'low' : ''; $('#life b').textContent = Math.ceil(me.hp); $('#life span').textContent = me.healT > 0 ? `${match.chars.find(c => c.healing === me)?.name || 'Mender'} is healing you` : R.name; $('#life em').textContent = Math.ceil(me.shield);
  $('.sh i').style.transform = `scaleX(${me.shield / R.shield})`; $('.hp i').style.transform = `scaleX(${me.hp / R.hp})`;
  const set = (k, v, on) => { kit[k].i.style.transform = `scaleY(${v})`; kit[k].e.classList.toggle('on', on); };
  set('hook', 1 - me.hookCd / 1.6, !!me.hook); set('dash', 1 - me.dashCd / 4, me.dashT > 0); set('fuel', me.fuel / R.fuel, me.jetting); set('ult', me.ult / 100, me.ult >= 100);
  if (R.power) { set('power', 1 - me.powerCd / R.power, me.powerCd <= 0); $('[data-t=power]').classList.toggle('cool', me.powerCd > 0); }
  $('[data-t=ult]').classList.toggle('ready', me.ult >= 100); $('[data-t=hook]').classList.toggle('cool', me.hookCd > 0); $('[data-t=dash]').classList.toggle('cool', me.dashCd > 0);
  $('#kph').textContent = Math.round(hypot(me.vel.x, me.vel.y, me.vel.z) * 3.6);
  $('#hud').classList.toggle('calm', me.hurtT > 4 && !me.inp.fire && me.hp > R.hp * 0.6);
  const A = $('#ammo'); A.className = me.ammo < 10 ? 'low' : ''; $('#ammo b').textContent = me.reloadT > 0 ? '··' : me.ammo; $('#ammo span').textContent = R.mag; $('#ammo u').style.width = me.ammo / R.mag * 100 + '%';
  const gap = 5 + me.bloom * 12 + (me.ground ? 0 : 3) - (me.inp.aim ? 3 : 0); ticks.forEach((t, i) => { t.style.transform = `rotate(${i * 90}deg) translateY(${-gap - 4}px)`; });
  for (const f of figs) {
    const c = f.c; if (c === me || c.dead) { f.tag.style.display = 'none'; f.seen = false; continue; }
    if (c.team !== me.team && (f.look = (f.look || 0) - 1) < 0) { f.look = 6; f.seen = match.sees(me, c); } if (c.team !== me.team && c.markT > 0) f.seen = true;
    if (c.team === me.team || f.seen) { project({ x: c.pos.x, y: c.pos.y + f.at.head.y + 0.45, z: c.pos.z }, f.tag); f.bar.style.width = c.hp / c.role.hp * 100 + '%'; } else f.tag.style.display = 'none';
  }
  const far = hypot(me.pos.x, me.pos.z), g = $('#goal');
  if (far > NODE_R + 2) { project({ x: 0, y: 3, z: 0 }, g, true); g.lastChild.textContent = Math.round(far) + ' m'; g.style.color = n.owner < 0 ? '#fff' : n.owner ? '#ff7d9c' : '#49e4d7'; } else g.style.display = 'none';
  let tip = '';
  if (me.markT > 0) tip = 'Cipher has marked you. Rivals see you through walls'; else if (me.sliding) tip = 'Wall slide. Tap jump again to kick off'; else if (me.reloadT > 0) tip = 'Reloading'; else if (me.ult >= 100) tip = touch ? 'Flood is ready' : 'Flood is ready. Press X';
  else if (match.time < 9) tip = touch ? 'Hold Jets in the air to climb. Hold Line to grapple' : 'Hold Space in the air to climb. Hold E to grapple';
  if ($('#prompt').textContent !== tip) $('#prompt').textContent = tip;
  $('#hurt').style.opacity = clamp(0.55 - me.hurtT * 0.9, 0, 0.55) + (low && !me.dead ? 0.35 : 0);
    $('#down').style.display = me.dead ? 'block' : 'none'; if (me.dead) $('#down span').textContent = `Back in ${Math.ceil(me.respawn)}`;
  minimap();
}

/* ---------- match events to light and sound ---------- */
let chain = 0, chainT = 0, markT = 0;
const own = c => c === me ? null : c.pos; // your own sounds are not placed in the world
function muzzle(c) { const o = new V3(); if (c === me) return vm.flash.getWorldPosition(o); const d = lookDir(c.yaw, c.pitch); return o.set(c.pos.x + d.x * 0.9 + cos(c.yaw) * 0.1, c.pos.y + 1.4 + d.y * 0.9, c.pos.z + d.z * 0.9 - sin(c.yaw) * 0.1); }
const near = (p, r, k) => { shake = max(shake, k * clamp(1 - camera.position.distanceTo(v1.set(p.x, p.y || 0, p.z)) / r, 0, 1)); };
const on = {
  shot({ c, p, n }) {
    const a = muzzle(c), b = new V3(p.x, p.y, p.z); ti = (ti + 1) % TN; shots[ti] = { a, b, d: a.distanceTo(b), t: 0 }; tracers.setColorAt(ti, c1.set(c.team ? 0xff6a7c : 0xffd9a0).multiplyScalar(4)); tracers.instanceColor.needsUpdate = true;
    if (c === me) { kick = 1; twist = (random() - 0.5) * 0.05; vm.flash.material.opacity = 1; vm.flash.geometry = vm.looks[random() * 2 | 0]; vm.light.intensity = vm.heavy ? 9 : 26; vm.flash.rotation.z = random() * 6;
      { const p0 = vm.gun.localToWorld(new V3(0.04, 0.03, -0.1)), rt = new V3(1, 0, 0).applyQuaternion(camera.quaternion); si = (si + 1) % SN; brass[si] = { p: p0, v: rt.multiplyScalar(1.7 + random()).add(v1.set(me.vel.x, me.vel.y + 1.8 + random(), me.vel.z)), r: new THREE.Euler(random() * 6, random() * 6, PI / 2), t: 1.4 }; }
      puff(a, { n: 1, speed: 0.5, up: 0.5, size: 0.14, grow: 0.7, life: 0.4, color: 0xd8d4cc, alpha: 0.16 });
       look.pitch = min(1.52, look.pitch + 0.0032); look.yaw += (random() - 0.5) * 0.003; if (vm.heavy) { sound({ noise: 2100, to: 160, dur: 0.11, vol: 0.34 }); sound({ tone: 120, to: 38, dur: 0.1, vol: 0.5, type: 'triangle' }); } else { sound({ noise: 3800, to: 300, dur: 0.13, vol: 0.34 }); sound({ tone: 190, to: 50, dur: 0.09, vol: 0.4, type: 'triangle' }); } }
    else sound({ p: c.pos, noise: 2600, to: 240, dur: 0.12, vol: 0.4 });
    if (n) {
      puff(p, { n: 3, speed: 1.6, dir: n, size: 0.22, grow: 0.8, life: 0.55, color: 0xd9c6a5, alpha: 0.6 }); puff(p, { n: 5, speed: 4.5, dir: n, size: 0.035, life: 0.28, color: 0xffd27a, g: 12, glow: 6 }); if (c === me || random() < 0.4) burst(p, 2, [0xb8a88c, 0x8d7f69], 0.018, 3.5, 0.1);
      hi = (hi + 1) % HN; marks[hi] = p; q1.setFromUnitVectors(v1.set(0, 0, 1), v2.set(n.x, n.y, n.z)); m1.compose(v1.set(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02), q1, v2.set(1, 1, 1)); holes.setMatrixAt(hi, m1); holes.instanceMatrix.needsUpdate = true;
    }
  },
  hurt({ c, by, dmg, head, broke }) {
    if (by === me && c !== me && dmg > 0) { number(c.pos, dmg, head); if (markT < 0.16) { $('#cross em').className = ''; markT = 0.16; } sound({ tone: head ? 1500 : 980, to: head ? 1300 : 800, dur: 0.06, vol: 0.2, type: 'square' }); }
    if (broke) { puff({ x: c.pos.x, y: c.pos.y + 1.2, z: c.pos.z }, { n: 12, speed: 4, size: 0.12, life: 0.4, color: 0x9ad8ff, spread: 0.5 }); sound({ p: own(c), noise: 5000, to: 1500, dur: 0.22, vol: 0.25, filt: 'highpass' }); }
    if (c === me) { shake = max(shake, min(0.5, dmg / 60)); sound({ tone: 130, to: 60, dur: 0.12, vol: 0.4, type: 'triangle' }); }
  },
  kill({ c, by }) {
    feed(by, c); const p = { x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z }; burst(p, 16, [TEAM[c.team], 0x353c42, 0xe9ecec], 0.13, 8); puff(p, { n: 14, speed: 2.4, size: 0.7, grow: 1.6, life: 0.9, color: 0xcfc6b5, alpha: 0.55, spread: 0.8 });
    sound({ p: c.pos, noise: 900, to: 90, dur: 0.4, vol: 0.5 });
    if (by === me && c !== me) { chain = chainT > 0 ? chain + 1 : 1; chainT = 5; markT = 0.4; $('#cross em').className = 'k'; notes([660, 990], 0.2); if (chain > 1) call(chain > 2 ? 'Whole crew down' : 'Two in a row'); }
  },
  land({ c, v }) { if (v > 9) { puff(c.pos, { n: 7, speed: 2.2, size: 0.4, grow: 1.4, life: 0.6, color: 0xd6c4a2, alpha: 0.5 }); sound({ p: own(c), noise: 380, to: 60, dur: 0.18, vol: 0.4 }); if (c === me) step = -min(0.35, v / 70); } },
  hook({ c }) { sound({ p: own(c), noise: 5200, to: 900, dur: 0.16, vol: 0.28, filt: 'bandpass' }); if (!c.hook) return; sound({ p: c.hook.p, tone: 420, to: 170, dur: 0.12, vol: 0.3, type: 'square', delay: 0.05 }); puff(c.hook.p, { n: 5, speed: 2, size: 0.25, grow: 1, life: 0.5, color: 0xd9c6a5, alpha: 0.6 }); },
  miss({ c }) { if (c === me) sound({ noise: 3000, to: 700, dur: 0.1, vol: 0.12, filt: 'bandpass' }); },
  dash({ c }) { sound({ p: own(c), noise: 1500, to: 200, dur: 0.3, vol: 0.4, filt: 'bandpass' }); puff({ x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }, { n: 10, speed: 1.5, size: 0.4, grow: 1.4, life: 0.45, color: 0xffffff, alpha: 0.4, spread: 0.6 }); },
  reload({ c }) { if (c === me) [0, 0.5, 1.2].forEach((d, i) => sound({ noise: 2600 + i * 700, to: 900, dur: 0.06, vol: 0.25, filt: 'bandpass', delay: d })); },
  lob({ c }) { sound({ p: c.pos, tone: 240, to: 90, dur: 0.15, vol: 0.4, type: 'triangle' }); },
  boom({ p }) {
    puff(p, { n: 10, speed: 3, size: 1.5, grow: 3, life: 0.28, color: 0xffb347, spread: 1, glow: 5 }); puff(p, { n: 22, speed: 4.5, size: 1.2, grow: 2.6, life: 1.3, color: 0x8d8375, alpha: 0.6, spread: 1.4 }); puff(p, { n: 24, speed: 11, size: 0.09, life: 0.6, color: 0xffd27a, g: 14, glow: 6 });
    burst(p, 12, [0xb8a58a, 0x8a7a66], 0.12, 10); sound({ p, noise: 1600, to: 50, dur: 0.7, vol: 1 }); sound({ p, tone: 90, to: 30, dur: 0.5, vol: 0.9 }); near(p, 22, 0.8);
  },
  crack(e) { world.breakable.crack(e); puff(e.p, { n: 6, speed: 1.6, dir: e.n, size: 0.5, grow: 1.4, life: 0.8, color: 0xd9c6a5, alpha: 0.5, spread: 1.6 }); sound({ p: e.p, noise: 900, to: 120, dur: 0.2, vol: 0.45 }); },
  breach(e) {
    const { p, n, s, k, j } = e, side = { x: n.z, z: -n.x }; world.breakable.breach(e); crumble(p, n, side, lite ? 9 : 20);
    puff(p, { n: lite ? 8 : 16, speed: 2.2, dir: n, size: 1.5, grow: 2.2, life: 1.7, color: 0xcdb999, alpha: 0.5, spread: 2.4 }); puff(p, { n: 5, speed: 1.2, size: 1.6, grow: 1.6, life: 2.4, color: 0xb9a98c, alpha: 0.35, spread: 2.2 });
    sound({ p, noise: 1100, to: 60, dur: 0.6, vol: 0.8 }); sound({ p, tone: 75, to: 32, dur: 0.35, vol: 0.7 }); for (const d of [0.15, 0.27, 0.42]) sound({ p, noise: 2400, to: 500, dur: 0.07, vol: 0.25, filt: 'bandpass', delay: d + random() * 0.08 }); near(p, 16, 0.5);
    m1.makeScale(0, 0, 0); marks.forEach((m, i) => { if (!m || hypot(m.x - p.x, m.z - p.z) > 3) return; const a = sectionAt(s, m); if (a && a[0] === k && a[1] === j) { holes.setMatrixAt(i, m1); marks[i] = null; } }); holes.instanceMatrix.needsUpdate = true; // bullet marks go with the wall
  },
  pulse({ c, found }) {
    const r = rings.reduce((a, b) => b.t > a.t ? b : a); r.t = 0; r.position.set(c.pos.x, c.pos.y + 1.1, c.pos.z); sound({ p: own(c), tone: 320, to: 1250, dur: 0.45, vol: 0.3 }); sound({ p: own(c), tone: 160, to: 620, dur: 0.6, vol: 0.2, type: 'triangle' });
    if (c === me) call(found.length ? `${found.length} marked` : 'Nobody in range'); if (found.includes(me)) sound({ tone: 880, to: 440, dur: 0.4, vol: 0.25, type: 'square' });
  },
  smash({ s }) { world.stalls.get(s).visible = false; world.redraw(); burst({ x: s.x, y: 0.8, z: s.z }, 34, [0xa27a4e, 0x7a5a3b, 0xf6ecd8, 0xd2452f, 0xe8b62e], 0.13, 9); puff({ x: s.x, y: 1, z: s.z }, { n: 12, speed: 2.6, size: 0.8, grow: 2, life: 1, color: 0xcdb48c, alpha: 0.5, spread: 1.6 }); sound({ p: s, noise: 1800, to: 120, dur: 0.35, vol: 0.6 }); },
  sluice({ p, c }) {
    const k = columns.reduce((a, b) => b.t + b.warn < a.t + a.warn ? b : a); k.m.position.set(p.x, 0, p.z); k.w.position.set(p.x, 0.12, p.z); k.t = 0; k.warn = 1; k.w.material.color.set(TEAM[c.team]);
    sound({ p, tone: 70, to: 180, dur: 0.9, vol: 0.5, type: 'sawtooth' }); if (c.team && me && !me.dead && hypot(me.pos.x - p.x, me.pos.z - p.z) < 9) call('Flood under you. Move');
  },
  flood({ p }) { const k = columns.find(k => k.m.position.x === p.x && k.m.position.z === p.z); if (k) { k.t = 1.5; k.warn = 0; } puff({ x: p.x, y: 1, z: p.z }, { n: 70, speed: 9, up: 9, size: 0.9, grow: 1.6, life: 1.3, color: 0xe6f7fb, alpha: 0.7, g: 16, spread: 9, tall: 0.2 }); sound({ p, noise: 1400, to: 160, dur: 1.5, vol: 0.9 }); near(p, 26, 0.9); },
  taken({ team }) { if (!me) return; call(team ? 'Rivals took the Cistern' : 'The Cistern is yours'); notes(team ? [440, 330, 247] : [392, 523, 784]); },
  nearly({ team }) { if (me) call(team ? 'Rivals at 80. Push them off' : '80. Hold on'); },
  end({ team }) {
    if (!me) { setTimeout(() => { if (!playing && match.winner >= 0) demo(); }, 2500); return; }
    notes(team ? [330, 262, 196] : [523, 659, 784, 1047], 0.25); const [a, b] = match.score.map(Math.floor);
    board(false); menu(team ? 'Defeat' : 'Victory', `Final score ${a} to ${b}.`, 'Play again'); $('#scores').innerHTML = table();
  },
};

/* ---------- frame ---------- */
function rope(f, from) {
  const h = f.c.hook, r = f.rope; r.visible = !!h && !f.c.dead; if (!r.visible) return;
  const t = h.who ? v2.set(h.who.pos.x, h.who.pos.y + 1, h.who.pos.z) : v2.set(h.p.x, h.p.y, h.p.z); r.position.copy(from); t.sub(from); const l = t.length() || 1; r.scale.set(1, l, 1); r.quaternion.setFromUnitVectors(UP, t.divideScalar(l));
}
function pose(f, dt) {
  const c = f.c, g = f.g; g.visible = !c.dead && c !== me; if (!g.visible) { f.rope.visible = false; return; }
  g.position.set(c.pos.x, c.pos.y, c.pos.z); g.rotation.y = c.yaw; const s = sin(c.yaw), k = cos(c.yaw);
  poseBody(f, dt, { v: v1.set(c.vel.x * k - c.vel.z * s, c.vel.y, c.vel.x * s + c.vel.z * k), ground: c.ground, pitch: c.pitch, t: clock });
  if (f.barrels) { f.spin = (f.spin || 0) + ((c.inp.fire ? 26 : 0) - (f.spin || 0)) * min(1, dt * 5); f.barrels.rotation.z += f.spin * dt; } // Anvil's barrels wind up and run down
  f.ghost.visible = !!me && c.team !== me.team && c.markT > 0;
  for (const j of f.flames) { j.visible = c.jetting; j.scale.y = 0.7 + random() * 0.7; }
  if (c.jetting && random() < dt * 24) puff({ x: c.pos.x, y: c.pos.y + 0.6, z: c.pos.z }, { n: 1, speed: 0.6, up: -3, size: 0.3, grow: 1.2, life: 0.5, color: 0xffffff, alpha: 0.35 });
  if (c.healing && random() < dt * 14) puff({ x: c.healing.pos.x, y: c.healing.pos.y + 1, z: c.healing.pos.z }, { n: 1, speed: 0.3, up: 1.6, size: 0.16, life: 0.7, color: 0x5fe08a, spread: 1 });
  rope(f, v1.set(c.pos.x - cos(c.yaw) * 0.3, c.pos.y + 1.4, c.pos.z + sin(c.yaw) * 0.3));
}
let roll = 0, bob = 0, aim = 0, swayX = 0, swayY = 0, lyaw = 0, lpitch = 0, armUp = 0, breath = 0, twist = 0, tilt = 0, drop = 0, brace = 0, swap = 0, spin = 0;
// Portrait phones need a taller view to see as much to the sides.
function setFov(f) { if (camera.aspect < 1) f = min(100, f * 1.2); if (abs(camera.fov - f) > 0.02) { camera.fov = f; camera.updateProjectionMatrix(); } pm.uniforms.k.value = renderer.domElement.height / (2 * Math.tan(f * PI / 360)); }
function view(dt, t) {
  if (!me) { const a = t * 0.05 + 0.6; camera.position.set(cos(a) * 46, 27 + sin(t * 0.11) * 4, sin(a) * 46); camera.lookAt(cos(a + 2.4) * 8, 6, sin(a + 2.4) * 8); setFov(62); return; }
  if (me.dead) { const k = min(1, (5 - me.respawn) / 1.5); camera.position.set(me.pos.x + sin(look.yaw) * 5 * k, me.pos.y + EYE + 4 * k, me.pos.z + cos(look.yaw) * 5 * k); camera.rotation.set(-0.5 * k, look.yaw, 0, 'YXZ'); vm.root.visible = false; setFov(74); return; }
  vm.root.visible = true; const sp = hypot(me.vel.x, me.vel.z), e = k => 1 - exp(-k * dt), rx = cos(look.yaw), rz = -sin(look.yaw);
  const rise = me.pos.y - lastY; if (stood && me.ground && abs(rise) > 0.04 && abs(rise) < 0.7) step = clamp(step - rise, -0.7, 0.7); lastY = me.pos.y; stood = me.ground; // glide over kerbs, sills and rubble
  bob += me.ground ? sp * dt * 1.55 : 0; step -= step * e(9); shake = max(0, shake - dt * 1.8); kick *= exp(-16 * dt);
  const side = me.vel.x * rx + me.vel.z * rz, wall = me.sliding && me.wall ? Math.sign(me.wall.x * rx + me.wall.z * rz) * -0.26 : 0;
  roll += ((calm ? 0 : clamp(-side * 0.0065, -0.13, 0.13) + (calm ? 0 : wall)) - roll) * e(7); const sh = calm ? 0 : shake * shake * 0.09;
  camera.position.set(me.pos.x, me.pos.y + EYE + step + (calm ? 0 : sin(bob * 2) * 0.028 * min(1, sp / 6)), me.pos.z);
  camera.rotation.set(look.pitch + (random() - 0.5) * sh, look.yaw + (random() - 0.5) * sh, roll + (random() - 0.5) * sh, 'YXZ');
  aim += ((me.inp.aim ? 1 : 0) - aim) * e(16); setFov((74 + (calm ? 0 : clamp((hypot(sp, me.vel.y) - 9) * 0.75, 0, 18))) * (1 - aim * (vm.heavy ? 0.12 : 0.3)));
  // the gun lags behind the look, dips while reloading and centres when aiming
  swayX += (clamp((look.yaw - lyaw) * 1.4, -0.09, 0.09) - swayX) * e(12); swayY += (clamp((look.pitch - lpitch) * 1.4, -0.09, 0.09) - swayY) * e(12); lyaw = look.yaw; lpitch = look.pitch;
  breath += dt * (1.5 + sp * 0.06); tilt += ((me.sliding ? wall * 1.4 : me.hook ? 0.2 : me.dashT > 0 ? -0.14 : 0) - tilt) * e(9); drop += ((me.jetting ? -0.02 : me.ground ? 0 : 0.012) - drop) * e(6); vm.light.intensity *= exp(-30 * dt);
  const h = 1 - aim, g = vm.gun, rl = me.reloadT > 0 ? sin(clamp((1.5 - me.reloadT) / 1.5, 0, 1) * PI) : 0, hip = camera.aspect < 1 ? 0.12 : 0.18;
  g.position.set(hip * h + sin(bob) * 0.008 * h + swayX * 0.5, -0.18 * h - 0.128 * aim + drop * h + sin(breath) * 0.0028 * (1 - aim * 0.7) + abs(cos(bob)) * 0.008 * h - swayY * 0.4 - rl * 0.13 + clamp(-me.vel.y * 0.0016, -0.03, 0.03) * h, -0.4 + kick * 0.05 + aim * 0.03);
  g.rotation.set(kick * 0.045 * (1 - aim * 0.7) + swayY * 0.6 - rl * 0.75, 0.06 * h + swayX * 0.8, 0.05 * h + roll * 0.6 + rl * 0.55 + tilt * h + twist * kick + sin(breath * 0.5) * 0.004);
  if (vm.heavy) { // carried low and never raised to the eye; the barrels wind up and run down
    g.position.set(hip * (1.1 - aim * 0.25) + sin(bob) * 0.012 + swayX * 0.4, -0.33 + aim * 0.05 + drop + sin(breath) * 0.004 + abs(cos(bob)) * 0.012 - swayY * 0.4 - rl * 0.16, -0.34 + kick * 0.025); g.rotation.x = 0.09 + kick * 0.012 + swayY * 0.6 - rl * 0.6; g.rotation.y += 0.05;
    spin += ((me.inp.fire && me.reloadT <= 0 ? 30 : 0) - spin) * e(5); if (vm.barrels) vm.barrels.rotation.z += spin * dt;
  }
  vm.flash.material.opacity *= exp(-38 * dt); armUp += ((me.hook ? 1 : 0) - armUp) * e(14); vm.left.visible = armUp > 0.02; vm.support.visible = armUp < 0.5;
  vm.left.position.set(-0.05 - hip, -0.62 + armUp * 0.52, -0.46); vm.left.rotation.set(-0.7, 0.3, 0.3); vm.fore.rotation.set(0, 0, 0);
  bracing(dt, e);
}
// Sliding down a wall: the free hand presses on it. On a right-hand wall the whole rig mirrors, so the gun changes hands behind a short dip.
const wn = new V3(), wf = new V3(), wp = new V3(), wx = new V3(), DOWN = new V3(0, -1, 0);
function bracing(dt, e) {
  const on = me.sliding && me.wall && !me.hook; let d = 9;
  if (on) {
    wn.set(me.wall.x, 0, me.wall.z).normalize(); wf.set(0, 0, -1).applyQuaternion(camera.quaternion).setY(0); wf.addScaledVector(wn, -wf.dot(wn)).normalize();
    wp.copy(camera.position).addScaledVector(wf, 0.72); wp.y -= 0.1; d = castWorld(match.solids, wp, { x: -wn.x, y: 0, z: -wn.z }, 2).t;
    const side = wn.x * cos(look.yaw) - wn.z * sin(look.yaw) < 0 ? -1 : 1; // -1: the wall is on the right
    if (vm.root.scale.x !== side) { if (brace < 0.1) { vm.root.scale.x = side; swap = 1; } d = 9; }
  } else if (vm.root.scale.x < 0 && brace < 0.05) { vm.root.scale.x = 1; swap = 1; }
  swap = max(0, swap - dt * 5); vm.gun.position.y -= swap * 0.3; brace += ((d < 1.1 ? 1 : 0) - brace) * e(16);
  if (d < 1.1) {
    wp.addScaledVector(wn, 0.03 - d); if (random() < dt * 40) { puff(wp, { n: 1, speed: 1, dir: wn, up: 1.5, size: 0.12, grow: 0.8, life: 0.5, color: 0xd9c6a5, alpha: 0.4 }); puff(wp, { n: 1, speed: 2.5, dir: wn, up: 2, size: 0.02, life: 0.3, color: 0xffd27a, g: 12, glow: 5 }); }
  }
  if (brace < 0.02 || armUp > 0.5) return;
  if (on && d < 1.1) { // into the rig's own space
    q1.copy(camera.quaternion).invert(); const m = vm.root.scale.x; for (const v of [wp.sub(camera.position), wn, wf.multiplyScalar(0.45).setY(0.9)]) { v.applyQuaternion(q1); v.x *= m; }
    wf.addScaledVector(wn, -wf.dot(wn)).normalize(); wx.crossVectors(wf, wn); vm.hold ??= new THREE.Quaternion(); vm.hold.setFromRotationMatrix(m1.makeBasis(wx, wf, wn)); (vm.palm ??= new V3()).copy(wp);
  }
  if (!vm.palm) return;
  vm.left.visible = true; vm.support.visible = false; vm.left.quaternion.copy(vm.hold); vm.left.position.copy(vm.palm).lerp(v1.set(-0.3, -0.7, -0.3), 1 - brace);
  vm.fore.quaternion.setFromUnitVectors(DOWN, v1.set(-0.24, -0.5, 0.15).sub(vm.left.position).applyQuaternion(q1.copy(vm.hold).invert()).sub(vm.fore.position).normalize());
}
function effects(dt, t) {
  post.look.t.value = t; let hot = 0; for (const f of figs) if (hot < 3 && f.g.visible && f.c.jetting) { // hot air behind the nearest jets
    f.flames[0].getWorldPosition(v1); const d = v1.distanceTo(camera.position); v1.project(camera); if (v1.z < 1 && d < 40) post.look.heat.value[hot++].set(v1.x / 2 + 0.5, v1.y / 2 + 0.5, clamp(3 / d, 0, 1)); }
  for (; hot < 3; hot++) post.look.heat.value[hot].z = 0;
  world.breakable.tend(camera.position); world.time.value = t; world.ripple.offset.set(t * 0.012, t * 0.02);
  for (const a of world.falls) if (random() < dt * (lite ? 5 : 11)) puff({ x: cos(a) * (DAM_R - 2.5), y: 1, z: sin(a) * (DAM_R - 2.5) }, { n: 1, speed: 1.4, up: 1, size: 3, grow: 2.4, life: 2.6, color: 0xe8f2f6, alpha: 0.2, spread: 4, tall: 0.3 });
  for (const a of world.falls) if (random() < dt * 14) puff({ x: cos(a) * (DAM_R - 2.6), y: 0.4, z: sin(a) * (DAM_R - 2.6) }, { n: 2, speed: 2.4, up: 3.4, size: 0.1, life: 0.6, color: 0xf6fcff, alpha: 0.75, g: 11, spread: 4, tall: 0.1 });
  const drag = exp(-2.2 * dt);
  for (let i = 0; i < PN; i++) {
    if (P.life[i] <= 0) { P.col[i * 4 + 3] = 0; continue; }
    P.life[i] -= dt; const j = i * 3, k = max(0, P.life[i] / P.max[i]), d = P.g[i] ? 1 : drag; P.v[j + 1] -= P.g[i] * dt;
    for (let q = 0; q < 3; q++) { P.v[j + q] *= d; P.pos[j + q] += P.v[j + q] * dt; }
    P.size[i] += P.grow[i] * dt; P.col[i * 4 + 3] = P.a[i] * min(1, k * 1.6);
  }
  for (const a of ['position', 'col', 'size']) pg.attributes[a].needsUpdate = true;
  tumble(chunks, debris, dt); for (const r of rocks) tumble(r.list, r.mesh, dt);
  for (const m of rings) { m.t += dt; m.visible = m.t < 0.9; const k = m.t / 0.9; m.scale.setScalar(1 + 47 * k); m.material.uniforms.a.value = (1 - k) * 0.8; }
  brass.forEach((b, i) => {
    if (!b) return; b.t -= dt; b.v.y -= 12 * dt; b.p.addScaledVector(b.v, dt); b.r.x += 22 * dt; b.r.z += 13 * dt; m1.compose(b.p, q1.setFromEuler(b.r), v1.setScalar(b.t > 0 ? 1 : 0)); shells.setMatrixAt(i, m1); if (b.t <= 0) brass[i] = null;
  }); shells.instanceMatrix.needsUpdate = true;
  const pace = me && !me.dead ? hypot(me.vel.x, me.vel.y, me.vel.z) : 0, rushing = calm ? 0 : clamp((pace - 11) / 14, 0, 1); wind3.visible = rushing > 0;
  if (rushing > 0) {
    const d = c3.set(me.vel.x, me.vel.y, me.vel.z).divideScalar(pace); q1.setFromUnitVectors(v2.set(0, 0, 1), d);
    for (let i = 0; i < WN; i++) {
      const g = gusts[i].p; if (v1.copy(g).sub(camera.position).dot(d) < -2 || v1.lengthSq() > 900) { const a = random() * 6.28, q = 1.6 + random() * 5; g.set(cos(a) * q, sin(a) * q, 6 + random() * 18).applyQuaternion(q1).add(camera.position); }
      wind3.setMatrixAt(i, m1.compose(g, q1, v1.set(0.008, 0.008, (0.5 + pace * 0.09) * rushing)));
    } wind3.instanceMatrix.needsUpdate = true;
  }
  post.look.rush.value += ((calm || !fancy ? 0 : clamp((pace - 13) / 16, 0, 1) * 0.9 + (me?.dashT > 0 ? 0.5 : 0)) - post.look.rush.value) * min(1, dt * 7);
  post.look.aim.value = me && !me.dead ? max(aim, me.sliding && !calm ? 0.35 : 0) * fancy : 0;
  shots.forEach((s, i) => {
    if (!s) return; s.t += dt * 260; const a = min(s.d, s.t), b = min(s.d, s.t + 9), l = b - a; v1.copy(s.b).sub(s.a).divideScalar(s.d || 1); q1.setFromUnitVectors(v2.set(0, 0, 1), v1);
    m1.compose(v2.copy(s.a).addScaledVector(v1, (a + b) / 2), q1, l > 0 ? v1.set(0.02, 0.02, l) : v1.set(0, 0, 0)); tracers.setMatrixAt(i, m1); if (l <= 0) shots[i] = null;
  }); tracers.instanceMatrix.needsUpdate = true;
  nades.forEach((m, i) => { const g = match.grenades[i]; m.visible = !!g; if (g) { m.position.set(g.p.x, g.p.y, g.p.z); m.material.emissiveIntensity = 1 + sin(t * 30); } });
  for (const k of columns) { k.t = max(0, k.t - dt); k.warn = max(0, k.warn - dt); k.w.visible = k.warn > 0; k.w.material.opacity = 0.6 + 0.4 * sin(t * 26); k.m.visible = k.t > 0; const u = clamp((1.5 - k.t) * 7, 0, 1) * clamp(k.t * 2, 0, 1); k.m.scale.set(0.7 + 0.3 * u, max(0.01, u), 0.7 + 0.3 * u); }
  const n = match.node, w = world.node; c1.set(n.contested ? 0xffd23f : n.owner < 0 ? 0xffffff : TEAM[n.owner]); w.ring.material.color.copy(c1); w.fill.material.color.copy(c1); w.halo.material.uniforms.c.value.copy(c1);
  if (jet) { const live = LIVE() && !me.dead, s = live ? hypot(me.vel.x, me.vel.y, me.vel.z) : 0; jet.g.setTargetAtTime(live && me.jetting ? 0.22 : 0, ac.currentTime, 0.05); wind.g.setTargetAtTime(live ? 0.03 + clamp((s - 6) / 70, 0, 0.3) : 0, ac.currentTime, 0.1); wind.f.setTargetAtTime(300 + s * 45, ac.currentTime, 0.1); }
}

let last = 0, clock = 0, slow = 0.016, lagging = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = clamp(raw, 0.001, 0.1); last = now;
  if (!paused) {
    clock += dt; if (me) read(dt);
    for (let n = Math.ceil(dt * 60 - 0.01) || 1, i = 0; i < n; i++) match.step(dt / n);
    const ev = match.events; match.events = []; view(dt, clock); camera.updateMatrixWorld(); for (const e of ev) on[e.type]?.(e);
    for (const f of figs) pose(f, dt); if (me?.hook) rope(figs[0], vm.left.localToWorld(new V3(0, 0.05, -0.02)));
    chainT -= dt; markT -= dt; $('#cross em').style.opacity = markT > 0 ? 1 : 0;
    effects(dt, clock); if (me) hud();
  }
  renderer.shadowMap.needsUpdate = !lite || frames++ % 2 === 0; post.comp.render();
  // Step the picture down on machines that cannot keep up.
  if (raw < 0.25) { slow += (raw - slow) * 0.06; lagging = slow > 0.0205 ? lagging + raw : 0; if (lagging > 1 && $('#gfx').value === 'auto' && tier < TIERS.length - 1) { quality(tier + 1); lagging = 0; slow = 0.016; } }
}
// Times a few real frames at each quality and keeps the best one that leaves room for the rest of the game.
function measure() {
  const gl = renderer.getContext(), px = new Uint8Array(4), draw = () => { renderer.shadowMap.needsUpdate = true; post.comp.render(); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  for (let n = 0; n < TIERS.length; n++) { quality(n); draw(); const t = performance.now(); draw(); draw(); draw(); if ((performance.now() - t) / 3 < 13) return; }
}
function graphics() { const v = $('#gfx').value; if (v === 'auto') measure(); else quality(PICK[v]); slow = 0.016; lagging = 0; }
{ const el = $('#gfx'); el.value = store.get('gfx', 'auto'); if (!el.value) el.value = 'auto'; el.onchange = () => { store.set('gfx', el.value); graphics(); }; }
try { await art; } catch (e) { $('#play').textContent = 'Could not load. Please reload'; throw e; } // figures need their models
world.breakable.prepare(); makeRocks(); dress(); view(0.016, 0);
// Draw everything once while the menu still says it is loading: a broken house, both guns, the pulse. Otherwise the first broken wall would freeze the game.
const show = [vm.root, ...rings, ...figs.map(f => f.ghost)], trial = new Match({ human: false }), first = trial.solids.find(s => s.sides); vm.root.visible = false;
const warm = on => { for (const o of show) o.visible = on; vm.wear(on ? 'anvil' : 'kestrel'); };
trial.hitWall(first, [0, 1], 100); trial.hitWall(first, [0, 0], 999); for (const e of trial.events) world.breakable[e.type]?.(e); world.breakable.tend(null); warm(true);
renderer.setRenderTarget(post.main.rt); const ready = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null);
Promise.allSettled([ready]).then(() => { renderer.shadowMap.needsUpdate = true; post.comp.render(); vm.wear('kestrel'); post.comp.render(); warm(false); world.breakable.restore(); graphics(); $('#play').disabled = false; $('#play').textContent = 'Play'; requestAnimationFrame(t => { last = t; frame(t); }); });
if (location.hash === '#test') window.game = { get match() { return match; }, get me() { return me; }, look, keys, renderer, post, scene, carve, info: renderer.info, quality, get tier() { return tier; }, get ratio() { return ratio; } };
