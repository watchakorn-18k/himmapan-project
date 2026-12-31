import {
  GPUParticles3D,
  Scene,
  type SceneFrame,
  addInSlices,
  afterPhysics,
  createRandom,
  getPlatform,
  isMobile,
  isTouchscreenAvailable,
} from "@threenative/core";
import { type IEnvironmentSample, sampleEnvironment } from "@threenative/core/render/environment";
import { CastPool, SpellWorld, createFireball } from "@threenative/core/spells";
import { createFire, createFireflies, createGroundMist } from "@threenative/core/vfx";
import { Spits } from "../abilities/Spits.js";
import { createCreature, type WildModels, WILDS } from "../render/creatures.js";
import { createPools } from "../render/pools.js";
import { createWeather } from "../render/weather.js";
import { CollisionShape3D, type IPhysicsContext, buildStaticColliders } from "@threenative/physics";
import { type PerspectiveCamera, Plane, Raycaster, type Texture, Vector2, Vector3 } from "three";
import { Ability } from "../abilities/Ability.js";
import { Projectiles, enemiesNear } from "../abilities/Projectiles.js";
import { Enemy } from "../entities/Enemy.js";
import type { GameCtx, IMannequin } from "../entities/Fighter.js";
import { HOSTILE_LAYER, PLAYER_LAYER, Player, WORLD_LAYER } from "../entities/Player.js";
import { type BoonId, BOONS, guardOf, offerOf, sumOf } from "../boons.js";
import { HEROES, type HeroId, type IShotSpec, isHeroId } from "../heroes.js";
import { ITEMS, Inventory, type ItemId, type ItemStack } from "../items/Inventory.js";
import { describeDrops, rollDrops } from "../loot/drops.js";
import { emitPlaytestEvent } from "../playtest-events.js";
import { CAMP_AURA, GROUNDS, groundsOf, shrineName } from "../level/areas.js";
import { type IForestMap, WAYPOINTS, createForestMap } from "../level/forest-map.js";
import {
  huntsBegun,
  hydrateProgress,
  loadProgress,
  saveProgress,
  savedLevels,
  selectProgress,
} from "../progress.js";
import { VIEW_TURN, createDungeonCamera } from "../render/camera.js";
import { Blades } from "../abilities/Blades.js";
import { type Beast, createShot, FEMALE, type Look, LOOKS } from "../render/costumes.js";
import { type IDungeon, STRIP, createDungeon } from "../render/dungeon.js";
import {
  type ForestModels,
  type ISurfaceTextures,
  PLANTS,
  createCampForest,
  createForest,
  dressSurfaces,
} from "../render/forest.js";
import { setHour, setupLighting } from "../render/lighting.js";
import { createLoadingScreen } from "../render/loading.js";
import { createMaterialLighting } from "../render/materialLighting.js";
import { setupPost } from "../render/postprocessing.js";
import { createLootVisual } from "../render/props.js";
import {
  type QualityTier,
  isWebGLFallbackRenderer,
  materialLightingEnabled,
} from "../render/quality.js";
import { SKY_OPTIONS, prepareSky, setupSky } from "../render/sky.js";
import { TouchControls } from "../render/touch-controls.js";
import {
  type IActionRpgVfxOptions,
  createArcaneSurge,
  createAttackArc,
  createHitBurst,
  createSlash,
} from "../render/vfx.js";
import type { GameState, LogLine, Mark } from "../state.js";
import { StatBlock } from "../stats/StatBlock.js";
import { CAMP_PIECES, type CampModels, createCamp, createYard } from "../render/camp.js";
import {
  CAMP_GATE,
  CAMP_NAME,
  CAMP_SPAWN,
  FIRE as FIRE_AT,
  FOLK,
  SPOTS,
  type SpotId,
} from "../town/layout.js";
import { QUESTS, questsDone } from "../town/quests.js";
import { trade } from "../town/trade.js";
import { openChooser } from "./chooser.js";
import { openTown } from "./town.js";

const SPAWN = new Vector3(-8, 0.78, 0);
/** Cowries a beast leaves behind. */
const BOUNTY: Readonly<Record<Beast, number>> = { kinnari: 20, vanara: 12, yaksha: 80 };
const KILLS = {
  kinnari: "killsKinnari",
  vanara: "killsVanara",
  yaksha: "killsYaksha",
} as const satisfies Record<Beast, keyof GameState>;
const killsOf = (
  state: Pick<GameState, "killsKinnari" | "killsVanara" | "killsYaksha">,
): Record<Beast, number> => ({
  kinnari: state.killsKinnari,
  vanara: state.killsVanara,
  yaksha: state.killsYaksha,
});
const stacksOf = (slots: GameState["stash"]): ItemStack[] =>
  slots.filter(
    (slot): slot is ItemStack =>
      itemId(slot.itemId) && Number.isInteger(slot.quantity) && slot.quantity > 0,
  );
const ATTACK_SHAPE = CollisionShape3D.sphere(2.2);
const DROP_SEED = 93_093;
/** The fire talisman every class carries. */
const FIRE = { cooldown: 4, damage: 18, radius: 2.4, reach: 7 } as const;
/** The shaman's mist: damage each half second to whatever stands in it. */
const MIST = { damage: 7, radius: 2.8, reach: 7, seconds: 4, tick: 0.5 } as const;
/** Poison: what it takes each tick, how long a bite and a step in a pool keep it going. */
const VENOM = { damage: 1.5, pool: 0.8, seconds: 3, tick: 0.7 } as const;
/** Seconds the mouse keeps the aim after it last moved; the keyboard aims for itself after that. */
const POINTER_AIM = 2;
/** The archer's seven arrows and the musketeer's six pellets, in radians off the aim. */
const ARROW_FAN = [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45];
const PELLET_FAN = [-0.22, -0.13, -0.04, 0.04, 0.13, 0.22];
const PELLET: IShotSpec = { range: 7, speed: 45 };
/** Seconds the light of a gate takes to close; `ui/Crossing.tsx` fades in as long. */
const CROSSING = 0.4;
/** Radians between two of the blades an attack gathers: they strike one foe, a hand apart. */
const VOLLEY = 0.014;
/** The immortal's eight blades share themselves out among the foes in reach. */
const BLADES = { count: 8, damage: 7, range: 9, speed: 18, spread: 0.02 } as const;
/** Mana to leave the ground, and what each second up there takes. Nothing comes back meanwhile. */
const FLIGHT = { cost: 10, drain: 9 } as const;
/** How near the temple's door a flyer drops to pass under its lintel. */
const LINTEL = 4.5;
/** Slate skin, black horns and hooves, a red cloth with a gilded hem. */
const BUFFALO = { glow: 0x8a5a14, hide: 0x3d3933, mane: 0xa81f14, mark: 0x1c1919, name: "buffalo" };
/** Beasts made in one frame of a crossing: a few milliseconds each. */
const UNBORN_A_FRAME = 3;
const UP = new Vector3(0, 1, 0);

function itemId(value: string): value is ItemId {
  return Object.values(ITEMS).some((item) => item.id === value);
}

function quantize(value: number, scale: number): number {
  return Math.round(value * scale) / scale;
}

const ITEM_NAMES = new Map<string, string>(
  Object.values(ITEMS).map(({ id, label }) => [id, label]),
);

/** What a cast costs, what comes back by itself, and what the two flasks give. */
const MANA = { regen: 7, skill: 20, talisman: 20 } as const;
const FLASK = { charges: 3, life: 40, mana: 50 } as const;
const XP: Readonly<Record<Beast, number>> = { kinnari: 45, vanara: 30, yaksha: 150 };
/** Experience one level takes. */
export const xpFor = (level: number): number => level * 60;
const NAMES: Readonly<Record<Beast, string>> = {
  kinnari: "กินรี",
  vanara: "วานร",
  yaksha: "พญายักษ์",
};
/** What each beast can take. The first two are weaker on purpose: they teach the fight. */
const HEALTH: Readonly<Record<Beast, number>> = { kinnari: 36, vanara: 30, yaksha: 220 };
/** Metres round the hero in which a beast shows on the map. */
const MAP_REACH = 17;
/** Metres the hero sees onto the map, and walks before looking again. */
const SEEN = 12;
const STEP = 4;
/** Metres in which a shrine wakes, and in which a living beast keeps the hero from its counter. */
const SHRINE_REACH = 2.3;
const UNSAFE = 7;

/** The plan drawn last: leaving for a ground draws it, and arriving there reads it again. */
let drawn: { readonly of: string; readonly map: IForestMap } | undefined;
/** The plan of one ground of one hunt: the same every time it is walked. */
function planOf(run: number, stage: number): IForestMap {
  const of = `${run}/${stage}`;
  if (drawn?.of !== of)
    drawn = {
      map: createForestMap(
        createRandom(DROP_SEED + run + (stage - 1) * 1000),
        stage >= GROUNDS,
        groundsOf(run)[stage - 1]?.shape,
      ),
      of,
    };
  return drawn.map;
}
/** The gate back, then the gate on: each glows with the light of the place beyond. */
const lightsOf = (run: number, stage: number): number[] =>
  [-2, 0].map((step) => groundsOf(run)[stage + step]?.aura ?? CAMP_AURA);

