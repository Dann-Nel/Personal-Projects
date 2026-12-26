"""Shared by arms.py, pack.py and crew.py: shapes, worn materials, baking and export. Runs inside Blender 5.
Modelling axes: x right, y forwards, z up, in metres. The export turns that into the game's x, y up, -z forwards."""
import bpy, bmesh, gzip, json, struct
import numpy as np
from math import pi, sin, cos, radians
from mathutils import Vector, Matrix

# ---------- people: the CC0 MakeHuman base mesh, as packed in the npm package ara3d-data 1.4.0
TY = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2'}
class Human:
    def __init__(s, src, recipe):
        def load(f):
            b = gzip.decompress(open(src + '/' + f, 'rb').read()); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n + (-n) % 4
            return h['meta'], {a['name']: np.frombuffer(b, TY[a['type']], a['length'], o + a['offset']) for a in h['arrays']}
        s.M, B = load('base.pack'); TM, T = load('targets.pack'); s.P = B['positions'].reshape(-1, 3).astype(float).copy(); s.nv = len(s.P); base = s.P.copy()
        for name, k0 in recipe:
            o, c, k = TM['targets'][name]; q = slice(o, o + c); i = np.cumsum(T['idx'][q].astype(int))
            s.P[i] += k0 * k * np.stack([(T[a + 'lo'][q].astype(int) | T[a + 'hi'][q].astype(int) << 8).astype(np.uint16).astype(np.int16) for a in 'xyz'], 1)
        s.names = [b['name'] for b in s.M['bones']]; s.par = {b['name']: b['parent'] for b in s.M['bones']}
        s.W = np.zeros((s.nv, len(s.names)))
        for v in range(s.nv): q = slice(B['wOff'][v], B['wOff'][v + 1]); s.W[v, B['wBone'][q]] += B['wVal'][q]
        s.W /= np.maximum(s.W.sum(1, keepdims=True), 1e-6); F = B['faceVerts'].reshape(-1, 4).astype(int); s.F = F[F.max(1) < 13380]
        E = np.concatenate([s.F[:, [k, (k + 1) % 4]] for k in range(4)]); D = s.P - base # a few points in the shape files are damaged: they take their neighbours' move
        for _ in range(4):
            me = np.array([D[:, 0] * 0] * 3).T; c = np.zeros(s.nv); [(np.add.at(me, E[:, a], D[E[:, 1 - a]]), np.add.at(c, E[:, a], 1)) for a in (0, 1)]; me /= np.maximum(c, 1)[:, None]; bad = (c > 0) & (np.linalg.norm(D - me, axis=1) > .12); D[bad] = me[bad]
        up = base[:, 1] > base[s.M['joints']['head____head']][:, 1].mean() - .5 # on the face even small damage shows, and real moves are smooth
        for n in range(14):
            me = np.zeros_like(D); c = np.zeros(s.nv); [(np.add.at(me, E[:, a], D[E[:, 1 - a]]), np.add.at(c, E[:, a], 1)) for a in (0, 1)]; me /= np.maximum(c, 1)[:, None]; bad = up & (c > 0) & (np.linalg.norm(D - me, axis=1) > (.025 if n < 10 else -1)); D[bad] = me[bad] if n < 10 else (D[bad] + me[bad]) / 2
        s.P[:13380] = base[:13380] + D[:13380]; s.P *= .1 # decimetres
    def joint(s, n, P=None): return (s.P if P is None else P)[s.M['joints'][n]].mean(0)
def rot(ax, a):
    x, y, z = np.asarray(ax) / np.linalg.norm(ax); c, s, C = np.cos(a), np.sin(a), 1 - np.cos(a)
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])

# ---------- shapes
parts, cutters = [], []
def scene(name='Roofline'):
    s = bpy.data.scenes.get(name) or bpy.data.scenes.new(name)
    if bpy.context.window: bpy.context.window.scene = s
    return s
