/** The five playable classes. Numbers and words only: `render/costumes.ts` owns how each one looks. */
export const HERO_IDS = ["swordsman", "archer", "musketeer", "shaman", "immortal"] as const;
export type HeroId = (typeof HERO_IDS)[number];

export interface IShotSpec {
  readonly speed: number;
  readonly range: number;
  /** Metres around the impact that also take the hit. */
  readonly splash?: number;
}

/** What a class calls with V and rides. */
export type Steed = "buffalo" | "deer" | "elephant" | "sming";
/**
 * Like Twilight Princess's horse, a mount has a high cap, a gentle start and a turn of its own
 * (zeldaret/tp src/d/actor/d_a_horse.cpp:171, :183, :157), tuned down to a forest's clearings.
 */
export interface IMount {
  readonly steed: Steed;
  /** Its sculpted body, under `assets/`. */
  readonly model: string;
  readonly label: string;
  /** Times the class's own walking speed. */
  readonly haste: number;
  /** How quickly it reaches its speed, and its heading, per second. */
  readonly grip: number;
  readonly turn: number;
}

export interface IStroke {
  readonly clip: string;
  /** Seconds into the action when the blade crosses the front of the figure or the shot leaves. */
  readonly contact: number;
  /** The way a blade sweeps: 1 toward the figure's left, -1 toward its right. */
  readonly sweep?: 1 | -1;
}

export interface IHero {
  readonly label: string;
  readonly blurb: string;
  readonly weapon: string;
  readonly skill: string;
  readonly skillBlurb: string;
  readonly health: number;
  readonly mana: number;
  readonly speed: number;
  readonly damage: number;
  /** Seconds one attack takes. */
  readonly swing: number;
  /** This class can leave the ground. */
  readonly flies?: true;
  /** The animal this class calls. */
  readonly rides?: IMount;
  /** The right button calls one shot at a time; the lot leaves together when there are this many. */
  readonly gathers?: number;
  /** Omitted for a melee class. */
  readonly shot?: IShotSpec;
  /** `attack` lists the strokes of a combo, played in turn. */
  readonly clips: {
    readonly ability: IStroke;
    readonly attack: readonly IStroke[];
    readonly idle: string;
  };
}

export const HEROES: Readonly<Record<HeroId, IHero>> = {
  swordsman: {
    label: "นักดาบ",
    blurb: "ดาบคู่สายอยุธยา ประชิดตัว ฟันกวาดเป็นวง กด V เรียกควายมาขี่",
    weapon: "ดาบคู่",
    skill: "เพลงดาบเดือด",
    skillBlurb: "ฟันรอบทิศและเพิ่มพลังโจมตี",
    health: 100,
    mana: 70,
    speed: 4.8,
    damage: 12,
    swing: 0.8,
    rides: {
      steed: "buffalo",
      model: "wilds/buffalo.glb",
      label: "ควาย",
      haste: 1.6,
      grip: 5,
      turn: 7,
    },
    clips: {
      ability: { clip: "Sword_Regular_C", contact: 0.08, sweep: 1 },
      attack: [
        { clip: "Sword_Regular_A", contact: 0.16, sweep: -1 },
        { clip: "Sword_Regular_B", contact: 0.36, sweep: -1 },
      ],
      idle: "Idle_Loop",
    },
  },
  archer: {
    label: "นักธนู",
    blurb: "พรานไพร เคลื่อนที่ไว ยิงถี่จากระยะไกล กด V เรียกกวางทองมาขี่",
    weapon: "ธนูไม้ไผ่",
    skill: "ศรเจ็ดดอก",
    skillBlurb: "ยิงลูกศรเจ็ดดอกเป็นรูปพัด",
    health: 80,
    mana: 90,
    speed: 5.4,
    damage: 11,
    swing: 0.5,
    rides: {
      steed: "deer",
      model: "wilds/deer.glb",
      label: "กวางทอง",
      haste: 1.7,
      grip: 7,
      turn: 9,
    },
    shot: { range: 14, speed: 24 },
    clips: {
      ability: { clip: "Bow_Shoot", contact: 0.29 },
      attack: [{ clip: "Bow_Shoot", contact: 0.2 }],
      idle: "Idle_Loop",
    },
  },
  musketeer: {
    label: "นักปืนคาบศิลา",
    blurb: "กระสุนหนักหน่วง แต่ต้องบรรจุดินปืนใหม่ทุกนัด กด V เรียกช้างศึกมาขี่",
    weapon: "ปืนคาบศิลา",
    skill: "กระสุนปราย",
    skillBlurb: "ยิงลูกปรายหกเม็ดในระยะใกล้",
    health: 90,
    mana: 80,
    speed: 4.4,
    damage: 34,
    swing: 1.3,
    rides: {
      steed: "elephant",
      model: "wilds/elephant.glb",
      label: "ช้างศึก",
      haste: 1.45,
      grip: 3,
      turn: 4,
    },
    shot: { range: 18, speed: 60 },
    clips: {
      ability: { clip: "Rifle_Shoot", contact: 0.15 },
      attack: [{ clip: "Rifle_Shoot", contact: 0.15 }],
      idle: "Rifle_Idle",
    },
  },
  shaman: {
    label: "หมอผี",
    blurb: "ผู้เรียกวิญญาณ ดวงไฟผีระเบิดโดนศัตรูรอบข้าง กด V เรียกเสือสมิงมาขี่",
    weapon: "มนตร์อาคม",
    skill: "หมอกพิษอาคม",
    skillBlurb: "ปล่อยหมอกพิษกัดกินศัตรูสี่วินาที",
    health: 70,
    mana: 140,
    speed: 4.6,
    damage: 14,
    swing: 0.7,
    rides: {
      steed: "sming",
      model: "wilds/sming.glb",
      label: "เสือสมิง",
      haste: 1.65,
      grip: 6,
      turn: 8,
    },
    shot: { range: 12, speed: 13, splash: 1.6 },
    clips: {
      ability: { clip: "Spell_Simple_Shoot", contact: 0.25 },
      attack: [{ clip: "Spell_Simple_Shoot", contact: 0.25 }],
      idle: "Idle_Loop",
    },
  },
  immortal: {
    label: "เซียนกระบี่",
    blurb: "นักบำเพ็ญเพียรผู้ขี่กระบี่เหินฟ้า กด V บินข้ามศัตรูและซากหิน คลิกขวาสะสมกระบี่",
    weapon: "กระบี่เหิน",
    skill: "แปดกระบี่ล่าวิญญาณ",
    skillBlurb: "กระบี่แปดเล่มพุ่งหาศัตรูรอบตัว",
    health: 75,
    mana: 120,
    speed: 4.7,
    damage: 12,
    swing: 0.6,
    flies: true,
    gathers: 6,
    shot: { range: 13, speed: 20 },
    clips: {
      ability: { clip: "Spell_Simple_Shoot", contact: 0.25 },
      attack: [{ clip: "Spell_Simple_Shoot", contact: 0.2 }],
      idle: "Idle_Loop",
    },
  },
};

export function isHeroId(value: string): value is HeroId {
  return (HERO_IDS as readonly string[]).includes(value);
}
