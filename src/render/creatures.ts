// The beasts that are not people. Bodies are sculpted by `tools/beasts.py` (Blender), one GLB each,
// cut into limbs at their hinges; here they are painted in the colours of their kind and moved by a
// sine or two. Each faces +Z and stands on y = 0. The rules of the fight live in `entities/Enemy.ts`.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from "three";
import type { Steed } from "../heroes.js";
import type { IKind } from "../level/areas.js";

/** `assets/wilds/<name>.glb`. The last four are no beasts: they glow round the clearings and stand at the ways out. */
export const WILDS = [
  "bat",
  "bee",
  "bird",
  "crab",
  "jelly",
  "krasue",
  "lion",
  "scorpion",
  "serpent",
  "spider",
  "tiger",
  "toad",
  "coral",
  "crystal",
  "mushroom",
  "gate",
] as const;
type Wild = (typeof WILDS)[number];
export type Growth = Extract<Wild, "coral" | "crystal" | "mushroom">;
export type Body = Exclude<Wild, Growth | "gate">;
export type WildModels = Readonly<Record<Wild, { readonly scene: Object3D }>>;
export interface IPaint {
  readonly hide?: number;
  readonly mark?: number;
  readonly mane?: number;
  readonly glow?: number;
}

export interface ICreature {
  readonly object: Group;
  /** `speed` in metres a second over the ground. */
  readonly step: (
    dt: number,
    speed: number,
    striking: boolean,
    dead: boolean,
    casts: boolean,
  ) => void;
}

const skinMaterial = new MeshStandardMaterial({ roughness: 0.6, vertexColors: true });
/** Eyes, embers, entrails: past white, so that the bloom takes them. */
const glowMaterial = new MeshBasicMaterial({ color: new Color(2, 2, 2), vertexColors: true });

/** Every beast of a kind shares its painted pieces. */
const painted = new Map<string, BufferGeometry>();
/** The three channels of a sculpted vertex say how much of each colour it wears. */
function paint(
  { geometry: source, matrixWorld }: Mesh,
  hinge: Matrix4,
  key: string,
  glowing: boolean,
  colors: IPaint,
): BufferGeometry {
  const known = painted.get(key);
  if (known !== undefined) return known;
  // The cook packs a mesh into small numbers and unpacks it with the node: undo that once, here.
  const unpack = hinge.clone().invert().multiply(matrixWorld);
  const geometry = new BufferGeometry().setIndex(source.index);
  const point = new Vector3();
  for (const name of ["position", "normal"] as const) {
    const packed = source.getAttribute(name);
    const plain = new Float32Array(packed.count * 3);
    for (let index = 0; index < packed.count; index += 1) {
      point.set(packed.getX(index), packed.getY(index), packed.getZ(index));
      if (name === "position") point.applyMatrix4(unpack);
      else point.transformDirection(unpack);
      point.toArray(plain, index * 3);
    }
    geometry.setAttribute(name, new BufferAttribute(plain, 3));
  }
  const worn = source.getAttribute("color");
  const { glow = 0xffd040, hide = 0x888888, mark = 0x222222, mane = mark } = colors;
  const [first, second, third] = [hide, mark, mane].map((hue) => new Color(hue)) as [
    Color,
    Color,
    Color,
  ];
  const lit = new Color(glow);
  const out = new Float32Array(worn.count * 3);
  const at = new Color();
  for (let index = 0; index < worn.count; index += 1) {
    const [r, g, b] = [worn.getX(index), worn.getY(index), worn.getZ(index)];
    if (glowing) at.copy(lit);
    else
      at.setRGB(
        first.r * r + second.r * g + third.r * b,
        first.g * r + second.g * g + third.g * b,
        first.b * r + second.b * g + third.b * b,
      );
    at.toArray(out, index * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(out, 3));
  painted.set(key, geometry);
  return geometry;
}

/** The limbs of a sculpted body by name, in the colours of `colors`; `key` names the paint job. */
export function limbsOf(
  { scene }: { readonly scene: Object3D },
  key: string,
  colors: IPaint,
): ReadonlyMap<string, Object3D> {
  const limbs = new Map<string, Object3D>();
  scene.updateMatrixWorld(true);
  for (const part of scene.children) {
    // Exported under a name that the asset cook leaves alone.
    const name = part.name.replace("threenativepivot_", "");
    const limb = new Group();
    limb.position.copy(part.position);
    let piece = 0;
    part.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const glowing = (object.material as { name: string }).name.startsWith("glow");
      limb.add(
        new Mesh(
          paint(object, part.matrixWorld, `${key} ${name} ${piece++}`, glowing, colors),
          glowing ? glowMaterial : skinMaterial,
        ),
      );
    });
    limbs.set(name, limb);
  }
  return limbs;
}

