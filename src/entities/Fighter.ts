import { AnimationPlayer, type ICtx, SkeletalMesh3D, SpringBoneChain3D } from "@threenative/core";
import type { IPhysicsContext } from "@threenative/physics";
import {
  AnimationClip,
  Bone,
  Box3,
  Group,
  MathUtils,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";
import type { SwordStance } from "./SwordStance.js";
import { type IActionRpgConventions, preparePlayerConventions } from "../conventions.js";
import { createFootShadow } from "../render/props.js";
import type { GameState } from "../state.js";

export type GameCtx = ICtx<GameState, IPhysicsContext>;

/** A dressed body, with the clip set baked for its proportions. */
export interface IMannequin {
  readonly scene: Object3D;
  readonly animations: readonly AnimationClip[];
}

export interface IFighterOptions {
  /** The capsule's half-extent, in metres. The figure's soles land one centimetre below it. */
  readonly halfExtent: number;
  /** Multiplies the whole figure, the capsule and the collider together — this is the boss read. */
  readonly scale?: number;
  /** The face the rig starts in. The model faces +Z; the level runs along -X to +X. */
  readonly facing?: number;
}

/** What the arms can do while the legs keep running. A roll or a death takes the whole body. */
const UPPER: ReadonlySet<string> = new Set(["ability", "attack", "hit", "pickup"]);
const LEGS = /^(root|pelvis|thigh|calf|foot|ball)/u;
const UP = new Vector3(0, 1, 0);
/** Every floor in this game is at zero; the shadow lies just clear of it. */
const SHADOW_HEIGHT = 0.02;

/** Each clip cut at the waist, once per clip set: two players drive one skeleton without a fight. */
const halves = new WeakMap<
  readonly AnimationClip[],
  { legs: AnimationClip[]; torso: AnimationClip[] }
>();
function halve(clips: readonly AnimationClip[]) {
  let cut = halves.get(clips);
  if (cut === undefined) {
    const half = (legs: boolean): AnimationClip[] =>
      clips.map(
        (clip) =>
          new AnimationClip(
            clip.name,
            clip.duration,
            clip.tracks.filter((track) => LEGS.test(track.name) === legs),
          ),
      );
    cut = { legs: half(true), torso: half(false) };
    halves.set(clips, cut);
  }
  return cut;
}

export const wrap = (angle: number): number =>
  MathUtils.euclideanModulo(angle + Math.PI, Math.PI * 2) - Math.PI;

/** How each run of `sway_*` bones hangs: wings are springy, cloth is loose. */
function swayOf(name: string): { damping: number; gravityScale: number; stiffness: number } {
  if (name.includes("wing")) return { damping: 9, gravityScale: 0, stiffness: 130 };
  if (name.includes("tail")) return { damping: 6, gravityScale: 0, stiffness: 60 };
  return { damping: 6, gravityScale: 0.5, stiffness: 45 };
}

/**
 * The body every fighter in this game shares: a dressed rig, its conventions, its facing, and the
 * one rule that decides which clip plays. Legs and torso are separate players, so a fighter shoots
 * on the run; cloth, tails and wings hang on spring bones.
 *
 * The clips are named by the action, not by the file — `attack`, `idle`, `death` — and each
 * fighter maps those onto the clip names that suit it, so a hero who swings a sword and a raider
 * who throws a punch are the same code with two different tables. `requiredClips` fails the load
 * by name if the file does not carry one of them, so a renamed clip is a build failure, not a
 * figure that stands still.
 */
export abstract class Fighter {
  readonly mesh = new Group();
  readonly character: SkeletalMesh3D;
  /** The rigged root, offset so the soles meet the capsule. Gameplay animates and aims this. */
  readonly figure = new Group();
  readonly conventions: IActionRpgConventions;
  /** What a rider's body does on the sword, laid over the clips. */
  protected stance: SwordStance | undefined;
  /** Off the ground: the legs stand still however fast the body goes. */
  protected aloft = false;
  readonly #torso: AnimationPlayer;
  readonly #shadow: Object3D;
  readonly #sway: readonly SpringBoneChain3D[];
  /** The thighs, as capsules the hanging cloth rests on. */
  readonly #thighs: readonly {
    a: Vector3;
    b: Vector3;
    from: Object3D;
    radius: number;
    to: Object3D;
  }[];
  readonly #pelvis: Object3D | undefined;
  readonly #spine: Object3D | undefined;
  readonly #pelvisPose = new Quaternion();
  readonly #spinePose = new Quaternion();
  readonly #turn = new Quaternion();
  readonly #axis = new Vector3();
  readonly #across = new Vector3();
  readonly #velocity = new Vector3();
  readonly #push = new Vector3();
  /** The heading of what the fighter sits astride; without one it stands on its own feet. */
  protected saddle: number | undefined;
  /** 0 on foot, 1 with the legs round the animal. */
  protected astride = 0;
  readonly #thighPose = [new Quaternion(), new Quaternion()];
  /** Radians the hips are turned away from the chest, so the legs run where the body goes. */
  #twist = 0;
  /** The heading an aimed action is turning to. */
  #aim: number | undefined;
  #casts = false;
  #action = "";
  #actionRemaining = 0;
  readonly #clipDuration = new Map<string, number>();
  /** The last one-shot clip, the frames it advanced and the seconds it ran against the seconds its whole clip needs. */
  #oneShot = { clip: "", frames: 0, needed: 0, ran: 0 };

  protected constructor(
    ctx: GameCtx,
    model: IMannequin,
    protected readonly clips: Readonly<Record<string, string>>,
    options: IFighterOptions,
  ) {
    const cut = halve(model.animations);
    this.character = new SkeletalMesh3D({
      source: model.scene,
      clips: cut.legs,
      requiredClips: Object.values(clips),
      strideRoot: this.mesh,
    });
    this.#torso = new AnimationPlayer({
      clips: cut.torso,
      root: this.character.root,
      strideSync: false,
    });
    // Both halves of one body must step on the same frame.
    this.character.updateRate = 1;
    this.#torso.updateRate = 1;
    this.figure.rotation.order = "YXZ";
    this.figure.add(this.character.root);
    this.figure.scale.setScalar(options.scale ?? 1);
    this.figure.rotation.y = options.facing ?? Math.PI;
    this.mesh.add(this.figure);
    for (const clip of model.animations) this.#clipDuration.set(clip.name, clip.duration);
    this.conventions = preparePlayerConventions(this.character.root);
    this.castShadow(true);
    const joint = (name: string): Object3D | undefined => this.character.root.getObjectByName(name);
    this.#pelvis = joint("pelvis");
    this.#spine = joint("spine_01");
    if (this.#pelvis !== undefined) this.#pelvisPose.copy(this.#pelvis.quaternion);
    if (this.#spine !== undefined) this.#spinePose.copy(this.#spine.quaternion);
    this.#thighs = ["l", "r"].flatMap((side) => {
      const from = joint(`thigh_${side}`);
      const to = joint(`calf_${side}`);
      return from === undefined || to === undefined
        ? []
        : [{ a: new Vector3(), b: new Vector3(), from, radius: 0.1 * (options.scale ?? 1), to }];
    });
    for (const [side, { from }] of this.#thighs.entries())
      this.#thighPose[side]?.copy(from.quaternion);
    const sway: SpringBoneChain3D[] = [];
    this.character.root.traverse((object) => {
      if (!(object instanceof Bone) || !/^sway_.*_01$/u.test(object.name)) return;
      const hang = swayOf(object.name);
      sway.push(
        new SpringBoneChain3D(object, {
          ...hang,
          ...(hang.gravityScale > 0 ? { colliders: [...this.#thighs] } : {}),
        }),
      );
    });
    this.#sway = sway;
    // Measured, not guessed: the figure sinks by the distance from its own origin to its lowest
    // point. Only the final size in the standing pose gives the real soles, so this comes last, and
    // before the body is placed, while the mesh is still at the origin.
    this.pose("idle", 0);
    this.figure.updateMatrixWorld(true);
    const soles = new Box3().setFromObject(this.figure, true).min.y;
    this.figure.position.y = -options.halfExtent - 0.01 - soles;
    this.#shadow = createFootShadow(0.62 * (options.scale ?? 1));
    this.mesh.add(this.#shadow);
    ctx.add(this.mesh);
  }

  /** Freeze the rig in a clip at a moment: `dress` aims a weapon in the pose that uses it. */
  pose(action: "attack" | "idle" | "ride", seconds: number): void {
    this.play(action, { fade: 0 });
    this.character.update(seconds);
    this.#torso.update(seconds);
  }

  /** Let the whole figure throw a shadow, or none of it. */
  protected castShadow(on: boolean): void {
    if (this.#casts === on) return;
    this.#casts = on;
    this.character.root.traverse((object) => {
      object.castShadow = on;
    });
  }

  /** World height of the lower toe joint, so a playtest can see a figure that floats or sinks. */
  get toeHeight(): number {
    const heights = ["ball_l", "ball_r"].map(
      (name) =>
        this.character.root.getObjectByName(name)?.getWorldPosition(new Vector3()).y ?? Number.NaN,
    );
    return Math.min(...heights);
  }

  /** The one clip currently playing, by the clip name in the file. */
  get action(): string {
    return this.#action;
  }

  /**
   * What the playtest bridge reads off a registered entity, and what `assert.animation[]` bounds:
   * the last one-shot action (swing, cast, roll, death; a flinch is a reaction, not an action) and
   * whether it ran its whole clip before locomotion or another action took the rig over. The rig's
   * own clip is the locomotion loop by then, so the one-shot is kept until the next one starts.
   */
  get animation(): { advancedFrames: number; current: string; finished: boolean } {
    const { clip, frames, needed, ran } = this.#oneShot;
    return {
      advancedFrames: frames,
      current: clip === "" ? (this.character.current ?? "") : clip,
      finished: clip !== "" && ran >= needed - 1e-6,
    };
  }

  /**
   * Start a clip and return the rate it plays at. `hold` is how long a one-shot keeps the fighter
   * out of its locomotion loop; the caller that owns the state machine decides when the action
   * ends, not the clip. `fit` speeds the clip up so the whole clip plays inside `hold`.
   */
  play(
    action: string,
    options: {
      /** Another clip for the same action: the next stroke of a combo. */
      readonly clip?: string;
      readonly fade?: number;
      readonly fit?: boolean;
      readonly hold?: number;
    } = {},
  ): number {
    const clip = options.clip ?? this.clips[action];
    if (clip === undefined) throw new Error(`Unknown fighter action '${action}'.`);
    this.#action = action;
    this.#actionRemaining = options.hold ?? 0;
    const duration = this.#clipDuration.get(clip) ?? 0;
    const speed =
      options.fit === true && this.#actionRemaining > 0 && duration > 0
        ? duration / this.#actionRemaining
        : undefined;
    const how = {
      fade: options.fade ?? 0.15,
      mode: action === "idle" ? ("loop" as const) : ("once" as const),
      ...(speed === undefined ? {} : { speed }),
    };
    this.#torso.play(clip, how);
    if (!UPPER.has(action) || (this.saddle === undefined && this.#velocity.length() < 0.5))
      this.character.play(clip, how);
    if (this.#actionRemaining === 0) this.#aim = undefined;
    // A flinch is a reaction to an enemy, not an action the fighter chose: it never replaces the record.
    if (this.#actionRemaining > 0 && action !== "hit")
      this.#oneShot = { clip, frames: 0, needed: duration / (speed ?? 1), ran: 0 };
    return speed ?? 1;
  }

  /** True while a one-shot is still holding; locomotion waits for it. */
  get busy(): boolean {
    return this.#actionRemaining > 0;
  }

  /** Turn toward a heading over the next few frames; shots already use it. */
  protected aimAt(heading: number): void {
    this.#aim = heading;
  }

  /**
   * Turn, pick the locomotion the body is really doing, and advance the rig. `velocity` is the
   * body's own, so clips follow the ground covered and not the stick; stride sync re-times them.
   */
  protected animateRig(dt: number, heading: number | undefined, velocity: Vector3): void {
    if (this.#actionRemaining > 0 && this.#action !== "hit") {
      this.#oneShot.frames += 1;
      this.#oneShot.ran += Math.min(dt, this.#actionRemaining);
    }
    this.#actionRemaining = Math.max(0, this.#actionRemaining - dt);
    this.#lean(dt, velocity);
    const speed = Math.hypot(velocity.x, velocity.z);
    const moving = speed > 0.15 && !this.aloft;
    const goal = this.busy ? this.#aim : (this.saddle ?? heading);
    if (goal !== undefined) {
      const rate = this.#aim === undefined ? 13 : 24;
      const from = this.figure.rotation.y;
      this.figure.rotation.y = MathUtils.damp(from, from + wrap(goal - from), rate, dt);
    }
    // Shooting one way and running another: the hips take the difference, and past a right angle
    // the legs run backwards instead.
    let twist = 0;
    let gait = moving ? "walk" : "idle";
    if (this.saddle !== undefined) {
      // The hips stay with the animal, whichever way the blade goes.
      twist = MathUtils.clamp(wrap(this.saddle - this.figure.rotation.y), -1.2, 1.2);
      gait = "ride";
    } else if (moving && this.busy && UPPER.has(this.#action)) {
      twist = wrap(Math.atan2(velocity.x, velocity.z) - this.figure.rotation.y);
      if (Math.abs(twist) > 1.75 && this.clips["back"] !== undefined) {
        twist = wrap(twist + Math.PI);
        gait = "back";
      }
      twist = MathUtils.clamp(twist, -1.2, 1.2);
    }
    this.#twist = MathUtils.damp(this.#twist, twist, 12, dt);
    const clip = this.clips[gait] ?? "";
    const loop = { fade: 0.22, mode: "loop" } as const;
    if (!this.busy) {
      this.#action = gait;
      this.#aim = undefined;
      this.character.play(clip, loop);
      this.#torso.play(clip, loop);
    } else if (UPPER.has(this.#action)) {
      if (moving || gait === "ride" || this.character.current !== this.#torso.current)
        this.character.play(clip, loop);
      // The stroke is over but the next one is not ready: the arms come down instead of freezing.
      if (this.#torso.finished) this.#torso.play(clip, loop);
    }
    this.#advance(dt);
  }

  /** The body tips into its own acceleration: forward on a start, back on a stop, in on a turn. */
  #lean(dt: number, velocity: Vector3): void {
    this.#push.copy(velocity).sub(this.#velocity).setY(0);
    this.#push.multiplyScalar(dt > 0 ? 1 / dt : 0).applyAxisAngle(UP, -this.figure.rotation.y);
    this.#velocity.copy(velocity).setY(0);
    const tip = (value: number): number => MathUtils.clamp(value * 0.006, -0.14, 0.14);
    const upright = this.busy && !UPPER.has(this.#action);
    const { rotation } = this.figure;
    rotation.x = MathUtils.damp(rotation.x, upright ? 0 : tip(this.#push.z), 9, dt);
    rotation.z = MathUtils.damp(rotation.z, upright ? 0 : -tip(this.#push.x), 9, dt);
  }

  /**
   * One step of everything that moves the skeleton. The mixers write a bone only when its value
   * changes, so the waist twist is taken off before they run and put back after.
   */
  #advance(dt: number): void {
    this.stance?.lift();
    this.#pelvis?.quaternion.copy(this.#pelvisPose);
    this.#spine?.quaternion.copy(this.#spinePose);
    for (const [side, { from }] of this.#thighs.entries())
      from.quaternion.copy(this.#thighPose[side] as Quaternion);
    this.character.update(dt);
    const gait = this.character.current;
    if (gait !== undefined && gait === this.#torso.current && !this.busy)
      this.#torso.mixer.clipAction(this.#torso.clip(gait)).time = this.character.mixer.clipAction(
        this.character.clip(gait),
      ).time;
    this.#torso.update(dt);
    // The players only queue a tick. Reading one runs it now, so it cannot undo the stance below.
    if (this.stance !== undefined) Reflect.get(this.#torso, "finished");
    if (this.#pelvis !== undefined) this.#pelvisPose.copy(this.#pelvis.quaternion);
    if (this.#spine !== undefined) this.#spinePose.copy(this.#spine.quaternion);
    for (const [side, { from }] of this.#thighs.entries())
      this.#thighPose[side]?.copy(from.quaternion);
    if (Math.abs(this.#twist) > 0.001) {
      this.#turnBone(this.#pelvis, UP, this.#twist);
      this.#turnBone(this.#spine, UP, -this.#twist);
    }
    if (this.astride > 0) {
      // The clip sits on a chair: the knees drop, then open round the animal's flanks.
      const heading = this.figure.rotation.y + this.#twist;
      this.#across.set(Math.cos(heading), 0, -Math.sin(heading));
      for (const [side, { from }] of this.#thighs.entries()) {
        this.#turnBone(from, this.#across, 0.55 * this.astride);
        this.#turnBone(from, UP, (side === 0 ? 0.7 : -0.7) * this.astride);
      }
    }
    this.stance?.lay(dt);
    // Under the hips, not the capsule: a roll or a fall carries the body away from its origin.
    if (this.#pelvis !== undefined) {
      this.mesh.worldToLocal(this.#pelvis.getWorldPosition(this.#shadow.position));
      this.#shadow.position.y = SHADOW_HEIGHT - this.mesh.position.y;
    }
    if (this.#sway.length === 0) return;
    this.character.root.updateWorldMatrix(true, true);
    for (const thigh of this.#thighs) {
      thigh.from.getWorldPosition(thigh.a);
      thigh.to.getWorldPosition(thigh.b);
    }
    for (const chain of this.#sway) chain.step(dt);
  }

  /** Turn one bone about an axis of the world, whatever its own axes are. */
  #turnBone(bone: Object3D | undefined, axis: Vector3, angle: number): void {
    if (bone?.parent == null) return;
    bone.parent.updateWorldMatrix(true, false);
    this.#axis.copy(axis).applyQuaternion(bone.parent.getWorldQuaternion(this.#turn).invert());
    bone.quaternion.premultiply(this.#turn.setFromAxisAngle(this.#axis, angle));
  }

  /**
   * Keep a corpse's rig advancing. A dead body has no locomotion to pick from, and a rig whose
   * `update` is never called freezes mid-clip with its bones half-dragged toward the next pose.
   */
  protected animateStill(dt: number): void {
    this.#twist = 0;
    this.#velocity.set(0, 0, 0);
    this.#lean(dt, this.#velocity);
    this.#advance(dt);
  }

  /** The unit vector the figure faces, or is turning to face, written into a scratch vector. */
  facingVector(out: Vector3): void {
    const heading = this.#aim ?? this.figure.rotation.y;
    out.set(Math.sin(heading), 0, Math.cos(heading));
  }
}
