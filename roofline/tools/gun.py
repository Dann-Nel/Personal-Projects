"""Models, paints and bakes the rifle: assets/models/rifle.glb. Only needed to change the gun.
Usage: python3 gun.py <roofline/assets/models> [preview.png]   (needs `pip install bpy`, or: blender -b -P gun.py -- <args>)
Axes while modelling: x right, y forwards, z up, in metres. The export turns that into the game's x, y up, -z forwards."""
import bpy, sys
from math import pi, sin, cos, radians
from mathutils import Matrix
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]; OUT = A[0]; PREVIEW = A[1] if len(A) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; parts = []
def add(name, v, f, mat, bevel=0, seg=1, cut=(), smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); o = bpy.data.objects.new(name, me); S.collection.objects.link(o); o['mat'] = mat
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    for c in cut: m = o.modifiers.new('cut', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
    if bevel: b = o.modifiers.new('bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = radians(28); b.harden_normals = smooth
    o.select_set(False); parts.append(o); return o
def side(name, pts, w, mat, bevel=.003, x=0, **k): # an outline seen from the side, given a width
    n = len(pts); return add(name, [(x + s * w / 2, y, z) for s in (-1, 1) for y, z in pts], [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat, bevel, **k)
def front(name, pts, y0, y1, mat, bevel=.003, **k): # an outline seen from the muzzle, given a length
    n = len(pts); return add(name, [(x, y, z) for y in (y0, y1) for x, z in pts], [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], mat, bevel, **k)
def box(name, x, y, z, w, d, h, mat, bevel=.0015, tilt=0, **k):
    c, s = cos(tilt), sin(tilt); return side(name, [(y + a * c - b * s, z + a * s + b * c) for a, b in ((-d / 2, -h / 2), (d / 2, -h / 2), (d / 2, h / 2), (-d / 2, h / 2))], w, mat, bevel, x=x, **k)
def ring(r, n, cx=0, cz=0, turn=0): return [(cx + r * cos(2 * pi * i / n + turn), cz + r * sin(2 * pi * i / n + turn)) for i in range(n)]
def rod(name, r, y0, y1, z, mat, bevel=.0012, n=20, x=0, **k): return front(name, ring(r, n, x, z), y0, y1, mat, bevel, **k)
def pin(name, r, x0, x1, y, z, mat, n=12, bevel=.0008, turn=0): return side(name, ring(r, n, y, z, turn), abs(x1 - x0), mat, bevel, x=(x0 + x1) / 2)
def lathe(name, prof, z, mat, n=24): # rings of (forwards, radius)
    v = [(r * cos(2 * pi * i / n), y, z + r * sin(2 * pi * i / n)) for y, r in prof for i in range(n)]; m = len(prof)
    return add(name, v, [[a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i] for a in range(m - 1) for i in range(n)] + [list(range(n)), list(range((m - 1) * n, m * n))], mat, .0008, 1)
def rrect(w, h, r, cz, n=3): return [(sx * (w - r) + r * cos(a), cz + sz * (h - r) + r * sin(a)) for sx, sz, a0 in ((1, 1, 0), (-1, 1, pi / 2), (-1, -1, pi), (1, -1, 3 * pi / 2)) for a in [a0 + i * pi / 2 / n for i in range(n + 1)]]
cutters = []
def knife(fn, *a, **k): o = fn(*a, **k); parts.remove(o); o.hide_render = True; o.hide_set(True); cutters.append(o); return o

# ---- receiver
port = knife(box, 'c', .031, .108, .027, .016, .078, .025, 'steel', 0)
lines = [knife(box, 'c', s * .0285, y, z, .004, d, h, 'steel', 0, t) for s in (-1, 1) for y, z, d, h, t in ((.225, .03, .004, .05, .35), (.236, .03, .004, .05, .35), (.02, .008, .13, .0035, 0))]
side('upper', [(-.088, -.008), (-.088, .034), (-.07, .053), (.25, .053), (.268, .04), (.268, -.008)], .056, 'coat', .0045, cut=[port] + lines)
box('bolt', .0225, .108, .027, .006, .072, .019, 'steel', .002); box('bolt2', .0255, .128, .027, .004, .012, .019, 'dark', .001)
box('door', .0295, .108, .0115, .003, .074, .005, 'coat', .001); side('deflect', [(.052, .012), (.052, .04), (.064, .036), (.064, .016)], .012, 'coat', .003, x=.0285)
pocket = [knife(side, 'c', [(.122, -.022), (.186, -.018), (.182, -.058), (.124, -.062)], .005, 'steel', 0, x=s * .0245) for s in (-1, 1)]
side('lower', [(-.09, -.006), (-.09, -.024), (-.064, -.046), (.092, -.046), (.104, -.08), (.202, -.072), (.206, -.034), (.258, -.02), (.258, -.006)], .048, 'poly', .004, cut=pocket)
for s in (-1, 1):
    for i in range(5): box('grip%d' % i, s * .0225, .1545, -.028 - i * .0075, .003, .05, .0028, 'poly', .0008, .06)
    for y, z, r in ((-.066, -.018, .0052), (.036, -.026, .0045), (-.012, -.028, .0036), (.236, -.013, .0052), (.246, .04, .004)): pin('pin', r, s * .024, s * (.0285 if z > 0 else .0262), y, z, 'steel', 6 if r > .005 else 24)
    pin('selector', .008, s * .023, s * .028, -.034, -.026, 'dark'); box('lever', s * .029, -.024, -.0255, .0035, .026, .0065, 'dark', .0015, .12)
box('bolt release', -.0265, .066, -.02, .006, .02, .024, 'dark', .002); box('mag button', .0262, .086, -.03, .006, .013, .01, 'steel', .002)
side('charging', [(-.1, .043), (-.1, .054), (-.06, .054), (-.06, .043)], .05, 'dark', .003); [box('latch', s * .027, -.088, .0485, .012, .016, .008, 'steel', .002) for s in (-1, 1)]
# ---- handguard: eight sides, cut through so the barrel shows
hx = [(.0165, .056), (.03, .04), (.03, .0), (.0185, -.018), (-.0185, -.018), (-.03, .0), (-.03, .04), (-.0165, .056)]
slot = [knife(front, 'c', [(a, b) for a, b in rrect(.02, .0052, .005, 0)], 0, 1, 'steel', 0) for _ in range(0)]
def slotted(y, z, x): return knife(side, 'c', [(y + a, z + b) for a, b in rrect(.0195, .0052, .005, 0)], .014, 'steel', 0, x=x)
under = [knife(front, 'c', [(-.0055, -.03), (.0055, -.03), (.0055, -.012), (-.0055, -.012)], y - .02, y + .02, 'steel', 0) for y in (.31, .36, .41, .46, .51)]
bore = knife(rod, 'c', .0232, .26, .6, .019, 'steel', 0)
front('guard', hx, .266, .572, 'coat', .0035, cut=[bore] + [slotted(y, z, s * .03) for s in (-1, 1) for y in (.306, .358, .41, .462, .514) for z in (.02,)] + under)
[side('guard cap%d' % s, [(.268, -.016), (.268, .054), (.281, .054), (.281, -.016)], .003, 'dark', .001, x=s * .0308) for s in (-1, 1)]
# ---- barrel
lathe('barrel', [(.26, .0135), (.33, .0135), (.335, .0115), (.6, .0112), (.605, .0128), (.636, .0128), (.64, .0108), (.725, .0106)], .018, 'steel')
rod('gas tube', .0042, .28, .57, .043, 'steel', .0004, 20); box('gas block', 0, .59, .03, .026, .03, .04, 'dark', .004)
vent = [knife(box, 'c', 0, y, .018, .06, .0085, .012, 'steel', 0, .35) for y in (.742, .757, .772)] + [knife(box, 'c', 0, y, .036, .009, .0085, .02, 'steel', 0, .35) for y in (.742, .757, .772)] + [knife(rod, 'c', .0068, .7, .82, .018, 'steel', 0)]
lathe('brake', [(.712, .0125), (.716, .0165), (.73, .0178), (.785, .0178), (.79, .016), (.794, .0125)], .018, 'dark'); [setattr(parts[-1].modifiers.new('cut', 'BOOLEAN'), 'object', c) for c in vent]
for m in parts[-1].modifiers:
    if m.type == 'BOOLEAN': m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
# ---- rail
front('rail', [(-.0078, .05), (-.0078, .0585), (-.0128, .0615), (-.0128, .0635), (.0128, .0635), (.0128, .0615), (.0078, .0585), (.0078, .05)], -.066, .566, 'dark', .0006)
for i in range(31): front('tooth', [(-.0128, .0615), (-.0142, .0645), (-.0118, .0695), (.0118, .0695), (.0142, .0645), (.0128, .0615)], -.062 + i * .0205, -.0515 + i * .0205, 'dark', .0007)
# ---- grip, trigger, magazine
back = [(-.071, -.044), (-.083, -.062), (-.0885, -.085), (-.104, -.125), (-.1235, -.166), (-.128, -.178)]; fore = [(-.08, -.184), (-.074, -.17), (-.066, -.152), (-.0635, -.14), (-.055, -.128), (-.0475, -.112), (-.0445, -.1), (-.0365, -.086), (-.0335, -.07), (-.026, -.05), (-.022, -.044)]
side('pistol grip', back + fore, .038, 'rubber', .0125, seg=3); side('grip cap', [(-.13, -.176), (-.131, -.185), (-.081, -.191), (-.079, -.182)], .034, 'dark', .003)
g = [(-.03, -.045), (-.026, -.07), (-.016, -.079), (.05, -.079), (.064, -.073), (.072, -.045)]; gi = [(.066, -.045), (.0595, -.069), (.048, -.0745), (-.014, -.0745), (-.022, -.068), (-.026, -.045)]
side('trigger guard', g + gi, .012, 'dark', .0014); side('trigger', [(.004, -.044), (.004, -.056), (.0095, -.069), (.0135, -.068), (.0105, -.056), (.0125, -.044)], .0065, 'steel', .0015)
mag = lambda t, e: (.153 + t * t * .062 + e * .0315 * cos(t * .42), -.05 - t * .205 + e * .0315 * sin(t * .42)); T = [i / 9 for i in range(10)]
side('magazine', [mag(t, -1) for t in T] + [mag(t, 1) for t in reversed(T)], .0285, 'mag', .0035)
for t in (.36, .47, .58, .69, .8): p, q = mag(t, -.82), mag(t, .82); r = mag(t + .035, .82); w = mag(t + .035, -.82); side('rib', [p, q, r, w], .0312, 'mag', .0014)
p, q, r, w = mag(.965, -1.12), mag(.965, 1.12), mag(1.03, 1.16), mag(1.03, -1.12); side('mag foot', [p, q, r, w], .034, 'rubber', .004); p, q, r, w = mag(.2, -.3), mag(.2, .3), mag(.3, .3), mag(.3, -.3); side('window', [p, q, r, w], .0296, 'glow', .001)
# ---- stock
rod('tube', .0155, -.255, -.086, .014, 'dark', .001); [rod('nut%d' % i, .0195, -.099 - i * .009, -.092 - i * .009, .014, 'steel', .0008, 12) for i in range(2)]
hole = knife(side, 'c', [(-.17, -.03), (-.25, -.075), (-.275, -.075), (-.275, -.022), (-.18, -.016)], .1, 'steel', 0)
side('stock', [(-.128, -.004), (-.128, .032), (-.15, .041), (-.292, .041), (-.302, .034), (-.302, -.092), (-.268, -.098), (-.21, -.066), (-.15, -.026)], .04, 'poly', .0055, cut=[hole])
side('cheek', [(-.145, .036), (-.16, .049), (-.282, .049), (-.292, .038)], .033, 'rubber', .0055); side('pad', [(-.3, .044), (-.3, -.1), (-.317, -.104), (-.324, -.09), (-.324, .034), (-.316, .046)], .042, 'rubber', .0055)
for i in range(7): box('pad rib', 0, -.3225, .025 - i * .0165, .0425, .006, .0045, 'dark', .001)
[pin('stock pin%d' % s, .006, s * .019, s * .0215, -.16, .014, 'steel', 6) for s in (-1, 1)]
# ---- reflex sight. The window matches the glass and reticle placed by world.js
Z = .1265; window = knife(front, 'c', rrect(.0285, .025, .009, Z), .06, .2, 'steel', 0)
front('hood', rrect(.0345, .031, .0125, Z), .088, .13, 'dark', .0018, cut=[window]); side('sight base', [(.056, .069), (.056, .083), (.07, .096), (.132, .096), (.146, .083), (.146, .069)], .038, 'coat', .003)
side('clamp', [(.07, .06), (.07, .078), (.13, .078), (.13, .06)], .043, 'dark', .003); pin('clamp nut', .0065, .02, .028, .1, .068, 'steel', 6); pin('dial', .0085, .033, .043, .106, .114, 'steel', 18); pin('dial2', .009, -.026, -.019, .074, .083, 'dark')
rod('top dial', .0075, .1, .1, Z, 'steel', 0) and parts.pop()
# ---- lamp, foregrip stop, marks
rod('lamp', .0135, .505, .585, .02, 'dark', .002, x=.0475); lathe('lamp head', [(.573, .0135), (.579, .0165), (.605, .0165), (.607, .0145)], .02, 'steel'); parts[-1].location.x = .0475; rod('lamp glass', .0132, .6, .6078, .02, 'lens', .0006, x=.0475); box('lamp mount', .0345, .545, .02, .014, .034, .016, 'dark', .002)
side('hand stop', [(.545, -.017), (.548, -.036), (.538, -.04), (.516, -.017)], .024, 'rubber', .004)
for s in (-1, 1): box('stripe', s * .0286, .15, .0465, .0018, .15, .0045, 'accent', .0005); box('glow', s * .031, .54, .034, .0016, .05, .0032, 'glow', .0005); box('stripe2', s * .0205, -.225, .024, .0016, .1, .006, 'accent', .0005)

# ---- one mesh
dg = bpy.context.evaluated_depsgraph_get(); KIND = dict(coat=((.052, .058, .06), .46, .55), poly=((.03, .032, .033), .62, 0), dark=((.016, .017, .018), .4, .75), steel=((.27, .27, .265), .3, 1), mag=((.036, .038, .038), .55, 0), rubber=((.014, .014, .015), .82, 0), accent=((.0, .43, .4), .42, .1), glow=((.05, .85, .78), .4, 0), lens=((.35, .6, .75), .08, 0))
mats = {}
for k, (col, ro, me) in KIND.items():
    m = mats[k] = bpy.data.materials.new(k); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links; N.clear(); n = lambda t, **a: [x := N.new('ShaderNode' + t), [setattr(x, i, j) for i, j in a.items()]][0]
    val = lambda s, v: setattr(s, 'default_value', v); tc = n('TexCoord'); geo = n('NewGeometry'); bev = n('Bevel', samples=8); val(bev.inputs['Radius'], .0022)
    # wear: where a rounded normal differs from the true one there is an edge; noise breaks it up
    dot = n('VectorMath', operation='DOT_PRODUCT'); L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
    ns = n('TexNoise'); val(ns.inputs['Scale'], 70); val(ns.inputs['Detail'], 8); L.new(tc.outputs['Object'], ns.inputs['Vector']); big = n('TexNoise'); val(big.inputs['Scale'], 14); val(big.inputs['Detail'], 5); L.new(tc.outputs['Object'], big.inputs['Vector'])
    M = lambda op, a, b=None, clamp=False: [x := n('Math', operation=op, use_clamp=clamp), [(L.new(v, x.inputs[i]) if hasattr(v, 'node') else val(x.inputs[i], v)) for i, v in enumerate((a, b)) if v is not None]][0].outputs[0]
    edge = M('SUBTRACT', 1, dot.outputs['Value']); wear = M('MULTIPLY', M('SUBTRACT', M('ADD', M('MULTIPLY', edge, 9), M('MULTIPLY', ns.outputs[0], 1.1)), .93), 5, True); wear = M('MULTIPLY', wear, dict(coat=.85, dark=.7, poly=.35, mag=.4, accent=.6, steel=.3).get(k, 0))
    # long thin scratches
    mp = n('Mapping'); val(mp.inputs['Scale'], (60, 9, 260)); val(mp.inputs['Rotation'], (.5, 0, 0)); L.new(tc.outputs['Object'], mp.inputs[0]); sc = n('TexNoise'); val(sc.inputs['Scale'], 3); val(sc.inputs['Detail'], 2); L.new(mp.outputs[0], sc.inputs['Vector']); scr = M('MULTIPLY', M('MULTIPLY', M('SUBTRACT', sc.outputs[0], .69), 14, True), .25 if k in ('coat', 'dark', 'mag', 'poly') else 0)
    ao = n('AmbientOcclusion', samples=16); val(ao.inputs['Distance'], .02); aof = M('POWER', ao.outputs['AO'], 1.3); dirt = M('MULTIPLY', M('SUBTRACT', 1, aof), M('ADD', big.outputs[0], .2), True)
    mix = lambda f, a, b: [x := n('Mix', data_type='RGBA'), [(L.new(v, x.inputs[i]) if hasattr(v, 'node') else val(x.inputs[i], v)) for i, v in ((0, f), (6, a), (7, b))]][0].outputs[2]
    tone = M('ADD', M('MULTIPLY', big.outputs[0], .5), .75); base = mix(1, (*col, 1), (*col, 1)); tn = n('Mix', data_type='RGBA', blend_type='MULTIPLY'); val(tn.inputs[0], 1); L.new(base, tn.inputs[6]); L.new(tone, tn.inputs[7])
    bare = (.36, .35, .33, 1) if me or k == 'accent' else (.1, .1, .1, 1); c1 = mix(M('MAXIMUM', wear, scr), tn.outputs[2], bare); color = mix(M('MULTIPLY', dirt, .55), c1, (.055, .045, .034, 1)) if k not in ('glow', 'lens') else base
    rough = M('ADD', M('ADD', ro - .08, M('MULTIPLY', ns.outputs[0], .16)), M('SUBTRACT', M('MULTIPLY', dirt, .3), M('MULTIPLY', wear, .14)), True); metal = M('MAXIMUM', me, M('MULTIPLY', wear, .9 if me or k == 'accent' else 0), True)
    orm = n('CombineColor'); [L.new(v, orm.inputs[i]) for i, v in enumerate((aof, rough, metal))]
    grain = n('TexNoise' if k != 'rubber' else 'TexVoronoi'); val(grain.inputs['Scale'], dict(rubber=620, poly=900, mag=900).get(k, 1500)); L.new(tc.outputs['Object'], grain.inputs['Vector']); bp = n('Bump'); val(bp.inputs['Distance'], .0004); val(bp.inputs['Strength'], dict(rubber=.55, poly=.3, mag=.3).get(k, .1)); L.new(grain.outputs[0], bp.inputs['Height']); L.new(bev.outputs[0], bp.inputs['Normal'])
    bs = n('BsdfPrincipled'); L.new(bp.outputs[0], bs.inputs['Normal']); em = n('Emission'); out = n('OutputMaterial'); im = n('TexImage'); im.name = 'bake'; m['s'] = 1; mats[k] = (m, color, orm.outputs[0], bs, em, out, im)
objs = []
for o in parts:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); me.materials.clear(); me.materials.append(mats[o['mat']][0]); [setattr(p, 'material_index', 0) for p in me.polygons]; q = bpy.data.objects.new(o.name, me); S.collection.objects.link(q); objs.append(q)
for o in parts + cutters: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in objs]; bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); G = bpy.context.object; G.name = 'rifle'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.uv.smart_project(angle_limit=radians(60), island_margin=.0015, area_weight=.3); bpy.ops.uv.pack_islands(margin=.002); bpy.ops.object.mode_set(mode='OBJECT')
G.data.polygons.foreach_set('use_smooth', [True] * len(G.data.polygons)); print('tris', len(G.data.polygons), 'size', [round(v, 3) for v in G.dimensions])
# ---- bake
if OUT == 'count': sys.exit()
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = 10; S.cycles.use_denoising = False; R = 2048; img = {}
def bake(name, kind, srgb):
    I = img[name] = bpy.data.images.new(name, R, R, alpha=False); I.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    for m, color, orm, bs, em, out, im in mats.values():
        L = m.node_tree.links; im.image = I; m.node_tree.nodes.active = im
        if kind == 'EMIT': L.new(color if name == 'color' else orm, em.inputs[0]); L.new(em.outputs[0], out.inputs[0])
        else: L.new(bs.outputs[0], out.inputs[0])
    bpy.ops.object.bake(type=kind, margin=6); I.pack(); print('baked', name, flush=True)
