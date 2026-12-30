// The plan of the hunting ground: one winding valley through the trees, wide where a pack lives
// and narrow between, with blind side valleys and islands of rock, and the giant's temple behind
// a neck at the far end. Numbers only — `render/dungeon.ts` raises it and the HUD draws it.
// One seed is one forest. The way in never changes: every run starts at x -8, z 0.
import { MathUtils } from "three";
import type { Beast } from "../render/costumes.js";

/** 1 the forest edge, 2 the kinnari court, 3 the giant's temple. */
export type Zone = 1 | 2 | 3;
export interface IPoint {
  readonly x: number;
  readonly z: number;
}
export interface IClearing extends IPoint {
  readonly zone: Zone;
  readonly radius: number;
}
export interface ISpawn extends IPoint {
  readonly beast: Beast;
  readonly boss: boolean;
  readonly clearing: number;
}
/**
 * Somewhere to come back to. The first is the ground's waypoint, which leads to other grounds; the
 * rest are checkpoints, which lead to each other. The last one touched is where a hero who went
 * home comes back to.
 */
export interface IShrine extends IPoint {
  readonly waypoint: boolean;
}
export const WAYPOINTS = 1;
/** A way out: where it stands, and the way it faces in, in radians from +z toward +x. */
export interface IExit extends IPoint {
  readonly facing: number;
}
export interface IForestMap {
  /** Wide places: the way in first, the temple last. */
  readonly clearings: readonly IClearing[];
  readonly shrines: readonly IShrine[];
  readonly spawns: readonly ISpawn[];
  /** Standing stones round the temple floor. */
  readonly pillars: readonly IPoint[];
  /** The middle of the temple's door, which runs along z. */
  readonly door: IPoint;
  /** The way back to the last ground, and on to the next when there is one. */
  readonly exits: { readonly back: IExit; readonly onward?: IExit };
  /** Closed lines where floor meets rock: the valley's rim, then its islands. */
  readonly rim: readonly (readonly IPoint[])[];
  readonly bounds: { readonly x: readonly [number, number]; readonly z: readonly [number, number] };
  /** About how far a point is into the rock, in metres; negative on the floor. */
  readonly depth: (x: number, z: number) => number;
  readonly walkable: (x: number, z: number) => boolean;
  /** The clearing a floor point belongs to. */
  readonly clearingAt: (x: number, z: number) => number;
}

/** How one ground's valley differs from the first's. */
export interface IShape {
  /** Metres on to the next clearing, and to the side of the last one. */
  readonly step: readonly [number, number];
  readonly swing: readonly [number, number];
  /** How often it swings back the other way, and how far to the side it may ever get. */
  readonly turn: number;
  readonly reach: number;
  /** Half the width of the way between clearings. */
  readonly way: readonly [number, number];
  /** Times the usual size of a clearing. */
  readonly broad: number;
  /** The clearings, by number, that a side valley leaves from; two or three when unsaid. */
  readonly sides?: readonly number[];
  /** The side valleys are joined to each other: a second road beside the first. */
  readonly joined: boolean;
  /** Rocks more, or fewer, to every clearing. */
  readonly rocky: number;
  /** Added to the share of kinnari in a pack. */
  readonly wild: number;
}
const VALLEY: IShape = {
  broad: 1,
  joined: false,
  reach: 22,
  rocky: 0,
  step: [13, 17],
  swing: [6, 13],
  turn: 0.7,
  way: [5.6, 7],
  wild: 0,
};

/** Trees kept round the plan, so the camera never sees past them. */
const MARGIN = 18;
/** How far the rim strays from the plain shape under it, and how long its bends are. */
const RAGGED = [
  [2.6, 6],
  [1.5, 2.6],
] as const;
const NODES = 7;
/** Half of the way that is always open down the middle, whatever the rim and the rocks do. */
const OPEN = 2;
/** Bodies are this wide, so a point closer to the rock than this is not somewhere to stand. */
const ELBOW = 0.4;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => MathUtils.smoothstep(t, 0, 1);

/** Metres from a point to a stretch of line. */
function toLine(x: number, z: number, a: IPoint, b: IPoint): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}

