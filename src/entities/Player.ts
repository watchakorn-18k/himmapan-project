import { toGround } from "../render/camera.js";
import { CharacterBody3D, CollisionShape3D } from "@threenative/physics";
import { MathUtils, type Object3D, Vector3 } from "three";
import { HEROES, type HeroId, type IHero, type IStroke } from "../heroes.js";
import { dress, poseSword } from "../render/costumes.js";
import type { ICreature } from "../render/creatures.js";
import type { ITouchInput } from "../render/touch-controls.js";
import { Fighter, type GameCtx, type IMannequin, wrap } from "./Fighter.js";
import { SwordStance } from "./SwordStance.js";

export const WORLD_LAYER = 1;
export const PLAYER_LAYER = 2;
export const HOSTILE_LAYER = 4;

/** The clips every class shares; the attack, the skill and the idle come from its row in `heroes.ts`. */
const CLIPS = {
  back: "Jog_Bwd_Loop",
  death: "Death01",
  dodge: "Roll",
  hit: "Hit_Chest",
  pickup: "PickUp_Table",
  walk: "Jog_Fwd_Loop",
} as const;

const DODGE_SPEED = 9;
/** Capsule for a 1.8 m figure: 0.38 m half-height plus a 0.34 m radius at each end. */
const HALF_HEIGHT = 0.38;
const RADIUS = 0.34;
const CAST = 0.7;
const ROLL = 0.7;
const DODGE_COOLDOWN = 1;
const REACH = 0.9;
/** The body's middle when its soles are on the ground. */
const STAND = 0.78;
/**
 * Flight, in metres and seconds. Each step the climb covers a share of what is left of the height, as
 * Super Mario Sunshine's hover nozzle does (doldecomp/sms src/Player/MarioInit.cpp:916). `high` clears
 * the ruins and every beast; `low` still clears the small ones and passes under the temple's lintel.
 * The valley's 3 m rim stops both.
 */
const FLIGHT = { climb: 5, haste: 1.6, high: 2.2, low: 1.4 } as const;
/** How quickly the body reaches the speed the stick asks for, per second. */
const GRIP = 18;
/**
 * The buffalo. Like Twilight Princess's horse it has a high cap, a gentle start and a turn of its own
 * (zeldaret/tp src/d/actor/d_a_horse.cpp:171, :183, :157), tuned down to a forest's clearings.
 */
const RIDE = { grip: 5, haste: 1.6, turn: 7 } as const;

export class Player extends Fighter {
  readonly body: CharacterBody3D;
  readonly hero: IHero;
  readonly maxHealth: number;
  health: number;
  dead = false;
  /** Times the class's own walking speed. */
  haste = 1;
  /** Riding the sword, or on the way up to it. Never set for a class that cannot fly. */
  flying = false;
  /** In the saddle. Never set for a class that has no animal. */
  riding = false;
  readonly #steed: ICreature | undefined;
  readonly #seat: Object3D | undefined;
  readonly #seatAt = new Vector3();
  /** Where the figure stands in the capsule, and where its hips are when it sits. */
  readonly #standing: number;
  readonly #hips = new Vector3();
  /** Something hangs over the way: fly under it. */
  stoop = false;
  /** The blade an immortal rides. */
  readonly sword: Object3D | undefined;
  #seconds = 0;
  #bodyDisposed = false;
  #equippedItem = "";
  readonly #held: readonly Object3D[];
  /** Where a shot leaves: the gun's muzzle, or the left hand, which holds the bow and casts. */
  readonly #muzzle: Object3D | undefined;
  /** The landing half of the stroke in progress: damage waits for the blade, not the key. */
  #swing: { remaining: number; land: () => void } | undefined;
  /** The way the last blade stroke swept. */
  sweep: 1 | -1 = 1;
  #dodgeCooldown = 0;
  #dodgeRemaining = 0;
  #rollDirection = new Vector3();
  #rollDirectionChosen = false;
  /** Which stroke of the combo comes next. */
  #stroke = 0;
  #forward = new Vector3();
  #origin = new Vector3();
  #onDamage: (amount: number) => void;
  #onDeath: () => void;

