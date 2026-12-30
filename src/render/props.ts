// Generated for you. This is ordinary Three.js — edit or delete it freely.
// ThreeNative does not read this file.
//
// Every solid in the dungeon is one bevelled box, and every prop is a small assembly of them.
// Two rules make them read as made objects instead of blockout:
//
// - A 3 cm rounded edge catches a line of sun and a line of sky. Sharp edges catch neither.
// - The block sinks by its bevel radius. Resting the rounded bottom on the floor leaves a lit
//   sliver under it, and the shadow reads as detached from the thing casting it.
import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  Vector2,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ItemId } from "../items/Inventory.js";
import { bladeMaterial, worldGridUVs } from "./materials.js";

/** The corner radius every solid in this game is cut with. */
export const BEVEL = 0.03;

/**
 * A bevelled box, placed **in the geometry** rather than on the mesh.
 *
 * `worldGridUVs` measures UVs in world metres and `buildStaticColliders` reads the mesh's world
 * matrix, so the collider and the grid agree only while the offset is baked in. Rebuild the solid
 * somewhere else instead of writing `mesh.position`.
 */
export function solidBox(
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  material: Material,
  radius = BEVEL,
): Mesh {
  // One bevel segment: at 3 cm the second ring of a two-segment round is under a pixel from the
  // top-down camera, and it triples the triangles of every wall in the main and the shadow pass.
  const geometry = new RoundedBoxGeometry(size[0], size[1], size[2], 1, radius);
  geometry.translate(at[0], at[1] + size[1] / 2 - radius, at[2]);
  const mesh = new Mesh(worldGridUVs(geometry), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Bake the per-room dressing down to one mesh per material.
 *
 * Torches, brackets and lintel courses never move relative to their room; authored one at a time
 * they are a draw call each, and the shadow pass doubles that. The room's own floor, walls and
 * pillars stay separate objects, because those are the ones a playtest looks up by name and the
 * ones whose trimesh a body is built from.
 */
export function bakeByMaterial(parts: readonly Mesh[], into: Group, name: string): void {
  const byMaterial = new Map<Material, Mesh[]>();
  for (const mesh of parts) {
    const bucket = byMaterial.get(mesh.material as Material);
    if (bucket === undefined) byMaterial.set(mesh.material as Material, [mesh]);
    else bucket.push(mesh);
  }
  for (const [material, meshes] of byMaterial) {
    const geometry = mergeGeometries(
      meshes.map((mesh) => {
        mesh.updateMatrix();
        const placed = mesh.geometry.clone().applyMatrix4(mesh.matrix);
        const cloned = placed.index === null ? placed : placed.toNonIndexed();
        // Position and UVs only. Normals are recomputed below, and dropping the UVs would leave a
        // grid-mapped material with no coordinates to read the grid from — three warns, and the
        // merged surface comes out untextured.
        for (const name of Object.keys(cloned.attributes)) {
          if (name !== "position" && name !== "uv") cloned.deleteAttribute(name);
        }
        return cloned;
      }),
      false,
    );
    if (geometry === null) throw new Error("mergeGeometries returned null baking the dungeon.");
    geometry.computeVertexNormals();
    const merged = new Mesh(geometry, material);
    merged.name = name;
    merged.castShadow = meshes[0]?.castShadow ?? true;
    merged.receiveShadow = true;
    into.add(merged);
    // The merged mesh replaces its parts. Left in place they draw a second time, in the main and
    // the shadow pass alike.
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }
}

/** One soft disc, a metre in radius: solid in the middle, fading out to a clear rim. */
function softDisc(shade: 0 | 1): RingGeometry {
  const disc = new RingGeometry(0, 1, 24, 5).rotateX(-Math.PI / 2);
  const at = disc.getAttribute("position");
  const colors: number[] = [];
  for (let index = 0; index < at.count; index += 1) {
    const inward = 1 - Math.hypot(at.getX(index), at.getZ(index));
    colors.push(shade, shade, shade, MathUtils.smoothstep(inward, 0, 1));
  }
  disc.setAttribute("color", new Float32BufferAttribute(colors, 4));
  return disc;
}

const loot = (color: number, glow = 0, metalness = 0): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: glow,
    metalness,
    roughness: 0.35,
  });
const gold = loot(0xd9a53c, 0.12, 0.7);
const paper = loot(0xf0dfb2, 0.1);
const cork = loot(0x7a5230);
const lootGlow = softDisc(1);

/** A round-bellied flask of blessed water, corked, with a gold band at the neck. */
function flask(ink: Material): Mesh[] {
  const belly = [
    [0, 0],
    [0.13, 0],
    [0.2, 0.09],
    [0.21, 0.18],
    [0.15, 0.29],
    [0.07, 0.35],
    [0.07, 0.45],
  ].map(([x, y]) => new Vector2(x, y));
  return [
    new Mesh(new LatheGeometry(belly, 14), ink),
    new Mesh(new CylinderGeometry(0.09, 0.09, 0.05, 12).translate(0, 0.38, 0), gold),
    new Mesh(new CylinderGeometry(0.055, 0.045, 0.1, 8).translate(0, 0.49, 0), cork),
  ];
}

