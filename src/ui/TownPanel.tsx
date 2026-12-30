import { useUiIntent, useUiState } from "@threenative/ui";
import type { ReactNode } from "react";
import { isHeroId } from "../heroes.js";
import { ITEMS } from "../items/Inventory.js";
import { groundsOf, shrineName } from "../level/areas.js";
import type { GameState, InventoryProjection } from "../state.js";
import { CAMP_NAME, SPOTS, type SpotId } from "../town/layout.js";
import { questsDone } from "../town/quests.js";
import { EXCHANGE, GAMBLE, IDENTIFY, PRICES, WARES } from "../town/trade.js";
import { u } from "./kit.js";

/** What each one says, by how many quests are done; the last line stays. */
const WORDS: Readonly<Partial<Record<SpotId, readonly string[]>>> = {
  gambler: ["", "โชคมันเข้าข้างคนกล้า ลองยันต์ปริศนาสักห่อไหมล่ะพี่"],
  healer: ["", "สมุนไพรเพิ่งตำเสร็จ จะซื้อน้ำมนต์ หรือให้ข้าสลายยันต์เก่าเป็นผงอาคมก็ได้"],
  hermit: ["", "", "", "พญายักษ์สิ้นฤทธิ์แล้ว เอายันต์ปริศนามา ข้าจะอ่านให้"],
  huntress: [
    "",
    "",
    "รอยเท้าใหญ่ในวิหารทิศตะวันออก พญายักษ์อยู่ที่นั่น เติมน้ำทิพย์ก่อนไปนะ",
    "ป่าเงียบลงแล้ว ขอบใจเจ้ามาก",
  ],
  smith: ["ค่ายนี้เหลือข้าคนเดียว วานรที่ชายป่ามันดุนัก ปราบให้ที แล้วคนอื่นจะกล้ากลับมา", "คมดีต้องคู่กับยันต์ดี เลือกดูเอา"],
  stash: ["ของในหีบไม่หาย ฝากไว้ก่อนออกป่าได้"],
  checkpoint: ["ไปได้ทุกจุดบันทึกที่เจ้าเจอแล้วในแผนที่นี้"],
  waypoint: ["ไปได้ทุกแผนที่ที่เจ้าปลุกยันต์ไว้แล้ว"],
};
const labelOf = (id: string): string =>
  Object.values(ITEMS).find((item) => item.id === id)?.label ?? id;
const bonusOf = (id: string): string => {
  const item = Object.values(ITEMS).find((candidate) => candidate.id === id);
  return item !== undefined && "attackBonus" in item && item.attackBonus > 0
    ? `โจมตี +${item.attackBonus}`
    : "";
};

/** One line of a counter: what it is, and what can be done with it. */
function Row({ children, id, note = "" }: { children?: ReactNode; id: string; note?: string }) {
  return (
    <div
      className="flex items-center justify-between border-t border-white/12"
      style={{ gap: u(12), minHeight: u(50) }}
    >
      <span>
        <span className="font-medium text-amber">{labelOf(id)}</span>{" "}
        <span className="text-text/60">{note || bonusOf(id)}</span>
      </span>
      <span className="flex" style={{ gap: u(8) }}>
        {children}
      </span>
    </div>
  );
}

function Deal({ act, children, off = false }: { act: string; children: ReactNode; off?: boolean }) {
  const send = useUiIntent();
  return (
    <button
      className="deal pointer-events-auto cursor-pointer whitespace-nowrap font-medium outline-none disabled:cursor-default disabled:opacity-35"
      data-tn-interactive
      disabled={off}
      onClick={(event) => {
        event.currentTarget.blur();
        send("act", act);
      }}
      style={{ padding: `${u(6)} ${u(14)}` }}
      type="button"
    >
      {children}
    </button>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h3 className="font-medium text-text/60" style={{ marginBottom: u(6), marginTop: u(22) }}>
      {children}
    </h3>
  );
}

const useNumber = (key: "checkpoint" | "cowries" | "dust" | "runs" | "stage"): number =>
  useUiState<GameState, number>((state) => state[key]) ?? 0;

