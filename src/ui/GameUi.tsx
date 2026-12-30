import { UiLayer, useUiState } from "@threenative/ui";
import { AbilityBar } from "./AbilityBar.js";
import { BoonPanel } from "./BoonPanel.js";
import { Crossing } from "./Crossing.js";
import { HeroSelect } from "./HeroSelect.js";
import { Hud } from "./Hud.js";
import { InventoryPanel } from "./InventoryPanel.js";
import { TownPanel } from "./TownPanel.js";
import type { GameState } from "../state.js";

/** The panels of a run, once there is a hero to describe. */
function RunUi() {
  const heroClass = useUiState<GameState, string>((state) => state.heroClass);
  if (heroClass === undefined || heroClass === "") return null;
  return (
    <>
      <InventoryPanel />
      <Hud />
      <BoonPanel />
      <TownPanel />
      <AbilityBar />
    </>
  );
}

/**
 * Everything the player sees that is not the scene.
 *
 * One component, mounted twice by two entries that differ only in what else is on the page:
 * `src/main.ts` puts it beside the canvas on the web target, and `src/ui/main.tsx` is the whole
 * page the native web view loads. Keeping both entries pointed at this file is what makes "the
 * same UI on every target" a fact rather than an intention.
 */
export function GameUi() {
  return (
    <UiLayer>
      <HeroSelect />
      <RunUi />
      <Crossing />
    </UiLayer>
  );
}
