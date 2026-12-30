// What each fighter holds and shoots. Bodies and clothes are baked by `tools/fighters.py`. Numbers and rules live in `heroes.ts` and `entities/`.
import { attachToBone } from "@threenative/core";
import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  BoxGeometry,
  Color,
} from "three";
import type { HeroId } from "../heroes.js";
import type { Folk } from "../town/layout.js";
import { bladeMaterial } from "./materials.js";
import { bakeByMaterial } from "./props.js";

export type Beast = "vanara" | "kinnari" | "yaksha";
export type Look = HeroId | Beast | Folk;
export const LOOKS: readonly Look[] = [
  "swordsman",
  "archer",
  "musketeer",
  "shaman",
  "immortal",
  "vanara",
  "kinnari",
  "yaksha",
];
/** These wear the female body, whose clips are baked on its own proportions. */
export const FEMALE: ReadonlySet<Look> = new Set<Look>(["archer", "kinnari", "healer", "huntress"]);

type Triple = readonly [number, number, number];
const solid = (color: number, roughness = 0.75, metalness = 0): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, metalness, roughness });
const glow = (color: number, intensity: number): MeshStandardMaterial =>
  new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity });

const gold = solid(0xd9a03a, 0.32, 0.85);
const wood = solid(0x5b3a1e);
const iron = solid(0x55585e, 0.4, 0.8);
const redCloth = solid(0xb01e1e);
const whiteCloth = solid(0xe8e2d2);
const spirit = glow(0x59ff9c, 2.6);

function part(
  geometry: BufferGeometry,
  material: Material,
  at: Triple = [0, 0, 0],
  turn: Triple = [0, 0, 0],
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  mesh.castShadow = true;
  return mesh;
}

/** One draw per material, whatever the number of parts. */
function assemble(name: string, parts: readonly Mesh[]): Group {
  const group = new Group();
  group.name = name;
  bakeByMaterial(parts, group, name);
  return group;
}

/**
 * Put `object` in a fist so that, in the rig's current pose, it stands `turn` in the figure's own
 * frame: +Y up, +Z ahead. The hand joint is the wrist, so the grip is measured from the middle
 * finger that closes round it. It rides the joint from then on, and no bone axis is ever guessed.
 */
function mount(
  figure: Object3D,
  side: "l" | "r",
  object: Object3D,
  turn: Triple = [0, 0, 0],
  offset: Triple = [0, 0, 0],
): void {
  const joint = attachToBone(figure, `hand_${side}`, object).parent ?? figure;
  figure.updateWorldMatrix(true, true);
  const knuckle = figure.getObjectByName(`middle_01_${side}`) ?? joint;
  const fingertip = figure.getObjectByName(`middle_03_${side}`) ?? knuckle;
  const at = figure.worldToLocal(
    knuckle.getWorldPosition(new Vector3()).lerp(fingertip.getWorldPosition(new Vector3()), 0.5),
  );
  at.add(new Vector3(...offset));
  new Matrix4()
    .compose(at, new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1))
    .premultiply(figure.matrixWorld)
    .premultiply(joint.matrixWorld.clone().invert())
    .decompose(object.position, object.quaternion, object.scale);
}

function band(material: Material, radius: number, tube: number, at: Triple): Mesh {
  return part(new TorusGeometry(radius, tube, 6, 18), material, at, [Math.PI / 2, 0, 0]);
}

function daab(): Group {
  return assemble("daab", [
    part(new BoxGeometry(0.02, 0.5, 0.05), bladeMaterial, [0, 0.4, 0]),
    part(new BoxGeometry(0.02, 0.34, 0.055), bladeMaterial, [0, 0.8, 0.022], [0.14, 0, 0]),
    part(new CylinderGeometry(0.055, 0.055, 0.02, 10), gold, [0, 0.14, 0]),
    part(new CylinderGeometry(0.02, 0.024, 0.3, 8), wood, [0, 0, 0]),
  ]);
}

function bow(): Group {
  // The arc bulges forward (+Z); the string joins its two tips behind the hand.
  const arc = part(
    new TorusGeometry(0.62, 0.018, 6, 22, 2.1),
    wood,
    [0, 0, -0.62],
    [0, -Math.PI / 2, 0],
  );
  arc.geometry.rotateZ(-1.05);
  const tip = 0.62 * Math.sin(1.05);
  const back = 0.62 * Math.cos(1.05) - 0.62;
  return assemble("bow", [
    arc,
    part(new CylinderGeometry(0.004, 0.004, tip * 2, 4), whiteCloth, [0, 0, back]),
    part(new CylinderGeometry(0.026, 0.026, 0.14, 8), redCloth),
  ]);
}

function musket(): Group {
  const gun = assemble("musket", [
    part(new CylinderGeometry(0.018, 0.022, 1.05, 10), iron, [0, 0.05, 0.6], [Math.PI / 2, 0, 0]),
    part(new BoxGeometry(0.045, 0.06, 0.85), wood, [0, 0.01, 0.4]),
    part(new BoxGeometry(0.045, 0.12, 0.36), wood, [0, -0.05, -0.17], [-0.25, 0, 0]),
    part(new BoxGeometry(0.03, 0.07, 0.1), iron, [0.035, 0.06, 0.06]),
    band(gold, 0.028, 0.008, [0, 0.05, 0.9]).rotateX(Math.PI / 2),
  ]);
  const muzzle = new Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 0.05, 1.12);
  return gun.add(muzzle);
}

