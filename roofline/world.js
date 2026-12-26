// Everything you see that does not move by itself: sky, dam, houses, plaza. Every surface comes from code (materials.js).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rng, DAM_R, DAM_H, PLAZA_R, NODE_R, FLOOR, WALL, STEP, onSide, local } from './sim.js';
import { SUN, FALLS, bake, relief, weather, crew } from './materials.js';
import { keepShadows, STILL } from './shade.js';
import { makeBody } from './people.js';

const { PI, sin, cos, abs, floor, min, max, hypot } = Math;
export const TEAM = [0x12c9ba, 0xff2f62];
const M4 = THREE.Matrix4, V3 = THREE.Vector3;

/* ---------- textures ---------- */
const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- geometry helpers ---------- */
const col = new THREE.Color();
export function paint(g, color, shade) {
  const p = g.attributes.position, n = p.count, a = new Float32Array(n * 3);
  col.set(color);
  for (let i = 0; i < n; i++) { const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; a[i * 3] = col.r * k; a[i * 3 + 1] = col.g * k; a[i * 3 + 2] = col.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function meterUV(g, scale) { // map each face by its own size in metres
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = abs(n.getX(i)), y = abs(n.getY(i));
    const [u, v] = x > 0.6 ? [p.getZ(i), p.getY(i)] : y > 0.6 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / scale, v / scale);
  }
  return g;
}
const boxG = (w, h, d, hs = 1) => new THREE.BoxGeometry(w, h, d, 1, hs, 1);
const at = (x, y, z, ry = 0) => new M4().makeRotationY(ry).setPosition(x, y, z);
const flat = g => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv', 'color', 'mr'].includes(k)) o.deleteAttribute(k); return o; };
const merge = gs => mergeGeometries(gs.map(flat));
const parts = list => merge(list.map(([g, c, x = 0, y = 0, z = 0]) => paint(g.translate(x, y, z), c)));