/** A paper yantra leaning on its rod: a star in a ring, in the ink of its spell. */
function charm(ink: Material): Mesh[] {
  const star = [0, Math.PI].map((turn) =>
    new RingGeometry(0.085, 0.105, 3).rotateZ(turn + Math.PI / 2),
  );
  const parts = [
    new Mesh(new BoxGeometry(0.34, 0.5, 0.012).translate(0, 0.27, 0), paper),
    new Mesh(
      new CylinderGeometry(0.03, 0.03, 0.44, 8).rotateZ(Math.PI / 2).translate(0, 0.53, 0),
      gold,
    ),
    ...[...star, new RingGeometry(0.115, 0.135, 24)].map(
      (line) => new Mesh(line.translate(0, 0.31, 0.012), ink),
    ),
    new Mesh(new BoxGeometry(0.22, 0.03, 0.01).translate(0, 0.12, 0.008), ink),
    new Mesh(new BoxGeometry(0.14, 0.03, 0.01).translate(0, 0.06, 0.008), ink),
  ];
  // Tipped back toward the lens, which looks down at it.
  for (const part of parts) part.geometry.rotateX(-0.75);
  return parts;
}

/** A plain sword, laid flat. */
function sword(): Mesh[] {
  return [
    new Mesh(new BoxGeometry(0.07, 0.03, 0.72).translate(0, 0.05, 0.2), bladeMaterial),
    new Mesh(new BoxGeometry(0.24, 0.05, 0.05).translate(0, 0.05, -0.17), gold),
    new Mesh(new BoxGeometry(0.05, 0.05, 0.2).translate(0, 0.05, -0.29), cork),
  ];
}

/** What each item looks like on the ground, and the colour it shines in. */
const LOOT: Readonly<Record<ItemId, readonly [(ink: Material) => Mesh[], number]>> = {
  "ember-blade": [charm, 0xff5a1f],
  "mystery-charm": [charm, 0xb45cff],
  "naga-charm": [charm, 0x2fd67a],
  potion: [flask, 0xb3101c],
  "rusted-blade": [sword, 0xc8d4e0],
  "wind-charm": [charm, 0x45b4ff],
};
const models = new Map<ItemId, Group>();

/** An item lying on the ground. Every copy of one shares its shapes. */
export function createLootVisual(itemId: ItemId): Group {
  let model = models.get(itemId);
  if (model === undefined) {
    const [shape, color] = LOOT[itemId];
    model = new Group();
    model.name = `pending-loot-${itemId}`;
    for (const part of shape(loot(color, 0.15))) {
      part.castShadow = true;
      model.add(part);
    }
    const glow = new Mesh(
      lootGlow,
      new MeshBasicMaterial({
        blending: AdditiveBlending,
        color,
        depthWrite: false,
        opacity: 0.28,
        transparent: true,
        vertexColors: true,
      }),
    );
    glow.position.y = 0.03;
    glow.scale.set(0.62, 1, 0.62);
    model.add(glow);
    models.set(itemId, model);
  }
  return model.clone();
}

const footShadow = softDisc(0);
const footShadowMaterial = new MeshBasicMaterial({
  depthWrite: false,
  opacity: 0.9,
  transparent: true,
  vertexColors: true,
});

/** The dark patch that ties a figure to the ground where no lamp or sun casts one. */
export function createFootShadow(radius: number): Mesh {
  const mesh = new Mesh(footShadow, footShadowMaterial);
  mesh.name = "foot-shadow";
  mesh.scale.set(radius, 1, radius);
  return mesh;
}

const warningMaterial = new MeshBasicMaterial({
  color: 0xff3a1e,
  depthWrite: false,
  opacity: 0.42,
  transparent: true,
});
const warningRim = new RingGeometry(0.965, 1, 48).rotateX(-Math.PI / 2);
const warningDisc = new RingGeometry(0, 1, 48).rotateX(-Math.PI / 2);

/** The mark a heavy blow lands in: a rim that shows its reach, and a disc that fills as it comes. */
export function createWarning(radius: number): {
  readonly mesh: Group;
  fill: (part: number) => void;
} {
  const mesh = new Group();
  mesh.name = "blow-warning";
  const disc = new Mesh(warningDisc, warningMaterial);
  mesh.add(new Mesh(warningRim, warningMaterial), disc);
  mesh.scale.set(radius, 1, radius);
  const fill = (part: number): void => {
    mesh.visible = part > 0;
    disc.scale.set(Math.max(part, 0.01), 1, Math.max(part, 0.01));
  };
  fill(0);
  return { fill, mesh };
}
