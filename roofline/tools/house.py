"""What you see when a wall breaks: ragged edges round the hole, rubble, flying chunks and the rooms' furniture: assets/models/house.glb.
Usage: blender -b -P house.py -- <roofline/assets/models>
A wall section is modelled 3 m wide and 3.2 m high with its outer face at y = 0 and the room at +y. The game stretches it to fit."""
import sys, os, random; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit; from kit import *
W, H, T = 3.0, 3.2, .3; MID = 1.52
PAINT = dict(brick=('stone', (.3, .13, .075)), mortar=('stone', (.36, .31, .24)), plaster=('stone', (.62, .55, .43)), beam=('wood', (.2, .115, .06)), wood=('wood', (.24, .13, .065)), woody=('woody', (.24, .13, .065)), woodz=('woodz', (.24, .13, .065)),
    dark=('woodz', (.085, .045, .026)), darkx=('wood', (.085, .045, .026)), iron=('steel', (.07, .068, .065)), linen=('cloth', (.66, .61, .5)), blanket=('cloth', (.3, .055, .045)), sack=('web', (.36, .26, .15)), clay=('stone', (.42, .17, .085)), glaze=('paint', (.05, .2, .24)), book=('leather', (.2, .05, .04)), brass=('steel', (.45, .3, .1)), picture=('paint', (.12, .22, .26)), blue=('cloth', (.06, .12, .2)))
def group(name): return join(finish(), name)
def tint(o, col): attr(o.data, 'tint', np.tile([*col, 1], (len(o.data.vertices), 1)), 'FLOAT_COLOR'); return o
def shard(name, at, size, mat, R, col=None, turn=1.0): # a broken lump: a box with every corner knocked about and one or two missing
    s = [(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]; v = [tuple(c * h * R.uniform(.62, 1.1) * .5 for c, h in zip(p, size)) for p in s]
    if R.random() < .6: k = R.randrange(8); v[k] = tuple(c * .35 for c in v[k])
    o = add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, smooth=False); bpy.context.view_layer.update()
    move(o, at, (R.uniform(-3, 3) * turn, R.uniform(-3, 3) * turn, R.uniform(-3, 3) * turn)); return tint(o, col) if col else o
BRICKS = [(.34, .145, .08), (.27, .11, .065), (.4, .2, .12), (.22, .1, .07), (.36, .24, .16)]

def outline(R): # the hole's edge as a radius for every direction, seen from the middle of the section
    w = [(R.uniform(0, 6.3), k, R.uniform(.3, 1) / k ** .7) for k in (2, 3, 5, 8, 13)]
    def r(a):
        c, s = abs(cos(a)) / 1.2, abs(sin(a)) / 1.33; base = (c ** 5 + s ** 5) ** -.2; return base * (.965 + .05 * sum(k * sin(n * a + p) for p, n, k in w) / 1.6)
    return r
def edge(a): # distance to the border of the section
    c, s = cos(a), sin(a); return min((W / 2) / max(abs(c), 1e-6), ((H - MID) if s > 0 else MID) / max(abs(s), 1e-6))
def sheet(name, rad, y0, y1, mat, n=84): # a flat plate that fills the section outside the hole
    A = sorted([i * 2 * pi / n for i in range(n)] + [np.arctan2(z - MID, x) % (2 * pi) for x in (-W / 2, W / 2) for z in (0, H)]); k = len(A); v = []
    for y in (y0, y1):
        for a in A: e = edge(a); v.append((cos(a) * e, y, MID + sin(a) * e))
        for a in A: e = edge(a); q = min(rad(a), e * .985); v.append((cos(a) * q, y, MID + sin(a) * q))
    f = []
    for i in range(k): j = (i + 1) % k; f += [(i, j, k + j, k + i), (2 * k + i, 3 * k + i, 3 * k + j, 2 * k + j), (k + i, k + j, 3 * k + j, 3 * k + i)]
    return add(name, v, f, mat, smooth=False)
