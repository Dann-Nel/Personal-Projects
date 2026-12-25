"""The four operators as skinned models: assets/models/<class>.glb. Joints and heads come from tools/bodies.js (made by people.py), so the
game's animation fits unchanged. Clothes are settled cloth, gear is modelled, and both are placed by pixel on tools/sheets/<class>.png.
Usage: blender -b -P crew.py -- <ara3d-data/package/assets> <roofline/assets/models> <class>"""
import sys, os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import base64, re, kit, arms; from kit import *
from arms import unit
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [n + s for s in 'LR' for n in ('clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot')]; ix = BONES.index
PARENT = dict(spine='hips', chest='spine', neck='chest', head='neck', **{b + s: (p + s if p not in ('chest', 'hips') else p) for s in 'LR' for b, p in (('clav', 'chest'), ('arm', 'clav'), ('fore', 'arm'), ('hand', 'fore'), ('thigh', 'hips'), ('shin', 'thigh'), ('foot', 'shin'))})
START = {'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head', 'clav': 'clavicle', 'arm': 'upperarm01', 'fore': 'lowerarm01', 'hand': 'wrist', 'thigh': 'upperleg01', 'shin': 'lowerleg01', 'foot': 'foot'}
turned = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) # game axes to Blender's
M_ = 'macrodetails/'; G_ = M_ + 'universal-'

class Crew:
    def __init__(s, src, kind, tall, top, mid, recipe):
        d = json.loads(open(HERE + '/bodies.js').read().split('export default ')[1].rstrip().rstrip(';'))[kind]; s.kind, s.m, s.mid = kind, tall / (919 - top), mid; raw = base64.b64decode(d['data']); at = 0; n = d['nv']
        def take(t, c):
            nonlocal at; a = np.frombuffer(raw, t, c, at); at += a.nbytes; at += -at % 4; return a
        lo, hi = map(np.array, (d['lo'], d['hi'])); P = lo + take('<u2', n * 3).reshape(-1, 3) / 65535 * (hi - lo); take('i1', n * 3); uv = take('<u2', n * 4).reshape(-1, 4) / 65535; si = take('u1', n * 4).reshape(-1, 4); sw = take('u1', n * 4).reshape(-1, 4) / 255; F = take('<u2', d['ni']).reshape(-1, 3).astype(int)
        W = np.zeros((n, 19)); [np.add.at(W, (np.arange(n), si[:, k]), sw[:, k]) for k in range(4)]; s.J = {k: np.array([v[0], -v[2], v[1]]) for k, v in d['joints'].items()}; s.handv = {k: [np.array([q[0], -q[2], q[1]]) for q in v] for k, v in d['hand'].items()}; s.hand_raw = d['hand']; s.old = (turned(P), F, uv, W)
        # the bare body, moved joint by joint onto this operator's skeleton
        H = Human(src, recipe); B, par = H.P, H.par; begin = {(v if k in ('spine', 'chest', 'neck', 'head') else v + '.' + q): (k if k in ('spine', 'chest', 'neck', 'head') else k + q) for k, v in START.items() for q in 'LR'}
        def home(b):
            while b:
                if b in begin: return ix(begin[b])
                b = par[b]
            return 0
        WB = np.zeros((H.nv, 19)); np.add.at(WB.T, [home(b) for b in H.names], H.W.T); foot = B[:13380, 1].min(); k0 = tall * .965 / (B[:13380, 1].max() - foot); Q = np.stack([-B[:, 0], B[:, 2], B[:, 1] - foot], 1) * k0
        jt = {v: Q[H.M['joints'][k + '____head']].mean(0) for k, v in begin.items()}; T = s.J; out = np.zeros_like(Q)
        zs = [0, jt['thighL'][2], jt['armL'][2], jt['neck'][2], jt['head'][2], 2.2]; zt = [0, (T['thighL'][2] + T['thighR'][2]) / 2, (T['armL'][2] + T['armR'][2]) / 2, T['neck'][2], T['head'][2], T['head'][2] + 2.2 - jt['head'][2]]
        fx = np.interp(Q[:, 2], [jt['thighL'][2], jt['armL'][2], jt['neck'][2]], [abs(T['thighL'][0]) / abs(jt['thighL'][0]), abs(T['armL'][0]) / abs(jt['armL'][0]), 1]); trunk = np.stack([Q[:, 0] * fx, Q[:, 1], np.interp(Q[:, 2], zs, zt)], 1)
        out += trunk * WB[:, [ix(b) for b in ('hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR')]].sum(1)[:, None]
        for q in 'LR':
            for a, b in (('arm', 'fore'), ('fore', 'hand'), ('thigh', 'shin'), ('shin', 'foot'), ('hand', None), ('foot', None)):
                h, g = jt[a + q], T[a + q]
                if b: d0, d1 = jt[b + q] - h, T[b + q] - g; u, v = unit(d0), unit(d1); c = np.cross(u, v); R = rot(c, np.arccos(np.clip(u @ v, -1, 1))) if np.linalg.norm(c) > 1e-6 else np.eye(3); A = R @ (np.eye(3) + (np.linalg.norm(d1) / np.linalg.norm(d0) - 1) * np.outer(u, u))
                out += ((Q - h) @ A.T + g) * WB[:, ix(a + q)][:, None]
        s.eyes = [out[H.M['joints'][k]].mean(0) for k in H.M['joints'] if 'eye' in k.lower() and 'head' in k.lower() and 'lid' not in k.lower() and 'brow' not in k.lower()]; s.P, s.W, s.F = out[:13380], WB[:13380], H.F; s.tree = KDTree(13380); [s.tree.insert(p, i) for i, p in enumerate(s.P)]; s.tree.balance(); s.bones = {}
    # places on the sheet, in pixels from the middle of the view
    def f(s, dx, py): return np.array([-dx * s.m, (919 - py) * s.m])
    def b(s, dx, py): return np.array([dx * s.m, (919 - py) * s.m])
    def weights(s, pts, only=None, k=10):
        out = np.zeros((len(pts), 19))
        for i, p in enumerate(pts):
            for _, j, d in s.tree.find_n(p, k): out[i] += s.W[j] / (d + .004)
        if only: keep = np.isin(np.arange(19), [ix(b) for b in only]); out[:, ~keep] = 0
        return out / np.maximum(out.sum(1, keepdims=True), 1e-9)
def surface(objs):
    bm = bmesh.new()
    for o in objs: me = o.data.copy(); me.transform(o.matrix_world); bm.from_mesh(me); bpy.data.meshes.remove(me)
    t = BVHTree.FromBMesh(bm); bm.free(); return t
def tag(o, bone): o['bone'] = bone; return o

# ---------- cloth
sims = {}
def folds(key, **k):
    if key not in sims: sims[key] = arms.crumple(nu=60, straps=False, **k)
    return sims[key]