function club(): Group {
  return assemble("yaksha-club", [
    part(new CylinderGeometry(0.075, 0.03, 1, 8), wood, [0, 0.35, 0]),
    band(gold, 0.07, 0.014, [0, 0.55, 0]),
    band(gold, 0.078, 0.014, [0, 0.75, 0]),
    part(new ConeGeometry(0.06, 0.16, 8), gold, [0, 0.92, 0]),
  ]);
}

export interface IDressable {
  readonly figure: Object3D;
  /** Freeze the rig in a clip at a moment, so a weapon can be aimed in the pose that uses it. */
  readonly pose: (action: "attack" | "idle", seconds: number) => void;
}

/** Arm a fighter. Returns what the hands hold, so the caller can hide it. */
export function dress(fighter: IDressable, look: Look): Object3D[] {
  const held: Object3D[] = [];
  const hold = (hand: "l" | "r", object: Object3D, turn?: Triple, offset?: Triple): void => {
    mount(fighter.figure, hand, object, turn, offset);
    held.push(object);
  };
  fighter.pose("idle", 0);
  if (look === "swordsman") {
    hold("r", daab(), [0.9, 0, 0]);
    hold("l", daab(), [0.9, 0, 0]);
  } else if (look === "archer") {
    fighter.pose("attack", 0.38);
    hold("l", bow());
  } else if (look === "musketeer") {
    fighter.pose("attack", 0.2);
    // The left palm rides 10 cm outside the barrel in this clip: the gun meets it halfway.
    hold("r", musket(), [0, 0.14, 0], [0.05, 0.04, 0]);
  } else if (look === "immortal") {
    // Baked into the fighter's own file, but it is nobody's bone: it follows the figure, not a joint.
    const sword = fighter.figure.getObjectByName("flying-sword");
    if (sword === undefined) throw new Error("The immortal's file carries no flying sword.");
    sword.add(createWake());
    fighter.figure.add(sword);
    poseSword(sword, 0, 0);
    // Face and hands only; the hair and the robe already throw their shadow.
    fighter.figure.getObjectByName("body")?.traverse((skin) => {
      skin.castShadow = false;
    });
  } else if (look === "yaksha") hold("r", club(), [0.6, 0, 0]);
  fighter.pose("idle", 0);
  return held;
}

/** Behind the right shoulder, point down, flat to the back. */
const REST = new Quaternion().setFromRotationMatrix(
  new Matrix4().lookAt(new Vector3(0.35, -1, 0), new Vector3(), new Vector3(0, 0, -1)),
);
const LEVEL = new Quaternion();

/** `aloft` 0 leaves the sword waiting behind the shoulder; 1 lays it, grown, under the feet. */
export function poseSword(sword: Object3D, aloft: number, seconds: number): void {
  const at = MathUtils.smoothstep(aloft, 0, 0.7);
  sword.position.set(0, 1.25, -0.32).lerp(UNDERFOOT, at);
  sword.position.y += Math.sin(seconds * 2.2) * 0.025 * (1 - at);
  sword.quaternion.slerpQuaternions(REST, LEVEL, at);
  sword.scale.setScalar(MathUtils.lerp(0.85, 1.65, at));
  const wake = sword.getObjectByName("wake");
  if (wake !== undefined) wake.visible = at > 0.5;
}
const UNDERFOOT = new Vector3(0, -0.033, -0.1);

/** The light the blade leaves behind it: bright at the hilt, gone two metres back. */
function createWake(): Mesh {
  const geometry = new PlaneGeometry(0.34, 1.8, 2, 6).rotateX(-Math.PI / 2).translate(0, 0, -1.3);
  const at = geometry.getAttribute("position");
  const colors = new Float32Array(at.count * 3);
  for (let index = 0; index < at.count; index += 1) {
    const edge = 1 - Math.abs(at.getX(index)) / 0.17;
    const light = edge * Math.max(0, (at.getZ(index) + 2.2) / 1.8) ** 2;
    colors.set([light * 0.35, light * 1.3, light * 2], index * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  const wake = new Mesh(
    geometry,
    new MeshBasicMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      transparent: true,
      vertexColors: true,
    }),
  );
  wake.name = "wake";
  return wake;
}

const arrowShaft = new CylinderGeometry(0.014, 0.014, 0.8, 5).rotateX(Math.PI / 2);
const arrowHead = new ConeGeometry(0.035, 0.12, 5).rotateX(Math.PI / 2).translate(0, 0, 0.45);
const ball = new SphereGeometry(0.05, 6, 5).scale(1, 1, 7);
const wisp = new SphereGeometry(0.17, 10, 8);
const tracer = glow(0xffc060, 5);

const dyed = new Map<string, Material>();
/** The same body in another colour. Every beast of the kind shares one copy of each material. */
export function dye(root: Object3D, hue: number): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const key = `${object.material.uuid} ${hue}`;
    let copy = dyed.get(key);
    if (copy === undefined) {
      const fresh = object.material.clone();
      fresh.color.multiply(new Color(hue));
      dyed.set(key, fresh);
      copy = fresh;
    }
    object.material = copy;
  });
}

/** What leaves the weapon, pointing down +Z. An immortal's shot is a copy of the blade itself. */
export function createShot(hero: HeroId, sword?: Object3D): Object3D {
  if (sword !== undefined) {
    const blade = sword.clone();
    poseSword(blade, 1, 0);
    blade.position.set(0, 0, 0);
    blade.scale.setScalar(0.7);
    return new Group().add(blade);
  }
  if (hero === "archer") {
    const arrow = new Group();
    arrow.add(new Mesh(arrowShaft, wood), new Mesh(arrowHead, tracer));
    return arrow;
  }
  return hero === "shaman" ? new Mesh(wisp, spirit) : new Mesh(ball, tracer);
}
