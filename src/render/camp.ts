// The camp's look: a yard of trodden earth inside a palisade, stilt huts, stalls, a bonfire, a well,
// a glowing travel yantra, and a pier over a lotus pond. `town/layout.ts` says where things stand.
import {
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  FrontSide,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  RingGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FIRE, GATE_EDGE, HUTS, OUTLINE, PIER_EDGES, SPOTS } from "../town/layout.js";
import { createAura } from "./aura.js";
import { lotusParts } from "./forest.js";
import { floorMaterial, structureMaterial, worldGridUVs } from "./materials.js";
import { bakeByMaterial, solidBox } from "./props.js";

const matte = (color: number, roughness = 0.85, metalness = 0): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, metalness, roughness });
const glow = (color: number, intensity: number): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });
const timber = matte(0x8a5a34);
const darkTimber = matte(0x4f3422);
const thatch = matte(0xa98a4e, 1);
// The tufts have no underside, and a shadow is drawn from back faces unless told otherwise.
thatch.shadowSide = FrontSide;
const gold = matte(0xd9a03a, 0.35, 0.8);
const iron = matte(0x4c5058, 0.45, 0.8);
const redCloth = matte(0xa3271f);
const greenCloth = matte(0x2f6b4a);
const violetCloth = matte(0x5a2f7d);
const clay = matte(0xa85a35);
const water = matte(0x0e3b3a, 0.08);
const holyWater = new MeshStandardMaterial({
  color: 0x1a8f8a,
  emissive: 0x1fd0c0,
  emissiveIntensity: 0.7,
  roughness: 0.1,
});
const lantern = glow(0xffb45a, 3);
const yantra = glow(0x58b4ff, 3.2);
const ember = glow(0xff6a1c, 3);

const cream = matte(0xe4d6b4);
/** The surfaces the models name. `cloth` is whichever one a hut hangs in its door. */
const SURFACES: Readonly<Record<string, Material>> = {
  clay,
  cream,
  darkTimber,
  ember,
  gold,
  greenCloth,
  holyWater,
  iron,
  lantern,
  redCloth,
  stone: matte(0x625d53, 0.9),
  thatch,
  timber,
  violetCloth,
  yantra,
};
for (const material of Object.values(SURFACES))
  if (material instanceof MeshStandardMaterial) material.vertexColors = true;

/** `assets/camp/<piece>.glb`, modelled by `tools/camp.py`. */
export const CAMP_PIECES = [
  "hut",
  "forge",
  "apothecary",
  "dicing",
  "hermitage",
  "bonfire",
  "well",
  "yantra",
  "chest",
  "gate",
  "lamp",
  "rail",
  "bollard",
  "stake00",
  "stake01",
  "stake10",
  "stake11",
  "stake20",
  "stake21",
  "plank0",
  "plank1",
] as const;
type Piece = (typeof CAMP_PIECES)[number];
export type CampModels = Readonly<Record<Piece, { readonly scene: Object3D }>>;

/** Trim and glows: their shadows are a few pixels, or lie inside the shadow of what carries them. */
const SHADELESS: ReadonlySet<Material> = new Set([
  gold,
  iron,
  ember,
  lantern,
  yantra,
  holyWater,
  violetCloth,
]);

/** What throws the shadow of a piece laid many times over; the rest of it stands inside that shadow. */
const CASTERS: Readonly<Partial<Record<Piece, readonly string[]>>> = {
  bollard: ["darkTimber"],
  hut: ["thatch", "timber"],
  lamp: ["darkTimber", "stone"],
  rail: ["darkTimber"],
};

/** Sets a piece down: where, which way, how large. */
type Put = (
  piece: Piece,
  at: readonly [number, number, number],
  turn?: number,
  size?: readonly [number, number, number],
  cloth?: Material,
) => void;