def clear(name): # empties only the collection this tool made
    c = bpy.data.collections.get(name)
    if c:
        for o in list(c.objects): bpy.data.objects.remove(o)
    else: c = bpy.data.collections.new(name); scene().collection.children.link(c)
    parts.clear(); cutters.clear(); global COL; COL = c; return c
def add(name, v, f, mat, bevel=0, seg=1, cut=(), smooth=True, sub=0, angle=28):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f]); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=radians(42)) if not bevel else None
    o = bpy.data.objects.new(name, me); COL.objects.link(o); o['mat'] = mat
    for c in cut: m = o.modifiers.new('cut', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    if sub: m = o.modifiers.new('sub', 'SUBSURF'); m.levels = m.render_levels = sub
    if bevel: b = o.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = radians(angle); b.harden_normals = smooth
    parts.append(o); return o
def loft(rings, close=True, caps=True): # rings of equal length, joined in order
    n = len(rings[0]); m = len(rings); v = [p for r in rings for p in r]; k = n if close else n - 1
    f = [[a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i] for a in range(m - 1) for i in range(k)]
    return v, f + ([list(range(n)), list(range((m - 1) * n, m * n))] if caps else [])
def side(name, pts, w, mat, bevel=.003, x=0, **k): return add(name, *loft([[(x + s * w / 2, y, z) for y, z in pts] for s in (-1, 1)]), mat, bevel, **k)
def front(name, pts, y0, y1, mat, bevel=.003, **k): return add(name, *loft([[(x, y, z) for x, z in pts] for y in (y0, y1)]), mat, bevel, **k)
def rrect(w, h, r, cx=0, cz=0, n=4): return [(cx + sx * (w - r) + r * cos(a), cz + sz * (h - r) + r * sin(a)) for sx, sz, a0 in ((1, 1, 0), (-1, 1, pi / 2), (-1, -1, pi), (1, -1, 3 * pi / 2)) for a in [a0 + i * pi / 2 / n for i in range(n + 1)]]
def ring(r, n, cx=0, cz=0, turn=0): return [(cx + r * cos(2 * pi * i / n + turn), cz + r * sin(2 * pi * i / n + turn)) for i in range(n)]
def box(name, x, y, z, w, d, h, mat, bevel=.0015, tilt=0, **k):
    c, s = cos(tilt), sin(tilt); return side(name, [(y + a * c - b * s, z + a * s + b * c) for a, b in ((-d / 2, -h / 2), (d / 2, -h / 2), (d / 2, h / 2), (-d / 2, h / 2))], w, mat, bevel, x=x, **k)
def rod(name, r, y0, y1, z, mat, bevel=.0012, n=24, x=0, **k): return front(name, ring(r, n, x, z), y0, y1, mat, bevel, **k)
def lathe(name, prof, mat, at=(0, 0, 0), axis='y', n=28, bevel=0, **k): # rings of (along, radius)
    f = {'y': lambda a, c, s: (c, a, s), 'z': lambda a, c, s: (c, s, a), 'x': lambda a, c, s: (a, c, s)}[axis]
    return add(name, *loft([[tuple(np.add(at, f(a, r * cos(2 * pi * i / n), r * sin(2 * pi * i / n)))) for i in range(n)] for a, r in prof]), mat, bevel, **k)
def tube(name, pts, r, mat, n=8, **k): # a cable or strap core along points
    P = [Vector(p) for p in pts]; R = []; up = None
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); up = (up - d * up.dot(d)).normalized() if up else d.orthogonal().normalized(); q = d.cross(up); R.append([p + (up * cos(2 * pi * j / n) + q * sin(2 * pi * j / n)) * r for j in range(n)])
    return add(name, *loft(R), mat, **k)
def knife(fn, *a, **k): o = fn(*a, **k); parts.remove(o); o.hide_render = True; o.hide_set(True); cutters.append(o); return o
def move(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)): o.matrix_world = Matrix.LocRotScale(Vector(loc), __import__('mathutils').Euler(rot), Vector(scale)) @ o.matrix_world; return o

