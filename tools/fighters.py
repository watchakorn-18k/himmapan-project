"""Tailor the fighters from the CC0 Quaternius base bodies.

Blender -b --factory-startup -P tools/fighters.py -- <Universal Base Characters dir> <out dir> [look...]
Garments are cut from the body's own surface, so they inherit its skinning; everything that is not
skin shares one painted atlas, so a fighter is two draws. Bones named `sway_*` swing at runtime.
Blender space here: +X the figure's left, -Y ahead, +Z up, metres, T-pose.
"""
import bpy, bmesh, sys, math
from pathlib import Path
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

SRC, OUT, *ONLY = sys.argv[sys.argv.index("--") + 1:]
SRC = Path(SRC); GLTF = SRC / "Base Characters/Godot - UE"; TEX = SRC / "Base Characters/Textures"; HAIR = SRC / "Hairstyles/Origin at 0/glTF (Godot)"
rgb = lambda h: np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255])

# ---- atlas: (u, v, size) of each cell ----
CELL = {"a": (0, .5, .5), "b": (.5, .5, .5), "eye": (0, 0, .25), "hair": (.25, 0, .25),
        **{n: (i % 4 * .125 + .5, i // 4 * .125, .125) for i, n in enumerate(["gold", "trim", "white", "wood", "bone", "dark", "accent", "iron"])},
        "feather": (0, .25, .25), "feather2": (.25, .25, .25)}
N = 1024

def pixels(path, size):
    im = bpy.data.images.load(str(path)); im.scale(size, size)
    a = np.array(im.pixels[:], np.float32).reshape(size, size, 4); bpy.data.images.remove(im); return a[..., :3]

def pattern(ground, motif, second, size=N // 2):
    """A brocade: four-petalled flowers on a diamond lattice, above a hem of pointed `kruai choeng`."""
    y, x = np.mgrid[0:size, 0:size] / size
    out = np.ones((size, size, 3)) * ground; metal = np.zeros((size, size))
    def put(mask, colour, m=0.0):
        k = np.clip(mask, 0, 1)[..., None]; out[:] = out * (1 - k) + colour * k; metal[:] = metal * (1 - k[..., 0]) + m * k[..., 0]
    edge = lambda d: d * size / 2 + .5
    n = 8; p, q = (x * n) % 1 - .5, (y * n) % 1 - .5
    put(edge((.022 - np.abs(np.abs(p) + np.abs(q) - .5)) / n), motif * .55 + ground * .3, .4)
    for a, b in ((p, q), ((x * n + .5) % 1 - .5, (y * n + .5) % 1 - .5)):
        r = np.hypot(a, b); t = np.arctan2(b, a)
        put(edge((.15 * np.abs(np.cos(2 * t)) ** .6 + .035 - r) / n), motif, .6); put(edge((.07 - r) / n), second)
    hem = y < .2; band = lambda lo, hi, c, m: put(((y > lo) & (y < hi)).astype(float), c, m)
    put(hem.astype(float), second); band(0, .018, motif, .7); band(.05, .06, motif, .7); band(.19, .2, motif, .7)
    s = (x * 20) % 1 - .5
    put(np.where((y > .06) & (y < .19), edge((.5 * (1 - (y - .06) / .13) - np.abs(s)) / 20), 0), motif, .6)
    put(np.where((y > .06) & (y < .15), edge((.3 * (1 - (y - .06) / .09) - np.abs(s)) / 20), 0), ground)
    put(np.where((y > .018) & (y < .05), edge((.3 - np.hypot(s, (y - .034) * 20)) / 20), 0), motif, .6)
    return out * (.94 + .06 * np.sin(y * size * 1.6) * np.sin(x * size * 1.6))[..., None], metal

def silk(ground, motif, second, worked, size=N // 2):
    """Plain cloth deepening toward a worked hem; `worked` covers all of it in curling silver filigree."""
    y, x = np.mgrid[0:size, 0:size] / size; w = math.tau * 8
    curl = np.sin(x * w + 1.7 * np.sin(y * w)) + np.sin(y * w * 1.2 + 1.9 * np.sin(x * w + 1)); line = np.clip((.24 - np.abs(np.abs(curl) - .55)) * 9, 0, 1)
    if not worked:  # small silver-blue blossoms, staggered
        for d in (0, .5): u, v = (x * 9 + d) % 1 - .5, (y * 9 + d) % 1 - .5; r, t = np.hypot(u, v), np.arctan2(v, u); m = np.clip((.2 * np.abs(np.cos(2 * t)) ** .7 + .05 - r) * 14, 0, 1) * (r > .05); ground = ground * (1 - .6 * m[..., None]) + (second * .55 + motif * .45) * .6 * m[..., None]
    hem = (y < .13) | (y > .97); rim = ((y < .014) | ((y > .115) & (y < .13)) | (y > .985) | ((y > .145) & (y < .15))).astype(float)
    deep = np.clip(1 - y / .75, 0, 1)[..., None] ** 1.5 * (0 if worked else .62); out = np.ones((size, size, 3)) * ground * (1 - deep) + second * 1.5 * deep
    out = np.where(hem[..., None], second, out); k = np.clip(line * (.75 if worked else hem * .9) + rim, 0, 1); out = out * (1 - k[..., None]) + motif * k[..., None]
    return out * (.95 + .05 * np.sin(x * size * 1.6) * np.sin(y * size * 1.6))[..., None], k * .8

def lotus(ground, motif, bright, size=N // 4):
    """An embroidered panel: a lotus wheel over rising clouds, inside a double silver border."""
    y, x = np.mgrid[0:size, 0:size] / size; k = np.zeros((size, size)); u, v = (x - .5), (y - .42) * 2.4; r, t = np.hypot(u, v), np.arctan2(v, u)
    line = lambda d, w=.012: np.clip((w - np.abs(d)) / .006, 0, 1)
    for n, a, b in ((8, .3, .1), (8, .2, .07)): k = np.maximum(k, line(r - a - b * np.abs(np.cos(n / 2 * t + (0 if a > .25 else math.pi / 2)))))
    for a in (.42, .13, .06): k = np.maximum(k, line(r - a, .01))
    w = math.tau * 3; curl = np.sin(x * w + 1.6 * np.sin(y * w * 1.6)) + np.sin(y * w * 2 + 1.8 * np.sin(x * w)); k = np.maximum(k, line(np.abs(curl) - .6, .07) * (r > .46) * .8)
    edge = np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)); k = np.where(edge < .1, 0, k); k = np.maximum(k, ((edge < .035) | ((edge > .06) & (edge < .075))).astype(float))
    out = ground * (1 - k[..., None]) + motif * k[..., None]; core = np.clip((.05 - r) * 40, 0, 1)[..., None]; return out * (1 - core) + bright * core, k * .8

def atlas(p, worn=None):
    base = np.zeros((N, N, 3), np.float32) + .5; rough = np.full((N, N), .8, np.float32); metal = np.zeros((N, N), np.float32)
    def cell(name): u, v, s = CELL[name]; return slice(int(v * N), int((v + s) * N)), slice(int(u * N), int((u + s) * N))
    for name, (g, m, s) in (("a", p["a"]), ("b", p["b"])):
        c, k = silk(rgb(g), rgb(m), rgb(s), name == "b") if "metal" in p else pattern(rgb(g), rgb(m), rgb(s)); base[cell(name)] = c; metal[cell(name)] = k; rough[cell(name)] = .82 - .4 * k
    if worn is not None: base[cell("eye")], base[cell("hair")] = worn[cell("eye")], worn[cell("hair")]; rough[cell("eye")], rough[cell("hair")] = .25, .55
    else:
        base[cell("eye")] = pixels(TEX / "T_Eye_Brown.png", N // 4) * rgb(p.get("eye", 0xffffff)); rough[cell("eye")] = .25
        h = pixels(TEX / "T_Hair_1_BaseColor.png", N // 4).mean(-1, keepdims=True); base[cell("hair")] = np.clip(h / h.mean(), .5, 1.6) * rgb(p["hair"]); rough[cell("hair")] = .55
    for n, c, r, m in (("gold", 0xe0a63a, .3, .9), ("trim", 0x9c6420, .4, .85), ("white", p.get("white", 0xe9e2d0), .8, 0), ("wood", 0x5b3a1e, .7, 0), ("bone", p.get("bone", 0xe6dcc0), .6, 0),
                       ("dark", 0x17120f, .7, 0), ("accent", p["accent"], .75, 0), ("iron", 0x5a5e66, .4, .85)):
        base[cell(n)] = rgb(p["metal"] if n in ("gold", "trim") and "metal" in p else c); rough[cell(n)] = r; metal[cell(n)] = m
    y, x = np.mgrid[0:N // 4, 0:N // 4] / (N // 4)
    for n, (lo, hi) in (("feather", p.get("feather", (0xb4501c, 0xf2c14e))), ("feather2", p.get("feather2", (0x7a1230, 0xe05a4a)))):
        barb = .85 + .15 * np.sin((y * 60 - np.abs(x - .5) * 50)); shaft = (np.abs(x - .5) < .03)[..., None]
        c = rgb(lo) * (1 - y[..., None]) + rgb(hi) * y[..., None]
        if "metal" in p:  # a ribbon and an embroidered panel, not plumes
            if n == "feather2": c, metal[cell(n)] = lotus(rgb(p["b"][0]), rgb(p["b"][1]), rgb(p["bone"]))
            base[cell(n)] = c; rough[cell(n)] = .7; continue
        c = c * barb[..., None]; base[cell(n)] = np.where(shaft, rgb(0xf6e2a8), c); rough[cell(n)] = .5; metal[cell(n)] = .15
    return base, np.stack([np.ones_like(rough), rough, metal], -1)

def image(name, data, colour=True):
    s = data.shape[0]; im = bpy.data.images.new(name, s, s); im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    im.pixels.foreach_set(np.concatenate([np.clip(data, 0, 1), np.ones((s, s, 1))], -1).astype(np.float32).ravel()); im.pack(); return im

def material(name, base, normal=None, orm=None, rough=.62):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = rough
    def tex(im): n = t.nodes.new("ShaderNodeTexImage"); n.image = im; return n
    t.links.new(tex(base).outputs[0], b.inputs["Base Color"])
    if normal: n = t.nodes.new("ShaderNodeNormalMap"); t.links.new(tex(normal).outputs[0], n.inputs["Color"]); t.links.new(n.outputs[0], b.inputs["Normal"])
    if orm:
        s = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(tex(orm).outputs[0], s.inputs[0]); t.links.new(s.outputs[1], b.inputs["Roughness"]); t.links.new(s.outputs[2], b.inputs["Metallic"])
    m.use_backface_culling = name == "skin"; return m

class Figure:
    def __init__(self, sex):
        bpy.ops.wm.read_factory_settings(use_empty=True); self.f = sex == "Female"
        bpy.ops.import_scene.gltf(filepath=str(GLTF / f"Superhero_{sex}_FullBody.gltf"))
        o = bpy.data.objects; self.rig = next(x for x in o if x.type == "ARMATURE")
        for x in [x for x in o if x.type == "MESH" and not x.vertex_groups]: o.remove(x)
        m = [x for x in o if x.type == "MESH"]; self.body = max(m, key=lambda x: len(x.data.vertices))
        self.eyes = next(x for x in m if x.name.startswith("Eyes")); self.brows = next(x for x in m if x.name.startswith("Eyebrows"))
        for x in m:
            x.data.transform(x.matrix_world); x.matrix_world = Matrix(); bm = bmesh.new(); bm.from_mesh(x.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(x.data); bm.free()
        self.gear = []; self.recell(self.eyes, "eye"); self.recell(self.brows, "hair")
        self.at = {b.name: self.rig.matrix_world @ b.head_local for b in self.rig.data.bones}
        self.S = self.at["Head"].z / 1.6  # female landmarks sit a little lower than the male's
        self.surface()
        self.skins = {}; self.sleeve = .3
    @classmethod
    def recut(cls, look):
        """A figure from a fighter already tailored: its body, eyes, brows and hair, without its clothes. Needs no source pack."""
        self = cls.__new__(cls); bpy.ops.wm.read_factory_settings(use_empty=True); self.f = False
        bpy.ops.import_scene.gltf(filepath=str(Path(__file__).parent.parent / f"assets/fighters/{look}.glb")); o = bpy.data.objects; self.rig = next(x for x in o if x.type == "ARMATURE")
        for x in [x for x in o if x.type == "MESH" and not x.vertex_groups]: o.remove(x)
        self.body, gear = o["body"], o["gear"]; bm = bmesh.new(); bm.from_mesh(gear.data); lay = bm.loops.layers.uv[0]
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(l[lay].uv.x < .5 and l[lay].uv.y < .25 for l in f.loops)], context="FACES"); bm.to_mesh(gear.data); bm.free()
        for x in (self.body, gear): x.parent = None; x.data.transform(x.matrix_world); x.matrix_world = Matrix(); [x.modifiers.remove(m) for m in list(x.modifiers)]
        for x in (self.body,): bm = bmesh.new(); bm.from_mesh(x.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(x.data); bm.free()
        gear.name = "head-gear"; self.gear = [gear]; tex = [n for n in self.body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE"]
        def read(im): im.scale(N, N); return np.array(im.pixels[:], np.float32).reshape(N, N, 4)[..., :3]
        self.skins = {("normal" if n.image.colorspace_settings.name == "Non-Color" else "base"): read(n.image) for n in tex}
        self.skins["gear"] = read(next(n.image for n in gear.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name != "Non-Color"))
        bpy.context.view_layer.objects.active = self.rig; bpy.ops.object.mode_set(mode="EDIT"); e = self.rig.data.edit_bones; [e.remove(b) for b in list(e) if b.name.startswith("sway_")]; bpy.ops.object.mode_set(mode="OBJECT")
        self.at = {b.name: self.rig.matrix_world @ b.head_local for b in self.rig.data.bones}; self.S = self.at["Head"].z / 1.6; self.sleeve = .3; self.surface(); return self
    def surface(self): bm = bmesh.new(); bm.from_mesh(self.body.data); self.bvh = BVHTree.FromBMesh(bm); bm.free()
    def recell(self, o, cell):
        u, v, s = CELL[cell]; d = o.data.uv_layers[0].data
        for l in d: l.uv = (u + (l.uv[0] % 1) * s * .98 + .01 * s, v + (l.uv[1] % 1) * s * .98 + .01 * s)
        self.gear.append(o)
    def reshape(self, fn):
        for o in (self.body, self.eyes, self.brows):
            for v in o.data.vertices: v.co = fn(v.co.copy(), o)
            o.data.update()
        self.surface()
    def slim(self, k):
        names = [g.name for g in self.body.vertex_groups]; ends = {}
        for a, b in (("upperarm", "lowerarm"), ("lowerarm", "hand"), ("thigh", "calf"), ("calf", "foot")):
            for s in "lr": ends[f"{a}_{s}"] = (self.at[f"{a}_{s}"], self.at[f"{b}_{s}"], k)
        for a, b in (("pelvis", "spine_01"), ("spine_01", "spine_02"), ("spine_02", "spine_03"), ("spine_03", "neck_01")): ends[a] = (self.at[a], self.at[b], (k + 1) / 2)
        for s in "lr": ends[f"clavicle_{s}"] = (self.at[f"clavicle_{s}"], self.at[f"upperarm_{s}"], k)
        for v in self.body.data.vertices:
            out = Vector(); total = 0
            for g in v.groups:
                p = v.co; e = ends.get(names[g.group])
                if e: d = e[1] - e[0]; q = e[0] + d * ((v.co - e[0]).dot(d) / d.length_squared); p = q + (v.co - q) * e[2]
                out += p * g.weight; total += g.weight
            if total: v.co = out / total
        self.body.data.update(); self.surface()

    def cut(self, planes, cell, push, uv, detail=1, smooth=0, where=None):
        """A garment: the body's surface between `planes` (point, outward normal), pushed off the skin."""
        o = self.body.copy(); o.data = self.body.data.copy(); bpy.context.scene.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(o.data)
        if where: bmesh.ops.delete(bm, geom=[f for f in bm.faces if not where(f.calc_center_median())], context="FACES")
        for co, no in planes: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        if detail: bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=detail, use_grid_fill=True)
        for _ in range(smooth): bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update(); moves = [(v, v.normal.copy()) for v in bm.verts]
        for v, n in moves: v.co += n * push(v.co)
        lay = bm.loops.layers.uv[0]; u0, v0, s = CELL[cell]
        for f in bm.faces:
            f.smooth = True; c = [uv(l.vert.co) for l in f.loops]
            if max(q[0] for q in c) - min(q[0] for q in c) > .5: c = [(q[0] + 1 if q[0] < .5 else q[0], q[1]) for q in c]
            for l, q in zip(f.loops, c): l[lay].uv = (u0 + (.005 + .99 * min(q[0], 1)) * s, v0 + (.005 + .99 * min(max(q[1], 0), 1)) * s)
        bm.to_mesh(o.data); bm.free(); self.gear.append(o); return o
    def ring(self, z0, z1, cell="gold", out=.012, side=0, smooth=2):
        """A band round the trunk or, with `side`, round one leg. z is written for the male."""
        S = self.S; return self.cut([((0, 0, z1 * S), (0, 0, 1)), ((0, 0, z0 * S), (0, 0, -1))], cell, lambda c: out, lambda c: (.5, .5), smooth=smooth, where=lambda c: abs(c.x) < .3)
    def cuff(self, x0, x1, cell="gold", out=.007):
        for s in (1, -1): self.cut([((s * x1, 0, 0), (s, 0, 0)), ((s * x0, 0, 0), (-s, 0, 0))], cell, lambda c: out, lambda c: (.5, .5), where=lambda c: c.x * s > .1)
    def kraben(self, low=.5, bag=.034, cell="a"):
        """Chong kraben: loose breeches, full at mid-thigh, gathered under the knee and at the waist."""
        S = self.S; lo, hi = low * S, 1.05 * S; cx = self.at["thigh_l"].x
        def around(c): k = min(1, max(0, (c.z - .84 * S) / (.12 * S))); x = c.x - math.copysign(cx * (1 - k), c.x); return math.atan2(x * math.copysign(1, c.x if k < .5 else 1), -(c.y - .03))
        def push(c):
            t = (c.z - lo) / (hi - lo); full = math.sin(math.pi * min(1, max(0, t)) ** .85); return .012 + bag * full + .007 * math.sin(11 * around(c) + c.z * 9) * full
        self.cut([((0, 0, hi), (0, 0, 1)), ((0, 0, lo), (0, 0, -1))], cell, push, lambda c: (around(c) / math.tau + .5, (c.z - lo) / (hi - lo)), detail=1, smooth=5, where=lambda c: abs(c.x) < .3)
        self.ring(low - .012, low + .022, "gold", .02)
        self.hide = (low + .05, .99)
    def top(self, z0, z1, cell="b", out=.009, sleeve=0.0, smooth=6):
        S = self.S; xs = sleeve or .2
        self.cut([((0, 0, z1 * S), (0, 0, 1)), ((0, 0, z0 * S), (0, 0, -1)), ((xs, 0, 0), (1, 0, 0)), ((-xs, 0, 0), (-1, 0, 0))], cell, lambda c: out,
                 lambda c: (math.atan2(c.x, -(c.y - .02)) / math.tau + .5, (c.z - z0 * S) / .6) if abs(c.x) < .2 else (.5 + (c.z - 1.4) * 1.5, (xs - abs(c.x)) / .6), smooth=smooth)
    def baldric(self, cell, width=.1, out=.016, side=1, top=1.5, low=1.1):
        """A sash or strap from one shoulder to the other hip."""
        S = self.S; a = Vector((side * .13, 0, top * S)); d = (Vector((-side * .17, 0, low * S)) - a).normalized(); n = Vector((-d.z, 0, d.x)); mid = a + d * .2
        self.cut([(mid + n * width / 2, n), (mid - n * width / 2, -n), ((0, 0, 1.03 * S), (0, 0, -1))], cell, lambda c: out,
                 lambda c: (min(1, max(0, (c.z - 1.0) * 1.5)), .55 + (c - mid).dot(n) * 1.5), smooth=4, where=lambda c: abs(c.x) < .24)

    # ---- pieces that are not cut from the skin ----
    def mesh(self, name, verts, faces, uvs, weights, cell):
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        lay = me.uv_layers.new(name=self.body.data.uv_layers[0].name); u, v, s = CELL[cell]
        for p in me.polygons:
            p.use_smooth = True
            for i in p.loop_indices: q = uvs[me.loops[i].vertex_index]; lay.data[i].uv = (u + (.02 + .96 * q[0]) * s, v + (.02 + .96 * q[1]) * s)
        for b in {b for w in weights for b in w}:
            g = o.vertex_groups.new(name=b)
            for i, w in enumerate(weights):
                if w.get(b): g.add([i], w[b], "REPLACE")
        o["crisp"] = True; self.gear.append(o); return o
    def lathe(self, bone, at, profile, cell="gold", n=20, tilt=None):
        at = Vector(at); m = tilt or Matrix(); v = []; uv = []
        for j, (r, h) in enumerate(profile):
            for i in range(n): a = i / n * math.tau; v.append(at + m @ Vector((math.sin(a) * r, math.cos(a) * r, h))); uv.append((i / n, j / (len(profile) - 1)))
        f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(profile) - 1) for i in range(n)]
        return self.mesh("lathe", v, f, uv, [{bone: 1}] * len(v), cell)
    def ball(self, bone, at, r, cell, n=10): return self.lathe(bone, at, [(max(1e-4, r * math.sin(k / 6 * math.pi)), -r * math.cos(k / 6 * math.pi)) for k in range(7)], cell, n)
    def leaf(self, bone, at, along, length, width, cell="gold", bend=(0, 0, 0), face=(0, -1, 0), thick=.25, n=7):
        """A curved flame or feather: root, broad belly, point. `bone` may be a function of 0..1 along it."""
        at = Vector(at); along = Vector(along).normalized(); bend = Vector(bend); v = []; uv = []; w = []
        for k in range(n + 1):
            t = k / n; c = at + along * length * t + bend * t * t; d = (along * length + bend * 2 * t).normalized(); side = d.cross(Vector(face)).normalized(); up = side.cross(d); r = width * math.sin(math.pi * min(1, .12 + .88 * t)) ** .8 * .5
            for i in range(6): a = i / 6 * math.tau; v.append(c + side * math.cos(a) * r + up * math.sin(a) * r * thick); uv.append((.5 + .5 * math.cos(a), t)); w.append(bone(t) if callable(bone) else {bone: 1})
        self.mesh("leaf", v, [(k * 6 + i, k * 6 + (i + 1) % 6, k * 6 + 6 + (i + 1) % 6, k * 6 + 6 + i) for k in range(n) for i in range(6)], uv, w, cell)
    def chain(self, name, parent, points):
        """A swinging run of bones; returns weights as a function of 0..1 along it."""
        bpy.context.view_layer.objects.active = self.rig; bpy.ops.object.mode_set(mode="EDIT"); e = self.rig.data.edit_bones; up = parent; inv = self.rig.matrix_world.inverted(); names = []
        for i, (a, b) in enumerate(zip(points, points[1:])):
            x = e.new(f"sway_{name}_{i + 1:02}"); x.head = inv @ Vector(a); x.tail = inv @ Vector(b); x.parent = e[up]; up = x.name; names.append(up)
        bpy.ops.object.mode_set(mode="OBJECT"); n = len(names)
        def weight(t): s = min(max(t * n - .5, 0), n - 1); i = int(s); f = s - i; return {names[i]: 1 - f, **({names[i + 1]: f} if f > 0 else {})}
        return weight
    def strip(self, name, parent, points, width, cell="b", spread=1.25, side=(1, 0, 0), cross=4):
        """A hanging cloth end."""
        pts = [Vector(p) for p in points]; w = self.chain(name, parent, pts); n = (len(pts) - 1) * 3; side = Vector(side); v = []; uv = []; ws = []
        for k in range(n + 1):
            t = k / n; s = t * (len(pts) - 1); i = min(int(s), len(pts) - 2); c = pts[i].lerp(pts[i + 1], s - i); r = width * (1 + (spread - 1) * t); d = side.cross(pts[-1] - pts[0]).normalized()
            for j in range(cross + 1): x = j / cross - .5; v.append(c + side * x * r + d * .012 * math.cos(x * math.tau * 1.5)); uv.append((.25 + .5 * (x + .5), 1 - t)); ws.append(w(t))
        m = cross + 1; self.mesh(name, v, [(k * m + j, k * m + j + 1, k * m + m + j + 1, k * m + m + j) for k in range(n) for j in range(cross)], uv, ws, cell)
    def tube(self, name, parent, points, r0, r1, cell, tuft=0):
        pts = [Vector(p) for p in points]; w = self.chain(name, parent, pts); n = (len(pts) - 1) * 3; v = []; uv = []; ws = []
        def at(s): i = min(int(s), len(pts) - 2); f = s - i; p = [pts[max(0, min(len(pts) - 1, i + k))] for k in (-1, 0, 1, 2)]; return .5 * ((2 * p[1]) + (p[2] - p[0]) * f + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * f * f + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * f ** 3)
        for k in range(n + 1):
            t = k / n; s = t * (len(pts) - 1); c = at(s); d = (at(min(len(pts) - 1, s + .1)) - at(max(0, s - .1))).normalized(); a1 = Vector((1, 0, 0)); a2 = d.cross(a1).normalized(); r = (r0 + (r1 - r0) * t + tuft * math.exp(-((t - .9) / .07) ** 2)) * (1 if k < n else .05)
            for i in range(8): a = i / 8 * math.tau; v.append(c + a1 * math.cos(a) * r + a2 * math.sin(a) * r); uv.append((i / 8, t)); ws.append(w(t))
        self.mesh(name, v, [(k * 8 + i, k * 8 + (i + 1) % 8, k * 8 + 8 + (i + 1) % 8, k * 8 + 8 + i) for k in range(n) for i in range(8)], uv, ws, cell)
    def beads(self, drop, r=.014, n=26, cells=("bone",), wide=.12, pendant=None):
        S = self.S
        for i in range(n):
            a = i / n * math.tau; f = (1 + math.cos(a)) / 2; p = Vector((math.sin(a) * wide, -math.cos(a) * .2, 1.52 * S - drop * f ** 1.5)); hit = self.bvh.find_nearest(p)
            self.ball("spine_03", hit[0] + hit[1] * r * .7, r, cells[i % len(cells)], 6)
            if i == 0 and pendant: self.ball("spine_03", hit[0] + hit[1] * .015 - Vector((0, 0, r * 2.6)), r * 2, pendant, 8)
    def hair(self, file, colour="hair", fit=1.0):
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(HAIR / f"{file}.gltf")); new = set(bpy.data.objects) - before; o = max((x for x in new if x.type == "MESH"), key=lambda x: len(x.data.vertices))
        o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
        for x in new - {o}: bpy.data.objects.remove(x)
        h = self.at["Head"] + Vector((0, 0, .1)); o.data.transform(Matrix.Translation(h) @ Matrix.Scale(fit, 4) @ Matrix.Translation(-h))
        g = o.vertex_groups.new(name="Head"); g.add(range(len(o.data.vertices)), 1, "REPLACE"); o.data.uv_layers[0].name = self.body.data.uv_layers[0].name; self.recell(o, colour)
    def chada(self, h=1.0, r=1.0):
        """The tiered crown, with its flame-shaped ear pieces."""
        z = self.at["Head"].z + .135; y = .012
        prof = [(.104, -.02), (.112, 0), (.118, .012), (.108, .022), (.112, .04), (.1, .052), (.104, .066), (.09, .078), (.094, .092), (.076, .106), (.08, .12), (.06, .136), (.064, .15), (.042, .17), (.046, .184), (.026, .21), (.029, .222), (.014, .26), (.009, .33), (.001, .44)]
        self.lathe("Head", (0, y, z), [(a * r, b if b < .02 else .02 + (b - .02) * h) for a, b in prof], n=24)
        self.lathe("Head", (0, y, z + .012), [(.119 * r, 0), (.124 * r, .008), (.119 * r, .016)], "accent", 24)
        for k in range(9): a = (k / 8 - .5) * 2.4; self.leaf("Head", (math.sin(a) * .116 * r, y - math.cos(a) * .116 * r, z + .01), (0, 0, 1), .075 * (1.5 - abs(a) * .5), .034, face=(math.sin(a), -math.cos(a), 0), n=4)
        for s in (1, -1):
            for ln, dz in ((.17, 0), (.12, -.03)): self.leaf("Head", (s * .094 * r, .02, z - .05 + dz), (s * .35, .25, 1), ln, .045, bend=(s * .06, .03, 0), face=(s, -.3, 0))
    def cord(self, sides=True):
        """Belt, buckle and the hanging front cloth."""
        self.ring(1.005, 1.055, "gold", .022); S = self.S; hit = self.bvh.ray_cast(Vector((0, -1, 1.03 * S)), Vector((0, 1, 0)))[0]; y = hit.y - .03
        self.lathe("pelvis", (0, y, 1.03 * S), [(.001, -.012), (.03, -.01), (.045, 0), (.03, .012), (.018, .018), (.001, .022)], tilt=Matrix.Rotation(math.radians(90), 4, "X"), n=16)
        z = [1.02, .9, .78, .66, .54]; self.strip("front", "pelvis", [(0, y - .012 - .05 * math.sin(math.pi * k / 5), h * S) for k, h in enumerate(z)], .13)
        if sides:
            for s, n in ((1, "sidel"), (-1, "sider")): self.strip(n, "pelvis", [(s * (.17 + .035 * math.sin(math.pi * k / 4)), -.05, h * S) for k, h in enumerate(z[:4])], .075, "a", side=(-.35, 1 * s, 0) if s > 0 else (.35, 1, 0), cross=3)

    def finish(self, look, p, skin):
        lo, hi = (x * self.S for x in self.hide); bm = bmesh.new(); bm.from_mesh(self.body.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.x) < self.sleeve and lo < v.co.z < hi for v in f.verts)], context="FACES"); bm.to_mesh(self.body.data); bm.free()
        if look == "immortal":  # what is modelled stays crisp; the cloth cut from the skin gives way to it
            count = lambda o: sum(len(q.vertices) - 2 for q in o.data.polygons); soft = [o for o in self.gear if not o.get("crisp") and o.name != "head-gear"]; ratio = (14500 - sum(count(o) for o in self.gear if o not in soft)) / sum(map(count, soft)); print("cloth keeps", round(ratio, 2))
            for o in soft: m = o.modifiers.new("lighten", "DECIMATE"); m.ratio = ratio; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="lighten")
        bpy.ops.object.select_all(action="DESELECT")
        for o in self.gear: o.select_set(True); o.data.materials.clear(); o.data.materials.append(None)
        bpy.context.view_layer.objects.active = self.gear[0]; bpy.ops.object.join(); gear = self.gear[0]; gear.name = "gear"; self.body.name = "body"
        base, orm = atlas(p, self.skins.get("gear")); m = material("gear", image("gear", base), orm=image("gear-orm", orm, False)); gear.data.materials.clear(); gear.data.materials.append(m)
        for q in gear.data.polygons: q.material_index = 0
        t = "Female" if self.f else "Male"; tint = self.skins["base"] ** .72 if self.skins else pixels(TEX / (f"T_Superhero_{t}_Light_BaseColor.png" if self.f else "T_Superhero_Male_Ligh.png"), N)
        if skin.get("grey"): tint = tint * .25 + tint.mean(-1, keepdims=True) * .75 / .72
        if "fair" in skin: k = tint.mean(-1, keepdims=True); tint = np.clip(rgb(skin["fair"]) * (k / np.median(k)) ** .55, 0, 1) * .7 + tint * .3
        self.body.data.materials.clear(); self.body.data.materials.append(material("skin", image("skin", tint * rgb(skin["tint"])), image("skin-normal", self.skins["normal"] if self.skins else pixels(TEX / f"T_Superhero_{t}_Normal.png", N), False), rough=skin.get("rough", .55)))
        raw = [sum(len(q.vertices) - 2 for q in o.data.polygons) for o in (self.body, gear)]
        for o, most in ((self.body, 6000), (gear, 7000)) if look in ("vanara", "kinnari", "yaksha", *FOLK) else ((self.body, 8000), (gear, 14600 if look == "immortal" else 13000)):  # his body is mostly under cloth, so the cloth may have more; beasts come five at a time
            tris = sum(len(q.vertices) - 2 for q in o.data.polygons)
            if tris > most:
                m = o.modifiers.new("lighten", "DECIMATE"); m.ratio = most / tris; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier="lighten")
            o.parent = self.rig; o.matrix_parent_inverse = Matrix()
            for x in list(o.modifiers): o.modifiers.remove(x)
            o.modifiers.new("rig", "ARMATURE").object = self.rig
        bpy.ops.object.select_all(action="SELECT"); print(look, "tris", raw, [sum(len(q.vertices) - 2 for q in o.data.polygons) for o in (self.body, gear)])
        bpy.ops.export_scene.gltf(filepath=str(Path(OUT) / f"{look}.glb"), export_format="GLB", use_selection=True, export_animations=False, export_image_format="JPEG", export_jpeg_quality=88, export_yup=True, export_apply=False)