/** Collects placed pieces and bakes them to one mesh per surface. */
export function createYard(models: Partial<CampModels>): {
  readonly put: Put;
  readonly bake: (into: Group) => void;
} {
  const shapes = new Map<Piece, [string, BufferGeometry][]>();
  const casting = new Map<Material, BufferGeometry[]>();
  const shaded = new Map<Material, BufferGeometry[]>();
  const shapesOf = (piece: Piece): [string, BufferGeometry][] => {
    const known = shapes.get(piece);
    if (known !== undefined) return known;
    const found: [string, BufferGeometry][] = [];
    const scene = models[piece]?.scene;
    if (scene === undefined) throw new Error(`Camp piece '${piece}' was not loaded.`);
    scene.updateMatrixWorld(true);
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const source = object.geometry as BufferGeometry;
      const geometry = new BufferGeometry();
      // The cook packs vertices into small integers; a moved vertex needs its floats back.
      for (const [name, width] of CHANNELS) {
        const packed = source.getAttribute(name);
        const { count } = source.getAttribute("position");
        const values = new Float32Array(count * width);
        // A piece with no tint may arrive without vertex colour: that is white.
        if (packed === undefined && name !== "color")
          throw new Error(`Camp piece '${piece}' has no ${name}.`);
        for (let index = 0; index < count; index += 1)
          for (let axis = 0; axis < width; axis += 1)
            values[index * width + axis] = packed?.getComponent(index, axis) ?? 1;
        geometry.setAttribute(name, new Float32BufferAttribute(values, width));
      }
      geometry.setIndex(source.index);
      found.push([(object.material as Material).name, geometry.applyMatrix4(object.matrixWorld)]);
    });
    shapes.set(piece, found);
    return found;
  };
  return {
    bake: (into) => {
      for (const [material, geometries] of [...casting, ...shaded]) {
        const geometry = mergeGeometries(geometries, false);
        if (geometry === null) throw new Error("mergeGeometries returned null baking the camp.");
        const mesh = new Mesh(geometry, material);
        mesh.name = "camp";
        mesh.castShadow = casting.get(material) === geometries;
        mesh.receiveShadow = true;
        into.add(mesh);
      }
    },
    put: (piece, at, turn = 0, size = [1, 1, 1], cloth = redCloth) => {
      const spot = new Matrix4()
        .makeRotationY(turn)
        .scale(new Vector3(...size))
        .setPosition(...at);
      for (const [name, geometry] of shapesOf(piece)) {
        const material = name === "cloth" ? cloth : SURFACES[name];
        if (material === undefined)
          throw new Error(`Camp piece '${piece}' names no surface '${name}'.`);
        const casts = !SHADELESS.has(material) && (CASTERS[piece]?.includes(name) ?? true);
        const placed = casts ? casting : shaded;
        const bucket = placed.get(material) ?? [];
        placed.set(material, bucket);
        bucket.push(geometry.clone().applyMatrix4(spot));
      }
    },
  };
}
const CHANNELS = [
  ["position", 3],
  ["normal", 3],
  ["color", 3],
] as const;

/** Low toward the camera, tall behind: the same trick as the ruins' south wall. */
const fenceHeight = (z: number): 0 | 1 | 2 => (z < 1 ? 2 : z < 5 ? 1 : 0);
/** Where the rails lie on each height of fence, in metres. */
const RAILS = [[0.4], [0.75], [0.6, 1.5]] as const;

function palisade(put: Put, random: () => number): void {
  OUTLINE.forEach(([ax, az], index) => {
    if (index === GATE_EDGE) return;
    const [bx, bz] = OUTLINE[(index + 1) % OUTLINE.length] ?? [ax, az];
    const length = Math.hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
    const turn = -Math.atan2(dz, dx);
    const pier = PIER_EDGES.has(index);
    const count = Math.round(length / (pier ? 1.5 : 0.33));
    const pitch = length / count;
    for (let step = 0; step < count; step += 1) {
      const along = step * pitch;
      const [x, z] = [ax + dx * along, az + dz * along];
      if (pier) {
        put("bollard", [x, 0, z]);
        for (const y of [0.36, 0.66])
          put("rail", [x + (dx * pitch) / 2, y, z + (dz * pitch) / 2], turn, [pitch, 0.8, 0.8]);
        continue;
      }
      const high = fenceHeight(z);
      const girth = step === 0 ? 1.35 : 0.95 + random() * 0.25;
      const stretch = step === 0 ? 1.12 : 0.88 + random() * 0.22;
      put(
        `stake${high}${random() < 0.3 ? 1 : 0}`,
        [x + (random() - 0.5) * 0.05, 0, z + (random() - 0.5) * 0.05],
        random() * Math.PI * 2,
        [girth, stretch, girth],
      );
      // A run of rail every fifth stake, lashed to the inside.
      if (step % 5 !== 2) continue;
      const run = Math.min(5 * pitch, 2 * (length - along), 2 * along + pitch);
      for (const y of RAILS[high]) put("rail", [x - dz * 0.2, y, z + dx * 0.2], turn, [run, 1, 1]);
    }
  });
}