def limb(C, name, pts, W0, mat, bones, sim, length, ease, puff, slack_keep=1.0, pinch=(), nu=60, nv=112, step=3, inner=0):
    """A sleeve or trouser leg. pts: joints it follows. The body gives its girth, the settled cloth gives its folds."""
    L = [0]; [L.append(L[-1] + np.linalg.norm(b - a)) for a, b in zip(pts, pts[1:])]; L = np.array(L) / L[-1]; c = lambda t: np.stack([np.interp(t, L, [p[i] for p in pts]) for i in range(3)], -1)
    def cen(t): return sum(c(np.clip(t + q, 0, 1)) for q in np.linspace(-.07, .07, 7)) / 7 + 0 # rounds the elbow
    sm = folds(sim[0], **sim[1]); P = np.roll(sm, sim[2], 1)[:, ::(-1 if sim[3] else 1)]; t0 = np.linspace(0, 1, nv); a = np.arange(nu) / nu * 2 * pi
    r = np.hypot(P[..., 0], P[..., 1] / .94); base = np.sort(r, 1)[:, :nu // 3].mean(1)[:, None]; bulge = (r / base - 1); shift = (-P[..., 2] / sim[1].get('length', .5) - t0[:, None]); t = t0[::-1][:, None] - shift * .9 # the sim runs from the wrist up
    bvh = BVHTree.FromPolygons([tuple(p) for p in C.P], [tuple(map(int, q)) for q in C.F[(C.W[C.F][:, :, [ix(b) for b in bones]].sum(2) > .5).all(1)]]); R = np.zeros((40, nu)); fr = []
    for i, u in enumerate(np.linspace(0, 1, 40)):
        o = cen(np.array(u)); d = unit(cen(np.array(min(u + .02, 1))) - cen(np.array(max(u - .02, 0)))); e2 = unit(np.array([0, 1, 0]) - d * d[1]); e1 = np.cross(e2, d); fr.append((o, e1, e2)); q = []
        for w in a: h = bvh.ray_cast(Vector(o), Vector(e1 * cos(w) + e2 * sin(w))); q.append(h[3] if h[0] is not None and h[3] < .22 else np.nan)
        q = np.array(q); R[i] = np.where(np.isnan(q), np.nanmedian(q) if not np.isnan(q).all() else np.nan, q)
    good = ~np.isnan(R[:, 0]); R = np.stack([np.interp(np.arange(40), np.where(good)[0], R[good, j]) for j in range(nu)], 1)
    for _ in range(3): R = (R + np.roll(R, 1, 1) + np.roll(R, -1, 1)) / 3; R[1:-1] = (R[:-2] + 2 * R[1:-1] + R[2:]) / 4
    tt = np.clip(t, 0, 1) * 39; i0 = np.clip(tt.astype(int), 0, 38); k = tt - i0; j = np.arange(nu)[None].repeat(nv, 0); lerp = lambda A: A[i0] * (1 - k)[..., None] + A[i0 + 1] * k[..., None]; O, E1, E2 = (lerp(np.array([f[q] for f in fr])) for q in range(3)); rr = R[i0, j] * (1 - k) + R[i0 + 1, j] * k
    pf = np.interp(t, *zip(*puff)); pin = 1 - sum((np.exp(-((t - q) / .02) ** 2) for q in pinch), np.zeros_like(t)).clip(0, 1); rr = rr * (1 + bulge * .8 * pin * slack_keep) + ease * (.35 + .65 * pin) + pf * pin
    rr = rr + inner * np.clip((1 if sim[3] else -1) * np.cos(a)[None], 0, 1) ** 1.5 * np.clip((.8 - t) / .4, 0, 1)
    X = O + E1 * (np.cos(a)[None, :, None] * rr[..., None]) + E2 * (np.sin(a)[None, :, None] * rr[..., None]); X = X[::-1]
    o = arms.grid(name, X, step, mat); C.grids[name] = X; o['grid'] = name; co = X[::step, ::step].reshape(-1, 3); C.skin[name] = C.weights(co, bones); kit.parts.append(o); return o
def core(C, ease, belt, jacket, trousers, zmin, arm=.45, zones=None):
    """Trunk, shoulders and seat, from the bare body: smoothed, given ease and split at the belt."""
    W, P = C.W, C.P; keep = W[:, [ix(b) for b in ('hips', 'spine', 'chest', 'clavL', 'clavR')]].sum(1) > .35
    for q in 'LR':
        a, b = C.J['arm' + q], C.J['fore' + q]; t = (P - a) @ (b - a) / ((b - a) @ (b - a)); keep |= (W[:, ix('arm' + q)] > .4) & (t < arm); keep |= (W[:, ix('thigh' + q)] > .3) & (P[:, 2] > zmin)
    keep |= (W[:, ix('neck')] > .3) & (P[:, 2] < C.J['neck'][2] + .02); F = C.F[keep[C.F].all(1)]; u = np.unique(F); at = -np.ones(len(P), int); at[u] = range(len(u)); F = at[F]; V = P[u]; E = arms.around(F, len(V)); V = arms.relax(V, E, 30, np.ones(len(V)))
    me = bpy.data.meshes.new('core'); me.from_pydata(V.tolist(), [], F.tolist()); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
    if sum(f.normal.y * f.calc_center_median().y * f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
    names = list(mats); N = [v.normal.copy() for v in bm.verts]
    tp = np.ones(len(V)); Wu, Pu = W[u], P[u]
    for q in 'LR':
        a, b = C.J['arm' + q], C.J['fore' + q]; t = (Pu - a) @ (b - a) / ((b - a) @ (b - a)); k = Wu[:, ix('arm' + q)] > .3; tp[k] = np.minimum(tp[k], np.clip((arm - t[k]) / .22, 0, 1)); k = Wu[:, ix('thigh' + q)] > .25; tp[k] = np.minimum(tp[k], np.clip((Pu[k, 2] - zmin) / .11, 0, 1))
    for v, n, k in zip(bm.verts, N, tp): v.co += n * ((ease if v.co.z > belt else ease * .8) * k - .014 * (1 - k))
    for f in bm.faces:
        c = f.calc_center_median(); m = jacket if c.z > belt else trousers
        f.material_index = names.index(m); f.smooth = True
    bm.to_mesh(me); bm.free(); [me.materials.append(mats[n]['m']) for n in names]; o = bpy.data.objects.new('core', me); kit.COL.objects.link(o); seams(me, .008); ready(me); co = np.array([v.co[:] for v in me.vertices]); attr(me, 'rest', co, 'FLOAT_VECTOR'); C.skin['core'] = W[u]; return o
def recut(me, belt, jacket, trousers, zones): # zones: (|x| from, to, z from, to, paint)
    bm = bmesh.new(); bm.from_mesh(me); names = [m.name for m in me.materials]; key = {n: [i for i, m in enumerate(me.materials) if m == mats[n]['m']][0] for n in mats if mats[n]['m'] in list(me.materials)}
    cuts = {(2, belt)} | {(2, z) for q in zones for z in q[2:4]} | {(0, s * x) for q in zones for x in q[:2] for s in (-1, 1) if 0 < x < 1}
    for ax, c in cuts: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=[c * (i == ax) for i in range(3)], plane_no=[float(i == ax) for i in range(3)], dist=.0015)
    for f in bm.faces:
        c = f.calc_center_median(); m = jacket if c.z > belt else trousers
        for x0, x1, z0, z1, k in zones:
            if x0 < abs(c.x) < x1 and z0 < c.z < z1: m = k
        f.material_index = key[m]
    bm.to_mesh(me); bm.free(); seams(me, .008)
def head(C, tone, hair, limit): # the body's own head, lined up with the drawn eyes and chin
    P, W = C.P.copy(), C.W; H = W[:, ix('head')]; ey = np.array(C.eyes); e0 = ey.mean(0); fr = (H > .8) & (np.abs(P[:, 0]) < .012); y1 = P[fr & (np.abs(P[:, 2] - e0[2] + .06) < .03), 1].max(); c0 = P[fr & (P[:, 1] > y1 - .03) & (P[:, 2] < e0[2] - .05), 2].min(); k = (C.eye - C.chin) / (e0[2] - c0); sk = H > .8; yc = (P[sk, 1].max() - .02 + P[sk, 1].min()) / 2; kx = C.ipd / abs(ey[0, 0] - ey[1, 0])
    T = lambda q: np.stack([C.hx + (q[..., 0] - e0[0]) * kx, C.hy + (q[..., 1] - yc) * (k + kx) / 2, C.eye + (q[..., 2] - e0[2]) * k], -1); w = arms.relax(H[:, None].repeat(3, 1), arms.around(C.F, len(P)), 12, np.ones(len(P)))[:, :1]; w = np.clip(w * 1.25, 0, 1); P = P + (T(P) - P) * w; ey = T(ey); top = P[:, 2].max(); up = P[:, 2] > C.eye; P[up, 2] = C.eye + (P[up, 2] - C.eye) * min(1, (C.tall - .034 - C.eye) / (top - C.eye)); print('head', k, kx)
    keep = W[:, [ix('head'), ix('neck')]].sum(1) > .5; F = C.F[keep[C.F].all(1)]; t = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(map(int, f)) for f in F]); cen = P[F].mean(1); drop = np.zeros(len(F), bool) # the inside of the mouth is never seen
    for n in np.nonzero((np.abs(cen[:, 0] - C.hx) < .04) & (cen[:, 2] < C.eye - .035) & (cen[:, 2] > C.chin + .026) & (cen[:, 1] > C.hy - .02))[0]: h = t.ray_cast(Vector((cen[n, 0], 2, cen[n, 2])), Vector((0, -1, 0))); drop[n] = h[0] is not None and cen[n, 1] < h[0].y - .012
    F = F[~drop]; u = np.unique(F); at = -np.ones(len(P), int); at[u] = range(len(u)); F = at[F]; V = P[u]; skull = np.clip((V[:, 2] - C.eye - .035) / .03, 0, 1) + np.clip((C.hy + .03 - V[:, 1]) / .03, 0, 1) * (V[:, 2] > C.chin + .02); V = V + (np.array([C.hx, C.hy, C.eye + .01]) - V) * (np.clip(skull, 0, 1)[:, None] * (1 - C.tuck)) * [1, 1, .3]
    me = bpy.data.meshes.new('head'); me.from_pydata(V.tolist(), [], F.tolist()); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.shade_smooth(); o = bpy.data.objects.new('head', me); kit.COL.objects.link(o); pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, limit / tris(o)); bpy.ops.object.modifier_apply(modifier='d'); n0 = len(o.data.vertices)
    bm = bmesh.new(); bm.from_mesh(o.data)
    for e in ey: bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=7, radius=.0122 * (k + kx) / 2, matrix=Matrix.Translation(Vector(e + [0, .0015, 0])))
    for f in bm.faces: f.smooth = True
    bm.to_mesh(o.data); bm.free(); me = o.data; l = me.uv_layers.new(name='sheet'); idx = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', idx); co = np.array([v.co[:] for v in me.vertices]); w_, h_ = C.sheet; l.data.foreach_set('uv', np.stack([(C.drawn[0] - (co[idx, 0] - C.hx) / C.m) / w_, 1 - (919 - co[idx, 2] / C.m + C.drawn[1] * np.clip((co[idx, 2] - C.eye) / (.64 * (C.eye - C.chin)) + 1, 0, 1)) / h_], 1).astype('f4').ravel())
    me.materials.append(mats['face']['m']); attr(me, 'rest', co, 'FLOAT_VECTOR'); ready(me); t = KDTree(len(V)); [t.insert(p, i) for i, p in enumerate(V)]; t.balance(); wt = W[u][[t.find(p)[1] for p in co]]; wt[n0:] = np.eye(19)[ix('head')]; C.skin['head'] = wt; front = co[(np.abs(co[:, 0] - C.hx) < .012)]; print('nose', front[:, 1].max() - C.gy); return o
def face_paint(C, tone): # the drawn face, seen from the front, fading into skin of the same colour before the drawn straps begin
    im_ = bpy.data.images.load(HERE + f'/sheets/{C.kind}.png', check_existing=True); w, h = im_.size; a = np.zeros(w * h * 4, 'f4'); im_.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1]; dx, dz0, dz1 = C.window; cx = C.drawn[0]; py = 919 - (C.eye - .035) / C.m; q = a[int(py) - 6:int(py) + 7, int(cx) - 16:int(cx) + 17, :3].reshape(-1, 3); q = np.median(q, 0); tone = tuple(float(v) for v in np.where(q < .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4))
    m = material('face', 'skin', tone, 1); N, L = m.node_tree.nodes, m.node_tree.links; k = mats['face']; im = N.new('ShaderNodeTexImage'); im.image = im_; im.interpolation = 'Cubic'; u = N.new('ShaderNodeUVMap'); u.uv_map = 'sheet'; L.new(u.outputs[0], im.inputs[0])
    def M(op, x, y): n = N.new('ShaderNodeMath'); n.operation = op; [L.new(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v) for i, v in enumerate((x, y))]; return n.outputs[0]
    g = N.new('ShaderNodeNewGeometry'); s, p = N.new('ShaderNodeSeparateXYZ'), N.new('ShaderNodeSeparateXYZ'); L.new(g.outputs['Normal'], s.inputs[0]); L.new(g.outputs['Position'], p.inputs[0]); mid, half = C.eye + (dz0 + dz1) / 2, (dz1 - dz0) / 2
    e = M('ADD', M('POWER', M('ABSOLUTE', M('DIVIDE', M('SUBTRACT', p.outputs[0], C.hx), dx), 0), 2.6), M('POWER', M('ABSOLUTE', M('DIVIDE', M('SUBTRACT', p.outputs[2], mid), half), 0), 2.6)); c = N.new('ShaderNodeMath'); c.operation = 'MULTIPLY'; c.use_clamp = True; L.new(M('SUBTRACT', 1.0, e), c.inputs[0]); c.inputs[1].default_value = 3.5
    r = N.new('ShaderNodeMapRange'); [setattr(r.inputs[i], 'default_value', v) for i, v in ((1, .2), (2, .5), (3, 0), (4, 1))]; L.new(s.outputs[1], r.inputs[0])
    x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(M('MULTIPLY', r.outputs[0], c.outputs[0]), x.inputs[0]); L.new(k['color'], x.inputs[6]); L.new(im.outputs[0], x.inputs[7]); k['color'] = x.outputs[2]; L.new(x.outputs[2], k['bs'].inputs['Base Color'])

