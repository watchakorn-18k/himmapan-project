"""Sculpt the beasts that are not people, and what glows on their grounds, one GLB a body.

Blender -b --factory-startup -P tools/beasts.py -- assets/wilds [body...]
Written in the game's axes: +X the figure's left, +Y up, +Z ahead, metres, feet on y = 0. Each limb is an object at its own
hinge, named as `src/render/creatures.ts` moves it. Soft parts melt into one skin (voxel remesh); hard ones are set on it.
Vertex colour is not a colour: red, green and blue say how much of the kind's `hide`, `mark` and `mane` a point wears.
"""
import bpy, bmesh, sys, math, random
from math import pi, sin, cos, tau
from mathutils import Vector as V, Matrix, noise
from mathutils.bvhtree import BVHTree

H, M, N, G = "hide", "mark", "mane", "glow"
MASK = {H: V((1, 0, 0)), M: V((0, 1, 0)), N: V((0, 0, 1)), G: V((1, 1, 1))}
R = random.Random(5)
B = lambda p: V((p[0], -p[2], p[1]))  # the game's axes to Blender's

def ball(at, size, role=H, seg=16):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg * 5 // 8), radius=1)
    size = (size,) * 3 if isinstance(size, (int, float)) else size
    for v in bm.verts: v.co = V((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1])) + B(at)
    return bm, role
def rod(a, b, r1, r2=None, role=H, seg=8):
    a, b = B(a), B(b); r2 = r1 if r2 is None else r2; way = b - a; bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=max(r2, .002), depth=way.length)
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4(), verts=bm.verts); return bm, role
spike = lambda a, b, r, role=M: rod(a, b, r, .002, role, 6)
def curve(points, radii, role=H):
    """A bent limb: a rod a stretch, a ball a joint."""
    out = []
    for i, (p, r) in enumerate(zip(points, radii)):
        out.append(ball(p, r, role, 10))
        if i: out.append(rod(points[i - 1], p, radii[i - 1], r, role))
    return out