type Limbs = ReadonlyMap<string, Object3D>;
/** What the limbs do with the walk and the clock. */
type Move = (stride: number, time: number) => void;
const get = (limbs: Limbs, name: string): Object3D => {
  const limb = limbs.get(name);
  if (limb === undefined) throw new Error(`The sculpted beast has no limb '${name}'.`);
  return limb;
};

/** Crab, spider, scorpion: eight legs in two sets that step in turn. */
function crawl(limbs: Limbs): Move {
  const legs = [get(limbs, "legs0"), get(limbs, "legs1")];
  const [claws, tail] = [limbs.get("claws"), limbs.get("tail")];
  return (stride, time) => {
    for (const [set, leg] of legs.entries()) {
      const beat = stride * 2 + set * Math.PI;
      leg.rotation.y = Math.sin(beat) * 0.16;
      leg.position.y = Math.max(0, Math.cos(beat)) * 0.07;
    }
    if (claws !== undefined) claws.rotation.x = -0.06 + Math.sin(time * 2.3) * 0.06;
    if (tail !== undefined) tail.rotation.z = Math.sin(time * 1.7) * 0.06;
  };
}

/** Tiger and lion: four legs that trot in diagonal pairs. */
function trot(limbs: Limbs): Move {
  const legs = (["fl", "br", "fr", "bl"] as const).map((name) => get(limbs, `leg_${name}`));
  const [head, tail] = [get(limbs, "head"), get(limbs, "tail")];
  return (stride, time) => {
    for (const [index, leg] of legs.entries())
      leg.rotation.x = Math.sin(stride * 1.7 + (index < 2 ? 0 : Math.PI)) * 0.5;
    head.rotation.x = Math.sin(stride * 3.4) * 0.05 + Math.sin(time * 1.3) * 0.04;
    tail.rotation.y = Math.sin(time * 2.1) * 0.4;
  };
}

interface IGait {
  /** Where the rider's hips go: up and ahead. */
  readonly seat: readonly [up: number, ahead: number];
  /** Radians of the legs' beat for each unit of stride. */
  readonly beat: number;
  /** Radians a leg swings either way, and how far its knee folds. */
  readonly swing: number;
  readonly fold: number;
  /** Metres the body rises and falls. */
  readonly bob: number;
  /** When each leg comes forward: back right, back left, front right, front left. */
  readonly beats: readonly [number, number, number, number];
}
/** Three beats and a moment in the air. */
const CANTER = [0, 2.1, 2.6, 4.2] as const;
/** No beasts of the wilds: a class calls its own, so only that class loads it. */
const GAITS: Readonly<Record<Steed, IGait>> = {
  buffalo: { beat: 0.9, beats: CANTER, bob: 0.045, fold: 0.95, seat: [1.24, -0.1], swing: 0.52 },
  // It bounds: the hind legs push off nearly together, then the front ones land.
  deer: {
    beat: 0.8,
    beats: [0, 0.5, 2.8, 3.3],
    bob: 0.1,
    fold: 1.2,
    seat: [1.2, -0.1],
    swing: 0.62,
  },
  // An elephant never leaves the ground: each side steps hind foot first, a quarter of a turn apart.
  elephant: {
    beat: 0.62,
    beats: [0, 3.14, 1.57, 4.71],
    bob: 0.03,
    fold: 0.6,
    seat: [1.86, 0.36],
    swing: 0.4,
  },
  sming: {
    beat: 0.8,
    beats: [0, 0.8, 2.7, 3.5],
    bob: 0.07,
    fold: 1,
    seat: [1.18, -0.1],
    swing: 0.6,
  },
};
/** What each mount wears. */
const STEEDS: Readonly<Record<Steed, IPaint & { readonly name: string }>> = {
  buffalo: { glow: 0x8a5a14, hide: 0x3d3933, mane: 0xa81f14, mark: 0x1c1919, name: "buffalo" },
  deer: { glow: 0x8a5a14, hide: 0xb06f2a, mane: 0x17442c, mark: 0xe9d5a6, name: "deer" },
  elephant: { glow: 0x8a5a14, hide: 0x4d4946, mane: 0x8f1d18, mark: 0xe0d2ac, name: "elephant" },
  sming: { glow: 0x2a9a68, hide: 0x101116, mane: 0x5a1a26, mark: 0x4a7263, name: "sming" },
};

