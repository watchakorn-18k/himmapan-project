import type { Beast } from "../render/costumes.js";

/** Three hunts. Each one done brings more people, and their trades, to the camp. */
export const QUESTS: readonly {
  readonly arrives: string;
  readonly beast: Beast;
  readonly need: number;
  readonly reward: number;
  readonly task: string;
}[] = [
  { arrives: "แม่ชบาและเจ้าแกละ", beast: "vanara", need: 2, reward: 30, task: "ปราบสมุนในป่า" },
  { arrives: "นางไพร", beast: "kinnari", need: 2, reward: 50, task: "ปราบผู้เฝ้าลานกลางแดน" },
  { arrives: "ฤๅษีตาไฟ", beast: "yaksha", need: 1, reward: 100, task: "ปราบเจ้าถิ่นในวิหาร" },
];

export type Kills = Readonly<Record<Beast, number>>;

/** How many quests are done: they are finished in order, though every kill counts. */
export function questsDone(kills: Kills): number {
  const open = QUESTS.findIndex((quest) => kills[quest.beast] < quest.need);
  return open < 0 ? QUESTS.length : open;
}
