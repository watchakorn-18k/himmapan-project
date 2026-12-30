// The hunting ground, raised from the plan in `level/forest-map.ts`: mossy rock climbing away from
// the valley floor on every side, stones and lamps on it, and the temple's gate.
//
// Ground and rock are cut in strips across the map, so the camera pays for the stretch it is at.
// What a body bumps into is a plain wall along the rim: the look never decides where a foot stops.
import {
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  ConeGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
} from "three";
import { CAMP_AURA, type IArea } from "../level/areas.js";
import type { IForestMap } from "../level/forest-map.js";
import { createAura } from "./aura.js";
import { limbsOf, type WildModels } from "./creatures.js";
import { lotusParts } from "./forest.js";
import {
  cliffMaterial,
  flameMaterial,
  floorMaterial,
  propMaterial,
  structureMaterial,
  worldGridUVs,
} from "./materials.js";
import { BEVEL, bakeByMaterial, solidBox } from "./props.js";

const DOOR_HALF_WIDTH = 2.4;
const DOOR_HEIGHT = 3.1;
const FLOOR_THICKNESS = 0.3;
/** How high the wall along the rim stands: over every shot and every line of sight. */
const RIM_HEIGHT = 3;
/** The width of one baked strip. */
export const STRIP = 20;
/** Real lamps lit at once; every other flame and lotus only glows. */
const LAMPS = 10;
/** Metres the hero walks before the lamps are dealt out again. */
const RELIGHT = 2;

export interface IDungeon {
  /** Everything static, added in one call. */
  readonly group: Group;
  /** The part of it that holds colliders: hand it to `buildStaticColliders`. */
  readonly solids: Group;
  /** Wake a shrine by its place in the plan: it glows, and lights the ground round it. */
  readonly wake: (shrine: number) => void;
  /** Light the lamps round a point. */
  readonly light: (x: number, z: number) => void;
}

interface ILamp {
  readonly at: readonly [number, number, number];
  readonly color: number;
  readonly intensity: number;
  readonly range: number;
}

/**
 * How high the ground stands over a point this far into the rock: a steep lip, then a slope that
 * stays under the camera's line to a hero at the foot of it.
 */
export function riseAt(map: IForestMap, x: number, z: number): number {
  const into = map.depth(x, z);
  if (into <= 0) return Math.max(-0.5, into * 1.2);
  const rough = Math.sin(x * 1.9 + z * 0.7) * Math.sin(z * 2.3 - x * 0.4);
  return Math.min(1.9, Math.min(into, 0.8) * 1.25 + Math.max(0, into - 0.8) * 0.4) + rough * 0.16;
}

/**
 * The land round the floor, one square a metre: a sheet of bare rock, and a sheet of mossy ground
 * that dips under it at the lip. Where the two cross is a soft line; a change of material from
 * square to square would show the grid.
 */
function land(map: IForestMap, into: Group): void {
  const { x: xs, z: zs } = map.bounds;
  const rows = zs[1] - zs[0];
  for (let west = xs[0]; west < xs[1]; west += STRIP) {
    const columns = Math.min(STRIP, xs[1] - west);
    for (const [name, material, from] of [
      ["rock", cliffMaterial, -0.6],
      ["moss", floorMaterial, 0.5],
    ] as const) {
      const sheet = new PlaneGeometry(columns, rows, columns, rows)
        .rotateX(-Math.PI / 2)
        .translate(west + columns / 2, 0, zs[0] + rows / 2);
      const at = sheet.getAttribute("position");
      const uv = sheet.getAttribute("uv");
      const depths: number[] = [];
      for (let index = 0; index < at.count; index += 1) {
        const [x, z] = [at.getX(index), at.getZ(index)];
        const depth = map.depth(x, z);
        const cover = Math.sin(x * 0.9 + z * 0.5) * Math.sin(z * 1.1 - x * 0.3) * 0.7;
        depths.push(depth);
        at.setY(
          index,
          riseAt(map, x, z) +
            (name === "moss" ? Math.min(0.1, Math.max(-0.4, (depth - 1.5 + cover) * 0.2)) : 0),
        );
        // Draped from above: an axis picked by slope, as walls do, would tear at every bend.
        uv.setXY(index, x, z);
      }
      sheet.computeVertexNormals();
      const corners = [...(sheet.index?.array ?? [])];
      sheet.setIndex(
        corners.filter((_, index) => {
          const face = index - (index % 3);
          const deep = [0, 1, 2].map((corner) => depths[corners[face + corner] ?? 0] ?? 0);
          // Far in, the moss covers everything and the rock under it is never seen.
          return Math.max(...deep) > from && (name === "moss" || Math.min(...deep) < 3.5);
        }),
      );
      const mesh = new Mesh(sheet, material);
      mesh.name = `land-${name}`;
      mesh.castShadow = name === "rock";
      mesh.receiveShadow = true;
      into.add(mesh);
    }
  }
}