# ---------- gear that sits on the clothes
class Kit:
    def __init__(s, C, objs): s.C, s.t = C, surface(objs)
    def hit(s, x, z, back=False):
        h = s.t.ray_cast(Vector((x, -2 if back else 2, z)), Vector((0, 1 if back else -1, 0))); return None if h[0] is None or abs(h[0].y) > .5 else h[0].y
    def fit(s, pts, back=False, order=2): # a smooth curved sheet lying on the body under these points
        P = np.array(pts); lo, hi = P.min(0), P.max(0); S = [(x, z, y) for x in np.linspace(lo[0], hi[0], 9) for z in np.linspace(lo[1], hi[1], 9) if (y := s.hit(x, z, back)) is not None]; S = np.array(S); c = S[:, :2].mean(0); X = S[:, :2] - c; B = lambda q: np.stack([np.ones(len(q)), q[:, 0], q[:, 1]] + ([q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2] if order > 1 else []), 1)
        k = np.linalg.lstsq(np.r_[B(X), np.eye(B(X).shape[1]) * .02], np.r_[S[:, 2], np.zeros(B(X).shape[1])], rcond=None)[0]; g = (S[:, 2] - B(X) @ k) * (-1 if back else 1); lift = np.quantile(g, .8); sg = -1 if back else 1; return lambda q: B(np.atleast_2d(q) - c) @ k + sg * lift
    def panel(s, name, out, mat, bone, off=.004, thick=.01, back=False, bevel=.003, cell=.045, order=2, seg=1, crown=0, fit=None): # a plate with this outline, bent to the body
        out = [tuple(p) for p in out]; y = fit or s.fit(out, back, order); bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in out]); P = np.array(out); lo, hi = P.min(0), P.max(0)
        for ax in (0, 1):
            for c in np.arange(lo[ax] + cell, hi[ax] - cell * .4, cell): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=((c, 0, 0), (0, 0, c))[ax], plane_no=((1, 0, 0), (0, 0, 1))[ax], dist=1e-5)
        q = np.array([[v.co.x, v.co.z] for v in bm.verts]); Y = y(q); sg = -1 if back else 1; mid, half = (lo + hi) / 2, (hi - lo) / 2; r = np.clip(1 - (((q - mid) / half) ** 2).max(1), 0, 1)
        for v, a, b in zip(bm.verts, Y, r): v.co.y = a + sg * (off + crown * b ** .7)
        r = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:]); [setattr(v.co, 'y', v.co.y + sg * thick) for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]; me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        F = [list(p.vertices) for p in me.polygons]; V = [v.co[:] for v in me.vertices]; bpy.data.meshes.remove(me); return tag(add(name, V, F, mat, bevel, seg, angle=40), bone)
    def pouch(s, out, mat, bone, depth=.035, back=False, flap=None, buckle='dark', y=None, lid=.38, off=.002): # out: x0, z0, x1, z1
        x0, z0, x1, z1 = out; x0, x1 = min(x0, x1), max(x0, x1); z0, z1 = min(z0, z1), max(z0, z1); c = np.array([(x0 + x1) / 2, (z0 + z1) / 2]); f = y or s.fit([(x0, z0), (x1, z1)], back, 1); a = f(c)[0]; dx, dz = (f(c + [.01, 0])[0] - a) / .01, (f(c + [0, .01])[0] - a) / .01; sg = -1 if back else 1; w, h = x1 - x0, z1 - z0
        X = unit([1, dx, 0]); Z = unit([0, dz * .6, 1]); Y = unit(np.cross(Z, X)) * 1; Mx = Matrix([[*r, 0] for r in np.stack([X, Y, Z], 1)] + [[0, 0, 0, 1]]); Mx.translation = Vector((c[0], a + sg * off, c[1])); o = []
        o.append(side('pouch', [(0, -h / 2), (sg * depth * .92, -h / 2), (sg * depth, h * .3), (sg * depth * .8, h / 2), (0, h / 2)], w, mat, min(.006, w * .12)))
        if flap: o.append(side('flap', [(-sg * .001, h / 2 - h * lid * .3), (sg * depth * 1.08, h / 2 - h * lid), (sg * (depth * 1.08 + .003), h / 2 - h * lid), (sg * depth * .95, h / 2 + .004), (-sg * .001, h / 2 + .005)], w * 1.05, flap, .0025))
        if buckle: o.append(box('tab', 0, sg * (depth + .003), h / 2 - h * lid - .004, w * .3, .005, h * .2, buckle, .0012))
        for q in o: q.matrix_world = Mx @ q.matrix_world; tag(q, bone)
        return Mx
    def band(s, name, c, axis, mat, bone, width=.03, thick=.004, n=22, reach=.25, off=.001, tilt=(0, 0), hull=True, bevel=0): # a strap pulled tight round a limb or the waist
        d = unit(axis); e2 = unit(np.array([0, 1, 0]) - d * d[1]); e1 = np.cross(e2, d); a = np.arange(n) / n * 2 * pi; R = []
        for w in a:
            v = e1 * cos(w) + e2 * sin(w); h = [s.t.ray_cast(Vector(np.asarray(c) + d * (q * width / 2 + tilt[0] * cos(w) + tilt[1] * sin(w))), Vector(v), reach) for q in (-1, 1)]; h = [q[3] for q in h if q[0] is not None]; R.append(max(h) if h else np.nan)
        R = np.array(R); R[np.isnan(R)] = np.nanmedian(R)
        if hull: # tight straps bridge hollows
            for _ in range(6): R = np.maximum(R, .5 * (np.roll(R, 1) + np.roll(R, -1)) * cos(2 * pi / n) * 1.0 + 0); 
        R = R + off; rings = []
        for q, r in ((-.5, 0), (-.46, thick), (.46, thick), (.5, 0)): rings.append([np.asarray(c) + d * (q * width + tilt[0] * cos(w) + tilt[1] * sin(w)) + (e1 * cos(w) + e2 * sin(w)) * (x + r) for w, x in zip(a, R)])
        o = tag(add(name, *loft(rings, caps=False), mat, bevel), bone); o['R'] = float(R.mean()); s.last = lambda w: (np.asarray(c) + d * (tilt[0] * cos(w) + tilt[1] * sin(w)) + (e1 * cos(w) + e2 * sin(w)) * (np.interp(w % (2 * pi), np.r_[a, 2 * pi], np.r_[R, R[0]]) + thick), e1 * cos(w) + e2 * sin(w), d); return o
    def shell(s, name, a, b, rows, mat, bone, mid, off=.006, thick=.012, n=7): # armour round part of a limb. rows: (place from a to b, half angle, extra radius)
        a, b = map(np.asarray, (a, b)); d = unit(b - a); e2 = unit(np.array([0, 1, 0]) - d * d[1]); e1 = np.cross(e2, d); R = []
        for t, h, _ in rows:
            q = [s.t.ray_cast(Vector(a + (b - a) * t), Vector(e1 * cos(mid + w) + e2 * sin(mid + w)), .22) for w in np.linspace(-h, h, 11)]; q = [x[3] for x in q if x[0] is not None]; R.append(np.quantile(q, .85) if q else np.nan)
        R = np.array(R); g = ~np.isnan(R); R = np.interp(np.arange(len(R)), np.where(g)[0], R[g]); R[1:-1] = np.maximum(R[1:-1], (R[:-2] + R[2:]) / 2)
        P = [[a + (b - a) * t + (e1 * cos(mid + w) + e2 * sin(mid + w)) * (r + off + x) for w in np.linspace(-h, h, n)] for (t, h, x), r in zip(rows, R)]
        o = tag(add(name, *loft(P, close=False, caps=False), mat), bone); me = o.data; c = a + (b - a) * .5
        if sum((np.array(p.center) - c) @ np.array(p.normal) for p in me.polygons) < 0: me.flip_normals()
        m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thick; m.offset = 1; m = o.modifiers.new('b', 'BEVEL'); m.width = .0035; m.segments = 1; m.limit_method = 'ANGLE'; m.angle_limit = radians(40); return o
    def buckle(s, w, size, mat, bone, inner='web'): # on the last band, at this angle
        p, n, d = s.last(w); x = np.cross(d, n); Mx = Matrix([[*r, q] for r, q in zip(np.stack([x, n, d], 1), p)] + [[0, 0, 0, 1]]); a, b = size; o = [side('bk', [(-.001, -b / 2), (.005, -b / 2), (.005, b / 2), (-.001, b / 2)], a, mat, .0015), box('bk2', 0, .0055, 0, a * .45, .003, b * .5, inner, .0008)]
        for q in o: q.matrix_world = Mx; tag(q, bone)
    def ribbon(s, name, pts, mat, bone, width=.03, thick=.004, off=.002, smooth=2): # pts: (x, z, back?) or a finished 3d point with its outward direction
        P, N = [], []
        for p in pts:
            if len(p) == 2: P.append(np.array(p[0], float)); N.append(unit(p[1])); continue
            x, z, bk = p; y = s.hit(x, z, bk); y = 0 if y is None else y; h = s.t.ray_cast(Vector((x, -2 if bk else 2, z)), Vector((0, 1 if bk else -1, 0))); P.append(np.array([x, y, z])); N.append(unit(np.array(h[1]) if h[0] is not None else [0, -1 if bk else 1, 0]) if h[0] is None or (np.array(h[1])[1] < 0) == bk else np.array([0, -1. if bk else 1., 0]))
        P, N = np.array(P), np.array(N)
        for _ in range(smooth): P2 = [P[0]]; N2 = [N[0]]; [(P2.extend([a * .75 + b * .25, a * .25 + b * .75]), N2.extend([u * .75 + v * .25, u * .25 + v * .75])) for a, b, u, v in zip(P, P[1:], N, N[1:])]; P, N = np.array(P2 + [P[-1]]), np.array(N2 + [N[-1]])
        P = P[::max(1, len(P) // 16)] if len(P) > 24 else P; N = N[::max(1, len(N) // 16)] if len(N) > 24 else N; T = np.gradient(P, axis=0); rings = []
        for p, n, t in zip(P, N, T): t = unit(t); n = unit(n - t * n.dot(t)); x = np.cross(t, n) * width / 2; rings.append([p + n * off - x, p + n * (off + thick) - x * .94, p + n * (off + thick) + x * .94, p + n * off + x])
        return tag(add(name, *loft(rings), mat), bone)
    def molle(s, x0, x1, z0, z1, rows, mat, bone, back=False, fit=None, off=.012, n=5): # rows of webbing, stitched down every few centimetres
        for i in range(rows):
            z = z0 + (z1 - z0) * (i + .5) / rows; h = abs(z1 - z0) / rows * .52; s.panel('row', [(x0, z - h / 2), (x1, z - h / 2), (x1, z + h / 2), (x0, z + h / 2)], mat, bone, off, .003, back, 0, abs(x1 - x0) / n, fit=fit)

def boots(C, G, top, mats_, strap=None, plate=None, out=9, size=1.0):
    up, sole, lace, trim = mats_
    for q, sx in (('L', -1), ('R', 1)):
        f = C.J['foot' + q]; o = []; Q = Matrix.Translation((f[0] + sx * .004, f[1] + .012, 0)) @ Matrix.Rotation(-sx * radians(out), 4, 'Z') @ Matrix.Diagonal((size, size, 1, 1)); sh = C.J['shin' + q] - f; lean = lambda z: (sh[0] / sh[2] * max(0, z - f[2] * .9) * sx, sh[1] / sh[2] * max(0, z - f[2] * .9))
        prof = [(.207, .034, 0, .014, .02), (.2, .037, 0, .026, .034), (.178, .041, 0, .036, .045), (.14, .045, 4, .042, .051), (.1, .051, 14, .051, .052), (.06, .063, 28, .064, .049), (.025, .08, 46, .076, .047), (.004, .084, 57, .083, .046), (-.002, .108, 70, .072, .046), (-.006, .14, 82, .066, .049), (-.006, .18, 90, .062, .052), (-.004, top * .86, 90, .064, .056), (-.003, top - .012, 90, .066, .058), (-.003, top, 90, .064, .056)]; rings = []
        for y, z, a, rn, rx in prof:
            a = radians(a); lx, ly = lean(z); R = []
            for i in range(16): w = 2 * pi * i / 16; u, v = cos(w), sin(w); u, v = (abs(x) ** .86 * (1 if x > 0 else -1) for x in (u, v)); R.append((lx + rx * u, y + ly + sin(a) * rn * v, max(.021, z + cos(a) * rn * v)))
            rings.append(R)
        o.append(add('upper', *loft(rings), up)); o[-1]['blend'] = 1
        S = [(.0, .222), (.03, .214), (.049, .186), (.057, .145), (.054, .09), (.045, .03), (.045, -.03), (.04, -.068), (.022, -.086), (0, -.09)]; S = S + [(-x, y) for x, y in S[-2:0:-1]]
        o.append(add('sole', *loft([[(x * k, y * k + (1 - k) * .06, z) for x, y in S] for z, k in ((.008, .97), (.0135, 1.0), (.024, 1.0), (.03, .965))]), sole, .0015)); o.append(add('heel', *loft([[(x, min(y, -.012), z) for x, y in S if y < .04] for z in (0, .01)]), sole, .002)); o.append(add('ball', *loft([[(x * .97, max(y, .045), z) for x, y in S if y > .02] for z in (0, .01)]), sole, .002))
        for s_ in (-1, 1): [o.append(box('lug', s_ * x, y, .011, .009, .016, .021, sole, 0)) for x, y in ((.0545, .165), (.0575, .125), (.054, .08), (.046, -.03), (.044, -.055))]
        o.append(add('toecap', *loft([[(x * 1.045, y + .003, .02 + (z - .02) * 1.06) for x, y, z in r] for r in rings[:4]]), trim)); front_ = lambda z: (lean(z)[0], np.interp(z, [.1, .115, .13, .16, .2, top], [.087, .073, .064, .058, .06, .064]) + lean(z)[1])
        for i, z in enumerate(np.linspace(.108, top - .03, 6)):
            x, y = front_(z); [o.append(tube('lace', [(x + a * .024, y - .008, z), (x, y + .0035, z + .008), (x - a * .024, y - .008, z + .017)], .0026, lace, 4)) for a in (-1, 1)]; [o.append(lathe('eye', [(-.002, .0042), (.002, .0042)], trim, (x + a * .026, y - .007, z), 'y', 5)) for a in (-1, 1)]
        o.append(add('collar', *loft([[(x * k + lean(top)[0] * (1 - k), (y - lean(top)[1]) * k + lean(top)[1], z) for x, y, _ in rings[-1]] for z, k in ((top - .022, 1.0), (top - .018, 1.09), (top + .004, 1.09), (top + .008, .98))], caps=False), trim)); o[-1]['blend'] = 1
        if strap:
            for z in strap: a, b = lean(z); r = [((a + .058 * cos(w) * 1.04), b - .004 + .069 * sin(w) * 1.02) for w in [i * pi / 10 for i in range(20)]]; o.append(add('strap', *loft([[(x, y, z + h) for x, y in r] for h in (-.011, .011)], caps=False), trim)); o[-1].modifiers.new('s', 'SOLIDIFY').thickness = -.004; o.append(box('bk', a + sx * .062, b, z, .005, .022, .026, 'steel', .0015))
        if plate: o.append(add('guard', *loft([[(x * 1.06, y + .005, z + .006) for x, y, z in r[1:8]] for r in rings[4:7]], close=False, caps=False), plate)); m = o[-1].modifiers.new('s', 'SOLIDIFY'); m.thickness = .007; m.offset = 1
        for x in o: x.matrix_world = Q @ x.matrix_world; tag(x, 'boot' + q)
def gloves(C, H, colours): # the first-person glove, closed round a bar and thinned
    g, J = arms.glove(H); kit.parts.append(g); base = g; rodb = lambda T: BVHTree.FromPolygons(*(lambda v, f: ([tuple((T @ np.r_[p, 1])[:3]) for p in v], f))(*loft([[(x, .03 + .017 * cos(a), .024 + .017 * sin(a)) for a in [i * pi / 6 for i in range(12)]] for x in (-.09, .09)])))
    for q in 'LR':
        f, p = C.handv[q]; f, p = unit(f), unit(p); w = C.J['hand' + q]; k = 1.0 if C.kind != 'mender' else .9; k = 1.12 if C.kind == 'anvil' else k; T = arms.frame(w + f * .056 * k, f, p, q == 'R'); T[:3, :3] *= k; st = [[4, 6, 6]] + [[10, 10, 8]] * 4; a = arms.close(J, rodb(T), T, st, [[45, 50, 45]] + [[88, 98, 66]] * 4, range(5), skin=.0095 * k)
        o = arms.copy(g, 'glove' + q, arms.pose(g, arms.bend(J, a), T), q == 'R'); pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = 1050 / tris(o); bpy.ops.object.modifier_apply(modifier='d'); tag(o, 'hand' + q); o['keep'] = 1; kit.parts.append(o)
        d = unit(w - C.J['fore' + q]); e = lambda t, r: [w + d * t + (np.cross(d, p) * cos(i * pi / 9) * r * 1.08 + p * sin(i * pi / 9) * r * .86) * k for i in range(18)]
        tag(add('gauntlet', *loft([e(.028, .029), e(.016, .034), e(-.012, .036), e(-.03, .0385), e(-.034, .036)], caps=False), colours[0]), 'hand' + q); tag(add('wstrap', *loft([e(.008, .034), e(.007, .0385), e(-.01, .039), e(-.011, .035)], caps=False), colours[1]), 'hand' + q)
    kit.parts.remove(g); bpy.data.objects.remove(g)
def dome(name, c, half, rim, mat, bone='head', thick=.009, nu=26, nv=7, p=2.25, stripe=None, drop=.0): # a shell over the skull. rim(angle) gives its lower edge; angle 0 is the wearer's right, 90 the front
    rings = []; w, d, h = half
    for i in range(nu):
        a = 2 * pi * i / nu; z0 = rim(a); col = []
        for k in range(nv): t = (k / nv) ** .9; z = z0 + (c[2] + h - z0) * (1 - (1 - t) ** 1.9); e = max(0, 1 - max(0, (z - c[2]) / h) ** p) ** (1 / p) * (1 if z > c[2] else 1 - .12 * ((c[2] - z) / h) ** 2); col.append((c[0] + w * e * np.sign(cos(a)) * abs(cos(a)) ** .94, c[1] + d * e * np.sign(sin(a)) * abs(sin(a)) ** .94, z))
        rings.append(col)
    v = [q for r in rings for q in r] + [(c[0], c[1], c[2] + h)]; T = len(v) - 1; f = [[i * nv + k, (i + 1) % nu * nv + k, (i + 1) % nu * nv + k + 1, i * nv + k + 1] for i in range(nu) for k in range(nv - 1)] + [[i * nv + nv - 1, (i + 1) % nu * nv + nv - 1, T] for i in range(nu)]
    o = tag(add(name, v, f, mat), bone); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thick; m.offset = 1; b = o.modifiers.new('b', 'BEVEL'); b.width = .002; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = radians(50); return o
def dome_strip(name, c, half, a0, a1, mat, off=.0105, thick=.003, back=1, bone='head', p=2.25, n=16): # a band from brow to nape over the crown, between two x places
    w, d, h = half; R = []
    for i in range(n + 1):
        t = -1 + 2 * i / n; y = d * np.sign(t) * abs(t) ** .8 * (1 if t > 0 else back); row = []
        for x in (a0, a1): e = max(0, 1 - abs(y / d) ** p - abs(x / w) ** p) ** (1 / p); row.append((c[0] + x, c[1] + y * (1 + off / d), c[2] + h * e + off * max(.3, e)))
        R.append([row[0], tuple(np.add(row[0], (0, y / d * thick, thick))), tuple(np.add(row[1], (0, y / d * thick, thick))), row[1]])
    return tag(add(name, *loft(R), mat), bone)
def earcup(C, x, y, z, mat, trim, r=.034, mic=False):
    for s in (-1, 1):
        o = [lathe('cup', [(0, .024), (.004, r), (.022, r * 1.02), (.032, r * .86), (.036, r * .5)], mat, (0, 0, 0), 'x', 14, .001), lathe('seal', [(-.012, r * .8), (-.008, r * 1.02), (.002, r * 1.02)], 'dark', (0, 0, 0), 'x', 14), box('knob', .037, 0, 0, .006, .018, .03, trim, .0015), box('arm', .02, 0, r * 1.15, .01, .02, .03, trim, .002)]
        for q in o: q.matrix_world = Matrix.Translation((s * x + C.J['head'][0] * 0 + C.hx, y, z)) @ Matrix.Diagonal((s, 1.0, 1.25, 1)) @ q.matrix_world; tag(q, 'head')
    if mic: tag(tube('boom', [(C.hx + x + .01, y + .01, z - .03), (C.hx + x, y + .06, z - .055), (C.hx + .045, y + .105, z - .062)], .0025, 'dark', 6), 'head')
def chinstrap(C, x, y, z, chin, mat): # chin: height and depth of the point of the chin
    for s in (-1, 1): tag(add('strap', *loft([[(C.hx + s * px, py + a * .006, pz + a * .004), (C.hx + s * (px + .003), py + a * .006, pz + a * .004)] + [(C.hx + s * (px + .003), py - a * .006, pz - a * .004), (C.hx + s * px, py - a * .006, pz - a * .004)] for px, py, pz, a in ((x, y, z, 1), (x * .93, y + .025, (z * .55 + chin[0] * .45), 1), (x * .62, y + .062, chin[0] + .008, 1), (x * .22, chin[1], chin[0] - .004, 1), (0, chin[1] + .003, chin[0] - .005, 1))]), mat), 'head')
def rr(x0, z0, x1, z1, r=.008): cx, cz, w, h = (x0 + x1) / 2, (z0 + z1) / 2, abs(x1 - x0) / 2, abs(z1 - z0) / 2; return rrect(w, h, min(r, w * .9, h * .9), cx, cz, 2)
def box_f(C, dx0, py0, dx1, py1, back=False): a, b = (C.b if back else C.f)(dx0, py0), (C.b if back else C.f)(dx1, py1); return min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])
def poly(C, pts, back=False, flip=False): return [tuple((C.b if back else C.f)(-x if flip else x, y)) for x, y in pts]
def leg_axis(C, q, t): a, b = C.J['thigh' + q], C.J['shin' + q]; return a + (b - a) * t, b - a
def thigh_strap(K, C, q, t, mat, buckle, width=.032): c, d = leg_axis(C, q, t); K.band('tstrap', c, -d, mat, 'thigh' + q, width, .004, 18, .2); K.buckle(pi / 2 + (.35 if q == 'L' else -.35), (.034, width * 1.15), buckle, 'thigh' + q)
def side_bag(K, C, q, t, size, mat, flap, depth, out=0): # hangs on the outside of the thigh
    c, d = leg_axis(C, q, t); s = -1 if q == 'L' else 1; h = K.t.ray_cast(Vector(c), Vector((s, .12, 0)), .3); x = h[0].x if h[0] else c[0] + s * .1; w, hgt = size; tl = d[0] / d[2]
    Mx = Matrix.Translation((x + s * out, c[1] + .012, c[2])) @ Matrix.Rotation(np.arctan(tl), 4, 'Y') @ Matrix.Rotation(-s * pi / 2, 4, 'Z')
    o = [side('bag', [(-.004, -hgt / 2), (depth * .95, -hgt / 2), (depth, hgt * .32), (depth * .85, hgt / 2), (-.004, hgt / 2)], w, mat, .008, seg=2), side('bflap', [(-.004, hgt * .3), (depth * 1.07, hgt * .2), (depth * 1.12, hgt * .2), (depth * .95, hgt / 2 + .005), (-.004, hgt / 2 + .006)], w * 1.05, flap, .003), box('btab', 0, depth * 1.08, hgt * .17, w * .28, .006, .04, 'dark', .0015)]
    for x_ in o: x_.matrix_world = Mx @ x_.matrix_world; tag(x_, 'thigh' + q)
    return Mx, depth