/** The deck runs between the two long pier edges, one plank at a time. */
function pierDeck(put: Put, random: () => number): void {
  const [n0, n1, s0, s1] = [OUTLINE[15], OUTLINE[14], OUTLINE[12], OUTLINE[13]];
  const count = 34;
  for (let index = 0; index < count; index += 1) {
    const t = (index + 0.5) / count;
    const ax = n0[0] + (n1[0] - n0[0]) * t;
    const az = n0[1] + (n1[1] - n0[1]) * t;
    const bx = s0[0] + (s1[0] - s0[0]) * t;
    const bz = s0[1] + (s1[1] - s0[1]) * t;
    put(
      `plank${random() < 0.35 ? 1 : 0}`,
      [(ax + bx) / 2, 0.02 + random() * 0.012, (az + bz) / 2],
      -Math.atan2(bz - az, bx - ax) + (random() - 0.5) * 0.03,
      [Math.hypot(bx - ax, bz - az) + 0.2 + random() * 0.12, 1, 1.08],
    );
  }
}

export interface ICamp {
  readonly group: Group;
  /** Plain invisible shapes for the bodies: the look never decides where a foot stops. */
  readonly solids: Group;
  /** The fire breathes. */
  readonly update: (dt: number) => void;
}

export function createCamp(models: CampModels, random: () => number, onward: number): ICamp {
  const group = new Group();
  group.name = "camp";
  const ground = new Mesh(
    worldGridUVs(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2)),
    floorMaterial,
  );
  ground.receiveShadow = true;
  group.add(ground);

  // Trodden earth round the fire: a disc whose vertices fade into the moss.
  const earth = new RingGeometry(0, 1, 40, 6).rotateX(-Math.PI / 2);
  const spread = earth.getAttribute("position");
  const fade = Array.from({ length: spread.count }, (_, index) => {
    const inward = 1 - Math.hypot(spread.getX(index), spread.getZ(index));
    return [1, 1, 1, MathUtils.smoothstep(inward, 0, 0.6)];
  });
  earth.setAttribute("color", new Float32BufferAttribute(fade.flat(), 4));
  const dirt = new Mesh(
    earth,
    new MeshStandardMaterial({
      color: new Color(0x4f3a25),
      depthWrite: false,
      opacity: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      roughness: 1,
      transparent: true,
      vertexColors: true,
    }),
  );
  dirt.scale.set(5.2, 1, 4.6);
  dirt.position.set(FIRE.x - 0.4, 0.008, FIRE.z + 1);
  dirt.receiveShadow = true;
  group.add(dirt);

  const pond = new Mesh(new CircleGeometry(1, 48).rotateX(-Math.PI / 2), water);
  pond.scale.set(9.5, 1, 7);
  pond.position.set(-14.2, 0.012, 9.6);
  pond.receiveShadow = true;
  group.add(pond);

  const [gateFrom, gateTo] = [OUTLINE[GATE_EDGE], OUTLINE[GATE_EDGE + 1]];
  if (gateFrom === undefined || gateTo === undefined) throw new Error("The camp has no gate edge.");
  const gateTurn = Math.atan2(gateFrom[1] - gateTo[1], gateTo[0] - gateFrom[0]);

  const { gambler, healer, hermit, smith, stash, waypoint, well: spring } = SPOTS;
  const { put, bake } = createYard(models);
  palisade(put, random);
  pierDeck(put, random);
  put("bonfire", [FIRE.x, 0, FIRE.z]);
  put("forge", [smith.x - 0.2, 0, smith.z - 1.5]);
  put("apothecary", [healer.x - 0.6, 0, healer.z - 1.4], 0.25);
  put("dicing", [gambler.x, 0, gambler.z], 0.5);
  put("hermitage", [hermit.x, 0, hermit.z], -0.3);
  put("chest", [stash.x, 0, stash.z], 0.35);
  put("yantra", [waypoint.x, 0, waypoint.z]);
  put("well", [spring.x, 0, spring.z], 0.4);
  const [gateX, gateZ] = [(gateFrom[0] + gateTo[0]) / 2, (gateFrom[1] + gateTo[1]) / 2];
  put("gate", [gateX, 0, gateZ], gateTurn);
  for (const [index, [x, z, turn]] of HUTS.entries())
    put("hut", [x, 0, z], turn, [1, 1, 1], [redCloth, greenCloth, violetCloth][index % 3]);
  for (const [x, z, turn] of [
    [1.2, 6.9, 2.6],
    [11, 0.9, 2.8],
    [-4.6, 2.9, 0],
    [2.4, -6.6, 0.4],
    [-13.6, 8.1, 0.4],
  ] as const)
    put("lamp", [x, 0, z], turn);
  bake(group);
  // After the bake, which would freeze it into the timber.
  group.add(createAura(gateX, gateZ, gateTurn, onward, 2.2));

  const parts = lotusParts(spring.x + 0.25, spring.z + 0.2, 0.55);
  for (const petal of parts) petal.position.y += 0.5;
  for (const [x, z, size] of [
    [-9, 11.8, 1],
    [-12, 12.6, 1.3],
    [-16, 11.4, 1.2],
    [-17.5, 7.6, 1],
    [-10.5, 5, 1],
    [-14.8, 5, 1.3],
  ] as const)
    parts.push(...lotusParts(x, z, size));
  bakeByMaterial(parts, group, "camp");

  const flame = new PointLight(0xff9a4a, 26, 13, 2);
  flame.position.set(FIRE.x, 1.3, FIRE.z);
  const blue = new PointLight(0x58b4ff, 9, 6, 2);
  blue.position.set(waypoint.x, 1, waypoint.z);
  const teal = new PointLight(0x3fe0d0, 7, 5, 2);
  teal.position.set(spring.x, 1.1, spring.z);
  const coals = new PointLight(0xff7a2a, 6, 5, 2);
  coals.position.set(smith.x + 2, 1, smith.z - 1.9);
  group.add(flame, blue, teal, coals);

  const solids = new Group();
  solids.name = "camp-solids";
  const block = (size: readonly [number, number, number], x: number, z: number, turn = 0): void => {
    const mesh = solidBox(size, [0, 0, 0], structureMaterial);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = turn;
    solids.add(mesh);
  };
  OUTLINE.forEach(([ax, az], index) => {
    const [bx, bz] = OUTLINE[(index + 1) % OUTLINE.length] ?? [ax, az];
    block(
      [Math.hypot(bx - ax, bz - az) + 0.2, 3, 0.3],
      (ax + bx) / 2,
      (az + bz) / 2,
      -Math.atan2(bz - az, bx - ax),
    );
  });
  const drum = (radius: number, x: number, z: number): void => {
    const mesh = new Mesh(new CylinderGeometry(radius, radius, 3, 12), structureMaterial);
    mesh.position.set(x, 1.5, z);
    solids.add(mesh);
  };
  drum(1, FIRE.x, FIRE.z);
  drum(1.15, spring.x, spring.z);
  drum(0.7, hermit.x, hermit.z);
  drum(0.45, gambler.x, gambler.z);
  block([1.6, 2, 0.95], stash.x, stash.z, 0.35);
  block([2.6, 2, 1.1], smith.x - 0.2, smith.z - 1.6);
  block([2.6, 2, 1.1], healer.x - 0.6, healer.z - 1.5, 0.25);

  let time = 0;
  return {
    group,
    solids,
    update: (dt) => {
      time += dt;
      flame.intensity = 26 + Math.sin(time * 9.1) * 3 + Math.sin(time * 23.7) * 2;
    },
  };
}
