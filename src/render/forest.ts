// The Himmapan forest around and inside the ruins: instanced plants, chedis, glowing lotuses.
// Everything here is decoration outside the room groups, so none of it becomes a collider.
import {
  ConeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  type Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  type Texture,
  Vector2,
  type Material,
} from "three";
import { VIEW_TURN } from "./camera.js";
import { riseAt } from "./dungeon.js";
import type { IArea, Tint } from "../level/areas.js";
import type { IForestMap } from "../level/forest-map.js";
import { HUTS, nearCamp } from "../town/layout.js";
import { cliffMaterial, floorMaterial, structureMaterial, worldGridUVs } from "./materials.js";

export const PLANTS = [
  "kapok",
  "jacaranda",
  "bamboo",
  "banana",
  "elephantear",
  "treefernling",
  "bromeliad",
  "lushgrass",
  "rock",
  "log",
] as const;
export type Plant = (typeof PLANTS)[number];
export type ForestModels = Readonly<Record<Plant, { readonly scene: Object3D }>>;

export interface ISurfaceTextures {
  readonly ground: Texture;
  readonly groundNormal: Texture;
  readonly cliff: Texture;
  readonly cliffNormal: Texture;
  readonly stone: Texture;
  readonly stoneNormal: Texture;
}

/** Put the leaf litter and the mossy brick on the two shared surfaces. UVs are world metres. */
export function dressSurfaces(textures: ISurfaceTextures, area?: IArea): void {
  const pairs = [
    [floorMaterial, textures.ground, textures.groundNormal, 1 / 3],
    [cliffMaterial, textures.cliff, textures.cliffNormal, 1 / 4],
    [structureMaterial, textures.stone, textures.stoneNormal, 1 / 2],
  ] as const;
  for (const [material, map, normal, scale] of pairs) {
    for (const texture of [map, normal]) {
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.repeat.set(scale, scale);
      texture.anisotropy = 8;
      texture.needsUpdate = true;
    }
    map.colorSpace = SRGBColorSpace;
    material.map = map;
    material.normalMap = normal;
    material.normalScale.set(1, 1);
    material.roughness = 0.92;
    material.needsUpdate = true;
  }
  // Damp moss over the leaf litter.
  floorMaterial.color.set(area?.tint ?? 0x8fae7c);
  // Snow keeps the litter's lumps and loses its leaves.
  if (area?.bare === true) floorMaterial.map = null;
  for (const material of [cliffMaterial, structureMaterial])
    material.color.set(area?.stone ?? 0xffffff);
}

/** Where a species grows: how many, the x-range, the z-range, the scale range. */
type Bed = readonly [
  Plant,
  number,
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];
/** Round the camp, thrown wide and thinned to what `grows` allows. */
const CAMP_BEDS: readonly Bed[] = [
  ["kapok", 9, [-24, 30], [-26, -14], [0.55, 0.85]],
  ["jacaranda", 9, [-22, 28], [-20, -9], [0.55, 0.8]],
  ["bamboo", 9, [-18, 26], [-16, -8], [0.5, 0.75]],
  ["banana", 30, [-20, 26], [-17, 4], [0.6, 0.95]],
  ["treefernling", 110, [-24, 28], [-20, 8], [1, 2.2]],
  ["elephantear", 110, [-24, 28], [-18, 8], [0.9, 1.7]],
  ["rock", 22, [-20, 24], [-14, 14], [0.5, 1.1]],
  ["log", 6, [-16, 22], [-14, -8], [0.8, 1]],
  ["elephantear", 60, [-22, 24], [8, 18], [0.6, 1]],
  ["treefernling", 70, [-22, 24], [8, 18], [0.7, 1.2]],
  ["lushgrass", 420, [-22, 24], [-11, 18], [0.8, 1.5]],
];
/**
 * What grows on the banks: how many to a hundred square metres, the scale range, how far from the
 * floor it starts and stops, and the metres of floor it must not stand in front of. A plant hides
 * whatever lies behind it, away from the lens, for a little less than its own height.
 */
const WILDS: readonly (readonly [
  Plant,
  number,
  readonly [number, number],
  readonly [number, number],
  number,
])[] = [
  ["kapok", 0.35, [0.5, 0.8], [3, 12], 16],
  ["jacaranda", 0.8, [0.5, 0.75], [2, 11], 10],
  ["bamboo", 0.12, [0.5, 0.7], [2, 9], 10],
  ["banana", 1.8, [0.55, 0.9], [1.2, 9], 5],
  ["treefernling", 11, [1, 2.1], [1, 8], 2.6],
  ["treefernling", 14, [0.7, 1.2], [0.5, 5], 1],
  ["elephantear", 13, [0.8, 1.6], [0.9, 7], 2],
  ["elephantear", 14, [0.6, 1], [0.4, 5], 1],
  ["log", 0.5, [0.8, 1], [1, 5], 1],
  ["lushgrass", 34, [0.8, 1.6], [0.3, 5], 0.8],
];
/** Out on the floor: a tuft here and there, low enough to walk over. */
const UNDERFOOT = [
  ["lushgrass", 16, 0.5, 1.1],
  ["bromeliad", 1.4, 0.5, 0.9],
  ["elephantear", 1.6, 0.3, 0.5],
  ["rock", 2.2, 0.12, 0.3],
] as const satisfies readonly (readonly [Plant, number, number, number])[];