def knee(K, C, q, out, mat, trim, thick=.013, crown=.016, straps=True, web='web'):
    s = -1 if q == 'L' else 1; j = C.J['shin' + q]; P = [(j[0] + s * x, j[2] + z) for x, z in out]; f = K.fit(P, False, 2); big = [(j[0] + (x - j[0]) * 1.13, j[2] + (z - j[2]) * 1.09) for x, z in P]; b = f'thigh{q},shin{q}'
    K.panel('kneeback', big, trim, 'knee' + q, .003, .009, False, .003, .05, fit=f, crown=crown * .8); K.panel('knee', P, mat, 'knee' + q, .011, thick, False, .005, .03, fit=f, crown=crown, seg=2)
    if straps:
        for z in (.055, -.06): a = C.J['thigh' + q if z > 0 else 'foot' + q]; d = unit(j - a) if z > 0 else unit(a - j); K.band('kstrap', j + (0, .0, 0) + (np.array(a) - j) * abs(z) / np.linalg.norm(a - j), -d, web, ('thigh' if z > 0 else 'shin') + q, .024, .0035, 16, .2)
def collar(K, C, z0, z1, r, mat, thick=.007, lean=.004, open_=.0, bone='chest,neck'): # stands round the neck
    n = C.J['neck']; R = []
    for z, k, y in ((z0, 1.16, -.004), ((z0 + z1) / 2, 1.0, 0), (z1, 1.04, .004)): R.append([(n[0] * 0 + C.hx * .5 + r[0] * k * cos(a), n[1] + y + lean * (z - z0) / (z1 - z0) + r[1] * k * sin(a), z - (open_ * max(0, sin(a)) ** 3 if z > z0 else .0) - .025 * max(0, sin(a)) * (z == z0)) for a in [2 * pi * i / 26 for i in range(26)]])
    o = tag(add('collar', *loft(R, caps=False), mat), bone); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thick; m.offset = 1; return o
def carrier(K, C, F, B, mat, trim, rows, straps, side_z, web='web'): # plate carrier: front and back plates, shoulder straps, waist wrap
    ff, fb = K.fit(F), K.fit(B, True); K.panel('front', F, mat, 'spine,chest', .004, .02, False, .007, .06, fit=ff, seg=2, crown=.006); K.panel('back', B, mat, 'spine,chest', .004, .022, True, .007, .06, fit=fb, seg=2, crown=.006)
    for i, (x0, x1, z0, z1, n, bk) in enumerate(rows): K.molle(x0, x1, z0, z1, n, trim, 'spine,chest', bk, fb if bk else ff, .031 if bk else .0285)
    for s in (-1, 1):
        for a, b in zip(straps, straps[1:]): pass
        P = [(s * x, z, bk) for x, z, bk in straps]; f = [(p if len(p) == 2 else p) for p in P]; sh = max(straps, key=lambda q: q[1]); h = K.t.ray_cast(Vector((s * sh[0], C.J['armL'][1] * .5 - .01, 3)), Vector((0, 0, -1))); top = (np.array(h[0]) + [0, 0, .006], (0, 0, 1)); fr = [p for p in P if not p[2]]; ba = [p for p in P if p[2]]
        K.ribbon('sstrap', fr + [top] + ba, mat, 'chest,clavL,clavR', .052, .013, .004); K.ribbon('sweb', fr + [top] + ba, web, 'chest,clavL,clavR', .026, .003, .0175)
    c = np.array([0, C.J['spine'][1], side_z[0]]); K.band('wrap', c, (0, 0, 1), mat, 'spine,chest', side_z[1], .013, 30, .4, .001, bevel=.003); return ff, fb
def belt(K, C, z, width, mat, buckle, bone='hips'): c = np.array([0, C.J['spine'][1] * .5, z]); K.band('belt', c, (0, 0, 1), mat, bone, width, .007, 32, .4, .001, bevel=.0015); K.buckle(pi / 2, (.062, width * 1.1), buckle, bone, 'dark')