GOLD = 0xe2b04a
def feathers(f):
    """Kinnari wings and tail: each wing swings on its own three bones."""
    S = f.S
    for s, n in ((1, "wingl"), (-1, "wingr")):
        root = Vector((s * .07, .13, 1.4 * S)); w = f.chain(n, "spine_03", [root, root + Vector((s * .2, .07, .14)), root + Vector((s * .42, .12, .2)), root + Vector((s * .68, .16, .2))])
        for row, (count, long, cell, back) in enumerate(((9, .62, "feather", .03), (8, .4, "feather2", .015), (6, .22, "gold", 0))):
            for k in range(count):
                u = k / (count - 1); a = math.radians(-62 + 105 * u); base = root + Vector((s * (.04 + .3 * u), .05 + .07 * u + back, .02 + .19 * u ** .8)); ln = long * (.72 + .38 * u)
                f.leaf(lambda t, u=u: w(min(1, u * .55 + t * .45)), base, (s * math.cos(a), .22, math.sin(a)), ln, .1 if row < 2 else .06, cell, bend=(0, .03, -.09 * ln), face=(0, -1, .15), thick=.1)
    root = Vector((0, .15, 1.0 * S)); w = f.chain("tail", "pelvis", [root, root + Vector((0, .16, .06)), root + Vector((0, .33, .16)), root + Vector((0, .48, .32))])
    for row, (cell, ln) in enumerate((("feather", .62), ("feather2", .42))):
        for k in range(7 - row * 2):
            a = (k / (6 - row * 2) - .5) * 1.5; f.leaf(w, root + Vector((math.sin(a) * .04, -.01 * row, .015 * row)), (math.sin(a) * .8, .8, .42), ln, .1, cell, bend=(math.sin(a) * .06, 0, .22), face=(0, -.4, 1), thick=.1)