# ---------- materials. kind: (roughness, metal, edge wear, dirt, grain size, grain strength, weave)
KIND = dict(coat=(.46, .5, .8, .55, 1500, .1, 0), armour=(.5, .0, .75, .6, 900, .12, 0), worn=(.52, 0, 1, 1.1, 900, .2, 0), poly=(.62, 0, .3, .5, 900, .3, 0), dark=(.42, .75, .7, .5, 1500, .1, 0), steel=(.32, 1, .3, .6, 1500, .08, 0), rubber=(.82, 0, 0, .5, 620, .5, 0),
    leather=(.58, 0, .3, .55, 420, .45, 0), suede=(.9, 0, .15, .5, 1100, .5, 0), cloth=(.92, 0, 0, .5, 1200, .2, 1), knit=(.95, 0, 0, .4, 1200, .2, 2), web=(.86, 0, .12, .55, 1200, .2, 3), glow=(.4, 0, 0, 0, 1, 0, 0), lens=(.07, 0, 0, 0, 1, 0, 0), skin=(.5, 0, 0, .12, 900, .18, 0), hair=(.6, 0, 0, .2, 900, .5, 0), paint=(.45, 0, .7, .5, 900, .1, 0),
    wood=(.6, 0, .25, .7, 500, .5, 0), woody=(.6, 0, .25, .7, 500, .5, 0), woodz=(.6, 0, .25, .7, 500, .5, 0), stone=(.9, 0, .15, .8, 420, 1.6, 0))
