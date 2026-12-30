"""Bake the CC0 Quaternius clips onto one body's own rest pose.

uv run --no-project --with numpy python -I tools/retarget.py <body.gltf> <out.glb> <library.glb>...
Each bone keeps the world-space turn the source made from its rest pose, so a body with a different
neck or shoulder line keeps its posture; only the pelvis carries translation, scaled to leg length.
"""
import json, struct, sys
from pathlib import Path
import numpy as np

CLIPS = """Idle_Loop Walk_Loop Jog_Fwd_Loop Roll Death01 Hit_Chest PickUp_Table Spell_Simple_Shoot
Spell_Simple_Idle_Loop Sword_Idle Sword_Attack Sword_Regular_A Sword_Regular_B Sword_Regular_C
Sword_Heavy_Combo Idle_Talking_Loop Idle_FoldArms_Loop Sitting_Idle_Loop Rifle_Idle Rifle_Shoot Punch_Jab Punch_Cross Melee_Hook Zombie_Scratch""".split()
FPS = 30
DTYPE = {5126: "<f4", 5123: "<u2", 5122: "<i2", 5121: "u1", 5120: "i1"}
SIZE = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}

def load(path):
    data = Path(path).read_bytes()
    if data[:4] == b"glTF":
        n = struct.unpack("<I", data[12:16])[0]
        return json.loads(data[20:20 + n]), data[28 + n:]
    return json.loads(data), b""

def read(g, blob, index):
    a = g["accessors"][index]; v = g["bufferViews"][a["bufferView"]]
    kind = np.dtype(DTYPE[a["componentType"]]); n = SIZE[a["type"]]
    start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = v.get("byteStride", kind.itemsize * n)
    raw = np.stack([np.frombuffer(blob, kind, n, start + i * stride) for i in range(a["count"])]).astype(float)
    return raw / np.iinfo(kind).max if a.get("normalized") else raw

def mul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a, float), -1, 0); bx, by, bz, bw = np.moveaxis(np.asarray(b, float), -1, 0)
    return np.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], -1)
def inv(q): return np.asarray(q, float) * [-1, -1, -1, 1]
def turn(q, v): return mul(mul(q, np.append(v, 0.0)), inv(q))[..., :3]
def slerp(a, b, t):
    d = float(np.dot(a, b)); b = b if d >= 0 else -b; d = min(1.0, abs(d))
    if d > 0.9995: r = a + (b - a) * t
    else:
        w = np.arccos(d); r = (np.sin((1-t)*w) * a + np.sin(t*w) * b) / np.sin(w)
    return r / np.linalg.norm(r)
def axis(x, y, z, degrees):
    r = np.radians(degrees) / 2; return np.array([x*np.sin(r), y*np.sin(r), z*np.sin(r), np.cos(r)])
def between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    q = np.append(np.cross(a, b), 1 + np.dot(a, b)); return q / np.linalg.norm(q)

class Rig:
    def __init__(self, g):
        nodes = g["nodes"]; parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        joints = g["skins"][0]["joints"]
        name = lambda i: nodes[i]["name"]
        self.parent = {name(j): name(parent[j]) if parent.get(j) in joints else None for j in joints}
        self.t = {name(j): np.array(nodes[j].get("translation", [0, 0, 0]), float) for j in joints}
        self.r = {name(j): np.array(nodes[j].get("rotation", [0, 0, 0, 1]), float) for j in joints}
        self.order = []
        def walk(p):
            for n, q in self.parent.items():
                if q == p: self.order.append(n); walk(n)
        walk(None)
        self.w = self.world(self.r)
        self.leg = sum(np.linalg.norm(self.t[b]) for b in ("calf_l", "foot_l"))
    def world(self, local):
        out = {}
        for n in self.order: out[n] = local[n] if self.parent[n] is None else mul(out[self.parent[n]], local[n])
        return out
    def local(self, world):
        return {n: world[n] if self.parent[n] is None else mul(inv(world[self.parent[n]]), world[n]) for n in self.order}

