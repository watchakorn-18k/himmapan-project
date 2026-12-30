import { MathUtils, type Object3D, Vector3 } from "three";
import type { GameCtx } from "../entities/Fighter.js";

/** Metres from the axle of the wheel to a blade, and from the hero back to the wheel. */
const [RADIUS, BEHIND] = [0.58, 0.95];
/** Seconds the full wheel spins up before the blades go. */
const HANG = 0.32;
/** Radians a second: at rest, and with every chamber full. */
const [IDLE, FULL] = [2.2, 26];

/**
 * The blades an immortal calls one by one: an upright wheel behind the back that turns like the cylinder
 * of a revolver. Each call snaps it round by one chamber and fills that; a full wheel spins up and empties.
 */
export class Blades {
  count = 0;
  readonly #blades: readonly Object3D[];
  #hang = 0;
  #turn = 0;
  /** Radians of the last snap still to go. */
  #snap = 0;
  readonly #side = new Vector3();
  readonly #way = new Vector3();
  readonly #at = new Vector3();
  readonly #axle = new Vector3();

  constructor(ctx: GameCtx, full: number, create: () => Object3D) {
    this.#blades = Array.from({ length: full }, () => {
      const blade = ctx.add(create());
      const wake = blade.getObjectByName("wake");
      if (wake !== undefined) wake.visible = false;
      blade.visible = false;
      return blade;
    });
  }

  add(): void {
    if (this.count >= this.#blades.length) return;
    this.#blades[this.count]?.scale.setScalar(0.01);
    this.count += 1;
    this.#hang = HANG;
    this.#snap += (Math.PI * 2) / this.#blades.length;
  }

  /** True on the one step in which the full wheel is due to go; the caller fires from `places`. */
  update(dt: number, center: Vector3, facing: Vector3): boolean {
    const full = this.count === this.#blades.length;
    const left = MathUtils.damp(this.#snap, 0, 16, dt);
    this.#turn += this.#snap - left + (full ? FULL : IDLE) * dt;
    this.#snap = left;
    this.#side.set(facing.z, 0, -facing.x);
    // The wheel trails a little behind the one who carries it.
    this.#at.copy(center).addScaledVector(facing, -BEHIND);
    this.#at.y += 0.55;
    const near = this.#axle.distanceTo(this.#at) < 3;
    this.#axle.lerp(this.#at, near ? MathUtils.damp(0, 1, 18, dt) : 1);
    for (const [index, blade] of this.#blades.entries()) {
      blade.visible = index < this.count;
      if (!blade.visible) continue;
      const angle = this.#turn - (index / this.#blades.length) * Math.PI * 2;
      this.#way.copy(this.#side).multiplyScalar(Math.sin(angle));
      this.#way.y = Math.cos(angle);
      blade.position.copy(this.#axle).addScaledVector(this.#way, RADIUS);
      blade.scale.setScalar(MathUtils.damp(blade.scale.x, 0.7, 12, dt));
      blade.up.copy(this.#way);
      blade.lookAt(this.#at.copy(blade.position).add(facing));
    }
    if (!full) return false;
    this.#hang -= dt;
    return this.#hang <= 0;
  }

  /** Where each blade hangs. */
  get places(): readonly Vector3[] {
    return this.#blades.map(({ position }) => position);
  }
}
