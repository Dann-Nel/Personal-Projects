"""Builds tools/bodies.js (the joints and hands crew.py starts from) and assets/characters/<class>.jpg. Only needed to change a skeleton.
Bodies: MakeHuman base mesh, CC0 1.0, as packed in the npm package ara3d-data 1.4.0 (CC0-1.0).
Clothes, gear and faces: tools/sheets/*.png, front and back views made in Figma. Each body is posed like its sheet,
its outline is pulled onto the drawn outline, and the two views are then projected onto it.
Usage: python3 people.py <ara3d-data/package/assets> <roofline/assets/characters>"""
import base64, gzip, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path
from multiprocessing import Pool
SRC, OUT = sys.argv[1].rstrip('/') + '/', sys.argv[2].rstrip('/') + '/'
TY = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2'}

def load(f):
    b = gzip.decompress(open(SRC + f, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n + (-n) % 4
    return h['meta'], {a['name']: np.frombuffer(b, TY[a['type']], a['length'], o + a['offset']) for a in h['arrays']}
BM, B = load('base.pack'); TM, T = load('targets.pack')
BASE = B['positions'].reshape(-1, 3).astype(float); NV = len(BASE)
def target(n):
    o, c, k = TM['targets'][n]; s = slice(o, o + c); i = np.cumsum(T['idx'][s].astype(int))
    v = np.stack([(T[a + 'lo'][s].astype(int) | T[a + 'hi'][s].astype(int) << 8).astype(np.uint16).astype(np.int16) for a in 'xyz'], 1) * k
    d = np.zeros((NV, 3)); d[i] = v; return d

# ---- 163 bones down to 19
BONES = ['hips', 'spine', 'chest', 'neck', 'head'] + [n + s for s in 'LR' for n in ('clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot')]
START = {'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head', 'clav': 'clavicle', 'arm': 'upperarm01', 'fore': 'lowerarm01', 'hand': 'wrist', 'thigh': 'upperleg01', 'shin': 'lowerleg01', 'foot': 'foot'}
par = {b['name']: b['parent'] for b in BM['bones']}; names = [b['name'] for b in BM['bones']]
begin = {(v if k in ('spine', 'chest', 'neck', 'head') else v + '.' + s): (k if k in ('spine', 'chest', 'neck', 'head') else k + s) for k, v in START.items() for s in 'LR'}
def home(b):
    while b:
        if b in begin: return BONES.index(begin[b])
        b = par[b]
    return 0
MAP = np.array([home(b) for b in names])
W163 = np.zeros((NV, len(names)))
for v in range(NV): s = slice(B['wOff'][v], B['wOff'][v + 1]); W163[v, B['wBone'][s]] += B['wVal'][s]
W163 /= np.maximum(W163.sum(1, keepdims=True), 1e-6)
WB = np.zeros((NV, len(BONES))); np.add.at(WB.T, MAP, W163.T)
J = lambda P, n: P[BM['joints'][n]].mean(0)

def rot(ax, a):
    x, y, z = ax / np.linalg.norm(ax); c, s, C = np.cos(a), np.sin(a), 1 - np.cos(a)
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])
def grip(P): # close the hands
    M = {}; kids = {}
    for b in names: kids.setdefault(par[b], []).append(b)
    for S in 'LR':
        w = J(P, f'wrist.{S}____head'); k = [J(P, f'finger{i}-1.{S}____head') for i in (2, 5)]; palm = np.cross(k[0] - w, k[1] - w) * (1 if S == 'R' else -1); palm /= np.linalg.norm(palm)
        for f in range(1, 6):
            A = np.eye(4)
            for j in range(1, 4):
                b = f'finger{f}-{j}.{S}'; h, t = J(P, b + '____head'), J(P, b + '____tail'); d = t - h
                ang = np.radians([[14, 26, 22], [44, 58, 30], [58, 62, 34], [62, 64, 34], [66, 64, 34]][f - 1][j - 1])
                Rm = np.eye(4); q = rot(np.cross(d, palm), ang); Rm[:3, :3] = q; Rm[:3, 3] = h - q @ h; A = A @ Rm; M[names.index(b)] = A.copy()
    H = np.c_[P, np.ones(NV)]; out = P.copy(); keep = 1 - W163[:, list(M)].sum(1); out = P * keep[:, None]
    for b, A in M.items(): out += (H @ A.T)[:, :3] * W163[:, b:b + 1]
    return out

