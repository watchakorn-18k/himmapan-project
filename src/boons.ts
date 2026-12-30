// What a giant leaves behind: one blessing of three, carried until the hero falls. They stack.
import { createRandom } from "@threenative/core";

export const BOONS = {
  balm: { effect: "น้ำมนต์ฟื้นชีวิตเพิ่ม 50%", name: "มือหมอเทวดา", step: 0.5 },
  hide: { effect: "โดนโจมตีเบาลง 15%", name: "หนังเหนียว", step: 0.85 },
  might: { effect: "ทุกการโจมตีแรงขึ้น 25%", name: "เขี้ยวพยัคฆ์", step: 0.25 },
  purse: { effect: "ได้เบี้ยเพิ่ม 50%", name: "กุมารเรียกทรัพย์", step: 0.5 },
  spring: { effect: "มนตราฟื้นเร็วขึ้น 60%", name: "ตาน้ำมนตรา", step: 0.6 },
  thirst: { effect: "ปราบศัตรูแล้วฟื้นชีวิต 6", name: "กระหายศึก", step: 6 },
  wind: { effect: "เดินเร็วขึ้น 10%", name: "เท้าลมกรด", step: 0.1 },
} as const;
export type BoonId = keyof typeof BOONS;
const IDS = Object.keys(BOONS) as BoonId[];

const held = (boons: readonly BoonId[], id: BoonId): number =>
  boons.filter((boon) => boon === id).length;
/** What a boon adds up to over all of its copies; nothing without one. */
export const sumOf = (boons: readonly BoonId[], id: BoonId): number =>
  held(boons, id) * BOONS[id].step;
/** The share of a blow that still gets through. */
export const guardOf = (boons: readonly BoonId[]): number => BOONS.hide.step ** held(boons, "hide");

/** Three different boons. The same seed offers the same three, so a reload cannot re-roll them. */
export function offerOf(seed: number): readonly BoonId[] {
  const random = createRandom(seed);
  const left = [...IDS];
  return [0, 1, 2].flatMap(() => left.splice(Math.floor(random() * left.length), 1));
}

/** The boons held, each named once with how many. */
export const boonLines = (boons: readonly BoonId[]): readonly string[] =>
  IDS.filter((id) => boons.includes(id)).map((id) => {
    const count = held(boons, id);
    return `${BOONS[id].name}${count > 1 ? ` x${count}` : ""}`;
  });