BARE = dict(coat=(.36, .35, .33), dark=(.36, .35, .33), steel=(.5, .49, .47), armour=(.3, .27, .23), worn=(.13, .12, .11), paint=(.3, .29, .27), leather=(.2, .15, .1))
mats = {}
def material(key, kind, col, texel=1.0):
    ro, me, we, di, gs, gk, wv = KIND[kind]; m = bpy.data.materials.new(key); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear()
    n = lambda t, **a: [x := N.new('ShaderNode' + t), [setattr(x, i, j) for i, j in a.items()]][0]
    put = lambda s, v: L.new(v, s) if hasattr(v, 'node') else setattr(s, 'default_value', v)
    M = lambda op, a, b=None, clamp=False: [x := n('Math', operation=op, use_clamp=clamp), [put(x.inputs[i], v) for i, v in enumerate((a, b)) if v is not None]][0].outputs[0]
    mix = lambda f, a, b, t='MIX': [x := n('Mix', data_type='RGBA', blend_type=t), [put(x.inputs[i], v) for i, v in ((0, f), (6, a), (7, b))]][0].outputs[2]
    noise = lambda s, d, v: [x := n('TexNoise'), put(x.inputs['Scale'], s), put(x.inputs['Detail'], d), L.new(v, x.inputs['Vector'])][0].outputs[0]
    pos = n('Attribute', attribute_name='rest').outputs['Vector']; geo = n('NewGeometry'); bev = n('Bevel', samples=6); put(bev.inputs['Radius'], .002 * texel); dot = n('VectorMath', operation='DOT_PRODUCT'); L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
    fine, big = noise(70, 6, pos), noise(13, 4, pos); wear = M('MULTIPLY', M('MULTIPLY', M('SUBTRACT', M('ADD', M('MULTIPLY', M('SUBTRACT', 1, dot.outputs['Value']), 9), M('MULTIPLY', fine, 1.1)), .64 if kind == 'worn' else .93), 5, True), we)
    ao = n('AmbientOcclusion', samples=8); put(ao.inputs['Distance'], .03 * texel); aof = M('POWER', ao.outputs['AO'], 1.25); dirt = M('MULTIPLY', M('MULTIPLY', M('SUBTRACT', 1, aof), M('ADD', big, .25), True), di * 1.3)
    seam = n('Attribute', attribute_name='seam').outputs['Fac']; pic = n('Attribute', attribute_name='tint').outputs['Color']; amt = n('Attribute', attribute_name='tint').outputs['Alpha']
    base = mix(amt, (*col, 1), pic); calm = .7 if texel < 1.3 else .4; tone = M('ADD', M('MULTIPLY', big, calm), 1 - calm / 2); color = mix(1, base, tone, 'MULTIPLY'); H = 0; Hs = []
    if wv and texel < 1.5: # threads (too fine to paint on a whole operator), laid across the surface in the rest pose
        sx = n('SeparateXYZ'); L.new(pos, sx.inputs[0]); f = {1: 2600, 2: 1500, 3: 1900}[wv] / texel; a = M('SINE', M('MULTIPLY', M('ADD', sx.outputs[0], M('MULTIPLY', sx.outputs[2], .55)), f)); b = M('SINE', M('MULTIPLY', M('ADD', M('SUBTRACT', sx.outputs[2], M('MULTIPLY', sx.outputs[0], .55)), sx.outputs[1]), f)); th = M('MULTIPLY', M('ADD', M('MULTIPLY', a, b), 1), .5)
        color = mix(1, color, M('ADD', M('MULTIPLY', th, .14), .92), 'MULTIPLY'); fade = M('SUBTRACT', noise(24, 5, pos), .42); color = mix(M('MULTIPLY', fade, .45, True), color, mix(.45, color, (.42, .41, .38, 1))); Hs.append((th, .00016 * texel))
    color = mix(M('MULTIPLY', seam, .55), color, mix(1, color, (.35, .35, .35, 1), 'MULTIPLY')); bare = BARE.get(kind)
    if we: color = mix(wear, color, (*bare, 1) if bare else mix(.35, color, (.4, .39, .36, 1)))
    if kind in ('coat', 'dark', 'armour', 'worn', 'paint', 'poly'): # long thin scratches
        mp = n('Mapping'); put(mp.inputs['Scale'], (60, 9, 200)); put(mp.inputs['Rotation'], (.5, .3, .2)); L.new(pos, mp.inputs[0]); scr = M('MULTIPLY', M('MULTIPLY', M('SUBTRACT', noise(3, 2, mp.outputs[0]), .68), 14, True), .3); color = mix(scr, color, (*(bare or (.2, .2, .2)), 1))
    if kind.startswith('wood'): # grain runs along x, y or z
        gm = n('Mapping'); put(gm.inputs['Scale'], {'wood': (2.2, 46, 46), 'woody': (46, 2.2, 46), 'woodz': (46, 46, 2.2)}[kind]); L.new(pos, gm.inputs[0]); grain = noise(1, 7, gm.outputs[0]); color = mix(1, color, M('ADD', M('MULTIPLY', grain, 1.5), .25), 'MULTIPLY'); Hs.append((grain, .0009 * texel))
    if kind not in ('glow', 'lens'): color = mix(dirt, color, (.05, .04, .03, 1) if kind != 'skin' else (.16, .05, .03, 1))
    else: color = base
    rough = M('ADD', M('ADD', ro - .08, M('MULTIPLY', fine, .16)), M('SUBTRACT', M('MULTIPLY', dirt, .3), M('MULTIPLY', wear, .14)), True); metal = M('MAXIMUM', me, M('MULTIPLY', wear, .9 if kind in ('coat', 'dark', 'steel') else 0), True)
    orm = n('CombineColor'); [put(orm.inputs[i], v) for i, v in enumerate((aof, rough, metal))]
    gr = n('TexVoronoi' if kind in ('rubber', 'leather') else 'TexNoise'); put(gr.inputs['Scale'], gs / texel); L.new(pos, gr.inputs['Vector']); Hs.append((gr.outputs[0], .0004 * gk * texel)); Hs.append((M('SUBTRACT', 1, seam), .0011 * texel))
    if kind in ('leather', 'suede', 'cloth', 'web'): Hs.append((noise(60 / texel, 5, pos), .0012 * texel))
    h = 0
    for v, k in Hs: h = M('ADD', M('MULTIPLY', v, k * 1000), h)
    bp = n('Bump'); put(bp.inputs['Distance'], .001); put(bp.inputs['Strength'], 1.0); L.new(h, bp.inputs['Height']); L.new(bev.outputs[0], bp.inputs['Normal'])
    bs = n('BsdfPrincipled'); L.new(bp.outputs[0], bs.inputs['Normal']); L.new(color, bs.inputs['Base Color']); L.new(rough, bs.inputs['Roughness']); L.new(metal, bs.inputs['Metallic']); em = n('Emission'); out = n('OutputMaterial'); L.new(bs.outputs[0], out.inputs[0]); im = n('TexImage')
    if kind == 'glow': put(bs.inputs['Emission Color'], (*col, 1)); put(bs.inputs['Emission Strength'], 1.5)
    glow = (*col, 1) if kind == 'glow' else (0, 0, 0, 1); mats[key] = dict(m=m, color=color, orm=orm.outputs[0], glow=glow, bs=bs, em=em, out=out, im=im); return m
