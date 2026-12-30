// Where everything in the camp stands, in metres. Numbers and words only: the scene builds from it
// and the HUD draws its map from it.

/** The walkable ground, clockwise from the north-west: a yard, a gate to the north-east, a pier west. */
export const OUTLINE = [
  [-4.5, -5],
  [-1, -8.6],
  [3, -8.2],
  [8, -6.8],
  [10.5, -4.5],
  [13.8, -7.6],
  [15.4, -5.6],
  [11.9, -1.8],
  [13.6, 5.5],
  [11.5, 9.3],
  [5.5, 10.8],
  [1, 8.4],
  [-4, 8.2],
  [-14, 9.8],
  [-14.4, 7.6],
  [-4, 5.9],
  [-5.4, 1.8],
  [-6.8, -1.5],
] as const;
/** Edges of the outline by the index they start at: the gate's mouth, and the two sides of the pier. */
export const GATE_EDGE = 5;
export const PIER_EDGES: ReadonlySet<number> = new Set([12, 13, 14]);

export const CAMP_NAME = "ค่ายบัวทิพย์";
export const CAMP_SPAWN = { x: 3, y: 0.78, z: 5.4 } as const;
/** Just inside the gate, for whoever walks home through it. */
export const CAMP_GATE = { x: 12, y: 0.78, z: -4 } as const;
export const FIRE = { x: 4, z: 0 } as const;

/** Outside the fence: x, z, and the way each hut faces. */
export const HUTS = [
  [-8.4, -6.2, 0.75],
  [1.4, -12, 0.05],
  [8.2, -10.6, -0.35],
  [-10.6, 0.4, 1.3],
] as const;

export const FOLK = ["smith", "healer", "gambler", "huntress", "hermit"] as const;
export type Folk = (typeof FOLK)[number];
/** The last three are only out in the forest: a checkpoint, and the ways between grounds. */
export type SpotId =
  | Folk
  | "stash"
  | "waypoint"
  | "well"
  | "gate"
  | "checkpoint"
  | "back"
  | "onward";

export interface ISpot {
  readonly label: string;
  /** What the map and the label say it is for. */
  readonly role: string;
  readonly x: number;
  readonly z: number;
  /** Quests that must be done before this one comes to the camp. */
  readonly after: number;
}

export const SPOTS: Readonly<Record<SpotId, ISpot>> = {
  smith: { after: 0, label: "ลุงมั่น", role: "ช่างตีดาบ", x: 0.6, z: 3.4 },
  healer: { after: 1, label: "แม่ชบา", role: "หมอยา", x: -2.4, z: 4.8 },
  gambler: { after: 1, label: "เจ้าแกละ", role: "นักเสี่ยงโชค", x: -4.1, z: -1.7 },
  huntress: { after: 2, label: "นางไพร", role: "พรานนำทาง", x: 6.4, z: -3.6 },
  hermit: { after: 3, label: "ฤๅษีตาไฟ", role: "ผู้อ่านยันต์", x: 9.9, z: -1 },
  stash: { after: 0, label: "หีบสมบัติ", role: "ฝากของ", x: -0.6, z: -4.2 },
  waypoint: { after: 0, label: "ยันต์ทางไกล", role: "เดินทาง", x: 3, z: 8 },
  well: { after: 0, label: "บ่อน้ำทิพย์", role: "เติมชีวิต มนตรา และขวดยา", x: 10.4, z: 4.6 },
  gate: { after: 0, label: "ชายป่าหิมพานต์", role: "ออกจากค่าย", x: 13.4, z: -5.4 },
  checkpoint: { after: Infinity, label: "จุดบันทึก", role: "เดินทางในแผนที่นี้", x: 0, z: 0 },
  back: { after: Infinity, label: "ทางกลับ", role: "ออกจากแผนที่", x: 0, z: 0 },
  onward: { after: Infinity, label: "ทางไปต่อ", role: "ออกจากแผนที่", x: 0, z: 0 },
};
export const SPOT_IDS = Object.keys(SPOTS) as SpotId[];

/** Inside the outline? `margin` metres of slack: positive keeps clear of it. */
export function nearCamp(x: number, z: number, margin: number): boolean {
  let inside = false;
  let closest = Number.POSITIVE_INFINITY;
  OUTLINE.forEach(([ax, az], index) => {
    const [bx, bz] = OUTLINE[(index + 1) % OUTLINE.length] ?? [ax, az];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2);
    const t = Math.min(1, Math.max(0, along));
    closest = Math.min(closest, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  });
  return inside || closest < margin;
}
