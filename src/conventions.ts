import { GroundSnap, normaliseToMetres, skeletonBones } from "@threenative/core";
import { type Object3D, SkinnedMesh } from "three";

export interface IActionRpgConventions {
  readonly applyGrounding: (surfaceY: number, dt: number) => void;
  readonly boneNames: readonly string[];
  readonly groundSnap: GroundSnap;
  readonly normaliseFactor: number;
}

/**
 * The conventions a rigged character owes its level, in the order they depend on each other.
 * What it wears and holds is hung on the joints by `render/costumes.ts`.
 */
export function preparePlayerConventions(model: Object3D): IActionRpgConventions {
  // A skinned figure is measured from its origin to its crown joint, and on this Unreal-style
  // skeleton that is `Head` — the base of the skull, not its top. 1.545 m at that joint puts the
  // top of the head at 1.8 m, the height the capsule in `Player.ts` is built for.
  const normaliseFactor = normaliseToMetres(model, { axis: "height", metres: 1.545 });
  // The body only, listed before it is armed: a blade swung low is not a foot, and counted as one it
  // lifted the whole figure half a metre off the floor. Only the body and its clothes are skinned.
  const meshes: Object3D[] = [];
  model.traverse((object) => {
    if (object instanceof SkinnedMesh) meshes.push(object);
  });
  const groundSnap = new GroundSnap(model, { meshes });
  return {
    applyGrounding: (surfaceY, dt) => groundSnap.apply(model, surfaceY, dt),
    boneNames: skeletonBones(model),
    groundSnap,
    normaliseFactor,
  };
}