def palette(P, texel=1.0):
    for k in mats.values():
        try: bpy.data.materials.remove(k['m'])
        except ReferenceError: pass
    mats.clear(); [material(k, kind, col, texel) for k, (kind, col) in P.items()]
def attr(me, name, vals, kind='FLOAT'):
    a = me.attributes.get(name) or me.attributes.new(name, kind, 'POINT'); a.data.foreach_set({'FLOAT': 'value', 'FLOAT_VECTOR': 'vector', 'FLOAT_COLOR': 'color'}[kind], np.asarray(vals, 'f4').ravel())
def ready(me): # paint reads these on every mesh
    if 'tint' not in me.attributes: attr(me, 'tint', np.zeros((len(me.vertices), 4)), 'FLOAT_COLOR')
    if 'seam' not in me.attributes: attr(me, 'seam', np.zeros(len(me.vertices)))
def seams(me, width, faces=None): # marks the lines where two materials meet, and fades them out over `width`
    n = len(me.vertices); co = np.zeros(n * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); mi = {}
    for p in me.polygons:
        for v in p.vertices: mi.setdefault(v, set()).add(p.material_index)
    e = [v for v, s in mi.items() if len(s) > 1]; d = np.ones(n) * 9
    if e:
        from mathutils.kdtree import KDTree
        t = KDTree(len(e)); [t.insert(co[v], i) for i, v in enumerate(e)]; t.balance(); d = np.array([t.find(c)[2] for c in co])
    attr(me, 'seam', np.clip(1 - d / width, 0, 1) ** 1.5)
def finish(objs=None, drop=True): # apply modifiers, one material each, and remember the resting place for the paint
    dg = bpy.context.evaluated_depsgraph_get(); done = []
    for o in list(objs or parts):
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); q = bpy.data.objects.new(o.name, me); COL.objects.link(q)
        if 'mat' in o: me.materials.clear(); me.materials.append(mats[o['mat']]['m']); me.polygons.foreach_set('material_index', [0] * len(me.polygons))
        for g in o.vertex_groups: q.vertex_groups.new(name=g.name) if g.name not in q.vertex_groups else 0
        q['bone'] = o.get('bone', ''); co = np.zeros(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co)
        if 'rest' not in me.attributes: attr(me, 'rest', co, 'FLOAT_VECTOR')
        ready(me)
        done.append(q)
    if drop:
        for o in list(objs or parts) + cutters: bpy.data.objects.remove(o)
        parts.clear(); cutters.clear()
    return done