/** `last`: nothing lies beyond this one, so it has no way on. */
export function createForestMap(
  random: () => number,
  last = false,
  shape: Partial<IShape> = {},
): IForestMap {
  const lie = { ...VALLEY, ...shape };
  const between = (low: number, high: number): number => mix(low, high, random());
  const salt = between(0, 1000);
  const hash = (x: number, z: number): number => {
    const wild = Math.sin(x * 127.1 + z * 311.7 + salt) * 43758.5453;
    return wild - Math.floor(wild);
  };
  /** Smooth noise, -1 to 1. */
  const noise = (x: number, z: number): number => {
    const [cx, cz] = [Math.floor(x), Math.floor(z)];
    const [tx, tz] = [ease(x - cx), ease(z - cz)];
    const near = mix(hash(cx, cz), hash(cx + 1, cz), tx);
    return mix(near, mix(hash(cx, cz + 1), hash(cx + 1, cz + 1), tx), tz) * 2 - 1;
  };

  // The valley: always on toward the east, never straight.
  const nodes: IClearing[] = [{ radius: 9, x: -6, z: 0, zone: 1 }];
  let bend = random() < 0.5 ? 1 : -1;
  for (let index = 1; index < NODES; index += 1) {
    const last = nodes[index - 1] as IClearing;
    if (random() < lie.turn) bend = -bend;
    if (Math.abs(last.z + bend * 12) > lie.reach) bend = -bend;
    nodes.push({
      radius: (index === 3 ? 10 : between(6.4, 8.6) + index * 0.5) * lie.broad,
      x: last.x + between(...lie.step),
      z: last.z + bend * between(...lie.swing),
      zone: index === 3 ? 2 : 1,
    });
  }
  const paths: [IPoint, IPoint, number][] = nodes
    .slice(1)
    .map((node, index) => [nodes[index] as IClearing, node, between(...lie.way)]);
  // Side valleys that go nowhere, thrown to whichever side the main one bends away from.
  const pockets = (
    lie.sides ?? [1, 2, 4, 5].filter((index) => index % 2 === 0 || random() < 0.6)
  ).map((index): IClearing => {
    const from = nodes[index] as IClearing;
    const next = nodes[index + 1] as IClearing;
    const pocket: IClearing = {
      radius: between(6, 7.6),
      x: from.x + between(-4, 4),
      z: from.z - Math.sign(next.z - from.z) * between(17, 22),
      zone: 1,
    };
    paths.push([from, pocket, between(4.4, 5.4)]);
    return pocket;
  });
  if (lie.joined)
    for (const [index, pocket] of pockets.slice(1).entries())
      paths.push([pockets[index] as IClearing, pocket, lie.way[0]]);
  const end = nodes[NODES - 1] as IClearing;
  // The way on is a nook of its own, on the side the last side valley is not.
  const before = nodes[NODES - 2] as IClearing;
  const aside = Math.sign(end.z - before.z) || 1;
  const nook: IClearing = { radius: 6.5, x: end.x + 5, z: end.z + aside * 20, zone: 1 };
  if (!last) paths.push([end, nook, 4.8]);
  const temple: IClearing = { radius: 11, x: end.x + 31, z: end.z, zone: 3 };
  const door = { x: temple.x - 12, z: end.z };
  const neck = [{ x: end.x + 6, z: end.z }, { x: temple.x - 6, z: end.z }, 2.9] as const;
  const clearings = [...nodes, ...pockets, ...(last ? [] : [nook]), temple];

  /** Metres from a point to the middle of the nearest way. */
  const toWay = (x: number, z: number): number =>
    Math.min(...paths.map(([a, b]) => toLine(x, z, a, b)), toLine(x, z, neck[0], neck[1]));
  // Rocks to fight round: more of them the deeper it goes, all of them off the open way.
  const islands = [...nodes.slice(1), ...pockets].flatMap(({ radius, x, z }, index) =>
    Array.from({ length: 5 + Math.min(index, 5) + lie.rocky }, () => {
      const angle = random() * Math.PI * 2;
      const away = between(3.6, radius + 1.5);
      return {
        radius: between(0.7, 1.9),
        x: x + Math.cos(angle) * away,
        z: z + Math.sin(angle) * away,
      };
    }).filter((at) => toWay(at.x, at.z) > at.radius + OPEN + 0.4),
  );
  const start = nodes[0] as IClearing;
  const [second, third] = [nodes[2] as IClearing, nodes[3] as IClearing];
  const court = { x: mix(second.x, third.x, 0.3), z: mix(second.z, third.z, 0.3) };
  const rock = (x: number, z: number): number => {
    let into = Number.POSITIVE_INFINITY;
    for (const node of clearings)
      into = Math.min(into, Math.hypot(x - node.x, z - node.z) - node.radius);
    for (const [a, b, half] of paths) into = Math.min(into, toLine(x, z, a, b) - half);
    // Where masonry stands, and where every run begins, the rim keeps to its line.
    const gate = toLine(x, z, neck[0], neck[1]);
    const calm = Math.min(
      ease((Math.hypot(x - start.x, z - start.z) - 4) / 5),
      ease((gate - 3) / 5),
    );
    for (const [height, length] of RAGGED) into += noise(x / length, z / length) * height * calm;
    into = Math.min(
      into,
      gate - neck[2],
      Math.min(...paths.map(([a, b]) => toLine(x, z, a, b))) - OPEN,
    );
    for (const { radius, x: ix, z: iz } of islands) {
      const boulder = radius - Math.hypot(x - ix, z - iz);
      // Too far off to matter however ragged its edge is, as nearly all of them are.
      if (boulder + 0.7 > into) into = Math.max(into, boulder + noise(x / 1.7 + 9, z / 1.7) * 0.7);
    }
    return into;
  };

  // Sampled once, on a grid of metres: everything after this reads the grid.
  const xs = clearings.flatMap(({ radius, x }) => [x - radius, x + radius]);
  const zs = clearings.flatMap(({ radius, z }) => [z - radius, z + radius]);
  const west = Math.floor(Math.min(...xs)) - MARGIN;
  const north = Math.floor(Math.min(...zs)) - MARGIN;
  const columns = Math.ceil(Math.max(...xs)) + MARGIN - west;
  const rows = Math.ceil(Math.max(...zs)) + MARGIN - north;
  const grid = new Float32Array((columns + 1) * (rows + 1));
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1)
      grid[row * (columns + 1) + column] = rock(west + column, north + row);
  // Floor the noise left on the far side of the rim is nobody's: give it back to the rock.
  const reached = new Uint8Array(grid.length);
  const queue = [(start.z - north) * (columns + 1) + (start.x - west)];
  for (const at of queue)
    for (const next of [at - 1, at + 1, at - columns - 1, at + columns + 1]) {
      if (reached[next] !== 0 || (grid[next] ?? 1) >= 0) continue;
      reached[next] = 1;
      queue.push(next);
    }
  for (const [at, into] of grid.entries()) if (into < 0 && reached[at] === 0) grid[at] = 0.5;
  const sample = (column: number, row: number): number =>
    grid[
      Math.min(rows, Math.max(0, row)) * (columns + 1) + Math.min(columns, Math.max(0, column))
    ] ?? MARGIN;
  const depth = (x: number, z: number): number => {
    const [column, row] = [Math.floor(x - west), Math.floor(z - north)];
    const [tx, tz] = [x - west - column, z - north - row];
    return mix(
      mix(sample(column, row), sample(column + 1, row), tx),
      mix(sample(column, row + 1), sample(column + 1, row + 1), tx),
      tz,
    );
  };
  const walkable = (x: number, z: number): boolean => depth(x, z) < -ELBOW;

  const spawns: ISpawn[] = [];
  const pack = (clearing: number, at: IPoint, size: number, wild: number): void => {
    const spin = random() * Math.PI * 2;
    for (let index = 0; index < size; index += 1) {
      const angle = spin + (index / size) * Math.PI * 2;
      const [x, z] = [at.x + Math.cos(angle) * 2.2, at.z + Math.sin(angle) * 2.2];
      const beast = random() < wild + lie.wild ? "kinnari" : "vanara";
      if (walkable(x, z)) spawns.push({ beast, boss: false, clearing, x, z });
    }
  };
  clearings.forEach((clearing, index) => {
    // The way in has its own two, and the last stretch before the court is left quiet.
    if (index === 0 || index === 2 || clearing === nook) return;
    if (clearing === temple) {
      spawns.push({ beast: "yaksha", boss: true, clearing: index, x: temple.x + 3, z: temple.z });
      for (const side of [-1, 1])
        spawns.push({
          beast: "kinnari",
          boss: false,
          clearing: index,
          x: temple.x + 4.5,
          z: temple.z + side * 4,
        });
      return;
    }
    const deep = Math.min(index, NODES);
    pack(
      index,
      clearing,
      clearing.zone === 2 ? 3 : 2 + Math.floor(random() * 2.5),
      clearing.zone === 2 ? 1 : deep * 0.08,
    );
    // Past the court, stragglers walk the narrows too.
    const next = nodes[index + 1];
    if (index > 2 && next !== undefined)
      pack(
        index,
        { x: mix(clearing.x, next.x, 0.5), z: mix(clearing.z, next.z, 0.5) },
        1 + Math.floor(random() * 2),
        0.2,
      );
  });

  /** The last open step from a point along x and z, looking back the way it came. */
  const wayOut = (from: IPoint, dx: number, dz: number): IExit => {
    let away = 0;
    while (depth(from.x + dx * (away + 0.25), from.z + dz * (away + 0.25)) < -1.3) away += 0.25;
    return { facing: Math.atan2(-dx, -dz), x: from.x + dx * away, z: from.z + dz * away };
  };
  const { x: tx, z: tz } = temple;
  const shrines: IShrine[] = [
    { waypoint: true, x: -2.4, z: 3.6 },
    { waypoint: false, ...court },
    { waypoint: false, x: door.x - 3.5, z: door.z },
    ...[nodes[1], nodes[4], pockets[0]].flatMap((at) =>
      at === undefined ? [] : [{ waypoint: false, x: at.x, z: at.z }],
    ),
  ];
  return {
    bounds: { x: [west, west + columns], z: [north, north + rows] },
    clearingAt: (x, z) => {
      const into = clearings.map((at) => Math.hypot(x - at.x, z - at.z) - at.radius);
      return into.indexOf(Math.min(...into));
    },
    clearings,
    depth,
    door,
    exits: {
      back: wayOut({ x: -9, z: 0 }, -1, 0),
      ...(last ? {} : { onward: wayOut(nook, 0, aside) }),
    },
    pillars: [-2, -1, 1, 2].flatMap((step) => [
      { x: tx + step * 3.4, z: tz - 9 + Math.abs(step) * 1.4 },
      { x: tx + step * 3.4, z: tz + 9 - Math.abs(step) * 1.4 },
    ]),
    rim: trace(sample, columns, rows, west, north),
    shrines,
    spawns,
    walkable,
  };
}

