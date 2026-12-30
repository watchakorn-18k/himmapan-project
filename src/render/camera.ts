// Generated for you. Camera framing is yours to edit.
//
// The action-RPG view: high over the hero's south-west shoulder and turned forty-five degrees, so
// the world runs along the diagonals of the screen, through a long lens that flattens it. The
// valley climbs away from its floor more gently than the lens looks down, so no bank hides a hero.
import { MathUtils, type PerspectiveCamera, Vector2, Vector3 } from "three";

/** Radians the view is turned from looking north, toward the east. */
export const VIEW_TURN = Math.PI / 4;
/** Degrees. Narrow, and far back to match: that is what keeps the perspective flat. */
const FOV = 30;
const PITCH = MathUtils.degToRad(50);
const DISTANCE = 17.5;
/** Where the camera sits relative to the player's body centre. */
const OFFSET = new Vector3(
  -Math.sin(VIEW_TURN) * Math.cos(PITCH),
  Math.sin(PITCH),
  Math.cos(VIEW_TURN) * Math.cos(PITCH),
).multiplyScalar(DISTANCE);
const ORIGIN = new Vector2();
const _desired = new Vector3();
const _aim = new Vector3();

/** Turn a stick or key direction (up is up the screen) into the same direction on the ground. */
export const toGround = (move: Vector2): Vector2 => move.rotateAround(ORIGIN, -VIEW_TURN);

export interface ICameraRig {
  readonly follow: (target: Vector3, dt: number) => void;
  readonly snap: (target: Vector3) => void;
}

export function createDungeonCamera(camera: PerspectiveCamera): ICameraRig {
  const look = (): void => camera.lookAt(_aim.copy(camera.position).sub(OFFSET));
  return {
    // The angle never changes, only the place: a view that swung with the lag would make the
    // whole ground turn under a hero who is only starting to run.
    follow: (target, dt) => {
      camera.position.lerp(_desired.copy(target).add(OFFSET), MathUtils.damp(0, 1, 7, dt));
      look();
    },
    snap: (target) => {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
      camera.position.copy(target).add(OFFSET);
      look();
    },
  };
}