def sheet(points, thick, role=H):
    """A flat fan of skin over an outline, for wings and fins."""
    bm = bmesh.new(); up = [bm.verts.new(B(p) + V((0, 0, thick))) for p in points]; low = [bm.verts.new(B(p) - V((0, 0, thick))) for p in points]
    n = len(points); bm.faces.new(up); bm.faces.new(low[::-1])
    for i in range(n): bm.faces.new((up[i], low[i], low[(i + 1) % n], up[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm, role
both = lambda make: [p for s in (1, -1) for p in make(s)]

def mesh_of(bms, name):
    me = bpy.data.meshes.new(name); whole = bmesh.new()
    for bm, _ in bms:
        t = bpy.data.meshes.new("t"); bm.to_mesh(t); whole.from_mesh(t); bpy.data.meshes.remove(t)
    bmesh.ops.recalc_face_normals(whole, faces=whole.faces); whole.to_mesh(me); whole.free(); return me

def material(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = .31 if name == "glow" else .67
    if not any(n.type == "VERTEX_COLOR" for n in m.node_tree.nodes):
        n = m.node_tree.nodes.new("ShaderNodeVertexColor"); n.layer_name = "Color"; m.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
    return m

def limb(name, soft=(), hard=(), at=(0, 0, 0), voxel=.022, tris=900, rough=.006, grain=9, smooth=4, paint=None):
    """One moving piece. `paint(x, y, z)` may name another role for a point of the skin, for stripes and bellies."""
    scene = bpy.context.scene; objects = []; soft, hard = list(soft), list(hard)
    if soft:
        trees = [(BVHTree.FromBMesh(bm), role) for bm, role in soft]
        ob = bpy.data.objects.new(name, mesh_of(soft, name)); scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
        mod = ob.modifiers.new("r", "REMESH"); mod.mode = "VOXEL"; mod.voxel_size = voxel
        mod = ob.modifiers.new("s", "SMOOTH"); mod.iterations = smooth; mod.factor = .5
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me
        for v, n in [(v, v.normal.copy()) for v in me.vertices]: v.co += n * (noise.noise(v.co * grain) + .5 * noise.noise(v.co * grain * 2.7)) * rough
        me.calc_loop_triangles(); mod = ob.modifiers.new("d", "DECIMATE"); mod.ratio = min(1, tris / len(me.loop_triangles))
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me
        shades = []
        for v in me.vertices:
            near = [((tree.find_nearest(v.co)[3] or 0), role) for tree, role in trees]; least = min(d for d, _ in near); c = V((0, 0, 0)); total = 0
            for d, role in near:
                w = math.exp(-(d - least) / .012); c += MASK[role] * w; total += w
            c /= total; other = paint and paint(v.co.x, v.co.z, -v.co.y)
            if other: c = MASK[other].copy()
            # Dark underneath and in the folds, mottled all over: the light in the game is one sun.
            shades.append(c * (.72 + .28 * v.normal.z) * (1 + .22 * noise.noise(v.co * 14)))
        attr = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", [k for c in shades for k in (*(max(0, min(1, x)) for x in c), 1)])
        me.materials.append(material("skin")); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); objects.append(ob)
    for glowing in (False, True):
        some = [p for p in hard if (p[1] == G) == glowing]
        if not some: continue
        me = mesh_of(some, name); counts = [(len(bm.verts), role) for bm, role in some]
        ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
        me.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set("color", [k for n, role in counts for _ in range(n) for k in (*MASK[role], 1)])
        me.materials.append(material("glow" if glowing else "skin")); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=.9); objects.append(ob)
    for bm, _ in soft + hard: bm.free()
    for ob in scene.objects: ob.select_set(ob in objects)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1: bpy.ops.object.join()
    ob = objects[0]; ob.name = name; hinge = B(at); ob.data.transform(Matrix.Translation(-hinge)); ob.location = hinge; return ob

# ---- crawlers ----
def legs(wide, reach, knee, thick, hairs=0):
    for k in (0, 1):
        soft, hard = [], []
        for s in (1, -1):
            for leg in range(4):
                if (leg + (s < 0)) % 2 != k: continue
                z = .34 - leg * .25; hip = (s * wide * .6, .4, z * .8); bend = (s * (wide + .3), knee, z * 1.7); shin = (s * (reach * .86), knee * .42, z * 2.15); foot = (s * reach, 0, z * 2.5)
                soft += curve([hip, bend, shin], [.075 * thick, .062 * thick, .04 * thick]); hard += [spike(shin, foot, .038 * thick)]
                for _ in range(hairs):
                    t = R.random(); p = [a + (b - a) * t for a, b in zip(hip, bend)]; hard.append(spike(p, (p[0] + R.uniform(-.05, .05), p[1] + .13, p[2] + R.uniform(-.08, .08)), .009))
        limb(f"legs{k}", soft, hard, tris=900, voxel=.02)
def claws(wide):
    soft = both(lambda s: curve([(s * wide * .7, .38, .3), (s * (wide + .24), .46, .55), (s * (wide + .2), .5, .78)], [.09, .085, .1]) + [ball((s * (wide + .17), .54, .98), (.17, .14, .25)), rod((s * (wide + .1), .56, 1.12), (s * (wide + .02), .57, 1.42), .085, .02, M), rod((s * (wide + .27), .54, 1.12), (s * (wide + .16), .55, 1.4), .06, .015, M)])
    limb("claws", soft, both(lambda s: [spike((s * (wide + .24), .66, .92 + i * .1), (s * (wide + .3), .76, .94 + i * .1), .025) for i in range(2)]), tris=1100)
def crab():
    legs(.55, .98, .56, 1.15); claws(.55)
    shell = [ball((0, .46, 0), (.7, .3, .5)), ball((0, .56, -.08), (.52, .28, .38)), ball((0, .36, .06), (.62, .18, .48), M)] + both(lambda s: [rod((s * .14, .56, .42), (s * .16, .72, .5), .045, .04)])
    rim = both(lambda s: [spike((s * (.36 + i * .1), .5, .4 - i * .16), (s * (.46 + i * .13), .53, .5 - i * .17), .045) for i in range(4)])
    knobs = [spike((x, .74 - abs(x) * .28, z), (x * 1.15, .9 - abs(x) * .28, z - .05), .055) for x, z in ((-.34, -.1), (-.12, -.2), (.12, -.2), (.34, -.1), (0, .05))]
    limb("body", shell, rim + knobs + both(lambda s: [ball((s * .16, .77, .51), .06, G, 10)]), tris=1700, rough=.016, grain=6)
def spider():
    legs(.3, 1.16, .92, .95, 6)
    fur = [((sin(a) * .44 * sin(b), .7 + cos(b) * .4, -.55 + cos(a) * .56 * sin(b)), a, b) for a, b in ((R.uniform(0, tau), R.uniform(.3, 1.9)) for _ in range(60))]
    hairs = [spike(p, (p[0] + sin(a) * sin(b) * .12, p[1] + cos(b) * .12, p[2] + cos(a) * sin(b) * .12 - .05), .011) for p, a, b in fur]
    mark = lambda x, y, z: M if y > .8 and z < -.15 and abs(x) < .06 + .13 * abs(sin((z + .55) * 7)) else None
    limb("body", [ball((0, .5, .2), (.31, .23, .34)), ball((0, .68, -.55), (.45, .42, .58)), ball((0, .56, -.08), (.15, .14, .2))] + both(lambda s: [ball((s * .11, .42, .48), (.09, .12, .11))]),
         hairs + both(lambda s: [spike((s * .11, .36, .54), (s * .05, .14, .6), .045)] + [ball((s * x, y, z), r, G, 8) for x, y, z, r in ((.07, .63, .47, .05), (.17, .6, .42, .036), (.06, .54, .53, .028), (.21, .53, .36, .026))]), tris=1700, paint=mark)
def scorpion():
    legs(.3, .95, .5, .9); claws(.32)
    plates = [ball((0, .4 + .02 * i, .18 - i * .16), (.35 - i * .03, .17, .15), H if i % 2 else M) for i in range(6)]
    limb("body", [ball((0, .38, .34), (.3, .17, .24))] + plates, both(lambda s: [ball((s * .1, .53, .44), .04, G, 8), spike((s * .06, .36, .55), (s * .03, .3, .7), .035)]), tris=1500, voxel=.018, smooth=2)
    path = [(0, .46, -.72), (0, .62, -.98), (0, .9, -1.14), (0, 1.2, -1.12), (0, 1.45, -.94), (0, 1.55, -.68)]
    limb("tail", [p for i, at in enumerate(path) for p in (ball(at, (.155 - i * .012, .165 - i * .008, .155 - i * .01), H if i % 2 else M, 12),)] + [ball((0, 1.5, -.46), (.13, .13, .17))],
         [rod((0, 1.48, -.34), (0, 1.36, -.18), .06, .035, G), rod((0, 1.37, -.19), (0, 1.17, -.12), .036, .003, G)], tris=1000, voxel=.018, smooth=2)

# ---- serpent ----
def serpent():
    limb("link", [ball((0, 0, 0), (1, .92, 1)), ball((0, .35, 0), (.62, .72, .9)), ball((0, -.28, 0), (.72, .7, .95), M)], [spike((0, .9, .1), (0, 1.4, -.45), .22)], voxel=.11, tris=260, rough=.03, grain=3)
    hood = both(lambda s: [ball((s * .2, -.16, -.05), (.19, .32, .06)), ball((s * .17, -.16, .0), (.11, .23, .05), M)])
    skull = [ball((0, .03, .08), (.16, .12, .2)), ball((0, 0, .28), (.11, .07, .17)), ball((0, -.07, .24), (.09, .035, .17), M), ball((0, -.2, -.03), (.15, .3, .12))]
    crest = [spike((x, .1 - abs(x) * .3, -.03), (x * 2.1, .44 - abs(x) * 1.1, -.2), .05, M) for x in (0, .07, -.07, .13, -.13)]
    limb("head", skull + hood, crest + both(lambda s: [ball((s * .125, .07, .2), .035, G, 10), spike((s * .05, -.03, .4), (s * .045, -.14, .41), .016), spike((s * .11, .13, .16), (s * .2, .22, .02), .03)]) + [rod((0, -.05, .42), (0, -.09, .62), .014, .004, G)], tris=1500, voxel=.016)

# ---- four legs ----
def quadruped(maned):
    for s, side in ((1, "l"), (-1, "r")):
        for front, end in ((True, "f"), (False, "b")):
            x, z = s * .19, .42 if front else -.46
            line = [(x * .9, .82, z), (x, .56, z + (.02 if front else .06)), (x, .3, z - (0 if front else .12)), (x, .09, z)]
            limb(f"leg_{end}{side}", curve(line, [.17 if front else .19, .115, .07, .065]) + [ball((x, .055, z + .06), (.085, .055, .13))], [spike((x + i * .045, .05, z + .16), (x + i * .05, .015, z + .23), .018) for i in (-1, 0, 1)], at=(s * .2, .74, z), tris=420, voxel=.02,
                 paint=None if maned else (lambda px, py, pz: M if py > .22 and sin(py * 34 + pz * 6 + noise.noise(V((px, py, pz)) * 5) * 3) > .55 else None))
    stripes = None if maned else (lambda x, y, z: M if y > .72 and sin(z * 27 + noise.noise(V((x, y, z)) * 4) * 4 + abs(x) * 6) > .42 else None)
    trunk = [ball((0, .87, .32), (.27, .31, .36)), ball((0, .85, -.02), (.225, .25, .42)), ball((0, .87, -.42), (.24, .27, .32)), ball((0, 1.0, .5), (.17, .22, .22))] + both(lambda s: [ball((s * .15, .9, .4), (.12, .22, .2)), ball((s * .14, .84, -.46), (.12, .22, .22))])
    limb("body", trunk, tris=1500, paint=stripes)
    head = [ball((0, 1.14, .74), (.185, .17, .2)), ball((0, 1.07, .92), (.105, .085, .15)), ball((0, 1.01, .88), (.085, .05, .13)), ball((0, 1.1, .56), (.16, .17, .2))] + both(lambda s: [ball((s * .1, 1.09, .82), (.08, .08, .1)), ball((s * .13, 1.31, .7), (.055, .075, .035)), ball((s * .08, 1.2, .87), (.05, .03, .05))])
    face = [ball((0, 1.115, 1.06), (.045, .03, .03), M, 10)] + both(lambda s: [ball((s * .083, 1.175, .9), (.032, .024, .024), G, 10), spike((s * .05, 1.05, 1.0), (s * .048, .94, 1.01), .017), spike((s * .055, .99, .97), (s * .055, 1.06, .985), .012)])
    locks = []
    if maned:
        for ring, (back, out, n) in enumerate(((.66, .2, 13), (.54, .27, 15), (.4, .28, 14))):
            for i in range(n):
                a = (i + ring * .5) / n * tau; ca, sa = cos(a), sin(a); r = R.uniform(.85, 1.2)
                locks += curve([(ca * out * .6, 1.12 + sa * out * .7, back + .06), (ca * (out + .06), 1.1 + sa * (out + .07), back - .06), (ca * (out + .13 * r), 1.03 + sa * (out + .12 * r), back - .22 * r)], [.075, .07, .012], N)
    limb("head", head + locks, face, at=(0, 1.08, .6), tris=2100 if maned else 1300, voxel=.018, smooth=2,
         paint=None if maned else (lambda x, y, z: M if y > 1.13 and z < .84 and sin(z * 38 + abs(x) * 22) > .5 else None))
    limb("tail", curve([(0, .96, -.64), (0, .84, -.86), (0, .74, -1.06), (0, .82, -1.24), (0, 1.0, -1.32)], [.06, .05, .042, .036, .032]) + [ball((0, 1.05, -1.33), (.06 if maned else .04, .11, .065), N if maned else M, 10)], at=(0, .94, -.68), tris=380, voxel=.018,
         paint=None if maned else (lambda x, y, z: M if sin(z * 40) > .4 else None))
tiger = lambda: quadruped(False)
lion = lambda: quadruped(True)

# ---- flyers, hinged at the middle of the body ----
def bee():
    rings = [ball((0, .02 - i * .045, -.16 - i * .1), (.2 - abs(i - 1.2) * .028, .19 - abs(i - 1.2) * .028, .085), M if i % 2 else H) for i in range(6)]
    fuzz = [spike(p, tuple(c * 1.35 for c in p), .012, H) for p in ((cos(a) * .19 * sin(b), .06 + cos(b) * .19, sin(a) * .18 * sin(b)) for a, b in ((R.uniform(0, tau), R.uniform(.2, 2)) for _ in range(46)))]
    limb("body", [ball((0, .05, .05), (.19, .18, .19)), ball((0, .05, .3), (.14, .14, .12), M)] + rings, fuzz + [rod((0, -.24, -.7), (0, -.3, -.88), .03, .003, M)] + both(lambda s: [ball((s * .1, .1, .34), (.06, .085, .065), G, 10)] + curve([(s * .05, .16, .38), (s * .1, .28, .48), (s * .14, .28, .58)], [.012, .011, .014], M) + [p for i in range(3) for p in curve([(s * .1, -.08, .14 - i * .12), (s * .24, -.16, .14 - i * .14), (s * .2, -.36, .08 - i * .16)], [.02, .017, .008], M)]), tris=1300, voxel=.016, smooth=2)
    limb("wing", [], [sheet([(0, 0, .04), (.3, 0, .13), (.66, 0, .1), (.78, 0, -.02), (.62, 0, -.15), (.28, 0, -.12)], .006, N), sheet([(0, -.01, -.05), (.3, -.01, -.12), (.52, -.01, -.24), (.46, -.01, -.36), (.18, -.01, -.24)], .006, N)] + [rod((0, .008, .02), (.72, .008, .04), .012, .005, M), rod((0, .008, 0), (.6, .008, -.1), .009, .004, M)])
def bat():
    limb("body", [ball((0, 0, 0), (.16, .17, .27)), ball((0, .07, .28), (.145, .135, .14)), ball((0, .02, .4), (.07, .06, .07)), ball((0, 0, -.24), (.1, .1, .14))] + both(lambda s: [ball((s * .1, .25, .25), (.06, .15, .025)), rod((s * .07, -.1, -.24), (s * .09, -.28, -.32), .025, .015)]),
         both(lambda s: [ball((s * .065, .12, .39), .028, G, 8), spike((s * .03, -.01, .44), (s * .028, -.1, .45), .014, N), ball((s * .1, .25, .275), (.035, .1, .012), M, 8)]), tris=1100, voxel=.016)
    tips = [(1.12, .0, .06), (1.02, 0, -.32), (.74, 0, -.5), (.4, 0, -.5)]; elbow = (.46, .06, .16)
    edge = [(0, 0, .1), elbow, tips[0], (.98, 0, -.12), tips[1], (.8, 0, -.32), tips[2], (.55, 0, -.38), tips[3], (.2, 0, -.34), (0, 0, -.24)]
    limb("wing", [], [sheet(edge, .007, H), *curve([(0, .01, .08), elbow, (.56, .05, .16)], [.034, .028, .022], M)] + [rod((.54, .05, .14), t, .017, .005, M) for t in tips] + [spike((.52, .06, .18), (.56, .1, .3), .018, N)])
def bird():
    crest = [p for i in range(4) for p in curve([(0, .2 - i * .01, .26 - i * .05), (0, .32, .14 - i * .06), (0, .38 + i * .01, -.02 - i * .09)], [.026, .02, .004], M)]
    limb("body", [ball((0, 0, 0), (.17, .17, .29)), ball((0, .12, .24), (.095, .13, .1)), ball((0, .19, .34), (.095, .09, .11)), ball((0, -.06, .1), (.13, .12, .18), M)],
         crest + [rod((0, .18, .42), (0, .11, .6), .05, .004, N)] + both(lambda s: [ball((s * .07, .22, .38), .024, G, 8)] + curve([(s * .06, -.14, -.06), (s * .07, -.28, -.16)], [.022, .015], N)) + [ball((x, .02 - abs(x) * .12, -.52 - (.25 - abs(x)) * .9), (.05, .012, .32), M if i % 2 else H, 8) for i, x in enumerate((-.24, -.12, 0, .12, .24))], tris=1000, voxel=.016)
    feathers = [sheet([(x * .5, 0, .06), (x * .8, 0, .05), (x, 0, -.14 - (1 - x) * .3), (x * .93, 0, -.24 - (1 - x) * .3), (x * .72, 0, -.14), (x * .4, 0, -.02)], .008, M if i % 2 else H) for i, x in enumerate((1.18, 1.06, .93, .8, .66, .52))]
    limb("wing", curve([(0, 0, .02), (.34, .03, .08), (.62, .02, .05)], [.075, .055, .03]) + [ball((.3, 0, -.05), (.3, .022, .13))], feathers, tris=420, voxel=.018)

# ---- floaters ----
def strings(r, low, thick):
    for k in (0, 1):
        hard = []
        for i in range(5):
            a = (i + k * .5) / 5 * tau; x, z = cos(a) * r, sin(a) * r; d = low * (.75 + .3 * R.random())
            hard += curve([(x, 0, z), (x * 1.35, -d * .3, z * 1.2), (x * .9, -d * .6, z * 1.35), (x * 1.2, -d, z * .8)], [thick, thick * .9, thick * .65, .004], G)
        limb(f"strings{k}", [], hard)
def jelly():
    strings(.24, 1.0, .03); lobes = [ball((cos(i / 8 * tau) * .42, .03, sin(i / 8 * tau) * .42), (.13, .075, .13), M, 10) for i in range(8)]
    limb("body", [ball((0, .14, 0), (.5, .36, .5)), ball((0, .3, 0), (.36, .26, .36))] + lobes, [ball((cos(a) * .4, .3, sin(a) * .4), (.05, .04, .05), G, 8) for a in (i / 7 * tau for i in range(7))] + [ball((0, .53, 0), (.1, .04, .1), G, 10)], tris=1300, voxel=.03)
def krasue():
    strings(.09, .95, .032)
    gut = [ball((x, y, z), s, G, 10) for x, y, z, s in ((.06, -.2, .03, (.09, .12, .07)), (-.07, -.25, 0, (.08, .13, .07)), (.0, -.4, .02, (.07, .1, .06)))]
    face = [ball((0, .2, .02), (.17, .23, .2)), ball((0, .07, .1), (.1, .1, .1)), ball((0, .18, .22), (.026, .06, .035)), rod((0, .02, 0), (0, -.12, 0), .06, .045)] + both(lambda s: [ball((s * .085, .16, .16), (.05, .045, .04))])
    hair = [ball((0, .3, -.06), (.205, .19, .2), M)] + [p for i in range(15) for a in ((i / 14 - .5) * 3.7 + pi,) for p in curve([(sin(a) * .17, .33, cos(a) * .17 - .03), (sin(a) * .235, .1, cos(a) * .21 - .05), (sin(a) * .25, -.2 - .09 * (i % 3), cos(a) * .24 - .1)], [.06, .05, .008], M)]
    limb("body", face + hair, gut + both(lambda s: [ball((s * .07, .215, .185), (.032, .02, .02), G, 10), spike((s * .03, .065, .195), (s * .028, .01, .2), .01, N)]) + [ball((0, .075, .19), (.06, .014, .02), G, 10)], tris=2100, voxel=.015, smooth=2)

# ---- toad ----
def toad():
    for s, side in ((1, "l"), (-1, "r")):
        limb(f"leg_{side}", [ball((s * .42, .27, -.3), (.17, .19, .3)), rod((s * .5, .2, -.05), (s * .56, .08, -.4), .09, .07), ball((s * .6, .05, -.22), (.09, .05, .24), M)], [spike((s * .6 + i * .06, .04, -.02), (s * .62 + i * .11, .015, .16), .03) for i in (-1, 0, 1)], at=(s * .32, .3, -.28), tris=520, rough=.014)
    lumps = [(R.uniform(-.38, .38), R.uniform(-.45, .2)) for _ in range(26)]
    warts = [(x, .42 + .33 * math.sqrt(max(0, 1 - (x / .5) ** 2 - ((z + .1) / .58) ** 2)), z) for x, z in lumps]
    limb("body", [ball((0, .42, -.1), (.47, .33, .5)), ball((0, .42, .3), (.41, .21, .3)), ball((0, .25, .26), (.37, .19, .3), M), ball((0, .22, .0), (.38, .16, .4), M)] + both(lambda s: [ball((s * .24, .6, .33), (.125, .115, .125)), *curve([(s * .32, .3, .25), (s * .46, .2, .3), (s * .42, .05, .42)], [.1, .075, .05]), ball((s * .43, .04, .5), (.1, .035, .12), M)]) + [ball(w, R.uniform(.04, .075), H, 8) for w in warts[8:]],
         [ball((x, y + .015, z), R.uniform(.045, .07), G, 8) for x, y, z in warts[:8]] + both(lambda s: [ball((s * .265, .625, .4), (.075, .078, .07), G, 12), ball((s * .285, .63, .462), (.045, .014, .02), M, 8)]), tris=2000, rough=.016, grain=7)

# ---- what glows on the ground: rock that wears `hide`, and light ----
def crystal():
    limb("body", [ball((x, .04, z), s, H, 10) for x, z, s in ((0, 0, (.34, .16, .3)), (.27, .1, (.2, .12, .18)), (-.24, .14, (.2, .1, .2)), (.05, -.24, (.22, .13, .18)))] + [rod((-.34, 0, -.2), (-.38, .55, -.24), .13, .02)],
         [q for x, z, tx, tz, h, r in ((0, 0, .06, 0, 1.25, .13), (.16, .1, .42, .22, .8, .09), (-.15, .12, -.4, .26, .7, .085), (.06, -.18, .16, -.46, .78, .085), (-.1, -.12, -.28, -.3, .95, .08), (.24, -.05, .55, -.1, .5, .06)) for q in (rod((x, 0, z), (tx * .8, h * .8, tz * .8), r * .8, r, G, 6), rod((tx * .8, h * .8, tz * .8), (tx, h, tz), r, .004, G, 6))], tris=420, voxel=.035, rough=.03)
def coral():
    parts, tips = [ball((0, .03, 0), (.3, .12, .28))], []
    def grow(p, way, r, left):
        q = p + way * (.13 + .09 * left); parts.append(rod(p, q, r, r * .78, H if left > 1 else M)); parts.append(ball(q, r * .8, H if left > 1 else M, 8))
        if left == 0: tips.append(ball(q, r * 1.25, G, 8)); return
        for turn in (-1, 1): grow(q, (way + V((R.uniform(.25, .75) * turn, R.uniform(-.1, .25), R.uniform(-.6, .6)))).normalized(), r * .76, left - 1)
    for a in range(4): grow(V((cos(a / 4 * tau) * .1, .05, sin(a / 4 * tau) * .1)), V((cos(a / 4 * tau) * .5, 1, sin(a / 4 * tau) * .5)).normalized(), .068, 3)
    limb("body", parts, tips, tris=1300, voxel=.024, smooth=2)
def mushroom():
    soft, hard = [], []
    for x, z, h, r in ((0, 0, .95, .42), (.36, .16, .55, .27), (-.3, .22, .42, .22), (.1, -.36, .32, .17)):
        soft += curve([(x, 0, z), (x * 1.06, h * .5, z), (x * 1.12, h, z)], [r * .32, r * .2, r * .22], M) + [ball((x * 1.12, h + r * .12, z), (r, r * .46, r)), ball((x * 1.12, h - r * .06, z), (r * .88, r * .14, r * .88), M)]
        hard += [ball((x * 1.12 + cos(a) * r * .62, h + r * .47, z + sin(a) * r * .62), (r * .14, r * .08, r * .14), G, 8) for a in (i / 5 * tau for i in range(5))] + [ball((x * 1.12, h + r * .57, z), (r * .17, r * .07, r * .17), G, 8), ball((x * 1.12, h - r * .16, z), (r * .72, .02, r * .72), G, 12)]
    limb("body", soft, hard, tris=1100, voxel=.026)

def gate():
    """Two flames of stone that lean toward each other, as the finials of a temple roof do; they never meet."""
    soft, hard = [], []
    for s in (1, -1):
        spine = [(s * x, y, 0) for x, y in ((1.72, 0), (1.95, .55), (2.0, 1.15), (1.86, 1.75), (1.55, 2.25), (1.2, 2.55), (.98, 2.86))]
        soft += curve(spine, [.34, .29, .25, .21, .16, .1, .02])
        # The licks of the flame, up its outer side.
        for (x, y), (dx, dy), r in (((2.05, .75), (.42, .5), .15), ((2.02, 1.35), (.4, .52), .13), ((1.78, 1.95), (.36, .5), .1)):
            soft += curve([(s * x, y, 0), (s * (x + dx * .7), y + dy * .4, 0), (s * (x + dx * .75), y + dy, 0)], [r, r * .7, .012])
        soft += [ball((s * (1.75 + dx), .08, dz), size, M) for dx, dz, size in ((.1, .3, (.42, .2, .34)), (-.12, -.26, (.36, .17, .3)), (.42, -.08, (.32, .24, .3)))]
        # Carved bands, where one block of it sits on the next.
        soft += [rod((s * x, y - .045, 0), (s * x, y + .045, 0), r, role=N, seg=12) for x, y, r in ((1.9, .42, .36), (1.99, .95, .31), (1.93, 1.55, .27))]
        # A vein of light down the inner side, and beads of it between the licks.
        vein = [(s * x, y, z) for x, y, z in ((1.52, .35, .13), (1.74, .8, .17), (1.76, 1.25, .16), (1.62, 1.7, .13), (1.38, 2.1, .1))]
        hard += curve(vein, [.012, .034, .038, .032, .01], G) + [ball((s * 1.97, y, .235 - y * .03), (.05, .07, .03), G, 8) for y in (.62, 1.02, 1.42)]
    limb("body", soft, hard, tris=2600, voxel=.028, rough=.06, grain=8, smooth=2, paint=lambda x, y, z: M if noise.noise(V((x, y, z)) * 3.4) + (.5 - y) * .3 > .2 else N if noise.noise(V((x, y, z)) * 9) > .12 else None)

# ---- the swordsman's mount: a swamp buffalo under a red cloth, its legs in two pieces so the knees fold ----
def drape(bms, z0, z1, spread, role=N, lift=.022, rows=9, cols=14, mid=.9):
    """A cloth over a back: rays from outside find the skin, and the cloth lies `lift` above it. Returns it and its hem."""
    trees = [BVHTree.FromBMesh(bm) for bm, _ in bms]
    def on(a, z):
        way = V((sin(a), cos(a), 0)); far = V((0, mid, z)) + way * 2
        return V((0, mid, z)) + way * (2 - min(h[3] for h in (t.ray_cast(B(far), B(-way)) for t in trees) if h[3]) + lift)
    grid = [[on((c / cols * 2 - 1) * spread, z0 + (z1 - z0) * r / rows) for c in range(cols + 1)] for r in range(rows + 1)]
    bm = bmesh.new(); vs = [[bm.verts.new(B(p)) for p in row] for row in grid]
    for r in range(rows):
        for c in range(cols): bm.faces.new((vs[r][c], vs[r][c + 1], vs[r + 1][c + 1], vs[r + 1][c]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.03)
    return (bm, role), [grid[0], grid[-1], [row[0] for row in grid], [row[-1] for row in grid]]
def cord(points, r, role=N):
    """A thin line: four-sided rods, no joints."""
    return [rod(a, b, r, role=role, seg=4) for a, b in zip(points, points[1:])]
def buffalo():
    for s, side in ((1, "l"), (-1, "r")):
        for front in (True, False):
            end = "f" if front else "b"; x = s * .2; z = .44 if front else -.62; hip = (x, .86, z); knee = (x, .43, z + .02) if front else (x, .45, z - .1)
            limb(f"leg_{end}{side}", curve([hip, (x * 1.05, .64, z + (.02 if front else .06)), knee], [.17 if front else .2, .125 if front else .15, .082]), at=hip, tris=300, voxel=.024)
            foot = (x, .1, z + .02 if front else z - .04)
            limb(f"shin_{end}{side}", curve([knee, tuple((a + b) / 2 for a, b in zip(knee, foot)), foot], [.082, .058, .068]), [p for k in (-1, 1) for p in (rod((x + k * .036, 0, foot[2] + .035), (x + k * .03, .1, foot[2] + .015), .058, .044, M, 8),)], at=knee, tris=240, voxel=.02)
    trunk = [ball((0, .92, .42), (.32, .37, .42)), ball((0, .86, -.1), (.385, .37, .56)), ball((0, .94, -.6), (.32, .33, .36)), ball((0, 1.15, .4), (.14, .16, .3)), ball((0, 1.05, .8), (.18, .24, .3)), ball((0, .82, .72), (.12, .2, .2))] + both(lambda s: [ball((s * .2, .88, .42), (.16, .28, .21)), ball((s * .19, .9, -.6), (.17, .29, .26)), ball((s * .16, 1.17, -.58), (.075, .06, .1))])
    cloth, hems = drape(trunk, -.42, .2, 1.45)
    trim = [p for hem in hems for p in cord([tuple(q) for q in hem], .02, G)]
    girth = [p for s in (1, -1) for p in cord([(s * .39 * sin(a), .86 - .385 * cos(a), -.1) for a in (0, .4, .8, 1.2, 1.6)], .024)] + cord([(sin(a / 14 * tau) * .225, .93 - cos(a / 14 * tau) * .3, .84 - .1 * abs(sin(a / 28 * tau))) for a in range(15)], .02)
    limb("body", trunk, [cloth] + trim + girth + [ball((0, .575, .85), (.055, .065, .055), G, 10)], tris=2300, voxel=.026, rough=.01, grain=6)
    head = [ball((0, 1.12, 1.02), (.15, .165, .2)), ball((0, 1.02, 1.2), (.115, .125, .19)), ball((0, .95, 1.34), (.115, .095, .1), M), ball((0, .95, 1.13), (.09, .08, .18)), ball((0, 1.05, .88), (.15, .19, .16)), ball((0, 1.23, 1.0), (.11, .06, .09))] + both(lambda s: [ball((s * .11, 1.13, 1.1), (.05, .04, .07)), *curve([(s * .12, 1.13, .93), (s * .24, 1.1, .9), (s * .36, 1.03, .88)], [.045, .062, .014])])
    def horn(s):
        path = [(.07, 1.24, .98), (.22, 1.25, .92), (.38, 1.29, .82), (.51, 1.38, .72), (.56, 1.51, .64), (.52, 1.64, .6), (.42, 1.74, .6)]
        return curve([(s * x, y, z) for x, y, z in path], [.075, .072, .062, .05, .037, .023, .004], M)
    face = both(lambda s: horn(s) + [ball((s * .142, 1.135, 1.12), .024, M, 10), ball((s * .155, 1.142, 1.128), .011, G, 8), ball((s * .05, .97, 1.425), (.026, .02, .014), M, 8)] + cord([(s * .03, .93, 1.44), (s * .128, 1.0, 1.28), (s * .165, 1.12, 1.0), (s * .19, 1.16, .84)], .013))
    limb("head", head, face, at=(0, 1.1, .84), tris=1500, voxel=.018, smooth=3)
    limb("tail", curve([(0, 1.08, -.9), (0, .95, -1.0), (0, .7, -1.03), (0, .5, -1.02)], [.045, .032, .024, .02]) + [ball((0, .42, -1.02), (.045, .12, .045), M, 10)], at=(0, 1.08, -.9), tris=260, voxel=.018)

# ---- the other mounts: a golden stag, a war elephant, and the tiger a shaman's spirit walks in ----
def folded(x, front, back, heights, girths, toe, tris=(300, 240), paint=None):
    """Four legs in two pieces each. `heights` are the hip, the knee and the ankle; `girths` run hip, thigh, knee, shank, ankle."""
    (hip_y, knee_y, foot_y), (a, b, c, d, e) = heights, girths
    for s, side in ((1, "l"), (-1, "r")):
        for end, z, fat, bend, under in (("f", front, .88, .02, .02), ("b", back, 1, -.1, -.04)):
            hip, knee, foot = (s * x, hip_y, z), (s * x, knee_y, z + bend), (s * x, foot_y, z + under); half = lambda p, q: tuple((i + j) / 2 for i, j in zip(p, q))
            limb(f"leg_{end}{side}", curve([hip, half(hip, knee), knee], [a * fat, b * fat, c]), at=hip, tris=tris[0], voxel=.022, paint=paint)
            soft, hard = toe(s * x, foot[2]); limb(f"shin_{end}{side}", curve([knee, half(knee, foot), foot], [c, d, e]) + soft, hard, at=knee, tris=tris[1], voxel=.018, paint=paint)
def saddled(trunk, z0, z1, spread, mid, thin=.018):
    cloth, hems = drape(trunk, z0, z1, spread, mid=mid); return [cloth] + [p for hem in hems for p in cord([tuple(q) for q in hem], thin, G)]
def ring(w, h, y, z, r, role=N, n=14, tilt=.1):
    return cord([(sin(a / n * tau) * w, y - cos(a / n * tau) * h, z - tilt * abs(sin(a / n * pi))) for a in range(n + 1)], r, role)
def deer():
    folded(.15, .42, -.5, (.86, .46, .09), (.15, .1, .052, .034, .04), lambda x, z: ([], [rod((x + k * .02, 0, z + .035), (x + k * .017, .09, z + .012), .034, .026, N, 7) for k in (-1, 1)]), tris=(280, 200))
    trunk = [ball((0, .97, .34), (.225, .28, .34)), ball((0, .96, -.08), (.235, .235, .5)), ball((0, 1.0, -.48), (.22, .25, .29)), ball((0, 1.08, .42), (.14, .2, .2))] + both(lambda s: [ball((s * .13, .93, .38), (.11, .23, .17)), ball((s * .12, .95, -.48), (.13, .24, .22))])
    coat = lambda x, y, z: M if y < .79 or (y > .92 and noise.noise(V((x, y, z)) * 10) > .42) or z < -.7 else None
    limb("body", trunk, saddled(trunk, -.36, .16, 1.25, .95) + ring(.2, .27, 1.02, .5, .017) + [ball((0, .75, .52), (.04, .05, .04), G, 10)], tris=2100, voxel=.022, rough=.005, grain=6, paint=coat)
    head = curve([(0, 1.06, .46), (0, 1.3, .64), (0, 1.52, .74)], [.17, .122, .095]) + [ball((0, 1.6, .82), (.092, .1, .13)), ball((0, 1.55, .97), (.058, .058, .13)), ball((0, 1.5, .9), (.05, .045, .11))] + both(lambda s: [ball((s * .17, 1.68, .74), (.1, .048, .035)), ball((s * .055, 1.63, .87), (.04, .035, .05))])
    def antler(s):
        at = lambda *path: [(s * x, y, z) for x, y, z in path]
        return curve(at((.05, 1.68, .78), (.13, 1.84, .7), (.27, 2.0, .62), (.34, 2.2, .64), (.29, 2.38, .74)), [.03, .028, .024, .018, .004], G) + [q for a, b, r in (((.07, 1.73, .76), (.12, 1.9, .94), .022), ((.2, 1.93, .66), (.24, 2.14, .78), .02), ((.31, 2.08, .62), (.46, 2.26, .56), .019)) for q in (rod(*at(a, b), r, .003, G),)]
    limb("head", head, both(lambda s: antler(s) + [ball((s * .082, 1.63, .885), .02, N, 10)]) + [ball((0, 1.565, 1.09), (.034, .028, .022), N, 10)] + ring(.135, .13, 1.32, .69, .014, G, 12, -.02), at=(0, 1.08, .46), tris=1500, voxel=.016, smooth=3, paint=lambda x, y, z: M if (y < 1.53 and z > .86) or (z - (y - 1.3) * .5 > .73 and y < 1.5) else None)
    limb("tail", curve([(0, 1.08, -.74), (0, 1.0, -.86), (0, .88, -.9)], [.05, .05, .015]), at=(0, 1.08, -.74), tris=120, voxel=.016, paint=lambda x, y, z: M if z < -.85 else None)
def elephant():
    folded(.29, .42, -.72, (1.16, .6, .17), (.27, .21, .165, .145, .165), lambda x, z: ([rod((x, .0, z + .01), (x, .17, z), .185, .16)], [ball((x + sin(a) * .165, .06, z + .01 + cos(a) * .165), (.045, .05, .035), M, 8) for a in (-.75, 0, .75)]), tris=(320, 320))
    trunk = [ball((0, 1.38, .28), (.45, .48, .5)), ball((0, 1.36, -.25), (.53, .55, .62)), ball((0, 1.36, -.72), (.45, .48, .42)), ball((0, 1.52, .66), (.27, .33, .32))] + both(lambda s: [ball((s * .27, 1.3, .4), (.2, .4, .27)), ball((s * .27, 1.28, -.72), (.22, .42, .32))])
    girth = [p for s in (1, -1) for p in cord([(s * .535 * sin(a), 1.36 - .548 * cos(a), -.25) for a in (0, .4, .8, 1.2, 1.5)], .028)]
    limb("body", trunk, saddled(trunk, -.85, .1, 1.5, 1.36, .024) + girth + ring(.33, .4, 1.42, .72, .03) + [ball((0, .97, .66), (.06, .075, .055), G, 10)], tris=2500, voxel=.034, rough=.014, grain=7)
    head = [ball((0, 1.62, 1.04), (.28, .32, .28)), ball((0, 1.42, 1.18), (.19, .21, .17)), ball((0, 1.55, .8), (.24, .27, .2))] + both(lambda s: [ball((s * .11, 1.86, 1.0), (.15, .13, .16)), ball((s * .13, 1.42, 1.16), (.1, .1, .12)), ball((s * .2, 1.66, 1.16), (.07, .06, .08))])
    tusk = lambda s: curve([(s * .14, 1.36, 1.24), (s * .2, 1.2, 1.42), (s * .21, 1.15, 1.62), (s * .17, 1.22, 1.82)], [.044, .042, .032, .004], M) + [rod((s * .165, 1.29, 1.32), (s * .185, 1.24, 1.38), .056, role=G)]
    veil = [ball((0, 1.76, 1.215), (.105, .15, .095), N, 12), ball((0, 1.6, 1.315), (.04, .05, .03), G, 8)]
    limb("head", head, both(lambda s: tusk(s) + [ball((s * .262, 1.67, 1.2), .02, G, 10)]) + veil + cord([(cos(a) * .3, 1.72 + sin(a) * .2, 1.02 + sin(a) * .05) for a in (i / 10 * pi for i in range(11))], .02, G), at=(0, 1.58, .78), tris=1500, voxel=.026, rough=.01, smooth=3)
    limb("nose", curve([(0, 1.52, 1.2), (0, 1.27, 1.4), (0, .98, 1.47), (0, .7, 1.45), (0, .47, 1.5), (0, .38, 1.63)], [.16, .13, .105, .085, .068, .055]), at=(0, 1.5, 1.24), tris=460, voxel=.024, rough=.008, grain=14)
    for s, side in ((1, "l"), (-1, "r")):
        limb(f"ear_{side}", [ball((s * .32, 1.6, .78), (.035, .3, .24)), ball((s * .32, 1.36, .8), (.032, .22, .15)), ball((s * .29, 1.66, .92), (.05, .15, .07))], at=(s * .28, 1.64, .96), tris=260, voxel=.02, rough=.008)
    limb("tail", curve([(0, 1.56, -1.08), (0, 1.3, -1.22), (0, .95, -1.22)], [.06, .036, .022]) + [ball((0, .84, -1.21), (.035, .12, .035))], at=(0, 1.56, -1.08), tris=200, voxel=.02)
def sming():
    stripe = lambda x, y, z: M if sin(z * 25 + noise.noise(V((x, y, z)) * 4) * 4 + abs(x) * 6 + (y * 22 if y < .7 else 0)) > .74 else None
    folded(.19, .47, -.54, (.84, .42, .07), (.2, .135, .085, .062, .068), lambda x, z: ([ball((x, .055, z + .06), (.092, .058, .14))], [spike((x + i * .05, .055, z + .17), (x + i * .055, .012, z + .26), .02) for i in (-1, 0, 1)]), tris=(320, 300), paint=stripe)
    trunk = [ball((0, .94, .38), (.27, .31, .36)), ball((0, .93, -.05), (.235, .245, .48)), ball((0, .95, -.5), (.25, .27, .32)), ball((0, 1.1, .42), (.16, .15, .24)), ball((0, 1.08, .62), (.18, .21, .22))] + both(lambda s: [ball((s * .16, .95, .44), (.13, .25, .21)), ball((s * .15, .92, -.52), (.13, .25, .23))])
    skulls = [q for a in (-1.25, -.75, -.25, .25, .75, 1.25) for x, y in ((sin(a) * .25, 1.05 - cos(a) * .3),) for q in (ball((x, y, .74 - abs(a) * .06), (.046, .052, .046), M, 10), ball((x, y - .045, .765 - abs(a) * .06), (.028, .025, .025), M, 8))]
    flames = [spike((x, y, z), (x * 2.2, y + h, z - .2), .035, G) for x, y, z, h in ((0, 1.24, .52, .2), (.05, 1.22, .42, .15), (-.05, 1.22, .42, .15), (0, 1.2, .3, .12))]
    limb("body", trunk, saddled(trunk, -.34, .14, 1.2, .92, .012) + ring(.25, .3, 1.05, .7, .016) + skulls + flames, tris=2300, voxel=.022, paint=stripe)
    up = lambda p: (p[0], p[1] + .1, p[2] + .2)
    head = [ball(up(p), r) for p, r in (((0, 1.14, .74), (.19, .175, .2)), ((0, 1.07, .92), (.11, .085, .15)), ((0, 1.1, .56), (.17, .18, .2)))] + [ball((0, 1.05, 1.06), (.085, .04, .12))] + both(lambda s: [ball(up((s * .1, 1.09, .82)), (.085, .085, .1)), ball(up((s * .13, 1.31, .7)), (.055, .075, .035)), ball(up((s * .08, 1.2, .87)), (.055, .03, .05)), *curve([(s * .16, 1.2, .9), (s * .24, 1.08, .84), (s * .25, .96, .78)], [.07, .05, .01])])
    face = [ball((0, 1.215, 1.265), (.045, .03, .03), N, 10)] + both(lambda s: [ball((s * .083, 1.28, 1.1), (.036, .024, .024), G, 10), spike((s * .055, 1.13, 1.2), (s * .052, .96, 1.22), .022), spike((s * .055, 1.05, 1.16), (s * .055, 1.15, 1.18), .014)])
    limb("head", head, face, at=(0, 1.16, .74), tris=1500, voxel=.017, smooth=2, paint=lambda x, y, z: M if y > 1.23 and z < 1.04 and sin(z * 38 + abs(x) * 22) > .6 else None)
    limb("tail", curve([(0, 1.02, -.76), (0, .86, -.96), (0, .72, -1.16), (0, .78, -1.36), (0, .98, -1.46)], [.062, .05, .044, .038, .03]), [spike((x, 1.0, -1.46), (x * 2.5, 1.2 + h, -1.5), .045, G) for x, h in ((0, .1), (.03, 0), (-.03, 0))], at=(0, 1.02, -.76), tris=340, voxel=.018, paint=lambda x, y, z: M if sin(z * 40) > .5 else None)

BODIES = dict(gate=gate, crab=crab, spider=spider, scorpion=scorpion, serpent=serpent, tiger=tiger, buffalo=buffalo, deer=deer, elephant=elephant, sming=sming, lion=lion, bee=bee, bat=bat, bird=bird, jelly=jelly, krasue=krasue, toad=toad, crystal=crystal, coral=coral, mushroom=mushroom)

def main(out, only=()):
    """Each body gets a scene of its own, so nothing that is already open in Blender is touched."""
    before = bpy.context.window.scene if bpy.context.window else None; report = {}
    for name in only or BODIES:
        old = bpy.data.scenes.get(f"beast-{name}"); scene = bpy.data.scenes.new("new")
        if bpy.context.window: bpy.context.window.scene = scene
        if old:
            for ob in list(old.objects): bpy.data.objects.remove(ob)
            bpy.data.scenes.remove(old)
        scene.name = f"beast-{name}"; R.seed(name); BODIES[name]()
        for ob in scene.objects: ob.data.calc_loop_triangles()
        # Two scenes cannot hold two objects of one name; the exporter must still write the plain one.
        report[name] = {ob.name: len(ob.data.loop_triangles) for ob in scene.objects}
        for ob in list(scene.objects):
            plain = ob.name.split(".")[0]; other = bpy.data.objects.get(plain)
            if other and other is not ob: other.name = f"{plain}.kept"
            ob.name = plain
        if out:
            # The asset cook merges whatever it may, and moves a mesh's own node when it packs the numbers. An empty at the
            # hinge, under the one name the cook leaves alone, keeps the limb and its hinge.
            for ob in list(scene.objects):
                pivot = bpy.data.objects.new(f"threenativepivot_{ob.name}", None); scene.collection.objects.link(pivot); pivot.location = ob.location; ob.parent = pivot; ob.location = (0, 0, 0)
        if out: bpy.ops.export_scene.gltf(filepath=f"{out}/{name}.glb", export_format="GLB", use_active_scene=True, export_yup=True, export_apply=False, export_texcoords=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_lights=False, export_cameras=False)
        for ob in [o for o in scene.objects if o.type == "EMPTY"]:
            for child in ob.children: child.parent = None; child.location = ob.location
            bpy.data.objects.remove(ob)
    if before: bpy.context.window.scene = before
    return report

if __name__ == "__main__" and "--" in sys.argv:
    out, *only = sys.argv[sys.argv.index("--") + 1:]; print(main(out, only))