/** The rim as one upright sheet, for bodies, shots and eyes. */
function rimWall(map: IForestMap): Mesh {
  const corners: number[] = [];
  for (const line of map.rim)
    line.forEach((a, index) => {
      const b = line[(index + 1) % line.length] ?? a;
      corners.push(a.x, 0, a.z, b.x, 0, b.z, b.x, RIM_HEIGHT, b.z);
      corners.push(a.x, 0, a.z, b.x, RIM_HEIGHT, b.z, a.x, RIM_HEIGHT, a.z);
    });
  const sheet = new BufferGeometry();
  sheet.setAttribute("position", new Float32BufferAttribute(corners, 3));
  return new Mesh(sheet, structureMaterial);
}

/** A stone lamp: a post with a flame on it. Its light comes from the pool. */
function lampPost(x: number, z: number): { flame: Mesh; post: Mesh[] } {
  const flame = new Mesh(new SphereGeometry(0.13, 8, 6), flameMaterial);
  flame.scale.y = 1.6;
  flame.position.set(x, 1.52, z);
  return {
    flame,
    post: [
      solidBox([0.62, 0.3, 0.62], [x, 0, z], structureMaterial),
      solidBox([0.34, 1.1, 0.34], [x, 0.2, z], structureMaterial),
      solidBox([0.52, 0.12, 0.52], [x, 1.26, z], structureMaterial),
    ],
  };
}

/** The temple's gate, across a trail that runs along x: two posts, a lintel and a Thai spire. */
function gate(x: number, z: number): Mesh[] {
  const spire = new Mesh(new ConeGeometry(0.2, 1.3, 8).translate(x, 5, z), propMaterial);
  spire.castShadow = true;
  return [
    ...[-1, 1].map((side) =>
      solidBox(
        [0.75, DOOR_HEIGHT, 0.6],
        [x, 0, z + side * (DOOR_HALF_WIDTH + 0.1)],
        structureMaterial,
        0.06,
      ),
    ),
    solidBox([0.7, 0.4, DOOR_HALF_WIDTH * 2 + 1.4], [x, DOOR_HEIGHT, z], structureMaterial),
    ...[2.6, 1.8, 1.1].map((width, tier) =>
      solidBox([0.6 - tier * 0.1, 0.32, width], [x, 3.5 + tier * 0.3, z], structureMaterial, 0.05),
    ),
    spire,
  ];
}

/** Old stone: a ground's own tint, `dark` as bright. */
const worn = (tint: number, dark: number): number => new Color(tint).multiplyScalar(dark).getHex();

