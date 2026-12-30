import { Fighter, type GameCtx, type IMannequin } from "../entities/Fighter.js";
import { FOLK, type Folk, SPOTS, SPOT_IDS, type SpotId } from "../town/layout.js";
import { Vector2, Vector3 } from "three";

const STILL = new Vector3();
/** Metres within which a spot answers, and within which its people look up. */
const REACH = 2.3;
const NOTICE = 4;
/** Seconds a walk toward a clicked name may take before it gives up on whatever is in the way. */
const WALK = 7;

const IDLES: Readonly<Record<Folk, string>> = {
  gambler: "Sitting_Idle_Loop",
  healer: "Idle_Talking_Loop",
  hermit: "Sitting_Idle_Loop",
  huntress: "Idle_FoldArms_Loop",
  smith: "Idle_FoldArms_Loop",
};
/** Which way each one faces while nobody is near. */
const FACING: Readonly<Record<Folk, number>> = {
  gambler: 0.9,
  healer: 0.5,
  hermit: -0.7,
  huntress: 0.2,
  smith: 0.1,
};

/** Somebody of the camp: the fighters' rig and cloth, with a trade instead of a weapon. */
class Villager extends Fighter {
  readonly #folk: Folk;

  constructor(ctx: GameCtx, model: IMannequin, folk: Folk) {
    const idle = IDLES[folk];
    super(ctx, model, { idle, walk: idle }, { facing: FACING[folk], halfExtent: 0 });
    this.#folk = folk;
    this.mesh.position.set(SPOTS[folk].x, 0.01, SPOTS[folk].z);
  }

  debug(): Record<string, unknown> {
    return { action: this.action, position: this.mesh.position.toArray() };
  }

  dispose(): void {
    this.mesh.removeFromParent();
  }

  update(dt: number, visitor: Vector3): void {
    const { x, z } = visitor;
    const at = this.mesh.position;
    const near = Math.hypot(x - at.x, z - at.z) < NOTICE;
    const seated = IDLES[this.#folk] === "Sitting_Idle_Loop";
    this.animateRig(
      dt,
      seated ? undefined : near ? Math.atan2(x - at.x, z - at.z) : FACING[this.#folk],
      STILL,
    );
  }
}

export interface ITown {
  /** Everyone and everything here now, for names and the map. */
  readonly spots: readonly SpotId[];
  /** The one the player stands at. */
  readonly near: () => SpotId | undefined;
  /** Walk to a spot whose name was clicked; `arrived` runs once in reach of it. */
  readonly walkTo: (id: SpotId) => void;
  /** Returns the way a walk is heading, for the player to follow. */
  readonly update: (
    dt: number,
    player: Vector3,
    steering: boolean,
    arrived: (id: SpotId) => void,
  ) => Vector2 | undefined;
}

export function openTown(
  ctx: GameCtx,
  models: Readonly<Partial<Record<string, IMannequin>>>,
  questsDone: number,
): ITown {
  const spots = SPOT_IDS.filter((id) => SPOTS[id].after <= questsDone);
  const people = FOLK.filter((folk) => spots.includes(folk)).map((folk) => {
    const model = models[folk];
    if (model === undefined) throw new Error(`The camp was opened without a model for '${folk}'.`);
    return ctx.entities.add(`npc.${folk}`, new Villager(ctx, model, folk));
  });
  let near: SpotId | undefined;
  /** Who was walked up to: they keep the talk even when somebody else stands nearer. */
  let host: SpotId | undefined;
  let walk: { readonly id: SpotId; left: number } | undefined;
  const way = new Vector2();
  return {
    near: () => near,
    spots,
    update: (dt, player, steering, arrived) => {
      for (const person of people) person.update(dt, player);
      const away = (id: SpotId): number =>
        Math.hypot(SPOTS[id].x - player.x, SPOTS[id].z - player.z);
      near = spots.filter((id) => away(id) < REACH).sort((a, b) => away(a) - away(b))[0];
      if (steering || (host !== undefined && away(host) >= REACH)) host = undefined;
      near = host ?? near;
      if (walk === undefined) return undefined;
      walk.left -= dt;
      const { id, left } = walk;
      if (steering || left <= 0) walk = undefined;
      else if (away(id) < REACH * 0.9) {
        walk = undefined;
        host = id;
        near = id;
        arrived(id);
      } else return way.set(SPOTS[id].x - player.x, player.z - SPOTS[id].z).normalize();
      return undefined;
    },
    walkTo: (id) => {
      if (spots.includes(id)) walk = { id, left: WALK };
    },
  };
}
