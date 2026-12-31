import { createBackend } from "@threenative/backend";
import { HERO_IDS, type HeroId, isHeroId } from "./heroes.js";

/** The one save every class shared before each had its own; now read only to hand it to its class. */
const SAVE_KEY = "threenative.action-rpg.progress";

interface IReadableStore<T> {
  getState(): T;
}

/** One client for the page: it owns the local cache, so nothing here touches localStorage. */
const backend = createBackend();

type Save = Record<string, unknown>;

/** Each class's own save, as this page last read or wrote it; undefined until the first read. */
let saves: Map<HeroId, Save> | undefined;

/** Whose save is being played. Empty when the page opens, so the class screen always comes first. */
let playing: HeroId | "" = "";

const keyOf = (id: HeroId): string => `${SAVE_KEY}.${id}`;

function progressOf(value: unknown): Save | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Save)
    : undefined;
}

/** The save being played over the initial state, synchronously; the bare initial state on the class screen. */
export function loadProgress<T extends Save>(initial: T): T {
  return { ...initial, ...(playing === "" ? undefined : saves?.get(playing)) };
}

/**
 * The first call on a page reads every class's save: the local cache answers at once and the host
 * fills it in when it is reachable. A save from when there was only one goes to the class it was
 * played as, unless that class already has its own; the old copy is left in place.
 */
export async function hydrateProgress<T extends Save>(initial: T): Promise<T> {
  if (saves === undefined) {
    const read = async (key: string): Promise<Save | undefined> =>
      progressOf(await backend.db.get(key).catch(() => undefined));
    const [shared, ...own] = await Promise.all([
      read(SAVE_KEY),
      ...HERO_IDS.map((id) => read(keyOf(id))),
    ]);
    const found = new Map<HeroId, Save>();
    for (const [index, id] of HERO_IDS.entries()) {
      const save = own[index];
      if (save !== undefined) found.set(id, save);
    }
    const old = shared ?? progressOf(readLegacy());
    const id = old?.heroClass;
    if (old !== undefined && typeof id === "string" && isHeroId(id) && !found.has(id)) {
      found.set(id, old);
      void backend.db.set(keyOf(id), old).catch(() => undefined);
    }
    saves = found;
  }
  return loadProgress(initial);
}

/** Play this class's save from the next load on, or none of them. False when it has no save yet. */
export function selectProgress(id: HeroId | ""): boolean {
  playing = id;
  return id !== "" && saves?.has(id) === true;
}

/** The level each saved class has reached, for the class screen. */
export function savedLevels(): Partial<Record<HeroId, number>> {
  return Object.fromEntries([...(saves ?? [])].map(([id, save]) => [id, Number(save.level ?? 1)]));
}

/** How many hunts the furthest class has begun, so a new hero hunts a forest none of them has. */
export function huntsBegun(): number {
  return Math.max(0, ...[...(saves?.values() ?? [])].map((save) => Number(save.runs ?? 0)));
}

function readLegacy(): unknown {
  try {
    // The only raw read left: a save written before `@threenative/backend` owned the local cache.
    return JSON.parse(globalThis.localStorage.getItem(SAVE_KEY) ?? "null");
  } catch {
    return undefined;
  }
}

/** ctx.state is the core createGameStore instance; this kit only serialises its JSON projection. */
export function saveProgress<T extends Save>(store: IReadableStore<T>): void {
  if (playing === "") return;
  // One snapshot per save: the upload may still be in flight while the next frame mutates state.
  const save = { ...store.getState() };
  saves?.set(playing, save);
  // Fire and forget: the write lands in the local cache before the upload, and a save must never
  // stop the game. ponytail: a version conflict settles on the host's copy, so two open tabs keep
  // the later tab's host copy; merge on `BackendError.value` when saves must reconcile.
  void backend.db.set(keyOf(playing), save).catch(() => undefined);
}
