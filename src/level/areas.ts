// The hunting grounds in order, each one a gate beyond the last. Names and numbers only: the scene
// walks between them and the UI lists them.

import { createRandom } from "@threenative/core";
import type { Beast } from "../render/costumes.js";
import type { Body, Growth, IPaint } from "../render/creatures.js";
import type { Plant } from "../render/forest.js";
import type { IShape } from "./forest-map.js";

/** A colour as multipliers of what is already there, red, green, blue. One is no change. */
export type Tint = readonly [number, number, number];

/** One kind of beast: what it is called, what it looks like, and how it fights. */
export interface IKind extends IPaint {
  readonly name: string;
  /** A body of its own; without one it is the usual fighter, dyed `hide`. */
  readonly body?: Body;
  readonly size?: number;
  /** Times the usual walking speed. */
  readonly pace?: number;
  /** It throws something of this colour from afar. */
  readonly spit?: number;
  /** Its blows and its spit poison. */
  readonly venom?: boolean;
}

export interface IBiome {
  /** Who lives here: the rank and file, the guard of the court, the lord of the temple. */
  readonly beasts?: Readonly<Record<Beast, IKind>>;
  /** What the edge of the forest, its court and its temple are called here. */
  /** The light in the gates that lead here. */
  readonly aura: number;
  readonly places: readonly [string, string, string];
  /** The colour laid over the leaf litter. */
  readonly tint: number;
  /** The ground is bare and wears `tint` alone: snow, not leaves. */
  readonly bare?: boolean;
  /** Laid over the rock and the masonry. */
  readonly stone?: number;
  /** Laid over every leaf. */
  readonly leaf?: Tint;
  /** How many times the usual of each plant grows here. */
  readonly growth?: Readonly<Partial<Record<Plant, number>>>;
  /** Leaves that go their own way. */
  readonly leaves?: Readonly<Partial<Record<Plant, Tint>>>;
  /** Pools on the floor that hurt whoever stands in them. */
  readonly pools?: { readonly color: number; readonly said: string };
  /** What glows round the clearings in place of the lotuses, and its colours. */
  readonly growths?: IPaint & { readonly body: Growth; readonly glow: number };
  /** Glowing lotuses round each clearing; one when unsaid. */
  readonly lotuses?: number;
  /** The sun's colour, and how much of the open sky's fill is left. */
  readonly light?: { readonly sun: Tint; readonly sky: number };
  /** What hangs in the air all over it, beside the fireflies. */
  readonly air?: {
    readonly kind: "bubbles" | "embers" | "rain" | "snow";
    readonly color: number;
    readonly size: number;
    readonly amount: number;
  };
  /** The lie of the valley. */
  readonly shape?: Partial<IShape>;
}
export interface IArea extends IBiome {
  readonly power: number;
}