def bow(rig, idle):
    """Nock, draw to the cheek, loose, recover: the library has no bow. +Z ahead, +X the rig's left."""
    base = rig.world(idle)
    child = {"upperarm": "lowerarm", "lowerarm": "hand"}
    def pose(twist, left, right):
        w = dict(base); under = lambda n, top: n == top or (rig.parent[n] and under(rig.parent[n], top))
        for bone, share in (("spine_01", .4), ("spine_02", .3), ("spine_03", .3), ("neck_01", -.6), ("Head", -.4)):
            for n in rig.order:
                if under(n, bone): w[n] = mul(axis(0, 1, 0, twist * share), w[n])
        for side, (upper, lower) in (("l", left), ("r", right)):
            for part, aim in (("upperarm", upper), ("lowerarm", lower)):
                b = f"{part}_{side}"; q = between(turn(w[b], rig.t[f"{child[part]}_{side}"]), np.array(aim, float))
                for n in rig.order:
                    if under(n, b): w[n] = mul(q, w[n])
        return rig.local(w)
    ahead = ((.12, -.05, 1), (-.02, .02, 1))
    keys = [(0, idle), (.12, pose(-25, ahead, ((-.35, -.5, .8), (.75, .25, .8)))),
            (.32, pose(-58, ahead, ((-.55, .1, -.75), (.35, .12, .95)))),
            (.40, pose(-60, ahead, ((-.55, .12, -.8), (.33, .13, .95)))),
            (.46, pose(-62, ahead, ((-.6, .05, -.85), (-.35, .1, .5)))),
            (.62, pose(-50, ahead, ((-.6, -.2, -.6), (-.2, -.1, .8)))), (1, idle)]
    times = np.arange(31) / FPS; frames = []
    for t in times:
        i = max(k for k, (at, _) in enumerate(keys[:-1]) if at <= t + 1e-9); (a, p), (b, q) = keys[i], keys[i + 1]
        u = min(1, (t - a) / (b - a)); u = u * u * (3 - 2 * u)
        frames.append({n: slerp(p[n], q[n], u) for n in rig.order})
    return times, frames, np.tile(rig.t["pelvis"], (31, 1))

def main(body, out, *libraries):
    target = Rig(load(body)[0]); done = {}
    for path in libraries:
        g, blob = load(path); source = Rig(g); names = {i: n["name"] for i, n in enumerate(g["nodes"]) if "name" in n}
        for clip in g["animations"]:
            if clip["name"] not in CLIPS or clip["name"] in done: continue
            keys = {}
            for c in clip["channels"]:
                s = clip["samplers"][c["sampler"]]
                keys[names[c["target"]["node"]], c["target"]["path"]] = (read(g, blob, s["input"])[:, 0], read(g, blob, s["output"]))
            length = max(k[0][-1] for k in keys.values()); count = max(2, round(length * FPS) + 1)
            times = np.linspace(0, length, count); frames = []; hips = []
            def at(bone, path, t, rest):
                if (bone, path) not in keys: return rest
                ts, vs = keys[bone, path]; i = min(max(np.searchsorted(ts, t, "right") - 1, 0), max(len(ts) - 2, 0))
                if len(ts) == 1: return vs[0]
                u = float(np.clip((t - ts[i]) / (ts[i + 1] - ts[i]), 0, 1))
                return slerp(vs[i], vs[i + 1], u) if path == "rotation" else vs[i] + (vs[i + 1] - vs[i]) * u
            for t in times:
                w = source.world({n: at(n, "rotation", t, source.r[n]) for n in source.order})
                frames.append(target.local({n: mul(mul(w[n], inv(source.w[n])), target.w[n]) for n in target.order}))
                hips.append(target.t["pelvis"] + (at("pelvis", "translation", t, source.t["pelvis"]) - source.t["pelvis"]) * target.leg / source.leg)
            done[clip["name"]] = (times, frames, np.array(hips))
    missing = set(CLIPS) - set(done)
    if missing: sys.exit(f"missing clips: {sorted(missing)}")
    done["Bow_Shoot"] = bow(target, done["Idle_Loop"][1][0])
    times, frames, hips = done["Jog_Fwd_Loop"]; done["Jog_Bwd_Loop"] = (times, frames[::-1], hips[::-1])

    data = bytearray(); views = []; accessors = []
    def push(array, kind):
        array = np.asarray(array, "<f4")
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": array.nbytes}); data.extend(array.tobytes())
        a = {"bufferView": len(views) - 1, "componentType": 5126, "count": len(array), "type": kind}
        if kind == "SCALAR": a.update(min=[float(array.min())], max=[float(array.max())])
        accessors.append(a); return len(accessors) - 1
    index = {n: i for i, n in enumerate(target.order)}
    nodes = [{"name": n, "translation": target.t[n].tolist(), "rotation": target.r[n].tolist(),
              **({"children": k} if (k := [index[c] for c in target.order if target.parent[c] == n]) else {})} for n in target.order]
    animations = []
    for name, (times, frames, hips) in done.items():
        when = push(times, "SCALAR"); samplers = []; channels = []
        def track(bone, path, values, kind):
            samplers.append({"input": when, "output": push(values, kind), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": index[bone], "path": path}})
        for bone in target.order:
            if "leaf" in bone: continue
            q = np.stack([f[bone] for f in frames])
            for i in range(1, len(q)):
                if np.dot(q[i], q[i - 1]) < 0: q[i] = -q[i]
            track(bone, "rotation", q, "VEC4")
        track("pelvis", "translation", hips, "VEC3")
        animations.append({"name": name, "samplers": samplers, "channels": channels})
        print(f"{name} {times[-1]:.2f}s", end="  ")
    g = {"asset": {"version": "2.0", "generator": "tools/retarget.py"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes,
         "animations": animations, "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(data)}]}
    text = json.dumps(g, separators=(",", ":")).encode(); text += b" " * (-len(text) % 4)
    Path(out).write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(data)) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(data), b"BIN\0") + data)
    print("\n", out, Path(out).stat().st_size)

main(*sys.argv[1:])
