import { createRandom } from "@threenative/core";
import { ITEMS, type Inventory, type ItemId } from "../items/Inventory.js";
import type { SpotId } from "./layout.js";

/** Cowries buy, talisman dust pays the hermit. `rolls` moves the dice on, so a reload cannot re-roll. */
export interface IPurse {
  readonly cowries: number;
  readonly dust: number;
  readonly rolls: number;
}

export const PRICES: Readonly<
  Partial<Record<ItemId, { readonly buy?: number; readonly dust?: number; readonly sell: number }>>
> = {
  "ember-blade": { buy: 60, dust: 1, sell: 20 },
  "mystery-charm": { dust: 1, sell: 10 },
  "naga-charm": { dust: 4, sell: 90 },
  potion: { buy: 8, sell: 3 },
  "wind-charm": { buy: 140, dust: 2, sell: 45 },
};
export const WARES: Readonly<Partial<Record<SpotId, readonly ItemId[]>>> = {
  healer: ["potion"],
  smith: ["ember-blade", "wind-charm"],
};
export const GAMBLE = 50;
export const EXCHANGE = { buyDust: 30, sellDust: 20 } as const;
export const IDENTIFY = 1;

/** Which commands each counter answers. Anything else the UI sends is ignored. */
const COUNTERS: Readonly<Partial<Record<SpotId, readonly string[]>>> = {
  gambler: ["gamble", "dust-buy", "dust-sell"],
  healer: ["buy", "sell", "salvage"],
  hermit: ["identify"],
  smith: ["buy", "sell"],
  stash: ["store", "fetch"],
};
const FULL = "ย่ามเต็มแล้ว";
const POOR = "เบี้ยไม่พอ";

const labelOf = (id: ItemId): string =>
  Object.values(ITEMS).find((item) => item.id === id)?.label ?? id;

/**
 * One deal at one counter. Returns the purse after it and what to tell the player, or nothing when
 * the counter does not do that. Goods and money move together or not at all.
 */
export function trade(
  counter: SpotId,
  request: string,
  purse: IPurse,
  bag: Inventory,
  stash: Inventory,
): { readonly purse: IPurse; readonly said: string } | undefined {
  const [verb = "", id = ""] = request.split(":");
  if (COUNTERS[counter]?.includes(verb) !== true) return undefined;
  const say = (said: string, change: Partial<IPurse> = {}) => ({
    purse: { ...purse, ...change },
    said,
  });
  if (verb === "dust-buy")
    return purse.cowries < EXCHANGE.buyDust
      ? say(POOR)
      : say("แลกผงอาคมมา 1", {
          cowries: purse.cowries - EXCHANGE.buyDust,
          dust: purse.dust + 1,
        });
  if (verb === "dust-sell")
    return purse.dust < 1
      ? say("ไม่มีผงอาคม")
      : say(`แลกได้ ${EXCHANGE.sellDust} เบี้ย`, {
          cowries: purse.cowries + EXCHANGE.sellDust,
          dust: purse.dust - 1,
        });
  if (verb === "gamble") {
    if (purse.cowries < GAMBLE) return say(POOR);
    if (bag.add("mystery-charm") > 0) return say(FULL);
    return say("ได้ยันต์ปริศนา ให้ฤๅษีอ่านให้", { cowries: purse.cowries - GAMBLE });
  }
  if (verb === "identify") {
    if (purse.dust < IDENTIFY) return say("ผงอาคมไม่พอ");
    if (!bag.take("mystery-charm")) return say("ไม่มียันต์ปริศนา");
    const roll = createRandom(7919 + purse.rolls * 104_729)();
    const found: ItemId = roll < 0.45 ? "ember-blade" : roll < 0.8 ? "wind-charm" : "naga-charm";
    // The mystery just left its own slot, and none of these stack, so there is always room.
    bag.add(found);
    return say(`ยันต์นั้นคือ${labelOf(found)}`, {
      dust: purse.dust - IDENTIFY,
      rolls: purse.rolls + 1,
    });
  }

  const item = Object.values(ITEMS).find((candidate) => candidate.id === id)?.id;
  if (item === undefined) return undefined;
  const price = PRICES[item];
  if (verb === "buy") {
    if (price?.buy === undefined || WARES[counter]?.includes(item) !== true) return undefined;
    if (purse.cowries < price.buy) return say(POOR);
    if (bag.add(item) > 0) return say(FULL);
    return say(`ซื้อ${labelOf(item)}แล้ว`, { cowries: purse.cowries - price.buy });
  }
  if (verb === "store" || verb === "fetch") {
    const [from, to] = verb === "store" ? [bag, stash] : [stash, bag];
    if (!from.take(item)) return undefined;
    if (to.add(item) === 0) return say(`${verb === "store" ? "ฝาก" : "หยิบ"}${labelOf(item)}แล้ว`);
    from.add(item);
    return say(verb === "store" ? "หีบเต็มแล้ว" : FULL);
  }
  const gain = verb === "sell" ? price?.sell : price?.dust;
  if (gain === undefined || !bag.take(item)) return undefined;
  return verb === "sell"
    ? say(`ขาย${labelOf(item)} ได้ ${gain} เบี้ย`, { cowries: purse.cowries + gain })
    : say(`สลาย${labelOf(item)} ได้ผงอาคม ${gain}`, { dust: purse.dust + gain });
}
