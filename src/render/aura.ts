// The light in a way out: curtains that rise and waver like the northern lights, a haze round them,
// and a glow on the ground that reaches out to whoever comes near. No edge of it is a straight line.
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  Sprite,
} from "three";
import { float, length, mix, sin, smoothstep, time, uv, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, type Node, SpriteNodeMaterial } from "three/webgpu";

const GLOW = {
  blending: AdditiveBlending,
  depthWrite: false,
  side: DoubleSide,
  transparent: true,
} as const;
/** Height, share of the gate's width, and strength of each curtain, the inner one last. */
const CURTAINS = [
  [2.7, 1, 0.5],
  [1.9, 0.66, 0.7],
] as const;

/** One wavering curtain. Every wave goes round a whole number of times, so the ring has no seam. */
function curtain(hue: Node<"vec3">, strength: number, phase: number): MeshBasicNodeMaterial {
  const around = uv().x.mul(Math.PI * 2);
  const up = uv().y;
  const clock = time.add(phase);
  const bend = sin(around.mul(2).add(clock.mul(0.6)));
  const strands = sin(around.mul(7).add(up.mul(2.6)).add(bend).sub(clock.mul(0.7)))
    .mul(sin(around.mul(4).sub(up.mul(1.8)).add(clock.mul(0.45))))
    .mul(0.5)
    .add(0.5);
  const rise = sin(up.mul(8).sub(clock.mul(1.7)).add(around.mul(3)))
    .mul(0.18)
    .add(0.82);
  const fade = up
    .oneMinus()
    .pow(1.7)
    .mul(smoothstep(0, 0.05, up));
  const material = new MeshBasicNodeMaterial(GLOW);
  material.colorNode = mix(hue, vec3(1), strands.mul(fade).mul(0.4));
  material.opacityNode = strands.pow(2).mul(rise).mul(fade).mul(strength);
  return material;
}

/** `facing` turns the way through toward +Z; `color` is the light of the place beyond. */
export function createAura(
  x: number,
  z: number,
  facing: number,
  color: number,
  width = 2.9,
): Group {
  const aura = new Group();
  aura.name = "aura";
  aura.position.set(x, 0, z);
  aura.rotation.y = facing;
  const { b, g, r } = new Color(color);
  const hue = vec3(r, g, b);
  for (const [index, [height, share, strength]] of CURTAINS.entries()) {
    const ring = new Mesh(
      new CylinderGeometry(1, 0.86, height, 48, 1, true).translate(0, height / 2, 0),
      curtain(hue, strength, index * 9 + x),
    );
    ring.scale.set((width / 2) * share, 1, 0.5 * share);
    aura.add(ring);
  }
  const out = length(uv().sub(0.5)).mul(2);
  const soft = smoothstep(1, 0, out);
  const breath = sin(time.mul(0.9).add(x)).mul(0.12).add(0.88);

  const spill = new MeshBasicNodeMaterial(GLOW);
  const ripple = sin(out.mul(11).sub(time.mul(1.3)))
    .mul(0.14)
    .add(0.86);
  spill.colorNode = hue;
  spill.opacityNode = soft.pow(1.8).mul(ripple).mul(breath).mul(0.5);
  const ground = new Mesh(new CircleGeometry(1, 40).rotateX(-Math.PI / 2), spill);
  ground.position.y = 0.045;
  ground.scale.set(width * 0.95, 1, width * 0.8);

  const haze = new SpriteNodeMaterial(GLOW);
  haze.colorNode = hue;
  haze.opacityNode = soft.pow(2.2).mul(breath).mul(float(0.26));
  const halo = new Sprite(haze);
  halo.position.y = 1.15;
  halo.scale.set(width * 1.9, width * 1.6, 1);
  aura.add(ground, halo);
  return aura;
}