FV, FU, UV = B['faceVerts'].reshape(-1, 4).astype(int), B['faceUVs'].reshape(-1, 4).astype(int), B['uvs'].reshape(-1, 2)
SK = FV.max(1) < 13380 # skin only, without the helper cage
def normals(P, F):
    n = np.zeros_like(P); e = np.cross(P[F[:, 2]] - P[F[:, 0]], P[F[:, 3]] - P[F[:, 1]])
    for k in range(4): np.add.at(n, F[:, k], e)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def smooth(P, F, it, amount):
    e = np.concatenate([F[:, [k, (k + 1) % 4]] for k in range(4)]); e = np.concatenate([e, e[:, ::-1]]); c = np.zeros(len(P)); np.add.at(c, e[:, 0], 1); u = c > 0
    for _ in range(it): s = np.zeros_like(P); np.add.at(s, e[:, 0], P[e[:, 1]]); P = P.copy(); k = .6 * amount[u, None]; P[u] = P[u] * (1 - k) + k * s[u] / c[u, None]
    return P
def pack(P, F, U, FUv, W, uvfix=None): # corner list to unique vertices
    N = normals(P, F); key = np.stack([F.ravel(), FUv.ravel()], 1); q, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1, 4)
    tri = np.concatenate([inv[:, [0, 1, 2]], inv[:, [0, 2, 3]]]); tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    return dict(q=q[:, 0], p=P[q[:, 0]], n=N[q[:, 0]], uv=(U[q[:, 1]] if U is not None else np.zeros((len(q), 4))), w=W[q[:, 0]], i=tri)

M = 'macrodetails/'; G = M + 'universal-'
CREW = { # height with helmet in metres, body recipe, then where the sheet's front view has its joints: (pixels from the middle, pixels from the top)
  'kestrel': (1.86, [(M + 'caucasian-male-young', 1), (G + 'male-young-averagemuscle-averageweight', .35), (G + 'male-young-maxmuscle-averageweight', .65)],
    dict(arm=(88, 205), fore=(150, 305), hand=(222, 380), tip=(268, 480), thigh=(48, 430), shin=(82, 635), foot=(110, 820), chin=146, eye=88, top=17), (338.5, 934)),
  'anvil': (2.02, [(M + 'african-male-young', 1), (G + 'male-young-maxmuscle-averageweight', .35), (G + 'male-young-maxmuscle-maxweight', .65)],
    dict(arm=(118, 205), fore=(196, 295), hand=(243, 410), tip=(262, 520), thigh=(58, 455), shin=(105, 632), foot=(133, 835), chin=142, eye=75, top=12), (312, 959)),
  'mender': (1.79, [(M + 'african-female-young', 1), (G + 'female-young-averagemuscle-averageweight', .4), (G + 'female-young-maxmuscle-averageweight', .6)],
    dict(arm=(80, 203), fore=(143, 303), hand=(212, 388), tip=(246, 482), thigh=(42, 437), shin=(76, 638), foot=(106, 829), chin=138, eye=80, top=12), (351, 923)),
  'cipher': (1.83, [(M + 'asian-male-young', 1), (G + 'male-young-averagemuscle-averageweight', .7), (G + 'male-young-averagemuscle-minweight', .3)],
    dict(arm=(82, 193), fore=(152, 300), hand=(218, 393), tip=(246, 490), thigh=(44, 450), shin=(76, 618), foot=(102, 803), chin=130, eye=85, top=15), (330.5, 946.5)),
}
ix = BONES.index
def turn(a, b): # smallest rotation that takes direction a to direction b
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); return np.eye(3) if np.linalg.norm(c) < 1e-6 else rot(c, np.arccos(np.clip(a @ b, -1, 1)))
def outline(mask): # contour pixels with their outward direction
    b = np.asarray(Image.fromarray((mask * 255).astype('u1')).filter(ImageFilter.GaussianBlur(2.5))).astype(float); gy, gx = np.gradient(-b)
    e = mask.copy(); e[1:-1, 1:-1] &= ~(mask[2:, 1:-1] & mask[:-2, 1:-1] & mask[1:-1, 2:] & mask[1:-1, :-2]) ; y, x = np.where(e); n = np.stack([gx[y, x], gy[y, x]], 1)
    return np.stack([x, y], 1).astype(float), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def nearest_fill(a, inside): # carry colour outwards from the trusted pixels, so the drawn edge line never lands on the body
    a = a.astype(float) * inside[..., None]; w = inside.astype(float)
    while (w == 0).any():
        s, c = a.copy(), w.copy()
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)): s += np.roll(a, d, ax); c += np.roll(w, d, ax)
        new = (w == 0) & (c > 0); a[new] = s[new] / c[new][:, None]; w[new] = 1
    return a