/** Only the trees cast: a fern's shadow is lost in the grass, and the shadow pass pays for every leaf. */
const CASTERS: ReadonlySet<Plant> = new Set(["kapok", "jacaranda", "bamboo"]);

/** A plant's own leaves in this ground's colour. The models are shared, so it is a copy; bark stays. */
function tinted(material: Material, leaf: Tint): Material {
  if (!(material instanceof MeshStandardMaterial) || material.name !== "foliage") return material;
  const copy = material.clone();
  copy.color.setRGB(...leaf);
  return copy;
}

/** One InstancedMesh per primitive of a plant, so a species is one or two draws however many beds. */
function plantSpecies(
  plant: Plant,
  source: Object3D,
  spots: readonly Matrix4[],
  into: Group,
  leaf?: Tint,
): void {
  if (spots.length === 0) return;
  source.updateMatrixWorld(true);
  source.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const mesh = new InstancedMesh(
      object.geometry,
      leaf === undefined ? object.material : tinted(object.material, leaf),
      spots.length,
    );
    for (const [index, spot] of spots.entries())
      mesh.setMatrixAt(index, spot.clone().multiply(object.matrixWorld));
    mesh.name = `plant-${plant}`;
    mesh.castShadow = CASTERS.has(plant);
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    into.add(mesh);
  });
}

const CHEDI = [
  [0, 0],
  [1.9, 0],
  [1.9, 0.4],
  [1.6, 0.45],
  [1.6, 0.85],
  [1.35, 0.9],
  [1.35, 1.3],
  [1.15, 1.35],
  [1.1, 1.9],
  [0.95, 2.5],
  [0.65, 3],
  [0.5, 3.15],
  [0.5, 3.4],
  [0.36, 3.45],
  [0.3, 3.9],
  [0.18, 4.8],
  [0.05, 6],
] as const;

export const lotusMaterial = new MeshStandardMaterial({
  color: 0xff9ecb,
  emissive: 0xff5fa8,
  emissiveIntensity: 1.6,
  roughness: 0.6,
});
const lotusHeart = new MeshStandardMaterial({
  color: 0xfff0b0,
  emissive: 0xffd070,
  emissiveIntensity: 3,
});

export function lotusParts(x: number, z: number, size: number): Mesh[] {
  const parts: Mesh[] = [];
  for (let ring = 0; ring < 2; ring += 1)
    for (let petal = 0; petal < 7; petal += 1) {
      const angle = ((petal + ring * 0.5) / 7) * Math.PI * 2;
      const mesh = new Mesh(new ConeGeometry(0.11, 0.5, 4), lotusMaterial);
      mesh.scale.setScalar(size);
      mesh.rotation.set(0, -angle, ring === 0 ? -1.05 : -0.5);
      const reach = (ring === 0 ? 0.24 : 0.13) * size;
      mesh.position.set(x + Math.cos(angle) * reach, 0.16 * size, z + Math.sin(angle) * reach);
      parts.push(mesh);
    }
  const heart = new Mesh(new SphereGeometry(0.09 * size, 8, 6), lotusHeart);
  heart.position.set(x, 0.2 * size, z);
  parts.push(heart);
  return parts;
}

/** Sow beds of plants. `grows` turns a spot down by where it is. */
function sow(
  models: ForestModels,
  random: () => number,
  beds: readonly Bed[],
  grows: (x: number, z: number) => boolean = () => true,
): Group {
  const forest = new Group();
  forest.name = "himmapan-forest";
  const between = ([low, high]: readonly [number, number]): number => low + (high - low) * random();
  const at = new Object3D();
  const spots = new Map<Plant, Matrix4[]>();
  for (const [plant, count, xs, zs, scales] of beds) {
    const grown = spots.get(plant) ?? [];
    spots.set(plant, grown);
    for (let index = 0; index < count; index += 1) {
      at.position.set(between(xs), 0, between(zs));
      at.rotation.y = random() * Math.PI * 2;
      at.scale.setScalar(between(scales));
      if (!grows(at.position.x, at.position.z)) continue;
      at.updateMatrix();
      grown.push(at.matrix.clone());
    }
  }
  for (const [plant, grown] of spots) plantSpecies(plant, models[plant].scene, grown, forest);
  return forest;
}