def swordsman(f):
    f.kraben(); f.cord(); f.hair("Hair_SimpleParted", fit=1.02); z = f.at["Head"].z
    f.lathe("Head", (0, .012, z + .145), [(.099, -.012), (.108, -.01), (.112, 0), (.108, .01), (.099, .012)], "accent", 24, Matrix.Rotation(math.radians(-8), 4, "X"))
    for s, n in ((1, "bandl"), (-1, "bandr")): f.strip(n, "Head", [(s * .015, .125, z + .15), (s * .035, .16, z + .07), (s * .05, .17, z - .03), (s * .06, .17, z - .13)], .035, "a", side=(1, 0, 0), cross=2)
    f.cuff(.3, .335, "accent", .012); f.cuff(.312, .323, "gold", .016); f.cuff(.6, .68, "a", .008); f.beads(.13, .011, 24, ("trim", "gold"), pendant="gold"); f.ring(.13, .155, "gold", .008)
def archer(f):
    f.kraben(bag=.03); f.cord(False); f.top(1.2, 1.405, "a"); f.baldric("b", .13, .017); f.hair("Hair_Buns"); f.ring(.13, .155, "gold", .008); f.cuff(.27, .295); f.cuff(.5, .62, "wood", .008); f.cuff(.505, .515, "gold", .011); f.cuff(.6, .61, "gold", .011)
    z = f.at["Head"].z; f.leaf("Head", (-.09, .02, z + .17), (-.25, .5, 1), .26, .045, "feather", bend=(-.03, .1, 0), face=(-1, 0, 0), thick=.12); f.leaf("Head", (-.092, .03, z + .16), (-.3, .8, .8), .2, .04, "feather2", bend=(-.03, .08, 0), face=(-1, 0, 0), thick=.12)
    for k in range(5): a = k / 5 * math.tau; f.leaf("Head", (.092, .0, z + .15), (.25, math.sin(a), math.cos(a)), .045, .032, "white", face=(1, 0, 0), n=4)
    f.ball("Head", (.1, .0, z + .15), .011, "gold", 8); tilt = Matrix.Rotation(math.radians(28), 4, "Y"); at = Vector((.02, .17, 1.1 * f.S))
    f.lathe("spine_03", at, [(.001, 0), (.045, 0), (.05, .05), (.052, .4), (.06, .41), (.06, .44), (.05, .44)], "wood", 14, tilt); f.lathe("spine_03", at, [(.054, .33), (.058, .34), (.054, .36)], "gold", 14, tilt)
    for k in range(5): p = at + tilt @ Vector((math.cos(k * 1.3) * .025, math.sin(k * 1.3) * .025, .4)); d = tilt @ Vector((0, 0, 1)); f.leaf("spine_03", p, d, .17, .035, "white", face=(math.cos(k), math.sin(k), 0), thick=.3, n=4)