RIP = lambda c: ('cloth', c)
def kestrel(C):
    f, b = (lambda *a: box_f(C, *a)), (lambda *a: box_f(C, *a, back=True)); z = lambda py: (919 - py) * C.m
    def gear(K):
        plate = poly(C, [(-40, 200), (44, 200), (58, 232), (64, 250), (64, 336), (-60, 336), (-60, 250), (-54, 232)]); bp = poly(C, [(-34, 174), (38, 174), (50, 192), (57, 230), (57, 322), (50, 330), (-46, 330), (-53, 322), (-53, 230), (-46, 192)], True)
        ff, fb = carrier(K, C, plate, bp, 'vest', 'webd', [(-.082, .082, z(206), z(252), 3, False), (-.1, .1, z(322), z(182), 7, True)], [(.098, z(228), False), (.108, z(180), False), (.112, z(152), False), (.108, z(165), True), (.092, z(200), True)], (z(312), .11), 'webd')
        up = lambda q: ff(q) + .024
        for a, c in ((-48, -17), (-11, 21), (28, 58)): K.pouch(f(a, 262, c, 340), 'vest', 'spine,chest', .036, y=up, buckle=None); M = K.pouch(f(a + 3, 254, c - 3, 300), 'poly', 'spine,chest', .026, y=lambda q: ff(q) + .03, buckle=None); K.pouch(f(a + 6, 286, c - 6, 328), 'webd', 'spine,chest', .041, y=up, buckle=None)
        for a, c in ((-86, -62), (64, 90)): K.pouch(f(a, 284, c, 340), 'vest', 'spine,chest', .034, flap='vest', off=.012)
        for a, c in ((-86, -64), (64, 88)): K.pouch(b(a, 284, c, 340), 'vest', 'spine,chest', .026, True, flap='vest', off=.012)
        belt(K, C, z(384), .062, 'vest', 'steel'); [K.pouch(f(a, 367, c, 402), 'vest', 'hips', .034, flap='vest', off=.008) for a, c in ((-72, -38), (42, 78))]; [K.pouch(b(a, 366, c, 398), 'webd', 'hips', .012, True, buckle=None, off=.007) for a, c in ((-26, -16), (18, 28))]
        for q in 'LR':
            thigh_strap(K, C, q, .2, 'webd', 'steel'); thigh_strap(K, C, q, .33, 'webd', 'steel'); M, d = side_bag(K, C, q, .15, (.062, .215), 'poly', 'vest', .045, .006); o = box('tealtab', 0, d * .55, .085, .064, .05, .018, 'teal', .001); o.matrix_world = M; tag(o, 'thigh' + q)
            knee(K, C, q, [(-.03, .075), (.03, .075), (.05, .045), (.047, -.02), (.028, -.085), (-.028, -.085), (-.047, -.02), (-.05, .045)], 'plate', 'rubber', web='webd'); s = -1 if q == 'L' else 1; e = C.J['fore' + q]; a, w = C.J['arm' + q], C.J['hand' + q]
            y = K.fit([(e[0] - .035, e[2] - .05), (e[0] + .035, e[2] + .05)], True, 1); K.panel('elbow', [(e[0] + x, e[2] + v) for x, v in ((-.026, .055), (.026, .055), (.042, .02), (.036, -.035), (.016, -.06), (-.016, -.06), (-.036, -.035), (-.042, .02))], 'poly', 'elbow' + q, .004, .011, True, .004, .03, fit=y, crown=.02)
            for t, W in ((.68, 'arm'), (.2, 'fore')): p0, p1 = (a, e) if W == 'arm' else (e, w); K.band('astrap', p0 + (p1 - p0) * t, p0 - p1, 'webd', W + q, .026, .0035, 16, .14)
            d = unit(e - a); p = a + (e - a) * .34; n = unit(np.array([s, .25, 0]) - d * (d @ [s, .25, 0])); h = K.t.ray_cast(Vector(p), Vector(n), .2); x = np.cross(d, n); Mx = Matrix([[*r, v] for r, v in zip(np.stack([x, n, -d], 1), h[0] if h[0] else p + n * .07)] + [[0, 0, 0, 1]])
            for o in (box('spocket', 0, .007, 0, .066, .016, .105, 'jacket', .005), box('sflap', 0, .0165, .036, .068, .005, .03, 'jacket', .002), box('stab', 0, .0185, .04, .04, .003, .016, 'teal', .001)): o.matrix_world = Mx @ o.matrix_world; tag(o, 'arm' + q)
        c = (C.hx, C.hy - .012, C.eye + .03); half = (.099, .122, z(19) - c[2]); rim = lambda a: c[2] - .012 + .048 * max(0, sin(a)) ** 2 - .062 * max(0, -sin(a)) ** .8 - .01 * abs(cos(a)); dome('helmet', c, half, rim, 'helmet'); [dome_strip('stripe', c, half, a, b, 'teal') for a, b in ((-.0165, .0165),)]
        dome('hair', (c[0], c[1] + .004, c[2]), (.088, .104, half[2] * .9), lambda a: c[2] - .004 + .016 * max(0, sin(a)) - .085 * max(0, -sin(a)) ** .7, 'hair', 'head', .004, 22, 5); o = [box('mount', 0, c[1] + half[1] + .008, c[2] + .062, .046, .012, .042, 'dark', .003), box('mount2', 0, c[1] + half[1] + .015, c[2] + .06, .026, .01, .024, 'steel', .002)]; [q.matrix_world.__setitem__(slice(None), (Matrix.Translation((C.hx, 0, 0)) @ q.matrix_world)[:]) for q in o]; [tag(q, 'head') for q in o]
        for s in (-1, 1): o = side('rail', [(-.075, .0), (.05, .018), (.056, .034), (-.07, .02)], .008, 'dark', .002); move(o, (C.hx + s * .1055, C.hy - .01, C.eye + .022)); tag(o, 'head')
        earcup(C, .096, C.hy - .018, C.eye - .012, 'poly', 'dark'); chinstrap(C, .084, C.hy + .004, C.eye - .03, (C.chin, C.cy), 'webd')
        g = rrect(.074, .029, .016, C.hx, C.eye + .002, 3); y = lambda q: C.gy - (np.atleast_2d(q)[:, 0] - C.hx) ** 2 * 7.5; pass
        gi = rrect(.066, .022, .013, C.hx, C.eye + .002, 3); fr = [[(x, y((x, v))[0] + a, v) for x, v in p] for p, a in ((g, -.012), (g, .016), (gi, .0165), (gi, .008))]; tag(add('goggle', *loft(fr, caps=False), 'gogg', .001), 'head'); [K_strap(C, s, C.eye + .004, .02, 'webd') for s in (-1, 1)]
        collar(K, C, C.J['neck'][2] - .06, C.chin + .012, (.1, .104), 'jacket', open_=.06); collar(K, C, C.J['neck'][2] - .04, C.chin - .004, (.07, .078), 'scarf', .01, open_=.022)
    return dict(tone=(.5, .27, .18), belt=z(384), zones=[], paint=dict(jacket=RIP((.05, .06, .078)), trousers=RIP((.05, .047, .046)), vest=('web', (.125, .102, .076)), webd=('web', (.045, .041, .036)), hair=('hair', (.03, .02, .014)), helmet=('armour', (.52, .49, .44)), teal=('paint', (.035, .23, .3)), plate=('armour', (.2, .19, .165)), boot=('leather', (.095, .075, .06)), sole=('rubber', (.03, .028, .026)), gogg=('poly', (.5, .5, .49)), scarf=('knit', (.13, .15, .155)), lens=('lens', (.09, .13, .15)),
        back=('leather', (.075, .063, .053)), palm=('suede', (.09, .073, .058)), pad=('poly', (.05, .046, .042))), gear=gear, boot=dict(top=z(780), mats_=('boot', 'sole', 'webd', 'boot2'), strap=(z(808),)), extra=dict(boot2=('leather', (.07, .057, .047))), sleeve=.0, leg=.004)
def K_strap(C, s, z, w, mat): tag(add('gstrap', *loft([[(C.hx + s * x, y, z + a * w / 2 + dz) for a, k in ((-1, 0), (1, 0))] + [(C.hx + s * (x + .003), y, z - a * w / 2 + dz) for a in (-1, 1)] for x, y, dz in ((.07, C.gy - .035, 0), (.088, C.hy + .05, .004), (.1, C.hy + .015, .01))]), mat), 'head')

def anvil(C):
    z = lambda py: (919 - py) * C.m; f, b = (lambda *a: box_f(C, *a)), (lambda *a: box_f(C, *a, back=True)); mir = lambda P: [(-x, y) for x, y in P[::-1]]
    def gear(K):
        A, sc = 'armour', 'spine,chest'; top = poly(C, [(-62, 166), (62, 166), (84, 184), (104, 214), (98, 246), (64, 274), (-64, 274), (-98, 246), (-104, 214), (-84, 184)]); ff = K.fit(top); K.panel('chest', top, A, 'chest', .012, .028, False, .009, .06, fit=ff, crown=.035, seg=2)
        wing = [(-110, 232), (-60, 279), (-74, 312), (-96, 312), (-112, 290)]; [K.panel('wing', poly(C, w), A, sc, .01, .02, False, .006, .06, crown=.008) for w in (wing, mir(wing))]
        K.panel('belly', poly(C, [(-50, 282), (52, 282), (40, 346), (-38, 346)]), A, 'spine', .012, .02, False, .007, .06, crown=.014, seg=2); K.panel('vestf', poly(C, [(-80, 170), (80, 170), (108, 240), (104, 330), (-104, 330), (-108, 240)]), 'web', sc, .003, .008, False, .003, .07)
        back = [(-60, 150), (60, 150), (82, 178), (98, 222), (106, 262), (88, 312), (66, 304), (42, 284), (-42, 284), (-66, 304), (-88, 312), (-106, 262), (-98, 222), (-82, 178)]; fb = K.fit(poly(C, back, True), True); K.panel('backp', poly(C, back, True), A, 'chest', .012, .026, True, .009, .06, fit=fb, crown=.015, seg=2); K.panel('vestb', poly(C, [(-80, 160), (80, 160), (100, 240), (96, 335), (-96, 335), (-100, 240)], True), 'web', sc, .003, .008, True, .003, .07)
        for x, y in ((-62, 252), (62, 252), (-70, 200), (70, 200)): p = C.f(x, y); K.panel('slot', rr(p[0] - .016, p[1] - .012, p[0] + .016, p[1] + .012, .004), 'dark', 'chest', .058 if y > 220 else .052, .005, False, .001, .05, fit=ff)
        for s in (-1, 1): h = K.t.ray_cast(Vector((s * .165, -.01, 3)), Vector((0, 0, -1))); K.ribbon('ostrap', [(s * .15, z(178), False), (np.array(h[0]) + [0, 0, .012], (0, 0, 1)), (s * .15, z(185), True)], 'orange', 'chest', .058, .014, .02); [K.pouch((s * .15 - .019, z(172), s * .15 + .019, z(190)), 'dark', 'chest', .012, bk, buckle=None, off=.045) for bk in (False, True)]
        n = C.J['neck']; g = [(z(168), .165, .15), (z(150), .16, .15), (z(122), .148, .142), (z(116), .142, .136)]; o = tag(add('gorget', *loft([[(C.hx * .5 + rx * cos(a), .005 + ry * sin(a), h - .032 * max(0, sin(a)) ** 2 + .012 * max(0, -sin(a))) for a in [2 * pi * i / 28 for i in range(28)]] for h, rx, ry in g], caps=False), A), 'chest'); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .018; m.offset = -1; m = o.modifiers.new('b', 'BEVEL'); m.width = .004; m.segments = 1; m.limit_method = 'ANGLE'; m.angle_limit = radians(50)
        for q, s in (('L', -1), ('R', 1)):
            j = C.J['arm' + q]; c = (s * .338, j[1] + .004, j[2] - .02); half = (.112, .125, .125); rim = lambda a, s=s: c[2] + .012 - .1 * max(0, s * cos(a)) ** .7 + .05 * max(0, -s * cos(a)); dome('pauldron', c, half, rim, A, 'shou' + q, .016, 22, 6, 2.5); rm = lambda a, s=s: rim(a) + .075; o = dome('paulband', c, (half[0] * 1.004, half[1] * 1.004, half[2] * 1.03), lambda a, s=s: c[2] + .078, 'orange', 'shou' + q, .017, 22, 4, 2.5)
            e, w = C.J['fore' + q], C.J['hand' + q]; d = w - e; [K.band('vst', e + d * t, -d, 'web', 'fore' + q, .034, .006, 16, .2) for t in (.2, .86)]; out_ = 0 if q == 'L' else pi; sg = 1 if q == 'L' else -1
            K.shell('vambf', e, w, [(.06, .5, .012), (.16, .95, .01), (.5, 1.05, .006), (.8, .95, .004), (.93, .6, .004)], A, 'fore' + q, out_ + sg * .95, .004, .012); K.shell('vambb', e, w, [(-.02, .4, .014), (.1, .85, .012), (.5, .95, .006), (.8, .85, .004), (.93, .5, .004)], A, 'fore' + q, out_ - sg * .95, .004, .012); K.shell('vtab', e, w, [(.1, .28, .014), (.24, .28, .012)], 'orange', 'fore' + q, out_ - sg * .8, .015, .004, 4); a = C.J['arm' + q]; K.band('ast', a + (e - a) * .62, a - e, 'web', 'arm' + q, .03, .005, 18, .2)
            thigh_strap(K, C, q, .36, 'web', 'dark', .036); side_bag(K, C, q, .36, (.1, .22), 'trousers', 'trousers', .045)
            oc = [(-.055, .1), (.055, .1), (.09, .06), (.09, -.045), (.055, -.095), (-.055, -.095), (-.09, -.045), (-.09, .06)]; knee(K, C, q, oc, 'orange', 'dark', .016, .03); jn = C.J['shin' + q]; y = K.fit([(jn[0] - .06, jn[2] - .06), (jn[0] + .06, jn[2] + .06)], False, 2); K.panel('kneetop', [(jn[0] + x * .72, jn[2] + v * .96) for x, v in oc], A, 'knee' + q, .032, .014, False, .005, .05, fit=y, crown=.026)
            F = C.J['foot' + q]; [K.band('gst', jn + (F - jn) * t, jn - F, 'web', 'shin' + q, .03, .007, 16, .2) for t in (.26, .7)]
            K.shell('greave', jn, F, [(.19, .55, .012), (.25, .98, .014), (.45, 1.05, .01), (.62, .95, .006), (.84, .72, .006)], A, 'shin' + q, pi / 2, .006, .015, 7); K.shell('shinridge', jn, F, [(.24, .3, .014), (.32, .42, .014), (.6, .36, .008), (.8, .3, .006)], A, 'shin' + q, pi / 2, .02, .008, 4)
            K.shell('calf', jn, F, [(.16, .62, .004), (.22, .8, .006), (.45, .82, .004), (.66, .7, .004), (.76, .5, .004)], A, 'shin' + q, -pi / 2, .006, .013, 7)
        collar(K, C, n[2] - .05, C.chin + .012, (.088, .092), 'web', .008, open_=.05); belt(K, C, z(384), .085, 'pouchm', 'steel'); [K.pouch(f(a, 350, c, 418), 'pouchm', 'hips', .05, flap='pouchm', off=.009) for a, c in ((-136, -107), (-103, -72), (72, 103), (107, 138))]; [K.pouch(b(a, 350, c, 418), 'pouchm', 'hips', .045, True, flap='pouchm', off=.009) for a, c in ((-128, -94), (-90, -54), (54, 88), (92, 128))]
        c = (C.hx, C.hy - .008, C.eye + .02); half = (.106, .126, z(14) - c[2]); rim = lambda a: c[2] + .014 - .085 * min(1, max(0, 1.25 - 1.6 * max(0, sin(a)) ** 1.5)); dome('helmet', c, half, rim, A, 'head', .011, 30, 8); dome_strip('stripe', c, half, -.026, .026, 'orange', .0135); dome('brow', c, (.1, .12, half[2] - .008), lambda a: rim(a) - .005, 'dark', 'head', .004, 30, 3)
        for s in (-1, 1): [tag(move(o, (C.hx + s * .112, C.hy - .012, C.eye - .012), (0, 0, 0), (s, 1, 1.2)), 'head') for o in (lathe('disc', [(-.006, .036), (.008, .036), (.013, .03)], 'orange', (0, 0, 0), 'x', 16, .001), lathe('disc2', [(.01, .02), (.018, .02), (.02, .016)], 'dark', (0, 0, 0), 'x', 12, .001))]
    return dict(tone=(.105, .05, .03), belt=z(384), zones=[], ease=.02, arm=.02, legs=.022, inner=.055, window=(.068, -.13, .03), paint=dict(armour=('armour', (.46, .32, .19)), orange=('paint', (.52, .2, .02)), jacket=RIP((.07, .068, .045)), trousers=RIP((.062, .064, .046)), web=('web', (.05, .042, .032)), pouchm=('leather', (.085, .062, .045)), boot=('leather', (.07, .055, .044)), sole=('rubber', (.035, .03, .026)),
        back=('leather', (.08, .055, .04)), palm=('suede', (.09, .065, .048)), pad=('leather', (.055, .04, .032)), cuff=RIP((.05, .048, .034))), gear=gear, boot=dict(top=.27, mats_=('boot', 'sole', 'web', 'boot2'), plate='armour', size=1.13), extra=dict(boot2=('leather', (.05, .042, .036))), sleeve=.012, leg=.008)
