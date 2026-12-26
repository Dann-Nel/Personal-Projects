"""First-person gloves, sleeves and grapple launcher: assets/models/arms.glb. The gloves are closed around assets/models/rifle.glb.
Usage: blender -b -P arms.py -- <ara3d-data/package/assets> <roofline/assets/models>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit; from kit import *
from mathutils.bvhtree import BVHTree
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
FING = [f'finger{f}-{j}' for f in range(1, 6) for j in (1, 2, 3)]
PAINT = dict(back=('leather', (.07, .065, .058)), palm=('suede', (.21, .145, .09)), pad=('poly', (.03, .031, .032)), knit=('knit', (.03, .032, .034)), strap=('web', (.045, .046, .043)), sleeve=('cloth', (.082, .082, .08)), cuff=('cloth', (.056, .057, .058)),
    shell=('armour', (.5, .5, .47)), guard=('worn', (.5, .49, .45)), dark=('dark', (.02, .021, .022)), steel=('steel', (.3, .3, .29)), teal=('paint', (.0, .42, .4)), glow=('glow', (.05, .85, .78)), rubber=('rubber', (.016, .016, .017)))

def hand(H): # the left hand, fingers up, palm forwards, thumb to the right, palm centre at the origin
    ids = [i for i, n in enumerate(H.names) if n.endswith('.L') and n.split('-')[0].rstrip('.L12345') in ('finger', 'wrist', 'metacarpal')]
    w = H.W[:, ids].sum(1); F = H.F[(w[H.F] > .12).all(1)]; use = np.unique(F); at = -np.ones(H.nv, int); at[use] = range(len(use)); F = at[F]; V = H.P[use]
    J = {n: (H.joint(n + '.L____head'), H.joint(n + '.L____tail')) for n in FING + ['wrist']}; wr = J['wrist'][0]; k = [J[f'finger{i}-1'][0] for i in (2, 3, 4, 5)]
    f = unit(np.mean(k, 0) - wr); p = np.cross(k[0] - wr, k[3] - wr) * -1; p = unit(p - f * p.dot(f)); mid = wr * .42 + np.mean(k, 0) * .58; R = np.stack([np.cross(p, f), p, f]) # rows: x thumb side, y palm, z fingers
    if (J['finger1-3'][1] - mid) @ R[0] < 0: R[0] *= -1
    S = .192 / np.linalg.norm(J['finger3-3'][1] - wr); g = lambda q: (np.asarray(q) - mid) @ R.T * S
    return g(V), F, {n: (g(a), g(b)) for n, (a, b) in J.items()}, np.stack([H.W[use, H.names.index(n + '.L')] for n in FING], 1), np.linalg.det(R)
def around(F, n): E = np.concatenate([F[:, [k, (k + 1) % 4]] for k in range(4)]); return np.unique(np.sort(E, 1), axis=0)
def relax(V, E, it, amount):
    c = np.zeros(len(V)); np.add.at(c, E.ravel(), 1)
    for _ in range(it): s = np.zeros_like(V); np.add.at(s, E[:, 0], V[E[:, 1]]); np.add.at(s, E[:, 1], V[E[:, 0]]); V = V + (s / c[:, None] - V) * (np.asarray(amount) * .5)[:, None]
    return V
def glove(H):
    V, F, J, W, _ = hand(H); E = around(F, len(V)); n0 = len(V)
    # nails and knuckle creases have no place on a glove
    tip = W[:, [2, 5, 8, 11, 14]].max(1); V = relax(V, E, 5, np.clip(tip * 1.5, .25, 1))
    me = bpy.data.meshes.new('glove'); me.from_pydata(V.tolist(), [], F.tolist()); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
    if sum(f.normal.y * f.calc_area() * (1 if f.calc_center_median().y > 0 else -1) for f in bm.faces if abs(f.calc_center_median().z) < .03) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.normal_update()
    N = np.array([v.normal[:] for v in bm.verts])
    cut = (V[:, 2] < J['wrist'][0][2] + .02); V = V + N * (.0016 + .0012 * cut)[:, None]; [setattr(v, 'co', Vector(p)) for v, p in zip(bm.verts, V)]
    dl = bm.verts.layers.deform.verify(); [v[dl].__setitem__(i, float(x)) for v, r in zip(bm.verts, W) for i, x in enumerate(r) if x > .004]
    names = list(PAINT); idx = {n: i for i, n in enumerate(names)}; bm.normal_update(); wz = J['wrist'][0][2]
    def seg(c): # nearest finger bone, place along it, height above it on the back of the hand
        best = (9, 0, 0)
        for i, n in enumerate(FING): a, b = J[n]; d = b - a; t = np.clip((c - a) @ d / (d @ d), 0, 1); q = np.linalg.norm(c - a - t * d); best = min(best, (q, i, t))
        return best
    pads = {}
    for f in bm.faces:
        c = np.array(f.calc_center_median()); n = np.array(f.normal); w = np.mean([[v[dl].get(i, 0) for i in range(15)] for v in f.verts], 0); d, i, t = seg(c); on = w.sum() > .45; a, b = J[FING[i]]; ax = unit(b - a)
        out = -np.array([0, 1, 0]) if i > 2 else unit(np.array([.75, -.65, .1])); out = unit(out - ax * out.dot(ax)); u = n @ out
        m = 'back' if u > (-.12 if on else .12) else 'palm'
        if on:
            side_ = abs(n @ np.cross(ax, out)); 
            if -.25 < u < .3: m = 'palm' if u < .16 else 'knit' # the tan comes up the sides of the fingers, where the player sees it
            if u > .5 and .2 < t < .82 and i % 3 != 2: pads.setdefault(i, []).append(f)
            if i % 3 == 2 and t > .75 and u < .25: m = 'rubber'
        elif c[2] < wz + .004: m = 'cuff' if False else 'knit'
        elif u > .55 and -.024 < c[0] < .03 and J['finger3-1'][0][2] - .026 < c[2] < J['finger3-1'][0][2] + .003 and not on: pads.setdefault('k', []).append(f)
        f.material_index = idx[m]; f.smooth = True
    for key, fs in pads.items(): # moulded guards, raised out of the glove so they bend with it
        fs = [f for f in fs if f.is_valid]
        if len(fs) < 3: continue
        for q in fs: q.material_index = idx['pad']
        h = .0024 if key == 'k' else .0019; vs = {v for q in fs for v in q.verts}; rim = [v for v in vs if any(e.is_boundary or sum(l in fs for l in e.link_faces) == 1 for e in v.link_edges)]
        for _ in range(3): # round the outline
            new = {v: sum((e.other_vert(v).co for e in v.link_edges if e.other_vert(v) in rim), Vector()) / max(1, sum(e.other_vert(v) in rim for e in v.link_edges)) for v in rim}
            for v, c in new.items(): v.co = v.co.lerp(c, .35)
        bmesh.ops.inset_region(bm, faces=fs, thickness=.0011, depth=0, use_even_offset=False, use_boundary=True)
        r = bmesh.ops.inset_region(bm, faces=fs, thickness=.0011, depth=h, use_even_offset=False, use_boundary=True)
        for q in r['faces']: q.material_index = idx['pad']; q.smooth = True
    bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('glove', me); kit.COL.objects.link(o)
    for n in names: me.materials.append(mats[n]['m'])
    for n in FING: o.vertex_groups.new(name=n)
    me.shade_smooth(); co = np.zeros(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); attr(me, 'rest', co, 'FLOAT_VECTOR'); seams(me, .0022); ready(me); return o, J

def guard(G, J): # ivory knuckle armour: four caps and three back panels, with real gaps for panel lines
    bm = bmesh.new(); bm.from_mesh(G.data); t = BVHTree.FromBMesh(bm); bm.free(); K = [J[f'finger{i}-1'][0] for i in (5, 4, 3, 2)]; ys = min(k[1] for k in K) - .1
    def y(x, z): h = t.ray_cast(Vector((x, ys, z)), Vector((0, 1, 0))); return h[0].y if h[0] else None
    def plate(name, quad, h, mat='guard', dome=0, n=4): # quad: corners as (x, z), low left, low right, high right, high left
        q = [np.array(c, float) for c in quad]; at = lambda u, v: (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v; P = []; mid = y(*at(.5, .5)); U = [0, *np.linspace(.16, .84, n - 1), 1]; m = len(U)
        for v in U:
            for u in U: a = at(u, v); edge = min(u, v, 1 - u, 1 - v) == 0; b = y(*a); b = mid if b is None else min(b, mid + .004); P.append((a[0], b - (h * .45 if edge else h + dome * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2)), a[1]))
        rim = [*range(m), *(i * m + m - 1 for i in range(1, m)), *(m * m - 2 - i for i in range(m - 1)), *((m - 2 - i) * m for i in range(m - 2))]; k = len(rim); b0 = len(P); P += [(P[i][0], P[i][1] + h * .45 + .0025, P[i][2]) for i in rim]
        add(name, P, [(a * m + i, a * m + i + 1, (a + 1) * m + i + 1, (a + 1) * m + i) for a in range(m - 1) for i in range(m - 1)] + [(rim[i], rim[(i + 1) % k], b0 + (i + 1) % k, b0 + i) for i in range(k)], mat)
    xs = [k[0] for k in K]; e = [xs[0] - .0085, *((a + b) / 2 for a, b in zip(xs, xs[1:])), xs[3] + .0085]; g = .0007
    for i, k in enumerate(K): z = k[2]; plate('cap', [(e[i] + g, z - .012), (e[i + 1] - g, z - .012), (e[i + 1] - g - .0014, z + .009), (e[i] + g + .0014, z + .009)], .0034, dome=.0034, n=5)
    lo = [k[2] - .0135 for k in K]; b = lo[2] - .027; w = (e[4] - e[0]) / 3; a = [e[0], e[0] + w, e[4] - w, e[4]]; top = np.interp(a, xs, lo); c = [a[0] + .009, a[1] + .003, a[2] - .003, a[3] - .009]
    for i in range(3): plate('panel', [(c[i] + g, b + (.006 if i == 0 else 0)), (c[i + 1] - g, b + (.004 if i == 2 else 0)), (a[i + 1] - g, top[i + 1]), (a[i] + g, top[i])], .0036 if i == 1 else .0028)
    m = (c[1] + c[2]) / 2; plate('stripe', [(m - .0016, b + .005), (m + .0016, b + .005), (m + .0016, top[1] - .005), (m - .0016, top[1] - .005)], .0043, 'teal')
    for x in (c[1] + .0045, c[2] - .0045): plate('screw', [(x - .0013, b + .003), (x + .0013, b + .003), (x + .0013, b + .0056), (x - .0013, b + .0056)], .0041, 'steel')
    return join([G] + finish(), 'glove')

# ---------- closing the hand on something
def bend(J, ang, spread=(0, 0, 0, 0, 0)): # ang[finger][joint] in degrees: a matrix for every finger bone
    M = []
    for f in range(5):
        A = np.eye(4)
        for j in range(3):
            h, t = J[f'finger{f + 1}-{j + 1}']; d = unit(t - h); ax = np.cross(d, [0, 1, 0]) if f else np.cross(d, unit([-.62, .6, .5])); q = rot(ax, radians(ang[f][j])) 
            if j == 0: q = q @ rot([0, 1, 0], radians(spread[f]))
            R = np.eye(4); R[:3, :3] = q; R[:3, 3] = h - q @ h; A = A @ R; M.append(A.copy())
    return M
def pose(o, M, place): # returns posed points; place is a 4 by 4 that may mirror
    me = o.data; n = len(me.vertices); P = np.array([v.co[:] for v in me.vertices]); W = np.zeros((n, 15))
    for v in me.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    k = W.sum(1); W /= np.maximum(k, 1)[:, None]; H1 = np.c_[P, np.ones(n)]; out = P * (1 - W.sum(1))[:, None]
    for b, A in enumerate(M): out += (H1 @ A.T)[:, :3] * W[:, b:b + 1]
    return np.c_[out, np.ones(n)] @ np.asarray(place).T[:, :3]
def close(J, bvh, place, start, stop, fingers, skin=.0098, spread=(0,) * 5): # bend each joint until its bone meets the surface
    ang = [list(a) for a in start]; far = lambda p: (lambda r: 9 if r[0] is None else r[3])(bvh.find_nearest(Vector(p)))
    def gap(f, j0):
        M = bend(J, ang, spread); g = 9
        for j in range(j0, 3):
            h, t = J[f'finger{f + 1}-{j + 1}']; A = np.asarray(place) @ M[f * 3 + j]
            for u in (.35, .7, 1.0 if j < 2 else .85): g = min(g, far((A @ np.r_[h + (t - h) * u, 1])[:3]) - skin * (1 - .12 * j) * (.86 if f == 4 else 1))
        return g
    for f in fingers:
        for j in range(3):
            while ang[f][j] < stop[f][j] and gap(f, j) > 0: ang[f][j] += 2
    return ang
def frame(palm, fingers, normal, mirror=False): # where the palm centre goes, which way the fingers and the palm face
    f = unit(fingers); p = np.asarray(normal, float); p = unit(p - f * p.dot(f)); x = np.cross(p, f) * (-1 if mirror else 1); M = np.eye(4); M[:3, :3] = np.stack([x, p, f], 1); M[:3, 3] = palm; return M

# ---------- cloth: a tube that is longer and wider than the arm, settled until it folds
def crumple(nu=64, nv=112, length=.5, r0=.036, r1=.058, slack=1.2, ease=1.12, steps=700, seed=4, straps=True):
    rng = np.random.default_rng(seed); t = np.linspace(0, 1, nv)[:, None]; a = np.arange(nu)[None] / nu * 2 * pi; core = r0 + (r1 - r0) * t ** .8; core = core * (1 + .05 * np.sin(t * 5)); fit = 1 + (ease - 1) * np.clip(t * 9, 0, 1); R = core * (fit + .02)
    P = np.stack([R * np.cos(a), R * np.sin(a) * .94, -t * length * np.ones_like(a)], 2); P += rng.normal(0, .0009, P.shape); X = P.copy(); du = 2 * pi * core * fit / nu; k = slack * length / (nv - 1); dens = np.where(t < .5, 1.05, .95)
    def con(P, D, ax, s, rest, stiff): # one family of distance constraints, solved together
        if ax == 1: d = np.roll(P, -s, 1) - P
        else: d = np.zeros_like(P); d[:-s] = P[s:] - P[:-s]
        l = np.linalg.norm(d, axis=2, keepdims=True); c = np.where(l > 1e-9, d * (1 - rest / np.maximum(l, 1e-9)), 0) * stiff
        if ax == 0: c[-s:] = 0; D[:-s] += c[:-s]; D[s:] -= c[:-s]
        else: D += c; D -= np.roll(c, s, 1)
    zz = t * length; hold = 1.34 - .32 * np.maximum(np.exp(-((zz - .142) / .011) ** 2), np.exp(-((zz - .25) / .011) ** 2)) - .3 * np.clip(-np.sin(a) * 3 - 1.6, 0, 1) * np.clip((zz - .11) * 90, 0, 1) * np.clip((.285 - zz) * 90, 0, 1); hold = (hold if straps else hold * 0 + 1.34)[..., None] # straps and the launcher's saddle press the cloth down
    kv = (k * dens)[..., None]; du = du[..., None]
    for i in range(steps):
        v = (P - X) * .97; X = P.copy(); P = P + v; P[..., 1] -= 2e-6
        for _ in range(3):
            D = np.zeros_like(P); con(P, D, 1, 1, du, .24); con(P, D, 0, 1, kv, .24)
            for s in (1, -1): # shear
                q = np.roll(P, -s, 1); d = np.zeros_like(P); d[:-1] = q[1:] - P[:-1]; l = np.linalg.norm(d, axis=2, keepdims=True); rest = np.sqrt(du ** 2 + kv ** 2); c = np.where(l > 1e-9, d * (1 - rest / np.maximum(l, 1e-9)), 0) * .09; c[-1] = 0; D += c; e = np.zeros_like(c); e[1:] = c[:-1]; D -= np.roll(e, s, 1)
            con(P, D, 1, 3, du * 2.97, .05); con(P, D, 0, 3, kv * 2.93, .05); P = P + D
            r = np.linalg.norm(P[..., :2] / [1, .94], axis=2, keepdims=True); u = np.clip(-P[..., 2:3] / length, 0, 1); inner = (r0 + (r1 - r0) * u ** .8) * 1.0; f = np.maximum(1, inner / np.maximum(r, 1e-6)); f = np.minimum(f, 1.5); P[..., :2] *= f
            r = r * f; top = inner * hold; P[..., :2] *= np.minimum(1, top / r); P[0] = X[0]; P[-1] = X[-1]
    return P # rows run from the wrist to the elbow
def grid(name, P, step, mat, rest=None): # a lighter copy of the settled cloth that keeps its shading
    nv, nu = P.shape[:2]; du = np.roll(P, -1, 1) - np.roll(P, 1, 1); dv = np.gradient(P, axis=0); N = np.cross(du, dv); N /= np.linalg.norm(N, axis=2, keepdims=True)
    if (N * (P - P.mean(1, keepdims=True))).sum(2).mean() < 0: N = -N
    Q, N = P[::step, ::step], N[::step, ::step]; m, n = Q.shape[:2]; me = bpy.data.meshes.new(name); me.from_pydata(Q.reshape(-1, 3).tolist(), [], [[a * n + (i + 1) % n, a * n + i, (a + 1) * n + i, (a + 1) * n + (i + 1) % n] for a in range(m - 1) for i in range(n)])
    uv = me.uv_layers.new(name='UVMap'); 
    for p in me.polygons:
        a, i = divmod(p.index, n)
        for l, (da, di) in zip(p.loop_indices, ((0, 1), (0, 0), (1, 0), (1, 1))): uv.data[l].uv = ((i + di) / n * .36, (a + da) / (m - 1) * .5)
    if sum(p.normal.dot(Vector(N[p.index // n, p.index % n])) for p in me.polygons) < 0: me.flip_normals()
    me.shade_smooth(); me.normals_split_custom_set_from_vertices(N.reshape(-1, 3).tolist()); me.materials.append(mats[mat]['m']); o = bpy.data.objects.new(name, me); kit.COL.objects.link(o); attr(me, 'rest', Q.reshape(-1, 3), 'FLOAT_VECTOR'); ready(me); return o

def launcher(): # rides on the back of the left forearm (away from the palm, so towards -y), hook end at the wrist
    B = lambda n, x, y, z, w, d, h, m, b=.002, **k: box(n, x, y, z, w, d, h, m, b, **k)
    add('saddle', *loft([[(x * 1.0, y, z) for x, y in ((-.03, -.046), (-.034, -.036), (-.029, -.031), (-.02, -.041), (0, -.0435), (.02, -.041), (.029, -.031), (.034, -.036), (.03, -.046), (.018, -.056), (-.018, -.056))] for z in (-.27, -.262, -.13, -.122)]), 'shell', .002, 2)
    B('spine', 0, -.06, -.196, .026, .012, .15, 'dark', .003); lathe('drum', [(-.017, .012), (-.017, .0205), (-.0135, .0205), (-.0125, .017), (.0125, .017), (.0135, .0205), (.017, .0205), (.017, .012)], 'steel', (0, -.074, -.238), 'x', 24, .0006); [lathe('rope', [(x - .0009, .017), (x, .0188), (x + .0009, .017)], 'strap', (0, -.074, -.238), 'x', 20) for x in np.linspace(-.0105, .0105, 9)]
    for s in (-1, 1): side('cheek', [(-.056, -.262), (-.088, -.255), (-.096, -.238), (-.088, -.219), (-.066, -.206), (-.056, -.206)], .004, 'shell', .0012, x=s * .0205); lathe('axle', [(-.0025, .0065), (.0025, .0065)], 'dark', (s * .024, -.074, -.238), 'x', 6, .0007)
    lathe('barrel', [(-.205, .009), (-.2, .0118), (-.125, .0118), (-.122, .0135), (-.1, .0135), (-.097, .011)], 'dark', (0, -.074, 0), 'z', 20, .0006); [B('clamp', 0, -.0685, z, .03, .016, .01, 'steel', .0016) for z in (-.183, -.143)]
    lathe('bolt', [(-.1, .005), (-.072, .005), (-.068, .0068), (-.06, .0052), (-.048, .0008)], 'steel', (0, -.074, 0), 'z', 12)
    for i in range(3): a = 2 * pi * i / 3 + pi / 2; o = add('claw', *loft([[(x, y, z) for x, z in ((-.0014, z0), (.0014, z0), (.0014, z1), (-.0014, z1))] for y, z0, z1 in ((.004, -.07, -.062), (.011, -.078, -.071), (.0135, -.09, -.085))]), 'steel', .0004, 1); move(o, (0, -.074, 0), (0, 0, a))
    B('lamp', 0, -.0668, -.225 + .062, .008, .003, .02, 'glow', .001); [B('stripe', s * .0145, -.0566, -.196, .004, .0025, .11, 'teal', .0008) for s in (-1, 1)]
    for z in (-.142, -.25): lathe('band', [(z - .0095, .0442 - (z + .142) * .043), (z - .0085, .0472 - (z + .142) * .043), (z + .0085, .0472 - (z + .142) * .043), (z + .0095, .0442 - (z + .142) * .043)], 'strap', (0, 0, 0), 'z', 28)
    for s in (-1, 1): B('screw', s * .024, -.0505, -.135, .005, .004, .005, 'steel', .001); B('screw', s * .024, -.0505, -.257, .005, .004, .005, 'steel', .001)
    [o.location.__setitem__(1, o.location.y - .0045) for o in parts if not o.name.startswith('band')]; bpy.context.view_layer.update()
def wrist(): # strap, buckle and knitted cuff where glove meets sleeve; origin at the wrist joint, elbow towards -z
    e = lambda z, r, k=.82: [(r * cos(2 * pi * i / 28), r * k * sin(2 * pi * i / 28), z) for i in range(28)]
    add('gauntlet', *loft([e(.017, .0318, .76), e(.014, .0345, .78), e(-.004, .0352, .84), e(-.022, .0385, .9), e(-.0265, .04, .92), e(-.029, .0385, .92), e(-.028, .034, .92)], caps=False), 'back')
    add('strap', *loft([e(.0105, .0345, .8), e(.0095, .0368, .8), e(-.0065, .0372, .85), e(-.0075, .035, .85)], caps=False), 'strap'); box('tab', .004, -.0312, .0015, .026, .0045, .0195, 'pad', .0016); box('tab2', .004, -.0334, .0015, .014, .002, .0035, 'teal', .0006); box('pull', -.022, -.0275, .0015, .012, .003, .012, 'rubber', .001, tilt=0)
    add('cuff', *loft([e(-.019, .036, .94), e(-.0195, .0405, .94), e(-.027, .0425, .94), e(-.044, .0425, .94), e(-.051, .0405, .94), e(-.052, .037, .94)], caps=False), 'cuff')

def build(src, out, size=2048, samples=8, save=True, lite=False):
    clear('Arms'); palette(PAINT); H = Human(src, [('macrodetails/caucasian-male-young', 1), ('macrodetails/universal-male-young-averagemuscle-averageweight', 1)])
    G, J = glove(H); wr = J['wrist'][0]; G = guard(G, J)
    wrist(); W = join(finish(), 'wrist'); launcher(); L = join(finish(), 'launcher'); S = grid('sleeve', crumple(steps=200 if lite else 700), 2, 'sleeve')
    print('tris', {o.name: tris(o) for o in (G, W, L, S)}, 'wrist', wr.round(3)); return dict(G=G, J=J, W=W, L=L, S=S, wr=wr)
def rifle(path, part=''): # a finished gun, only as something to hold
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); o = next(x for x in bpy.data.objects if x not in old and x.type == 'MESH' and x.name.startswith(part)); [bpy.data.objects.remove(x) for x in list(bpy.data.objects) if x not in old and x is not o]; [c.objects.unlink(o) for c in list(o.users_collection)]; kit.COL.objects.link(o); o.name = 'held rifle'
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); t = BVHTree.FromBMesh(bm); bm.free(); return o, t
def copy(o, name, P=None, flip=False): # the same painted mesh in a new place
    me = o.data.copy(); me.name = name; q = bpy.data.objects.new(name, me); kit.COL.objects.link(q)
    if P is not None: me.vertices.foreach_set('co', np.asarray(P, 'f4').ravel()); me.flip_normals() if flip else None; me.update(); me.shade_smooth()
    return q
def along(at, d, up, mirror=False): # a sleeve's place: z runs from elbow to wrist, -y is the back of the forearm
    z = -unit(d); y = np.asarray(up, float) * -1; y = unit(y - z * y.dot(z)); x = np.cross(y, z) * (-1 if mirror else 1); return Matrix([[*r, p] for r, p in zip(np.stack([x, y, z], 1), at)] + [[0, 0, 0, 1]])
HOLDS = dict(
    right=dict(palm=(.0395, -.112, -.098), fingers=(-.06, 1, -.2), normal=(-1, .05, .1), mirror=True, start=[[6, 4, 4], [8, 14, 10], [4, 4, 4], [4, 4, 4], [4, 4, 4]], stop=[[60, 60, 55], [14, 40, 26], [92, 100, 70], [92, 100, 70], [92, 100, 70]], use=(0, 1, 2, 3, 4), spread=(0, 0, 0, 0, 0), elbow=(.115, -.40, -.215), up=(.75, .1, .65)),
    support=dict(palm=(-.06, .25, -.03), fingers=(0, .45, .88), normal=(.92, .3, -.15), mirror=False, start=[[0, 0, 0], [2, 2, 2], [2, 2, 2], [2, 2, 2], [2, 2, 2]], stop=[[50, 45, 40], [92, 95, 65], [92, 95, 65], [92, 95, 65], [92, 95, 65]], use=(0, 1, 2, 3, 4), spread=(0, 0, 0, 0, 0), elbow=(-.34, -.08, -.5), up=(-.6, -.5, .3)),
    # Anvil's minigun: the rear grip, and the left side of the body, so the arm stays clear of the gun
    bigright=dict(palm=(.037, -.074, -.112), fingers=(-.06, 1, -.25), normal=(-1, .05, .1), mirror=True, start=[[6, 4, 4], [8, 14, 10], [4, 4, 4], [4, 4, 4], [4, 4, 4]], stop=[[60, 60, 55], [16, 44, 28], [92, 100, 70], [92, 100, 70], [92, 100, 70]], use=(0, 1, 2, 3, 4), spread=(0, 0, 0, 0, 0), elbow=(.115, -.40, -.215), up=(.75, .1, .65)),
    bigsupport=dict(palm=(-.1, .24, -.03), fingers=(.2, .5, .85), normal=(1, .15, -.1), mirror=False, start=[[0, 0, 0], [2, 2, 2], [2, 2, 2], [2, 2, 2], [2, 2, 2]], stop=[[40, 40, 30], [70, 80, 50], [70, 80, 50], [70, 80, 50], [70, 80, 50]], use=(0, 1, 2, 3, 4), spread=(0, 0, 0, 0, 0), elbow=(-.36, -.05, -.52), up=(-.7, -.4, .3)))
def place(B, gun, bvh, big):
    J, out = B['J'], {}; rel = [[8, 6, 4], [9, 12, 8], [7, 10, 8], [9, 12, 9], [13, 14, 10]]; G = B['G']
    out['hand_open'] = copy(G, 'hand_open', pose(G, bend(J, rel, (0, 3, 0, -3, -7)), np.eye(4)))
    for k, h in HOLDS.items():
        T = frame(h['palm'], h['fingers'], h['normal'], h['mirror']); a = close(J, big if k.startswith('big') else bvh, T, h['start'], h['stop'], h['use'], spread=h['spread']); print(k, a); out['hand_' + k] = copy(G, 'hand_' + k, pose(G, bend(J, a, h['spread']), T), h['mirror'])
        w = (T @ np.r_[B['wr'], 1])[:3]; A = along(w, h['elbow'], h['up'], h['mirror'])
        for n, o in (('wrist', B['W']), ('sleeve', B['S'])) + ((('launcher', B['L']),) if k.endswith('support') else ()): q = bpy.data.objects.new(f'{n}_{k}', o.data); kit.COL.objects.link(q); q.matrix_world = A; out[q.name] = q
    return out
def whole(src, out, size=2048, samples=8):
    B = build(src, None); o = [B[k] for k in 'GWLS']
    for i, x in enumerate(o): x.location = (i * .6, 0, 0)
    unwrap(o[:3], uv=True); unwrap(o, uv=False); bake(o, 'arms', size, samples)
    for x in o: x.location = (0, 0, 0)
    for k, r in (('S', .6), ('L', .7)): pick(B[k]); m = B[k].modifiers.new('d', 'DECIMATE'); m.ratio = r; bpy.ops.object.modifier_apply(modifier='d') # the baked picture keeps the detail
    for v in B['S'].data.vertices: # thinning shrinks the sleeve a little, so its end is widened to clear the cuff
        r = max(1e-6, (v.co.x ** 2 + v.co.y ** 2) ** .5); k = max(0, min(1, (v.co.z + .1) / .04)); v.co.x *= max(1 + .002 / r, k * .0465 / r) if k > .4 else 1 + .002 / r; v.co.y *= max(1 + .002 / r, k * .0465 / r) if k > .4 else 1 + .002 / r
    bpy.context.view_layer.update(); g, bvh = rifle(out + '/rifle.glb'); m, big = rifle(out + '/gear.glb', 'mini_body'); O = place(B, g, bvh, big); bpy.data.objects.remove(m)
    for k, n in (('W', 'wrist_open'), ('S', 'sleeve_open'), ('L', 'launcher_open')): O[n] = B[k]; B[k].name = n
    bpy.data.objects.remove(B['G']); bpy.data.objects.remove(g); export(list(O.values()), out + '/arms.glb'); print('arms', {n: tris(x) for n, x in O.items()}, flush=True)
def look_big(src, out, path): # a check picture of the hands on the minigun, unpainted
    B = build(src, None, lite=True); g, bvh = rifle(out + '/rifle.glb'); m, big = rifle(out + '/gear.glb', 'mini_body'); O = place(B, g, bvh, big)
    for o in kit.COL.objects: o.hide_render = o is not m and 'big' not in o.name
    stage((0, .08, .02), (-.35, -.62, .5), lens=40, res=(1000, 800), samples=16, path=path)
if __name__ == '__main__' and len(sys.argv) - sys.argv.index('--') > 3: A = sys.argv[sys.argv.index('--') + 1:]; kit.scene(); look_big(*A[:3])
elif __name__ == '__main__' and '--' in sys.argv: A = sys.argv[sys.argv.index('--') + 1:]; kit.scene(); whole(*A[:2])
