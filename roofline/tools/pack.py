"""Jetpack, its class extras, Anvil's minigun and the light rifle that others carry: assets/models/gear.glb.
Usage: blender -b -P pack.py -- <roofline/assets/models>"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit; from kit import *
PAINT = dict(shell=('armour', (.62, .62, .6)), poly=('poly', (.05, .056, .06)), dark=('dark', (.022, .024, .026)), coat=('coat', (.05, .056, .058)), steel=('steel', (.3, .3, .29)), burnt=('steel', (.23, .17, .13)), rubber=('rubber', (.016, .016, .017)), web=('web', (.06, .058, .05)), brass=('steel', (.42, .27, .09)), glow=('poly', (.8, .8, .8)), olive=('coat', (.075, .08, .055)), throat=('rubber', (.006, .005, .005)), canister=('armour', (.68, .74, .7)))
def group(name): # everything made since the last call, as one mesh
    q = finish(); return join(q, name) if q else None
def bolt(x, y, z, axis='y', r=.004, h=.003, m='steel'): return lathe('bolt', [(-h / 2, r), (h / 2, r)], m, (x, y, z), axis, 6, .0006)

def jetpack(): # worn on the back: the wearer is at +y, the outside at -y
    G = {}
    # frame and body
    side('body', [(.048, -.17), (.052, .15), (.036, .178), (-.02, .186), (-.044, .165), (-.05, .06), (-.05, -.13), (-.034, -.172)], .235, 'poly', .009, seg=2)
    side('spine', [(.046, -.14), (.062, -.12), (.062, .13), (.046, .15)], .13, 'rubber', .006); [box('pad', s * .062, .062, z, .07, .014, .085, 'web', .006) for s in (-1, 1) for z in (.09, -.075)]
    for s in (-1, 1):
        box('rail', s * .108, -.001, 0, .014, .085, .33, 'dark', .003); [bolt(s * .1165, y, z, 'x') for y in (-.025, .025) for z in (-.14, 0, .14)]
        # tank, bands and engine
        X = s * .155; Y = -.035
        lathe('collar', [(.126, .034), (.13, .0405), (.142, .0405), (.146, .034)], 'dark', (X, Y, 0), 'z', 24, .0008); lathe('cap', [(.144, .012), (.147, .017), (.166, .017), (.169, .013)], 'steel', (X, Y, 0), 'z', 12, .0008); lathe('valve', [(.166, .005), (.177, .005)], 'burnt', (X, Y, 0), 'z', 8)
        for z in (.085, -.05): lathe('band', [(z - .009, .049), (z - .008, .0535), (z + .008, .0535), (z + .009, .049)], 'web', (X, Y, 0), 'z', 24); box('buckle', X, Y - .054, z, .018, .006, .022, 'steel', .0016)
        lathe('throttle', [(-.13, .049), (-.133, .0555), (-.158, .0555), (-.163, .05), (-.172, .046), (-.176, .037)], 'dark', (X, Y, 0), 'z', 24, .001); [box('fin', X + cos(a) * .0565, Y + sin(a) * .0565, -.146, .0045, .006, .02, 'steel', .001) for a in [i * pi / 5 + .3 for i in range(10)]]
        lathe('bell', [(-.172, .03), (-.18, .0335), (-.186, .031), (-.2, .037), (-.222, .0465), (-.247, .0535), (-.262, .0555), (-.262, .0525), (-.244, .05), (-.22, .043), (-.2, .034), (-.19, .022)], 'burnt', (X, Y, 0), 'z', 24); lathe('throat', [(-.204, .001), (-.202, .035)], 'throat', (X, Y, 0), 'z', 18)
        for a in (.6, 2.2, 4.4): c, d = cos(a), sin(a); tube('strut', [(X + c * .051, Y + d * .051, -.165), (X + c * .053, Y + d * .053, -.2), (X + c * .0505, Y + d * .0505, -.228)], .0032, 'steel', 6)
        tube('fuel', [(X, Y - .01, -.12), (X - s * .02, Y - .052, -.13), (s * .1, -.062, -.13), (s * .075, -.058, -.105)], .0055, 'rubber', 8); tube('line', [(X, Y, .157), (X - s * .025, Y - .006, .18), (s * .1, -.03, .182), (s * .075, -.03, .165)], .0045, 'rubber', 8)
        lathe('fit', [(-.004, .0075), (.004, .0075)], 'brass', (s * .0745, -.0565, -.103), 'y', 6, .001)
    box('vent', 0, -.058, -.128, .1, .016, .05, 'dark', .003); [box('louvre', 0, -.067, -.146 + i * .0115, .09, .009, .003, 'steel', .0008, .5) for i in range(4)]
    box('intake', 0, -.028, .186, .1, .05, .016, 'dark', .004); [box('grille', x, -.028, .1945, .0035, .042, .005, 'steel', .0008) for x in np.linspace(-.04, .04, 9)]
    G['pack_body'] = group('pack_body')
    slots = [knife(box, 'c', 0, -.062, .1 + i * .011, .1, .03, .0045, 'dark', 0) for i in range(4)]
    side('plate', [(-.048, -.092), (-.064, -.08), (-.071, .02), (-.066, .148), (-.046, .172), (-.03, .172), (-.03, -.092)], .15, 'shell', .006, cut=slots, seg=2); [side('wing', [(-.046, -.06), (-.058, -.05), (-.06, .1), (-.046, .125), (-.03, .125), (-.03, -.06)], .024, 'shell', .004, x=s * .093) for s in (-1, 1)]
    [bolt(s * .062, -.0715, z, 'y', .0036) for s in (-1, 1) for z in (-.07,)]; [bolt(s * .062, -.069, .135, 'y', .0036) for s in (-1, 1)]
    for s in (-1, 1): lathe('tank', [(-.13, .044), (-.124, .0485), (.095, .0485), (.112, .046), (.126, .038), (.132, .03)], 'shell', (s * .155, -.035, 0), 'z', 24)
    G['pack_shell'] = group('pack_shell')
    for s in (-1, 1): lathe('ring', [(.0145, .0486), (.0155, .0502), (.0215, .0502), (.0225, .0486)], 'glow', (s * .155, -.035, 0), 'z', 24); box('mark', s * .093, -.0605, .02, .006, .003, .07, 'glow', .0008)
    box('gauge', 0, -.0665, -.101, .05, .004, .005, 'glow', .001); G['pack_glow'] = group('pack_glow')
    return G
def extras():
    G = {}
    for s in (-1, 1): # Kestrel's steering vanes
        o = [side('vane', [(-.02, -.03), (-.17, .03), (-.205, .1), (-.19, .112), (-.1, .098), (-.01, .06)], .009, 'shell', .003), side('spar', [(0, -.012), (-.15, .05), (-.16, .064), (0, .012)], .014, 'dark', .002), lathe('hinge', [(-.045, .011), (.055, .011)], 'steel', (0, 0, 0), 'z', 12, .001)]
        for q in o: move(q, (s * .222, -.045, .02), (0, 0, s * .5))
        box('arm', s * .208, -.036, .02, .03, .018, .03, 'dark', .003)
    G['vanes'] = group('vanes')
    for s in (-1, 1): o = side('edge', [(-.172, .034), (-.207, .1), (-.2, .103), (-.165, .036)], .0115, 'glow', .001); move(o, (s * .222, -.045, .02), (0, 0, s * .5))
    G['vanes_glow'] = group('vanes_glow')
    for s in (-1, 1): # Cipher's listening masts
        lathe('mast', [(.17, .011), (.2, .011), (.205, .0065), (.33, .0062), (.335, .0045), (.52, .0032)], 'dark', (s * .1, -.02, 0), 'z', 10); lathe('coil', [(.23 + .006 * i, .0095 if i % 2 else .0068) for i in range(13)], 'brass', (s * .1, -.02, 0), 'z', 10); lathe('tipc', [(.515, .006), (.545, .006)], 'dark', (s * .1, -.02, 0), 'z', 10, .001)
    box('dish', 0, -.03, .22, .085, .022, .05, 'poly', .004); [box('rib', x, -.0425, .22, .004, .004, .038, 'dark', .0008) for x in np.linspace(-.03, .03, 5)]; G['masts'] = group('masts')
    for s in (-1, 1): lathe('tip', [(.545, .0058), (.56, .0055), (.566, .002)], 'glow', (s * .1, -.02, 0), 'z', 10)
    G['masts_glow'] = group('masts_glow')
    lathe('can', [(-.105, .012), (-.1, .036), (-.09, .045), (.09, .045), (.1, .036), (.105, .012)], 'canister', (0, -.03, -.25), 'x', 24); [lathe('hoop', [(x - .008, .0455), (x - .007, .0495), (x + .007, .0495), (x + .008, .0455)], 'web', (0, -.03, -.25), 'x', 24) for x in (-.055, .055)]
    [lathe('nut', [(s * .1, .016), (s * .118, .016)], 'steel', (0, -.03, -.25), 'x', 6, .001) for s in (-1, 1)]; [box('hanger', x, -.012, -.198, .018, .03, .03, 'dark', .003) for x in (-.055, .055)]; tube('hose', [(.112, -.03, -.25), (.135, -.035, -.225), (.12, -.045, -.18), (.09, -.05, -.15)], .006, 'rubber', 8); G['canister'] = group('canister')
    lathe('level', [(-.016, .0452), (-.015, .0468), (.015, .0468), (.016, .0452)], 'glow', (0, -.03, -.25), 'x', 24); G['canister_glow'] = group('canister_glow'); return G
def minigun(): # points along +y; hands: grip at (0, -.085, -.115), top handle at (0, .2, .09)
    G = {}; Z = .018; ax = (0, 0, Z); R = .031
    for i in range(6): a = i * pi / 3; x, z = cos(a) * R, sin(a) * R; lathe('barrel', [(.33, .0112), (.6, .0105), (.602, .0125), (.622, .0125), (.624, .0102), (.735, .0098), (.738, .0118), (.762, .0118), (.764, .0098), (.762, .0068), (.7, .006)], 'steel', (x, 0, Z + z), 'y', 12)
    holes = [knife(rod, 'c', .0125, .3, .9, Z + sin(i * pi / 3) * R, 'steel', 0, 12, cos(i * pi / 3) * R) for i in range(6)] 
    for y0, y1, r in ((.488, .512, .052), (.7, .722, .0505)): rod('clamp', r, y0, y1, Z, 'dark', .002, 30, cut=holes)
    lathe('axle', [(.33, .013), (.71, .013), (.716, .008)], 'dark', ax, 'y', 12); [bolt(cos(a) * .044, .513, Z + sin(a) * .044, 'y', .0035) for a in [pi / 6 + i * pi / 3 for i in range(6)]]; G['mini_barrels'] = group('mini_barrels')
    slots = [knife(box, 'c', cos(a) * .064, .29, Z + sin(a) * .064, .02, .07, .02, 'dark', 0) for a in [i * pi / 4 + pi / 8 for i in range(8)]]
    lathe('shroud', [(.165, .05), (.17, .061), (.345, .061), (.352, .0585), (.352, .05), (.25, .049)], 'olive', ax, 'y', 32, .001, cut=slots); lathe('race', [(.338, .06), (.34, .0655), (.358, .0655), (.36, .06), (.36, .047)], 'dark', ax, 'y', 32, .001)
    lathe('rotor', [(.2, .046), (.342, .046), (.344, .02)], 'steel', ax, 'y', 18)
    side('receiver', [(-.06, -.04), (-.07, .02), (-.06, .062), (.12, .07), (.178, .064), (.182, -.035), (.15, -.052), (-.03, -.056)], .096, 'olive', .007, seg=2); [side('plate', [(-.035, -.022), (-.035, .036), (.05, .042), (.06, .03), (.06, -.022)], .004, 'coat', .0015, x=s * .049) for s in (-1, 1)]; [bolt(s * .051, y, z, 'x') for s in (-1, 1) for y, z in ((-.026, -.014), (-.026, .03), (.05, -.014), (.045, .033))]
    lathe('motor', [(-.02, .02), (-.018, .027), (.1, .027), (.104, .022), (.112, .02)], 'dark', (.062, 0, .05), 'y', 18, .001); [lathe('fin', [(y, .0265), (y + .001, .0305), (y + .004, .0305), (y + .005, .0265)], 'steel', (.062, 0, .05), 'y', 18) for y in np.linspace(0, .08, 7)]; box('battery', -.06, .03, .045, .032, .11, .05, 'poly', .004); box('latch', -.0775, .03, .045, .004, .02, .03, 'steel', .001)
    lathe('drum', [(-.056, .02), (-.055, .07), (-.05, .0745), (-.036, .0745), (-.034, .071), (.034, .071), (.036, .0745), (.05, .0745), (.055, .07), (.056, .02)], 'olive', (0, .08, -.1), 'x', 32, .0008); [box('rib', s * .0565, .08 + cos(a) * .042, -.1 + sin(a) * .042, .004, .045, .008, 'coat', .001, tilt=a) for s in (-1, 1) for a in [i * pi / 3 for i in range(6)]]; [lathe('hub', [(s * .054, .017), (s * .062, .017)], 'steel', (0, .08, -.1), 'x', 6, .0015) for s in (-1, 1)]
    P = [(.06, .1, -.07), (.082, .115, -.05), (.09, .13, -.02), (.08, .14, .01), (.058, .145, .022)]
    for i in range(12): t = i / 11 * (len(P) - 1); k = min(int(t), len(P) - 2); a, b = Vector(P[k]), Vector(P[k + 1]); c = a.lerp(b, t - k); d = (b - a).normalized(); o = add('link', *loft([[(x, y, z) for x, y in ((-.008, -.03), (.008, -.03), (.008, .03), (-.008, .03))] for z in (-.0052, .0052)]), 'dark' if i % 2 else 'steel', .0015); o.matrix_world = Matrix.Translation(c) @ (lambda y: Matrix((y.cross(d), y, d)).transposed().to_4x4())((Vector((0, 1, 0)) - d * d.y).normalized())
    # top handle, rear grip and trigger
    for y in (.118, .27): side('post', [(y - .014, .055), (y - .009, .1), (y + .009, .1), (y + .014, .055)], .024, 'dark', .003)
    front('bar', ring(.0125, 12, 0, .1), .1, .29, 'dark', .002); front('wrap', ring(.0155, 12, 0, .1), .137, .252, 'rubber', .002); [lathe('ridge', [(y, .0154), (y + .002, .0172), (y + .005, .0172), (y + .007, .0154)], 'rubber', (0, 0, .1), 'y', 12) for y in np.linspace(.146, .236, 7)]
    side('grip', [(-.062, -.05), (-.076, -.08), (-.098, -.15), (-.104, -.172), (-.064, -.18), (-.056, -.15), (-.034, -.085), (-.028, -.05)], .036, 'rubber', .01, seg=2); side('foot', [(-.106, -.17), (-.108, -.18), (-.063, -.188), (-.061, -.178)], .034, 'dark', .003)
    side('guard', [(-.03, -.052), (-.026, -.092), (-.014, -.098), (.014, -.092), (.018, -.052), (.012, -.052), (.009, -.086), (-.014, -.091), (-.02, -.087), (-.024, -.052)], .012, 'dark', .001); side('trigger', [(-.012, -.05), (-.008, -.078), (-.002, -.078), (-.003, -.05)], .008, 'steel', .001)
    lathe('butt', [(-.09, .03), (-.088, .04), (-.064, .042), (-.06, .036)], 'dark', (0, 0, .01), 'y', 18, .001); lathe('pad', [(-.1, .028), (-.098, .036), (-.088, .038)], 'rubber', (0, 0, .01), 'y', 18, .001); G['mini_body'] = group('mini_body')
    lathe('ring', [(.192, .0608), (.193, .0625), (.203, .0625), (.204, .0608)], 'glow', ax, 'y', 32); [box('mark', s * .0515, .115, .05, .003, .05, .006, 'glow', .0008) for s in (-1, 1)]; G['mini_glow'] = group('mini_glow'); return G
def build(): clear('Gear'); palette(PAINT); G = {**jetpack(), **extras(), **minigun()}; print({k: tris(o) for k, o in G.items()}, 'total', sum(map(tris, G.values()))); return G
def carried(path, want=3200): # the first-person rifle, thinned. It keeps its texture places, so the game gives it the same paint
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); o = next(x for x in bpy.data.objects if x not in old and x.type == 'MESH'); pick(o); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.00002); bpy.ops.object.mode_set(mode='OBJECT'); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = want / tris(o); bpy.ops.object.modifier_apply(modifier='d'); o.data.materials.clear(); o.data.shade_smooth(); o.name = o.data.name = 'rifle_far'; return o
def whole(out, size=2048, samples=8):
    G = build(); o = list(G.values())
    for i, q in enumerate(o): q.location = (i * 1.2, 0, 0)
    # glow parts are lit by the game and need no paint
    lit = [q for k, q in G.items() if k.endswith('glow')]; o = [q for q in o if q not in lit]; unwrap(o); bake(o, 'gear', size, samples)
    for q in lit: q.data.materials.clear()
    for q in G.values(): q.location = (0, 0, 0)
    far = carried(out + '/rifle.glb'); export([*G.values(), far], out + '/gear.glb'); print('gear done', tris(far), flush=True)
if __name__ == '__main__' and '--' in sys.argv: kit.scene(); whole(sys.argv[sys.argv.index('--') + 1])
