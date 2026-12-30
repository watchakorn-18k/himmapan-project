import { useUiState } from "@threenative/ui";
import { CAMP_AURA, GROUNDS, groundsOf } from "../level/areas.js";
import type { GameState } from "../state.js";
import { CAMP_NAME } from "../town/layout.js";
import { u } from "./kit.js";

/** The light one walks into at a gate and out of on the other side, over the loading of the next place. */
export function Crossing() {
  const chosen = (useUiState<GameState, string>((state) => state.heroClass) ?? "") !== "";
  const ready = useUiState<GameState, number>((state) => state.runReady) === 1;
  const camp = useUiState<GameState, string>((state) => state.area) === "camp";
  const stage = useUiState<GameState, number>((state) => state.stage) ?? 1;
  const runs = useUiState<GameState, number>((state) => state.runs) ?? 1;
  const ground = groundsOf(runs)[stage - 1];
  const light = `#${(camp ? CAMP_AURA : (ground?.aura ?? CAMP_AURA)).toString(16).padStart(6, "0")}`;
  const shown = chosen && !ready;
  return (
    <div
      aria-hidden={!shown}
      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-white"
      id="crossing"
      style={{
        background: `radial-gradient(55% 60% at 50% 52%, color-mix(in srgb, ${light} 62%, #0a0d12), color-mix(in srgb, ${light} 16%, #06080b) 58%, #050709)`,
        opacity: shown ? 1 : 0,
        transition: shown ? "opacity 380ms ease-in" : "opacity 900ms ease-out 120ms",
      }}
    >
      <span className="font-semibold text-shadow-hud" style={{ fontSize: u(46) }}>
        {camp ? CAMP_NAME : ground?.places[0]}
      </span>
      <span className="text-shadow-hud text-white/75" style={{ fontSize: u(20) }}>
        {camp ? "ที่พักของนักเดินป่า" : `แดนที่ ${stage}/${GROUNDS}`}
      </span>
    </div>
  );
}