def mender(C):
    z = lambda py: (919 - py) * C.m; f, b = (lambda *a: box_f(C, *a)), (lambda *a: box_f(C, *a, back=True))
    def gear(K):
        plate = poly(C, [(-36, 192), (38, 192), (48, 214), (66, 246), (66, 340), (-64, 340), (-64, 246), (-48, 214)]); bp = poly(C, [(-40, 170), (44, 170), (54, 200), (54, 342), (-52, 342), (-52, 200)], True)
        ff, fb = carrier(K, C, plate, bp, 'cream', 'cream2', [(-.08, .08, z(252), z(270), 1, False), (-.092, .092, z(338), z(234), 6, True)], [(.092, z(222), False), (.1, z(180), False), (.104, z(158), False), (.1, z(165), True), (.088, z(195), True)], (z(312), .108), 'tan'); up = lambda q: ff(q) + .024
        K.panel('patch', poly(C, [(-26, 208), (29, 208), (29, 245), (-26, 245)]), 'green2', 'chest', .029, .004, False, .001, .05, fit=ff); K.panel('patchb', poly(C, [(-36, 192), (33, 192), (33, 227), (-36, 227)], True), 'green2', 'chest', .031, .004, True, .001, .05, fit=fb)
        for a, c, m in ((-86, -62, 'cream'), (-56, -20, 'cream'), (-13, 28, 'green2'), (37, 72, 'cream')): K.pouch(f(a, 272, c, 342), m, 'spine,chest', .04, y=up if abs(a) < 80 else None, flap=m, buckle='tan', off=0 if abs(a) < 80 else .014)
        [K.pouch(f(a, 284, c, 340), 'cream', 'spine,chest', .03, flap='tan', off=.013, buckle='tan') for a, c in ((74, 88),)]; [K.pouch(b(a, 284, c, 340), 'cream', 'spine,chest', .026, True, flap='cream', off=.012, buckle='tan') for a, c in ((-86, -60), (60, 86))]
        belt(K, C, z(355), .036, 'tan', 'steel', 'spine,hips'); K.panel('zip', poly(C, [(-3, 368), (3, 368), (3, 408), (-3, 408)]), 'dark', 'hips', .002, .003, False, 0, .05)
        for q in 'LR':
            if q == 'L': thigh_strap(K, C, q, .2, 'tan', 'cream2', .036); thigh_strap(K, C, q, .38, 'tan', 'cream2', .036); M, d = side_bag(K, C, q, .2, (.1, .2), 'cream', 'cream2', .055, .004); [(setattr(o, 'matrix_world', M @ o.matrix_world), tag(o, 'thighL')) for o in [box('gb', 0, d + .004, v, .06, .006, .028, 'green2', .001) for v in (-.065, -.02)]]
            else: side_bag(K, C, q, .24, (.085, .18), 'trousers', 'trousers', .032)
            knee(K, C, q, [(-.036, .078), (.036, .078), (.052, .06), (.054, .02), (.045, -.01), (.052, -.05), (.036, -.088), (-.036, -.088), (-.052, -.05), (-.045, -.01), (-.054, .02), (-.052, .06)], 'cream', 'rubber', web='tan')
            s = -1 if q == 'L' else 1; a, e = C.J['arm' + q], C.J['fore' + q]; d = unit(e - a); p = a + (e - a) * .34; n = unit(np.array([s, .2, 0]) - d * (d @ [s, .2, 0])); h = K.t.ray_cast(Vector(p), Vector(n), .2); x = np.cross(d, n); Mx = Matrix([[*r, v] for r, v in zip(np.stack([x, n, -d], 1), h[0] if h[0] else p + n * .06)] + [[0, 0, 0, 1]])
            for o in (box('spocket', 0, .005, 0, .056, .012, .09, 'green2', .004), box('sflap', 0, .012, .03, .058, .004, .026, 'jacket', .002)): o.matrix_world = Mx @ o.matrix_world; tag(o, 'arm' + q)
        c = (C.hx, C.hy - .012, C.eye + .03); half = (.098, .12, z(14) - c[2]); rim = lambda a: c[2] + .002 + .03 * max(0, sin(a)) ** 2 - .05 * max(0, -sin(a)) ** .8; dome('helmet', c, half, rim, 'cream'); dome_strip('stripe', c, half, -.026, .026, 'green2'); dome('hair', (c[0], c[1] + .004, c[2]), (.087, .102, half[2] * .9), lambda a: c[2] - .004 + .016 * max(0, sin(a)) - .075 * max(0, -sin(a)) ** .7, 'hair', 'head', .004, 22, 5)
        tag(move(lathe('bun', [(-.04, .008), (-.034, .024), (-.012, .036), (.012, .036), (.03, .024), (.036, .008)], 'hair', (0, 0, 0), 'y', 14), (C.hx, C.hy - .128, z(106))), 'head'); o = [box('mount', 0, c[1] + half[1] + .008, c[2] + .05, .05, .012, .05, 'green2', .004), box('mount2', 0, c[1] + half[1] + .014, c[2] + .05, .03, .008, .03, 'dark', .003)]; [tag(move(q, (C.hx, 0, 0)), 'head') for q in o]
        for s in (-1, 1): o = side('rail', [(-.07, -.004), (.056, .016), (.06, .036), (-.064, .02)], .008, 'cream2', .002); move(o, (C.hx + s * .1045, C.hy - .01, C.eye + .026)); tag(o, 'head')
        earcup(C, .096, C.hy - .012, C.eye - .012, 'green3', 'dark', .037, True); chinstrap(C, .083, C.hy + .01, C.eye - .025, (C.chin, C.cy), 'cream2'); collar(K, C, C.J['neck'][2] - .05, C.chin + .004, (.088, .092), 'jacket', open_=.032); tag(box('zip2', 0, C.J['neck'][1] + .1, C.J['neck'][2] - .012, .006, .006, .07, 'dark', 0), 'neck')
    return dict(tone=(.4, .16, .085), belt=z(405), zones=[(0, .16, z(405), z(362), 'cream3')], ease=.014, arm=.011, legs=.012, bands=[(.0, .5, 5, 15, 'cream3')], paint=dict(jacket=RIP((.075, .092, .055)), trousers=RIP((.062, .072, .05)), cream=('web', (.47, .42, .33)), cream2=('web', (.4, .355, .275)), cream3=RIP((.5, .46, .385)), tan=('web', (.2, .175, .115)), green2=RIP((.06, .08, .045)), green3=('poly', (.05, .06, .045)), hair=('hair', (.012, .009, .008)), boot=('leather', (.13, .09, .06)), sole=('rubber', (.05, .042, .036)),
        back=('leather', (.48, .46, .42)), palm=('suede', (.36, .34, .31)), pad=('poly', (.07, .07, .07)), web=('web', (.4, .37, .31))), gear=gear, boot=dict(top=z(788), mats_=('boot', 'sole', 'dark', 'boot2'), size=.92), extra=dict(boot2=('leather', (.1, .07, .048))), sleeve=0, leg=.002, spinch=(.62,))