/** A mount: the knees fold as each leg comes forward, and a seat goes along. */
const canter =
  (gaitOf: IGait) =>
  (limbs: Limbs, whole: Group): Move => {
    const {
      beat: rate,
      beats,
      bob,
      fold,
      seat: [up, ahead],
      swing,
    } = gaitOf;
    const legs = (["br", "bl", "fr", "fl"] as const).map((name, index) => {
      const [leg, shin] = [get(limbs, `leg_${name}`), get(limbs, `shin_${name}`)];
      shin.position.sub(leg.position);
      leg.add(shin);
      return { beat: beats[index] ?? 0, leg, shin };
    });
    const [body, head, tail] = [get(limbs, "body"), get(limbs, "head"), get(limbs, "tail")];
    // What only an elephant has: they hang from the head and go with it.
    const [nose, ...ears] = ["nose", "ear_l", "ear_r"].map((name) => limbs.get(name));
    for (const part of [nose, ...ears])
      if (part !== undefined) {
        part.position.sub(head.position);
        head.add(part);
      }
    const seat = new Object3D();
    seat.name = "seat";
    seat.position.set(0, up, ahead);
    body.add(seat);
    let [gait, was, then] = [0, 0, 0];
    return (stride, time) => {
      const dt = time - then;
      // Standing, the legs come back under it.
      const pace = dt > 0 ? (stride - was) / dt : 0;
      gait = MathUtils.damp(gait, Math.min(1, pace / 9), 9, dt);
      [was, then] = [stride, time];
      const at = stride * rate;
      for (const { beat, leg, shin } of legs) {
        leg.rotation.x = Math.sin(at - beat) * swing * gait;
        shin.rotation.x = Math.max(0, -Math.cos(at - beat)) * fold * gait;
      }
      whole.position.y = (bob * 0.67 + Math.sin(at + 0.6) * bob) * gait;
      body.rotation.x = Math.sin(at - 0.8) * bob * gait;
      head.rotation.x = Math.sin(at + 0.4) * 0.09 * gait + Math.sin(time * 1.2) * 0.035;
      tail.rotation.set(0.35 * gait, 0, Math.sin(time * 2.3) * 0.3);
      nose?.rotation.set(Math.sin(time * 1.1) * 0.12 - 0.15 * gait, 0, Math.sin(time * 0.8) * 0.12);
      for (const [side, ear] of ears.entries())
        if (ear !== undefined)
          ear.rotation.y = (side === 0 ? -1 : 1) * (0.4 + Math.sin(time * 1.9) * 0.22);
    };
  };

/** One wing is sculpted; the other is its mirror. The whole of it hangs in the air and bobs. */
function flap(rate: number, swing: number): (limbs: Limbs, whole: Group) => Move {
  return (limbs, whole) => {
    const left = get(limbs, "wing");
    const right = left.clone();
    right.scale.x = -1;
    whole.add(right);
    left.position.set(0.1, 0.1, 0);
    right.position.set(-0.1, 0.1, 0);
    return (_stride, time) => {
      whole.position.y = 1.15 + Math.sin(time * 2.4) * 0.12;
      const beat = Math.sin(time * rate) * swing + 0.15;
      left.rotation.z = beat;
      right.rotation.z = -beat;
    };
  };
}

/** Jellyfish and krasue: strings that sway under what drifts. */
function drift(limbs: Limbs, whole: Group): Move {
  const strings = [get(limbs, "strings0"), get(limbs, "strings1")];
  return (_stride, time) => {
    whole.position.y = 1.25 + Math.sin(time * 1.6) * 0.14;
    for (const [set, each] of strings.entries())
      each.rotation.set(
        Math.sin(time * 1.9 + set * 2) * 0.17,
        0,
        Math.cos(time * 1.5 + set) * 0.17,
      );
  };
}

function hop(limbs: Limbs, whole: Group): Move {
  const legs = [get(limbs, "leg_l"), get(limbs, "leg_r")];
  return (stride) => {
    const up = Math.max(0, Math.sin(stride * 1.5));
    whole.position.y = up * 0.4;
    for (const leg of legs) leg.rotation.x = up * 0.9;
  };
}