def rim(n, seed): # brick core, with plaster broken further back on both faces
    R = random.Random(seed); r = outline(R); out = {}; ch, ln = .2, .46
    sheet('core', lambda a: r(a) * 1.045 + .02, .05, .25, 'mortar')
    for j in range(17):
        for i in range(-5, 6):
            for y, d in ((.095, .14), (.215, .13)):
                x = (i + (.5 if (j + (y > .15)) % 2 else 0)) * ln; z = (j + .5) * ch - .1; a = np.arctan2(z - MID, x); q = np.hypot(x, z - MID) / r(a)
                if q < 1.0 + R.uniform(-.09, .05) or q > 1.42 or abs(x) > W / 2 - .02 or z < .02 or z > H - .02: continue
                loose = max(0, 1.12 - q) * 1.6; w = min(ln - .025, 2 * (W / 2 - abs(x))); o = shard('b', (x + R.uniform(-.02, .02) * loose, y, z), (w * 1.12, d * 1.15, (ch - .022) * 1.12), 'brick', R, R.choice(BRICKS), .035 * loose + .006)
    if n == 1:
        for x in (-.75, -.1, .6): L = R.uniform(.16, .5); box('lath', x, .16, H - .3 - L / 2 + .1, .075, .05, L + .2, 'dark', .004)
    out['brick'] = group(f'rim{n}_brick')
    ph = R.uniform(0, 6); back = lambda k, p: lambda a: r(a) * (k + .05 * sin(5 * a + p) + .045 * sin(11 * a + 2 * p) + .03 * sin(23 * a + p * 3))
    sheet('o', back(1.13, ph), -.004, .06, 'plaster'); out['out'] = group(f'rim{n}_out')
    sheet('i', back(1.17, ph + 2), .24, T + .004, 'plaster'); out['in'] = group(f'rim{n}_in'); return out
def rubble(n, seed): # a heap at the foot of the wall, spilling towards the street
    R = random.Random(seed)
    for k in range(46):
        a = R.uniform(0, 2 * pi); q = R.random() ** .75; x, y = cos(a) * q * 1.25, sin(a) * q * .62; z = max(.03, .34 * (1 - q) ** 1.1 * R.uniform(.5, 1.1)); s = R.uniform(.12, .3) * (1.15 - .4 * q)
        shard('r', (x, y, z), (s * 1.5, s, s * .8), 'brick' if R.random() < .62 else 'plaster', R, R.choice(BRICKS) if R.random() < .62 else (.52, .46, .36))
    for k in range(3): o = box('plank', 0, 0, 0, R.uniform(.8, 1.4), .1, .035, 'beam', .003); move(o, (R.uniform(-.5, .5), R.uniform(-.2, .3), .26 + k * .05), (R.uniform(-.3, .3), R.uniform(-.35, .35), R.uniform(-1, 1)))
    return group(f'rubble{n}')
def chunk(n, seed): R = random.Random(seed); shard('c', (0, 0, 0), (1.5, 1, .8), 'brick' if n else 'plaster', R, R.choice(BRICKS) if n else (.55, .48, .38), 0); return group(f'chunk{n}')

# ---------- furniture: stands on z = 0, its back towards +y
def leg(x, y, h, r=.03, m='woodz'): return lathe('leg', [(0, r * .7), (.04, r), (h * .3, r * .72), (h * .55, r * 1.12), (h * .62, r * .8), (h - .1, r * 1.25), (h, r * 1.25)], m, (x, y, 0), 'z', 9)
def table():
    for i in range(4): box('top', 0, -.315 + i * .21, .76, 1.5, .2, .035, 'wood', .005)
    [box('rail', 0, s * .33, .69, 1.3, .025, .1, 'wood', .003) for s in (-1, 1)]; [box('rail', s * .64, 0, .69, .025, .64, .1, 'woody', .003) for s in (-1, 1)]; [leg(sx * .64, sy * .33, .74, .036) for sx in (-1, 1) for sy in (-1, 1)]
    lathe('bowl', [(0, .06), (.012, .065), (.05, .13), (.075, .15), (.07, .14), (.03, .06), (.025, .001)], 'glaze', (.1, 0, .778), 'z', 16); [lathe('fruit', [(-.035, .008), (-.02, .032), (.01, .036), (.035, .01)], 'clay', (.1 + x, y, .835), 'z', 8) for x, y in ((-.05, 0), (.04, .045), (.03, -.05))]
    lathe('jug', [(0, .05), (.03, .075), (.1, .085), (.17, .05), (.22, .04), (.24, .052), (.235, .042), (.2, .03)], 'clay', (-.42, .08, .778), 'z', 14); lathe('cup', [(0, .03), (.075, .036), (.07, .031), (.02, .025)], 'glaze', (-.2, -.16, .778), 'z', 10); return group('table')