def cipher(C):
    z = lambda py: (919 - py) * C.m; f, b = (lambda *a: box_f(C, *a)), (lambda *a: box_f(C, *a, back=True))
    def gear(K):
        X = lambda dx, py, bk=False: (*(C.b if bk else C.f)(dx, py), bk)
        for A, B in (([(-62, 158), (-34, 196), (0, 232), (40, 262), (80, 296)], [(-70, 158), (-36, 196), (0, 234), (40, 270), (80, 300)]), ([(62, 158), (34, 196), (4, 232), (-40, 270), (-80, 308)], [(62, 158), (34, 196), (0, 234), (-40, 272), (-80, 308)])):
            h = K.t.ray_cast(Vector((C.f(A[0][0], 0)[0], -.01, 3)), Vector((0, 0, -1))); top = (np.array(h[0]) + [0, 0, .003], (0, 0, 1)); s0 = 1 if A[0][0] < 0 else -1; bk = B if (B[0][0] > 0) == (s0 > 0) else [(-x, y) for x, y in B]; K.ribbon('harness', [X(*p) for p in A[::-1]] + [top] + [X(*p, True) for p in bk], 'webk', 'spine,chest,clavL,clavR', .042, .006, .003, 2)
        q = C.f(-4, 230); K.panel('hub', rr(q[0] - .036, q[1] - .02, q[0] + .036, q[1] + .02, .006), 'dark', 'chest', .012, .01, False, .003, .05, order=1); q = C.b(0, 234); K.panel('hubb', [(q[0] + .05 * cos(a), q[1] + .045 * sin(a)) for a in [i * pi / 3 for i in range(6)]], 'dark', 'chest', .012, .014, True, .004, .06, order=1)
        for v in (z(182), z(205)): [K.pouch((s * .098 - .02, v - .013, s * .098 + .02, v + .013), 'dark', 'chest', .01, buckle=None, off=.01) for s in (1,)]
        M = K.pouch(f(39, 194, 76, 246), 'poly', 'chest', .028, buckle=None, off=.008); o = [box('led', x, .0295, v, .007, .003, .007, 'glow', 0) for x in (-.024, .024) for v in (-.03, .034)] + [box('screen', 0, .029, .004, .034, .003, .05, 'dark', .001)]; [(setattr(q, 'matrix_world', M @ q.matrix_world), tag(q, 'chest')) for q in o]
        for dx in (0, 14): P = [X(48 + dx, 246), X(46 + dx, 262), X(58 + dx, 276), X(74, 288)]; pts = [(p[0], (K.hit(p[0], p[1]) or .1) + .012, p[1]) for p in P]; tag(tube('wire', pts, .0026, 'glow' if dx else 'purple', 6), 'spine,chest')
        K.panel('zip', poly(C, [(-3, 150), (3, 150), (3, 396), (-3, 396)]), 'dark', 'spine,chest,hips', .002, .003, False, 0, .04); c0 = np.array([0, C.J['spine'][1], z(384)]); K.band('hem', c0, (0, 0, 1), 'purpled', 'hips,spine', .05, .005, 30, .4, .002)
        e, w = C.J['foreL'], C.J['handL']; d = w - e; K.band('dev', e + d * .62, -d, 'webk', 'foreL', .07, .006, 16, .14); K.buckle(pi * .75, (.062, .095), 'poly', 'foreL', 'purple'); p, n, dd = K.last(pi * .75); x = np.cross(dd, n); Mx = Matrix([[*r, v] for r, v in zip(np.stack([x, n, dd], 1), p)] + [[0, 0, 0, 1]]); [(setattr(o, 'matrix_world', Mx), tag(o, 'foreL')) for o in (box('dv', 0, .012, 0, .05, .014, .08, 'poly', .003), box('dvs', 0, .02, .008, .034, .003, .042, 'purple', .001), box('dvl', 0, .0215, -.028, .03, .002, .005, 'glow', 0))]
        for q in 'LR': thigh_strap(K, C, q, .2 if q == 'R' else .3, 'webk', 'dark', .034); side_bag(K, C, q, .18, (.075, .17), 'webk', 'webk', .036, .003); s = -1 if q == 'L' else 1; K.ribbon('hang', [(s * .13, z(400), False), (s * .145, z(425), False), (s * .158, z(455), False)], 'webk', 'hips,thigh' + q, .024, .004, .003); knee(K, C, q, [(-.032, .08), (.032, .08), (.052, .04), (.05, -.03), (.026, -.08), (-.026, -.08), (-.05, -.03), (-.052, .04)], 'mask', 'dark', crown=.026, web='webk')
        # mask, lenses and hood
        cy, cz = C.hy + .012, z(90); tag(move(lathe('maskm', [(-.1, .02), (-.088, .044), (-.055, .06), (-.02, .071), (.02, .075), (.055, .072), (.085, .054), (.1, .02)], 'mask', (0, 0, 0), 'z', 24), (C.hx, cy, cz), (0, 0, 0), (1, 1.32, 1)), 'head'); surf = lambda dx, py: cy + 1.32 * (max(0, np.interp((919 - py) * C.m - cz, [-.1, -.055, .02, .055, .1], [.02, .06, .075, .072, .02]) ** 2 - (dx * C.m) ** 2)) ** .5
        for dx, py in ((0, 64), (-13.5, 86), (13.5, 86)): p = C.f(dx, py); y = surf(dx, py); [tag(o, 'head') for o in (lathe('lring', [(-.012, .0155), (.005, .0155), (.0065, .0135), (.003, .0115)], 'dark', (C.hx + p[0], y, p[1]), 'y', 16, .0006), lathe('leye', [(-.01, .0118), (.003, .0112), (.0055, .006)], 'glow', (C.hx + p[0], y, p[1]), 'y', 12))]
        for s in (-1, 1): tag(add('cheek', *loft([[(C.hx + s * (x + k), surf(x / C.m, (919 - 0) - v / C.m) + o_ + e, v) for k, e in ((-.0015, -.004), (-.0015, .001), (.0025, 0), (.0025, -.005))] for x, v, o_ in ((.012, cz - .075, .002), (.03, cz - .04, .003), (.05, cz + .0, .003), (.055, cz + .04, .002))]), 'dark'), 'head')
        R = []; N = 19
        for y, w, top, bot in ((.112, .099, z(27), z(106)), (.12, .109, z(18), z(108)), (.09, .117, z(13.5), z(108)), (.03, .121, z(13.5), z(108)), (-.04, .117, z(19), z(108)), (-.095, .1, z(38), z(106)), (-.128, .072, z(60), z(110)), (-.142, .04, z(78), z(108)), (-.148, .012, z(90), z(104))):
            row = []; dn = .06 if y > -.1 else .045 if y > -.14 else .003
            for i in range(N): a = -.55 + (pi + 1.1) * i / (N - 1); u, v = cos(a), sin(a); row.append((C.hx + w * u * (1 if v > 0 else 1 - .22 * v * v), C.hy + y - max(0, 1 - max(v, 0)) * .03 * (y > .05), bot + (top - bot) * (v if v > 0 else 0) + (v / .523 * dn if v < 0 else 0)))
            R.append(row)
        o = tag(add('hood', *loft(R, close=False, caps=False), 'purple'), 'head'); tag(add('nape', *loft([[(C.hx + x * k, C.hy + y, v) for x, y in ((.06, -.1), (.058, -.122), (.03, -.142), (0, -.15), (-.03, -.142), (-.058, -.122), (-.06, -.1))] for v, k in ((z(140), 1), (z(104), 1), (z(84), .8), (z(72), .5))]), 'purple'), 'head'); m = o.modifiers.new('sub', 'SUBSURF'); m.levels = m.render_levels = 1; m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .008; m.offset = 1; dome_c = [r[N // 2] for r in R[:6]]; tag(add('hoodband', *loft([[(x + s * .036 * (1 - i / 9), y + (.012 if i == 0 else 0), zz + k) for s, k in ((-1, .004), (-1, .0085), (1, .0085), (1, .004))] for i, (x, y, zz) in enumerate(dome_c)]), 'jacket'), 'head')
        n = C.J['neck']; o = tag(add('cape', *loft([[(C.hx * .6 + rx * cos(a), y0 + ry * sin(a), h - .03 * max(0, sin(a)) + .012 * abs(cos(a))) for a in [2 * pi * i / 28 for i in range(28)]] for h, rx, ry, y0 in ((n[2] - .062, .155, .112, -.005), (n[2] - .02, .135, .106, -.006), (n[2] + .03, .112, .1, -.004), (n[2] + .055, .1, .094, -.002))], caps=False), 'jacket'), 'chest,neck'); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .007; collar(K, C, n[2] - .05, C.chin + .002, (.078, .084), 'jacket', open_=.028)
    return dict(tone=None, belt=z(400), zones=[(.125, 1, z(205), 3, 'purple'), (0, .115, z(385), z(236), 'purpled')], ease=.018, arm=.012, legs=.012, bands=[(0, .4, -5, 5, 'purple'), (.6, .88, -4, 5, 'purple')], paint=dict(jacket=RIP((.032, .03, .032)), trousers=RIP((.036, .034, .035)), purple=RIP((.062, .042, .092)), purpled=RIP((.045, .034, .056)), webk=('web', (.02, .02, .021)), mask=('poly', (.012, .012, .013)), glow=('glow', (.32, .07, 1.0)), boot=('leather', (.022, .021, .022)), sole=('rubber', (.03, .028, .028)),
        back=('leather', (.02, .02, .021)), palm=('suede', (.026, .025, .026)), pad=('poly', (.03, .03, .032)), rubber=('rubber', (.09, .045, .17)), web=('web', (.022, .022, .023))), gear=gear, boot=dict(top=z(785), mats_=('boot', 'sole', 'webk', 'boot2')), extra=dict(boot2=('leather', (.03, .028, .03))), sleeve=.0, leg=.002, lit=True)

MALE = [(M_ + 'caucasian-male-young', 1)]
CLASSES = dict(kestrel=(kestrel, (1.86, 17, (338.5, 934), MALE + [(G_ + 'male-young-averagemuscle-averageweight', .35), (G_ + 'male-young-maxmuscle-averageweight', .65)])), anvil=(anvil, (2.02, 12, (312, 959), [(M_ + 'african-male-young', 1), (G_ + 'male-young-maxmuscle-averageweight', .35), (G_ + 'male-young-maxmuscle-maxweight', .65)])),
    mender=(mender, (1.79, 12, (351, 923), [(M_ + 'african-female-young', 1), (G_ + 'female-young-averagemuscle-averageweight', .4), (G_ + 'female-young-maxmuscle-averageweight', .6)])), cipher=(cipher, (1.83, 15, (330.5, 946.5), [(M_ + 'asian-male-young', 1), (G_ + 'male-young-averagemuscle-averageweight', .7), (G_ + 'male-young-averagemuscle-minweight', .3)])))
COMMON = dict(knit=('knit', (.03, .03, .031)), web=('web', (.05, .047, .042)), steel=('steel', (.3, .3, .29)), dark=('dark', (.022, .023, .025)), poly=('poly', (.035, .035, .036)), rubber=('rubber', (.018, .018, .019)))
def build(src, kind):
    make, a = CLASSES[kind]; col = clear('Crew ' + kind); C = Crew(src, kind, *a); C.grids, C.skin = {}, {}; H = C.old[0]; hw = C.old[3][:, ix('head')] > .6; V = H[hw]
    S = make(C) if False else None; mid = V[np.abs(V[:, 0] - np.median(V[:, 0])) < .012]; C.hx = float(np.median(V[:, 0])); C.hy = float((V[:, 1].max() + V[:, 1].min()) / 2 - .01); C.eye = (919 - dict(kestrel=88, anvil=75, mender=80, cipher=85)[kind]) * C.m; C.chin = (919 - dict(kestrel=142, anvil=128, mender=134, cipher=130)[kind]) * C.m
    e = V[(np.abs(V[:, 2] - C.eye) < .02) & (np.abs(V[:, 0] - C.hx) < .05)]; C.gy = float(e[:, 1].max()); c = V[(np.abs(V[:, 2] - C.chin) < .02) & (np.abs(V[:, 0] - C.hx) < .02)]; C.cy = float(c[:, 1].max()) if len(c) else C.gy
    S = make(C); C.tuck = S.get('tuck', .93); C.sheet = bpy.data.images.load(HERE + f'/sheets/{C.kind}.png', check_existing=True).size[:]; C.tall = a[0]; C.drawn = dict(kestrel=(341.5, 1.2, 34), anvil=(313.2, .4, 32.4), mender=(353, 3, 36), cipher=(0, 0, 30))[kind]; C.ipd = C.drawn[2] * C.m; # drawn face: middle, eye drop, eye spacing in pixels
    C.window = S.get('window', (.056, -.1, .03)); PAL = {**COMMON, **S.get('extra', {}), **S['paint']}; PAL.setdefault('cuff', PAL['jacket']); PAL.setdefault('strap', PAL['web']); PAL.setdefault('sleeve', PAL['jacket']); arms_need = {k: PAL.get(k, PAL['dark']) for k in arms.PAINT}; palette({**arms_need, **PAL}, S.get('texel', 1.6)); face_paint(C, S['tone']) if S.get('tone') else 0
    body = core(C, S.get('ease', .019), S['belt'], 'jacket', 'trousers', C.J['thighL'][2] - .16, zones=S['zones']); groups(body, C.skin['core'])
    for i, q in enumerate('LR'):
        J = C.J; mir = q == 'R'; a, e, h = J['arm' + q], J['fore' + q], J['hand' + q]; o = limb(C, 'sleeve' + q, [a + (e - a) * .16, e, h - unit(h - e) * .012], None, S.get('sleevemat', 'jacket'), ['arm' + q, 'fore' + q], ('arm', dict(steps=C.steps), 7 + 23 * i, mir), 0, S.get('arm', .014), [(0, -.012), (.14, .004), (.5, .004 + S['sleeve']), (.86, .006), (1, .0)], pinch=S.get('spinch', (.33, .62))); recolour(o, S.get('bands', ()), mir); groups(o, C.skin['sleeve' + q])
        t, k, f = J['thigh' + q], J['shin' + q], J['foot' + q]; top = S['boot']['top']; end = k + (f - k) * (k[2] - top + .012) / (k[2] - f[2]); o = limb(C, 'leg' + q, [t + (k - t) * .07, k, end], None, 'trousers', ['thigh' + q, 'shin' + q], ('leg', dict(steps=C.steps, seed=9, length=.62, r0=.05, r1=.08, slack=1.16, ease=1.1), 11 + 29 * i, mir), 0, S.get('legs', .015), [(0, -.016), (.13, .003), (.35, .006 + S['leg']), (.6, .006), (.8, .008 + S['leg']), (.95, .012), (1, .002)], pinch=S.get('lpinch', (.13, .5, .7)), inner=S.get('inner', .018));  groups(o, C.skin['leg' + q])
    soft = [body] + [o for o in kit.parts if 'grid' in o]; K = Kit(C, soft); hd = head(C, S['tone'], None, S.get('head', 2400)) if S.get('tone') else None; groups(hd, C.skin['head']) if hd else 0; pick(body); m = body.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 1700 / tris(body)); bpy.ops.object.modifier_apply(modifier='d'); recut(body.data, S['belt'], 'jacket', 'trousers', S['zones'])
    S['gear'](K); boots(C, None, **S['boot']); gloves(C, Human(src, [('macrodetails/caucasian-male-young', 1)]), S.get('cuffs', ('back', 'web'))); keep = [body] + [hd] * bool(hd); n0 = {o: 1 for o in kit.parts if 'grid' in o}
    hard = finish([o for o in kit.parts if 'grid' not in o], True) if True else 0; grids = [o for o in n0]
    big = {}
    for o in hard: big[o.name.split('.')[0]] = big.get(o.name.split('.')[0], 0) + tris(o)
    print(sorted(big.items(), key=lambda q: -q[1])[:16])
    for o in hard: pick(o); m = o.modifiers.new('p', 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = radians(3); m.delimit = {'MATERIAL', 'SHARP'}; bpy.ops.object.modifier_apply(modifier='p')
    soft_ = sum(map(tris, keep + grids)); fix = [o for o in hard if o.name.split('.')[0] in ('helmet', 'stripe', 'brow', 'hair', 'pauldron', 'paulband', 'chest', 'backp', 'gloveL', 'gloveR')]; k = (24500 - soft_ - sum(map(tris, fix))) / sum(tris(o) for o in hard if o not in fix); print('thin', round(k, 2))
    for o in hard:
        if k < 1 and o not in fix and tris(o) > 60: pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = k * .99; bpy.ops.object.modifier_apply(modifier='d')
    for low in (30, 12): # small parts first, then the smallest
        pool = [o for o in hard if o not in fix and tris(o) > low]; over = soft_ + sum(map(tris, hard)) - 24900
        if over > 0:
            for o in pool: pick(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = max(.5, 1 - over / sum(map(tris, pool)) - .02); bpy.ops.object.modifier_apply(modifier='d')
    for o in hard: groups(o, bone_weights(C, o))
    out = keep + grids + hard; print(kind, 'tris', sum(map(tris, out)), 'core', tris(body), 'cloth', sum(map(tris, grids)), 'gear', sum(map(tris, hard)), flush=True); return C, S, body, hd, grids, hard
def recolour(o, bands, mir): # bands: (from, to, first side, last side, paint), along the sleeve and round it in twentieths; 0 faces out, 5 or 15 the front
    for t0, t1, a0, a1, m in bands:
        o.data.materials.append(mats[m]['m']); k = len(o.data.materials) - 1
        for p in o.data.polygons:
            r, c = divmod(p.index, 20)
            if t0 <= r / 37 <= t1 and ((9 - c if mir else c) - a0) % 20 < a1 - a0: p.material_index = k
    if bands: seams(o.data, .008)
def groups(o, W):
    o.vertex_groups.clear(); W = np.asarray(W); top = np.sort(W, 1)[:, -4][:, None]; W = np.where(W >= np.maximum(top, .02), W, 0); W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
    for i, n in enumerate(BONES): g = o.vertex_groups.new(name=n); [g.add([int(v)], float(W[v, i]), 'REPLACE') for v in np.nonzero(W[:, i])[0]]
def bone_weights(C, o):
    P = np.array([v.co[:] for v in o.data.vertices]); W = np.zeros((len(P), 19)); b = o.get('bone', '')
    if b[:4] == 'shou': W[:, ix('clav' + b[-1])] = W[:, ix('arm' + b[-1])] = .5
    elif b[:4] in ('boot', 'knee', 'elbo'):
        q = b[-1]; lo, hi, j, r = dict(boot=('foot', 'shin', C.J['foot' + q], .05), knee=('shin', 'thigh', C.J['shin' + q], .09), elbo=('fore', 'arm', C.J['fore' + q], .06))[b[:4]]; k = np.clip((P[:, 2] - j[2] + (0 if b[:4] != 'boot' else .02)) / r / 2 + .5, 0, 1); k = k * k * (3 - 2 * k); W[:, ix(hi + q)], W[:, ix(lo + q)] = k, 1 - k
    elif b in BONES: W[:, ix(b)] = 1
    else: # one weight per part where it is small, so plates and pouches stay stiff
        W = C.weights(P, b.split(',') if b else None, 24)
        if np.ptp(P, 0).max() < .16: W[:] = W.mean(0)
    return W

def relief(C, o, img, col, size): # the settled folds, written into the baked pictures of a sleeve or leg
    X = C.grids[o['grid']]; nv, nu = X.shape[:2]; st = 3; wrap = lambda A: np.concatenate([A, A[:, :1]], 1); nrm = lambda A: A / np.maximum(np.linalg.norm(A, axis=-1, keepdims=True), 1e-9); du, dv = np.roll(X, -1, 1) - np.roll(X, 1, 1), np.gradient(X, axis=0); N = nrm(np.cross(du, dv)); N = N * np.sign((N * (X - X.mean(1, keepdims=True))).sum()); lap = (np.roll(X, 3, 1) + np.roll(X, -3, 1) - 2 * X); lap[4:-4] += X[8:] + X[:-8] - 2 * X[4:-4]; cav = (lap * N).sum(2) / .006
    lay = o.data.uv_layers['UVMap'].data; n, m = nu // st, len(range(0, nv, st)); a = lambda r, c, k: np.array(lay[o.data.polygons[r * n + c].loop_indices[k]].uv); P = o.data.polygons[0]; co = {tuple(np.round(o.data.vertices[v].co, 5)): l for v, l in zip(P.vertices, P.loop_indices)}; at = lambda r, c: co[tuple(np.round(Vector(X[r * st, c * st]), 5))]
    o0, u1, v1 = (np.array(lay[at(*q)].uv) for q in ((0, 0), (0, 1), (1, 0))); U, V = (u1 - o0) * n, (v1 - o0) * (m - 1); c = np.array([o0, o0 + U, o0 + V, o0 + U + V]) * size; x0, y0 = np.floor(c.min(0)).astype(int); x1, y1 = np.ceil(c.max(0)).astype(int); gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); p = np.stack([gx + .5, gy + .5], -1) / size - o0; inv = np.linalg.inv(np.stack([U, V], 1)); q = p @ inv.T; s, t = np.clip(q[..., 0], 0, 1), np.clip(q[..., 1], 0, 1)
    def bil(A, s, t): r, c = t * (A.shape[0] - 1), s * (A.shape[1] - 1); r0, c0 = np.minimum(r.astype(int), A.shape[0] - 2), np.minimum(c.astype(int), A.shape[1] - 2); fr, fc = (r - r0)[..., None], (c - c0)[..., None]; return (A[r0, c0] * (1 - fc) + A[r0, c0 + 1] * fc) * (1 - fr) + (A[r0 + 1, c0] * (1 - fc) + A[r0 + 1, c0 + 1] * fc) * fr
    vv = t * (m - 1) * st / (nv - 1); L, LN = wrap(X[::st, ::st]), wrap(N[::st, ::st]); nh, nl = nrm(bil(wrap(N), s, vv)), nrm(bil(LN, s, t)); T, B = np.roll(L, -1, 1) - L, np.gradient(L, axis=0); T[:, -1] = T[:, 0]; g = np.linalg.inv(np.stack([U, V], 1)); Tu, Tv = T * n, B * (m - 1); T, B = Tu * g[0, 0] + Tv * g[1, 0], Tu * g[0, 1] + Tv * g[1, 1]; T, B = nrm(bil(T, s, t)), nrm(bil(B, s, t)); d = np.stack([(nh * T).sum(-1) - (nl * T).sum(-1), (nh * B).sum(-1) - (nl * B).sum(-1)], -1)
    I = img[y0:y1, x0:x1]; b = I[..., :3] * 2 - 1; b[..., :2] += d * .7; I[..., :3] = nrm(b) * .5 + .5; k = bil(wrap(cav)[..., None], s, vv); col[y0:y1, x0:x1, :3] *= np.clip(1 - k * .16, .78, 1.1)
def whole(src, out, kind, size=2048, samples=6, steps=700):
    Crew.steps = steps; C, S, body, hd, grids, hard = build(src, kind); objs = [body] + [hd] * bool(hd) + grids + hard
    for o in objs:
        u = o.data.uv_layers.get('UVMap') or o.data.uv_layers.new(name='UVMap'); o.data.uv_layers.active = u; u.active_render = True
    J = join(hard, 'hard'); J.data.uv_layers.active = J.data.uv_layers['UVMap']; soft = [body] + [hd] * bool(hd)
    for o in soft + [J]: # faces without area would get endless islands
        bm = bmesh.new(); bm.from_mesh(o.data); n = len(bm.faces); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:]); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-10], context='FACES_ONLY'); print(o.name, 'empty faces', n - len(bm.faces)); bm.to_mesh(o.data); bm.free()
    unwrap(soft + [J], 62, .0015); pick(*soft, J, *grids); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in soft + [J] + grids:
        l = o.data.uv_layers['UVMap'].data; a = np.zeros(len(l) * 2, 'f4'); l.foreach_get('uv', a); bad = ~np.isfinite(a) | (np.abs(a) > 100); print(o.name, 'bad uv', int(bad.sum())); a[bad] = 0; l.foreach_set('uv', a)
    pick(*soft, J, *grids); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0015, rotate=False); bpy.ops.object.mode_set(mode='OBJECT')
    parts_ = soft + grids + [J]; F = bake(parts_, kind, size, samples, bool(S.get('lit'))); ims = {k: bpy.data.images[f'{kind}-{k}'] for k in ('color', 'normal')}; px = {}
    for k, I in ims.items(): a = np.zeros(size * size * 4, 'f4'); I.pixels.foreach_get(a); px[k] = a.reshape(size, size, 4)
    for g in grids: relief(C, g, px['normal'], px['color'], size)
    for k, I in ims.items(): I.pixels.foreach_set(np.clip(px[k], 0, 1).ravel()); I.update(); I.pack()
    I = bpy.data.images[f'{kind}-orm']; I.scale(size // 2, size // 2); I.pack()
    for o in parts_:
        if 'sheet' in o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers['sheet'])
    hi = join(parts_, kind); [hi.data.attributes.remove(hi.data.attributes[n]) for n in ('rest', 'seam', 'tint') if n in hi.data.attributes]; lo = hi.copy(); lo.data = hi.data.copy(); kit.COL.objects.link(lo); lo.name = lo.data.name = kind + '_far'; pick(lo); m = lo.modifiers.new('d', 'DECIMATE'); m.ratio = 9000 / tris(lo); bpy.ops.object.modifier_apply(modifier='d'); [o.data.validate() for o in (hi, lo)]
    A = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', A); kit.COL.objects.link(rig); pick(rig); bpy.ops.object.mode_set(mode='EDIT'); E = {}
    for n in BONES: e = E[n] = A.edit_bones.new(n); e.head = C.J[n]; e.tail = C.J[n] + np.array([0, 0, .06]); e.parent = E.get(PARENT.get(n))
    bpy.ops.object.mode_set(mode='OBJECT'); rig['hand'] = json.dumps(C.hand_raw); rig['joints'] = json.dumps({k: [round(float(q), 4) for q in (v[0], v[2], -v[1])] for k, v in C.J.items()})
    for o in (hi, lo): o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig
    export([rig, hi, lo], f'{out}/{kind}.glb', 82, export_skins=True, export_extras=True); print(kind, 'done', tris(hi), tris(lo), flush=True)
if __name__ == '__main__' and '--' in sys.argv: kit.scene(); whole(*sys.argv[sys.argv.index('--') + 1:][:3])
