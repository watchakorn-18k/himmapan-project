import { useUiIntent, useUiState } from "@threenative/ui";
import { useState } from "react";
import { HEROES, HERO_IDS } from "../heroes.js";
import type { GameState } from "../state.js";
import { u } from "./kit.js";

const BARS = [
  { key: "health", label: "ชีวิต", most: 100, tone: "bg-[#e5323a]" },
  { key: "mana", label: "มนตรา", most: 140, tone: "bg-[#3f8cff]" },
  { key: "damage", label: "โจมตี", most: 34, tone: "bg-amber" },
] as const;

/** The class screen: the figures stand in the scene right above these columns. */
export function HeroSelect() {
  const heroClass = useUiState<GameState, string | undefined>((state) => state.heroClass);
  const saves = useUiState<GameState, GameState["saves"]>((state) => state.saves) ?? {};
  /** The class whose save the next press wipes. */
  const [wiping, setWiping] = useState("");
  const send = useUiIntent();
  if (heroClass !== "") return null;
  return (
    <section
      id="hero-select"
      className="pointer-events-none absolute inset-0"
      style={{ fontSize: u(20) }}
    >
      <header
        className="absolute inset-x-0 top-0 text-center text-shadow-hud"
        style={{ paddingTop: u(40) }}
      >
        <h1 className="font-semibold leading-none" style={{ fontSize: u(92) }}>
          หิมพานต์
        </h1>
        <p className="text-amber" style={{ fontSize: u(24), marginTop: u(14) }}>
          เลือกผู้กล้าของเจ้า
        </p>
      </header>
      <div
        className="absolute inset-x-0 bottom-0 bg-linear-to-t from-[#04060a] via-[#04060a]/85 to-transparent"
        style={{ padding: `${u(120)} ${u(150)} ${u(44)}` }}
      >
        <div className="grid grid-cols-5" style={{ gap: u(18) }}>
          {HERO_IDS.map((id, index) => {
            const hero = HEROES[id];
            const level = saves[id];
            return (
              <div className="flex flex-col" key={id}>
                <button
                  className="hero-card pointer-events-auto flex grow cursor-pointer flex-col items-stretch text-left text-balance text-text outline-none"
                  data-tn-interactive
                  onClick={() => send("hero", id)}
                  style={{ padding: `${u(20)} ${u(22)}` }}
                  type="button"
                >
                  <span className="flex items-baseline justify-between">
                    <b className="font-semibold leading-tight" style={{ fontSize: u(36) }}>
                      {hero.label}
                    </b>
                    <kbd className="text-text/45">{index + 1}</kbd>
                  </span>
                  <span className="font-medium text-amber">
                    {level === undefined ? "ตัวละครใหม่" : `เล่นต่อ · เลเวล ${level}`}
                  </span>
                  <span className="mt-1 block text-text/75">{hero.blurb}</span>
                  <span className="mt-2 block text-amber">
                    {hero.skill} <span className="text-text/60">{hero.skillBlurb}</span>
                  </span>
                  <span
                    className="mt-auto pt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 text-text/65"
                    style={{ fontSize: u(17) }}
                  >
                    {BARS.map((bar) => (
                      <span className="contents" key={bar.key}>
                        <span>{bar.label}</span>
                        <span className="bg-white/12" style={{ height: u(4) }}>
                          <i
                            className={`block h-full ${bar.tone}`}
                            style={{ width: `${(hero[bar.key] / bar.most) * 100}%` }}
                          />
                        </span>
                        <span className="text-right tabular-nums">{hero[bar.key]}</span>
                      </span>
                    ))}
                  </span>
                </button>
                <button
                  className="pointer-events-auto cursor-pointer text-left text-text/60 outline-none hover:text-[#ff7a66] focus-visible:text-[#ff7a66]"
                  data-tn-interactive
                  onBlur={() => setWiping("")}
                  onClick={() => {
                    setWiping(wiping === id ? "" : id);
                    if (wiping === id) send("hero", `new:${id}`);
                  }}
                  style={{
                    padding: `${u(8)} ${u(22)}`,
                    visibility: level === undefined ? "hidden" : "visible",
                  }}
                  type="button"
                >
                  {wiping === id ? "กดอีกครั้งเพื่อล้างเซฟนี้" : "เริ่มใหม่"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
