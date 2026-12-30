import { CharacterBody3D, CollisionShape3D, type IPhysicsBodyHandle } from "@threenative/physics";
import { MathUtils, Vector3 } from "three";
import type { IKind } from "../level/areas.js";
import { type Beast, dress, dye } from "../render/costumes.js";
import { createCreature, type ICreature, type WildModels } from "../render/creatures.js";
import { createWarning } from "../render/props.js";
import { Fighter, type GameCtx, type IMannequin } from "./Fighter.js";
import { HOSTILE_LAYER, PLAYER_LAYER, WORLD_LAYER } from "./Player.js";

export type EnemyState = "idle" | "aggro" | "attack" | "dead";

/** The clips in `assets/fighters/clips-*.glb`, by the action this file plays them under. */
const CLIPS = {
  death: "Death01",
  hit: "Hit_Chest",
  idle: "Idle_Loop",
  walk: "Walk_Loop",
} as const;

/** Each beast has its own blow. */
const BLOW: Readonly<Record<Beast, string>> = {
  kinnari: "Zombie_Scratch",
  vanara: "Melee_Hook",
  yaksha: "Sword_Attack",
};

/** The boss is a giant on the same rig, a third taller. */
const BOSS_SCALE = 1.3;
const BOSS_HALF_HEIGHT = 0.58;
const BOSS_RADIUS = 0.5;
const HALF_HEIGHT = 0.4;
const RADIUS = 0.32;
const SIGHT_RANGE = 6.3;
/** Past this the camera cannot see a beast, so it neither thinks, moves its bones, nor draws. */
const WAKE_RANGE = 17;
/** Past this the dark patch under its feet is all the shadow a beast needs. */
const SHADOW_RANGE = 9;
/** How far from its lair a beast will follow, and how near it must come back before it looks up. */
const TERRITORY = 15;
const LAIR = 1.2;
const MELEE_RANGE = 1.45;
const SWING = 0.7;
/** The giant's ground blow: it stands still while the mark fills, and lands on whoever is inside. */
const SLAM = { damage: 25, every: 5, hurry: 2.8, radius: 3.4, reach: 5, windUp: 1 } as const;

/** It stops this far off to throw, and throws this often. */
const SPIT = { damage: 4, every: 2.4, reach: 6, stand: 4.6 } as const;

interface IEnemyOptions {
  /** Which of its rank it is on this ground. */
  readonly kind?: IKind;
  readonly wilds?: WildModels;
  readonly onSpit?: (enemy: Enemy, damage: number) => void;
  readonly beast: Beast;
  readonly boss?: boolean;
  readonly health?: number;
  readonly onAttack: (amount: number) => void;
  readonly onDeath: (enemy: Enemy) => void;
  readonly onSlam?: (at: Vector3) => void;
}

export class Enemy extends Fighter {
  readonly body: CharacterBody3D;
  readonly boss: boolean;
  readonly beast: Beast;
  readonly kind: IKind | undefined;
  readonly #creature: ICreature | undefined;
  readonly #onSpit: IEnemyOptions["onSpit"];
  readonly #fullHealth: number;
  readonly radius: number;
  /** The body handle's id, read once: the body is disposed on death and the map key outlives it. */
  readonly id: number;
  readonly tags = ["enemy", "hostile"];
  health: number;
  state: EnemyState = "idle";
  lineOfSight = false;
  lineOfSightBlocked = false;
  alive = true;
  #attackTimer = 0.8;
  #spitTimer = 0.9;
  #bodyDisposed = false;
  #onAttack: (amount: number) => void;
  #onDeath: (enemy: Enemy) => void;
  readonly #onSlam: ((at: Vector3) => void) | undefined;
  readonly #warning: ReturnType<typeof createWarning> | undefined;
  /** Seconds to the next ground blow, and seconds left of the one being wound up. */
  #slamTimer = 2.5;
  #slamming = 0;
  #playerBody: IPhysicsBodyHandle;
  readonly #lair = new Vector3();
  /** Where the hero was last seen, while the beast is still after them. */
  readonly #seen = new Vector3();
  #hunting = false;
  /** Hurt since the last frame, by something it may not have seen. */
  #stung = false;
  #homeward = false;
  #from = new Vector3();
  #to = new Vector3();
  #direction = new Vector3();