/** The biomes. The hunt always starts in the first and ends on the last; between, it shuffles. */
const BIOMES: readonly IBiome[] = [
  { aura: 0x6fdc8c, places: ["ชายป่าหิมพานต์", "ลานกินรี", "วิหารพญายักษ์"], tint: 0x8fae7c },
  // A swamp full of islets, and the naga's red lights rising out of it.
  {
    beasts: {
      vanara: {
        body: "serpent",
        hide: 0x3f8f4a,
        mark: 0xd8c050,
        name: "งูเขียว",
        pace: 1.15,
        size: 0.85,
        venom: true,
      },
      kinnari: {
        body: "serpent",
        glow: 0xff3050,
        hide: 0x1f6f80,
        mark: 0xe0b040,
        name: "นาคี",
        size: 1.15,
        spit: 0x40e0ff,
      },
      yaksha: {
        body: "serpent",
        glow: 0xff3040,
        hide: 0x146048,
        mark: 0xffc840,
        name: "พญานาค",
        size: 1.75,
        spit: 0x40ffd0,
      },
    },
    air: { amount: 26, color: 0xff4f6a, kind: "embers", size: 1.5 },
    growth: { bamboo: 0, banana: 2.2, elephantear: 2, jacaranda: 0, kapok: 1.5, log: 4 },
    leaf: [0.7, 1, 1.1],
    light: { sun: [0.45, 0.75, 0.85], sky: 1.1 },
    aura: 0x2fe0b8,
    places: ["ดงนาคี", "ลานนาคี", "วิหารร้างกลางหนอง"],
    shape: { broad: 1.2, rocky: 9, way: [6.5, 8] },
    stone: 0x7f9c94,
    tint: 0x3d7f94,
  },
  // A dry gorge: straight, tight, all rock and yellow grass.
  {
    beasts: {
      vanara: {
        body: "scorpion",
        glow: 0xffa040,
        hide: 0xb07a3c,
        mark: 0x5a3818,
        name: "แมงป่องหิน",
      },
      kinnari: {
        body: "lion",
        hide: 0xd8a050,
        mane: 0x8a3c18,
        mark: 0x3a2010,
        name: "ราชสีห์",
        pace: 1.25,
        size: 1.1,
      },
      yaksha: { hide: 0xa08a70, name: "ยักษ์ศิลา" },
    },
    growth: {
      bamboo: 0,
      banana: 0,
      elephantear: 0.1,
      jacaranda: 0,
      kapok: 0,
      lushgrass: 2.2,
      rock: 3,
      treefernling: 0.3,
    },
    leaf: [2.4, 1.35, 0.7],
    light: { sun: [1.2, 1, 0.72], sky: 0.9 },
    aura: 0xffa640,
    places: ["เชิงเขาไกรลาส", "ลานราชสีห์", "วิหารเชิงเขา"],
    shape: {
      broad: 0.75,
      rocky: 1,
      sides: [1, 3, 5],
      step: [15, 19],
      swing: [1, 4],
      way: [4.4, 5.2],
    },
    stone: 0xe0b98a,
    tint: 0xc9aa78,
  },
  // One wide meadow of jacarandas in flower, and their petals coming down.
  {
    beasts: {
      vanara: {
        body: "bee",
        hide: 0xf0b428,
        mane: 0xd8e6ff,
        mark: 0x241a14,
        name: "ผึ้งหลวง",
        pace: 1.2,
        venom: true,
      },
      kinnari: { hide: 0xffa0d0, name: "นารีผล", spit: 0xff70c0 },
      yaksha: { hide: 0xf090c8, name: "ยักษ์บุปผา", spit: 0xff90d8 },
    },
    air: { amount: 120, color: 0xd58cff, kind: "snow", size: 0.5 },
    growth: { bamboo: 0, banana: 0.4, bromeliad: 4, jacaranda: 4, kapok: 0 },
    light: { sun: [1.15, 0.95, 1.05], sky: 1 },
    aura: 0xff6fc4,
    places: ["ดงนารีผล", "ลานนารีผล", "วิหารบุปผา"],
    shape: { broad: 1.4, sides: [], step: [12, 14], swing: [3, 7], way: [9, 11], wild: 0.15 },
    tint: 0xb39c9e,
  },
  // Crooked lanes that split and meet again between walls of bamboo, under rain.
  {
    beasts: {
      vanara: {
        body: "tiger",
        hide: 0xd07a28,
        mark: 0x20140e,
        name: "เสือโคร่ง",
        pace: 1.25,
        size: 0.95,
      },
      kinnari: { hide: 0x78b070, name: "ผีกองกอย", pace: 1.2 },
      yaksha: {
        body: "tiger",
        glow: 0x80ff60,
        hide: 0xe8e0d0,
        mark: 0x18181c,
        name: "พญาเสือสมิง",
        pace: 1.2,
        size: 1.6,
      },
    },
    air: { amount: 420, color: 0xbfd8e6, kind: "rain", size: 0.02 },
    growth: { bamboo: 7, banana: 0.3, jacaranda: 0, kapok: 0, treefernling: 0.7 },
    light: { sun: [0.3, 0.4, 0.42], sky: 0.85 },
    aura: 0x7fe06a,
    places: ["เวฬุวันสายฝน", "ลานผีกองกอย", "วิหารเสือสมิง"],
    shape: {
      broad: 0.72,
      joined: true,
      sides: [1, 2, 3, 4, 5],
      swing: [9, 13],
      way: [2.8, 3.4],
      wild: 0.1,
    },
    stone: 0x8fa89a,
    tint: 0x6f8f62,
  },
  // Red kapoks on burnt ground: two roads round a waste of rock, embers in the air.
  {
    pools: { color: 0xff4a10, said: "ลาวาลวกเท้า" },
    beasts: {
      vanara: {
        body: "lion",
        glow: 0xff7020,
        hide: 0x2c1a18,
        mane: 0xd8481c,
        mark: 0x140c0c,
        name: "หมาไฟ",
        pace: 1.2,
        size: 0.9,
      },
      kinnari: {
        body: "bird",
        glow: 0xfff080,
        hide: 0xe0501c,
        mark: 0xffb030,
        name: "วิหคเพลิง",
        size: 1.1,
        spit: 0xff6a1c,
      },
      yaksha: { hide: 0xe05030, name: "ยักษ์เพลิง", spit: 0xff5a14 },
    },
    air: { amount: 90, color: 0xff7a2a, kind: "embers", size: 0.6 },
    growth: {
      bamboo: 0,
      banana: 0,
      bromeliad: 3,
      elephantear: 0.15,
      jacaranda: 0,
      kapok: 5,
      log: 4,
      lushgrass: 0.35,
      rock: 2.5,
      treefernling: 0.25,
    },
    leaf: [3.4, 0.75, 0.3],
    light: { sun: [1.25, 0.6, 0.32], sky: 1.7 },
    lotuses: 0,
    aura: 0xff5a1e,
    places: ["ป่างิ้วไฟ", "ลานวิหคเพลิง", "วิหารเถ้าถ่าน"],
    shape: { joined: true, rocky: 3, sides: [1, 3, 5], swing: [4, 8], wild: 0.2 },
    stone: 0x8a6458,
    tint: 0x8c6a5c,
  },
  // Night: round halls strung on narrow necks, lit by lotuses and lamps.
  {
    beasts: {
      vanara: { body: "krasue", glow: 0xff2838, hide: 0xd8c4a8, name: "กระสือ", pace: 1.1 },
      kinnari: { hide: 0x80a8ff, name: "ผีพราย", spit: 0x80a0ff },
      yaksha: { hide: 0x5868b8, name: "ยักษ์ราตรี" },
    },
    growth: { bamboo: 0, elephantear: 1.6, jacaranda: 0.5, kapok: 1.5 },
    light: { sun: [0.38, 0.56, 1.1], sky: 1.1 },
    lotuses: 5,
    aura: 0x8a6aff,
    places: ["ป่าบัวราตรี", "ลานผีพราย", "วิหารจันทร์ดับ"],
    shape: {
      broad: 1.1,
      sides: [2, 4, 5],
      step: [18, 21],
      swing: [8, 12],
      way: [2.6, 3],
      wild: 0.25,
    },
    tint: 0x7fa39a,
  },
  // The sea round the world mountain: pale sand, kelp, coral, light rippling over the floor.
  {
    beasts: {
      vanara: { body: "crab", hide: 0xd8502c, mark: 0xf0c090, name: "ปูหิน" },
      kinnari: {
        body: "jelly",
        glow: 0xff80e0,
        hide: 0x8878e8,
        mark: 0xc8b0ff,
        name: "แมงกะพรุน",
        pace: 0.8,
        spit: 0xe080ff,
        venom: true,
      },
      yaksha: {
        body: "crab",
        glow: 0x60ffe0,
        hide: 0x2c6ca8,
        mark: 0xf0c060,
        name: "พญาปู",
        size: 1.75,
      },
    },
    air: { amount: 90, color: 0xbfefff, kind: "bubbles", size: 0.05 },
    bare: true,
    growths: { body: "coral", glow: 0xff7ab0, hide: 0xd8485c, mark: 0xf0a878 },
    growth: {
      bamboo: 4,
      banana: 0,
      bromeliad: 9,
      elephantear: 0.25,
      jacaranda: 0,
      kapok: 0,
      log: 0,
      lushgrass: 0.6,
      rock: 2,
      treefernling: 0.7,
    },
    leaf: [0.35, 0.9, 0.7],
    leaves: { bromeliad: [5, 1.1, 1.6], treefernling: [2.6, 0.7, 2.4] },
    light: { sun: [0.2, 0.5, 0.75], sky: 0.75 },
    lotuses: 3,
    aura: 0x35c8ff,
    places: ["ทะเลสีทันดร", "ลานปะการัง", "วิหารใต้สมุทร"],
    shape: { broad: 1.3, rocky: 4, sides: [1, 2, 4], swing: [9, 14], way: [7, 9], wild: 0.15 },
    stone: 0x6f9cb0,
    tint: 0x8fb0a8,
  },
  // Under the earth: no sun, no leaf, crooked tunnels, and what light the crystals give.
  {
    beasts: {
      vanara: {
        body: "bat",
        glow: 0xff5030,
        hide: 0x4a3844,
        mark: 0x241a22,
        name: "ค้างคาวผี",
        pace: 1.3,
      },
      kinnari: {
        body: "spider",
        glow: 0x60ff90,
        hide: 0x4c4038,
        mark: 0x9a8060,
        name: "แมงมุมถ้ำ",
        spit: 0xd8ffd8,
        venom: true,
      },
      yaksha: {
        body: "spider",
        glow: 0xff3030,
        hide: 0x2a2028,
        mark: 0xb02828,
        name: "แม่แมงมุม",
        size: 1.7,
        spit: 0xc0ffc0,
        venom: true,
      },
    },
    bare: true,
    growths: { body: "crystal", glow: 0x38c8ff, hide: 0x6a6460 },
    growth: {
      bamboo: 0,
      banana: 0,
      bromeliad: 0,
      elephantear: 0,
      jacaranda: 0,
      kapok: 0,
      log: 0.5,
      lushgrass: 0,
      rock: 4,
      treefernling: 0,
    },
    light: { sun: [0.16, 0.2, 0.32], sky: 0.95 },
    lotuses: 4,
    aura: 0x4a8cff,
    places: ["ถ้ำบาดาล", "โถงผลึก", "วิหารใต้พิภพ"],
    shape: {
      broad: 0.8,
      joined: true,
      reach: 30,
      rocky: 1,
      sides: [1, 2, 4, 5],
      step: [11, 13],
      swing: [13, 18],
      way: [3, 3.6],
      wild: 0.15,
    },
    stone: 0x8a8078,
    tint: 0x6a5a4c,
  },
  // A sick wood: pools of venom between the paths, and spores in the air.
  {
    beasts: {
      vanara: {
        body: "toad",
        glow: 0xc8ff40,
        hide: 0x5c7a2c,
        mark: 0xa8b860,
        name: "คางคกพิษ",
        venom: true,
      },
      kinnari: {
        body: "scorpion",
        glow: 0xb0ff30,
        hide: 0x5a3070,
        mark: 0x281838,
        name: "แมงป่องพิษ",
        spit: 0xa0ff30,
        venom: true,
      },
      yaksha: {
        body: "toad",
        glow: 0xd0ff30,
        hide: 0x4a3860,
        mark: 0x90b040,
        name: "พญาคางคก",
        size: 1.9,
        spit: 0xa0ff30,
        venom: true,
      },
    },
    air: { amount: 60, color: 0xa8ff40, kind: "embers", size: 0.7 },
    growths: { body: "mushroom", glow: 0x8aff28, hide: 0x7a3a98, mark: 0xb8a888 },
    growth: {
      bamboo: 0,
      banana: 0.4,
      bromeliad: 5,
      elephantear: 1.3,
      jacaranda: 0,
      kapok: 2,
      log: 5,
    },
    leaf: [1.5, 0.95, 0.35],
    leaves: { bromeliad: [2.4, 0.4, 3.2] },
    light: { sun: [0.62, 0.72, 0.28], sky: 0.75 },
    lotuses: 2,
    aura: 0xa2ff2a,
    places: ["ดงพิษอสรพิษ", "ลานแมงป่อง", "วิหารพิษร้าง"],
    pools: { color: 0x7aff18, said: "เหยียบบ่อพิษ" },
    shape: { broad: 1.15, joined: true, rocky: 5, sides: [2, 4], swing: [3, 6], wild: 0.1 },
    stone: 0x8c8a78,
    tint: 0x6a6440,
  },
  // The summit: a trail that climbs back and forth through the snow, and hardly a tree.
  {
    beasts: {
      vanara: { hide: 0xd8ecff, name: "วานรเผือก", pace: 1.2 },
      kinnari: {
        body: "lion",
        glow: 0x60d0ff,
        hide: 0xe8eef6,
        mane: 0x8ab8e0,
        mark: 0x506880,
        name: "หิมสีหะ",
        pace: 1.2,
        size: 1.15,
        spit: 0x90e0ff,
      },
      yaksha: { hide: 0x90c8ff, name: "ยักษ์น้ำแข็ง", spit: 0x90e0ff },
    },
    air: { amount: 260, color: 0xffffff, kind: "snow", size: 0.4 },
    bare: true,
    growth: {
      bamboo: 0,
      banana: 0,
      bromeliad: 0,
      elephantear: 0,
      jacaranda: 0.3,
      kapok: 0,
      lushgrass: 0.15,
      rock: 2,
      treefernling: 0.12,
    },
    leaf: [4, 3.2, 7],
    light: { sun: [0.55, 0.66, 0.9], sky: 0.7 },
    aura: 0xbfe4ff,
    places: ["ยอดเขาไกรลาส", "ลานหิมสีหะ", "วิหารยอดฟ้า"],
    shape: {
      broad: 0.9,
      reach: 99,
      sides: [],
      step: [12, 14],
      swing: [22, 27],
      turn: 1,
      way: [4.4, 5.2],
      wild: 0.35,
    },
    stone: 0xc2d0e0,
    tint: 0xb9c6d8,
  },
];
/**
 * How much more the beasts take, deal and teach, ground by ground whatever the biome. Kept under
 * 2.8: past that the giant's slam (25) fells a shaman (70) from full life, and life never grows.
 */
const POWER = [1, 1.35, 1.6, 1.8, 1.95, 2.1, 2.25, 2.4, 2.5, 2.65, 2.75] as const;
/** The light in the gates that lead home. */
export const CAMP_AURA = 0xffb84f;
export const GROUNDS = POWER.length;

/** The grounds of one hunt in the order it meets them: the same every time it is asked. */
export function groundsOf(hunt: number): readonly IArea[] {
  const random = createRandom(6101 + hunt * 7919);
  const between = BIOMES.slice(1, -1);
  for (let index = between.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [between[index], between[other]] = [between[other] as IBiome, between[index] as IBiome];
  }
  return [...BIOMES.slice(0, 1), ...between, ...BIOMES.slice(-1)].map((biome, index) => ({
    ...biome,
    power: POWER[index] ?? 1,
  }));
}

/** What a ground's shrines are called, by their place in the plan; the first is the waypoint. */
export const shrineName = (area: IArea | undefined, shrine: number): string =>
  ["ยันต์ทางไกล", area?.places[1] ?? "", `หน้า${area?.places[2] ?? ""}`, "ปากทาง", "กลางหุบ", "หุบลับ"][
    shrine
  ] ?? "จุดบันทึก";
