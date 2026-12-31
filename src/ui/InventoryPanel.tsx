import { useUiIntent, useUiState } from "@threenative/ui";
import { HEROES, isHeroId } from "../heroes.js";
import { ITEMS } from "../items/Inventory.js";
import type { GameState } from "../state.js";
import { u } from "./kit.js";

const nameOf = (id: string): string | undefined =>
  Object.values(ITEMS).find((item) => item.id === id)?.label;

/** The hero's sheet and pack, and the commands that are too rare to earn a key on the bar. */
export function InventoryPanel() {
  const open = useUiState<GameState, boolean>((state) => state.bagOpen) ?? false;
  const heroClass = useUiState<GameState, string>((state) => state.heroClass) ?? "";
  const damage = useUiState<GameState, number>((state) => state.damage) ?? 0;
  const equipped = useUiState<GameState, string>((state) => state.equippedItem) ?? "";
  const slots = useUiState<GameState, GameState["inventorySlots"]>((state) => state.inventorySlots);
  const refused = useUiState<GameState, number>((state) => state.inventoryFullRefused);
  const area = useUiState<GameState, string>((state) => state.area);
  const cowries = useUiState<GameState, number>((state) => state.cowries) ?? 0;
  const dust = useUiState<GameState, number>((state) => state.dust) ?? 0;
  const send = useUiIntent();
  if (slots === undefined || !open || !isHeroId(heroClass)) return null;
  const hero = HEROES[heroClass];
  // A stack holds three potions, so four potions fill two slots — but the player owns one kind of
  // item, so the list shows one row per item with its total and the header counts the slots.
  const totals = new Map<string, number>();
  for (const slot of slots) totals.set(slot.itemId, (totals.get(slot.itemId) ?? 0) + slot.quantity);
  const command = (act: string, label: string, key: string) => (
    <button
      className="pointer-events-auto flex cursor-pointer justify-between text-text/80 outline-none hover:text-white focus-visible:text-white focus-visible:underline"
      id={`command-${act}`}
      data-tn-interactive
      onClick={(event) => {
        event.currentTarget.blur();
        send("act", act);
      }}
      style={{ padding: `${u(5)} 0` }}
      type="button"
    >
      {label}
      <kbd className="text-text/45">{key}</kbd>
    </button>
  );
  return (
    <aside
      className="sheet pointer-events-none absolute inset-y-0 right-0 flex flex-col"
      style={{ fontSize: u(20), padding: `${u(400)} ${u(40)} 0 ${u(130)}`, width: u(820) }}
    >
      <div className="font-semibold leading-tight" style={{ fontSize: u(38) }}>
        {hero.label}
      </div>
      <div className="text-text/65">
        {hero.weapon} · โจมตี {Math.round(damage)} · สวม {nameOf(equipped) ?? "มือเปล่า"}
      </div>
      {/* Two columns, so a full bag stops above the mana orb. */}
      <div className="grid grid-cols-2" style={{ columnGap: u(44), marginTop: u(22) }}>
        <div>
          <div className="flex justify-between text-text/65">
            <span>ย่าม</span>
            <span>{slots.length} / 6 ช่อง</span>
          </div>
          <div className="flex justify-between text-text/65">
            <span>
              เบี้ย <b className="text-amber">{cowries}</b>
            </span>
            <span>
              ผงอาคม <b className="text-[#9ccaff]">{dust}</b>
            </span>
          </div>
          <div id="inventory-items">
            {totals.size === 0 && <div>ว่างเปล่า</div>}
            {[...totals].map(([itemId, quantity]) => {
              const worn = Object.values(ITEMS).some(
                (item) => item.id === itemId && item.kind === "weapon",
              );
              const Line = worn ? "button" : "div";
              return (
                <Line
                  className={`flex w-full justify-between border-t border-white/12 outline-none ${worn ? "pointer-events-auto cursor-pointer hover:bg-white/10 focus-visible:bg-white/10" : ""}`}
                  key={itemId}
                  {...(worn
                    ? {
                        "data-tn-interactive": true,
                        onClick: () => send("act", `equip:${itemId}`),
                        title: "คลิกเพื่อสวม",
                      }
                    : {})}
                  style={{ padding: `${u(7)} 0` }}
                >
                  <span className="font-medium text-amber">{nameOf(itemId) ?? itemId} </span>
                  <span>x{quantity}</span>
                </Line>
              );
            })}
          </div>
          {refused === 1 && <div className="text-[#ff7a66]">ย่ามเต็ม ของยังอยู่ที่พื้น</div>}
        </div>
        <div className="flex flex-col">
          {equipped === "" || equipped === "rusted-blade"
            ? command("equip", "สวมยันต์ที่แรงที่สุด", "Q")
            : command("unequip", `ถอด${nameOf(equipped) ?? "ยันต์"}`, "U")}
          {command("portal", area === "camp" ? "กลับเข้าป่า" : "กลับค่าย", "B")}
          {command("save", "บันทึก", "C")}
          {command("restart", "กลับจุดบันทึก", "R")}
          {command("new-hero", "บันทึกแล้วเปลี่ยนตัวละคร", "")}
        </div>
      </div>
    </aside>
  );
}