bake('color', 'EMIT', True); bake('orm', 'EMIT', False); bake('normal', 'NORMAL', False)
F = bpy.data.materials.new('rifle'); F.use_nodes = True; N, L = F.node_tree.nodes, F.node_tree.links; bs = next(x for x in N if x.type == 'BSDF_PRINCIPLED'); t = {}
for k, I in img.items(): t[k] = N.new('ShaderNodeTexImage'); t[k].image = I
sp = N.new('ShaderNodeSeparateColor'); L.new(t['orm'].outputs[0], sp.inputs[0]); L.new(t['color'].outputs[0], bs.inputs['Base Color']); L.new(sp.outputs[1], bs.inputs['Roughness']); L.new(sp.outputs[2], bs.inputs['Metallic']); nm = N.new('ShaderNodeNormalMap'); L.new(t['normal'].outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], bs.inputs['Normal'])
G.data.materials.clear(); G.data.materials.append(F); [setattr(p, 'material_index', 0) for p in G.data.polygons]
G.select_set(True); bpy.ops.export_scene.gltf(filepath=OUT.rstrip('/') + '/rifle.glb', export_format='GLB', use_selection=True, export_image_format='JPEG', export_image_quality=88, export_yup=True, export_tangents=False)
if PREVIEW:
    w = S.world = bpy.data.worlds.new('w'); w.use_nodes = True; bg = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND'); bg.inputs[0].default_value = (.5, .56, .62, 1); bg.inputs[1].default_value = .55
    for loc, e, sz in (((1.2, .3, 1.2), 30, .8), ((1, -.9, .3), 12, .5), ((-1, .6, .8), 16, .6)): l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = sz; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (Matrix.Identity(3) @ (o.location * -1).to_track_quat('-Z', 'Y').to_matrix()).to_euler(); S.collection.objects.link(o)
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); S.collection.objects.link(o); S.camera = o; c.lens = 62; S.render.resolution_x, S.render.resolution_y = 1600, 800; S.cycles.samples = 48; S.cycles.use_denoising = True; S.view_settings.look = 'None'
    from mathutils import Vector
    tgt = Vector((0, .23, -.03)); o.location = (1.35, -.42, .42); o.rotation_euler = (tgt - o.location).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = PREVIEW; bpy.ops.render.render(write_still=True)