def musketeer(f):
    f.slim(.88); f.kraben(cell="b", bag=.03); f.cord(False); f.top(1.0, 1.52, "a", .014, .66, 12); f.cuff(.63, .665, "gold", .018); f.baldric("wood", .055, .028); f.baldric("wood", .055, .028, -1); f.ring(1.49, 1.515, "gold", .018)
    f.hair("Hair_Buzzed", fit=1.01); f.ring(.13, .155, "gold", .008); z = f.at["Head"].z + .16; y = .012; t = Matrix.Rotation(math.radians(-6), 4, "X")
    f.lathe("Head", (0, y, z), [(.1, .0), (.2, -.022), (.215, -.018), (.2, -.008), (.112, .012), (.106, .06), (.09, .11), (.06, .15), (.03, .17), (.012, .19), (.014, .2), (.001, .23)], "accent", 28, t); f.lathe("Head", (0, y, z), [(.109, .012), (.116, .02), (.112, .035)], "gold", 28, t); f.lathe("Head", (0, y, z), [(.2, -.026), (.219, -.018), (.2, -.005)], "gold", 28, t)
    for k in range(6): u = k / 5; hit = f.bvh.ray_cast(Vector((.11 - .22 * u, -1, (1.42 - .3 * u) * f.S)), Vector((0, 1, 0)))[0]; f.lathe("spine_02" if u > .4 else "spine_03", hit + Vector((0, -.045, -.03)), [(.001, 0), (.013, 0), (.014, .05), (.008, .058), (.001, .06)], "bone", 8)