export class Play extends Scene<GameState, IPhysicsContext> {
  static override readonly initialState: GameState = {
    paused: false,
    area: "forest",
    panel: "",
    near: "",
    cowries: 40,
    dust: 0,
    rolls: 0,
    stash: [],
    killsVanara: 0,
    killsKinnari: 0,
    killsYaksha: 0,
    lit: [],
    checkpoint: -1,
    runs: 0,
    boons: [],
    offer: [],
    blessed: [],
    stage: 1,
    ways: [],
    atlas: {},
    trodden: [],
    explored: 0,
    mapOutline: "",
    mapOpen: false,
    uiReady: false,
    heroClass: "",
    saves: {},
    heroRequest: "",
    maxHealth: 100,
    mana: 100,
    maxMana: 100,
    manaFlask: FLASK.charges,
    level: 1,
    xp: 0,
    fps: 0,
    bagOpen: false,
    marks: [],
    log: [],
    uiRequest: "",
    runReady: 0,
    spellCooldown: 0,
    abilityCooldown: 0,
    abilityUses: 0,
    baseDamage: 12,
    damage: 12,
    damageHits: 0,
    deaths: 0,
    dropProof: 0,
    dropSequence: "",
    enemiesDefeated: 0,
    equippedItem: "",
    blades: 0,
    flying: 0,
    riding: 0,
    gameOver: 0,
    gameWon: 0,
    health: 100,
    inventory: [],
    inventoryFullRefused: 0,
    inventorySlots: [],
    lastDamage: 0,
    lastDrop: "",
    lineOfSightBlocked: 0,
    modifierActive: 0,
    pendingLoot: "",
    pendingLootItem: "",
    pendingLootQuantity: 0,
    phase: "playing",
    playerX: SPAWN.x,
    playerY: SPAWN.y,
    playerZ: SPAWN.z,
    room: 1,
    saveCount: 0,
    visibleEnemyAggro: 0,
    wallEnemyAggro: 0,
  };

  #fighters: Readonly<Record<Look, IMannequin>> | undefined;
  #sky: Texture | undefined;
  #plants: ForestModels | undefined;
  #camp: CampModels | undefined;
  #wilds: WildModels | undefined;
  #buffalo: IMannequin | undefined;
  #surfaces: ISurfaceTextures | undefined;
  #dungeon: IDungeon | undefined;
  #yard: ReturnType<typeof createCamp> | undefined;

  #environmentSample: IEnvironmentSample | undefined;
  #materialLighting: ReturnType<typeof createMaterialLighting> | undefined;

