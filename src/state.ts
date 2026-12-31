import type { BoonId } from "./boons.js";
import type { HeroId } from "./heroes.js";
import type { SpotId } from "./town/layout.js";

export type GamePhase = "playing" | "won" | "lost";

export type InventoryProjection = {
  readonly itemId: string;
  readonly quantity: number;
};

/** Something with a name on screen or on the map. Screen places are fractions of the viewport. */
export type Mark = {
  readonly id: string;
  readonly kind: "foe" | "boss" | "gate" | "loot" | "npc" | "place";
  readonly label: string;
  readonly life: number;
  /** False when it belongs on the map only. */
  readonly shown: boolean;
  readonly left: number;
  readonly top: number;
  readonly x: number;
  readonly z: number;
};

export type LogLine = {
  readonly id: number;
  readonly kind: "fight" | "loot" | "info";
  readonly text: string;
};

/** What a hero has found in one ground, kept for the next time they come through. */
export type IVisit = {
  readonly checkpoint: number;
  readonly explored: number;
  readonly lit: readonly number[];
  readonly trodden: readonly number[];
};

export type GameState = {
  /** The safe camp, or the ruins where everything bites. */
  area: "camp" | "forest";
  /** Whose counter is open, and who the player stands at. Empty when there is none. */
  panel: SpotId | "";
  near: SpotId | "";
  cowries: number;
  dust: number;
  /** Talismans read so far: it moves the hermit's dice on. */
  rolls: number;
  stash: InventoryProjection[];
  killsVanara: number;
  killsKinnari: number;
  killsYaksha: number;
  /** Blessings carried on this hunt, one entry a copy, and the three on offer, if any. */
  boons: readonly BoonId[];
  offer: readonly BoonId[];
  /** Grounds whose giant has already paid on this hunt. */
  blessed: readonly number[];
  /** Hunts set out on. Each one is a different set of forests, and this number is their seed. */
  runs: number;
  /** The ground walked last, from 1: where the hero is, or was before going home. */
  stage: number;
  /** Grounds whose waypoint has been woken on this hunt. */
  ways: readonly number[];
  /** What was found in the other grounds of this hunt, by their number. */
  atlas: Readonly<Record<string, IVisit>>;
  /** Where the hero has been on this hunt, as x and z in turn, a few metres apart. */
  trodden: readonly number[];
  /** Per cent of the floor seen. */
  explored: number;
  /** The valley's rim and islands, as one SVG path in metres. */
  mapOutline: string;
  mapOpen: boolean;
  /** Shrines touched on this hunt, by their place in the plan: the first is the waypoint. */
  lit: readonly number[];
  /** The last one touched, where the way back from the camp leads; -1 is the way in. */
  checkpoint: number;
  mana: number;
  maxMana: number;
  /** Charges left in the mana flask; a kill puts one back. The life flask drinks real potions. */
  manaFlask: number;
  level: number;
  xp: number;
  /** Frames drawn in the last second. */
  fps: number;
  bagOpen: boolean;
  marks: readonly Mark[];
  log: readonly LogLine[];
  /** A button the HUD pressed, read once by the scene. */
  uiRequest: string;
  /** Set from the UI\'s pause and resume intents, and read back by the menu. */
  paused: boolean;
  /** True once the UI layer has rendered and published its interactive rectangles. */
  uiReady: boolean;
  /** The chosen class; empty until the player picks one, which is what opens the chooser. */
  heroClass: HeroId | "";
  /** The level of every class that has a save, for the class screen. */
  saves: Partial<Record<HeroId, number>>;
  /** What the class screen asked for: a class id, `new:` and an id to start it over, or "new" to go back to it. Read once. */
  heroRequest: string;
  maxHealth: number;
  /** 1 once the run has stepped its first frame; 0 on the class screen and while a run loads. */
  runReady: number;
  spellCooldown: number;
  abilityCooldown: number;
  abilityUses: number;
  baseDamage: number;
  damage: number;
  damageHits: number;
  deaths: number;
  dropProof: number;
  dropSequence: string;
  enemiesDefeated: number;
  equippedItem: string;
  /** Blades called and not yet sent. */
  blades: number;
  /** 1 while the hero rides the sword. */
  flying: number;
  /** 1 while the hero rides the class's own animal. */
  riding: number;
  gameOver: number;
  gameWon: number;
  health: number;
  inventory: string[];
  inventoryFullRefused: number;
  inventorySlots: InventoryProjection[];
  lastDamage: number;
  lastDrop: string;
  lineOfSightBlocked: number;
  modifierActive: number;
  pendingLoot: string;
  pendingLootItem: string;
  pendingLootQuantity: number;
  phase: GamePhase;
  playerX: number;
  playerY: number;
  playerZ: number;
  room: number;
  saveCount: number;
  visibleEnemyAggro: number;
  wallEnemyAggro: number;
};