def shaman(f):
    f.slim(.8); f.kraben(bag=.038); f.cord(); f.baldric("b", .15, .02, 1); f.hair("Hair_Beard", fit=1.05); z = f.at["Head"].z
    f.lathe("Head", (0, .014, z + .13), [(.098, -.01), (.118, .0), (.124, .018), (.116, .034), (.122, .05), (.112, .072), (.116, .084), (.09, .108), (.05, .124), (.001, .13)], "white", 24, Matrix.Rotation(math.radians(-6), 4, "X"))
    f.leaf("Head", (0, -.105, z + .15), (0, -.1, 1), .1, .04, "gold", n=5); f.ball("Head", (0, -.115, z + .165), .014, "accent", 8)
    f.beads(.2, .017, 28, ("bone", "bone", "bone", "accent"), pendant="bone"); f.beads(.1, .012, 26, ("trim", "accent")); f.cuff(.3, .325, "white", .01); f.cuff(.64, .67, "accent", .01); f.ring(.13, .155, "bone", .01)
    f.strip("shawl", "spine_03", [(.13, .15, 1.42 * f.S), (.13, .19, 1.28 * f.S), (.13, .2, 1.14 * f.S), (.13, .2, 1.0 * f.S)], .14, "b")
def immortal(f):
    """A sword immortal: pale silk over navy worked in silver, bracers and tall boots, a crowned ponytail, and the greatsword that carries him."""
    S = f.S; z = f.at["Head"].z
    for o in (f.body, f.gear[0]):  # a younger face: the jaw drawn in
        for c in (v.co for v in o.data.vertices):
            if abs(c.x) < .12 and c.z > z - .06: k = math.exp(-((c.z - z - .015) / .045) ** 2) * min(1, max(0, (.06 - c.y) / .08)); c.x *= 1 - .12 * k
    f.slim(.84); f.hide = (-1, 1.545); f.sleeve = .64
    # Body: a crossed robe with navy lapels, and a broad worked belt.
    f.top(1.04, 1.55, "a", .014, .3, 5)
    def lapel(side, cell, width, off, shift):
        """A crossing collar edge: a ribbon laid on the chest, from beside the neck to the other hip."""
        v, uv, w = [], [], []; a, b = Vector((side * (.09 + shift), 0, 1.57)), Vector((-side * (.075 - shift), 0, 1.07)); d = (b - a).normalized(); n = Vector((d.z, 0, -d.x)) * side
        for k in range(15):
            c = a.lerp(b, k / 14); c.x += side * .028 * math.sin(math.pi * k / 14)
            for i in range(4):
                q = c + n * width * (i / 3 - .5); hit = f.bvh.ray_cast(Vector((q.x, -1, min(q.z, 1.5) * S)), Vector((0, 1, 0)))[0]; v.append((q.x, (hit.y if hit else -.02) - off - (.012 if 0 < i < 3 else 0), q.z * S)); uv.append((k / 14, .3 + .14 * i / 3))
                h = min(1, max(0, (q.z - 1.14) / .16)); w.append({"spine_03": h, "spine_02": 1 - h})
        f.mesh("lapel", v, [(k * 4 + i, k * 4 + i + 1, k * 4 + 5 + i, k * 4 + 4 + i) for k in range(14) for i in range(3)], uv, w, cell)
    for s, o in ((-1, .026), (1, .036)): lapel(s, "white", .05, o, -.03); lapel(s, "b", .07, o + .004, .018)
    f.lathe("neck_01", (0, .035, 1.52 * S), [(.104, -.02), (.086, .062), (.08, .064), (.078, .02)], "white", 18)
    f.ring(.985, 1.1, "b", .032)
    for h in (.985, 1.088): f.ring(h, h + .014, "gold", .038)
    y = front(f, 1.04) - .04; flat = Matrix.Rotation(math.radians(90), 4, "X"); f.lathe("pelvis", (0, y, 1.045 * S), [(.05, 0), (.052, .008), (.036, .016), (.034, .012)], "gold", 14, flat); f.lathe("pelvis", (0, y, 1.045 * S), [(.034, .01), (.026, .02), (.001, .025)], "bone", 10, flat)
    for s in (1, -1):
        for ln, up in ((.1, .35), (.085, -.35)): f.leaf("pelvis", (s * .04, y + .004, 1.045 * S), (s, .3, up), ln, .034, bend=(0, .02, 0), n=4)
    for a in (.75, 1.25, 1.75, -.75, -1.25, -1.75):  # plates along the belt
        hit = f.bvh.ray_cast(Vector((math.sin(a), .02 - math.cos(a), 1.045 * S)), Vector((-math.sin(a), math.cos(a), 0)))[0]; out = Vector((math.sin(a), -math.cos(a), 0)); f.leaf("pelvis", hit + out * .036 - Vector((0, 0, .042)), (0, 0, 1), .084, .042, "gold", face=out, thick=.3, n=4); f.ball("pelvis", hit + out * .045, .009, "bone", 8)
    drop = f.chain("jade", "pelvis", [(.135, y + .03, .99 * S), (.15, y - .012, .88 * S), (.155, y - .02, .74 * S)])
    def hung(name, at, prof, cell, n=10): v, uv, w = [], [], []; [(v.append(Vector(at(d)) + Vector((math.sin(q / n * math.tau) * r, math.cos(q / n * math.tau) * r, 0))), uv.append((q / n, d)), w.append(drop(d))) for d, r in prof for q in range(n)]; f.mesh(name, v, [(k * n + q, k * n + (q + 1) % n, k * n + n + (q + 1) % n, k * n + n + q) for k in range(len(prof) - 1) for q in range(n)], uv, w, cell)
    line = lambda d: (.135 + .02 * d, y + .03 - .06 * min(1, d * 2), (.99 - .25 * d) * S)
    hung("cord", line, [(0, .004), (.3, .004), (.95, .004)], "accent", 5); hung("jade", line, [(.3, .001), (.32, .018), (.38, .024), (.44, .018), (.46, .001)], "bone", 10); hung("tassel", line, [(.5, .002), (.52, .014), (.58, .012), (.62, .017), (1, .024), (1.001, .001)], "feather", 10)
    # Arms: a worked band, a puffed sleeve, a bracer.
    def puff(c): t = min(1, max(0, (abs(c.x) - .33) / .17)); a = math.atan2(c.z - 1.456, c.y - .07); return .014 + .034 * math.sin(math.pi * t ** 1.6) * (1 + .3 * math.sin(a * 7 + t * 6))
    for s, q in ((1, "l"), (-1, "r")):
        f.cut([((s * .5, 0, 0), (s, 0, 0)), ((s * .33, 0, 0), (-s, 0, 0))], "a", puff, lambda c: (.5 + (c.z - 1.4) * 1.5, .75 - (abs(c.x) - .33) * 2.4), smooth=4, where=lambda c, s=s: c.x * s > .2)
        for i, (at, ln, wide) in enumerate(((.105, .175, .2), (.165, .16, .185), (.225, .14, .165))):
            bone = f"clavicle_{q}" if i == 0 else f"upperarm_{q}"; spot = Vector((s * at, .05, 1.555 - .022 * i)); along = (s, .02, -.14 - .16 * i); bend = (0, 0, -.035)
            f.leaf(bone, spot - Vector((s * .004, 0, .006)), along, ln + .016, wide + .018, "gold", bend=bend, face=(0, 0, 1), thick=.12, n=6); f.leaf(bone, spot, along, ln, wide, "b", bend=bend, face=(0, 0, 1), thick=.24, n=6)
        for turn, ln in ((0, .16), (.8, .12), (-.8, .12)): f.leaf(f"lowerarm_{q}", (s * .492, .068 + math.sin(turn) * .044, 1.456 + math.cos(turn) * .05), (s, math.sin(turn) * .1, -.06), ln, .036, "gold", face=(0, math.sin(turn), math.cos(turn)), thick=.4, n=6)
        f.ball(f"lowerarm_{q}", (s * .53, .068, 1.511), .012, "bone", 10)
    f.cuff(.25, .34, "b", .028); f.cuff(.25, .258, "gold", .032); f.cuff(.332, .342, "gold", .032); f.cuff(.485, .665, "b", .013); f.cuff(.482, .496, "gold", .019); f.cuff(.655, .668, "gold", .017); f.cuff(.6, .606, "gold", .016); f.cuff(.668, .69, "white", .012)
    # Legs: loose trousers bloused over the boots.
    for s, q in ((1, "l"), (-1, "r")):
        hip, knee, foot = (f.at[f"{b}_{q}"] for b in ("thigh", "calf", "foot")); v, uv, w = [], [], []
        for k in range(11):
            t = k / 10; c = hip.lerp(knee, t / .8) if t < .8 else knee.lerp(foot, (t - .8) * .9); r = (.1 + .022 * math.sin(math.pi * min(1, t * 1.05)) if t < .95 else .07); low = min(1, max(0, (t - .68) / .22))
            for i in range(14): a = i / 14 * math.tau; rr = r * (1 + .06 * math.sin(a * 5 + t * 7)); v.append(c + Vector((math.sin(a) * rr, math.cos(a) * rr, 0))); uv.append((.5, .5)); w.append({f"thigh_{q}": 1 - low, f"calf_{q}": low})
        f.mesh("trouser", v, [(k * 14 + i, k * 14 + (i + 1) % 14, k * 14 + 14 + (i + 1) % 14, k * 14 + 14 + i) for k in range(10) for i in range(14)], uv, w, "white")
        knee_at = f.at[f"calf_{q}"]; f.leaf(f"calf_{q}", (knee_at.x, knee_at.y - .075, .33), (0, -.06, 1), .17, .1, "gold", face=(0, -1, 0), thick=.25, n=5); f.leaf(f"calf_{q}", (knee_at.x, knee_at.y - .083, .35), (0, -.06, 1), .13, .07, "b", face=(0, -1, 0), thick=.3, n=5)
    f.cut([((0, 0, .47), (0, 0, 1))], "b", lambda c: .016 + .012 * max(0, (c.z - .3) / .17) + (.004 if c.z < .04 else 0), lambda c: (math.atan2(c.x - math.copysign(.114, c.x), .05 - c.y) / math.tau + .5, .2 + c.z * 1.4), detail=0, smooth=3)
    for h, o in ((.455, .034), (.3, .024), (.2, .022), (.12, .02)): f.ring(h, h + (.016 if h > .4 else .009), "gold", o, smooth=1)
    # A navy under-coat and a pale coat over it, both open ahead.
    def drape(top, low, r0, flare, span, cell, rows, n):
        """Cloth hung from the belt; `span(t)` is the arc it covers there, 0 being straight behind."""
        v, uv, w = [], [], []
        for k in range(rows + 1):
            t = k / rows; h = (top + (low - top) * t) * S; start, end = span(t)
            for i in range(n + 1):
                a = start + (end - start) * i / n; r = r0 + flare * t ** .8 + (.024 * math.sin(a * 9) + .007 * math.sin(a * 23 + t * 3)) * t; x = math.sin(a) * r; v.append((x, .02 + math.cos(a) * r * .84, h - .03 * t * math.cos(a))); uv.append((i / n, 1 - t))
                l = min(1, max(0, x / .22 + .5)); hip = max(0, 1 - t * 4); c = min(1, max(0, (.56 - h / S) / .12)); w.append({"pelvis": hip, **{f"{b}_{q}": (1 - hip) * k1 * k2 for q, k1 in (("l", l), ("r", 1 - l)) for b, k2 in (("thigh", 1 - c), ("calf", c))}})
        m = n + 1; f.mesh("drape", v, [(k * m + i, k * m + i + 1, k * m + m + i + 1, k * m + m + i) for k in range(rows) for i in range(n)], uv, w, cell)
    open_at = lambda gap: lambda t: (-(math.tau - gap - .55 * t) / 2, (math.tau - gap - .55 * t) / 2)
    drape(1.02, .42, .172, .1, open_at(.6), "accent", 7, 34); drape(1.03, .33, .186, .17, open_at(1.25), "a", 12, 60)
    drape(1.03, .335, .192, .17, lambda t: (-.36 - .05 * t, .36 + .05 * t), "feather2", 12, 12)  # the embroidered panel behind
    for s in (1, -1):  # silver down both front edges, and two short worked skirts over each hip
        drape(1.03, .332, .189, .172, lambda t, s=s: sorted((s * open_at(1.25)(t)[1], s * (open_at(1.25)(t)[1] - .07))), "gold", 12, 1)
        for mid, low in ((1.95, .74), (1.35, .8)): drape(1.035, low - .008, .2, .085, lambda t, s=s, mid=mid: sorted((s * (mid - .33 + .1 * t), s * (mid + .33 - .1 * t))), "gold", 4, 6); drape(1.036, low, .204, .084, lambda t, s=s, mid=mid: sorted((s * (mid - .3 + .1 * t), s * (mid + .3 - .1 * t))), "b", 4, 6)
    y = front(f, 1.03) - .045; f.strip("front", "pelvis", [(0, y - .02 * math.sin(math.pi * k / 4), h * S) for k, h in enumerate((1.0, .86, .72, .58, .44))], .1, "b")
    for s, q in ((1, "sashl"), (-1, "sashr")): f.strip(q, "spine_03", [(s * .13, .15, 1.45 * S), (s * .2, .26, 1.2 * S), (s * .26, .34, .92 * S), (s * .32, .4, .62 * S)], .085, "feather", spread=1.35, cross=3)
    # Hair: swept up into a silver crown, a long ponytail, two locks framing the face.
    root = (0, .075, z + .215); f.ball("Head", (0, .045, z + .19), .062, "hair", 12)
    f.tube("mane", "Head", [root, (0, .165, z + .2), (0, .22, z + .06), (0, .225, z - .14), (0, .2, z - .42)], .05, .02, "hair", .02)
    for s in (1, -1):
        f.tube(f"mane{'l' if s > 0 else 'r'}", "Head", [root, (s * .028, .155, z + .19), (s * .04, .195, z + .04), (s * .045, .2, z - .26)], .042, .014, "hair", .014)
        for x, y, ln, wide in ((.066, -.082, .27, .026), (.084, -.05, .34, .03)): f.leaf("Head", (s * x * .75, y, z + .195), (s * .16, -.1, -1), ln, wide, "hair", bend=(s * .012, .035, 0), face=(s * .5, -1, 0), thick=.45)
    for s in (1, -1): f.tube(f"mane{'c' if s > 0 else 'd'}", "Head", [root, (s * .05, .13, z + .17), (s * .075, .165, z + .02), (s * .07, .17, z - .12)], .02, .005, "hair", .006)
    f.lathe("Head", (0, .045, z + .225), [(.05, 0), (.056, .008), (.05, .02), (.045, .045), (.05, .052)], "gold", 14)
    for a, ln in ((0, .1), (.75, .07), (-.75, .07), (1.5, .05), (-1.5, .05)): f.leaf("Head", (math.sin(a) * .05, .045 - math.cos(a) * .05, z + .228), (math.sin(a) * .3, -math.cos(a) * .2, 1), ln, .04, face=(math.sin(a), -math.cos(a), 0), n=4)
    for s in (1, -1):  # wings of the crown
        for up, ln in ((.5, .1), (.05, .075)): f.leaf("Head", (s * .045, .045, z + .245), (s, .15, up), ln, .024, bend=(0, .01, .02), face=(0, -1, 0), thick=.35, n=5)
    f.leaf("Head", (0, -.02, z + .235), (0, -.12, 1), .045, .022, "bone", face=(0, -1, 0), thick=.5, n=4)
    flying_sword((0, .4, 1.25))