/** The counter of whoever the player is talking to. */
export function TownPanel() {
  const panel = useUiState<GameState, GameState["panel"]>((state) => state.panel) ?? "";
  const heroClass = useUiState<GameState, string>((state) => state.heroClass) ?? "";
  const slots = useUiState<GameState, GameState["inventorySlots"]>((state) => state.inventorySlots);
  const stash = useUiState<GameState, GameState["stash"]>((state) => state.stash) ?? [];
  const vanara = useUiState<GameState, number>((state) => state.killsVanara) ?? 0;
  const kinnari = useUiState<GameState, number>((state) => state.killsKinnari) ?? 0;
  const yaksha = useUiState<GameState, number>((state) => state.killsYaksha) ?? 0;
  const cowries = useNumber("cowries");
  const dust = useNumber("dust");
  const lit = useUiState<GameState, GameState["lit"]>((state) => state.lit) ?? [];
  const camp = useUiState<GameState, string>((state) => state.area) === "camp";
  const stage = useNumber("stage");
  const grounds = groundsOf(useNumber("runs"));
  const checkpoint = useNumber("checkpoint");
  const ways = useUiState<GameState, GameState["ways"]>((state) => state.ways) ?? [];
  if (panel === "" || !isHeroId(heroClass)) return null;
  const spot = SPOTS[panel];
  const lines = WORDS[panel] ?? [];
  const words = lines[Math.min(questsDone({ kinnari, vanara, yaksha }), lines.length - 1)] ?? "";
  const bag = slots ?? [];
  const wares = WARES[panel];
  const rows = (
    from: readonly InventoryProjection[],
    actions: (stack: InventoryProjection) => ReactNode,
  ): ReactNode =>
    from.map((stack, index) => (
      // A bag may hold two of the same stack, so its place is part of its name.
      <Row
        id={stack.itemId}
        key={`${stack.itemId}-${index}`}
        note={stack.quantity > 1 ? `x${stack.quantity}` : ""}
      >
        {actions(stack)}
      </Row>
    ));
  return (
    <section
      aria-label={spot.label}
      className="town pointer-events-auto absolute flex flex-col"
      data-tn-interactive
      id="town-panel"
      style={{
        fontSize: u(20),
        left: u(40),
        maxHeight: u(690),
        padding: `${u(30)} ${u(34)}`,
        top: u(70),
        width: u(panel === "stash" ? 820 : 600),
      }}
    >
      <header className="flex items-start justify-between">
        <div>
          <h2 className="font-semibold leading-tight" style={{ fontSize: u(40) }}>
            {spot.label}
          </h2>
          <div className="text-amber">{spot.role}</div>
        </div>
        <Deal act="close">ปิด</Deal>
      </header>
      <p className="text-text/85" style={{ marginTop: u(14) }}>
        {words}
      </p>
      {panel !== "waypoint" && panel !== "checkpoint" && panel !== "huntress" && (
        <div className="flex font-medium" style={{ gap: u(24), marginTop: u(14) }}>
          <span>
            <span className="text-text/60">เบี้ย</span> <b className="text-amber">{cowries}</b>
          </span>
          <span>
            <span className="text-text/60">ผงอาคม</span> <b className="text-[#9ccaff]">{dust}</b>
          </span>
        </div>
      )}
      <div className="town-goods min-h-0 overflow-y-auto">
        {wares !== undefined && (
          <>
            <Heading>ซื้อ</Heading>
            {wares.map((id) => (
              <Row id={id} key={id}>
                <Deal act={`buy:${id}`} off={cowries < (PRICES[id]?.buy ?? 0)}>
                  {PRICES[id]?.buy} เบี้ย
                </Deal>
              </Row>
            ))}
            <Heading>ของในย่าม {bag.length} / 6 ช่อง</Heading>
            {rows(bag, ({ itemId }) => {
              const price = PRICES[itemId as keyof typeof PRICES];
              return (
                <>
                  {price !== undefined && <Deal act={`sell:${itemId}`}>ขาย {price.sell}</Deal>}
                  {panel === "healer" && price?.dust !== undefined && (
                    <Deal act={`salvage:${itemId}`}>สลาย ได้ผง {price.dust}</Deal>
                  )}
                </>
              );
            })}
          </>
        )}
        {panel === "gambler" && (
          <>
            <Heading>เสี่ยงโชค</Heading>
            <Row id="mystery-charm" note="ให้ฤๅษีอ่านถึงจะรู้ว่าเป็นอะไร">
              <Deal act="gamble" off={cowries < GAMBLE}>
                {GAMBLE} เบี้ย
              </Deal>
            </Row>
            <Heading>แลกเปลี่ยน</Heading>
            <Row id="ผงอาคม 1" note={`ราคา ${EXCHANGE.buyDust} เบี้ย`}>
              <Deal act="dust-buy" off={cowries < EXCHANGE.buyDust}>
                แลกมา
              </Deal>
            </Row>
            <Row id={`${EXCHANGE.sellDust} เบี้ย`} note="ด้วยผงอาคม 1">
              <Deal act="dust-sell" off={dust < 1}>
                แลกมา
              </Deal>
            </Row>
          </>
        )}
        {panel === "hermit" && (
          <>
            <Heading>อ่านยันต์ ใช้ผงอาคม {IDENTIFY}</Heading>
            {bag.some((stack) => stack.itemId === "mystery-charm") ? (
              rows(
                bag.filter((stack) => stack.itemId === "mystery-charm"),
                () => (
                  <Deal act="identify" off={dust < IDENTIFY}>
                    อ่าน
                  </Deal>
                ),
              )
            ) : (
              <p className="text-text/60">ไม่มียันต์ปริศนาในย่าม ลองซื้อจากเจ้าแกละ</p>
            )}
          </>
        )}
        {panel === "waypoint" && (
          <div className="flex flex-col" style={{ gap: u(10), marginTop: u(20) }}>
            <Deal act="travel:0" off={camp}>
              {`${CAMP_NAME}${camp ? " · อยู่ที่นี่" : ""}`}
            </Deal>
            {grounds.map(({ places: [name] }, index) => {
              const here = !camp && stage === index + 1;
              const open = ways.includes(index + 1);
              return (
                <Deal act={`travel:${index + 1}`} key={name} off={here || !open}>
                  {here || open ? name : `แดนที่ ${index + 1}`}
                  {here ? " · อยู่ที่นี่" : open ? "" : " · ยังไม่เปิด"}
                </Deal>
              );
            })}
            {camp && (
              <>
                <p className="text-text/60" style={{ marginTop: u(14) }}>
                  ป่ารอบใหม่เปลี่ยนทั้งผังและลำดับแผนที่ พร ยันต์ และจุดบันทึกหายทั้งหมด
                </p>
                <Deal act="hunt:new">ออกล่ารอบใหม่</Deal>
              </>
            )}
          </div>
        )}
        {panel === "checkpoint" && (
          <div className="flex flex-col" style={{ gap: u(10), marginTop: u(20) }}>
            {[...lit]
              .filter((shrine) => shrine > 0)
              .sort((a, b) => a - b)
              .map((shrine) => (
                <Deal act={`warp:${shrine}`} key={shrine} off={shrine === checkpoint}>
                  {shrineName(grounds[stage - 1], shrine)}
                  {shrine === checkpoint ? " · อยู่ที่นี่" : ""}
                </Deal>
              ))}
          </div>
        )}
        {panel === "stash" && (
          <div className="grid grid-cols-2" style={{ gap: u(34) }}>
            <div>
              <Heading>ย่าม {bag.length} / 6 ช่อง</Heading>
              {rows(bag, ({ itemId }) => (
                <Deal act={`store:${itemId}`}>ฝาก</Deal>
              ))}
            </div>
            <div>
              <Heading>ในหีบ {stash.length} / 24 ช่อง</Heading>
              {stash.length === 0 && <p className="text-text/60">ยังว่างอยู่</p>}
              {rows(stash, ({ itemId }) => (
                <Deal act={`fetch:${itemId}`}>หยิบ</Deal>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
