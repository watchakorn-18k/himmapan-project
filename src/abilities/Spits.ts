import { Color, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from "three";
import type { GameCtx } from "../entities/Fighter.js";

/** Slow enough to walk out of the way of. */
const SPEED = 7.5;
const SECONDS = 1.4;
const HIT = 0.6;
const drop = new SphereGeometry(0.16, 10, 8);

/** What the beasts throw: each flies straight at where the hero stood, and dies on rock. */
export class Spits {
  readonly #ctx: GameCtx;
  readonly #open: (x: number, z: number) => boolean;
  readonly #flying: { left: number; mesh: Mesh; onHit: () => void; velocity: Vector3 }[] = [];
  readonly #spare: Mesh[] = [];

  constructor(ctx: GameCtx, open: (x: number, z: number) => boolean) {
    this.#ctx = ctx;
    this.#open = open;
  }

  throw(from: Vector3, to: Vector3, color: number, onHit: () => void): void {
    const mesh = this.#spare.pop() ?? this.#ctx.add(new Mesh(drop, new MeshBasicMaterial()));
    (mesh.material as MeshBasicMaterial).color.copy(new Color(color).multiplyScalar(2.5));
    mesh.visible = true;
    const velocity = to.clone().sub(from).setY(0).setLength(SPEED);
    // Up to a hero in the air, level to one on the ground.
    velocity.y = ((to.y - from.y) * SPEED) / Math.max(1, Math.hypot(to.x - from.x, to.z - from.z));
    mesh.position.copy(from).addScaledVector(velocity, 0.08).setY(0.9);
    this.#flying.push({ left: SECONDS, mesh, onHit, velocity });
  }

  update(dt: number, hero: Vector3): void {
    for (let index = this.#flying.length - 1; index >= 0; index -= 1) {
      const spit = this.#flying[index];
      if (spit === undefined) continue;
      const { mesh, onHit, velocity } = spit;
      spit.left -= dt;
      const position = mesh.position.addScaledVector(velocity, dt);
      const hit = Math.hypot(position.x - hero.x, position.z - hero.z) < HIT;
      if (hit) onHit();
      if (!hit && spit.left > 0 && this.#open(position.x, position.z)) continue;
      mesh.visible = false;
      this.#spare.push(mesh);
      this.#flying.splice(index, 1);
    }
  }
}