def flying_sword(at):
    """The blade an immortal rides: a node of its own, tip ahead, flat side up, 1.6 m. `render/costumes.ts` moves it."""
    def mat(name, colour, rough, metal, light=0):
        m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; c = (*(((colour >> k & 255) / 255) ** 2.2 for k in (16, 8, 0)), 1)
        b.inputs["Base Color"].default_value = c; b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal; b.inputs["Emission Color"].default_value = c; b.inputs["Emission Strength"].default_value = light; return m
    v, faces, which = [], [], []
    def loft(rings, slot):
        n = len(rings[0]); o = len(v); [v.extend(r) for r in rings]
        for k in range(len(rings) - 1): faces.extend((o + k * n + i, o + k * n + (i + 1) % n, o + k * n + n + (i + 1) % n, o + k * n + n + i) for i in range(n))
        faces.append(tuple(range(o + n - 1, o - 1, -1))); faces.append(tuple(range(o + n * (len(rings) - 1), o + n * len(rings)))); which.extend([slot] * (n * (len(rings) - 1) + 2))
    tube = lambda prof, slot, n=8, flat=1: loft([[(math.cos(i / n * math.tau) * r, y, math.sin(i / n * math.tau) * r * flat) for i in range(n)] for y, r in prof], slot)
    blade = [(.42, .088, .02), (.3, .1, .019), (-.5, .092, .016), (-.6, .094, .014), (-.8, .001, .0005)]
    loft([[(-w, y, 0), (-w * .45, y, h), (w * .45, y, h), (w, y, 0), (w * .45, y, -h), (-w * .45, y, -h)] for y, w, h in blade], 0)
    for s in (1, -1): loft([[(s * w * .84, y, h * .42), (s * (w + .007), y, 0), (s * w * .84, y, -h * .42)][::s] for y, w, h in blade], 2)  # both edges burn
    for up in (1, -1):  # a worked fuller: a silver field, with a chain of light down it
        loft([[(-w * .3, y, up * h), (-w * .26, y, up * (h + .003)), (w * .26, y, up * (h + .003)), (w * .3, y, up * h)][::up] for y, w, h in blade[:-1]], 1)
        for k in range(9): y = .31 - k * .1; loft([[(-r, y + d, up * .021), (0, y + d, up * .0245), (r, y + d, up * .021)][::up] for d, r in ((.042, .0008), (0, .014), (-.042, .0008))], 2)
    tube([(.4, .04), (.42, .052), (.46, .046), (.485, .026)], 1, flat=.75); tube([(.48, .018), (.52, .021), (.6, .017), (.7, .021), (.73, .018)], 3); tube([(.725, .026), (.74, .036), (.775, .03), (.81, .001)], 1, 6)
    for k in (.52, .57, .62, .67): tube([(k - .005, .0215), (k, .025), (k + .005, .0215)], 1)
    for up in (1, -1): loft([[(math.cos(i / 6 * math.tau) * r, .44 + math.sin(i / 6 * math.tau) * r * 1.4, up * h) for i in range(6)][::up] for r, h in ((.02, .034), (.012, .044))], 2)
    for s in (1, -1):  # the guard: three silver feathers a side, swept toward the point
        for ln, bend, wide in ((.2, .13, .045), (.15, .02, .036), (.1, -.07, .026)):
            loft([[(s * (.025 + ln * t) + math.cos(a) * .001, .435 - bend * t * t + math.sin(a) * r, math.cos(a) * r * .5) for a in (i / 6 * math.tau for i in range(6))] for t, r in ((k / 5, max(.0008, wide * max(0, math.sin(math.pi * (.2 + .8 * k / 5))) ** .8)) for k in range(6))], 1)
    me = bpy.data.meshes.new("flying-sword"); me.from_pydata(v, [], faces); o = bpy.data.objects.new("flying-sword", me); bpy.context.scene.collection.objects.link(o); o.location = at
    for m in (mat("steel", 0xc4d8ea, .22, .8, .08), mat("silver", 0xa9b9cc, .28, .9), mat("spirit", 0x2a9cff, .4, 0, 5), mat("grip", 0x22406e, .45, .5)): me.materials.append(m)
    for p, slot in zip(me.polygons, which): p.material_index = slot
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
def vanara(f):
    z = f.at["Head"].z
    def snout(c, o):
        if o is f.brows: return c + Vector((0, -.006, .004))
        d = Vector((c.x / 1.15, c.y + .1, (c.z - z - .045) * 1.1)).length; k = math.exp(-(d / .05) ** 2) if c.z > z - .045 else 0
        c.y -= .085 * k; c.x *= 1 + .45 * k; c.z -= .006 * k; return c
    f.reshape(snout); f.kraben(bag=.03); f.cord(); f.cuff(.3, .335); f.cuff(.62, .68); f.ring(.12, .17, "gold", .01); f.beads(.12, .013, 24, ("gold",), pendant="accent")
    for s in (1, -1):
        for r, c, d in ((.052, "bone", 0), (.036, "accent", .006)): f.lathe("Head", (s * (.09 + d), .022 - d, z + .1), [(.001, -.008), (r * .8, -.007), (r, 0), (r * .8, .007), (.001, .004)], c, 14, Matrix.Rotation(math.radians(90 * s - 20 * s), 4, "Y") @ Matrix.Rotation(math.radians(20), 4, "X"))
    f.chada(.42, .98); f.hair("Hair_Buzzed", fit=1.0); f.tube("tail", "pelvis", [(0, .13, 1.0), (0, .3, .84), (0, .5, .8), (0, .66, .92), (0, .7, 1.12), (0, .6, 1.27), (0, .5, 1.24)], .03, .022, "hair", .022)
