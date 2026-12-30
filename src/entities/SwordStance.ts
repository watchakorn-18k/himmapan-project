import { MathUtils, type Object3D, Quaternion, Vector3 } from "three";

type Triple = readonly [number, number, number];
/** A limb: its two long bones, what hangs at the end, where that goes and which way the joint bends. */
interface ILimb {
  readonly bones: readonly [string, string, string];
  readonly to: Triple;
  readonly bend: Triple;
}

// All in the figure's own space: +Z is the way the sword points, +X the figure's left, metres.
/** Height of an ankle over the blade. */
const ANKLE = 0.075;
const LEGS: readonly (ILimb & { readonly toes: number })[] = [
  {
    bend: [-0.75, 0, 0.6],
    bones: ["thigh_l", "calf_l", "foot_l"],
    to: [0.02, ANKLE, 0.27],
    toes: -0.9,
  },
  {
    bend: [-1, 0, -0.1],
    bones: ["thigh_r", "calf_r", "foot_r"],
    to: [0.04, ANKLE, -0.23],
    toes: -1.5,
  },
];
/** One hand leads the blade, the other rests in the small of the back. */
const ARMS: readonly ILimb[] = [
  { bend: [0.5, -1, 0], bones: ["upperarm_l", "lowerarm_l", "hand_l"], to: [0.0, 1.13, 0.52] },
  { bend: [-0.6, -0.5, -1], bones: ["upperarm_r", "lowerarm_r", "hand_r"], to: [0.13, 0.8, -0.17] },
];
/** The leading hand makes the sword seal: these two fingers straight, the rest as the clip curls them. */
const SEAL = ["index", "middle"].flatMap((finger) =>
  [1, 2, 3].map((joint) => `${finger}_0${joint}_l`),
);
/** Radians the hips turn side-on; the chest and the head come back toward the way ahead. */
const HIPS = -1.05;
const CHEST = 0.6;
/** Metres the hips sink: standing in the air, and more at full speed. */
const [SINK, CROUCH] = [0.03, 0.06];
/** Radians the chest leans into the wind at full speed. */
const WIND = 0.24;
const UP = new Vector3(0, 1, 0);
const LEFT = new Vector3(1, 0, 0);

/**
 * How an immortal rides the sword: side-on like a surfer, both feet along the blade. It is laid over
 * whatever clip plays, after the mixers, and taken off again before they run.
 */
export class SwordStance {
  /** 0 on the ground, 1 on the blade. */
  weight = 0;
  /** 0 hanging still, 1 at full speed. */
  speed = 0;
  /** 1 while the arms are the player's own to pose, 0 while a clip casts with them. */
  arms = 1;
  #seconds = 0;
  #laid = false;
  readonly #figure: Object3D;
  readonly #clip = new Map<Object3D, { position: Vector3; turn: Quaternion }>();
  readonly #bones = new Map<string, Object3D>();
  readonly #q = new Quaternion();
  readonly #p = new Quaternion();
  readonly #world = new Quaternion();
  readonly #v = [0, 1, 2, 3, 4, 5].map(() => new Vector3());

  constructor(figure: Object3D) {
    this.#figure = figure;
    const names = [
      ...["pelvis", "spine_01", "spine_03", "Head"],
      ...[...LEGS, ...ARMS].flatMap(({ bones }) => bones),
      ...SEAL,
    ];
    for (const name of names) {
      const bone = figure.getObjectByName(name);
      if (bone === undefined) throw new Error(`The rider has no bone '${name}'.`);
      this.#bones.set(name, bone);
      this.#clip.set(bone, { position: new Vector3(), turn: new Quaternion() });
    }
  }