def chair():
    [box('seat', 0, -.14 + i * .14, .45, .42, .132, .03, 'wood', .004) for i in range(3)]; [leg(s * .17, -.17, .44, .021) for s in (-1, 1)]; [box('post', s * .18, .19, .5, .034, .034, 1.0, 'woodz', .005) for s in (-1, 1)]
    [box('slat', 0, .195, z, .34, .018, .085, 'wood', .004) for z in (.62, .77, .92)]; [box('rung', 0, y, .2, .34, .018, .022, 'wood', .003) for y in (-.17, .19)]; [box('rung', s * .175, .01, .26, .018, .34, .022, 'woody', .003) for s in (-1, 1)]; return group('chair')
def bed():
    for y, h in ((.98, 1.05), (-.98, .62)):
        [box('post', s * .5, y, h / 2, .065, .065, h, 'dark', .006) for s in (-1, 1)]; [lathe('knob', [(-.01, .02), (.02, .042), (.055, .04), (.08, .01)], 'dark', (s * .5, y, h), 'z', 10) for s in (-1, 1)]; front('board', [(-.47, .28), (.47, .28), (.47, h - .2), (.25, h - .08), (0, h - .04), (-.25, h - .08), (-.47, h - .2)], y - .016, y + .016, 'darkx', .004)
    [box('rail', s * .5, 0, .34, .035, 1.9, .16, 'woody', .004) for s in (-1, 1)]
    box('mattress', 0, 0, .47, .94, 1.88, .2, 'linen', .05, seg=3); box('pillow', 0, .7, .62, .66, .36, .13, 'linen', .055, seg=3); box('blanket', 0, -.24, .515, 1.02, 1.36, .15, 'blanket', .045, seg=3); box('fold', 0, .44, .598, 1.0, .2, .035, 'linen', .015, seg=2); return group('bed')
def cupboard():
    box('body', 0, 0, 1.0, 1.1, .46, 1.84, 'woodz', .006); box('foot', 0, 0, .05, 1.14, .5, .1, 'darkx', .006); front('crown', [(-.62, 1.92), (.62, 1.92), (.6, 2.0), (.35, 2.05), (0, 2.1), (-.35, 2.05), (-.6, 2.0)], -.27, .24, 'darkx', .008)
    for s in (-1, 1):
        box('door', s * .265, -.235, 1.08, .5, .03, 1.6, 'woodz', .005); [box('panel', s * .265, -.252, z, .33, .02, h, 'dark', .008) for z, h in ((.7, .62), (1.46, .62))]; lathe('knob', [(-.03, .007), (-.012, .007), (-.01, .018), (.008, .014)], 'brass', (s * .05, -.255, 1.05), 'y', 8)
    return group('cupboard')
def shelf():
    R = random.Random(8); [box('side', s * .56, 0, .95, .035, .28, 1.9, 'woodz', .004) for s in (-1, 1)]; [box('board', 0, 0, z, 1.1, .27, .03, 'wood', .003) for z in (.12, .55, .98, 1.41, 1.86)]; box('back', 0, .13, .98, 1.1, .015, 1.76, 'dark', 0)
    x = -.5
    while x < .1: w = R.uniform(.03, .06); h = R.uniform(.2, .3); tint(box('book', x + w / 2, -.01, .995 + h / 2, w * .94, R.uniform(.16, .2), h, 'book', .003), R.choice([(.22, .05, .04), (.05, .1, .14), (.16, .13, .05), (.07, .11, .05), (.3, .22, .13)])); x += w
    for x, z, m, k in ((.3, .995, 'clay', 1), (-.35, 1.425, 'glaze', .9), (.0, 1.425, 'clay', .8), (.34, 1.425, 'glaze', 1.1), (-.3, .565, 'clay', 1.25), (.2, .565, 'clay', 1.1)): lathe('jar', [(0, .055 * k), (.02, .08 * k), (.12 * k, .095 * k), (.2 * k, .06 * k), (.215 * k, .068 * k), (.24 * k, .066 * k), (.245 * k, .001)], m, (x, -.01, z), 'z', 12)
    o = box('sack', .1, -.01, .27, .5, .23, .26, 'sack', .07, seg=2); return group('shelf')