export function createDungeon(
  map: IForestMap,
  area?: IArea,
  wilds?: WildModels,
  auras: readonly number[] = [],
): IDungeon {
  const { growths, lotuses = 1 } = area ?? {};
  const grown =
    growths === undefined || wilds === undefined
      ? undefined
      : limbsOf(wilds[growths.body], growths.body, growths).get("body");
  const group = new Group();
  group.name = "forest-ruins";
  // Bodies only, never drawn: what is seen goes into `group`.
  const solids = new Group();
  solids.name = "solids";
  // The ground runs out to the haze line, so the sky meets ground and not a void. It is decoration,
  // not floor: it stays out of `solids`, so a 12 km plane never becomes a trimesh.
  const ground = new Mesh(
    worldGridUVs(new PlaneGeometry(12_000, 12_000).rotateX(-Math.PI / 2)),
    floorMaterial,
  );
  ground.position.y = -FLOOR_THICKNESS;
  ground.receiveShadow = true;
  group.add(ground);
  const { x: xs, z: zs } = map.bounds;
  // The flat top lands on y = 0: the box sinks by its bevel radius.
  const floor = solidBox(
    [xs[1] - xs[0], FLOOR_THICKNESS, zs[1] - zs[0]],
    [(xs[0] + xs[1]) / 2, BEVEL - FLOOR_THICKNESS, (zs[0] + zs[1]) / 2],
    floorMaterial,
  );
  floor.name = "dungeon-floor";
  floor.castShadow = false;
  group.add(floor);
  solids.add(floor.clone(), rimWall(map));
  land(map, group);

  const strips = new Map<string, { at: number; parts: Mesh[]; solid: boolean }>();
  const lay = (x: number, solid: boolean, parts: readonly Mesh[]): void => {
    const at = Math.floor(x / STRIP);
    const strip = strips.get(`${at},${solid}`) ?? { at, parts: [], solid };
    strip.parts.push(...parts);
    strips.set(`${at},${solid}`, strip);
  };
  for (const { x, z } of map.pillars)
    lay(x, true, [solidBox([0.8, 1.9, 0.8], [x, 0, z], structureMaterial, 0.12)]);
  // The cover the line-of-sight assertion is about: a beast behind it never sees the hero.
  lay(-8, true, [solidBox([2.4, 2.1, 0.5], [-8, 0, -1.5], structureMaterial)]);
  lay(map.door.x, true, gate(map.door.x, map.door.z));

  const lamps: ILamp[] = [];
  /** Where the lamps were last dealt out from; infinity asks for it again. */
  let litX = Number.POSITIVE_INFINITY;
  /** Walk from a point in the open until the rock is near. */
  const toRim = ({ x, z }: { x: number; z: number }, angle: number) => {
    let away = 0;
    while (map.depth(x + Math.cos(angle) * away, z + Math.sin(angle) * away) < -0.75) away += 0.2;
    return { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away };
  };
  map.clearings.forEach((clearing, index) => {
    // Lamps at the far side, as the camera sees it, so their light falls toward the lens.
    for (const angle of [-1.9, 0.35]) {
      const { x, z } = toRim(clearing, angle);
      const { flame, post } = lampPost(x, z);
      lay(x, true, post);
      lay(x, false, [flame]);
      lamps.push({ at: [x, 1.9, z], color: 0xff9a48, intensity: 16, range: 10 });
    }
    if (clearing.zone === 3) return;
    for (let flower = 0; flower < lotuses; flower += 1) {
      const turn = (flower / lotuses) * Math.PI * 2;
      const { x, z } = toRim(clearing, -0.8 + (index % 3) * 0.25 + turn);
      if (growths === undefined || grown === undefined) {
        lay(x, false, lotusParts(x, z, 1.15));
        lamps.push({ at: [x, 0.7, z], color: 0xff7ab8, intensity: 5, range: 6 });
        continue;
      }
      const clump = grown.clone();
      clump.position.set(x, 0, z);
      clump.rotation.y = x * 7 + z;
      clump.scale.setScalar(0.85 + ((index + flower) % 3) * 0.25);
      group.add(clump);
      lamps.push({ at: [x, 1.1, z], color: growths.glow, intensity: 9, range: 8 });
    }
  });
  // No lintel: it would stand between the lens and whoever is about to leave.
  for (const [index, { facing, x, z }] of Object.values(map.exits).entries()) {
    const color = auras[index] ?? CAMP_AURA;
    const stones =
      wilds === undefined
        ? undefined
        : limbsOf(wilds.gate, `gate ${color} ${area?.stone}`, {
            glow: color,
            hide: worn(area?.stone ?? 0xb0aa9a, 0.42),
            mane: worn(area?.stone ?? 0xb0aa9a, 0.2),
            mark: worn(area?.tint ?? 0x8fae7c, 0.3),
          }).get("body");
    if (stones !== undefined) {
      stones.position.set(x, 0, z);
      stones.rotation.y = facing;
      stones.traverse((piece) => {
        piece.castShadow = true;
      });
      group.add(stones);
    }
    group.add(createAura(x, z, facing, color));
    lamps.push({ at: [x, 1.2, z], color, intensity: 16, range: 10 });
  }
  // Asleep, a checkpoint is a lotus of old stone; awake, the same flower glows.
  const flowers = map.shrines.map(({ waypoint, x, z }) => {
    if (waypoint) return undefined;
    const stone = lotusParts(x, z, 2.2);
    for (const petal of stone) petal.material = structureMaterial;
    lay(x, false, stone);
    const flower = new Group();
    flower.visible = false;
    bakeByMaterial(lotusParts(x, z, 2.3), flower, "shrine");
    group.add(flower);
    return flower;
  });
  const wake = (index: number): void => {
    const shrine = map.shrines[index];
    if (shrine === undefined) return;
    const flower = flowers[index];
    if (flower !== undefined) flower.visible = true;
    lamps.push({
      at: [shrine.x, 1, shrine.z],
      color: shrine.waypoint ? 0x58b4ff : 0xffc36a,
      intensity: 9,
      range: 7,
    });
    litX = Number.POSITIVE_INFINITY;
  };
  for (const { at, parts, solid } of strips.values()) {
    const baked = new Group();
    bakeByMaterial(parts, baked, solid ? `ruins-${at}` : `glow-${at}`);
    if (solid) solids.add(...baked.children.map((mesh) => mesh.clone()));
    group.add(baked);
  }

  const pool = Array.from({ length: LAMPS }, () => {
    const light = new PointLight(0xffffff, 0, 1, 2);
    group.add(light);
    return light;
  });
  let litZ = 0;
  const light = (x: number, z: number): void => {
    if (Math.hypot(x - litX, z - litZ) < RELIGHT) return;
    litX = x;
    litZ = z;
    const near = (lamp: ILamp): number => Math.hypot(lamp.at[0] - x, lamp.at[2] - z);
    const lit = [...lamps].sort((a, b) => near(a) - near(b));
    // A lamp keeps its bulb while it stays in reach, so walking past one never moves its light.
    const free = pool.filter((bulb) => {
      const kept = lit
        .slice(0, LAMPS)
        .findIndex(({ at }) => at[0] === bulb.position.x && at[2] === bulb.position.z);
      if (kept >= 0) lit.splice(kept, 1);
      return kept < 0;
    });
    for (const [index, bulb] of free.entries()) {
      const lamp = lit[index];
      if (lamp === undefined) continue;
      bulb.position.set(...lamp.at);
      bulb.color.set(lamp.color);
      bulb.intensity = lamp.intensity;
      bulb.distance = lamp.range;
    }
  };
  return { group, light, solids, wake };
}