F0 = FV[SK]; em, ea = load('proxies/eyes_low-poly.pack'); ER, EF, EW = ea['refs'].reshape(-1, 3).astype(int), ea['faceVerts'].reshape(-1, 4).astype(int), ea['weights'].reshape(-1, 3)
def build(kind):
    tall, recipe, K, mid = CREW[kind]
    im = Image.open(Path(__file__).parent / f'sheets/{kind}.png').convert('RGB'); px = np.asarray(im).astype(float); fg = np.abs(px - np.median(px[:9].reshape(-1, 3), 0)).max(2) > 20
    hole = Image.fromarray((fg * 255).astype('u1')).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3)).copy(); ImageDraw.floodfill(hole, (0, 0), 128)
    solid = np.asarray(hole) != 128; solid = np.asarray(Image.fromarray((solid * 255).astype('u1')).filter(ImageFilter.MedianFilter(5))) > 0
    # the gap between the legs touches the backdrop at the bottom edge, so one flood from the corner clears it
    m = tall / (919 - K['top']); P = BASE + sum(target(t) * k for t, k in recipe)
    foot, top = P[:13380, 1].min(), P[:13380, 1].max(); s0 = tall * .965 / (top - foot); P = np.stack([-P[:, 0] * s0, (P[:, 1] - foot) * s0, -P[:, 2] * s0], 1)
    pt = lambda k, S: np.array([(-1 if S == 'L' else 1) * K[k][0] * m, (919 - K[k][1]) * m]); yy = lambda v: (919 - v) * m
    jn = lambda P: {b: (J(P, 'root____head') if b == 'hips' else J(P, next(k for k, v in begin.items() if v == b) + '____head')) for b in BONES}
    j = jn(P); eye = (J(P, 'eye.L____head') + J(P, 'eye.R____head')) / 2; hw = WB[:, ix('head')]
    fr = np.where((np.arange(NV) < 13380) & (hw > .6) & (abs(P[:, 0]) < .012) & (P[:, 2] < eye[2] + .02))[0]; low = fr[P[fr, 1] < eye[1] - .07]; chin = P[low[P[low, 2] < P[low, 2].min() + .012], 1].min() - .012
    # trunk and head: heights matched landmark by landmark. Limbs: each bone turned and stretched onto the drawn one
    ys = [0, j['thighL'][1], j['armL'][1], chin, eye[1], P[:13380, 1].max()]; yt = [0, yy(K['thigh'][1]), yy(K['arm'][1]), yy(K['chin']), yy(K['eye']), yy(K['top']) - .015]
    fx = np.interp(P[:, 1], [j['thighL'][1], j['armL'][1], chin], [K['thigh'][0] * m / abs(j['thighL'][0]), K['arm'][0] * m / abs(j['armL'][0]), 1.05])
    Q = np.zeros_like(P); trunk = np.stack([P[:, 0] * fx, np.interp(P[:, 1], ys, yt), P[:, 2]], 1); keep = [ix(b) for b in ('hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR')]; Q += trunk * WB[:, keep].sum(1)[:, None]
    for S in 'LR':
        tip = J(P, f'finger3-3.{S}____tail')
        for chain, zs in ((['arm', 'fore', 'hand', 'tip'], [j['arm' + S][2]] * 2 + [j['arm' + S][2] - .02] * 2), (['thigh', 'shin', 'foot'], [j[b + S][2] for b in ('thigh', 'shin', 'foot')])):
            src = [j[b + S] if b != 'tip' else tip for b in chain]; dst = [np.r_[pt(b, S), z] for b, z in zip(chain, zs)]
            for i, b in enumerate(chain[:3]):
                if b == 'foot': A = np.eye(3) * 1.0; t = dst[2] - src[2]; X = P + t; X[:, 1] = np.interp(P[:, 1], [0, src[2][1]], [0, dst[2][1]])
                else:
                    d, e = src[i + 1] - src[i], dst[i + 1] - dst[i]; u = d / np.linalg.norm(d); A = turn(d, e)
                    if b == 'hand': A = rot(e, np.radians(62 if S == 'L' else -62)) @ A
                    X = (P - src[i]) @ (A @ (np.eye(3) + (np.linalg.norm(e) / np.linalg.norm(d) - 1) * np.outer(u, u))).T + dst[i]
                Q += X * WB[:, ix(b + S)][:, None]
    # boots and headgear have no toes or ears
    ft = WB[:, [ix('footL'), ix('footR')]].sum(1); jj = jn(Q); face = (hw > .5) & (Q[:, 2] < jj['head'][2] - .035) & (Q[:, 1] < yy(K['eye']) + .028) & (abs(Q[:, 0]) < .062)
    for S, x0 in (('L', -1), ('R', 1)): # one rounded boot instead of five toes
        w = WB[:, ix('foot' + S)]; v = np.where((w > .3) & (np.arange(NV) < 13380))[0]; w = w[v]; c0 = jj['foot' + S]; X = Q[v]; heel, toe = X[:, 2].max() + .012, X[:, 2].min() - .012; u = np.clip((heel - X[:, 2]) / (heel - toe), 0, 1)
        end = np.sqrt(np.clip(1 - np.maximum(np.maximum((.16 - u) / .16, (u - .72) / .28), 0) ** 2, .0, 1)); hw_, hh = (.044 + .012 * np.sin(np.clip(u, 0, .8) / .8 * np.pi / 2)) * (.35 + .65 * end), (np.interp(u, [0, .35, .7, 1], [.085, .085, .058, .05])) * (.6 + .4 * end) / 2 * 1.25
        cx = c0[0] + (heel - .09 - X[:, 2]) * 0 + np.interp(u, [0, 1], [0, x0 * .02]); a_ = np.arctan2((X[:, 1] - hh) / hh, (X[:, 0] - cx) / hw_); ca, sa = np.cos(a_), np.sin(a_); r4 = (abs(ca) ** 3.2 + abs(sa) ** 3.2) ** (-1 / 3.2); Y_ = np.c_[cx + hw_ * ca * r4, hh + hh * sa * r4, X[:, 2]]
        k = np.clip((w - .3) / .4, 0, 1) * np.clip(np.where(X[:, 2] < c0[2] - .05, 1, (.085 - X[:, 1]) / .04), 0, 1); Q[v] = X + (Y_ - X) * k[:, None]
    Q = smooth(Q, F0, 5, np.clip(ft * 1.2, 0, 1)); Q = smooth(Q, F0, 24, (hw * ~face) if kind != 'cipher' else hw); Q = smooth(Q, F0, 5, np.where(hw > .3, 0, .7) * (1 - WB[:, [ix('handL'), ix('handR')]].sum(1)))
    # pull the outline onto the drawn outline, coarse to fine. What widens also thickens
    half = np.zeros_like(solid); half[:, :640] = solid[:, :640]; cp, cn = (v[::3] for v in outline(half)); N0 = normals(Q, F0); ppx = lambda X, back=0: np.stack([mid[1] + X[:, 0] / m, 919 - X[:, 1] / m], 1) if back else np.stack([mid[0] - X[:, 0] / m, 919 - X[:, 1] / m], 1)
    for it in range(12):
        N = normals(Q, F0); p = ppx(Q); r = Image.new('L', (640, 960)); dr = ImageDraw.Draw(r)
        for q in p[F0]: dr.polygon([tuple(v) for v in q], fill=255)
        r = np.asarray(r) > 0; n2 = np.stack([-N[:, 0], -N[:, 1]], 1); l = np.linalg.norm(n2, axis=1); rim = np.where((np.arange(NV) < 13380) & (abs(N[:, 2]) < .45) & (l > .1))[0]; n2 = n2 / np.maximum(l, 1e-9)[:, None]
        o = (p[rim] + n2[rim] * 5).round().astype(int).clip([0, 0], [639, 959]); rim = rim[~r[o[:, 1], o[:, 0]]]
        D = np.linalg.norm((p[rim][:, None] - cp[None]).astype('f4'), axis=2) + 60 * (1 - n2[rim] @ cn.T); k = D.argmin(1); dv = cp[k] - p[rim]; good = np.linalg.norm(dv, axis=1) < 70; rim, dv = rim[good], dv[good]
        out = (dv * n2[rim]).sum(1); sg = max(34 * .77 ** it, 7); acc = np.zeros((NV, 3)); R3 = np.c_[p[rim], Q[rim, 2] / m * .5]; A3 = np.c_[p, Q[:, 2] / m * .5]
        for c in range(0, NV, 2000): w = np.exp(-((A3[c:c + 2000, None].astype('f4') - R3[None].astype('f4')) ** 2).sum(2) / (2 * sg * sg)); t = w.sum(1); acc[c:c + 2000] = (w @ np.c_[dv, out]) / (t + .15)[:, None]
        soft = np.where(face & (kind != 'cipher'), .0, 1.); Q[:, 0] -= acc[:, 0] * m * .75 * soft; Q[:, 1] -= acc[:, 1] * m * .75 * soft; Q[:, 2] += acc[:, 2] * m * .6 * N[:, 2] * np.where(hw > .5, .8 * soft, 1)
        if it % 4 == 3: Q = smooth(Q, F0, 1, np.where(face, 0, .5) * (1 - WB[:, [ix('handL'), ix('handR')]].sum(1)))
    if len(sys.argv) > 3: d = np.zeros((960, 640, 3), 'u1'); d[..., 0] = half[:, :640] * 200; d[..., 1] = r * 200; Image.fromarray(d).save(f'{sys.argv[3]}/fit_{kind}.png')
    miss = np.logical_xor(r, half[:, :640]).sum() / half.sum()
    # texture coordinates, taken before the fingers close. Sideways slip spreads the picture around each limb
    E = (Q[ER] * EW[..., None]).sum(1); V = np.r_[Q, E]; F = np.r_[F0, EF + NV]; W = np.r_[WB, np.eye(len(BONES))[[ix('head')]].repeat(len(E), 0)]; N = normals(V, F)
    rad = W @ np.array([.13, .12, .13, .04, 0] + [.06, .055, .045, 0, .075, .055, 0] * 2); th = np.arcsin(np.clip(N[:, 0], -1, 1)); slip = rad * .55 * (np.sin(th) - th * 2 / np.pi)
    X = np.c_[V[:, 0] - slip, V[:, 1:]]; U = np.c_[ppx(X, 0), ppx(X, 1)] / [1280, 960, 1280, 960]; U[:, [1, 3]] = 1 - U[:, [1, 3]] # front view, back view: the shader blends them across the sides
    G_ = grip(Q); V = np.r_[G_, E]; jt = jn(G_); mesh = pack(V, F, U, F, W); mesh['f'] = np.round((N[mesh['q'], 2] * .5 + .5) * 255) # which way the surface faced in the sheet, before the fingers closed
    o = np.argsort(-mesh['w'], 1)[:, :4]; w4 = np.take_along_axis(mesh['w'], o, 1); w4 = np.round(w4 / w4.sum(1, keepdims=True) * 255); w4[:, 0] += 255 - w4.sum(1)
    a, b = mesh['p'].min(0), mesh['p'].max(0); nv = len(mesh['p']); assert nv < 65536; blob = b''
    for x in (np.round((mesh['p'] - a) / (b - a) * 65535).astype('<u2'), np.round(mesh['n'] * 127).astype('i1'), np.round(mesh['uv'].clip(0, 1) * 65535).astype('<u2'), o.astype('u1'), w4.astype('u1'), mesh['i'].astype('<u2'), mesh['f'].astype('u1')): blob += x.tobytes(); blob += b'\0' * (-len(blob) % 4)
    hand = {}
    for S in 'LR':
        k = [J(Q, f'finger{i}-1.{S}____head') for i in (2, 5)]; w0 = jt['hand' + S]; f = (k[0] + k[1]) / 2 - w0; f /= np.linalg.norm(f); p = np.cross(k[0] - w0, k[1] - w0) * (1 if S == 'R' else -1); p -= f * p.dot(f); hand[S] = [f.round(4).tolist(), (p / np.linalg.norm(p)).round(4).tolist()]
    made = dict(nv=nv, ni=mesh['i'].size, lo=a.round(5).tolist(), hi=b.round(5).tolist(), joints={k: v.round(4).tolist() for k, v in jt.items()}, hand=hand, data=base64.b64encode(blob).decode())
    core = np.asarray(Image.fromarray((solid * 255).astype('u1')).filter(ImageFilter.MinFilter(9))) > 0
    Image.fromarray(nearest_fill(px, core).clip(0, 255).astype('u1')).save(OUT + kind + '.jpg', quality=90)
    print(kind, 'verts', nv, 'tris', mesh['i'].size // 3, 'outline mismatch %.1f%%' % (miss * 100), 'size', (b - a).round(2)); return kind, made
with Pool(4) as pool: data = dict(pool.map(build, CREW))
open(Path(__file__).with_name('bodies.js'), 'w').write('// Made by tools/people.py. Bodies from MakeHuman data (CC0 1.0). Do not edit.\nexport default ' + json.dumps(data, separators=(',', ':')) + ';\n')