// `lite` is the phone setting: smaller textures and shadows, fewer leaves.
export function buildWorld(scene, renderer, town, lite) {
  const R = rng(42);
  /* ---------- sky, sun ---------- */
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { sun: { value: SUN } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float f(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(dot(v,sun),0.);
        vec3 c=mix(vec3(.62,.78,.93),vec3(.07,.25,.66),pow(y,.55));
        c+=vec3(1.,.8,.5)*(pow(s,8.)*.18+pow(s,220.)*1.2)+vec3(30.,26.,20.)*smoothstep(.9993,.9997,s);
        vec2 p=v.xz/(y+.22)*1.5;float a=f(p+3.),m=smoothstep(.47,.72,a)*smoothstep(.02,.2,y);
        float lit=clamp((a-f(p+3.+normalize(sun.xz)*.22))*2.6+.62,0.,1.);
        c=mix(c,mix(vec3(.5,.58,.7),vec3(1.25,1.2,1.12),lit),m*.93);
        float g=atan(v.z,v.x);vec2 q=vec2(cos(g),sin(g));
        c=mix(c,vec3(.6,.49,.35),smoothstep(-.03,-.25,d.y/length(d))); // sunlit stone bouncing light back up
        float m1=.13+.2*f(q*2.6+9.),m2=.05+.19*f(q*4.+2.);
        c=mix(c,vec3(.34,.47,.62),smoothstep(m1+.004,m1-.004,v.y)*step(0.,d.y));
        c=mix(c,vec3(.2,.31,.3)*(.7+.6*f(q*22.+v.y*30.)),smoothstep(m2+.003,m2-.003,v.y)*step(0.,d.y));
        gl_FragColor=vec4(c,1.);}`,
  });
  const cube = new THREE.WebGLCubeRenderTarget(lite ? 1024 : 2048, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  new THREE.CubeCamera(0.1, 20, cube).update(renderer, new THREE.Scene().add(new THREE.Mesh(boxG(10, 10, 10), skyMat)));
  scene.background = cube.texture;
  scene.environment = new THREE.PMREMGenerator(renderer).fromCubemap(cube.texture).texture;
  scene.environmentIntensity = 0.7;
  scene.fog = new THREE.FogExp2(0xa9c0d6, 0.0034);
  scene.add(new THREE.HemisphereLight(0xa8c8f0, 0x8a7355, 0.55));
  const sun = new THREE.DirectionalLight(0xffe2bd, 5.2);
  sun.position.copy(SUN).multiplyScalar(170); sun.castShadow = true;
  sun.shadow.mapSize.setScalar(lite ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 92, bottom: -92, near: 40, far: 300 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = lite ? 0.12 : 0.06; sun.shadow.radius = lite ? 1.4 : 2.2;
  scene.add(sun); const redraw = keepShadows(renderer, sun), still = o => { o.layers.enable(STILL); return o; };

  /* ---------- materials ---------- */
  const big = lite ? 1024 : 2048, small = lite ? 512 : 1024;
  const P = lite ? 0 : 1; // parallax on computers only
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const surf = (name, size, w) => { const { tile, ...maps } = bake(renderer, name, size); return weather(renderer, std({ ...maps, roughness: 1, metalness: 1 }), w); };
  const mats = {
    plaster: surf('plaster', big), stone: surf('ashlar', big, { deep: P * 0.03 }), cobble: surf('cobble', big, { deep: P * 0.05 }), tiles: surf('tiles', big, { streak: 0.4, deep: P * 0.05 }),
    planks: surf('planks', small, { moss: 0.4 }), louver: surf('louver', small, { moss: 0 }), plain: weather(renderer, std({ roughness: 0.82 }), { moss: 0.5 }),
    iron: weather(renderer, std({ roughness: 0.5, metalness: 0.8 }), { moss: 0 }),
  };
  mats.decal = weather(renderer, std({ map: art.decals, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 }), { moss: 0.3 });
  const batch = { plaster: [], stone: [], tiles: [], plain: [], planks: [], iron: [], decal: [] }, filled = {}, meshes = {};
  // Everything fixed to a wall section is listed under its key, so it can vanish when the section breaks: runs of merged vertices, and single instances.
  const bits = new Map(), key = (o, k, j) => `${o.id}/${k}/${j}`, of = c => { let b = bits.get(c); if (!b) bits.set(c, b = { runs: [], inst: [] }); return b; };
  const put = (m, g, color, mat4, shade, cell) => {
    paint(g, color, shade); if (mat4) g.applyMatrix4(mat4); const q = flat(g), n = q.attributes.position.count, at0 = filled[m] || 0; batch[m].push(q); filled[m] = at0 + n;
    if (cell) of(cell).runs.push([m, at0, n]); if (g.cells) for (const [c, a, b] of g.cells) of(c).runs.push([m, at0 + a, b]);
  };
  const add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; scene.add(still(o)); return o; };
  const inst = (g, m, list, cast = true) => { // list of [matrix, colour?, wall section?]
    // Heavy lots are split like a cake around the plaza, so that slices out of view are skipped.
    if (!g.index) g = mergeVertices(g); // shared corners are worked out once
    const n = g.index.count / 3 * list.length > 9000 && list.length > 11 ? 10 : 1, slices = Array.from({ length: n }, () => []);
    for (const q of list) slices[floor((Math.atan2(q[0].elements[14], q[0].elements[12]) / (PI * 2) + 1) * n) % n].push(q);
    for (const L of slices) if (L.length) {
      const o = new THREE.InstancedMesh(g, m, L.length);
      L.forEach(([x, c], i) => { o.setMatrixAt(i, x); if (c !== undefined) o.setColorAt(i, col.set(c)); });
      L.forEach(([x, , c], i) => { if (c) of(c).inst.push([o, i, x]); });
      o.computeBoundingSphere(); o.castShadow = cast; o.receiveShadow = true; scene.add(still(o));
    }
  };

  /* ---------- houses ---------- */
  const TINT = [0xe3b880, 0xc98a6c, 0xecd2b0, 0xf2e8d4, 0xd6a672, 0xdcb3a2, 0xe9d5a4, 0xb9745c];
  const SHUT = [0x3f6f5c, 0x4c7f95, 0x6b4a38, 0x8a9f7a, 0x96503f, 0x3d5d78];
  const frames = [], glass = [], shutters = [], boxes = [], doors = [], leaves = [], chims = [], eaves = [], rafters = [], barrels = [], pots = [], lamps = [];
  const leaf = (m, x, y, z, s, c, cell) => leaves.push([m.clone().multiply(new M4().compose(new V3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), new V3(s, s, s))), c, cell]);
  const wallAO = h => (x, y) => { const t = y / h + 0.5; return t < 0.02 ? 0.7 : t > 0.98 ? 0.85 : 1; };
  const signs = [], SIGNS = ['sign-pane', 'sign-caffe', 'sign-vino', 'sign-pesce']; let murals = 0;
  const DEEP = 0.24; // how far windows and doors sit back in the wall
  // One side of a house as loose rectangles, with real openings cut in it.
  // `cell(i, f)` names each section; the vertices it owns are noted on the geometry.
  function wallSide(hw, hd, h, holes, n, floors, cell) {
    const P = [], N = [], U = [], du = R() * 4, cells = []; let from = 0; const own = (i, f) => { const n = P.length / 3; if (cell) cells.push([cell(i, f), from, n - from]); from = n; };
    const quad = (a, b, c, d, nx, ny, nz) => { for (const [x, y, z] of [a, b, c, a, c, d]) { P.push(x, y, z); N.push(nx, ny, nz); U.push((x + z * abs(nx) + du) / 4, (y + z * abs(ny)) / 4); } };
    const face = (x0, x1, y0, y1) => x1 - x0 > 1e-3 && y1 - y0 > 1e-3 && quad([x0, y0, hd], [x1, y0, hd], [x1, y1, hd], [x0, y1, hd], 0, 0, 1);
    if (!holes) face(-hw, hw, 0, h);
    else for (let i = 0; i < n; i++) for (let f = 0; f < floors; f++) {
      const u0 = -hw + hw * 2 / n * i, u1 = u0 + hw * 2 / n, v0 = f * FLOOR, v1 = v0 + FLOOR, o = holes[i * floors + f];
      if (f === floors - 1) { face(u0, u1, v1, h); from = P.length / 3; } // the strip under the eaves always stays
      if (!o) { face(u0, u1, v0, v1); own(i, f); continue; }
      const [a, b, c, d] = o, z = hd - DEEP;
      face(u0, a, v0, v1); face(b, u1, v0, v1); face(a, b, v0, c); face(a, b, d, v1);
      quad([a, c, hd], [a, d, hd], [a, d, z], [a, c, z], 1, 0, 0); quad([b, c, z], [b, d, z], [b, d, hd], [b, c, hd], -1, 0, 0);
      quad([a, d, hd], [b, d, hd], [b, d, z], [a, d, z], 0, -1, 0); quad([a, c, z], [b, c, z], [b, c, hd], [a, c, hd], 0, 1, 0); own(i, f);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.cells = cells; return g;
  }
  const CLAY = [0xb98a6c, 0xa97658, 0xc49a78, 0x9b6b52, 0xb5916f];
  const roofSlab = (o, side, M) => {
    const ov = 0.5, k = o.rh / o.hd, z = o.hd + ov, L = hypot(z, z * k), g = meterUV(boxG(o.hw * 2 + 0.36, 0.16, L), 2.4);
    const m = M.clone().multiply(new M4().makeRotationY(side ? PI : 0)).multiply(new M4().makeTranslation(0, o.h + o.rh - z * k / 2, z / 2))
      .multiply(new M4().makeRotationX(Math.atan(k))).multiply(new M4().makeTranslation(0, -0.06, 0));
    put('tiles', g, 0xffffff, m);
    const lie = new M4().makeRotationX(PI / 2);
    for (let x = Math.ceil(-(o.hw + 0.1) / 0.24) * 0.24 + 0.12; x < o.hw + 0.12; x += lite ? 0.48 : 0.24) eaves.push([m.clone().multiply(at(x, 0.05, L / 2 - 0.12)).multiply(lie), CLAY[floor(R() * 5)]]);
    for (let x = -o.hw + 0.3; x < o.hw; x += 0.72) rafters.push([m.clone().multiply(at(x, -0.14, L / 2 - 0.42))]);
    if (!side) for (let x = -o.hw; x < o.hw + 0.1; x += 0.37) eaves.push([M.clone().multiply(at(x, o.h + o.rh + 0.03, 0)).multiply(new M4().makeRotationZ(PI / 2 + 0.06)).multiply(new M4().makeRotationY(PI / 2)).multiply(new M4().makeScale(1.55, 1, 1.4)), CLAY[floor(R() * 5)]]);
  };

  const houses = [];
  for (const o of town.solids) {
    const M = at(o.x, 0, o.z, o.ry);
    if (o.kind === 'house') {
      const tint = TINT[o.tint], floors = o.floors; houses.push({ o, M, tint, openings: [], room: null });
      const ends = [o.first && PI / 2, o.last && -PI / 2].filter(x => x !== false);
      put('plain', boxG(o.hw * 2 + 0.16, 0.16, o.hd * 2 + 0.16), 0xe2d3b4, M.clone().multiply(at(0, 3.32, 0)));
      put('plain', boxG(o.hw * 2 + 0.24, 0.16, o.hd * 2 + 0.24), 0xe8dabc, M.clone().multiply(at(0, o.h - 0.32, 0)));
      put('plain', boxG(o.hw * 2 + 0.44, 0.16, o.hd * 2 + 0.44), 0xeee1c6, M.clone().multiply(at(0, o.h - 0.16, 0)));
      if (o.rh) {
        roofSlab(o, 0, M); roofSlab(o, 1, M);
        const g = new THREE.BufferGeometry(), a = o.hw - 0.01, t = o.h + o.rh - 0.12;
        g.setAttribute('position', new THREE.Float32BufferAttribute([a, o.h, o.hd, a, o.h, -o.hd, a, t, 0, -a, o.h, -o.hd, -a, o.h, o.hd, -a, t, 0], 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2.7, 0, 1.35, 0.6, 0, 0, 2.7, 0, 1.35, 0.6], 2)); g.computeVertexNormals();
        put('plaster', g, tint, M);
      } else {
        put('stone', meterUV(boxG(o.hw * 2, 0.1, o.hd * 2), 4), 0xd8b698, M.clone().multiply(at(0, o.h - 0.03, 0)));
        for (const [w, d, x, z] of [[o.hw * 2, 0.3, 0, o.hd - 0.15], [o.hw * 2, 0.3, 0, 0.15 - o.hd], [0.3, o.hd * 2, o.hw - 0.15, 0], [0.3, o.hd * 2, 0.15 - o.hw, 0]])
          put('tiles', meterUV(boxG(w + 0.2, 0.24, d + 0.2), 2.4), 0xffffff, M.clone().multiply(at(x, o.h + 0.1, z)));
      }
      chims.push([M.clone().multiply(at((R() - 0.5) * o.hw, o.h + o.rh * 0.6 + 0.55, o.hd * 0.45))]);
      const sc = SHUT[floor(o.v * 6)];
      for (const [side, { hw, hd, ry }] of o.sides.entries()) {
        const F = M.clone().multiply(new M4().makeRotationY(ry)), shade = (x, y) => y < 0.05 ? 0.75 : y > o.h - 0.4 ? 0.85 : 1;
        if (abs(ry) === PI / 2 && !ends.includes(ry)) { put('plaster', wallSide(hw, hd, o.h), tint, F, shade); continue; }
        const n = max(1, floor(hw * 2 / 2.75)), step = hw * 2 / n, ivy = R() < 0.24, holes = [], mural = abs(ry) === PI / 2 && o.v < 0.55;
        const cell = (i, f) => key(o, side, i * floors + f), cellAt = (x, y) => cell(min(n - 1, max(0, floor((x + hw) / step))), min(floors - 1, max(0, floor(y / FLOOR)))); houses[o.id].openings[side] = holes;
        if (mural) { // painted in pieces, one per section
          const name = murals++ % 2 ? 'mural-wave' : 'mural-kestrel', w = 4.3, y0 = 5.9 - 2.15, y1 = 5.9 + 2.15;
          for (let i = 0; i < n; i++) for (let f = 0; f < floors; f++) { const a = max(-w, -hw + i * step), b = min(w, -hw + (i + 1) * step), c = max(y0, f * FLOOR), d = min(y1, (f + 1) * FLOOR); if (b - a > 0.01 && d - c > 0.01) put('decal', decal(name, 8.6, [(a + w) / 8.6, (b + w) / 8.6, (c - y0) / 4.3, (d - y0) / 4.3]), 0xffffff, F.clone().multiply(at(0, 5.9, hd + 0.02)), undefined, cell(i, f)); }
        }
        for (let i = 0; i < n; i++) {
          if (mural) { for (let f = 0; f < floors; f++) holes[i * floors + f] = null; continue; }
          const x = -hw + step * (i + 0.5), win = y => [x - 0.56, x + 0.56, y - 0.92, y + 0.92];
          if ((i + floor(o.v * 9)) % 2) {
            holes[i * floors] = [x - 0.7, x + 0.7, 0, 2.5]; const C = cell(i, 0); doors.push([F.clone().multiply(at(x, 0, hd)), SHUT[floor(R() * 6)], C]);
            if (R() < 0.5) lamps.push([F.clone().multiply(at(x + 1.12, 2.7, hd)), undefined, C]);
            if (o.ring < 2 && R() < 0.75) { const m = F.clone().multiply(at(x - 1.12, 3.05, hd + 0.62, PI / 2)); signs.push([m, undefined, C]); for (const q of [0, PI]) put('decal', decal(SIGNS[signs.length % 4], 0.92), 0xffffff, m.clone().multiply(new M4().makeRotationY(q)).multiply(at(0, 0, 0.032)), undefined, C); }
            const beside = R() < 0.5 ? -1.25 : 1.25;
            if (R() < 0.3) barrels.push([F.clone().multiply(at(x + beside, 0, hd + 0.42, R() * 6)), undefined, C]);
            else if (R() < 0.5) { const m = F.clone().multiply(at(x + beside, 0, hd + 0.38)); pots.push([m, undefined, C]); for (let k = 0; k < 16; k++) leaf(m, (R() - 0.5) * 0.5, 0.62 + R() * 0.55, (R() - 0.5) * 0.5, 0.36, [0x4d7a35, 0x6b8f45, 0x3f6b2c, 0xd9547a][k % 4], C); }
          } else { holes[i * floors] = win(2); const m = [F.clone().multiply(at(x, 2, hd)), undefined, cell(i, 0)]; frames.push(m); glass.push(m); }
          for (let f = 1; f < floors; f++) {
            if (R() < 0.07) continue;
            const y = f * 3.2 + 2.05, m = F.clone().multiply(at(x, y, hd)), C = cell(i, f);
            holes[i * floors + f] = win(y); frames.push([m, undefined, C]); glass.push([m, undefined, C]);
            if (R() < 0.86) shutters.push([m, sc, C]);
            if (R() < 0.3) { boxes.push([m, undefined, C]); for (let k = 0; k < 12; k++) leaf(m, (R() - 0.5) * 1.3, -0.7 + R() * 0.36, 0.25 + R() * 0.24, 0.24, k % 3 ? (o.v < 0.5 ? 0xd23a2e : 0xe06a9c) : 0x4d7a35, C); }
          }
        }
        put('plaster', wallSide(hw, hd, o.h, holes, n, floors, cell), tint, F, shade);
        // plinth, cut around the doors
        for (let i = 0; i < n; i++) { const x = -hw + step * (i + 0.5), door = holes[i * floors]?.[2] === 0; for (const [a, b] of door ? [[x - step / 2, x - 0.86], [x + 0.86, x + step / 2]] : [[x - step / 2, x + step / 2]]) put('stone', meterUV(boxG(b - a, 0.8, 0.12), 4), 0xe4d8c4, F.clone().multiply(at((a + b) / 2, 0.4, hd + 0.02)), undefined, cell(i, 0)); }
        if (abs(ry) === PI / 2) for (const c of [-1, 1]) for (let y = 0.8, k = 0; y < o.h - 0.8; y += 0.46, k++) { // corner stones
          const w = k % 2 ? 0.62 : 0.38, d = k % 2 ? 0.38 : 0.62;
          put('stone', meterUV(boxG(w, 0.43, d).translate(c * (hw + 0.045 - w / 2), y + 0.23, hd + 0.045 - d / 2), 4), [0xeadfca, 0xdccfb6, 0xf3ead8][k % 3], F);
        }
        if (ivy) { // bougainvillea climbing one corner
          const sx = R() < 0.5 ? -1 : 1, pink = R() < 0.65;
          for (let k = 0; k < (lite ? 110 : 300); k++) {
            const y = R() ** 0.8 * min(o.h, 11), w = 0.5 + 1.7 * sin(y * 0.55 + 1) ** 2;
            const x = sx * (hw - 0.3) - sx * R() * w;
            leaf(F, x, y, hd + 0.05 + R() * 0.3, lite ? 0.62 : 0.42, pink && R() < 0.7 ? [0xb0246a, 0xc93a80, 0x8f1f5c][k % 3] : [0x3f6b2c, 0x587f35][k % 2], cellAt(x, y));
          }
        }
        if (o.ring === 0 && ry === PI) { // awnings over the plaza
          const c = [0xb8473a, 0x3a7f6e, 0xcb9a3c][o.tint % 3], w = hw * 1.5;
          for (let s = 0; s < 10; s++) {
            const m = F.clone().multiply(at(-w / 2 + w / 10 * (s + 0.5), 3.05, hd + 0.75)).multiply(new M4().makeRotationX(0.38)), k = s % 2 ? 0xefe4cc : c, C = cellAt(-w / 2 + w / 10 * (s + 0.5), 0);
            put('plain', boxG(w / 10, 0.04, 1.7), k, m, undefined, C); put('plain', boxG(w / 10 * 0.96, 0.24, 0.03), k, m.clone().multiply(at(0, -0.12, 0.85)), undefined, C);
          }
        }
      }
    } else if (o.kind === 'tower') {
      const b = o.h - 6.2;
      put('stone', meterUV(boxG(o.hw * 2, b, o.hd * 2, 6), 4), 0xeadfcd, M.clone().multiply(at(0, b / 2, 0)), wallAO(b));
      for (const [y, w, t] of [[0.6, 0.6, 1.2], [9, 0.4, 0.4], [18, 0.4, 0.4], [b, 0.5, 0.35], [b + 0.3, 0.9, 0.3], [o.h - 0.55, 0.4, 0.3], [o.h - 0.2, 0.9, 0.4]]) put('stone', meterUV(boxG(o.hw * 2 + w, t, o.hd * 2 + w), 4), 0xf2e8d6, M.clone().multiply(at(0, y, 0)));
      const g = new THREE.ConeGeometry((o.hw + 0.5) * Math.SQRT2, o.rh * 1.13, 4, 1).rotateY(PI / 4), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 13, uv.getY(i) * -2.4);
      put('tiles', g, 0xffffff, M.clone().multiply(at(0, o.h + o.rh / 2 - 0.2, 0)));
      put('iron', new THREE.SphereGeometry(0.28, 14, 10), 0xb58f4a, M.clone().multiply(at(0, o.h + o.rh + 0.35, 0))); put('iron', boxG(0.07, 1.5, 0.07), 0x3a3632, M.clone().multiply(at(0, o.h + o.rh + 1, 0)));
      put('iron', new THREE.LatheGeometry([[0.05, 1.5], [0.5, 1.35], [0.62, 0.7], [0.95, 0], [0.86, 0]].map(p => new THREE.Vector2(...p)).reverse(), 24), 0x9a7437, M.clone().multiply(at(0, b + 2.2, 0)));
      put('planks', meterUV(boxG(o.hw * 2 - 1, 0.3, 0.3), 2), 0x8a6848, M.clone().multiply(at(0, b + 4, 0)));
      const side = new THREE.Shape([[-o.hw, 0], [o.hw, 0], [o.hw, 5.4], [-o.hw, 5.4]].map(p => new THREE.Vector2(...p)));
      for (const x of [-1.5, 1.5]) side.holes.push(archPath(1.9, 4.4, x, 0.35));
      for (let q = 0; q < 4; q++) {
        const F = M.clone().multiply(new M4().makeRotationY(q * PI / 2));
        put('decal', decal('clock-dial', 3.4), 0xffffff, F.clone().multiply(at(0, o.h - 8.6, o.hd + 0.05)));
        put('stone', new THREE.TorusGeometry(1.95, 0.24, 8, 48), 0xe8d9b4, F.clone().multiply(at(0, o.h - 8.6, o.hd))); put('iron', new THREE.TorusGeometry(1.7, 0.07, 8, 48), 0xa8843f, F.clone().multiply(at(0, o.h - 8.6, o.hd + 0.08)));
        put('stone', meterUV(new THREE.ExtrudeGeometry(side, { depth: 0.6, bevelEnabled: false, curveSegments: 12 }), 4), 0xeadfcd, F.clone().multiply(at(0, b + 0.4, o.hd - 0.6)));
        for (const y of [5, 13]) { put('plain', arch(0.8, 1.9), 0x15110f, F.clone().multiply(at(0, y, o.hd + 0.03))); put('stone', meterUV(archRing(1.3, 2.4, 0.8, 1.9, 0.22), 4), 0xf2e8d6, F.clone().multiply(at(0, y - 0.05, o.hd))); }
      }
    } else if (o.kind === 'planter' || o.kind === 'wall') {
      put('stone', meterUV(boxG(o.hw * 2, o.h, o.hd * 2), 4), 0xe6d8bd, M.clone().multiply(at(0, o.h / 2, 0)));
      put('stone', meterUV(boxG(o.hw * 2 + 0.16, 0.16, o.hd * 2 + 0.16), 4), 0xf5ead2, M.clone().multiply(at(0, o.h, 0)));
      if (o.kind === 'planter') { // olive tree
        const big = o.hw > 2, h = big ? 5.4 : 3.2, count = (big ? 420 : 150) * (lite ? 0.5 : 1);
        put('plain', new THREE.CylinderGeometry(0.1, 0.2, h, 7), 0x6b5540, M.clone().multiply(at(0, o.h + h / 2, 0)));
        for (let k = 0; k < count; k++) {
          const a = R() * 6.28, b = Math.acos(2 * R() - 1), r = (big ? 2.5 : 1.35) * (0.55 + 0.45 * R());
          leaf(M, cos(a) * sin(b) * r, o.h + h + cos(b) * r * 0.8, sin(a) * sin(b) * r, (big ? 0.6 : 0.46) * (lite ? 1.4 : 1), [0x5f7a45, 0x7c9458, 0x48622f, 0x8fa56c][k % 4]);
        }
      }
    }
  }

  // Washing lines across the streets.
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.35, r = [36.6, 54.5][i % 2], M = at(cos(a) * r, 6.4 + (i % 3), sin(a) * r, -a);
    put('plain', boxG(6.4, 0.03, 0.03), 0xeeeeee, M);
    for (let k = 0; k < 5; k++) { const h = 0.8 + R() * 0.7; put('plain', boxG(0.7 + R() * 0.4, h, 0.03), [0xffffff, 0xd8e4ea, 0xe7b7a0, 0x86a9b8, 0xf2dc9a][floor(R() * 5)], M.clone().multiply(at(-2.4 + k * 1.2, -h / 2, 0))); }
  }

  const frameG = parts([
    [boxG(0.17, 2.0, 0.12), 0xe9dec6, -0.645, 0, 0.03], [boxG(0.17, 2.0, 0.12), 0xe9dec6, 0.645, 0, 0.03], [boxG(1.62, 0.2, 0.16), 0xefe5cf, 0, 1.02, 0.04], [boxG(1.74, 0.07, 0.24), 0xefe5cf, 0, 1.15, 0.06],
    [boxG(1.66, 0.13, 0.36), 0xe2d5b9, 0, -0.98, 0.06], [boxG(0.13, 0.16, 0.16), 0xd8caad, -0.6, -1.12, 0.06], [boxG(0.13, 0.16, 0.16), 0xd8caad, 0.6, -1.12, 0.06],
    ...[-0.52, 0.52].map(x => [boxG(0.07, 1.84, 0.07), 0xf1ece0, x, 0, -0.17]), ...[-0.88, 0.88].map(y => [boxG(1.1, 0.08, 0.07), 0xf1ece0, 0, y, -0.17]), [boxG(0.08, 1.84, 0.08), 0xf1ece0, 0, 0, -0.165],
    ...[-0.28, 0.3].map(y => [boxG(1.1, 0.035, 0.05), 0xf1ece0, 0, y, -0.17]),
  ]);
  const pair = (g, tile) => merge([-1, 1].map(s => paint(meterUV(g(), tile).translate(s * 0.29, 0, 0).rotateY(s * -0.12).translate(s * 0.74, 0, 0.09), 0xffffff)));
  inst(frameG, mats.plain, frames, !lite);
  const pane = new THREE.MeshPhysicalMaterial({ color: 0x141c22, roughness: 0.06, metalness: 0, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, side: THREE.DoubleSide });
  inst(new THREE.PlaneGeometry(1.12, 1.84).translate(0, 0, -0.2), pane, glass, false);
  inst(pair(() => boxG(0.5, 1.74, 0.05), 1.82), mats.louver, shutters, !lite);
  inst(parts([-1, 1].flatMap(s => [...[-0.9, 0.9].map(y => [boxG(0.58, 0.07, 0.075).rotateY(s * -0.12), 0xffffff, s * 1.03, y, 0.12]), ...[0.02, 0.56].map(x => [boxG(0.06, 1.86, 0.075).rotateY(s * -0.12), 0xffffff, s * (0.75 + x), 0, 0.09 + x * 0.12])])), mats.plain, shutters, !lite);
  inst(paint(meterUV(boxG(1.4, 2.5, 0.08).translate(0, 1.25, -0.2), 2), 0xffffff), mats.planks, doors, false);
  inst(paint(meterUV(merge([boxG(0.24, 2.6, 0.2).translate(-0.82, 1.3, 0.03), boxG(0.24, 2.6, 0.2).translate(0.82, 1.3, 0.03), boxG(1.96, 0.3, 0.26).translate(0, 2.68, 0.05), boxG(2.1, 0.09, 0.36).translate(0, 2.87, 0.09), boxG(1.9, 0.14, 0.5).translate(0, 0.05, 0.12)]), 4), 0xeee2cb), mats.stone, doors.map(d => [d[0], undefined, d[2]]), !lite);
  inst(parts([[boxG(1.36, 0.1, 0.05), 0x2c2825, 0, 0.5, -0.14], [boxG(1.36, 0.1, 0.05), 0x2c2825, 0, 2, -0.14], [new THREE.TorusGeometry(0.09, 0.018, 6, 16), 0x8d7340, 0.42, 1.12, -0.12]]), mats.iron, doors.map(d => [d[0], undefined, d[2]]), false);
  inst(parts([[boxG(1.35, 0.26, 0.3), 0xa8663f, 0, -0.8, 0.3], [boxG(1.41, 0.05, 0.36), 0xb87649, 0, -0.68, 0.3]]), mats.plain, boxes, false);
  inst(paint(meterUV(merge([boxG(0.8, 1.7, 0.8), boxG(1, 0.16, 1).translate(0, 0.85, 0), boxG(0.92, 0.1, 0.92).translate(0, 0.7, 0)]), 4), 0xe8c8a8), mats.stone, chims);
  inst(parts([[boxG(0.5, 0.35, 0.5), 0x2a211d, 0, 1.08], [boxG(0.84, 0.07, 0.84), 0xa96a4a, 0, 1.28]]), mats.plain, chims);
  const clay = weather(renderer, std({ roughness: 0.84, side: THREE.DoubleSide }), { moss: 0.5 });
  inst(paint(new THREE.CylinderGeometry(0.098, 0.112, 0.44, 9, 1, true, -PI / 2, PI).rotateX(0), 0xffffff), clay, eaves, !lite);
  inst(paint(boxG(0.09, 0.13, 0.78), 0x6d5038), mats.plain, rafters, false);
  const stave = new THREE.LatheGeometry([[0.001, 0], [0.24, 0], [0.31, 0.3], [0.33, 0.48], [0.31, 0.66], [0.24, 0.96], [0.22, 0.96], [0.21, 0.9], [0.001, 0.9]].map(p => new THREE.Vector2(...p)), 20), su = stave.attributes.uv;
  for (let i = 0; i < su.count; i++) su.setXY(i, su.getX(i) * 2, su.getY(i) * 0.5);
  inst(paint(stave, 0xb98a5c), mats.planks, barrels);
  inst(parts([0.14, 0.32, 0.64, 0.82].map((y, i) => [new THREE.CylinderGeometry(i % 3 ? 0.327 : 0.29, i % 3 ? 0.327 : 0.29, 0.05, 20, 1, true), 0x4a4440, 0, y])), mats.iron, barrels, false);
  inst(paint(new THREE.LatheGeometry([[0.001, 0], [0.19, 0], [0.3, 0.42], [0.35, 0.44], [0.35, 0.54], [0.29, 0.54], [0.27, 0.46], [0.001, 0.46]].map(p => new THREE.Vector2(...p)), 20), 0xbe7a54), mats.plain, pots);
  inst(parts([[boxG(0.05, 0.05, 0.5), 0x24211f, 0, 0.3, 0.25], [boxG(0.05, 0.4, 0.05), 0x24211f, 0, 0.15, 0.03], [new THREE.ConeGeometry(0.19, 0.14, 6), 0x24211f, 0, 0.2, 0.45], [new THREE.CylinderGeometry(0.13, 0.09, 0.3, 6), 0xffe2ac, 0, -0.02, 0.45], [new THREE.CylinderGeometry(0.1, 0.1, 0.04, 6), 0x24211f, 0, -0.19, 0.45]]), mats.iron, lamps);
  inst(parts([[new THREE.CylinderGeometry(0.44, 0.44, 0.05, 32).rotateX(PI / 2), 0x5b452f], [boxG(1.2, 0.05, 0.05), 0x24211f, 0.05, 0.62], [boxG(0.05, 0.36, 0.06), 0x24211f, 0.6, 0.5], [boxG(0.02, 0.2, 0.02), 0x24211f, 0.25, 0.5], [boxG(0.02, 0.2, 0.02), 0x24211f, -0.25, 0.5]]), mats.iron, signs);
  const leafMat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, roughness: 0.62, alphaTest: 0.45, alphaToCoverage: true,
    map: canvasTex(128, 128, c => {
      for (const [x, y, a, k] of [[36, 40, 0.6, 0.72], [92, 42, -0.6, 0.86], [64, 92, 1.5, 0.8], [40, 84, 2.4, 1], [88, 80, 0.9, 0.94], [64, 52, -1.5, 1]]) {
        c.save(); c.translate(x, y); c.rotate(a); const g = c.createLinearGradient(0, -13, 0, 13), v = q => `rgb(${q * 255 * k},${q * 255 * k},${q * 255 * k})`; g.addColorStop(0, v(1)); g.addColorStop(0.5, v(0.72)); g.addColorStop(0.52, v(0.95)); g.addColorStop(1, v(0.7));
        c.fillStyle = g; c.beginPath(); c.moveTo(-30, 0); c.quadraticCurveTo(-4, -20, 30, 0); c.quadraticCurveTo(-4, 20, -30, 0); c.fill(); c.restore();
      }
    }),
  });
  inst(new THREE.PlaneGeometry(0.66, 0.66), leafMat, leaves, !lite);

  /* ---------- plaza and streets ---------- */
  const disc = (r, m, y) => { const o = add(new THREE.CircleGeometry(r, 96).rotateX(-PI / 2), m, false); o.position.y = y; return o; };
  const street = new THREE.CircleGeometry(DAM_R + 1, 96).rotateX(-PI / 2), sp = street.attributes.position;
  for (let i = 0; i < sp.count; i++) street.attributes.uv.setXY(i, sp.getX(i) / 3, sp.getZ(i) / 3);
  add(paint(street, 0xf3e6d0), mats.cobble, false);
  const PS = lite ? 1024 : 2048;
  const pave = canvasTex(PS, PS, (c, w) => {
    const u = w / 2 / PLAZA_R, q = w / 2048; c.translate(w / 2, w / 2);
    for (let r = PLAZA_R, k = 0; r > 5.8; r -= 1.25, k++) {
      const n = max(18, Math.round(r * 5.2)), band = k % 4 === 1;
      for (let i = 0; i < n; i++) {
        const a = (i + (k % 2) / 2) * 2 * PI / n, t = hash(i, k), L = (band ? 40 : 66) + t * 12;
        c.beginPath(); c.arc(0, 0, r * u, a, a + 2 * PI / n); c.arc(0, 0, (r - 1.25) * u, a + 2 * PI / n, a, true); c.closePath();
        c.fillStyle = `hsl(${32 + t * 8} ${band ? 16 : 24}% ${L}%)`; c.fill(); c.strokeStyle = 'rgba(60,46,32,.55)'; c.lineWidth = 2.5 * q; c.stroke();
      }
    }
    c.fillStyle = '#ece2cd'; c.beginPath(); c.arc(0, 0, 6 * u, 0, 7); c.fill();
    c.strokeStyle = '#4c4238'; c.lineWidth = 7 * q; for (const r of [5.9, 4.9, 2.1]) { c.beginPath(); c.arc(0, 0, r * u, 0, 7); c.stroke(); }
    for (let i = 0; i < 16; i++) { // compass rose
      const L = (i % 2 ? 3.1 : i % 4 ? 3.8 : 4.7) * u, k = 0.42 * u; c.save(); c.rotate(i * PI / 8);
      c.fillStyle = '#5a4c3f'; c.beginPath(); c.moveTo(0, -L); c.lineTo(k, -1.9 * u); c.lineTo(0, -1.9 * u); c.fill();
      c.fillStyle = '#b9a684'; c.beginPath(); c.moveTo(0, -L); c.lineTo(-k, -1.9 * u); c.lineTo(0, -1.9 * u); c.fill(); c.restore();
    }
    c.fillStyle = '#4c4238'; c.font = `700 ${0.72 * u}px "Arial Narrow",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    [...'THE CISTERN · THE CISTERN · '].forEach((ch, i, s) => { c.save(); c.rotate(i * 2 * PI / s.length); c.fillText(ch, 0, -5.4 * u); c.restore(); });
    for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(50,38,26,${R() * 0.09})`; c.beginPath(); c.arc((R() - 0.5) * w, (R() - 0.5) * w, R() * 26 * q, 0, 7); c.fill(); }
  });
  pave.anisotropy = 16;
  const slabs = new THREE.MeshStandardMaterial({ map: pave, ...relief(renderer, pave, PS), roughness: 1, metalness: 1 }); weather(renderer, slabs, { moss: 0.35, deep: P * 0.02 });
  disc(PLAZA_R, slabs, 0.04);
  const hatch = parts([[new THREE.CylinderGeometry(1.9, 2, 0.12, 48), 0x565d60, 0, 0.09], [new THREE.CylinderGeometry(1.1, 1.1, 0.14, 48), 0x8b6a3c, 0, 0.1], [new THREE.TorusGeometry(1.5, 0.07, 6, 48).rotateX(PI / 2), 0xb08d55, 0, 0.17]]);
  add(hatch, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.38 }), false);
  const ring = new THREE.Mesh(new THREE.RingGeometry(NODE_R - 0.16, NODE_R + 0.08, 96).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false })); ring.position.y = 0.1;
  const fill = new THREE.Mesh(new THREE.CircleGeometry(NODE_R - 0.2, 64).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.16, depthWrite: false })); fill.position.y = 0.08;
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(NODE_R, NODE_R, 2.2, 96, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() } },
    vertexShader: 'varying float y;void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying float y;uniform vec3 c;void main(){gl_FragColor=vec4(c,.42*pow(1.-y,2.5));}',
  })); halo.position.y = 1.1;
  scene.add(ring, fill, halo);

  /* ---------- the dam ---------- */
  const around = 2 * PI * DAM_R;
  const wall = new THREE.CylinderGeometry(DAM_R, DAM_R, DAM_H, 180, 8, true).translate(0, DAM_H / 2, 0), wu = wall.attributes.uv;
  for (let i = 0; i < wu.count; i++) wu.setXY(i, wu.getX(i) * Math.round(around / 8), wu.getY(i) * DAM_H / 8);
  const inside = g => { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; const N = g.attributes.normal, P = g.attributes.position; for (let i = 0; i < N.count; i++) { const r = hypot(P.getX(i), P.getZ(i)); N.setXYZ(i, -P.getX(i) / r, 0, -P.getZ(i) / r); } return g; };
  add(paint(inside(wall), 0xf0e4cc, (x, y) => y < 1 ? 0.55 : y < 6 ? 0.82 : 1), mats.stone);
  const lathe = (pts, color) => put('stone', new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 180), color);
  const bandG = (r, y, h, d) => lathe([[r + d, y + h], [r - d, y + h], [r - d, y], [r + d, y]], 0xf1e3c4); // wound to face the town
  bandG(DAM_R, DAM_H - 0.7, 0.9, 0.7); bandG(DAM_R, DAM_H + 6.3, 0.7, 0.8); bandG(DAM_R, DAM_H + 12.4, 1, 1); bandG(DAM_R, 14, 0.6, 0.35);
  const back = new THREE.CylinderGeometry(DAM_R + 3.4, DAM_R + 3.4, 13, 120, 1, true).translate(0, DAM_H + 6.5, 0), bu = back.attributes.uv;
  for (let i = 0; i < bu.count; i++) bu.setXY(i, bu.getX(i) * 48, bu.getY(i) * 1.4);
  add(paint(inside(back), 0xa89a82), mats.stone);
  const n = 84, w = around / n, sh = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, 6.4], [-w / 2, 6.4]].map(p => new THREE.Vector2(...p)));
  const hole = new THREE.Path(); hole.moveTo(-w * 0.31, 0.7); hole.lineTo(w * 0.31, 0.7); hole.lineTo(w * 0.31, 3.4); hole.absarc(0, 3.4, w * 0.31, 0, PI, false); hole.lineTo(-w * 0.31, 0.7); sh.holes.push(hole);
  const archG = paint(meterUV(new THREE.ExtrudeGeometry(sh, { depth: 1.3, bevelEnabled: false, curveSegments: 12 }), 4), 0xf5e8cc);
  const tiers = [];
  for (let i = 0; i < n; i++) for (const y of [DAM_H, DAM_H + 6.5]) { const a = i * 2 * PI / n; tiers.push([at(cos(a) * DAM_R, y, sin(a) * DAM_R, PI / 2 - a)]); }
  inst(archG, mats.stone, tiers);
  const buttress = paint(meterUV(boxG(1.9, DAM_H, 1.5), 6), 0xf0e0c0), butts = [], gates = [];
  for (let i = 0; i < 30; i++) {
    const a = i * PI / 15, b = a + PI / 30;
    butts.push([at(cos(a) * (DAM_R - 0.05), DAM_H / 2, sin(a) * (DAM_R - 0.05), -a - PI / 2)]);
    gates.push([at(cos(b) * (DAM_R - 0.32), 14.6, sin(b) * (DAM_R - 0.32), -b - PI / 2)]);
  }
  inst(buttress, mats.stone, butts);
  // Crew colours above each spawn, painted murals low between the buttresses.
  for (let i = 0; i < 30; i++) {
    const b = i * PI / 15 + PI / 30, wet = FALLS.some(f => abs(Math.atan2(sin(b - f), cos(b - f))) < 0.12), M = (y, r = 0.16) => at(cos(b) * (DAM_R - r), y, sin(b) * (DAM_R - r), -b - PI / 2); if (wet) continue;
    const near = cos(b) > 0.9 ? 0 : cos(b) < -0.9 ? 1 : -1;
    if (near >= 0) put('decal', decal(near ? 'emblem-forge' : 'emblem-tide', 6), 0xffffff, M(33.4, 0.12)); else if (i % 3 === 0) put('decal', decal(i % 2 ? 'mural-wave' : 'mural-kestrel', 13), 0xffffff, M(7.2, 0.3));
  }
  // Deep arched bays: a stone ring standing proud of a dark, barred back wall.
  inst(paint(meterUV(archRing(8.4, 15, 6.2, 13, 1.1), 4), 0xf3e4c6), mats.stone, gates);
  inst(paint(meterUV(arch(6.4, 13.1).translate(0, 0, 0.12), 6), 0x6d6354), mats.stone, gates, false);
  inst(parts([...[-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4].map(x => [new THREE.CylinderGeometry(0.06, 0.06, 13 - x * x * 0.42, 6), 0x3a3632, x, (13 - x * x * 0.42) / 2, 0.42]), ...[2.5, 5.5, 8.5].map(y => [boxG(6.2, 0.14, 0.1), 0x3a3632, 0, y, 0.42])]), mats.iron, gates, false);

  /* ---------- water ---------- */
  const time = { value: 0 };
  const WATER = `float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}`;
  // Falling water: `k` picks the layer. Behind: a thin sheet. Middle: ropes. Front: fast broken spray.
  const sheet = k => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: time, k: { value: k } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform float t,k;${WATER}
      void main(){float s=sqrt(max(0.,1.-u.y)),v=s*(9.+k*3.)-t*(1.7+k*.55);vec2 p=vec2(u.x*(14.+k*9.)+k*31.,v);
        p.x+=(n(vec2(u.x*5.,v*.4))-.5)*1.6;
        float a=n(p*vec2(1.,.55))*.5+n(p*vec2(2.7,1.1))*.3+n(p*vec2(7.,2.3))*.2,edge=.12*n(vec2(3.+k,s*9.-t));
        float e=smoothstep(0.,.2,u.x+edge-.04)*smoothstep(1.,.8,u.x+edge),foam=smoothstep(.46-.1*s,.8,a)+smoothstep(.1,0.,u.y)*.5;
        vec3 c=mix(vec3(.24,.42,.47),vec3(1.15,1.2,1.22),clamp(foam,0.,1.));
        gl_FragColor=vec4(c,e*mix(.5*(1.-k*.3)*smoothstep(.2,.5,a),.95,clamp(foam,0.,1.))*(k>1.5?smoothstep(.42,.75,a)*.75:1.));}`,
  });
  const fallMat = sheet(1);
  for (const a of FALLS) [0, 1, 2].forEach(k => {
    const d = (5.2 + k * 0.5) / DAM_R, g = new THREE.CylinderGeometry(DAM_R - 0.95 - k * 0.12, DAM_R - 1.5 - k * 0.42, DAM_H + 0.5, 10, 1, true, PI / 2 - a - d / 2, d).translate(0, DAM_H / 2, 0);
    const m = new THREE.Mesh(g, k === 1 ? fallMat : sheet(k)); m.renderOrder = 2 + k; scene.add(m);
  });
  // Churning foam where each fall lands.
  for (const a of FALLS) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(5.4, 40).rotateX(-PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: time }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;uniform float t;${WATER}void main(){float r=length(u);vec2 p=vec2(atan(u.y,u.x)*3.,r*9.-t*2.6);float a=n(p)*.5+n(u*14.+t)*.5;gl_FragColor=vec4(vec3(1.05,1.1,1.12),smoothstep(1.,.2,r)*smoothstep(.2+.35*r,.75,a));}` }));
    m.position.set(cos(a) * (DAM_R - 2.6), 0.24, sin(a) * (DAM_R - 2.6)); m.renderOrder = 5; scene.add(m);
  }
  /* ---------- sunbeams through the arcade ---------- */
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: time },
    vertexShader: `attribute vec3 foot;attribute float wide;varying vec2 u;varying float s,d;const vec3 S=vec3(${SUN.toArray().map(x => x.toFixed(4))});
      void main(){u=uv;s=foot.x+foot.z;vec3 p=foot+S*(uv.y*92.);vec3 v=normalize(p-cameraPosition);p+=normalize(cross(S,v))*(uv.x-.5)*wide*(1.1-.35*uv.y);d=length(p-cameraPosition);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 u;varying float s,d;uniform float t;${WATER}
      void main(){float a=pow(sin(u.x*3.1416),1.6)*(.55+.45*n(vec2(u.x*7.+s,t*.12+s)))*smoothstep(0.,.18,u.y)*smoothstep(1.,.6,u.y);a*=.6+.4*n(vec2(u.x*3.,u.y*14.-t*.2+s));gl_FragColor=vec4(vec3(1.,.82,.56)*a*.085*smoothstep(4.,26.,d),1.);}`,
  });
  const strip = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1, 1, 10), foot = [], wide = [];
  for (let i = 0; i < 11; i++) { const a = R() * 6.28, d = 18 + R() * 44; foot.push(cos(a) * d - 8, 0, sin(a) * d - 5); wide.push(5 + R() * 8); }
  strip.index = base.index; strip.setAttribute('position', base.attributes.position); strip.setAttribute('uv', base.attributes.uv);
  strip.setAttribute('foot', new THREE.InstancedBufferAttribute(new Float32Array(foot), 3)); strip.setAttribute('wide', new THREE.InstancedBufferAttribute(new Float32Array(wide), 1));
  const beams = new THREE.Mesh(strip, beamMat); beams.frustumCulled = false; beams.renderOrder = 6; scene.add(beams);

  const ripple = bake(renderer, 'ripple', 512).normalMap; ripple.repeat.set(26, 26);
  const water = add(new THREE.RingGeometry(78.6, DAM_R, 128).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0x14525a, roughness: 0.05, metalness: 0.15, normalMap: ripple, normalScale: new THREE.Vector2(0.5, 0.5) }), false);
  water.position.y = 0.06;
  lathe([[78.7, 0], [78.7, 0.22], [78, 0.22], [78, 0]], 0xf1e3c4);

  for (const k in batch) meshes[k] = add(merge(batch[k]), mats[k]);

  /* ---------- stalls can be shot to pieces ---------- */
  const stalls = new Map();
  for (const o of town.solids) if (o.kind === 'stall') {
    const c = [0xd2452f, 0x2f8a73, 0xe0a12f, 0x3a6f9c][o.tint % 4], L = [];
    for (const x of [-1.4, 1.4]) for (const z of [-0.9, 0.9]) L.push([boxG(0.1, 2.4, 0.1), 0x7a5a3b, x, 1.2, z]);
    L.push([boxG(3, 0.12, 1.5), 0xa27a4e, 0, 0.95], [boxG(2.9, 0.8, 0.08), 0x8a6540, 0, 0.5, 0.7], [boxG(2.9, 0.8, 0.08), 0x8a6540, 0, 0.5, -0.7]);
    for (let s = 0; s < 8; s++) L.push([boxG(0.4, 0.06, 2.5).rotateX(0.12), s % 2 ? 0xf6ecd8 : c, -1.4 + s * 0.4, 2.45]);
    for (let k = 0; k < 26; k++) L.push([new THREE.IcosahedronGeometry(0.13, 1), [0xe2572b, 0xe8b62e, 0x6d9a35, 0xb92d3a][floor(k / 7)], -1.25 + (k % 13) * 0.21, 1.12, k < 13 ? 0.25 : -0.25]);
    const m = add(parts(L), mats.plain); m.position.set(o.x, 0, o.z); m.rotation.y = o.ry; stalls.set(o, m);
  }

  /* ---------- broken walls ---------- */
  const zero = new M4().makeScale(0, 0, 0), gone = [], RIMS = lite ? 60 : 110, HEAPS = lite ? 60 : 140; let rims = null, heaps, cracks, crackAt = 0; const cracked = new Map();
  const pool = (g, m, n, cast) => { const o = new THREE.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) o.setMatrixAt(i, zero); o.setColorAt(0, col.set(0xffffff)); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; o.visible = false; o.cap = n; o.count = o.next = 0; scene.add(still(o)); return o; }; // only copies in use are drawn
  const spawn = (o, m, c) => { const i = o.next; o.next = (i + 1) % o.cap; o.count = max(o.count, i + 1); o.visible = true; o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; if (c !== undefined) { o.setColorAt(i, col.set(c)); o.instanceColor.needsUpdate = true; } };
  function prepare() { // made once the models are in
    const P = art.house, skin = g => { g = g.clone(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return paint(meterUV(g, 4), 0xffffff); };
    rims = [0, 1, 2].map(i => [pool(P[`rim${i}_brick`].geometry, P.rim0_brick.material, RIMS, false), pool(skin(P[`rim${i}_out`].geometry), mats.plaster, RIMS, true), pool(skin(P[`rim${i}_in`].geometry), mats.plaster, RIMS, false)]);
    heaps = [0, 1].map(i => pool(P[`rubble${i}`].geometry, P.rim0_brick.material, HEAPS, !lite));
    const tex = canvasTex(256, 256, c => { // cracks that show a wall is about to go
      c.lineCap = 'round'; const arm = (x, y, a, w, n) => { for (let i = 0; i < n; i++) { const q = 8 + R() * 12; a += (R() - 0.5) * 0.9; c.lineWidth = w *= 0.9; c.strokeStyle = 'rgba(38,26,18,.85)'; c.beginPath(); c.moveTo(x, y); x += cos(a) * q; y += sin(a) * q; c.lineTo(x, y); c.stroke(); if (R() < 0.3 && w > 1) arm(x, y, a + (R() < 0.5 ? 1 : -1), w * 0.6, n >> 1); } };
      for (let i = 0; i < 9; i++) arm(128 + (R() - 0.5) * 30, 128 + (R() - 0.5) * 30, i * 0.7 + R() * 0.4, 5, 9);
    });
    cracks = pool(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 }), 80, false);
  }
  const face = (h, k) => h.M.clone().multiply(new M4().makeRotationY(h.o.sides[k].ry));
  function hide(c) {
    const b = bits.get(c); if (!b || b.off) return; b.off = true; gone.push(b);
    b.keep = b.runs.map(([m, a, n]) => { const p = meshes[m].geometry.attributes.position, was = p.array.slice(a * 3, (a + n) * 3); p.array.fill(0, a * 3, (a + n) * 3); p.addUpdateRange(a * 3, n * 3); p.needsUpdate = true; return was; });
    for (const [o, i] of b.inst) { o.setMatrixAt(i, zero); o.instanceMatrix.needsUpdate = true; }
  }
  // The rooms of a house are built the first time one of its walls goes: inner walls with their windows, floors and furniture.
  const DIM = 0.62, PAPER = [0xd9c7a4, 0xb9c4b4, 0xd8b7a0, 0xc3b8c6, 0xcfc9b8], HALLS = [['cupboard', 'table', 'chair', 'shelf', 'chair', 'crates', 'rug'], ['bed', 'cupboard', 'shelf', 'bed', 'chair', 'table', 'rug'], ['crates', 'shelf', 'crates', 'table', 'shelf', 'crates'], ['shelf', 'bed', 'table', 'cupboard', 'chair', 'chair', 'rug']];
  // Neighbours in a ring overlap towards the back. How far the one at each end reaches into this house, as a depth at the back wall.
  const lean = (o, e) => max(0, ...houses.flatMap(({ o: t }) => t === o ? [] : Array.from({ length: 42 }, (_, i) => { const p = onSide(t, 0, i % 2 ? t.hw : -t.hw, ((i >> 1) / 10 - 1) * t.hd), [x, z] = local(o, p.x, p.z); return x * e > 0 && abs(x) < o.hw && abs(z) < o.hd ? (o.hw - abs(x)) * 2 * o.hd / (o.hd - z) + 0.02 : 0; })));
  function furnish(h) {
    const { o, M } = h, walls = [], wood = [], plain = [], W = o.hw - WALL, D = o.hd - WALL, g = h.room = new THREE.Group(); h.inner = new Map(); h.stuff = [];
    const dim = (x, y) => DIM * (0.82 + 0.18 * min(1, ((y % FLOOR) + FLOOR) % FLOOR / 1.2)); let filled = 0;
    const slant = { 1: lean(o, 1), [-1]: lean(o, -1) }, end = (e, z) => W - max(0, slant[e] * (o.hd - z) / (2 * o.hd) - WALL), turn = e => -e * (PI / 2 - Math.atan(slant[e] / (2 * o.hd)));
    o.sides.forEach((q, k) => {
      const F = new M4().makeRotationY(q.ry), z = q.hd - WALL, a0 = WALL - q.hw;
      for (let i = 0; i < q.n; i++) for (let f = 0; f < o.floors; f++) {
        const u0 = max(a0, -q.hw + i * q.step), u1 = min(-a0, -q.hw + (i + 1) * q.step), v0 = f * FLOOR, v1 = v0 + FLOOR, w = q.street && h.openings[k]?.[i * o.floors + f], L = [];
        const quad = (a, b, c, d) => { if (b - a > 0.001 && d - c > 0.001) L.push(new THREE.PlaneGeometry(b - a, d - c).rotateY(PI).translate((a + b) / 2, (c + d) / 2, z)); };
        if (w) { const [a, b, c, d] = w; quad(u0, a, v0, v1); quad(b, u1, v0, v1); quad(a, b, v0, c); quad(a, b, d, v1); for (const x of [a, b]) L.push(new THREE.PlaneGeometry(0.1, d - c).rotateY(x === a ? PI / 2 : -PI / 2).translate(x, (c + d) / 2, z + 0.05)); } else quad(u0, u1, v0, v1);
        const G = merge(L); meterUV(G, 4); paint(G, PAPER[(o.id + f) % 5], dim); G.applyMatrix4(F); if (k > 1 && !q.street) { const e = k === 2 ? 1 : -1, a = G.attributes.position; for (let i = 0; i < a.count; i++) a.setX(i, e * end(e, a.getZ(i))); } walls.push(G); h.inner.set(k + '/' + (i * o.floors + f), [filled, G.attributes.position.count]); filled += G.attributes.position.count;
      }
    });
    for (let f = 0; f < o.floors; f++) {
      const y = f ? f * FLOOR + STEP + 0.01 : 0.03; wood.push(paint(meterUV(new THREE.PlaneGeometry(W * 2, D * 2).rotateX(-PI / 2), 2.2), 0xb98f66, () => DIM + 0.1).translate(0, y, 0));
      const top = (f + 1) * FLOOR - 0.1; plain.push(paint(new THREE.PlaneGeometry(W * 2, D * 2).rotateX(PI / 2), 0xd8ccb2, () => DIM * 0.8).translate(0, top, 0));
      for (let x = -W + 0.6; x < W; x += 1.15) wood.push(paint(meterUV(boxG(0.14, 0.16, D * 2), 2), 0x6d4c33, () => DIM).translate(x, top - 0.08, 0)); // beams
    }
    const mk = (L, m, cast) => { const q = new THREE.Mesh(merge(L), m); q.castShadow = cast; q.receiveShadow = true; g.add(still(q)); return q; };
    Object.assign(h, { end, turn, W, D }); h.paper = mk(walls, mats.plaster, false); mk(wood, mats.planks, true); mk(plain, mats.plain, false); g.applyMatrix4(M); scene.add(g);
  }
  // Furniture is one mesh per storey, made when that storey is first opened and drawn only from nearby.
  function furniture(h, f) {
    const { o, end, turn, W, D } = h, P = art.house, r = rng(o.id * 71 + f * 13 + 5), L = [], y = f ? f * FLOOR + STEP + 0.01 : 0.03, top = (f + 1) * FLOOR - 0.1;
    // furniture stands along the blind end walls, clear of the ways through
    const kit = HALLS[(o.id + f * 3 + floor(r() * 2)) % 4], stand = (n, x, z, ry) => { L.push(P[n].geometry.clone().applyMatrix4(at(x, n === 'lamp' ? top : n === 'painting' ? y + 1.7 : y, z, ry))); };
    kit.forEach((n, i) => { const s = i % 2 ? 1 : -1, z = D * [-0.62, 0.02, 0.6][i >> 1] + (r() - 0.5) * 0.4; if (n === 'rug') stand(n, (r() - 0.5) * W * 0.6, 0, r() * 0.4); else if (n === 'chair') stand(n, s * (end(s, z - 0.5) - 1.1), z, r() * 6); else stand(n, s * (end(s, z - 0.5) - (n === 'table' ? 0.6 : n === 'bed' ? 1.1 : n === 'crates' ? 0.75 : 0.27)), z, turn(s)); });
    stand('lamp', 0, 0, 0); for (const e of [1, -1]) if (!(e > 0 ? o.first : o.last)) stand('painting', e * (end(e, 0) - 0.02), 0, turn(e));
    const m = h.stuff[f] = new THREE.Mesh(mergeGeometries(L), art.dim ??= Object.assign(P.table.material.clone(), { color: new THREE.Color(0.8, 0.78, 0.76) })); m.receiveShadow = true; m.at = new V3(o.x, y, o.z); h.room.add(m);
  }
  const breakable = {
    // Without an eye (while loading) everything is drawn, in view or not.
    tend(eye) { for (const h of houses) if (h.room?.visible) { for (const m of h.stuff) if (m) m.visible = m.open && (!eye || m.at.distanceTo(eye) < (lite ? 16 : 30)); for (const m of h.room.children) m.frustumCulled = !!eye; } },
    prepare,
    crack({ s, k, j, p, n }) { const m = face(houses[s.id], k).setPosition(p.x + n.x * 0.03, p.y, p.z + n.z * 0.03); cracked.set(key(s, k, j), cracks.next); spawn(cracks, m); },
    breach({ s, k, j, i, f, p, n }) {
      const h = houses[s.id], c = key(s, k, j), q = s.sides[k]; if (!h.room) furnish(h); h.room.visible = true; if (!h.stuff[f]) furniture(h, f); h.stuff[f].open = true; hide(c); redraw();
      const run = h.inner.get(k + '/' + j), a = h.paper.geometry.attributes.position; (h.was ??= a.array.slice()); a.array.fill(0, run[0] * 3, (run[0] + run[1]) * 3); a.addUpdateRange(run[0] * 3, run[1] * 3); a.needsUpdate = true;
      const w = onSide(s, k, -q.hw + (i + 0.5) * q.step, q.hd), m = face(h, k).setPosition(w.x, f * FLOOR, w.z).multiply(new M4().makeScale(q.step / 3, 1, 1)), R3 = rims[(s.id + j) % 3];
      spawn(R3[0], m); spawn(R3[1], m, h.tint); spawn(R3[2], m, new THREE.Color(PAPER[(s.id + f) % 5]).multiplyScalar(DIM));
      const d = onSide(s, k, -q.hw + (i + 0.5) * q.step + sin(j * 7) * 0.4, q.hd + 0.35); spawn(heaps[j % 2], new M4().makeRotationY(s.ry + q.ry + (j % 3 - 1) * 0.3).setPosition(d.x, 0, d.z).multiply(new M4().makeScale(1.1, 0.8 + (j % 4) * 0.12, 1)));
      const at0 = cracked.get(c); if (at0 !== undefined) { cracks.setMatrixAt(at0, zero); cracks.instanceMatrix.needsUpdate = true; cracked.delete(c); }
    },
    restore() { // a new match starts with every wall whole
      redraw();
      for (const b of gone) { b.off = false; b.runs.forEach(([m, a, n], i) => { const p = meshes[m].geometry.attributes.position; p.array.set(b.keep[i], a * 3); p.addUpdateRange(a * 3, n * 3); p.needsUpdate = true; }); for (const [o, i, x] of b.inst) { o.setMatrixAt(i, x); o.instanceMatrix.needsUpdate = true; } }
      gone.length = 0; cracked.clear(); for (const h of houses) if (h.room) { h.room.visible = false; for (const m of h.stuff) if (m) m.open = false; if (h.was) { const a = h.paper.geometry.attributes.position; a.array.set(h.was); a.clearUpdateRanges(); a.needsUpdate = true; } }
      if (rims) for (const o of [...rims.flat(), ...heaps, cracks]) { o.count = o.next = 0; o.visible = false; }
    },
  };

  return { time, ripple, fallMat, falls: FALLS, stalls, node: { ring, fill, halo }, breakable, redraw, sharp(n) { sun.shadow.mapSize.setScalar(n); redraw(); } };
}

function arch(w, h) {
  const r = w / 2, s = new THREE.Shape(); s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, PI, false); s.lineTo(-r, 0);
  return new THREE.ShapeGeometry(s, 10);
}

function archPath(w, h, x = 0, y = 0, P = THREE.Path) {
  const r = w / 2, p = new P(); p.moveTo(x - r, y); p.lineTo(x + r, y); p.lineTo(x + r, y + h - r); p.absarc(x, y + h - r, r, 0, PI, false); p.lineTo(x - r, y); return p;
}
function archRing(w, h, iw, ih, depth) { const s = archPath(w, h, 0, 0, THREE.Shape); s.holes.push(archPath(iw, ih, 0, 0.001)); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 }); }

/* ---------- art drawn in Figma: decal sheet, sprite sheet ---------- */
const file = f => new URL('assets/' + f, import.meta.url).href;
const CELLS = { 'clock-dial': [0, 0, 512, 512], 'emblem-tide': [512, 0, 256, 256], 'emblem-forge': [768, 0, 256, 256], 'receiver-serial': [512, 256, 256, 128], hazard: [512, 384, 256, 128], reticle: [768, 256, 256, 256],
  'sign-pane': [0, 512, 256, 256], 'sign-caffe': [256, 512, 256, 256], 'sign-vino': [512, 512, 256, 256], 'sign-pesce': [768, 512, 256, 256], 'mural-wave': [0, 768, 512, 256], 'mural-kestrel': [512, 768, 512, 256] };
export const art = {};
export function loadArt(renderer, lite) {
  const get = (f, o) => { let t; const p = new Promise((ok, no) => { t = new THREE.TextureLoader().load(file(f), () => { renderer.initTexture(t); ok(); }, undefined, no); }); Object.assign(t, { anisotropy: 16, colorSpace: THREE.SRGBColorSpace }, o); return [t, p]; };
  const [decals, a] = get(`textures/decals-${lite ? 2 : 4}x.png`), [sprites, b] = get('vfx/sprites-2x.png');
  Object.assign(art, { decals, sprites, lite, people: {},
    badge: new THREE.MeshStandardMaterial({ map: decals, transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }),
    plume: new THREE.MeshBasicMaterial({ map: sprites, color: new THREE.Color(2.6, 1.7, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }) });
  // Modelled and painted in Blender: tools/gun.py, arms.py, pack.py, crew.py, house.py. Plain <img> textures: hosted pages may block fetch of blob URLs.
  const gltf = new GLTFLoader().register(p => { p.textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; }), seen = new Set();
  const small = t => { const i = t.image, k = 1024 / max(i.width, i.height); if (!lite || k >= 1) return; const c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; }; // phones keep a quarter of the pixels
  const model = f => gltf.loadAsync(file(`models/${f}.glb`)).then(g => { const parts = {}; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.userData.joints) parts.rig = o; if (!o.isMesh) return; parts[o.name] = o; const M = o.material; M.envMapIntensity = 1.15;
    for (const t of [M.map, M.normalMap, M.roughnessMap, M.emissiveMap]) if (t && !seen.has(t)) { seen.add(t); small(t); t.anisotropy = 4; renderer.initTexture(t); } }); return parts; });
  art.rifle = model('rifle').then(p => Object.values(p)[0]); art.arms = model('arms'); art.gear = model('gear').then(p => art.kit = p); const house = model('house').then(p => art.house = p);
  const people = Object.keys(LOOK).map(k => model(k).then(p => art.people[k] = p));
  return Promise.all([a, b, art.rifle.then(m => art.gun = m), art.arms, art.gear, house, ...people]);
}
const crop = (g, [x, y, w, h], size) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (x + u.getX(i) * w) / size, 1 - (y + (1 - u.getY(i)) * h) / size); return g; };
export const decal = (name, w, [a, b, c, d] = [0, 1, 0, 1]) => { // optionally only the part from a to b across and c to d up
  const h = w * CELLS[name][3] / CELLS[name][2], g = new THREE.PlaneGeometry(w * (b - a), h * (d - c)).translate(w * ((a + b) / 2 - 0.5), h * ((c + d) / 2 - 0.5), 0), u = g.attributes.uv;
  for (let i = 0; i < 4; i++) u.setXY(i, a + u.getX(i) * (b - a), c + u.getY(i) * (d - c)); return crop(g, CELLS[name], 1024);
};
export const sprite = (n, g) => crop(g, [n % 4, floor(n / 4), 1, 1], 4); // n-th picture of the 4 by 4 sprite sheet
const plumeG = () => merge([0, PI / 2].map(r => sprite(9, new THREE.PlaneGeometry(0.34, 0.95)).translate(0, -0.44, 0).rotateY(r)));

/* ---------- people and guns ---------- */
// `armour` paints the jetpack, `mark` is the class colour of its lamps, `bulk` its width.
const LOOK = {
  kestrel: { armour: 0xd9dbd6, mark: 0x2fe0d0, bulk: 0.94 }, anvil: { armour: 0x9c8a5e, mark: 0xffb02e, bulk: 1.26 },
  mender: { armour: 0xe6e2d4, mark: 0x4fd67c, bulk: 0.96 }, cipher: { armour: 0x3b3550, mark: 0xb07cff, bulk: 0.9 },
};
const SLEEVE = { kestrel: [0.8, 0.92, 1.15], anvil: [0.85, 0.88, 0.6], mender: [0.72, 0.9, 0.62], cipher: [0.72, 0.52, 0.95] }, SIGHT = 0.128;
// Far away an operator's outline takes the crew colour, so nobody gets lost against the stone: a shell turned inside out that grows with distance.
const inkMat = color => new THREE.ShaderMaterial({
  side: THREE.BackSide, uniforms: { c: { value: new THREE.Color(color) } },
  vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nvarying float f;void main(){\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>\nvec4 p=modelViewMatrix*vec4(transformed,1.);f=smoothstep(12.,30.,-p.z);p.xyz+=normalize(normalMatrix*objectNormal)*(-p.z*.00085*f-.004*(1.-f));p.xyz*=1.+.03/max(.1,-p.z);gl_Position=projectionMatrix*p;}',
  fragmentShader: 'uniform vec3 c;varying float f;void main(){gl_FragColor=vec4(c*(.35+.65*f),1.);}',
});
const RIM = [new THREE.Color(0.06, 0.62, 0.85), new THREE.Color(1.2, 0.26, 0.06)], HOT = [0x1fe0ff, 0xff5a1f];
let kits; // materials per crew
const kitOf = i => (kits ??= [0x18d8ff, 0xff4322].map(c => ({ line: inkMat(c) })))[i];

// A rival marked by Cipher's pulse, drawn over everything.
let ghost; const ghostMat = () => ghost ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.75, 2.4), transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, fog: false });
export const lumps = () => [art.house.chunk0, art.house.chunk1];
export function makeFigure(kind, team) {
  const { armour: A, mark: Q, bulk: b } = LOOK[kind], H = HOT[team], kit = kitOf(team), heavy = kind === 'anvil';
  const body = makeBody(kind, art.people[kind], kit[kind] ??= crew(art.people[kind][kind].material, RIM[team]), kit.line, art.lite), g = new THREE.Group(); body.heavy = heavy;
  const P = art.kit, shell = kit[kind + 'Shell'] ??= Object.assign(P.pack_shell.material.clone(), { color: new THREE.Color(A).multiplyScalar(1.25) }), glow = kit.glow ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(H).multiplyScalar(2.2) }), mark = kit[kind + 'Mark'] ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(Q).multiplyScalar(2.2) });
  const part = (to, n, m = P[n].material) => { const o = new THREE.Mesh(P[n].geometry, m); o.castShadow = o.receiveShadow = !n.endsWith('glow'); to.add(o); return o; };
  const pack = new THREE.Group(); part(pack, 'pack_body'); part(pack, 'pack_shell', shell); part(pack, 'pack_glow', glow); // jetpack, hung from the chest bone
  if (kind === 'kestrel') { part(pack, 'vanes', shell); part(pack, 'vanes_glow', glow); } else if (kind === 'cipher') { part(pack, 'masts'); part(pack, 'masts_glow', mark); } else if (kind === 'mender') { part(pack, 'canister'); part(pack, 'canister_glow', mark); }
  pack.scale.x = b; pack.position.set(0, 0.13, body.back - body.at.chest.z + 0.045); body.B.chest.add(pack);
  const badge = new THREE.Mesh(decal(team ? 'emblem-forge' : 'emblem-tide', 0.1), art.badge); badge.position.set(0, 0.045, 0.0735); pack.add(badge);
  body.gun = new THREE.Group();
  if (heavy) { part(body.gun, 'mini_body'); part(body.gun, 'mini_glow', mark); body.barrels = part(body.gun, 'mini_barrels'); body.barrels.geometry = art.spun ??= body.barrels.geometry.clone().translate(0, -0.018, 0); body.barrels.position.y = 0.018; }
  else part(body.gun, 'rifle_far', art.gun.material);
  body.gun.scale.setScalar(heavy ? 1.35 : 1.06);
  body.flames = [-1, 1].map(s => { const f = new THREE.Mesh(plumeG(), art.plume); f.position.set(s * 0.155, -0.26, 0.035); f.renderOrder = 4; pack.add(f); return f; });
  body.ghost = body.shape(ghostMat()); body.ghost.renderOrder = 8; body.ghost.visible = false; body.root.add(body.ghost);
  g.add(body.root, body.gun); return Object.assign(body, { g });
}

export function makeViewmodel() {
  const root = new THREE.Group(), gun = new THREE.Group(), left = new THREE.Group();
  const rifle = new THREE.Group(), big = new THREE.Group(), support = new THREE.Group(), bigSupport = new THREE.Group(), fore = new THREE.Group(), cloth = [], put = (to, m) => { m.receiveShadow = true; m.frustumCulled = false; to.add(m); };
  art.rifle.then(m => put(rifle, m.clone()));
  // One glove, posed three ways: on the grip, under the handguard and open for the grapple and walls. The forearm hangs from the wrist and turns on its own.
  art.arms.then(p => { for (const [n, m] of Object.entries(p)) { put(n.endsWith('_right') ? rifle : n.endsWith('_support') ? support : n.endsWith('_bigright') ? big : n.endsWith('_bigsupport') ? bigSupport : n === 'hand_open' ? left : fore, m); if (n.startsWith('sleeve')) cloth.push(m); } });
  let barrels; art.gear.then(P => { for (const n of ['mini_body', 'mini_barrels', 'mini_glow']) { const m = new THREE.Mesh(P[n].geometry, n === 'mini_glow' ? new THREE.MeshBasicMaterial({ color: new THREE.Color(LOOK.anvil.mark).multiplyScalar(2.2) }) : P[n].material); if (n === 'mini_barrels') { m.geometry = art.spun ??= m.geometry.clone().translate(0, -0.018, 0); m.position.y = 0.018; barrels = m; } put(big, m); } });
  fore.position.y = -0.058; left.add(fore); rifle.add(support); big.add(bigSupport); gun.add(rifle, big);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(decal('receiver-serial', 0.092), art.badge); m.position.set(s * 0.0288, 0.024, s > 0 ? -0.2 : -0.09); m.rotation.y = s * PI / 2; m.frustumCulled = false; rifle.add(m); }
  // glass with a coating, and a reticle that floats in it
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.057, 0.05), new THREE.MeshPhysicalMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.13, roughness: 0, metalness: 0, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0, iridescence: 0.7, iridescenceIOR: 1.6, envMapIntensity: 1.6, depthWrite: false }));
  lens.position.set(0, SIGHT, -0.112); lens.rotation.x = -0.09; lens.renderOrder = 8;
  const dot = new THREE.Mesh(decal('reticle', 0.042), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(5, 0.8, 0.35), map: art.decals }));
  dot.position.set(0, SIGHT, -0.114); dot.renderOrder = 9; rifle.add(lens, dot);
  const flash = new THREE.Mesh(sprite(0, new THREE.PlaneGeometry(0.46, 0.46)), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: art.sprites })), looks = [flash.geometry, sprite(1, new THREE.PlaneGeometry(0.46, 0.46))];
  flash.position.set(0, 0.018, -0.84); flash.material.opacity = 0; gun.add(flash);
  const light = new THREE.PointLight(0xffb060, 0, 14, 1.8); light.position.set(0, 0.05, -0.95); gun.add(light);
  root.add(gun, left);
  const vm = { root, gun, left, fore, flash, looks, light, get barrels() { return barrels; } };
  vm.wear = kind => { // the class you play decides the gun and the colour of the sleeves
    vm.heavy = kind === 'anvil'; rifle.visible = !vm.heavy; big.visible = vm.heavy; vm.support = vm.heavy ? bigSupport : support;
    for (const m of cloth) m.material = art[kind + 'Sleeve'] ??= Object.assign(m.material.clone(), { color: new THREE.Color(...SLEEVE[kind]) });
  };
  vm.support = support; big.visible = false; return vm;
}
