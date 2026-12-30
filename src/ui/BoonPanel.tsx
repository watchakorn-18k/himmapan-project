import { useUiIntent, useUiState } from "@threenative/ui";
import { BOONS, type BoonId, boonLines } from "../boons.js";
import type { GameState } from "../state.js";
import { u } from "./kit.js";

const NONE: readonly BoonId[] = [];

/** One of three from a fallen giant, by click or by number; and the ones already carried. */
export function BoonPanel() {
  const send = useUiIntent();
  const offer = useUiState<GameState, GameState["offer"]>((state) => state.offer) ?? NONE;
  const boons = useUiState<GameState, GameState["boons"]>((state) => state.boons) ?? NONE;
  return (
    <>
      {boons.length > 0 && (
        <ul
          aria-label="พรที่มี"
          className="pointer-events-none absolute font-medium text-amber text-shadow-hud"
          id="boons"
          style={{ fontSize: u(18), left: u(34), top: u(60) }}
        >
          {boonLines(boons).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {offer.length > 0 && (
        <section
          aria-label="เลือกพรหนึ่งข้อ"
          className="absolute inset-x-0 text-center"
          id="boon-offer"
          style={{ top: u(545) }}
        >
          <h2 className="font-semibold text-shadow-hud" style={{ fontSize: u(28) }}>
            เลือกพรหนึ่งข้อ ติดตัวไปจนกว่าจะสิ้นชีพ
          </h2>
          <div className="flex justify-center" style={{ gap: u(18), marginTop: u(14) }}>
            {offer.map((id, index) => (
              <button
                className="town pointer-events-auto cursor-pointer text-left text-text outline-none hover:brightness-150 focus-visible:brightness-150"
                data-tn-interactive
                key={id}
                onClick={(event) => {
                  event.currentTarget.blur();
                  send("act", `boon:${id}`);
                }}
                style={{ fontSize: u(20), padding: `${u(20)} ${u(26)}`, width: u(330) }}
                type="button"
              >
                <span
                  className="flex justify-between font-semibold text-amber"
                  style={{ fontSize: u(27) }}
                >
                  {BOONS[id].name}
                  <kbd className="text-text/60">{index + 1}</kbd>
                </span>
                {BOONS[id].effect}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