def crates():
    def crate(x, y, z, s, a):
        P = [box('in', 0, 0, s / 2, s - .04, s - .04, s - .04, 'dark', 0)]
        for q in range(4):
            for i in range(4): o = box('slat', 0, -s / 2, s * (i + .5) / 4, s, .02, s / 4 - .012, 'wood', 0); move(o, (0, 0, 0), (0, 0, q * pi / 2)); P.append(o)
            o = box('post', -s / 2 + .03, -s / 2 - .012, s / 2, .06, .02, s, 'woodz', 0); move(o, (0, 0, 0), (0, 0, q * pi / 2)); P.append(o)
        P += [box('lid', 0, -s / 2 + s * (i + .5) / 4, s, s, s / 4 - .012, .02, 'wood', 0) for i in range(4)]; [move(o, (x, y, z), (0, 0, a)) for o in P]
    crate(-.3, 0, 0, .6, .1); crate(.36, .04, 0, .52, -.25); crate(-.22, .02, .61, .44, .4)
    for x, y, k in ((.95, .02, 1), (.8, -.36, .85)): lathe('sack', [(0, .15 * k), (.04, .23 * k), (.2, .25 * k), (.38, .2 * k), (.48, .08 * k), (.52, .05 * k), (.6, .1 * k), (.59, .02)], 'sack', (x, y, 0), 'z', 12)
    return group('crates')
def rug():
    box('rug', 0, 0, .008, 2.0, 1.3, .016, 'blanket', .004); [box('band', 0, s * .5, .0175, 1.96, .07, .003, 'linen', 0) for s in (-1, 1)]; [box('band', s * .85, 0, .0175, .07, .93, .003, 'linen', 0) for s in (-1, 1)]; box('field', 0, 0, .0175, 1.3, .62, .003, 'blue', 0)
    [add('dia', *loft([[(x - .17, 0, z), (x, -.22, z), (x + .17, 0, z), (x, .22, z)] for z in (.018, .021)]), 'linen') for x in (-.42, 0, .42)]; return group('rug')
def lamp(): # hangs from z = 0
    tube('cord', [(0, 0, 0), (0, 0, -.55)], .008, 'iron', 6); lathe('shade', [(-.53, .03), (-.56, .05), (-.66, .2), (-.67, .205), (-.655, .185), (-.565, .035)], 'glaze', (0, 0, 0), 'z', 18); lathe('rose', [(-.03, .02), (-.02, .06), (0, .06)], 'brass', (0, 0, 0), 'z', 12); lathe('bulb', [(-.69, .01), (-.67, .04), (-.63, .045), (-.58, .02)], 'linen', (0, 0, 0), 'z', 10); return group('lamp')
def painting(): # its back is on y = 0
    box('in', 0, -.018, 0, .74, .02, .54, 'picture', 0); [box('f', 0, -.025, s * .29, .84, .05, .07, 'darkx', .01) for s in (-1, 1)]; [box('f', s * .39, -.025, 0, .07, .05, .54, 'dark', .01) for s in (-1, 1)]
    add('hill', *loft([[(-.36, y, -.26), (.36, y, -.26), (.36, y, -.05), (.12, y, .06), (-.1, y, -.06), (-.36, y, .02)] for y in (-.03, -.026)]), 'clay'); lathe('sun', [(-.031, .001), (-.0305, .06), (-.026, .06)], 'brass', (.17, 0, .14), 'y', 14); return group('painting')

def build():
    clear('House'); palette(PAINT, 5.0); G = {}
    for i in range(3): G.update({f'rim{i}_{k}': o for k, o in rim(i, 11 + i * 7).items()})
    for i in range(2): o = rubble(i, 3 + i); G[o.name] = o
    for i in range(2): o = chunk(i, 5 + i); G[o.name] = o
    for f in (table, chair, bed, cupboard, shelf, crates, rug, lamp, painting): o = f(); G[o.name] = o
    print({k: tris(o) for k, o in G.items()}, 'total', sum(map(tris, G.values())), flush=True); return G
def whole(out, size=2048, samples=8):
    G = build(); skins = [o for k, o in G.items() if k.endswith(('_out', '_in'))]; o = [q for q in G.values() if q not in skins]
    for i, q in enumerate(G.values()): q.location = (i % 6 * 5, i // 6 * 5, 0)
    unwrap(o, margin=.0015); bake(o, 'house', size, samples)
    for q in skins: q.data.materials.clear() # the game paints these with the house's own plaster
    for q in G.values(): q.location = (0, 0, 0)
    export(list(G.values()), out + '/house.glb'); print('house done', flush=True)
def sheet_shot(path): # a check picture of everything
    G = build()
    for i, q in enumerate(q for k, q in G.items()): q.location = (i % 6 * 3.6 - 9, -(i // 6) * 3.6, 0)
    stage((0, -3.6, .8), (2, -19, 9), lens=44, res=(1700, 1000), samples=20, path=path)
if __name__ == '__main__' and '--' in sys.argv: A = sys.argv[sys.argv.index('--') + 1:]; kit.scene(); sheet_shot(A[1]) if len(A) > 1 else whole(A[0])
