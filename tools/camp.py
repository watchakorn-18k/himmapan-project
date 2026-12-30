"""Model the camp's pieces, one function each, into one GLB each.

Blender -b --factory-startup -P tools/camp.py -- assets/camp [piece...]
Blender space: +X right, -Y the front, +Z up, metres. Materials carry names only: `src/render/camp.ts`
owns the surfaces. One flat colour per part: vertex colour is white, or the one tint a part asks for.
"""
import bpy, bmesh, sys, math, random
from math import pi, sin, cos, tau
from mathutils import Vector, Matrix, Euler

COLOURS = dict(timber=0x8a6038, darkTimber=0x553a24, thatch=0xb89a58, gold=0xd9a03a, iron=0x4c5058, redCloth=0xa3271f,
               greenCloth=0x2f6b4a, violetCloth=0x5a2f7d, cloth=0xa3281f, cream=0xe4d6b4, clay=0xa85a35, holyWater=0x1fd0c0,
               lantern=0xffb45a, yantra=0x58b4ff, ember=0xff6a1c, stone=0x77736a)
EDGE = .02  # a finer bevel is under a pixel from the game camera, at four times the triangles
CUT = (.8, .52, .3)  # cream under this tint is freshly cut wood
R = random.Random(7)
V = Vector

class Piece:
    def __init__(self): self.v, self.f, self.c, self.m = [], [], [], []
P = Piece()

def emit(bm, mat, at=(0, 0, 0), rot=(0, 0, 0), tint=(1, 1, 1)):
    """Put a shape into the current piece, in one flat colour."""
    M = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4(); base = len(P.v); bm.verts.index_update()
    P.v += [M @ v.co for v in bm.verts]
    for f in bm.faces: P.f.append([base + v.index for v in f.verts]); P.m.append(mat); P.c.append(tint)
    bm.free()

def box(size, at, mat, rot=(0, 0, 0), bevel=0, open_=(), **k):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = V(a * b for a, b in zip(v.co, size))
    bevel = min(bevel, min(size) * .3)
    if open_: bm.normal_update(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(f.normal.dot(V(o)) > .9 for o in open_)], context="FACES_ONLY")
    if bevel >= EDGE: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect="EDGES", profile=.5)
    emit(bm, mat, at, rot, **k)