/** The forest pressing in on the camp, clear of the yard, the pond, the huts and the way out. */
export function createCampForest(models: ForestModels, random: () => number): Group {
  return sow(
    models,
    random,
    CAMP_BEDS,
    (x, z) =>
      !nearCamp(x, z, z < 2 ? 1.1 : 0.6) &&
      Math.hypot((x + 14.2) / 10, (z - 9.6) / 7.5) > 1 &&
      HUTS.every(([hx, hz]) => Math.hypot(x - hx, z - hz) > 3.4) &&
      Math.hypot(x - 17, z + 9) > 2.4,
  );
}

/** The forest between and around the clearings, in strips the camera can skip. */
export function createForest(
  models: ForestModels,
  random: () => number,
  map: IForestMap,
  strip: number,
  { growth, leaf, leaves }: Pick<IArea, "growth" | "leaf" | "leaves"> = {},
): Group {
  const forest = new Group();
  forest.name = "himmapan-forest";
  const strips = new Map<number, Map<Plant, Matrix4[]>>();
  const at = new Object3D();
  const exits = Object.values(map.exits);
  const plant = (kind: Plant, x: number, z: number, low: number, high: number, tilt = 0): void => {
    at.position.set(x, Math.max(0, riseAt(map, x, z)) - (tilt > 0 ? 0.25 : 0.03), z);
    at.rotation.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt);
    at.scale.setScalar(low + (high - low) * random());
    // The ways out stay clear, or a log lies across the light of one.
    if (exits.some((exit) => Math.hypot(x - exit.x, z - exit.z) < (kind === "log" ? 5 : 2.6)))
      return;
    at.updateMatrix();
    const index = Math.floor(x / strip);
    const kinds = strips.get(index) ?? new Map<Plant, Matrix4[]>();
    strips.set(index, kinds);
    const spots = kinds.get(kind) ?? [];
    kinds.set(kind, spots);
    spots.push(at.matrix.clone());
  };
  const [xs, zs] = [map.bounds.x, map.bounds.z];
  const [width, length] = [xs[1] - xs[0], zs[1] - zs[0]];
  /** Would something this tall here stand between the lens and the floor? */
  const hides = (x: number, z: number, height: number): boolean => {
    for (let away = 0; away <= height; away += 1)
      if (map.depth(x + Math.sin(VIEW_TURN) * away, z - Math.cos(VIEW_TURN) * away) < 0)
        return true;
    return false;
  };
  const sown = (kind: Plant, density: number): number =>
    Math.round((density * (growth?.[kind] ?? 1) * width * length) / 100);
  for (const [kind, density, [low, high], [from, to], clear] of WILDS)
    for (let count = sown(kind, density); count > 0; count -= 1) {
      const [x, z] = [xs[0] + random() * width, zs[0] + random() * length];
      const into = map.depth(x, z);
      if (into > from && into < to && !hides(x, z, clear)) plant(kind, x, z, low, high);
    }
  for (const [kind, density, low, high] of UNDERFOOT)
    for (let count = sown(kind, density); count > 0; count -= 1) {
      const [x, z] = [xs[0] + random() * width, zs[0] + random() * length];
      if (map.depth(x, z) < -0.3) plant(kind, x, z, low, high);
    }
  // Boulders shoulder to shoulder along the lip break its line up, big ones where it turns.
  for (const line of map.rim)
    for (const [index, { x, z }] of line.entries())
      if (index % 2 === 0 || random() < 0.35) {
        const [px, pz] = [x + (random() - 0.5) * 0.9, z + (random() - 0.5) * 0.9];
        if (map.depth(px, pz) <= 0.1) continue;
        // On the lens's side of the floor they stay low, or a hero at the bank is lost behind one.
        if (hides(px, pz, 3)) plant("rock", px, pz, 0.3, 0.55, 0.9);
        else plant("rock", px, pz, 0.7, 1.7, 0.9);
      }
  for (const kinds of strips.values())
    for (const [kind, spots] of kinds)
      plantSpecies(kind, models[kind].scene, spots, forest, leaves?.[kind] ?? leaf);

  // Old chedis stand on the bank behind the clearings, wherever one would hide nobody.
  const profile = CHEDI.map(([x, y]) => new Vector2(x, y));
  for (const { radius, x: cx, z: cz } of map.clearings) {
    const away = radius + 4;
    const [x, z] = [cx + Math.sin(VIEW_TURN) * away, cz - Math.cos(VIEW_TURN) * away];
    if (map.depth(x, z) < 2 || hides(x, z, 6)) continue;
    const size = 0.9 + random() * 0.4;
    const geometry = new LatheGeometry(profile, 20)
      .scale(size, size, size)
      .translate(x, riseAt(map, x, z) - 0.3, z);
    const mesh = new Mesh(worldGridUVs(geometry), structureMaterial);
    mesh.castShadow = true;
    mesh.name = "chedi";
    forest.add(mesh);
  }
  return forest;
}