def kinnari(f):
    f.kraben(.6, .022); f.cord(); f.top(1.19, 1.405, "b"); f.chada(.95); f.hair("Hair_Long"); f.cuff(.25, .285); f.cuff(.3, .31); f.cuff(.56, .63); f.ring(.1, .16, "gold", .01); f.ring(.36, .385, "gold", .009); f.beads(.09, .012, 26, ("gold",), pendant="accent"); f.beads(.03, .011, 22, ("accent", "gold")); feathers(f)
def yaksha(f):
    z = f.at["Head"].z
    def face(c, o):
        if o is f.eyes: m = Vector((math.copysign(.032, c.x), -.06, z + .1)); return m + (c - m) * 1.22 + Vector((0, -.004, 0))
        d = Vector((c.x, c.y + .1, c.z - z - .04)).length; k = math.exp(-(d / .045) ** 2) if c.z > z - .06 and o is f.body else 0; c.x *= 1 + .28 * k; c.y -= .012 * k; return c
    f.reshape(face); f.kraben(bag=.038); f.cord(); f.top(1.2, 1.5, "b", .016, .27, 8); f.ring(1.19, 1.215, "gold", .024); f.cuff(.262, .285, "gold", .024); f.cuff(.36, .4); f.cuff(.58, .69); f.ring(.1, .2, "gold", .012); f.ring(.28, .3, "gold", .01); f.chada(1.2, 1.05); f.beads(.14, .016, 26, ("gold", "accent"), pendant="accent")
    for s in (1, -1):
        f.leaf("Head", (s * .027, -.112, z + .03), (s * .25, -.25, 1), .042, .014, "bone", bend=(s * .006, .004, 0), thick=1, n=5)
        for k in range(3): f.leaf(f"clavicle_{'l' if s > 0 else 'r'}", (s * (.17 + .035 * k), .05 - .03 * k, 1.51 - .012 * k), (s * (.8 + .3 * k), .1, 1), .2 - .035 * k, .07, bend=(-s * .02, 0, .09), face=(0, -1, .2), thick=.3)