def pick(*objs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
def join(objs, name): pick(*objs); bpy.ops.object.join(); o = bpy.context.object; o.name = o.data.name = name; return o
def unwrap(objs, angle=60, margin=.002, uv=True):
    pick(*objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if uv: bpy.ops.uv.smart_project(angle_limit=radians(angle), island_margin=margin, area_weight=.3)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=margin); bpy.ops.object.mode_set(mode='OBJECT')
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def bake(objs, name, size=2048, samples=8, glow=False): # returns one plain material that carries the painted pictures
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = samples; S.cycles.use_denoising = False; img = {}
    for part in ['color', 'orm', 'normal'] + ['glow'] * glow:
        I = img[part] = bpy.data.images.new(f'{name}-{part}', size, size, alpha=False); I.colorspace_settings.name = 'sRGB' if part in ('color', 'glow') else 'Non-Color'
        for k in mats.values():
            L = k['m'].node_tree.links; k['im'].image = I; k['m'].node_tree.nodes.active = k['im']
            if part == 'normal': L.new(k['bs'].outputs[0], k['out'].inputs[0]); continue
            v = k[part]; L.new(v, k['em'].inputs[0]) if hasattr(v, 'node') else ([L.remove(l) for l in list(k['em'].inputs[0].links)], setattr(k['em'].inputs[0], 'default_value', v)); L.new(k['em'].outputs[0], k['out'].inputs[0])
        S.cycles.samples = samples * (3 if part == 'normal' else 1); pick(*objs); bpy.ops.object.bake(type='NORMAL' if part == 'normal' else 'EMIT', margin=6); I.pack(); print('baked', name, part, flush=True)
    F = bpy.data.materials.new(name); F.use_nodes = True; N, L = F.node_tree.nodes, F.node_tree.links; bs = next(x for x in N if x.type == 'BSDF_PRINCIPLED'); t = {}
    for k, I in img.items(): t[k] = N.new('ShaderNodeTexImage'); t[k].image = I
    sp = N.new('ShaderNodeSeparateColor'); L.new(t['orm'].outputs[0], sp.inputs[0]); L.new(t['color'].outputs[0], bs.inputs['Base Color']); L.new(sp.outputs[1], bs.inputs['Roughness']); L.new(sp.outputs[2], bs.inputs['Metallic']); nm = N.new('ShaderNodeNormalMap'); L.new(t['normal'].outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], bs.inputs['Normal'])
    if glow: L.new(t['glow'].outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1
    for o in objs: o.data.materials.clear(); o.data.materials.append(F); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
    return F
def export(objs, path, quality=85, **k):
    pick(*objs); bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, use_active_scene=True, export_image_format='JPEG', export_image_quality=quality, export_yup=True, export_tangents=False, export_attributes=False, export_animations=False, **k)
def stage(target, eye, name='shot', lens=60, res=(1100, 800), samples=24, path=None): # lamps and a camera for a check render
    S = bpy.context.scene; c = bpy.data.collections.get('Stage')
    if not c: c = bpy.data.collections.new('Stage'); S.collection.children.link(c)
    for o in list(c.objects): bpy.data.objects.remove(o)
    w = S.world = bpy.data.worlds.get('stage') or bpy.data.worlds.new('stage'); w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.5, .56, .62, 1); bg.inputs[1].default_value = .5
    T = Vector(target); E = Vector(eye); d = (E - T).length; right = (E - T).cross(Vector((0, 0, 1))).normalized()
    for off, e in ((right * -.9 + Vector((0, 0, 1.1)), 26), (right * 1.1 + Vector((0, 0, .5)), 10)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e * d * d; l.size = .6 * d; o = bpy.data.objects.new('l', l); o.location = E * .5 + T * .5 + off * d; o.rotation_euler = (T - o.location).to_track_quat('-Z', 'Y').to_euler(); c.objects.link(o)
    cam = bpy.data.cameras.new(name); cam.clip_start = .01; o = bpy.data.objects.new(name, cam); c.objects.link(o); cam.lens = lens; o.location = E; o.rotation_euler = (T - E).to_track_quat('-Z', 'Y').to_euler(); S.camera = o; S.render.resolution_x, S.render.resolution_y = res
    S.render.engine = 'CYCLES'; S.cycles.samples = samples; S.cycles.use_denoising = True
    if path: S.render.filepath = path; bpy.ops.render.render(write_still=True)