/** Follow the zero of a grid of depths into closed lines, longest first (marching squares). */
function trace(
  sample: (column: number, row: number) => number,
  columns: number,
  rows: number,
  west: number,
  north: number,
): IPoint[][] {
  // A crossing is named by the grid edge it lies on, so neighbouring cells agree on it exactly.
  const points = new Map<string, IPoint>();
  const next = new Map<string, string>();
  const cross = (c0: number, r0: number, c1: number, r1: number): string => {
    const [a, b] = [sample(c0, r0), sample(c1, r1)];
    const name = `${Math.min(c0, c1)},${Math.min(r0, r1)},${c0 === c1 ? "z" : "x"}`;
    const t = a / (a - b);
    points.set(name, { x: west + mix(c0, c1, t), z: north + mix(r0, r1, t) });
    return name;
  };
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const corners = [
        [column, row],
        [column + 1, row],
        [column + 1, row + 1],
        [column, row + 1],
      ] as const;
      const open = corners.map(([c, r]) => sample(c, r) < 0);
      const [enter, leave]: [string[], string[]] = [[], []];
      for (let side = 0; side < 4; side += 1) {
        const [a, b] = [corners[side], corners[(side + 1) % 4]] as [
          readonly [number, number],
          readonly [number, number],
        ];
        if (open[side] === open[(side + 1) % 4]) continue;
        (open[side] === true ? leave : enter).push(cross(a[0], a[1], b[0], b[1]));
      }
      // Two crossings each way is a saddle; pairing them in order keeps every line closed.
      leave.forEach((from, index) => next.set(from, enter[index] as string));
    }
  const lines: IPoint[][] = [];
  while (next.size > 0) {
    const line: IPoint[] = [];
    let at = next.keys().next().value;
    while (at !== undefined && next.has(at)) {
      line.push(points.get(at) as IPoint);
      const after = next.get(at);
      next.delete(at);
      at = after;
    }
    lines.push(line);
  }
  return lines.sort((a, b) => b.length - a.length);
}