const LINKS = 30;
/** Links that climb from the floor to the hood. */
const REARED = 9;
/** One sculpted scale-ring, drawn thirty times along a curve that rears up and weaves behind. */
function slither(limbs: Limbs, whole: Group): Move {
  const [head, link] = [get(limbs, "head"), get(limbs, "link")];
  link.removeFromParent();
  const ring = link.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
  const chain = new InstancedMesh(ring.geometry, ring.material, LINKS);
  chain.frustumCulled = false;
  whole.add(chain);
  const points = Array.from({ length: LINKS + 1 }, () => new Vector3());
  const [size, way, turn, place] = [new Vector3(), new Vector3(), new Quaternion(), new Matrix4()];
  const ahead = new Vector3(0, 0, 1);
  return (stride, time) => {
    for (const [index, point] of points.entries()) {
      const rear = Math.max(0, 1 - index / REARED);
      const back = Math.max(0, index - REARED);
      point.set(
        Math.sin(back * 0.36 - stride * 1.6) * Math.min(0.34, back * 0.045) +
          Math.sin(time * 1.6) * 0.07 * rear,
        0.13 + rear ** 1.4 * 0.95,
        0.1 + Math.sin(rear * Math.PI) * 0.14 + rear * 0.12 - back * 0.088 - (1 - rear) * 0.12,
      );
    }
    for (let index = 0; index < LINKS; index += 1) {
      const [at, next] = [points[index], points[index + 1]];
      if (at === undefined || next === undefined) continue;
      const girth =
        (0.13 + Math.sin((index / LINKS) * Math.PI) * 0.055) * (1 - (index / LINKS) ** 4);
      turn.setFromUnitVectors(ahead, way.copy(at).sub(next).normalize());
      place.compose(at, turn, size.set(girth, girth, Math.max(girth * 0.75, 0.1)));
      chain.setMatrixAt(index, place);
      if (index === 0) head.position.copy(at).setY(at.y + 0.1);
    }
    chain.instanceMatrix.needsUpdate = true;
  };
}

const MOVES: Readonly<Record<Body | Steed, (limbs: Limbs, whole: Group) => Move>> = {
  bat: flap(11, 0.65),
  bee: flap(46, 0.5),
  bird: flap(8, 0.6),
  buffalo: canter(GAITS.buffalo),
  crab: crawl,
  deer: canter(GAITS.deer),
  elephant: canter(GAITS.elephant),
  jelly: drift,
  krasue: drift,
  lion: trot,
  scorpion: crawl,
  serpent: slither,
  sming: canter(GAITS.sming),
  spider: crawl,
  tiger: trot,
  toad: hop,
};
const FLIES: ReadonlySet<Body | Steed> = new Set(["bat", "bee", "bird", "jelly", "krasue"]);

export function createCreature<B extends Body | Steed>(
  models: Readonly<Record<B, { readonly scene: Object3D }>>,
  kind: Omit<IKind, "body">,
  body: B,
): ICreature {
  const object = new Group();
  object.name = "creature";
  object.scale.setScalar(kind.size ?? 1);
  // One holds what the blow and the fall do, the other what the walk does.
  const [pose, whole] = [new Group(), new Group()];
  object.add(pose.add(whole));
  const limbs = limbsOf(models[body], kind.name, kind);
  whole.add(...limbs.values());
  const move = MOVES[body](limbs, whole);
  const meshes: Mesh[] = [];
  object.traverse((piece) => {
    if (piece instanceof Mesh) meshes.push(piece);
  });
  // Never in step with its neighbour.
  let time = Math.random() * 20;
  let stride = time;
  let [lunge, fallen] = [0, 0];
  const step: ICreature["step"] = (dt, speed, striking, dead, casts) => {
    for (const mesh of meshes) mesh.castShadow = casts;
    if (dead) {
      // It rolls onto its back, or drops out of the air, and lies there.
      fallen = MathUtils.damp(fallen, 1, 6, dt);
      pose.rotation.z = fallen * Math.PI * 0.94;
      pose.position.y = fallen * (FLIES.has(body) ? 1.35 : 0.6);
      return;
    }
    time += dt;
    stride += dt * speed * 3;
    move(stride, time);
    lunge = MathUtils.damp(lunge, striking ? 1 : 0, striking ? 16 : 7, dt);
    pose.position.z = lunge * 0.45;
    pose.rotation.x = lunge * (FLIES.has(body) ? 0.4 : -0.22);
  };
  step(0, 0, false, false, true);
  return { object, step };
}

/** The animal a class rides, in its own colours. */
export const createSteed = (model: { readonly scene: Object3D }, steed: Steed): ICreature =>
  createCreature({ [steed]: model } as Record<Steed, typeof model>, STEEDS[steed], steed);