  constructor(
    ctx: GameCtx,
    model: IMannequin,
    position: Vector3,
    playerBody: IPhysicsBodyHandle,
    options: IEnemyOptions,
  ) {
    super(
      ctx,
      model,
      { ...CLIPS, attack: BLOW[options.beast] },
      {
        halfExtent: options.boss === true ? BOSS_HALF_HEIGHT + BOSS_RADIUS : HALF_HEIGHT + RADIUS,
        ...(options.boss === true ? { scale: BOSS_SCALE } : {}),
      },
    );
    this.boss = options.boss ?? false;
    this.radius = this.boss ? BOSS_RADIUS : RADIUS;
    this.health = options.health ?? (this.boss ? 64 : 28);
    this.#fullHealth = this.health;
    this.beast = options.beast;
    this.kind = options.kind;
    this.#onSpit = options.onSpit;
    this.#onAttack = options.onAttack;
    this.#onDeath = options.onDeath;
    this.#playerBody = playerBody;
    this.#onSlam = options.onSlam;
    this.#lair.copy(position);
    if (this.boss) {
      this.#warning = createWarning(SLAM.radius);
      ctx.add(this.#warning.mesh);
    }
    // The spawn says where, the size says how high: a boss stands on the floor its raiders do.
    const halfExtent = this.boss ? BOSS_HALF_HEIGHT + BOSS_RADIUS : HALF_HEIGHT + RADIUS;
    this.mesh.position.copy(position).setY(halfExtent + 0.01);
    dress(this, options.beast);
    const { kind, wilds } = options;
    if (kind?.body !== undefined && wilds !== undefined) {
      // The fighter goes on thinking and keeping time; what is seen in its place is the creature.
      this.character.root.visible = false;
      this.#creature = createCreature(wilds, kind, kind.body);
      this.#creature.object.position.y =
        (-halfExtent - 0.01 - this.figure.position.y) / this.figure.scale.y;
      this.figure.add(this.#creature.object);
    } else if (kind?.hide !== undefined) dye(this.character.root, kind.hide);
    this.body = new CharacterBody3D({
      collisionLayer: HOSTILE_LAYER,
      // The pack is solid to itself, so three beasts surround the hero instead of standing in one.
      collisionMask: WORLD_LAYER | HOSTILE_LAYER,
      gravity: 0,
      object: this.mesh,
      physics: ctx.physics,
      shape: CollisionShape3D.capsule(this.boss ? BOSS_HALF_HEIGHT : HALF_HEIGHT, this.radius),
    });
    this.id = this.body.body.id;
  }

  update(ctx: GameCtx, dt: number, playerPosition: Vector3): void {
    const range = this.mesh.position.distanceTo(playerPosition);
    this.mesh.visible = range < WAKE_RANGE;
    if (!this.mesh.visible) return;
    this.castShadow(range < SHADOW_RANGE);
    if (this.#creature !== undefined) {
      const { velocity } = this.body;
      this.#creature.step(
        dt,
        Math.hypot(velocity.x, velocity.z),
        this.action === "attack" && this.busy,
        !this.alive,
        range < SHADOW_RANGE,
      );
    }
    if (!this.alive) {
      this.animateStill(dt);
      return;
    }
    this.lineOfSight = false;
    this.lineOfSightBlocked = false;
    if (range < SIGHT_RANGE || this.#hunting) {
      const from = this.#from.copy(this.mesh.position);
      from.y += this.boss ? 0.9 : 0.5;
      const to = this.#to.copy(playerPosition);
      to.y += 0.5;
      const ray = ctx.physics.directSpaceState.intersectRay({
        collisionMask: WORLD_LAYER | PLAYER_LAYER,
        from,
        to,
      });
      this.lineOfSight = ray?.body.id === this.#playerBody.id;
      this.lineOfSightBlocked = !this.lineOfSight && ray !== undefined;
    }
    if (this.#slamming > 0) {
      this.#slam(dt, range);
      return;
    }

    // Seen is chased, lost is looked for where it was last seen, and nothing is followed for ever.
    const afield = this.#flat(this.#lair, this.mesh.position);
    if (afield > TERRITORY) this.#homeward = true;
    else if (afield < LAIR || this.#stung) this.#homeward = false;
    if (!this.#homeward && (this.lineOfSight || this.#stung)) {
      this.#hunting = true;
      this.#seen.copy(playerPosition);
    }
    this.#stung = false;
    if (this.#homeward || (!this.lineOfSight && this.#flat(this.#seen, this.mesh.position) < 0.6))
      this.#hunting = false;
    if (!this.#hunting && afield < LAIR) {
      this.#stand(dt, undefined);
      this.state = "idle";
      return;
    }

    const goal = this.#hunting ? this.#seen : this.#lair;
    const direction = this.#direction.copy(goal).sub(this.mesh.position).setY(0);
    const distance = direction.length();
    const heading = Math.atan2(direction.x, direction.z);
    if (this.#hunting && this.lineOfSight) {
      this.#slamTimer -= dt;
      if (this.#warning !== undefined && this.#slamTimer <= 0 && distance < SLAM.reach) {
        this.#slamming = SLAM.windUp;
        this.state = "attack";
        this.#warning.mesh.position.copy(this.mesh.position).setY(0.04);
        this.play("attack", { fade: 0.15, fit: true, hold: SLAM.windUp + 0.25 });
        return;
      }
      if (distance <= MELEE_RANGE) {
        this.state = "attack";
        this.#attackTimer -= dt;
        if (this.#attackTimer <= 0) {
          this.#attackTimer = this.boss ? 1.2 : 1.5;
          this.aimAt(heading);
          this.play("attack", { fade: 0.1, fit: true, hold: SWING });
          this.#onAttack(this.boss ? 10 : 5);
        }
        // Standing still: it keeps facing the player, but a stationary body must not be handed a
        // walking clip, or stride sync re-times the legs to ground the enemy is not covering.
        this.#stand(dt, heading);
        return;
      }
    }

    if (
      this.#hunting &&
      this.lineOfSight &&
      this.kind?.spit !== undefined &&
      distance < SPIT.reach
    ) {
      this.#spitTimer -= dt;
      if (this.#spitTimer <= 0) {
        this.#spitTimer = SPIT.every;
        this.aimAt(heading);
        this.play("attack", { fade: 0.1, fit: true, hold: SWING });
        this.#onSpit?.(this, SPIT.damage);
      }
      // A giant throws on the march; the rest keep their distance.
      if (!this.boss && distance < SPIT.stand) {
        this.state = "attack";
        this.#stand(dt, heading);
        return;
      }
    }

    this.state = this.#hunting ? "aggro" : "idle";
    const speed = (this.boss ? (this.life < 0.5 ? 2.9 : 2.1) : 2.7) * (this.kind?.pace ?? 1);
    if (distance > 0.001) direction.normalize().multiplyScalar(speed);
    const { velocity } = this.body;
    velocity.x = MathUtils.damp(velocity.x, direction.x, 10, dt);
    velocity.z = MathUtils.damp(velocity.z, direction.z, 10, dt);
    this.body.moveAndSlide(dt);
    this.animateRig(dt, heading, this.body.velocity);
  }

  #flat(a: Vector3, b: Vector3): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  #stand(dt: number, heading: number | undefined): void {
    this.body.velocity.set(0, 0, 0);
    this.body.moveAndSlide(dt);
    this.animateRig(dt, heading, this.body.velocity);
  }

  /** One frame of the ground blow. The mark never follows the hero: walking out of it is the answer. */
  #slam(dt: number, range: number): void {
    this.#slamming -= dt;
    this.#warning?.fill(this.#slamming > 0 ? 1 - this.#slamming / SLAM.windUp : 0);
    this.#stand(dt, undefined);
    if (this.#slamming > 0) return;
    this.#slamTimer = this.life < 0.5 ? SLAM.hurry : SLAM.every;
    this.#onSlam?.(this.mesh.position);
    if (range <= SLAM.radius) this.#onAttack(SLAM.damage);
  }

  /** What is left of it, 0 to 1. */
  get life(): number {
    return this.health / this.#fullHealth;
  }

  takeDamage(amount: number): boolean {
    if (!this.alive || !Number.isFinite(amount) || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.#stung = true;
    if (this.health > 0) {
      if (!this.busy) this.play("hit", { fade: 0.04, hold: 0.25 });
      return false;
    }
    this.alive = false;
    this.state = "dead";
    this.#warning?.fill(0);
    // The body stops blocking the doorway, but the figure stays where it fell: a raider that
    // vanishes on the frame it dies gives the kill no feedback at all at this camera distance.
    this.#disposeBody();
    this.play("death", { fade: 0.05, hold: Number.POSITIVE_INFINITY });
    this.#onDeath(this);
    return true;
  }

  debug(): Record<string, unknown> {
    return {
      action: this.action,
      alive: this.alive,
      boss: this.boss,
      health: this.health,
      kind: this.kind?.name ?? "",
      lineOfSight: this.lineOfSight,
      lineOfSightBlocked: this.lineOfSightBlocked,
      normaliseFactor: this.conventions.normaliseFactor,
      position: this.mesh.position.toArray(),
      state: this.state,
      toeHeight: this.toeHeight,
    };
  }

  #disposeBody(): void {
    if (this.#bodyDisposed) return;
    this.#bodyDisposed = true;
    this.body.dispose();
  }

  dispose(): void {
    this.#disposeBody();
    this.#warning?.mesh.removeFromParent();
    this.mesh.removeFromParent();
  }
}