def lathe(profile, at, mat, n=14, rot=(0, 0, 0), phase=0, caps=True, **k):
    """`profile` is (radius, height), bottom to top. A zero radius closes the end."""
    bm = bmesh.new(); rings = []
    for r, z in profile:
        rings.append([bm.verts.new((0, 0, z))] if r == 0 else [bm.verts.new((r * cos(tau * (i + phase) / n), r * sin(tau * (i + phase) / n), z)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            q = [a[i % len(a)], a[(i + 1) % len(a)], b[(i + 1) % len(b)], b[i % len(b)]]
            q = list(dict.fromkeys(q))
            if len(q) > 2: bm.faces.new(q)
    for ring, flip in ((rings[0], True), (rings[-1], False)) if caps else ():
        if len(ring) > 1: bm.faces.new(ring[::-1] if flip else ring)
    emit(bm, mat, at, rot, **k)

def pole(r, h, at, mat="timber", rot=(0, 0, 0), n=9, cap=True, **k):
    """A turned or hewn post, centred, a little fat at the foot, its ends eased."""
    e = min(.02, r * .35)
    lathe([(r - e, -h / 2), (r, -h / 2 + e), (r * .97, 0), (r * .92, h / 2 - e), (r * .92 - e, h / 2)], at, mat, n, rot, **k)

def frame(d):
    d = d.normalized(); a = d.orthogonal().normalized(); return a, d.cross(a)

def tube(points, r, mat, n=6, **k):
    bm = bmesh.new(); pts = [V(p) for p in points]; rings = []; a = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = frame(d)[0] if a is None else (a - d * a.dot(d)).normalized(); b = d.cross(a)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        rings.append([bm.verts.new(p + (a * cos(tau * j / n) + b * sin(tau * j / n)) * rr) for j in range(n)])
    for x, y in zip(rings, rings[1:]):
        for j in range(n): bm.faces.new((x[j], x[(j + 1) % n], y[(j + 1) % n], y[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1]); emit(bm, mat, **k)

def prism(outline, depth, at, mat, rot=(0, 0, 0), bevel=0, **k):
    """An (x, z) outline, counter-clockwise from the front, cut `depth` thick along Y."""
    bm = bmesh.new(); front = [bm.verts.new((x, -depth / 2, z)) for x, z in outline]; back = [bm.verts.new((x, depth / 2, z)) for x, z in outline]
    bm.faces.new(front); bm.faces.new(back[::-1]); n = len(outline)
    for i in range(n): bm.faces.new((front[(i + 1) % n], front[i], back[i], back[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel >= EDGE: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .6], offset=bevel, segments=1, affect="EDGES")
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); emit(bm, mat, at, rot, **k)

def sheet(fn, nu, nv, mat, thick=.018, **k):
    """Cloth: a surface fn(u, v), given a back."""
    bm = bmesh.new(); g = [[bm.verts.new(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv): bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); emit(bm, mat, **k)

def rock(size, at, mat="stone", rough=.16, detail=2, **k):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    for v in bm.verts:
        c = v.co * (1 + (R.random() - .5) * rough * 2)
        v.co = V((max(-.8, min(.8, c.x)) * size[0], max(-.8, min(.8, c.y)) * size[1], max(-.75, min(.75, c.z)) * size[2]))
    emit(bm, mat, at, (0, 0, R.random() * tau), **k)

def ball(r, at, mat, squash=1, n=9, **k):
    lathe([(0, -r * squash)] + [(r * cos(a), r * squash * sin(a)) for a in ((-1, -.5, 0, .5, 1) if r > .1 else (-.8, 0, .8))] + [(0, r * squash)], at, mat, n, **k)

def wrap(r, z, at=(0, 0), turns=3, thick=.016, mat="thatch"):
    """A lashing: turns of rope round an upright."""
    for i in range(turns): lathe([(r, -thick), (r + thick, 0), (r, thick)], (at[0], at[1], z + (i - turns / 2) * thick * 1.9), mat, 8, caps=False)

def petals(r, z, count, size, mat, lean=.25, at=(0, 0), **k):
    """A ring of lotus petals, the `bua` moulding."""
    w, h = size
    shape = [(-w * .3, 0), (w * .3, 0), (w * .5, h * .4), (w * .3, h * .75), (0, h), (-w * .3, h * .75), (-w * .5, h * .4)]
    for i in range(count):
        a = tau * i / count
        prism(shape, .035, (at[0] + cos(a) * r, at[1] + sin(a) * r, z), mat, Euler((-lean, 0, a + pi / 2)), **k)

# ---- shared architecture ----
def fall(s, w, h, top): return V((w * s, top - h * (1.35 * s - .35 * s * s)))

def thatched(w, h, length, top, courses, tuft=.17, thick=.12, at=(0, 0), mat="thatch"):
    """A Thai gable: steep at the ridge, easing out at the eave, laid course over course in ragged tufts. Ridge along Y."""
    for side in (-1, 1):
        for i in range(courses):
            a, b = fall(i / courses, w, h, top), fall(min(1.04, (i + 1.35) / courses), w, h, top); d = b - a; run = d.length
            count = round(length / tuft)
            for j in range(count):
                longer = run * (1 + R.random() * .2); mid = a + d.normalized() * longer / 2
                y = (j + .5) / count * length - length / 2
                box((longer, length / count * 1.04, thick * (.8 + R.random() * .4)), (at[0] + side * mid.x, at[1] + y, mid.y + .03 + R.random() * .015), mat,
                    (0, side * (math.atan2(-d.y, d.x) - thick * 1.1), (R.random() - .5) * .05), open_=((-side, 0, 0), (0, 0, -1)))
    pole(.09, length + .1, (at[0], at[1], top + .05), mat, (pi / 2, 0, 0), 8)
    for j in range(5): lathe([(.1, -.02), (.125, 0), (.1, .02)], (at[0], at[1] + (j / 4 - .5) * (length - .3), top + .05), "darkTimber", 8, (pi / 2, 0, 0))

def bargeboard(w, h, top, y, x0=0, wide=.15, horn=.55, mat="darkTimber", tip="gold", deep=.06):
    """`panlom`: a board down each verge, turned up at the eave, crossed at the ridge in two horns."""
    for side in (-1, 1):
        pts = [fall(s / 8, w * 1.02, h, top) for s in range(9)]; up = []; low = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, 8)] - pts[max(i - 1, 0)]).normalized(); n = V((-d.y, d.x)); up.append(p + n * wide * .75); low.append(p - n * wide * .25)
        end = pts[-1]; k = horn / .55; curl = [end + V(c) * k for c in ((.12, .02), (.3, .16), (.36, .42), (.2, .24))]
        outline = [V((-p.x, p.y)) if side < 0 else p for p in (low + curl + up[::-1])]
        prism([(x0 + p.x, p.y) for p in outline], deep, (0, y, 0), mat)
        k = wide * .5
        shape = [(-k, -.1), (k * .6, -.12), (horn * .42, horn * .5), (horn * .5, horn), (horn * .22, horn * .62)]
        prism([(x0 + side * x, z) for x, z in shape], deep * .9, (0, y - side * .012, top + .06), tip)

def panelled(width, height, at, rot=0, cols=4, mat="timber", trim="darkTimber"):
    """`fa pakon`: a wall of framed boards. Faces -Y before `rot`, `at` the middle of its foot."""
    M = Euler((0, 0, rot)).to_matrix(); put = lambda x, y, z: V(at) + M @ V((x, y, z)); turn = (0, 0, rot)
    cw = width / cols; rows = ((0, .36), (.36, .36), (.72, .28))
    for c in range(cols):
        for z, s in rows:
            box((cw - .07, .05, height * s - .06), put((c + .5) * cw - width / 2, 0, height * (z + s / 2)), mat, turn, .01)
            if not rot: box((cw - .2, .03, height * s - .2), put((c + .5) * cw - width / 2, -.032, height * (z + s / 2)), mat, turn, .012)
    for c in range(cols + 1): box((.075, .1, height), put(c * cw - width / 2, -.01, height / 2), trim, turn)
    for z in (0, .36, .72, 1): box((width + .06, .085, .07), put(0, -.012, height * z), trim, turn)

def lantern(at, s=1, chain=0):
    """A six-sided lamp in a gilt frame."""
    x, y, z = at; q = lambda pr: [(r * s, h * s) for r, h in pr]
    lathe(q([(.09, -.15), (.125, 0), (.1, .13)]), at, "lantern", 6)
    lathe(q([(.05, -.2), (.12, -.17), (.12, -.14)]), at, "gold", 6)
    lathe(q([(.15, .12), (.17, .14), (.1, .2), (.05, .22), (.045, .27), (0, .34)]), at, "gold", 6)
    lathe(q([(0, -.32), (.02, -.26), (.035, -.22), (.03, -.19)]), at, "gold", 6)
    for i in range(6):
        a = tau * i / 6; tube([(x + cos(a) * r * s, y + sin(a) * r * s, z + h * s) for r, h in ((.095, -.15), (.13, 0), (.107, .13))], .009 * s, "gold", 4)
    if chain: tube([(x, y, z + .3 * s), (x, y, z + .3 * s + chain)], .008, "iron", 4)

def jar(at, r, mat="clay", lid=None):
    lathe([(r * .55, 0), (r * .92, r * .45), (r, r * .9), (r * .8, r * 1.4), (r * .5, r * 1.62), (r * .52, r * 1.78), (r * .66, r * 1.86), (r * .5, r * 1.88)], at, mat, 11, caps=False)
    if lid: lathe([(r * .7, 0), (r * .66, r * .12), (r * .2, r * .22), (r * .16, r * .34), (0, r * .42)], (at[0], at[1], at[2] + r * 1.85), lid, 12)

def curved(w, z0, z1, y0, y1, u, v): return V((u * w, y0 + (y1 - y0) * v, z0 + (z1 - z0) * v - .13 * sin(pi * v) - .05 * (1 - (2 * u) ** 2)))

def stall(cloth):
    n = 8; w = 2.9; roof = lambda u, v: curved(w, 2.36, 1.92, 1.1, -1.02, u, v)
    for i in range(n):
        mat = cloth if i % 2 == 0 else "cream"; a, b = i / n - .5, (i + 1) / n - .5
        sheet(lambda u, v: roof(a + (b - a) * u, v), 2, 7, mat)
        e = w / n; z = roof((a + b) / 2, 1).z; arc = [(e / 2 * cos(t), -.12 + .11 * sin(t)) for t in [pi + pi * k / 6 for k in range(7)]]
        prism(arc + [(e / 2, .015), (-e / 2, .015)], .02, ((a + b) / 2 * w, -1.03, z), mat, (.08, 0, 0))
    for x in (-1.3, 1.3):
        pole(.05, 2.42, (x, .98, 1.2)); pole(.05, 2.02, (x, -.86, 1)); wrap(.05, 1.86, (x, -.86)); wrap(.05, 2.26, (x, .98))
        for y in (.98, -.86): rock((.13, .13, .09), (x, y, .03), detail=1)
        tube([(x, .98, 1.55), (x, .3, 1.88)], .028, "timber")
    for y, z in ((-.86, 1.87), (.98, 2.27)): pole(.035, 2.95, (0, y, z), "timber", (0, pi / 2, 0), 7)
    for i in range(4): box((2.3, .185, .055), (R.random() * .04, (i - 1.5) * .19, .8), "timber", bevel=.012)
    for x in (-1, 1):
        for y in (-.27, .27): box((.085, .085, .78), (x, y, .39), "darkTimber")
        box((.06, .6, .07), (x, 0, .7), "darkTimber")
    for i in range(9): box((.205, .03, .46), (-.9 + i * .225, -.29, .46), "darkTimber", bevel=.008)
    for z in (.26, .69): box((2.08, .05, .06), (0, -.31, z), "timber")
    box((2, .5, .04), (0, 0, .24), "timber")

# ---- the pieces ----
def hut():
    W, H, TOP = 2.3, 2.35, 4.8
    for x in (-1.9, 0, 1.9):
        for y in (-1.5, 0, 1.5):
            pole(.115, 1.1, (x, y, .5), "darkTimber"); lathe([(.24, -.1), (.22, .08), (.17, .12)], (x, y, 0), "stone", 8, caps=False)
    for y in (-1.5, 0, 1.5): box((4.5, .13, .15), (0, y, .87), "darkTimber")
    for i in range(17): box((.24, 3.5 + R.random() * .08, .06), (-2 + i * .25, 0, .985), "timber", bevel=.01)
    # House: posts, panels, a door and two shuttered windows.
    for x in (-1.8, 1.8):
        for y in (-.6, 1.6): pole(.09, 1.85, (x, y, 1.9), "darkTimber")
    panelled(1.15, 1.65, (-1.2, -.6, 1.03), 0, 2); panelled(1.15, 1.65, (1.2, -.6, 1.03), 0, 2)
    box((3.6, .06, 1.65), (0, 1.6, 1.85), "timber")  # the back: nobody walks behind a hut
    panelled(2.2, 1.65, (1.8, .5, 1.03), pi / 2, 4); panelled(2.2, 1.65, (-1.8, .5, 1.03), -pi / 2, 4)
    box((1.2, .03, 1.65), (0, -.5, 1.85), "darkTimber", tint=(.35, .3, .3))
    for x in (-.58, .58): box((.1, .14, 1.7), (x, -.63, 1.87), "darkTimber")
    box((1.4, .16, .1), (0, -.64, 2.68), "darkTimber"); box((1.3, .16, .1), (0, -.64, 1.06), "darkTimber")
    for x, a in ((-.52, -1.15), (.52, 1.15)):  # double doors, ajar
        s = 1 if x < 0 else -1; c = V((x + s * .24 * cos(a), -.68 - .24 * abs(sin(a)), 1.87))
        box((.48, .05, 1.5), c, "timber", (0, 0, a)); box((.32, .07, .5), c + V((0, 0, .38)), "gold", (0, 0, a), .02); box((.32, .07, .5), c - V((0, 0, .32)), "darkTimber", (0, 0, a), .02)
    for x in (-1.2, 1.2):
        box((.56, .06, .6), (x, -.655, 2), "darkTimber", tint=(.35, .3, .3)); box((.72, .1, .06), (x, -.69, 1.68), "timber")
        for s in (-1, 1): box((.3, .035, .62), (x + s * .4, -.75, 2), "timber", (0, 0, s * .5))
    sheet(lambda u, v: V((-.55 + u * 1.1, -.74 - .04 * sin(u * 20), 2.66 - v * (.34 + .07 * abs(sin(u * pi * 4))))), 16, 2, "cloth", .015)
    # Gable: boards under a gilt sunburst.
    for y, flip in ((-.62, 1), (1.62, -1)):
        prism([(-1.85, 2.7), (1.85, 2.7), (.95, 3.62), (0, 4.72), (-.95, 3.62)], .07, (0, y, 0), "timber")
        box((3.75, .13, .12), (0, y, 2.74), "darkTimber")
        for i in range(7):
            a = pi * (i + .5) / 7; L = 1.05 if 1 < i < 5 else .8
            prism([(-.04, 0), (.04, 0), (.075, L * .7), (0, L), (-.075, L * .7)], .05, (cos(a) * .12, y - flip * .05, 2.85 + sin(a) * .12), "gold" if i % 2 else "darkTimber", (0, pi / 2 - a, 0))
        ball(.17, (0, y - flip * .04, 2.86), "gold")
    thatched(W, H, 4.1, TOP, 7, .3, .15)
    for y in (-2.08, 2.08): bargeboard(W, H, TOP + .06, y)
    for x in (-1.25, 1.25): pole(.06, 1.75, (x, -1.62, 1.85), "darkTimber"); box((.06, 1.1, .08), (x, -1.1, 2.72), "darkTimber")
    # Veranda rail and stair.
    for a, b in (((-2, -1.65), (-.6, -1.65)), ((.6, -1.65), (2, -1.65)), ((-2, -1.65), (-2, -.7)), ((2, -1.65), (2, -.7))):
        a, b = V(a), V(b); d = b - a; t = math.atan2(d.y, d.x); m = (a + b) / 2
        box((d.length + .1, .08, .06), (*m, 1.62), "timber", (0, 0, t)); box((d.length, .05, .05), (*m, 1.14), "darkTimber", (0, 0, t))
        for i in range(round(d.length / .19) + 1):
            q = a + d * i / round(d.length / .19); lathe([(.018, 0), (.036, .12), (.018, .26), (.03, .46)], (*q, 1.15), "timber", 4, caps=False)
        for q in (a, b): box((.1, .1, .72), (*q, 1.36), "darkTimber"); ball(.065, (*q, 1.77), "gold", n=6)
    for i in range(5): box((1.05, .27, .055), (0, -1.86 - i * .23, .82 - i * .185), "timber")
    for x in (-.5, .5): box((.06, 1.5, .16), (x, -2.32, .42), "darkTimber", (math.atan2(.185, .23), 0, 0))
    lantern((.9, -1.75, 2.3), 1, .3); jar((-1.7, -1.3, 1.02), .19); jar((-1.36, -1.42, 1.02), .13, lid="darkTimber")

def forge():
    stall("redCloth")
    for i, x in enumerate((-.85, -.52, -.19)):  # daab laid out on a cloth
        L = .5 + i * .04
        prism([(-.022, 0), (.022, 0), (.03, L * .7), (.004, L), (-.02, L * .8)], .012, (x, .2, .855), "iron", (pi / 2, 0, pi + .15), bevel=.003, tint=(1, 1, 1))
        pole(.016, .2, (x - .015, .29, .855), "darkTimber", (pi / 2, 0, .15), 6); lathe([(.035, -.008), (.035, .008)], (x, .2, .855), "gold", 8, (pi / 2, 0, .15))
    lathe([(.17, 0), (.2, .015), (.1, .05), (.045, .1), (0, .11)], (.32, 0, .835), "iron", 14); lathe([(.12, 0), (.14, .012), (0, .06)], (.68, -.08, .835), "gold", 14)
    box((.09, .09, .16), (.95, .06, .88), "iron", (0, pi / 2, .3)); pole(.017, .38, (.95, -.1, .875), "timber", (pi / 2, 0, .3), 6)
    # Anvil on a hooped stump.
    pole(.27, .46, (2, -.7, .23), "darkTimber", n=14); lathe([(.24, 0), (0, .004)], (2, -.7, .462), "cream", 14, tint=CUT)
    for z in (.12, .36): lathe([(.274, -.02), (.284, 0), (.274, .02)], (2, -.7, z), "iron", 14)
    prism([(-.17, 0), (.17, 0), (.15, .05), (.08, .08), (.08, .13), (.16, .17), (.3, .19), (.48, .245), (.3, .27), (-.27, .27), (-.27, .19), (-.09, .13), (-.09, .08), (-.15, .05)], .19, (2, -.7, .465), "iron", bevel=.014)
    # Hearth: a clay basin of coals with a hood of brick at its back, and the twin upright bellows.
    lathe([(.46, 0), (.56, .08), (.52, .2), (.55, .45), (.6, .52), (.58, .58), (.46, .58), (.42, .5)], (2.2, .5, 0), "clay", 18)
    lathe([(.43, 0), (.3, .04), (0, .07)], (2.2, .5, .5), "ember", 12)
    for i in range(16): a = R.random() * tau; r = R.random() * .33; rock((.075, .07, .06), (2.2 + cos(a) * r, .5 + sin(a) * r, .565), "ember" if i % 3 else "darkTimber", detail=1, tint=(1, 1, 1) if i % 3 else (.3, .3, .3))
    for i in range(3):
        for j in range(5):
            a = pi * (.14 + .18 * j + (.05 if i % 2 else 0)); box((.25, .13, .15), (2.2 + cos(a) * .58, .5 + sin(a) * .58, .66 + i * .155), "stone", (0, 0, a + pi / 2), .02)
    for x in (2, 2.4):
        pole(.13, 1, (x, 1.42, .5), "timber", n=12); pole(.018, 1, (x, 1.42, 1.08 + (x - 2) * .5), "darkTimber"); pole(.03, .24, (x, 1.42, 1.58 + (x - 2) * .5), "darkTimber", (0, pi / 2, 0))
        for z in (.15, .85): lathe([(.128, -.025), (.145, 0), (.128, .025)], (x, 1.42, z), "gold", 12)
    lathe([(.17, 0), (.21, .3), (.19, .3), (.17, .24)], (1.55, -.35, 0), "timber", 12); lathe([(.18, 0), (0, .002)], (1.55, -.35, .24), "iron", 12)
    for z in (.07, .24): lathe([(.19, -.015), (.213, 0), (.2, .015)], (1.55, -.35, z), "iron", 12)

def apothecary():
    stall("greenCloth")
    for x, y, r, m, l in ((-.92, .1, .11, "clay", "darkTimber"), (-.66, -.08, .08, "holyWater", "gold"), (-.44, .12, .095, "violetCloth", "gold"), (-.2, -.1, .07, "redCloth", "gold"), (-.02, .14, .1, "clay", "cream")): jar((x, y, .83), r, m, l)
    lathe([(.09, 0), (.1, .03), (.07, .06), (.15, .19), (.16, .2), (.13, .2), (.08, .1)], (.27, -.03, .83), "stone", 14); pole(.022, .3, (.31, -.03, 1.02), "darkTimber", (0, .5, 0), 7)
    for i in range(4): lathe([(.17 + i * .017, i * .045), (.195 + i * .017, i * .045 + .022), (.187 + i * .017, i * .045 + .045)], (.74, 0, .83), "thatch", 14)
    for i in range(14): a = R.random() * tau; r = R.random() * .15; ball(.05, (.74 + cos(a) * r, sin(a) * r, 1.02), R.choice(["greenCloth", "clay", "gold"]), n=6)
    for i in range(6):  # bundles drying under the awning
        x = -1.05 + i * .42; z = 1.83; tube([(x, -.86, z), (x, -.86, z - .1)], .007, "thatch", 4)
        for j in range(6): a = tau * j / 6; tube([(x, -.86, z - .09), (x + cos(a) * .03, -.86 + sin(a) * .03, z - .18), (x + cos(a) * .07, -.86 + sin(a) * .07, z - .34)], [.008, .02, .003], ("greenCloth", "thatch", "redCloth")[i % 3], 4)
    jar((1.75, .1, 0), .34, lid="darkTimber"); jar((1.72, -.62, 0), .23); jar((2.2, -.3, 0), .19, lid="thatch")
    for i in range(3): box((.5, .055, .1), (-1.8, -.18, .08 + i * .13), "timber"); box((.5, .055, .1), (-1.8, .28, .08 + i * .13), "timber")
    for x in (-2.03, -1.57):
        for i in range(3): box((.05, .46, .1), (x, .05, .08 + i * .13), "timber")
    for i in range(12): ball(.075, (-1.8 + (R.random() - .5) * .32, .05 + (R.random() - .5) * .3, .37 + R.random() * .05), R.choice(["greenCloth", "gold"]), n=7)

def dicing():
    for i, (r, m) in enumerate(((1.5, "cream"), (1.42, "violetCloth"), (1.2, "gold"), (1.12, "violetCloth"))): lathe([(r, 0), (r, .014 + i * .006), (0, .014 + i * .006)], (0, 0, 0), m, 36)
    for i in range(36): a = tau * i / 36; box((.12, .025, .012), (cos(a) * 1.55, sin(a) * 1.55, .008), "cream", (0, 0, a), bevel=0)
    petals(.34, .035, 8, (.2, .5), "gold", lean=pi / 2)
    lathe([(.2, 0), (.26, .06), (.24, .16), (.19, .2), (.24, .24), (.27, .33), (.25, .38), (.2, .42), (0, .43)], (0, 0, 0), "darkTimber", 14)
    # Low table: cup and saucer, dice, a stack of coins.
    lathe([(.4, 0), (.44, .02), (.44, .05), (.4, .065), (0, .065)], (.95, -.45, .36), "timber", 20)
    for i in range(4): a = tau * i / 4 + .6; tube([(.95 + cos(a) * r, -.45 + sin(a) * r, z) for r, z in ((.27, .37), (.36, .24), (.29, .1), (.35, .02))], [.045, .04, .028, .04], "darkTimber", 7)
    lathe([(.1, 0), (.19, .025), (.2, .035), (0, .02)], (.9, -.42, .425), "cream", 18); lathe([(.13, 0), (.135, .02), (.12, .08), (.06, .13), (.025, .135), (.03, .16), (0, .17)], (.9, -.42, .45), "gold", 16)
    for x, y in ((1.14, -.36), (1.16, -.48), (1.08, -.63)): box((.05, .05, .05), (x, y, .45), "cream", (0, 0, R.random()), .009)
    for i in range(5): lathe([(.03, 0), (.032, .006), (.03, .012)], (.78 + R.random() * .008, -.68, .425 + i * .013), "gold", 10)
    for x, y in ((1.55, -.95), (.35, -1.05)): lathe([(.2, 0), (.27, .04), (.27, .09), (.2, .14), (0, .12)], (x, y, .02), "redCloth", 14); lathe([(.272, -.012), (.285, 0), (.272, .012)], (x, y, .085), "gold", 14)
    jar((-.9, .7, .02), .2, lid="redCloth"); jar((-.55, .95, .02), .12)

def hermitage():
    lathe([(.7, 0), (.78, .08), (.72, .2), (.74, .33), (.66, .42), (0, .43)], (0, 0, 0), "stone", 11)
    for i in range(9): a = tau * i / 9 + R.random() * .3; rock((.18, .15, .13), (cos(a) * .85, sin(a) * .85, .05), detail=1)
    lathe([(.52, 0), (.54, .02), (0, .025)], (0, 0, .425), "gold", 16, tint=(.9, .55, .3)); 
    # `san phra phum`: a spirit house on a lotus pillar.
    x, y = 1.3, .7
    box((.62, .62, .1), (x, y, .05), "stone"); box((.46, .46, .1), (x, y, .15), "stone")
    lathe([(.17, .2), (.19, .26), (.11, .34), (.095, .8), (.12, 1.05), (.2, 1.17), (.24, 1.24)], (x, y, 0), "redCloth", 12); petals(.13, 1.02, 10, (.1, .2), "gold", -.45, (x, y)); petals(.15, .4, 10, (.1, .17), "gold", -.1, (x, y))
    for s, z, m in ((.95, 1.27, "gold"), (.86, 1.33, "redCloth"), (.78, 1.38, "gold")): box((s, s * .82, .055), (x, y, z), m)
    for a in (-1, 1):
        for b in (-1, 1): lathe([(.028, 0), (.02, .06), (.02, .32), (.035, .38)], (x + a * .27, y + b * .2, 1.4), "gold", 7)
    box((.4, .28, .36), (x, y + .05, 1.59), "redCloth"); prism([(-.09, 0), (.09, 0), (.09, .2), (0, .3), (-.09, .2)], .03, (x, y - .1, 1.43), "darkTimber", tint=(.4, .3, .3)); lathe([(.04, 0), (.05, .06), (.025, .12), (0, .2)], (x, y - .13, 1.43), "gold", 8)
    prism([(-.4, 0), (.4, 0), (.17, .22), (0, .42), (-.17, .22)], .5, (x, y, 1.77), "redCloth"); box((.76, .56, .05), (x, y, 1.78), "gold")
    for s in (-1, 1): prism([(0, .04), (.07, .12), (0, .27), (-.07, .12)], .02, (x, y + s * .25, 1.78), "gold")
    for w, h, L, t in ((.46, .42, .68, 2.2), (.35, .36, .46, 2.36)):
        thatched(w, h, L, t, 4, .17, .035, (x, y), "clay")
        for s in (-1, 1): bargeboard(w, h, t + .03, y + s * (L / 2 + .015), x, .06, .2, "gold", "gold", .03)
    lathe([(.07, 0), (.08, .05), (.04, .1), (.05, .15), (.02, .25), (0, .55)], (x, y, 2.38), "gold", 9)
    for dx in (-.33, .33): jar((x + dx, y - .3, 1.41), .045, "gold"); ball(.055, (x + dx, y - .3, 1.53), "lantern", n=7)
    # Offerings and joss sticks at its foot, a tall parasol over the seat.
    lathe([(.13, 0), (.05, .03), (.04, .12), (.17, .17), (.15, .17), (0, .15)], (.85, .15, 0), "gold", 14)
    for i in range(6): a = tau * i / 6; ball(.05, (.85 + cos(a) * .08, .15 + sin(a) * .08, .2), "clay" if i % 2 else "greenCloth", n=7)
    jar((1.75, .1, 0), .09, "clay")
    for i in range(5): tube([(1.75, .1, .12), (1.75 + (i - 2) * .025, .1 + (i % 2) * .02, .4)], .005, "darkTimber", 4); ball(.009, (1.75 + (i - 2) * .025, .1 + (i % 2) * .02, .4), "ember", n=5)
    pole(.03, 2.7, (-.62, .55, 1.35), "timber")
    for r, z in ((.85, 2.45), (.55, 2.72), (.3, 2.94)):
        lathe([(r, 0), (r * .98, .03), (r * .6, .14), (r * .2, .21), (.03, .22)], (-.62, .55, z), "cream", 14); lathe([(r * 1.0, -.1), (r * 1.02, .025), (r * .97, .03), (r * .97, -.1)], (-.62, .55, z), "gold", 14)
    lathe([(.03, 0), (.045, .05), (.015, .12), (0, .3)], (-.62, .55, 3.14), "gold", 8)

def bonfire():
    lathe([(.78, 0), (.7, .035), (0, .06)], (0, 0, 0), "darkTimber", 18, tint=(.4, .38, .36)); lathe([(.46, .03), (.36, .1), (0, .15)], (0, 0, 0), "ember", 12)
    for i in range(12): a = tau * i / 12 + R.random() * .12; s = .8 + R.random() * .45; rock((.25 * s, .19 * s, .2 * s), (cos(a) * .92, sin(a) * .92, .1))
    for i in range(7):
        a = tau * i / 7 + R.random() * .2; L = 1.05 + R.random() * .25; d = V((cos(a), sin(a), 0)); foot = d * .62 + V((0, 0, .06)); top = -d * .06 + V((0, 0, L * .82)); m = foot.lerp(top, .55)
        tube([foot, foot.lerp(m, .5) + V((0, 0, .02)), m], [.075, .078, .07], "darkTimber", 8, tint=(.8, .75, .7)); tube([m, m.lerp(top, .5), top], [.071, .06, .035], "darkTimber", 8, tint=(.22, .2, .2))
        tube([m.lerp(top, .1), m.lerp(top, .35)], .066, "ember", 8)
    for i in range(14): a = R.random() * tau; r = R.random() * .45; rock((.07, .06, .05), (cos(a) * r, sin(a) * r, .12), "ember" if i % 2 else "darkTimber", detail=1, tint=(1, 1, 1) if i % 2 else (.25, .25, .25))
    for a in (.7, 2.5, 4.3):  # split-log benches on cradles
        c = V((cos(a) * 2.1, -sin(a) * 2.1, 0)); t = -a + pi / 2; along = V((cos(t), sin(t), 0)); out = V((-sin(t), cos(t), 0)); M = Euler((0, 0, t))
        half = [(.21 * cos(pi + pi * k / 7), .21 * sin(pi + pi * k / 7)) for k in range(8)]
        prism(half, 1.6, c + V((0, 0, .36)), "darkTimber", (0, 0, t + pi / 2), .012); box((1.58, .37, .025), c + V((0, 0, .37)), "cream", M, .008, tint=CUT)
        for s in (-.5, .5): prism([(-.24, 0), (.24, 0), (.2, .24), (.08, .17), (-.08, .17), (-.2, .24)], .14, c + along * s, "timber", (0, 0, t + pi / 2), .012)

def well():
    lathe([(1.34, 0), (1.32, .1), (1.24, .13)], (0, 0, 0), "stone", 28); lathe([(1.16, .12), (1.16, .19), (1.1, .22)], (0, 0, 0), "stone", 28)
    n = 13
    for k in range(2):
        for i in range(n):
            a = tau * (i + k * .5) / n; box((.24, tau * .92 / n - .015, .17), (cos(a) * .92, sin(a) * .92, .3 + k * .175), "stone", (0, 0, a), .028)
    for i in range(n): a = tau * i / n; box((.34, tau * .92 / n - .01, .09), (cos(a) * .93, sin(a) * .93, .61), "stone", (0, 0, a), .025)
    lathe([(.82, 0), (0, .01)], (0, 0, .5), "holyWater", 24)
    for y in (-.98, .98):
        box((.13, .13, 1.75), (0, y, 1.4), "darkTimber"); box((.24, .2, .12), (0, y, .69), "stone")
        for s in (-1, 1): tube([(0, y, 1.75), (s * .5, y, 2.2)], .035, "darkTimber")
        box((1.25, .1, .1), (0, y, 2.2), "darkTimber")
    pole(.055, 2.3, (0, 0, 1.62), "timber", (pi / 2, 0, 0)); 
    for i in range(9): lathe([(.055, -.02), (.08, 0), (.055, .02)], (0, (i - 4) * .036, 1.62), "thatch", 9, (pi / 2, 0, 0))
    tube([(0, -1.15, 1.62), (0, -1.24, 1.62), (.2, -1.26, 1.5), (.2, -1.42, 1.5)], .02, "iron")
    tube([(.075, 0, 1.6), (.075, 0, 1.18)], .012, "thatch", 5); tube([(.075 + .13 * cos(t), 0, 1.02 + .16 * sin(t)) for t in [pi * k / 6 for k in range(7)]], .01, "iron", 5)
    lathe([(.11, 0), (.14, .24), (.125, .24), (.1, .18), (0, .18)], (.075, 0, .8), "timber", 12)
    for z in (.05, .19): lathe([(.118 + z * .1, -.012), (.13 + z * .1, 0), (.12 + z * .1, .012)], (.075, 0, .8 + z), "iron", 12)
    thatched(.98, .85, 2.7, 3.05, 4, .27, .11)
    for y in (-1.38, 1.38): bargeboard(.98, .85, 3.1, y, wide=.1, horn=.36)

def yantra():
    lathe([(1.7, 0), (1.72, .05), (1.62, .1), (1.5, .12)], (0, 0, 0), "stone", 36); lathe([(1.36, .1), (1.4, .15), (1.4, .2), (1.34, .225), (0, .225)], (0, 0, 0), "stone", 36)
    petals(1.4, .1, 22, (.38, .24), "stone", .55)
    def ring(r0, r1, n=48, turn=0, z=.226):
        bm = bmesh.new(); a = [bm.verts.new((r0 * cos(tau * i / n + turn), r0 * sin(tau * i / n + turn), z)) for i in range(n)]; b = [bm.verts.new((r1 * cos(tau * i / n + turn), r1 * sin(tau * i / n + turn), z)) for i in range(n)]
        for i in range(n): bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
        emit(bm, "yantra")
    for r0, r1 in ((1.22, 1.27), (1.16, 1.18), (.4, .43), (.24, .26)): ring(r0, r1)
    for t in (0, pi / 4): ring(1.06, 1.12, 4, t, .228 + t * .002)
    for i in range(8):  # rays of unalome between the squares
        a = tau * i / 8 + pi / 8; pts = [V((cos(a), sin(a), 0)) * r + V((-sin(a), cos(a), 0)) * o + V((0, 0, .232)) for r, o in ((.47, 0), (.54, .045), (.6, -.04), (.66, .028), (.71, -.015), (.84, 0))]; tube(pts, [.012, .012, .011, .01, .008, .002], "yantra", 4)
    for i in range(6): a = tau * i / 6; prism([(-.035, 0), (.035, 0), (0, .16)], .006, (cos(a) * .06, sin(a) * .06, .228), "yantra", (-pi / 2, 0, a - pi / 2))
    leaf = [(-.13, 0), (.13, 0), (.11, .08), (.2, .3), (.2, .46), (.11, .62), (0, .8), (-.11, .62), (-.2, .46), (-.2, .3), (-.11, .08)]
    for i in range(4):  # `bai sema`, the leaf stones that mark holy ground
        a = tau * i / 4 + pi / 4; c = (cos(a) * 1.62, sin(a) * 1.62); t = a + pi / 2
        box((.46, .3, .14), (*c, .1), "stone", (0, 0, t)); box((.36, .24, .08), (*c, .2), "stone", (0, 0, t)); prism(leaf, .12, (*c, .22), "stone", (0, 0, t), .02)
        for s in (-1, 1):
            q = (c[0] + cos(a) * s * .062, c[1] + sin(a) * s * .062)
            prism([(0, -.13), (.075, 0), (0, .17), (-.075, 0)], .014, (*q, .64), "yantra", (0, 0, t)); prism([(-.012, -.28), (.012, -.28), (.012, -.15), (-.012, -.15)], .014, (*q, .64), "yantra", (0, 0, t))

def chest():
    for x in (-.68, .68):
        for y in (-.36, .36): lathe([(.05, 0), (.075, .05), (.05, .1), (.06, .13)], (x, y, 0), "gold", 9)
    box((1.6, .95, .07), (0, 0, .13), "darkTimber")
    for i in range(3): box((1.48, .84, .165), (0, 0, .25 + i * .168), "redCloth", bevel=.012)
    box((1.54, .9, .05), (0, 0, .665), "darkTimber")
    def vault(r, x0, x1, mat, thick=0):  # a slice of the barrel lid
        o = [(-r * cos(pi * k / 12), r * .85 * sin(pi * k / 12)) for k in range(12, -1, -1)]; prism(o, x1 - x0, ((x0 + x1) / 2, 0, .7), mat, (0, 0, pi / 2), .008)
    vault(.425, -.745, .745, "redCloth")
    for x in (-.66, -.24, .24, .66):
        vault(.447, x - .045, x + .045, "gold"); box((.09, .885, .5), (x, 0, .42), "gold", bevel=.012)
        for z in (.24, .42, .6): box((.034, .03, .034), (x, -.446, z), "gold", (0, pi / 4, 0), open_=((0, 1, 0),))
        for k in range(1, 6): a = pi * k / 6; box((.034, .034, .03), (x, -cos(a) * .45, .7 + sin(a) * .385), "gold", (pi / 2 - a, 0, 0), open_=((0, 0, -1),))
    for x in (-.45, 0, .45):  # `prachamyam` flowers between the bands
        for i in range(4):
            if x: prism([(0, .02), (.032, .06), (0, .12), (-.032, .06)], .014, (x, -.425, .42), "gold", (0, tau * i / 4, 0))
        if x: ball(.024, (x, -.43, .42), "gold", n=8)
    prism([(-.11, -.12), (0, -.17), (.11, -.12), (.13, .02), (.09, .13), (-.09, .13), (-.13, .02)], .05, (0, -.45, .62), "gold", bevel=.01)
    prism([(-.018, -.06), (.018, -.06), (.012, 0), (-.012, 0)], .012, (0, -.478, .62), "iron", tint=(.2, .2, .2)); ball(.02, (0, -.476, .63), "iron", n=8, tint=(.2, .2, .2))
    for s in (-1, 1): tube([(s * (.745 + .07 * sin(t)), -.14 * cos(t), .46 - .1 * sin(t)) for t in [pi * k / 8 for k in range(9)]], .017, "iron", 6)

GATE = 4.53
def gate():
    for s in (-1, 1):
        x = s * (GATE / 2 + .1)
        for w, z, h in ((1.05, .12, .24), (.92, .32, .16), (.98, .44, .08), (.84, .54, .12)): box((w, w, h), (x, 0, z), "stone", bevel=.03)
        for a, b in ((.72, .5), (.61, .61), (.5, .72)): box((a, b, 2.3), (x, 0, 1.7), "stone", bevel=.02)  # redented corners
        for w, z, h in ((.78, 2.8, .1), (.9, 2.9, .1), (1.02, 3.02, .14)): box((w, w, h), (x, 0, z), "stone", bevel=.025)
        lathe([(.42, 0), (.45, .1), (.36, .2), (.38, .3), (.27, .4), (.29, .48), (.17, .6), (.18, .66), (.07, .85), (.09, .9), (0, 1.35)], (x, 0, 3.08), "gold", 12)
        for i in range(4): a = pi / 4 + tau * i / 4; prism([(-.09, 0), (.09, 0), (.1, .12), (0, .32), (-.1, .12)], .05, (x + cos(a) * .55, sin(a) * .55, 3.08), "gold", (-.15, 0, a + pi / 2))
        tube([(x - .32, -.42, 2.62), (x + .32, -.42, 2.62)], .02, "gold"); sheet(lambda u, v: V((x - .25 + u * .5, -.43 - .025 * sin(v * 7 + u * 2), 2.62 - v * (1.5 + .22 * abs(2 * u - 1)))), 6, 9, "redCloth")
        for z in (2.45, 1.3): box((.5, .015, .05), (x, -.46, z), "gold", bevel=0)
        for z in (2.02,): 
            for i in range(8): prism([(0, .03), (.03, .09), (0, .16), (-.03, .09)], .012, (x, -.468, z), "gold", (0, tau * i / 8, 0))
        lantern((s * (GATE / 2 - .6), -.12, 2.36), 1.25, .3)
        prism([(0, 0), (.0, -.42), (.06, -.42), (.16, -.2), (.42, 0)], .12, (x - s * .33, 0, 2.92), "darkTimber", (0, 0, 0 if s < 0 else pi), .015)
    box((GATE + .7, .34, .24), (0, 0, 3.02), "darkTimber"); box((GATE + .9, .46, .09), (0, 0, 3.19), "gold"); box((GATE + .6, .3, .16), (0, 0, 3.31), "redCloth")
    for i in range(15): x = (i - 7) * .3; prism([(0, -.06), (.06, 0), (0, .06), (-.06, 0)], .32, (x, 0, 3.31), "gold")
    # Three stacked roofs, each with its gilt verge and `chofa`.
    prism([(-1.05, 0), (1.05, 0), (.5, .5), (0, 1.05), (-.5, .5)], .3, (0, 0, 3.4), "redCloth")
    for s in (-1, 1):
        for i in range(5): a = pi * (i + .5) / 5; prism([(-.05, .1), (.05, .1), (.07, .42), (0, .62), (-.07, .42)], .03, (0, s * .16, 3.45), "gold", (0, pi / 2 - a, 0))
        ball(.12, (0, s * .16, 3.47), "gold")
    for w, h, L, t in ((1.4, 1.2, .62, 4.62), (1, .95, .86, 4.86)):
        thatched(w, h, L, t, 6, .24, .05, mat="clay")
        for s in (-1, 1): bargeboard(w, h, t + .03, s * (L / 2 + .03), wide=.12, horn=.34, mat="gold")
    lathe([(.2, 0), (.22, .08), (.13, .16), (.15, .24), (.08, .34), (.09, .4), (.04, .55), (.05, .6), (0, 1.1)], (0, 0, 4.86), "gold", 10)

def lamp():
    rock((.24, .22, .13), (0, 0, .04)); pole(.065, 2.05, (0, 0, 1.03), "darkTimber"); wrap(.062, 1.72); lathe([(.07, 0), (.09, .03), (.05, .07), (0, .16)], (0, 0, 2.05), "gold", 9)
    tube([(0, 0, 1.55), (.16, 0, 1.72), (.26, 0, 1.92), (.4, 0, 2.03), (.5, 0, 2), (.51, 0, 1.93)], [.026, .028, .028, .026, .02, .01], "darkTimber", 7); lantern((.51, 0, 1.56), 1.15)

def stake(height, dark):
    r = .15 + dark * .015; k = r * 2.1; mat = "darkTimber" if dark else "timber"
    lathe([(r * 1.05, -.05), (r * 1.02, height * .5), (r * .93, height)] if height > 1 else [(r, -.05), (r * .93, height)], (0, 0, 0), mat, 7, caps=False)
    lathe([(r * .93, 0), (r * .5, k * .55), (0, k)], (0, 0, height), "cream", 7, tint=CUT, caps=False)
    if height > 1 and dark: lathe([(r * .5, 0), (r * .62, .03), (r * .4, .07)], (r * .75, -r * .4, height * (.45 + dark * .2)), mat, 6, (0, pi / 2 - .3, -.5))

def rail():
    """A metre of fence rail along X, lashed at the middle."""
    lathe([(.055, -.52), (.05, .52)], (0, 0, 0), "darkTimber", 6, (0, pi / 2, 0))
    lathe([(.055, -.05), (.077, -.03), (.077, .03), (.055, .05)], (0, 0, 0), "thatch", 6, (0, pi / 2, 0), caps=False)

def bollard():
    pole(.085, .95, (0, 0, .4), "darkTimber"); lathe([(.1, 0), (.11, .03), (.06, .07), (.08, .11), (0, .2)], (0, 0, .87), "gold", 9); wrap(.083, .62, turns=4)

def plank(k):
    box((1, .26, .055), (0, 0, 0), "darkTimber" if k else "timber", bevel=.012)
    for x in (-.44, .44):
        for y in (-.07, .07): lathe([(.014, 0), (.008, .008)], (x, y, .026), "iron", 5)

PIECES = dict(hut=hut, forge=forge, apothecary=apothecary, dicing=dicing, hermitage=hermitage, bonfire=bonfire, well=well, yantra=yantra, chest=chest, gate=gate, lamp=lamp,
              rail=rail, bollard=bollard, **{f"stake{i}{d}": (lambda h=h, d=d: stake(h, d)) for i, h in enumerate((.5, 1, 1.85)) for d in (0, 1)}, **{f"plank{k}": (lambda k=k: plank(k)) for k in range(2)})

def build(name, scene):
    global P; P = Piece(); R.seed(name); PIECES[name]()
    me = bpy.data.meshes.new(name); me.from_pydata(P.v, [], P.f); names = list(dict.fromkeys(P.m))
    for n in names:
        mat = bpy.data.materials.get(n) or bpy.data.materials.new(n); h = COLOURS[n]; mat.diffuse_color = (*[((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0)], 1)
        mat.use_nodes = True; b = mat.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = mat.diffuse_color; b.inputs["Roughness"].default_value = .4 + .03 * list(COLOURS).index(n)  # distinct, or the asset cook folds look-alikes into one name
        if n in ("lantern", "yantra", "ember", "holyWater"): b.inputs["Emission Color"].default_value = mat.diffuse_color; b.inputs["Emission Strength"].default_value = 1
        me.materials.append(mat)
    me.polygons.foreach_set("material_index", [names.index(m) for m in P.m]); me.polygons.foreach_set("use_smooth", [True] * len(P.f))
    me.set_sharp_from_angle(angle=.7); me.validate(); me.update()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER").data.foreach_set("color", [c for f, t in zip(P.f, P.c) for _ in f for c in (*t, 1)]); return ob

def main(out, only=()):
    scene = bpy.data.scenes.get("Camp") or bpy.data.scenes.new("Camp")
    for ob in list(scene.objects):
        if not only or ob.name in only: me = ob.data; bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    if bpy.context.window: bpy.context.window.scene = scene
    report = {}
    for name in only or PIECES: ob = build(name, scene); ob.data.calc_loop_triangles(); report[name] = len(ob.data.loop_triangles)
    for name in report if out else ():
        for ob in scene.objects: ob.select_set(ob.name == name)
        bpy.ops.export_scene.gltf(filepath=f"{out}/{name}.glb", export_format="GLB", use_active_scene=True, use_selection=True, export_yup=True, export_apply=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_lights=False, export_cameras=False)
    return report

if __name__ == "__main__" and "--" in sys.argv:
    out, *only = sys.argv[sys.argv.index("--") + 1:]; print(main(out, only))