  override async load(ctx: GameCtx): Promise<void> {
    // Seven dressed bodies on one skeleton, and one clip set per body shape (`tools/`).
    // Cloud progress is read beside the models and awaited here, so it is in place before enter()
    // seeds ctx.state from the local cache hydrateProgress left behind.
    // The save comes first: it says whether this is the camp or the ruins, and each loads only its own.
    const saved = await hydrateProgress(Play.initialState);
    const hero = saved.area === "camp" && isHeroId(saved.heroClass) ? saved.heroClass : undefined;
    const looks: readonly Look[] = hero === undefined ? LOOKS : [hero, ...FOLK];
    const rides = isHeroId(saved.heroClass) && HEROES[saved.heroClass].rides === true;
    const [maleClips, femaleClips, bodies, sky, buffalo] = await Promise.all([
      ctx.assets.model<IMannequin>("fighters/clips-m.glb"),
      ctx.assets.model<IMannequin>("fighters/clips-f.glb"),
      Promise.all(looks.map((look) => ctx.assets.model<IMannequin>(`fighters/${look}.glb`))),
      // Only the photo-sky override reads the photograph; the atmosphere sky is computed.
      SKY_OPTIONS.sky === "photo" ? ctx.assets.texture("sky.jpg") : undefined,
      rides ? ctx.assets.model<IMannequin>("wilds/buffalo.glb") : undefined,
    ]);
    this.#buffalo = buffalo;
    this.#sky = sky;
    this.#fighters = Object.fromEntries(
      looks.map((look, index) => [
        look,
        {
          animations: (FEMALE.has(look) ? femaleClips : maleClips).animations,
          scene: bodies[index]?.scene,
        },
      ]),
    ) as unknown as Record<Look, IMannequin>;
    const [plants, pieces, ground, groundNormal, cliff, cliffNormal, stone, stoneNormal] =
      await Promise.all([
        Promise.all(
          PLANTS.map(
            async (name) =>
              [name, await ctx.assets.model<IMannequin>(`forest/${name}.glb`)] as const,
          ),
        ),
        Promise.all(
          (hero === undefined ? (["yantra"] as const) : CAMP_PIECES).map(
            async (name) => [name, await ctx.assets.model<IMannequin>(`camp/${name}.glb`)] as const,
          ),
        ),
        ctx.assets.texture("forest/ground.jpg"),
        ctx.assets.texture("forest/ground-normal.jpg"),
        ctx.assets.texture("forest/cliff.jpg"),
        ctx.assets.texture("forest/cliff-normal.jpg"),
        ctx.assets.texture("forest/stone.jpg"),
        ctx.assets.texture("forest/stone-normal.jpg"),
      ]);
    this.#plants = Object.fromEntries(plants) as unknown as ForestModels;
    // Out in the forest this is the waypoints' yantra and nothing else.
    this.#camp = Object.fromEntries(pieces) as unknown as CampModels;
    // The camp has no beasts.
    if (hero === undefined)
      this.#wilds = Object.fromEntries(
        await Promise.all(
          WILDS.map(
            async (name) =>
              [name, await ctx.assets.model<IMannequin>(`wilds/${name}.glb`)] as const,
          ),
        ),
      ) as unknown as WildModels;
    this.#surfaces = { cliff, cliffNormal, ground, groundNormal, stone, stoneNormal };
    // Sky preparation stays behind the generated sky path, which knows which cloud data it needs.
    await prepareSky(ctx.assets.memo);
    // The place is built here, a frame between each piece: all of it in enter() was one long freeze.
    const { runs, stage } = saved;
    const area = groundsOf(runs)[stage - 1] ?? groundsOf(runs)[0];
    const place: (() => void)[] =
      hero === undefined
        ? [
            () => void planOf(runs, stage),
            () => {
              this.#dungeon = createDungeon(
                planOf(runs, stage),
                area,
                this.#wilds,
                lightsOf(runs, stage),
              );
            },
          ]
        : [
            () => {
              this.#yard = createCamp(
                this.#camp as CampModels,
                createRandom(DROP_SEED),
                area?.aura ?? CAMP_AURA,
              );
            },
          ];
    const paintSky = () =>
      setupSky(ctx.scene, this.#sky, ctx.renderer.softwareAdapter !== undefined);
    await addInSlices([...place, paintSky], (build) => build(), { marker: false, sliceSize: 1 });
    this.#environmentSample = await sampleEnvironment(ctx.renderer.raw, ctx.scene, {
      web: getPlatform().runtime === "web",
      rendererKind: ctx.renderer.kind,
      webglFallback: isWebGLFallbackRenderer(ctx.renderer.raw),
      mobile: isMobile(),
      software: ctx.renderer.softwareAdapter !== undefined,
    });
  }

  override enter(ctx: GameCtx): SceneFrame<GameState, IPhysicsContext> {
    const fighters = this.#fighters;
    if (fighters === undefined || this.#plants === undefined || this.#surfaces === undefined)
      throw new Error("Play.enter ran before load() finished.");
    // The UI's connection outlives the scene: a UI that announced itself before this enter stays ready.
    const { uiReady: _uiReady, ...restored } = loadProgress(Play.initialState);
    ctx.state.set({
      ...restored,
      saves: savedLevels(),
      bagOpen: false,
      blades: 0,
      flying: 0,
      riding: 0,
      heroRequest: "",
      marks: [],
      near: "",
      panel: "",
      runReady: 0,
      uiRequest: "",
    });
    ctx.state.flush();
    /** Go on as this class, from nothing when it has no save or `afresh`; with no class, go back to choosing. */
    const begin = (heroClass: HeroId | "", afresh = false): void => {
      if (selectProgress(heroClass) && !afresh) {
        const { uiReady: _connected, ...saved } = loadProgress(Play.initialState);
        ctx.state.set({ ...saved, runReady: 0 });
        ctx.state.flush();
        void ctx.goto("play");
        return;
      }
      const { uiReady: _ready, ...fresh } = Play.initialState;
      const hero = heroClass === "" ? undefined : HEROES[heroClass];
      ctx.state.set({
        ...fresh,
        heroClass,
        saves: savedLevels(),
        // A new hero hunts a new forest too.
        runs: huntsBegun() + 1,
        ...(hero === undefined
          ? {}
          : {
              baseDamage: hero.damage,
              damage: hero.damage,
              health: hero.health,
              maxHealth: hero.health,
              area: "camp" as const,
              playerX: CAMP_SPAWN.x,
              playerY: CAMP_SPAWN.y,
              playerZ: CAMP_SPAWN.z,
            }),
      });
      ctx.state.flush();
      saveProgress(ctx.state);
      void ctx.goto("play");
    };

    const camp = restored.area === "camp" && isHeroId(restored.heroClass);
    /**
     * Go to a ground of this hunt, or to the camp (0). `at` is where in it: the way in, the way on
     * from it, its waypoint, or the last shrine touched there; in the camp only its gate counts.
     * The place is rebuilt, so its beasts are back, but what was found there is remembered.
     */
    let leaving = false;
    let [crossing, gone] = [CROSSING, false];
    const arrival = (
      to: number,
      at: "in" | "last" | "onward" | "waypoint" = "in",
      newHunt = false,
    ): Partial<GameState> => {
      const before = ctx.state.getState();
      const runs = before.runs + (newHunt ? 1 : 0);
      const stage = to !== 0 ? to : newHunt ? 1 : before.stage;
      const { checkpoint, explored, lit, trodden } = before;
      const atlas: GameState["atlas"] = newHunt
        ? {}
        : { ...before.atlas, [before.stage]: { checkpoint, explored, lit, trodden } };
      const found = atlas[stage] ?? { checkpoint: -1, explored: 0, lit: [], trodden: [] };
      let landing: { x: number; y: number; z: number } = at === "onward" ? CAMP_GATE : CAMP_SPAWN;
      if (to !== 0) {
        const { exits, shrines } = planOf(runs, stage);
        const shrine = shrines[at === "waypoint" ? 0 : at === "last" ? found.checkpoint : -1];
        const way = at === "onward" ? exits.onward : undefined;
        landing = SPAWN.clone();
        if (shrine !== undefined) landing = { x: shrine.x, y: SPAWN.y, z: shrine.z };
        // A few steps in from the gate, facing the ground and not back out of it.
        else if (way !== undefined)
          landing = {
            x: way.x + Math.sin(way.facing) * 3,
            y: SPAWN.y,
            z: way.z + Math.cos(way.facing) * 3,
          };
      }
      return {
        ...found,
        area: to === 0 ? "camp" : "forest",
        atlas,
        gameWon: 0,
        mapOpen: false,
        marks: [],
        panel: "",
        phase: "playing",
        playerX: landing.x,
        playerY: landing.y,
        playerZ: landing.z,
        runReady: 0,
        runs,
        stage,
        ...(newHunt ? { blessed: [], boons: [], offer: [], ways: [] } : {}),
      };
    };
    const travel = (...to: Parameters<typeof arrival>): void => {
      leaving = true;
      ctx.state.set(arrival(...to));
      ctx.state.flush();
      saveProgress(ctx.state);
    };

    /**
     * A fall ends the hunt: whole again in the camp, and the next forest is another one. Boons go
     * with the hunt; the bag, the purse and the level stay.
     */
    const reborn = (): Partial<GameState> => {
      const { maxHealth, maxMana } = ctx.state.getState();
      return { ...arrival(0, "in", true), gameOver: 0, health: maxHealth, mana: maxMana };
    };

    const camera = ctx.camera as PerspectiveCamera;
    const lighting = setupLighting(
      ctx.scene,
      ctx.renderer.raw as Parameters<typeof setupLighting>[1],
      isMobile(),
      { sceneResources: ctx.sceneResources },
    );
    // isMobile() arrives as an argument because src/render/ imports no framework package: the
    // platform decision is made here, in portable game code, exactly like createRandom.
    const materialEnvironment = {
      web: getPlatform().runtime === "web",
      rendererKind: ctx.renderer.kind,
      webglFallback: isWebGLFallbackRenderer(ctx.renderer.raw),
      mobile: isMobile(),
      software: ctx.renderer.softwareAdapter !== undefined,
    };
    let materialTier: QualityTier = "low";
    setupPost(ctx.renderer, ctx.scene, camera, {
      sceneResources: ctx.sceneResources,
      onTierChanged: (tier) => {
        materialTier = tier;
        this.#materialLighting?.setEnabled(materialLightingEnabled(tier, materialEnvironment));
      },
      godraysLight: lighting.key,
      mobile: isMobile(),
      software: ctx.renderer.softwareAdapter !== undefined,
      gpuClass: ctx.renderer.gpuClass?.class,
    });
    const loading = createLoadingScreen(ctx);
    ctx.add(camera);
    const cameraRig = createDungeonCamera(camera);
    ctx.viewport.resize();
    const showTouchControls = isMobile() && isTouchscreenAvailable();
    const touchControls = showTouchControls
      ? ctx.entities.add("touch-controls", new TouchControls(camera))
      : undefined;

    const map = camp ? undefined : planOf(restored.runs, restored.stage);
    const grounds = groundsOf(restored.runs);
    const area = grounds[restored.stage - 1] ?? grounds[0];
    const power = area?.power ?? 1;
    if (!camp) setHour(ctx.scene, lighting.key, area?.light);
    const weather = camp || area?.air === undefined ? undefined : createWeather(area.air);
    for (const cloud of weather?.clouds ?? []) ctx.add(cloud);
    const lights = lightsOf(restored.runs, restored.stage);
    const dungeon = this.#dungeon;
    const yard = this.#yard;
    if ((camp ? yard : dungeon) === undefined)
      throw new Error("Play.enter found another place than load() built.");
    const place = dungeon?.group ?? yard?.group;
    if (place !== undefined) ctx.add(place);
    const solids = dungeon?.solids ?? yard?.solids;
    if (solids !== undefined)
      buildStaticColliders(ctx, solids, {
        collisionLayer: WORLD_LAYER,
        collisionMask: PLAYER_LAYER | HOSTILE_LAYER,
      });

    dressSurfaces(this.#surfaces, camp ? undefined : area);
    const sown = createRandom(DROP_SEED + restored.runs + (restored.stage - 1) * 1000);
    ctx.add(
      map === undefined
        ? createCampForest(this.#plants, createRandom(DROP_SEED))
        : createForest(this.#plants, sown, map, STRIP, area),
    );
    if (camp) {
      for (const layer of createFire({ lifetime: 0.85, seed: DROP_SEED, size: 0.62 })) {
        const fireLayer = ctx.add(new GPUParticles3D(layer));
        fireLayer.position.set(FIRE_AT.x, 0.15, FIRE_AT.z);
      }
    }
    // The first clearing, the court and the temple always have theirs; the rest share what is left.
    const swarms =
      map === undefined
        ? [-9, -2, 5, 12, 20].map((x) => ({ x, z: 0 }))
        : [...map.clearings].sort((a, b) => b.zone - a.zone).slice(0, 6);
    for (const { x, z } of swarms) {
      for (const layer of createFireflies({ amount: 24, size: 0.05 })) {
        const swarm = ctx.add(new GPUParticles3D(layer));
        swarm.position.set(x, 1.2, z - 3);
        swarm.scale.setScalar(3);
      }
    }

    // Motes adrift in the light of every way out.
    for (const [index, { x, z }] of Object.values(map?.exits ?? {}).entries())
      for (const layer of createFireflies({ amount: 30, color: lights[index], size: 0.07 })) {
        const motes = ctx.add(new GPUParticles3D(layer));
        motes.position.set(x, 1.1, z);
        motes.scale.setScalar(1.6);
      }

    const heroId = restored.heroClass;
    if (!isHeroId(heroId)) {
      const chooser = openChooser(ctx, fighters, camera, begin);
      return (frameCtx, dt) => {
        loading.update();
        chooser(frameCtx, dt);
      };
    }
    const hero = HEROES[heroId];

    const inventory = new Inventory(6);
    const savedSlots = stacksOf(restored.inventorySlots);
    const stash = new Inventory(24);
    stash.restore(stacksOf(restored.stash).slice(0, stash.capacity));
    const savedEquipped = itemId(restored.equippedItem) ? restored.equippedItem : undefined;
    if (savedSlots.length > 0 || savedEquipped !== undefined) {
      inventory.restore(savedSlots, savedEquipped);
    } else {
      inventory.add("rusted-blade", 1);
      inventory.add("ember-blade", 1);
      inventory.add("potion", 2);
      // The hero starts with the rusted blade in hand, so the HUD names the sword the figure holds.
      inventory.equip("rusted-blade");
    }

    let logId = restored.log.at(-1)?.id ?? 0;
    const note = (kind: LogLine["kind"], text: string): void => {
      logId += 1;
      ctx.state.set({ log: [...ctx.state.getState().log.slice(-39), { id: logId, kind, text }] });
    };
    const maxManaAt = (level: number): number => hero.mana + (level - 1) * 10;
    let mana = Math.min(restored.mana, maxManaAt(restored.level));
    let manaFlask = restored.manaFlask;
    const earn = (amount: number): void => {
      let { level, xp } = ctx.state.getState();
      xp += amount;
      while (xp >= xpFor(level)) {
        xp -= xpFor(level);
        level += 1;
        mana = maxManaAt(level);
        note("info", `ขึ้นเลเวล ${level} มนตราสูงสุดเป็น ${mana}`);
      }
      ctx.state.set({ level, maxMana: maxManaAt(level), xp });
    };
    ctx.state.set({ maxMana: maxManaAt(restored.level) });

    // A save from before the forest grew, or from another plan, may stand inside a wall by now.
    const stands = map === undefined || map.walkable(restored.playerX, restored.playerZ);
    const playerRef: { value?: Player } = {};
    const player = new Player(
      ctx,
      fighters[heroId],
      heroId,
      stands ? new Vector3(restored.playerX, restored.playerY, restored.playerZ) : SPAWN.clone(),
      restored.health,
      (amount) => {
        const current = playerRef.value;
        ctx.state.set({ health: current?.health ?? 0, lastDamage: amount });
        note("fight", `เจ้าเสียพลังชีวิต ${amount}`);
        emitPlaytestEvent({ amount, entity: "player", name: "damaged" });
      },
      () => {
        const state = ctx.state.getState();
        ctx.state.set({
          deaths: state.deaths + 1,
          gameOver: 1,
          health: 0,
          phase: "lost",
        });
        // Written down at once: closing the page on the way down does not take the fall back.
        saveProgress({ getState: () => ({ ...ctx.state.getState(), ...reborn() }) });
        emitPlaytestEvent({ entity: "player", name: "died" });
      },
      this.#buffalo === undefined
        ? undefined
        : createCreature({ buffalo: this.#buffalo }, BUFFALO, "buffalo"),
    );
    playerRef.value = player;
    const boon = (id: BoonId): number => sumOf(ctx.state.getState().boons, id);
    /** What a blow is worth with the hunt's boons on it. */
    const mighty = (amount: number): number => Math.round(amount * (1 + boon("might")));
    player.haste = 1 + boon("wind");
    player.equippedItem = inventory.equipped?.itemId ?? "";
    ctx.entities.add("player", player);

    const emitter = (options: IActionRpgVfxOptions) => ({
      count: options.burstCount,
      particles: ctx.add(new GPUParticles3D(options)),
    });
    const attackVfx = emitter(createAttackArc());
    const hitVfx = emitter(createHitBurst());
    const surgeVfx = emitter(createArcaneSurge());

    // One spell slot, wired the way the kit's AGENTS.md tells a game to wire one. The world owns the
    // pooled lights, the floor marks and the shake; damage stays here, in `strike`.
    const spellWorld = new SpellWorld({
      add: (object) => void ctx.add(object),
      camera: ctx.camera,
      castSlots: 8,
      groundAt: () => 0,
      scene: ctx.scene,
    });
    const casts = new CastPool(spellWorld);
    const fireball = createFireball(spellWorld);
    const spellTarget = new Vector3();
    const spellObservations = { casts: 0 };
    ctx.entities.add("spell", spellObservations);
    // A burst is a request: the engine gives it its own slots, so an older burst keeps flying where it began.
    // Scratch vectors: the native compiler (ScriptW) takes a burst's origin and direction as Vector3.
    const burstAt = new Vector3();
    const burst = (
      vfx: ReturnType<typeof emitter>,
      position: { readonly x: number; readonly y: number; readonly z: number },
      name: string,
    ): void => {
      vfx.particles.emitParticle({
        count: vfx.count,
        origin: burstAt.set(position.x, position.y, position.z),
      });
      emitPlaytestEvent({ entity: "player", name });
    };

    const enemies = new Map<number, Enemy>();
    const damageStats = new StatBlock(hero.damage);
    let elapsed = 0;
    let saveRequested = false;
    let enemyIndex = 0;
    // The map opens in a circle round every place the hero has stood.
    const trodden = map === undefined ? [] : [...restored.trodden];
    const floor: { seen: boolean; x: number; z: number }[] = [];
    if (map !== undefined) {
      for (let x = map.bounds.x[0]; x < map.bounds.x[1]; x += 3)
        for (let z = map.bounds.z[0]; z < map.bounds.z[1]; z += 3)
          if (map.walkable(x, z)) floor.push({ seen: false, x, z });
      ctx.state.set({
        mapOutline: map.rim
          .map((line) => `M${line.map((at) => `${at.x.toFixed(1)} ${at.z.toFixed(1)}`).join("L")}Z`)
          .join(""),
      });
    }
    const reveal = (x: number, z: number): void => {
      for (const at of floor) at.seen ||= Math.hypot(at.x - x, at.z - z) < SEEN;
    };
    for (let at = 0; at < trodden.length; at += 2) reveal(trodden[at] ?? 0, trodden[at + 1] ?? 0);
    /** Has this place come out of the dark on the map? */
    const seen = (x: number, z: number): boolean => {
      for (let at = 0; at < trodden.length; at += 2)
        if (Math.hypot((trodden[at] ?? 0) - x, (trodden[at + 1] ?? 0) - z) < SEEN) return true;
      return false;
    };
    const zoneHere = (): number => {
      if (map === undefined) return 0;
      const { x, z } = player.mesh.position;
      let known = false;
      for (let at = 0; at < trodden.length && !known; at += 2)
        known = Math.hypot((trodden[at] ?? 0) - x, (trodden[at + 1] ?? 0) - z) < STEP;
      if (!known) {
        trodden.push(Math.round(x), Math.round(z));
        reveal(x, z);
        const share = floor.filter((at) => at.seen).length / Math.max(1, floor.length);
        ctx.state.set({ explored: Math.round(share * 100), trodden: [...trodden] });
      }
      return map.clearings[map.clearingAt(x, z)]?.zone ?? 1;
    };
    let currentRoom = camp ? 0 : 1;
    currentRoom = zoneHere();
    const pendingStacks: ItemStack[] = [];
    const pendingVisuals: Array<ReturnType<typeof createLootVisual>> = [];
    let lastDropSeed: number | undefined;

    const syncInventory = (): void => {
      const equipped = inventory.equipped?.itemId ?? "";
      ctx.state.set({
        equippedItem: equipped,
        inventory: inventory.labels(),
        inventorySlots: inventory.snapshot(),
      });
      player.equippedItem = equipped;
    };

    const syncPendingLoot = (): void => {
      const first = pendingStacks[0];
      ctx.state.set({
        pendingLoot: describeDrops(pendingStacks),
        pendingLootItem: first?.itemId ?? "",
        pendingLootQuantity: pendingStacks.reduce((total, stack) => total + stack.quantity, 0),
      });
    };

    ctx.entities.add("loot", {
      debug: () => ({
        heights: pendingVisuals.map((visual) => visual.position.y),
        shown: pendingVisuals.map((visual) => visual.name),
      }),
    });
    /** Leave what the bag refused on the ground, fanned out round where it fell. */
    const retainLoot = (stack: ItemStack, from: Vector3): void => {
      const visual = createLootVisual(stack.itemId);
      // Turning by the golden angle never lines two up; a taken spot or a rock is passed over.
      for (let turn = 0; turn < 60; turn += 1) {
        const away = 0.8 + turn * 0.12;
        // A body's position is its middle, so the ground is named here and not copied from it.
        visual.position.set(
          from.x + Math.sin(turn * 2.4) * away,
          0,
          from.z + Math.cos(turn * 2.4) * away,
        );
        // Faces the lens, give or take: a charm seen from behind is a blank slip.
        visual.rotation.y = Math.sin(turn * 2.4) * 0.5 - VIEW_TURN;
        const { x, z } = visual.position;
        if (map?.walkable(x, z) === false) continue;
        if (pendingVisuals.every((other) => other.position.distanceTo(visual.position) > 0.95))
          break;
      }
      ctx.add(visual);
      this.#materialLighting?.enroll(visual);
      pendingStacks.push(stack);
      pendingVisuals.push(visual);
      syncPendingLoot();
    };

    const retainOrSwapPendingLoot = (
      index: number,
      stack: ItemStack,
      remainder: number,
    ): boolean => {
      const displaced = inventory.swapFirst({ itemId: stack.itemId, quantity: remainder });
      if (displaced === undefined) {
        pendingStacks[index] = { ...stack, quantity: remainder };
        return remainder !== stack.quantity;
      }
      pendingStacks[index] = displaced;
      const visual = pendingVisuals[index];
      if (visual !== undefined) {
        // Something else lies there now.
        const swapped = createLootVisual(displaced.itemId);
        swapped.position.copy(visual.position);
        swapped.rotation.copy(visual.rotation);
        this.#materialLighting?.release(visual);
        visual.removeFromParent();
        ctx.add(swapped);
        this.#materialLighting?.enroll(swapped);
        pendingVisuals[index] = swapped;
      }
      return true;
    };

    const collectPendingLoot = (): boolean => {
      let changed = false;
      for (let index = 0; index < pendingStacks.length; ) {
        const stack = pendingStacks[index];
        if (stack === undefined) break;
        const remainder = inventory.add(stack.itemId, stack.quantity);
        if (remainder > 0) {
          changed = retainOrSwapPendingLoot(index, stack, remainder) || changed;
          index += 1;
          continue;
        }
        pendingStacks.splice(index, 1);
        const visual = pendingVisuals[index];
        if (visual !== undefined) this.#materialLighting?.release(visual);
        visual?.removeFromParent();
        pendingVisuals.splice(index, 1);
        changed = true;
      }
      if (changed) {
        // Taking something off the ground is the one loot moment in this game, so it is the one the
        // figure bends down for.
        player.pickup();
        syncInventory();
        syncPendingLoot();
      }
      return changed;
    };

    syncPendingLoot();

    const syncEquipmentStat = (): void => {
      damageStats.remove("equipment");
      const equipped = inventory.equipped?.itemId;
      const equippedDefinition =
        equipped === undefined
          ? undefined
          : Object.values(ITEMS).find((item) => item.id === equipped);
      const bonus =
        equippedDefinition !== undefined && "attackBonus" in equippedDefinition
          ? (equippedDefinition.attackBonus ?? 0)
          : 0;
      if (bonus !== 0) damageStats.apply({ add: bonus, source: "equipment" }, elapsed);
      syncInventory();
    };
    syncEquipmentStat();

    const onEnemyDeath = (enemy: Enemy): void => {
      // The entity stays registered so the body keeps animating its death clip and answering
      // `debug()`; only the AI stops, which is what `alive` is for. Freeing it here would delete
      // the corpse on the same frame the player earned it.
      const seed = DROP_SEED + enemyIndex++;
      lastDropSeed = seed;
      const drops = rollDrops(seed);
      let refused = false;
      for (const drop of drops) {
        const remainder = inventory.add(drop.itemId, drop.quantity);
        if (remainder > 0) {
          refused = true;
          retainLoot({ itemId: drop.itemId, quantity: remainder }, enemy.mesh.position);
        }
      }
      const state = ctx.state.getState();
      ctx.state.set({
        enemiesDefeated: state.enemiesDefeated + 1,
        inventoryFullRefused: refused ? 1 : state.inventoryFullRefused,
        lastDrop: describeDrops(drops),
      });
      syncInventory();
      note(
        "fight",
        `ปราบ${enemy.kind?.name ?? NAMES[enemy.beast]}ได้ ค่าประสบการณ์ ${Math.round(XP[enemy.beast] * power)}`,
      );
      for (const drop of drops)
        note("loot", `ได้ ${ITEM_NAMES.get(drop.itemId) ?? drop.itemId} x${drop.quantity}`);
      earn(Math.round(XP[enemy.beast] * power));
      const before = questsDone(killsOf(state));
      const counted = { [KILLS[enemy.beast]]: state[KILLS[enemy.beast]] + 1 };
      const done = questsDone(killsOf({ ...state, ...counted }));
      player.heal(boon("thirst"));
      let gained = Math.round(BOUNTY[enemy.beast] * (1 + boon("purse")));
      for (const quest of QUESTS.slice(before, done)) {
        gained += quest.reward;
        note("info", `ภารกิจสำเร็จ ${quest.arrives}มาอยู่ที่ค่ายแล้ว`);
      }
      ctx.state.set({ ...counted, cowries: state.cowries + gained });
      note("loot", `ได้ ${gained} เบี้ย`);
      manaFlask = Math.min(FLASK.charges, manaFlask + 1);
      emitPlaytestEvent({ entity: "enemy", name: "defeated" });
      if (enemy.boss) {
        ctx.state.set({ gameWon: 1, phase: "won" });
        // Beasts come back when a ground is walked again; what its giant paid does not.
        const { blessed, runs, stage } = ctx.state.getState();
        if (!blessed.includes(stage))
          ctx.state.set({
            blessed: [...blessed, stage],
            offer: offerOf(DROP_SEED + runs * 101 + stage),
          });
        saveRequested = true;
        emitPlaytestEvent({ entity: "boss", name: "defeated" });
      }
    };

    const spits = new Spits(ctx, (x, z) => map?.walkable(x, z) ?? true);
    /** Seconds of poison left, and seconds to its next bite. */
    const venom = { left: 0, next: 0 };
    const sicken = (seconds: number, said: string): void => {
      if (player.dead) return;
      if (venom.left <= 0) {
        venom.next = 0.5;
        note("fight", said);
        emitPlaytestEvent({ entity: "player", name: "poisoned" });
      }
      venom.left = Math.max(venom.left, seconds);
    };
    const bite = (amount: number, venomous = false): void => {
      player.takeDamage(Math.round(amount * power * guardOf(ctx.state.getState().boons)));
      if (venomous) sicken(VENOM.seconds, "เจ้าติดพิษ");
    };
    const pools =
      map === undefined || area?.pools === undefined
        ? undefined
        : createPools(map, area.pools.color);
    if (pools !== undefined) ctx.add(pools.object);
    const updateVenom = (dt: number): void => {
      const { x, z } = player.mesh.position;
      if (area?.pools !== undefined && pools?.covers(x, z) === true && !player.airborne)
        sicken(VENOM.pool, area.pools.said);
      if (venom.left <= 0 || player.dead) return;
      venom.left -= dt;
      venom.next -= dt;
      if (venom.next > 0) return;
      venom.next += VENOM.tick;
      // Poison weakens and never kills: the last blow is always a beast's.
      const drain = Math.min(player.health - 1, Math.round(VENOM.damage * power));
      if (drain > 0) player.takeDamage(drain);
    };

    const wilds = this.#wilds;
    const addEnemy = (
      id: string,
      position: Vector3,
      options: { readonly beast: Beast; readonly boss?: boolean; readonly health?: number },
    ): Enemy => {
      const enemy = new Enemy(ctx, fighters[options.beast], position, player.body.body, {
        ...options,
        ...(area?.beasts === undefined
          ? {}
          : { kind: area.beasts[options.beast], ...(wilds === undefined ? {} : { wilds }) }),
        ...(options.health === undefined ? {} : { health: Math.round(options.health * power) }),
        // Claws and the giant's ground blow stay below a flyer; what is spat does not.
        onAttack: (amount) => {
          if (!player.airborne) bite(amount, enemy.kind?.venom);
        },
        onSpit: ({ kind, mesh }, damage) =>
          spits.throw(mesh.position, player.mesh.position, kind?.spit ?? 0xffffff, () =>
            bite(damage, kind?.venom),
          ),
        onDeath: onEnemyDeath,
        onSlam: (at) => {
          burst(surgeVfx, at, "boss-slam");
          burst(hitVfx, at, "vfx-hit");
        },
      });
      enemies.set(enemy.id, enemy);
      ctx.entities.add(id, enemy);
      return enemy;
    };

    /** Nothing that bites lives in the camp. */
    const lair = (...of: Parameters<typeof addEnemy>): Enemy | undefined =>
      camp ? undefined : addEnemy(...of);
    const town = camp ? openTown(ctx, fighters, questsDone(killsOf(restored))) : undefined;
    const visibleEnemy = lair("enemy.visible", new Vector3(-6.3, 0.78, 0.8), {
      beast: "vanara",
      health: 60,
    });
    const wallEnemy = lair("enemy.behind-wall", new Vector3(-8, 0.78, -3), {
      beast: "vanara",
      health: 30,
    });
    let boss: Enemy | undefined;
    let kinnariCourt = 0;
    const shown = new Set<Beast>(["vanara"]);
    /** Beasts still to be made: a whole ground of them in one frame is a freeze. */
    const unborn: (() => void)[] = [];
    for (const [index, spawn] of (map?.spawns ?? []).entries()) {
      const { beast, clearing, x, z } = spawn;
      const inCourt = map?.clearings[clearing]?.zone === 2;
      // The names a scenario can count on; the rest go by their number.
      const id = spawn.boss
        ? "boss"
        : inCourt && kinnariCourt++ === 0
          ? "enemy.room-two"
          : `enemy.${index}`;
      const rise = (): Enemy =>
        addEnemy(id, new Vector3(x, 0.78, z), {
          beast,
          boss: spawn.boss,
          health: HEALTH[beast],
        });
      // One of each kind is enough to warm its shaders; the rest wait until the hero comes near.
      if (spawn.boss) boss = rise();
      else if (shown.has(beast))
        unborn.push(() => {
          const enemy = rise();
          enemy.mesh.visible = false;
          this.#materialLighting?.enroll(enemy.mesh);
        });
      else rise();
      shown.add(beast);
    }

    const lit = new Set(restored.lit);
    if (map !== undefined && dungeon !== undefined) {
      const yantras = createYard(this.#camp ?? {});
      for (const { x, z } of map.shrines.slice(0, WAYPOINTS)) yantras.put("yantra", [x, 0, z]);
      yantras.bake(dungeon.group);
      for (const shrine of lit) dungeon.wake(shrine);
    }
    /** Touch whatever shrine the hero stands at. Returns the waypoint, when it is safe to use it. */
    const atShrine = (): SpotId | "" => {
      const at = player.mesh.position;
      const touched = map?.shrines.findIndex(
        ({ x, z }) => Math.hypot(x - at.x, z - at.z) < SHRINE_REACH,
      );
      if (touched === undefined || touched < 0) return "";
      const waypoint = touched < WAYPOINTS;
      if (touched !== ctx.state.getState().checkpoint) {
        if (!lit.has(touched)) {
          lit.add(touched);
          dungeon?.wake(touched);
          burst(surgeVfx, at, "shrine");
          note(
            "info",
            waypoint ? "ปลุกยันต์ทางไกลแล้ว เดินทางมาแผนที่นี้ได้จากทุกยันต์" : "พบจุดบันทึกแล้ว เดินทางมาที่นี่ได้",
          );
        }
        ctx.state.set({ checkpoint: touched, lit: [...lit] });
        saveRequested = true;
      }
      const { stage, ways } = ctx.state.getState();
      if (waypoint && !ways.includes(stage)) ctx.state.set({ ways: [...ways, stage] });
      return waypoint ? "waypoint" : "checkpoint";
    };
    const exits = Object.entries(map?.exits ?? {}) as [
      "back" | "onward",
      { x: number; z: number },
    ][];
    /** What the hero stands at out here. With a beast close by, nothing answers. */
    const atSpot = (): SpotId | "" => {
      const at = player.mesh.position;
      const spot =
        atShrine() ||
        (exits.find(([, { x, z }]) => Math.hypot(x - at.x, z - at.z) < SHRINE_REACH)?.[0] ?? "");
      return spot !== "" && enemiesNear(enemies, at, UNSAFE).length === 0 ? spot : "";
    };

    const facing = new Vector3();
    const slash = createSlash();
    ctx.add(slash.object);
    /** The damage half of a swing. The clip is the caller's: a spell and a sword do not play the
     * same animation, and both of them reach this function. */
    const strike = (amount: number): void => {
      player.facingVector(facing);
      slash.swing(player.mesh.position, Math.atan2(facing.x, facing.z), player.sweep);
      slash.object.position.y += player.lift;
      const sparks = player.attackOrigin();
      sparks.y = slash.object.position.y;
      burst(attackVfx, sparks, "vfx-attack");
      const hits = ctx.physics.directSpaceState.intersectShape({
        collisionMask: HOSTILE_LAYER,
        maxResults: 16,
        position: player.attackOrigin(),
        shape: ATTACK_SHAPE,
      });
      let hitCount = 0;
      for (const hit of hits) {
        const enemy = enemies.get(hit.body.id);
        if (enemy === undefined) continue;
        enemy.takeDamage(mighty(amount));
        if (hit.position !== undefined) burst(hitVfx, hit.position, "vfx-hit");
        hitCount += 1;
      }
      const state = ctx.state.getState();
      ctx.state.set({
        damageHits: state.damageHits + hitCount,
        lastDamage: Math.round(amount),
      });
      emitPlaytestEvent({ amount: Math.round(amount), entity: "player", name: "attack" });
    };

    /** Damage from anything that is not the blade: a shot, the mist, the talisman. */
    const hurt = (enemy: Enemy, amount: number): void => {
      enemy.takeDamage(mighty(amount));
      ctx.state.set({ damageHits: ctx.state.getState().damageHits + 1 });
    };
    const shots = new Projectiles(ctx, enemies, hurt, (at) => burst(hitVfx, at, "vfx-hit"));
    const muzzle = new Vector3();
    const muzzleTurn = new Vector3();
    const seenFrom = new Vector3();
    /** One shot per angle, all along the way the figure faces when the weapon goes off. */
    const shoot = (
      spec: IShotSpec,
      fan: readonly number[],
      amount: number,
      places: readonly Vector3[] = [],
    ): void => {
      player.facingVector(facing);
      muzzle.copy(player.mesh.position).setY(SPAWN.y + 0.5);
      player.shotOrigin(seenFrom);
      for (const [index, angle] of fan.entries())
        shots.fire(
          createShot(heroId, player.sword),
          muzzle,
          muzzleTurn.copy(facing).applyAxisAngle(UP, angle),
          spec,
          amount,
          places[index] ?? seenFrom,
        );
      if (heroId === "musketeer") burst(hitVfx, seenFrom, "vfx-attack");
      ctx.state.set({ lastDamage: Math.round(amount) });
      emitPlaytestEvent({ amount: Math.round(amount), entity: "player", name: "attack" });
    };

    // The mouse aims at the ground under it. With the mouse at rest, a ranged class turns to the
    // nearest enemy it can see and a blade swings the way the figure already faces.
    const lastPointer = new Vector2(Number.NaN, Number.NaN);
    const raycaster = new Raycaster();
    const chest = new Plane(UP, -0.8);
    const aimPoint = new Vector3();
    let pointerFresh = 0;
    const trackPointer = (dt: number): void => {
      const { buttons, position } = ctx.input.raw.pointer;
      const moved = !Number.isNaN(lastPointer.x) && !lastPointer.equals(position);
      lastPointer.copy(position);
      pointerFresh = moved || buttons !== 0 ? POINTER_AIM : Math.max(0, pointerFresh - dt);
    };
    const nearestInSight = (reach: number): Vector3 | undefined =>
      enemiesNear(enemies, player.mesh.position, reach)
        .map((enemy) => enemy.mesh.position)
        .filter(
          (at) =>
            ctx.physics.directSpaceState.intersectRay({
              collisionMask: WORLD_LAYER,
              from: player.mesh.position,
              to: at,
            }) === undefined,
        )
        .sort(
          (a, b) =>
            a.distanceToSquared(player.mesh.position) - b.distanceToSquared(player.mesh.position),
        )[0];
    /** Turn to the aim and return it, no farther than `reach` from the player. */
    const takeAim = (reach: number): Vector3 => {
      const { height, width } = ctx.viewport.size;
      const mouse = pointerFresh > 0 && touchControls === undefined;
      if (mouse)
        raycaster.setFromCamera(
          new Vector2((lastPointer.x / width) * 2 - 1, 1 - (lastPointer.y / height) * 2),
          camera,
        );
      const found = mouse
        ? raycaster.ray.intersectPlane(chest, aimPoint)
        : hero.shot === undefined
          ? undefined
          : nearestInSight(hero.shot.range);
      if (found) player.face(found);
      if (found) aimPoint.copy(found);
      else {
        player.facingVector(aimPoint);
        aimPoint.multiplyScalar(reach).add(player.mesh.position);
      }
      return aimPoint
        .sub(player.mesh.position)
        .setY(0)
        .clampLength(0, reach)
        .add(player.mesh.position);
    };

    const mist = { at: new Vector3(), left: 0, next: 0 };
    const mistClouds =
      heroId === "shaman"
        ? createGroundMist({ amount: 110, color: 0x26743f, lifetime: 0.5, size: 0.45 }).map(
            (layer) => ctx.add(new GPUParticles3D(layer)),
          )
        : [];
    // The particle system owns `visible`, so an idle cloud waits under the ground instead.
    const parkMist = (): void => {
      for (const cloud of mistClouds) cloud.position.set(0, -200, 0);
    };
    for (const cloud of mistClouds) cloud.scale.set(3, 1, 3);
    parkMist();
    const updateMist = (dt: number): void => {
      if (mist.left <= 0) return;
      mist.left -= dt;
      mist.next -= dt;
      if (mist.next <= 0) {
        mist.next += MIST.tick;
        for (const enemy of enemiesNear(enemies, mist.at, MIST.radius)) hurt(enemy, MIST.damage);
      }
      if (mist.left <= 0) parkMist();
    };
    const skills: Readonly<Record<HeroId, () => void>> = {
      archer: () => shoot({ range: 11, speed: 24 }, ARROW_FAN, hero.damage),
      immortal: () => {
        const at = player.mesh.position;
        player.facingVector(facing);
        const ahead = Math.atan2(facing.x, facing.z);
        const foes = enemiesNear(enemies, at, BLADES.range).map(
          ({ mesh }) => Math.atan2(mesh.position.x - at.x, mesh.position.z - at.z) - ahead,
        );
        const fan = Array.from({ length: BLADES.count }, (_, index) => {
          const foe = foes[index % foes.length];
          return foe === undefined
            ? (index / BLADES.count) * Math.PI * 2
            : foe + (index - (BLADES.count - 1) / 2) * BLADES.spread;
        });
        shoot(BLADES, fan, BLADES.damage);
      },
      musketeer: () => shoot(PELLET, PELLET_FAN, 16),
      shaman: () => {
        mist.at.copy(takeAim(MIST.reach)).setY(0.25);
        mist.left = MIST.seconds;
        mist.next = 0;
        for (const cloud of mistClouds) cloud.position.copy(mist.at);
      },
      swordsman: () => strike(20),
    };
    const { gathers = 0, shot } = hero;
    const blades =
      gathers > 0 ? new Blades(ctx, gathers, () => createShot(heroId, player.sword)) : undefined;
    const updateBlades = (dt: number): void => {
      if (blades === undefined || shot === undefined) return;
      if (player.dead) blades.count = 0;
      player.facingVector(facing);
      if (!blades.update(dt, player.mesh.position, facing)) return;
      takeAim(shot.range);
      const fan = blades.places.map((_, index) => (index - (gathers - 1) / 2) * VOLLEY);
      shoot(shot, fan, Math.round(damageStats.value(elapsed)), blades.places);
      blades.count = 0;
    };
    const attack = (): void => {
      const amount = Math.round(damageStats.value(elapsed));
      if (hero.shot === undefined) strike(amount);
      else shoot(hero.shot, [0], amount);
    };
    let fire: { landed: boolean; readonly cast: ReturnType<typeof casts.cast> } | undefined;
    let fireCooldown = 0;

    const ability = new Ability({
      cooldown: 3,
      duration: 1,
      onExpire: () => {
        damageStats.expire(elapsed);
        ctx.state.set({ modifierActive: 0 });
        emitPlaytestEvent({ entity: "player", name: "ability-expired" });
      },
      onStart: () => {
        mana -= MANA.skill;
        burst(surgeVfx, player.mesh.position, "vfx-surge");
        damageStats.apply({ add: 6, duration: 1, source: "arcane-surge" }, elapsed);
        ctx.state.set({ abilityUses: ctx.state.getState().abilityUses + 1, modifierActive: 1 });
        takeAim(MIST.reach);
        player.cast(skills[heroId]);
        emitPlaytestEvent({ entity: "player", name: "ability" });
      },
    });

    const fly = (): void => {
      if (player.flying) player.flying = false;
      else if (hero.flies === true && mana >= FLIGHT.cost) {
        mana -= FLIGHT.cost;
        player.flying = true;
        burst(surgeVfx, player.mesh.position, "took-off");
      }
    };
    const ride = (): void => {
      player.riding = !player.riding;
      burst(surgeVfx, player.mesh.position, player.riding ? "mounted" : "dismounted");
    };
    const drinkLife = (): void => {
      if (player.dead || player.health >= player.maxHealth || !inventory.take("potion")) return;
      const life = Math.round(FLASK.life * (1 + boon("balm")));
      player.heal(life);
      syncInventory();
      note("info", `ดื่มน้ำมนต์ ฟื้นพลังชีวิต ${life}`);
    };
    const drinkMana = (): void => {
      const full = ctx.state.getState().maxMana;
      if (player.dead || manaFlask === 0 || mana >= full) return;
      manaFlask -= 1;
      mana = Math.min(full, mana + FLASK.mana);
    };

    // Names over heads and dots on the map: the HUD is another process on native, so it is sent
    // finished screen places and never asks the camera for anything.
    const onScreen = new Vector3();
    let sentMarks = "";
    const syncMarks = (): void => {
      const round = (value: number): number => quantize(value, 1000);
      const mark = (
        at: { readonly x: number; readonly y: number; readonly z: number },
        shown: boolean,
        rest: Pick<Mark, "id" | "kind" | "label" | "life">,
      ): Mark => {
        onScreen.set(at.x, at.y, at.z).project(camera);
        const left = round(onScreen.x / 2 + 0.5);
        const top = round(0.5 - onScreen.y / 2);
        // Clear of the orbs below and the map in the corner.
        const inside =
          onScreen.z < 1 &&
          left > 0.02 &&
          left < 0.98 &&
          top > 0.03 &&
          top < 0.8 &&
          !(left > 0.83 && top < 0.4);
        return {
          ...rest,
          left,
          shown: shown && inside,
          top,
          x: quantize(at.x, 10),
          z: quantize(at.z, 10),
        };
      };
      const marks: Mark[] = [];
      for (const enemy of enemies.values()) {
        if (!enemy.alive) continue;
        const { x, y, z } = enemy.mesh.position;
        if (enemy.mesh.position.distanceTo(player.mesh.position) > MAP_REACH) continue;
        marks.push(
          mark({ x, y: y + (enemy.boss ? 2 : 1.5), z }, enemy.lineOfSight || enemy.life < 1, {
            id: `foe-${enemy.id}`,
            kind: enemy.boss ? "boss" : "foe",
            label: enemy.kind?.name ?? NAMES[enemy.beast],
            life: quantize(enemy.life, 100),
          }),
        );
      }
      for (const id of town?.spots ?? []) {
        const spot = SPOTS[id];
        const person = (FOLK as readonly string[]).includes(id);
        marks.push(
          mark({ x: spot.x, y: person ? 2.15 : id === "gate" ? 2 : 1.7, z: spot.z }, true, {
            id,
            kind: person ? "npc" : "place",
            label: spot.label,
            life: 1,
          }),
        );
      }
      const beside = ctx.state.getState().near;
      for (const [index, { waypoint, x, z }] of (map?.shrines ?? []).entries()) {
        const away = Math.hypot(x - player.mesh.position.x, z - player.mesh.position.z);
        // Off in the mist it stays a secret until the hero is nearly on it.
        if (away > UNSAFE && !lit.has(index)) continue;
        const here = beside === (waypoint ? "waypoint" : "checkpoint") && away < SHRINE_REACH;
        marks.push(
          mark({ x, y: 1.5, z }, away < MAP_REACH, {
            id: here ? beside : `shrine-${index}`,
            kind: here || waypoint ? "place" : "gate",
            label: shrineName(area, index),
            life: 1,
          }),
        );
      }
      for (const [way, { x, z }] of exits) {
        if (!seen(x, z)) continue;
        const next = grounds[restored.stage - 1 + (way === "back" ? -1 : 1)];
        marks.push(
          mark({ x, y: 2, z }, true, {
            id: way,
            kind: beside === way ? "place" : "gate",
            label: `ไป${next?.places[0] ?? CAMP_NAME}`,
            life: 1,
          }),
        );
      }
      if (map !== undefined && seen(map.door.x, map.door.z))
        marks.push(
          mark({ ...map.door, y: 3.3 }, true, {
            id: "gate",
            kind: "gate",
            label: area?.places[2] ?? "",
            life: 1,
          }),
        );
      pendingVisuals.forEach((visual, index) => {
        const stack = pendingStacks[index];
        const { x, y, z } = visual.position;
        marks.push(
          mark({ x, y: y + 0.8, z }, true, {
            id: `loot-${index}`,
            kind: "loot",
            label: ITEM_NAMES.get(stack?.itemId ?? "") ?? "",
            life: 1,
          }),
        );
      });
      const next = JSON.stringify(marks);
      if (next === sentMarks) return;
      sentMarks = next;
      ctx.state.set({ marks });
    };

    const fillInventory = (): void => {
      inventory.fill("potion");
      syncInventory();
      ctx.state.set({ inventoryFullRefused: pendingStacks.length > 0 ? 1 : 0 });
    };
    const tryFullLoot = (): void => {
      if (pendingStacks.length > 0) {
        const collected = collectPendingLoot();
        ctx.state.set({ inventoryFullRefused: pendingStacks.length > 0 ? 1 : 0 });
        emitPlaytestEvent({
          entity: "loot",
          name: collected ? "loot-collected" : "loot-refused",
        });
        return;
      }
      const remainder = inventory.add("ember-blade", 1);
      const state = ctx.state.getState();
      if (remainder > 0)
        retainLoot({ itemId: "ember-blade", quantity: remainder }, player.mesh.position);
      ctx.state.set({
        inventoryFullRefused: remainder > 0 ? 1 : state.inventoryFullRefused,
      });
      syncInventory();
      emitPlaytestEvent({
        entity: "player",
        name: remainder > 0 ? "loot-refused" : "loot-added",
      });
    };
    const proveDrops = (): void => {
      const expected = describeDrops(rollDrops(DROP_SEED));
      const before = ctx.state.getState().enemiesDefeated;
      if (visibleEnemy?.alive === true) visibleEnemy.takeDamage(visibleEnemy.health);
      const actual = ctx.state.getState();
      ctx.state.set({
        dropProof:
          actual.enemiesDefeated > before &&
          lastDropSeed === DROP_SEED &&
          actual.lastDrop === expected
            ? 1
            : 0,
        dropSequence: actual.lastDrop,
      });
      emitPlaytestEvent({ entity: "loot", name: "seeded" });
    };

    /** Use what the player stands at: a yantra, the well and the gate act, everyone else opens up. */
    const visit = (id: SpotId): void => {
      if (id === "gate") {
        travel(1);
        return;
      }
      if (id === "onward" || id === "back") {
        const { stage } = ctx.state.getState();
        if (id === "onward") travel(stage + 1);
        else travel(stage - 1, "onward");
        return;
      }
      if (id === "well") {
        player.heal(player.maxHealth);
        mana = ctx.state.getState().maxMana;
        manaFlask = FLASK.charges;
        const held = inventory
          .snapshot()
          .reduce((sum, slot) => sum + (slot.itemId === "potion" ? slot.quantity : 0), 0);
        if (held < FLASK.charges) inventory.add("potion", FLASK.charges - held);
        syncInventory();
        burst(surgeVfx, player.mesh.position, "well");
        note("info", "น้ำทิพย์เติมชีวิต มนตรา และขวดยาจนเต็ม");
        saveRequested = true;
        return;
      }
      ctx.state.set({ panel: id });
    };
    /** A command from an open counter. */
    const deal = (counter: SpotId, request: string): void => {
      const state = ctx.state.getState();
      if (counter === "waypoint") {
        const to = [0, ...state.ways].find((stage) => request === `travel:${stage}`);
        if (to !== undefined) travel(to, "waypoint");
        else if (camp && request === "hunt:new") travel(1, "in", true);
        return;
      }
      if (counter === "checkpoint") {
        // Inside one ground nothing is rebuilt: the hero is simply elsewhere in it.
        const to = state.lit.find((shrine) => shrine >= WAYPOINTS && request === `warp:${shrine}`);
        const shrine = to === undefined ? undefined : map?.shrines[to];
        if (shrine === undefined) return;
        burst(surgeVfx, player.mesh.position, "warp");
        player.body.velocity.set(0, 0, 0);
        player.body.teleport({ x: shrine.x, y: SPAWN.y, z: shrine.z });
        player.mesh.position.set(shrine.x, SPAWN.y, shrine.z);
        cameraRig.snap(player.mesh.position);
        ctx.state.set({ panel: "" });
        return;
      }
      const purse = { cowries: state.cowries, dust: state.dust, rolls: state.rolls };
      const done = trade(counter, request, purse, inventory, stash);
      if (done === undefined) return;
      ctx.state.set({ ...done.purse, stash: stash.snapshot() });
      syncInventory();
      note("loot", done.said);
      saveRequested = true;
    };
    /** Take one of the three on offer, by its key or by its card. */
    const HERO_KEYS = ["hero1", "hero2", "hero3"] as const;
    const choose = (request: string): void => {
      const { boons, offer } = ctx.state.getState();
      const taken = offer.find(
        (id, index) =>
          request === `boon:${id}` || ctx.input.justPressed(HERO_KEYS[index] ?? "hero1"),
      );
      if (taken === undefined) return;
      ctx.state.set({ boons: [...boons, taken], offer: [] });
      player.haste = 1 + boon("wind");
      burst(surgeVfx, player.mesh.position, "boon");
      note("info", `ได้พร${BOONS[taken].name} ${BOONS[taken].effect}`);
      saveRequested = true;
    };
    /** Q puts on the strongest talisman in the bag; the bag's own buttons name one. */
    const strongest = (): ItemId | undefined =>
      inventory
        .snapshot()
        .map((slot) => Object.values(ITEMS).find((item) => item.id === slot.itemId))
        .filter((item) => item?.kind === "weapon" && item.attackBonus > 0)
        .sort(
          (a, b) =>
            (b !== undefined && "attackBonus" in b ? b.attackBonus : 0) -
            (a !== undefined && "attackBonus" in a ? a.attackBonus : 0),
        )[0]?.id;

    cameraRig.snap(player.mesh.position);
    // After physics, never inside the frame: the body has moved by then, and a camera that follows
    // a body from the previous frame trails it by a whole step at this speed.
    afterPhysics(ctx, (dt) => {
      cameraRig.follow(player.mesh.position, dt);
      lighting.follow(player.mesh.position);
      dungeon?.light(player.mesh.position.x, player.mesh.position.z);
      weather?.follow(player.mesh.position, elapsed);
    });
    weather?.follow(player.mesh.position, elapsed);
    lighting.follow(player.mesh.position);
    dungeon?.light(player.mesh.position.x, player.mesh.position.z);
    let lastSavedRoom = currentRoom;
    const frameState: Partial<GameState> = {};
    // Collect only after the loaded character and scene receivers are attached.
    this.#materialLighting = ctx.entities.add(
      "material-lighting",
      createMaterialLighting(ctx.scene, ctx.camera, lighting.key, {
        ...materialEnvironment,
        enabled: materialLightingEnabled(materialTier, materialEnvironment),
      }),
    );
    if (this.#environmentSample !== undefined) {
      const sample = this.#environmentSample;
      this.#materialLighting.setEnvironmentMeasurement(
        sample.measurement,
        sample.source,
        sample.intensity,
        sample,
      );
    }

    let framesDrawn = 0;
    let countedFrom = performance.now();
    return (frameCtx, dt) => {
      loading.update();
      elapsed += dt;
      framesDrawn += 1;
      const now = performance.now();
      if (now - countedFrom >= 1000) {
        frameCtx.state.set({ fps: Math.round((framesDrawn * 1000) / (now - countedFrom)) });
        framesDrawn = 0;
        countedFrom = now;
      }
      // Between two places: the next one is loading, and nothing more may be written over it.
      if (leaving) {
        // The light closes over this place before the next one is asked for.
        crossing -= dt;
        if (crossing <= 0 && !gone) {
          gone = true;
          void frameCtx.goto("play");
        }
        return;
      }
      // The light of the crossing lifts at `runReady`, once every beast is in its place.
      if (unborn.length > 0) {
        for (const rise of unborn.splice(0, UNBORN_A_FRAME)) rise();
        return;
      }
      trackPointer(dt);
      if (
        frameCtx.state.getState().heroRequest === "new" ||
        frameCtx.state.getState().uiRequest === "new-hero"
      ) {
        // A fall was written down as it happened; anything else is kept as it stands.
        if (!player.dead) saveProgress(ctx.state);
        begin("");
        return;
      }
      if (
        frameCtx.input.justPressed("restart") ||
        frameCtx.state.getState().uiRequest === "restart"
      ) {
        if (player.dead) {
          leaving = true;
          ctx.state.set(reborn());
          ctx.state.flush();
          saveProgress(ctx.state);
          void frameCtx.goto("play");
        } else void frameCtx.goto("play");
        return;
      }
      if (frameCtx.input.justPressed("lethal")) player.takeDamage(player.health + 1);
      if (frameCtx.input.justPressed("damage")) player.takeDamage(18);
      const { bagOpen, uiRequest } = frameCtx.state.getState();
      if (uiRequest !== "") frameCtx.state.set({ uiRequest: "" });
      // The mouse is not an action binding (`buttons` there are the gamepad's): left hits, right casts
      // — or, for a class that gathers its shots, calls one more of them.
      const mouse = touchControls === undefined ? frameCtx.input.raw.pointer.buttons : 0;
      /** The key was pressed, or the HUD button that stands for it. */
      const asked = (action: Parameters<typeof frameCtx.input.justPressed>[0]): boolean =>
        frameCtx.input.justPressed(action) || uiRequest === action;
      if (asked("portal") && !player.dead) {
        travel(camp ? restored.stage : 0, "last");
        return;
      }
      const { near } = frameCtx.state.getState();
      if (town !== undefined || near !== "") {
        const { panel } = frameCtx.state.getState();
        if (asked("close")) frameCtx.state.set({ panel: "" });
        else if (uiRequest.startsWith("go:")) {
          const id = town?.spots.find((spot) => uiRequest === `go:${spot}`);
          if (id !== undefined) town?.walkTo(id);
          else if (near !== "" && uiRequest === `go:${near}`) visit(near);
        } else if (asked("attack") && near !== "" && panel === "") {
          visit(near);
          if (leaving) return;
        } else if (panel !== "" && uiRequest !== "") {
          deal(panel, uiRequest);
          if (leaving) return;
        }
      }
      if (asked("map")) frameCtx.state.set({ mapOpen: !frameCtx.state.getState().mapOpen });
      if (asked("bag")) frameCtx.state.set({ bagOpen: !bagOpen });
      // While a boon is on offer the number keys are its.
      if (frameCtx.state.getState().offer.length > 0) choose(uiRequest);
      else if (asked("flask1")) drinkLife();
      else if (asked("flask2")) drinkMana();
      const touch = touchControls?.update(frameCtx.input.raw.pointers, frameCtx.viewport.size);
      // A fallen hero swings, casts and rolls no more: the run is over, not the input.
      if (!player.dead) {
        // The camp is a safe zone: hands off the weapons.
        // Held, a roll waits for the swing under way and goes before the next one.
        const rolling = asked("dodge") || frameCtx.input.pressed("dodge");
        const armed = !camp && near === "" && !rolling;
        const attacking =
          armed &&
          (asked("attack") ||
            touch?.attackPressed === true ||
            ((frameCtx.input.pressed("attack") || (mouse & 1) !== 0) && !player.busy));
        const gathering =
          armed &&
          blades !== undefined &&
          (asked("gather") || frameCtx.input.pressed("gather") || (mouse & 2) !== 0);
        if (attacking && player.strike(attack)) takeAim(FIRE.reach);
        else if (gathering && player.strike(() => blades.add())) takeAim(FIRE.reach);
        if (
          !camp &&
          (asked("ability") ||
            (blades === undefined && (mouse & 2) !== 0) ||
            touch?.abilityPressed === true) &&
          mana >= MANA.skill
        )
          ability.cast();
        if (asked("fly")) (hero.rides === true ? ride : fly)();
        if (rolling && player.dodge()) emitPlaytestEvent({ entity: "player", name: "dodged" });
        if (!camp && asked("spell") && fireCooldown === 0 && mana >= MANA.talisman) {
          mana -= MANA.talisman;
          fireCooldown = FIRE.cooldown;
          spellTarget.copy(takeAim(FIRE.reach)).setY(0.9);
          spellWorld.focus.copy(player.mesh.position).setY(player.height + 1.4);
          fire = { cast: casts.cast(fireball, spellTarget), landed: false };
          spellObservations.casts += 1;
          emitPlaytestEvent({ entity: "player", name: "vfx-spell" });
        }
      }
      const named = uiRequest.startsWith("equip:") ? uiRequest.slice(6) : "";
      const chosen = asked("equip") ? strongest() : itemId(named) ? named : undefined;
      if (chosen !== undefined) {
        if (inventory.equip(chosen)) {
          syncEquipmentStat();
          saveRequested = true;
          emitPlaytestEvent({ entity: "player", name: "equipped" });
        }
      }
      if (asked("unequip")) {
        if (inventory.unequip()) {
          syncEquipmentStat();
          saveRequested = true;
          emitPlaytestEvent({ entity: "player", name: "unequipped" });
        }
      }
      if (!camp) {
        if (frameCtx.input.justPressed("fill")) fillInventory();
        if (asked("loot")) tryFullLoot();
        if (frameCtx.input.justPressed("dropProbe")) proveDrops();
        if (frameCtx.input.justPressed("groundProbe") && restored.stage < GROUNDS) {
          travel(restored.stage + 1);
          return;
        }
      }
      if (asked("save")) saveRequested = true;

      yard?.update(dt);
      const steering =
        frameCtx.input.vector("move").lengthSq() > 0 || (touch?.move.lengthSq() ?? 0) > 0;
      const stroll = town?.update(dt, player.mesh.position, steering, visit);
      if (leaving) return;
      if (map !== undefined) {
        const { x, z } = player.mesh.position;
        player.stoop = Math.hypot(map.door.x - x, map.door.z - z) < LINTEL;
      }
      player.update(
        frameCtx,
        dt,
        stroll === undefined
          ? touch
          : // A walk is a direction on the ground; the hero takes one on the screen.
            {
              abilityPressed: false,
              attackPressed: false,
              move: stroll.rotateAround(new Vector2(), VIEW_TURN),
            },
      );
      ability.update(dt);
      casts.update(dt);
      fireCooldown = Math.max(0, fireCooldown - dt);
      if (fire !== undefined && !fire.landed && fire.cast.phase === "impact") {
        fire.landed = true;
        for (const enemy of enemiesNear(enemies, spellTarget, FIRE.radius))
          hurt(enemy, FIRE.damage);
      }
      updateBlades(dt);
      shots.update(dt);
      spits.update(dt, player.mesh.position);
      updateVenom(dt);
      slash.update(dt);
      updateMist(dt);
      spellWorld.update(dt);
      // Enemies act only once first-use compilation has settled. They damage the player, and the
      // combat scenario asserts an exact health at a labelled step — so stepping them during the
      // launch makes that number a function of how long the launch took. Measured as 90 on a
      // software rasteriser against 95 on a real GPU from the same build, which is the comment
      // core carries in playtest.ts for the same reason.
      if (frameCtx.startup.compileSettled) {
        for (const enemy of enemies.values()) enemy.update(frameCtx, dt, player.mesh.position);
      }

      currentRoom = zoneHere();
      const beside = town?.near() ?? (player.dead ? "" : atSpot());
      frameState.near = beside;
      // Walking off closes the counter.
      if (beside !== frameCtx.state.getState().panel) frameState.panel = "";
      else delete frameState.panel;
      frameState.abilityCooldown = quantize(ability.cooldownRemaining, 1000);
      mana = Math.min(
        frameCtx.state.getState().maxMana,
        Math.max(
          0,
          mana +
            (player.flying ? (camp ? 0 : -FLIGHT.drain) : MANA.regen * (1 + boon("spring"))) * dt,
        ),
      );
      if (mana === 0) player.flying = false;
      frameState.blades = blades?.count ?? 0;
      frameState.flying = player.flying ? 1 : 0;
      frameState.riding = player.riding ? 1 : 0;
      frameState.mana = Math.floor(mana);
      frameState.manaFlask = manaFlask;
      syncMarks();
      frameState.runReady = 1;
      frameState.spellCooldown = quantize(fireCooldown, 1000);
      frameState.baseDamage = damageStats.base;
      frameState.damage = mighty(damageStats.value(elapsed));
      frameState.health = player.health;
      frameState.lineOfSightBlocked = wallEnemy?.lineOfSightBlocked === true ? 1 : 0;
      frameState.modifierActive = ability.active ? 1 : 0;
      frameState.playerX = quantize(player.mesh.position.x, 1000);
      frameState.playerY = quantize(player.mesh.position.y, 1000);
      frameState.playerZ = quantize(player.mesh.position.z, 1000);
      frameState.room = currentRoom;
      frameState.visibleEnemyAggro =
        visibleEnemy?.state === "aggro" || visibleEnemy?.state === "attack" ? 1 : 0;
      frameState.wallEnemyAggro =
        wallEnemy?.state === "aggro" || wallEnemy?.state === "attack" ? 1 : 0;
      frameCtx.state.set(frameState);
      if (currentRoom !== lastSavedRoom) {
        lastSavedRoom = currentRoom;
        saveRequested = true;
      }
      if (saveRequested && !player.dead) {
        const next = frameCtx.state.getState().saveCount + 1;
        frameCtx.state.set({ saveCount: next });
        frameCtx.state.flush();
        saveProgress(frameCtx.state);
        saveRequested = false;
      }
      if (boss?.alive === false) frameCtx.state.set({ gameWon: 1, phase: "won" });
      if (player.dead) frameCtx.state.set({ gameOver: 1, phase: "lost" });
    };
  }

  override exit(ctx: GameCtx): void {
    this.#materialLighting?.dispose();
    this.#materialLighting = undefined;
    this.#environmentSample = undefined;
    super.exit(ctx);
  }
}