# ---- the people of the camp ----
def front(f, z): return f.bvh.ray_cast(Vector((0, -1, max(z, 1.03) * f.S)), Vector((0, 1, 0)))[0].y
def headband(f, cell="accent"): z = f.at["Head"].z; f.lathe("Head", (0, .012, z + .145), [(.099, -.012), (.108, -.01), (.112, 0), (.108, .01), (.099, .012)], cell, 24, Matrix.Rotation(math.radians(-8), 4, "X"))
def smith(f):
    f.kraben(cell="b", bag=.036); f.ring(1.005, 1.055, "wood", .022); f.hair("Hair_Beard", fit=1.06); f.hair("Hair_Buzzed", fit=1.01); headband(f)
    f.strip("apron", "spine_02", [(0, front(f, h) - .035 - .03 * (h < 1), h * f.S) for h in (1.3, 1.12, .95, .78, .62)], .3, "wood", spread=1.15)
    f.baldric("wood", .035, .02); f.baldric("wood", .035, .02, -1); f.cuff(.52, .68, "wood", .012); f.cuff(.535, .545, "iron", .016); f.cuff(.655, .665, "iron", .016); f.ring(.13, .155, "iron", .008)
def healer(f):
    f.kraben(.3, .022); f.cord(False); f.top(1.19, 1.405, "a"); f.baldric("b", .15, .018); f.hair("Hair_Buns"); f.cuff(.6, .625); f.cuff(.635, .645); f.beads(.1, .012, 26, ("gold", "white"), pendant="gold"); z = f.at["Head"].z
    f.strip("sabai", "spine_03", [(.12, .13, 1.42 * f.S), (.13, .17, 1.26 * f.S), (.13, .18, 1.08 * f.S), (.13, .19, .9 * f.S)], .13, "b")
    for s in (1, -1):
        for k in range(6): a = k / 6 * math.tau; f.leaf("Head", (s * .092, 0, z + .15), (s * .3, math.sin(a), math.cos(a)), .055, .036, "accent", face=(s, 0, 0), n=4)
        f.ball("Head", (s * .1, 0, z + .15), .012, "gold", 8)
def gambler(f):
    f.slim(.86); f.kraben(bag=.042); f.cord(); f.top(1.02, 1.5, "b", .014, .3, 8); f.ring(1.47, 1.495, "gold", .02); f.hair("Hair_Buzzed", fit=1.0); z = f.at["Head"].z
    for s in (1, -1): f.ball("Head", (s * .098, .02, z + .17), .034, "hair"); f.leaf("Head", (s * .12, .02, z + .17), (s * .8, .2, -.7), .12, .04, "hair", bend=(0, 0, -.05), face=(0, -1, 0), thick=.7); f.ring(.13, .155, "gold", .008)
    f.beads(.16, .015, 26, ("gold", "accent"), pendant="gold"); f.beads(.05, .012, 24, ("bone",)); f.cuff(.6, .68)
def huntress(f):
    f.kraben(cell="b", bag=.028); f.cord(False); f.top(1.06, 1.405, "a"); f.baldric("wood", .05, .022); f.hair("Hair_Long"); headband(f, "wood"); f.cuff(.5, .66, "wood", .01); f.cuff(.27, .295, "bone", .009); f.ring(.13, .3, "wood", .01); z = f.at["Head"].z
    for k in range(3): f.leaf("Head", (-.1, .02 + .02 * k, z + .15), (-.3 - .15 * k, .5, 1), .24 - .04 * k, .042, "feather2" if k % 2 else "feather", bend=(-.03, .1, 0), face=(-1, 0, 0), thick=.12)
    f.strip("cloak", "spine_03", [(0, .14, 1.43 * f.S), (0, .2, 1.2 * f.S), (0, .23, .95 * f.S), (0, .25, .7 * f.S)], .3, "b", spread=1.5)
def hermit(f):
    f.slim(.78); f.kraben(.32, .04, "b"); f.ring(1.0, 1.05, "wood", .024); f.baldric("b", .17, .022); f.hair("Hair_Beard", fit=1.16); z = f.at["Head"].z + .125
    f.lathe("Head", (0, .014, z), [(.1, -.015), (.116, 0), (.12, .02), (.104, .05), (.112, .068), (.094, .11), (.1, .126), (.078, .17), (.083, .185), (.055, .235), (.058, .248), (.03, .3), (.001, .33)], "b", 24)
    for h, r in ((.02, .122), (.068, .114), (.126, .102)): f.lathe("Head", (0, .014, z), [(r - .004, h - .006), (r + .005, h), (r - .004, h + .006)], "gold", 24)
    f.strip("beard", "Head", [(0, -.1, z - .15), (0, -.125, z - .25), (0, -.13, z - .36)], .075, "hair", spread=.4, cross=3); f.beads(.22, .02, 24, ("wood", "wood", "accent"), pendant="bone"); f.beads(.1, .014, 24, ("wood",)); f.cuff(.62, .66, "wood", .012)
FOLK = {
    "smith": ("Male", smith, dict(a=(0x3a2a20, 0x8a6a40, 0x1c1410), b=(0x4a3a30, 0x9a7a4a, 0x241a14), accent=0x9c2a1c, hair=0x2a2320), dict(tint=0xa8744e)),
    "healer": ("Female", healer, dict(a=(0x7a1f4a, GOLD, 0x3a0f28), b=(0xe8a0b8, GOLD, 0x9c3a62), accent=0xd01c3a, hair=0x120d0b), dict(tint=0xe6bd98)),
    "gambler": ("Male", gambler, dict(a=(0x5a2a7a, GOLD, 0x2a1240), b=(0xd08a1c, 0xfff0b0, 0x8e2a1c), accent=0x1f9c8a, hair=0x120d0b), dict(tint=0xd8a880)),
    "huntress": ("Female", huntress, dict(a=(0x3a4a2a, 0xb09a5a, 0x1c2814), b=(0x5a4426, 0xb09a5a, 0x2c2010), accent=0x8a5a2a, hair=0x2a160c), dict(tint=0xb98560)),
    "hermit": ("Male", hermit, dict(a=(0xc8742a, 0x2a160a, 0x8a4414), b=(0xc8742a, 0x2a160a, 0x8a4414), accent=0xb01e1e, hair=0xe6e2da), dict(tint=0xb08058)),
}

LOOKS = {
    "swordsman": ("Male", swordsman, dict(a=(0x8e1420, GOLD, 0x5a0c18), b=(0x6d0f1c, GOLD, 0x1d2a4a), accent=0xb01e1e, hair=0x120d0b), dict(tint=0xc99a78)),
    "archer": ("Female", archer, dict(a=(0x5a3d1c, GOLD, 0x2c4420), b=(0x3f6a35, GOLD, 0x24401f), accent=0x49702c, hair=0x17100c), dict(tint=0xe0b792)),
    "musketeer": ("Male", musketeer, dict(a=(0x1c2f5e, GOLD, 0x7a1420), b=(0x9a7a3c, 0xf0dca0, 0x4a2c18), accent=0x16264a, hair=0x120d0b), dict(tint=0xd2a27e)),
    "shaman": ("Male", shaman, dict(a=(0x2f1a48, 0x9a7ad0, 0x160c26), b=(0xd9d0b8, 0x8a2a2a, 0x3a1c50), accent=0x2f9c62, hair=0xb9b4aa), dict(tint=0xa97c5e)),
    "immortal": ("Male", immortal, dict(a=(0xd9e3f0, 0xb9c8da, 0x30466e), b=(0x1c2a4c, 0x8fa3c0, 0x101a34), accent=0x16213f, metal=0xb4c2d4, white=0xdfe8f2, bone=0x35b8ff, feather=(0x4f7fc0, 0xe2ecf6), hair=0x0d0c10), dict(tint=0xffffff, fair=0xf3d6c2)),
    "vanara": ("Male", vanara, dict(a=(0x12606e, GOLD, 0x0a3440), b=(0x8e1b2a, GOLD, 0x0a3440), accent=0xc05a5a, hair=0xd8d2c6, eye=0xffc060), dict(tint=0xf2ece0, grey=True, rough=.8)),
    "kinnari": ("Female", kinnari, dict(a=(0xb8801e, 0xffe39a, 0x8e1c34), b=(0x9c1c3e, GOLD, 0x5e0f28), accent=0xc02a4a, hair=0x140d10), dict(tint=0xf4cfa6)),
    "yaksha": ("Male", yaksha, dict(a=(0x7a1420, GOLD, 0x14304a), b=(0x14304a, GOLD, 0x7a1420), accent=0xb8202a, hair=0x0c0a08, eye=0xff8a60), dict(tint=0x3f9a62, grey=True)),
}
for look, (sex, dress, paint, skin) in {**LOOKS, **FOLK}.items():
    if ONLY and look not in ONLY: continue
    f = Figure.recut("swordsman") if look == "immortal" else Figure(sex); dress(f); f.finish(look, paint, skin)