  constructor(
    ctx: GameCtx,
    model: IMannequin,
    heroId: HeroId,
    spawn: Vector3,
    health: number,
    onDamage: (amount: number) => void,
    onDeath: () => void,
    steed?: ICreature,
  ) {
    const hero = HEROES[heroId];
    super(
      ctx,
      model,
      {
        ...CLIPS,
        ability: hero.clips.ability.clip,
        attack: hero.clips.attack[0]?.clip ?? "",
        idle: hero.clips.idle,
        ...(steed === undefined ? {} : { ride: "Sitting_Idle_Loop" }),
      },
      { halfExtent: HALF_HEIGHT + RADIUS },
    );
    this.hero = hero;
    this.maxHealth = hero.health;
    this.#held = dress(this, heroId);
    this.sword = this.figure.getObjectByName("flying-sword");
    if (this.sword !== undefined) this.stance = new SwordStance(this.figure);
    const { root } = this.character;
    this.#muzzle = root.getObjectByName("muzzle") ?? root.getObjectByName("hand_l");
    this.#standing = this.figure.position.y;
    this.#steed = steed;
    if (steed !== undefined) {
      this.#seat = steed.object.getObjectByName("seat");
      steed.object.visible = false;
      this.mesh.add(steed.object);
      this.pose("ride", 0);
      const hips = root.getObjectByName("pelvis");
      if (hips !== undefined) this.figure.worldToLocal(hips.getWorldPosition(this.#hips));
      this.pose("idle", 0);
    }
    this.equippedItem = "";
    this.health = Math.max(0, Math.min(this.maxHealth, health));
    this.mesh.position.copy(spawn);
    this.#onDamage = onDamage;
    this.#onDeath = onDeath;
    this.body = new CharacterBody3D({
      collisionLayer: PLAYER_LAYER,
      collisionMask: WORLD_LAYER | HOSTILE_LAYER,
      gravity: 0,
      object: this.mesh,
      physics: ctx.physics,
      shape: CollisionShape3D.capsule(HALF_HEIGHT, RADIUS),
    });
  }

  update(ctx: GameCtx, dt: number, touch?: ITouchInput): void {
    this.#seconds += dt;
    if (this.sword !== undefined)
      poseSword(this.sword, Math.min(1, this.height / FLIGHT.low), this.#seconds);
    if (this.dead) {
      // Shot down: there is no body left to fall, so the figure comes down by itself.
      this.mesh.position.y = MathUtils.damp(this.mesh.position.y, STAND, 5, dt);
      this.#ride(dt, 0);
      this.animateStill(dt);
      return;
    }
    const move = ctx.input.vector("move");
    if (touch !== undefined) {
      move.x += touch.move.x;
      move.y += touch.move.y;
      move.clampLength(0, 1);
    }
    toGround(move);
    this.#dodgeCooldown = Math.max(0, this.#dodgeCooldown - dt);
    this.#dodgeRemaining = Math.max(0, this.#dodgeRemaining - dt);
    if (this.#dodgeRemaining > 0 && !this.#rollDirectionChosen) {
      this.#rollDirectionChosen = true;
      this.#rollDirection.set(move.x, 0, -move.y);
      if (this.#rollDirection.lengthSq() > 0.01) this.#rollDirection.normalize();
      else this.facingVector(this.#rollDirection);
      this.figure.rotation.y = Math.atan2(this.#rollDirection.x, this.#rollDirection.z);
    }
    const speed =
      this.#dodgeRemaining > 0
        ? DODGE_SPEED * (this.#dodgeRemaining / ROLL)
        : this.hero.speed *
          this.haste *
          (this.flying ? FLIGHT.haste : this.riding ? RIDE.haste : 1);
    if (this.#dodgeRemaining > 0)
      this.body.velocity.copy(this.#rollDirection).multiplyScalar(speed);
    else {
      const { velocity } = this.body;
      const grip = this.riding ? RIDE.grip : GRIP;
      velocity.x = MathUtils.damp(velocity.x, move.x * speed, grip, dt);
      velocity.z = MathUtils.damp(velocity.z, -move.y * speed, grip, dt);
    }
    if (this.hero.flies === true) {
      const lift = this.flying ? (this.stoop ? FLIGHT.low : FLIGHT.high) : 0;
      this.body.velocity.y = (lift - this.height) * FLIGHT.climb;
    }
    this.body.moveAndSlide(dt);
    this.aloft = this.airborne;
    this.#ride(dt, Math.hypot(this.body.velocity.x, this.body.velocity.z));
    // In the saddle the feet hang; there is no floor to put them on.
    if (this.astride === 0) this.conventions.applyGrounding(this.height, dt);
    if (this.stance !== undefined) {
      const { x, z } = this.body.velocity;
      const share = Math.min(1, Math.hypot(x, z) / (this.hero.speed * FLIGHT.haste));
      this.stance.weight = MathUtils.smoothstep(this.height / FLIGHT.low, 0.1, 0.8);
      this.stance.speed = MathUtils.damp(this.stance.speed, share, 5, dt);
      this.stance.arms = MathUtils.damp(this.stance.arms, this.busy ? 0 : 1, 12, dt);
    }
    // Turning follows the stick, not the slide to a stop after it is let go.
    const heading = move.lengthSq() > 0.01 ? Math.atan2(move.x, -move.y) : undefined;
    this.animateRig(dt, heading, this.body.velocity);
    const swing = this.#swing;
    if (swing === undefined) return;
    swing.remaining -= dt;
    if (swing.remaining > 0) return;
    this.#swing = undefined;
    swing.land();
  }

  /** Turn the animal to where it runs, and put the figure's hips where its back is. */
  #ride(dt: number, speed: number): void {
    const steed = this.#steed;
    if (steed === undefined || this.#seat === undefined) return;
    if (!this.riding && this.astride === 0) return;
    const { object } = steed;
    const { rotation, position } = this.figure;
    if (this.saddle === undefined && this.riding) object.rotation.y = rotation.y;
    this.astride = MathUtils.damp(this.astride, this.riding ? 1 : 0, 11, dt);
    if (!this.riding && this.astride < 0.02) this.astride = 0;
    const { x, z } = this.body.velocity;
    const goal = speed > 0.5 ? Math.atan2(x, z) : rotation.y;
    const turn = object.rotation.y;
    object.rotation.y = MathUtils.damp(turn, turn + wrap(goal - turn), RIDE.turn, dt);
    this.saddle = this.riding ? object.rotation.y : undefined;
    object.visible = this.riding;
    steed.step(dt, speed, false, false, this.riding);
    // The saddle goes under the hips, not the hips over the saddle: the capsule stays where it is.
    const back = this.#hips.z - this.#seat.position.z;
    object.position.set(
      Math.sin(object.rotation.y) * back,
      -STAND,
      Math.cos(object.rotation.y) * back,
    );
    const seat = this.#seat.getWorldPosition(this.#seatAt).y - this.mesh.position.y;
    position.y = MathUtils.lerp(this.#standing, seat - this.#hips.y, this.astride);
  }

  /** How far the saddle lifts the figure. */
  get lift(): number {
    return this.figure.position.y - this.#standing;
  }

  /** Metres between the soles and the ground. */
  get height(): number {
    return this.mesh.position.y - STAND;
  }

  /** High enough that a claw or a ground blow passes underneath. */
  get airborne(): boolean {
    return this.height > 0.5;
  }

  /** The hand holds the blade only while a weapon is equipped, so the figure and the HUD agree. */
  get equippedItem(): string {
    return this.#equippedItem;
  }

  set equippedItem(itemId: string) {
    this.#equippedItem = itemId;
    for (const object of this.#held) object.visible = itemId !== "";
  }

  /**
   * The swing, the cast and the roll: three inputs, three clips, one state machine. `land` runs
   * when the blade reaches the front of the figure; a press during a swing is ignored, so the
   * clip and the hits it deals stay one to one.
   */
  strike(land: () => void): boolean {
    if (this.dead || (this.action === "attack" && this.busy)) return false;
    const { attack } = this.hero.clips;
    const stroke = attack[this.#stroke++ % attack.length];
    if (stroke === undefined) return false;
    // A cast cut short by a swing goes off at once: its mana is already spent.
    this.#swing?.land();
    this.play("attack", { clip: stroke.clip, fade: 0.09, fit: true, hold: this.hero.swing });
    this.#begin(stroke, land);
    return true;
  }

  #begin(stroke: IStroke, land: () => void): void {
    this.#swing = { land, remaining: stroke.contact };
    this.sweep = stroke.sweep ?? 1;
  }

  /** Aim at a world point. The shot uses the heading at once; the body swings round to it. */
  face(point: Vector3): void {
    const { x, z } = this.mesh.position;
    this.aimAt(Math.atan2(point.x - x, point.z - z));
  }

  cast(land: () => void): void {
    this.play("ability", { fade: 0.1, fit: true, hold: CAST });
    this.#begin(this.hero.clips.ability, land);
  }

  dodge(): boolean {
    if (this.busy || this.airborne || this.#dodgeCooldown > 0) return false;
    // Out of the saddle and into the roll.
    this.riding = false;
    this.saddle = undefined;
    this.#dodgeCooldown = DODGE_COOLDOWN;
    this.#dodgeRemaining = ROLL;
    this.#rollDirectionChosen = false;
    this.play("dodge", { fade: 0.05, hold: ROLL, fit: true });
    return true;
  }

  takeDamage(amount: number): void {
    if (this.dead || !Number.isFinite(amount) || amount <= 0) return;
    this.health = Math.max(0, this.health - amount);
    this.#onDamage(amount);
    if (this.health > 0) {
      if (!this.busy) this.play("hit", { fade: 0.04, hold: 0.3 });
      return;
    }
    this.dead = true;
    this.flying = false;
    this.riding = false;
    this.saddle = undefined;
    // The body stops blocking the room, but the figure stays where it fell: the death clip is
    // the only feedback the run ending gets, and a body that blinks out hides it.
    this.#disposeBody();
    this.play("death", { fade: 0.05, hold: Number.POSITIVE_INFINITY });
    this.#onDeath();
  }

  heal(amount: number): void {
    if (!this.dead) this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /** Loot and a full bag both read the same way to the player: the figure bends to the floor. */
  pickup(): void {
    this.play("pickup", { fade: 0.08, hold: 0.5 });
  }

  /**
   * Where a swing lands, in world space: a metre out along the direction the figure is facing.
   * Written into a scratch vector the caller reads synchronously — this runs per attack, not per
   * frame, but the level it sits in allocates nothing.
   */
  attackOrigin(): Vector3 {
    this.facingVector(this.#forward);
    return this.#origin
      .copy(this.mesh.position)
      .addScaledVector(this.#forward, REACH)
      .setY(this.mesh.position.y + 0.8);
  }

  /** Just ahead of the muzzle, the bow or the open palm: where a shot is seen to leave. */
  shotOrigin(out: Vector3): Vector3 {
    this.#muzzle?.getWorldPosition(out);
    this.facingVector(this.#forward);
    return out.addScaledVector(this.#forward, 0.15);
  }

  debug(): Record<string, unknown> {
    return {
      action: this.action,
      dead: this.dead,
      equippedItem: this.equippedItem,
      facingDegrees:
        Math.round(
          MathUtils.radToDeg(MathUtils.euclideanModulo(this.figure.rotation.y, Math.PI * 2)),
        ) % 360,
      groundClearance: this.conventions.groundSnap.clearance,
      flying: this.flying,
      health: this.health,
      height: this.height,
      offBlade: this.stance?.offBlade ?? 0,
      lift: this.lift,
      riding: this.riding,
      normaliseFactor: this.conventions.normaliseFactor,
      position: this.mesh.position.toArray(),
      skeletonBones: this.conventions.boneNames,
      toeHeight: this.toeHeight,
      weaponBone: this.#held[0]?.parent?.name ?? "",
      weaponVisible: this.#held[0]?.visible ?? false,
    };
  }

  #disposeBody(): void {
    if (this.#bodyDisposed) return;
    this.#bodyDisposed = true;
    this.body.dispose();
  }

  dispose(): void {
    this.#disposeBody();
    this.mesh.removeFromParent();
  }
}
