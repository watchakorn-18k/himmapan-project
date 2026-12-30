import { type Object3D, Vector3 } from "three";
import type { Enemy } from "../entities/Enemy.js";
import type { GameCtx } from "../entities/Fighter.js";
import { WORLD_LAYER } from "../entities/Player.js";
import type { IShotSpec } from "../heroes.js";

interface ILiveShot {
  readonly visual: Object3D;
  /** Where the shot is on its line of fire; the visual starts off it and joins it. */
  readonly at: Vector3;
  readonly offset: Vector3;
  readonly direction: Vector3;
  readonly spec: IShotSpec;
  readonly damage: number;
  remaining: number;
}

/** Forgiveness around a capsule, so an arrow that looks like a hit from this camera is one. */
const GRACE = 0.25;
/** What rounding can leave of a finished flight: too short a step to cast a ray along. */
const SPENT = 1e-3;
/** Metres of flight in which a visual that left a hand settles onto the line of fire. */
const SETTLE = 2;

/** Arrows, musket balls and spirit fire: a visual that flies straight and stops at a wall or an enemy. */
export class Projectiles {
  #live: ILiveShot[] = [];
  #to = new Vector3();
  #at = new Vector3();

  constructor(
    private readonly ctx: GameCtx,
    private readonly enemies: ReadonlyMap<number, Enemy>,
    private readonly onHit: (enemy: Enemy, damage: number) => void,
    private readonly onImpact: (at: Vector3) => void,
  ) {}

  /** The hit runs along `from`; `seenFrom` only moves where the visual appears to leave. */
  fire(
    visual: Object3D,
    from: Vector3,
    direction: Vector3,
    spec: IShotSpec,
    damage: number,
    seenFrom: Vector3,
  ): void {
    const flat = direction.clone().setY(0).normalize();
    visual.position.copy(seenFrom);
    visual.rotation.y = Math.atan2(flat.x, flat.z);
    this.ctx.add(visual);
    this.#live.push({
      at: from.clone(),
      damage,
      direction: flat,
      offset: seenFrom.clone().sub(from),
      remaining: spec.range,
      spec,
      visual,
    });
  }

  update(dt: number): void {
    this.#live = this.#live.filter((shot) => {
      const step = Math.min(shot.remaining, shot.spec.speed * dt);
      const from = shot.at;
      const to = this.#to.copy(from).addScaledVector(shot.direction, step);
      const wall = this.ctx.physics.directSpaceState.intersectRay({
        collisionMask: WORLD_LAYER,
        from,
        to,
      });
      let travel =
        wall?.position === undefined ? step : from.distanceTo(this.#at.copy(wall.position));
      let struck: Enemy | undefined;
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        const offset = this.#at.copy(enemy.mesh.position).sub(from).setY(0);
        const along = Math.max(0, Math.min(travel, offset.dot(shot.direction)));
        if (offset.addScaledVector(shot.direction, -along).length() > enemy.radius + GRACE)
          continue;
        travel = along;
        struck = enemy;
      }
      from.addScaledVector(shot.direction, travel);
      shot.remaining -= step;
      const settled = Math.min(1, (shot.spec.range - shot.remaining) / SETTLE);
      shot.visual.position.copy(from).addScaledVector(shot.offset, 1 - settled);
      if (struck === undefined && wall === undefined && shot.remaining > SPENT) return true;
      if (struck !== undefined || wall !== undefined || shot.spec.splash !== undefined)
        this.onImpact(from);
      if (struck !== undefined) this.onHit(struck, shot.damage);
      if (shot.spec.splash !== undefined)
        for (const enemy of enemiesNear(this.enemies, from, shot.spec.splash))
          if (enemy !== struck) this.onHit(enemy, shot.damage);
      shot.visual.removeFromParent();
      return false;
    });
  }
}

export function enemiesNear(
  enemies: ReadonlyMap<number, Enemy>,
  at: Vector3,
  radius: number,
): Enemy[] {
  return [...enemies.values()].filter(
    (enemy) =>
      enemy.alive &&
      Math.hypot(enemy.mesh.position.x - at.x, enemy.mesh.position.z - at.z) <=
        radius + enemy.radius,
  );
}