  /** Give the mixers back the pose they wrote: they skip a bone whose value has not changed. */
  lift(): void {
    if (!this.#laid) return;
    this.#laid = false;
    for (const [bone, { position, turn }] of this.#clip) {
      bone.position.copy(position);
      bone.quaternion.copy(turn);
    }
  }

  lay(dt: number): void {
    this.#seconds += dt;
    if (this.weight < 0.001) return;
    this.#laid = true;
    for (const [bone, { position, turn }] of this.#clip) {
      position.copy(bone.position);
      turn.copy(bone.quaternion);
    }
    this.#figure.updateWorldMatrix(true, true);
    this.#figure.getWorldQuaternion(this.#world);
    const flat = LEGS.map(({ bones }) => this.#bone(bones[2]).getWorldQuaternion(new Quaternion()));

    const pelvis = this.#bone("pelvis");
    const at = this.#figure.worldToLocal(pelvis.getWorldPosition(this.#v[0] as Vector3));
    const breath = Math.sin(this.#seconds * 1.9) * 0.012;
    at.set(0.05, at.y - SINK - CROUCH * this.speed + breath, 0);
    pelvis.position.copy(pelvis.parent?.worldToLocal(this.#figure.localToWorld(at)) ?? at);
    this.#turn(pelvis, UP, HIPS);
    // A cast needs the whole chest behind it; otherwise it stays half side-on.
    const chest = MathUtils.lerp(-HIPS, CHEST, this.arms);
    this.#turn(this.#bone("spine_01"), UP, chest / 2);
    this.#turn(this.#bone("spine_03"), UP, chest / 2);
    this.#turn(this.#bone("spine_01"), LEFT, WIND * this.speed);
    this.#turn(this.#bone("Head"), UP, -HIPS - chest);
    this.#turn(this.#bone("Head"), LEFT, -WIND * 0.7 * this.speed);

    for (const [index, leg] of LEGS.entries()) {
      this.#reach(leg);
      const foot = this.#bone(leg.bones[2]);
      // Flat as the clip had it, toes across the blade.
      this.#axis(UP);
      this.#q.setFromAxisAngle(this.#v[5] as Vector3, leg.toes).multiply(flat[index] as Quaternion);
      foot.quaternion.copy(this.#parent(foot).invert().multiply(this.#q));
    }
    for (const arm of ARMS) this.#reach(arm);
    for (const joint of SEAL) this.#bone(joint).quaternion.identity();

    for (const [name, bone] of this.#bones) {
      const clip = this.#clip.get(bone);
      if (clip === undefined) continue;
      const arm = SEAL.includes(name) || ARMS.some(({ bones }) => bones.includes(name));
      const share = 1 - this.weight * (arm ? this.arms : 1);
      bone.quaternion.slerp(clip.turn, share);
      if (bone === pelvis) bone.position.lerp(clip.position, share);
    }
  }

  /** Metres from the middle of the blade to the ankle farther from it, so a playtest can see a foot in the air. */
  get offBlade(): number {
    return Math.max(
      ...LEGS.map(({ bones }) =>
        Math.abs(this.#figure.worldToLocal(this.#bone(bones[2]).getWorldPosition(new Vector3())).x),
      ),
    );
  }

  #bone(name: string): Object3D {
    return this.#bones.get(name) as Object3D;
  }

  #parent(bone: Object3D): Quaternion {
    bone.parent?.updateWorldMatrix(true, false);
    return bone.parent?.getWorldQuaternion(this.#p) ?? this.#p.identity();
  }

  /** An axis of the figure, in the world. */
  #axis(axis: Vector3): Vector3 {
    return (this.#v[5] as Vector3).copy(axis).applyQuaternion(this.#world);
  }

  #turn(bone: Object3D, axis: Vector3, angle: number): void {
    this.#spin(bone, this.#q.setFromAxisAngle(this.#axis(axis), angle));
  }

  /** Turn a bone by a rotation of the world. */
  #spin(bone: Object3D, by: Quaternion): void {
    const parent = this.#parent(bone);
    bone.quaternion.premultiply(parent).premultiply(by).premultiply(parent.invert());
  }

  /** Two bones and a target: the joint goes where the two lengths meet, on the side it bends to. */
  #reach({ bend, bones, to }: ILimb): void {
    const [upper, lower, end] = bones.map((name) => this.#bone(name)) as [
      Object3D,
      Object3D,
      Object3D,
    ];
    const [a, b, c, way, joint] = this.#v as [Vector3, Vector3, Vector3, Vector3, Vector3];
    upper.getWorldPosition(a);
    lower.getWorldPosition(b);
    end.getWorldPosition(c);
    const long = a.distanceTo(b);
    const short = b.distanceTo(c);
    const target = this.#figure.localToWorld(new Vector3(...to));
    way.subVectors(target, a);
    const far = Math.min(way.length(), (long + short) * 0.995);
    way.normalize();
    target.copy(a).addScaledVector(way, far);
    const along = (far * far + long * long - short * short) / (2 * far);
    joint.set(...bend).applyQuaternion(this.#world);
    joint.addScaledVector(way, -joint.dot(way)).normalize();
    joint.multiplyScalar(Math.sqrt(Math.max(0, long * long - along * along)));
    joint.add(a).addScaledVector(way, along);
    this.#spin(
      upper,
      this.#q.setFromUnitVectors(b.sub(a).normalize(), way.subVectors(joint, a).normalize()),
    );
    lower.getWorldPosition(b);
    end.getWorldPosition(c);
    this.#spin(lower, this.#q.setFromUnitVectors(c.sub(b).normalize(), target.sub(b).normalize()));
  }
}
