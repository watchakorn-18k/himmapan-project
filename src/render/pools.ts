// Pools that hurt: venom in the sick wood, lava in the burnt one.
import { createRandom } from "@threenative/core";
import { BufferAttribute, Color, Mesh, MeshBasicMaterial, RingGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { IForestMap } from "../level/forest-map.js";

/** Metres of dry floor kept round everything a hero has to stand at. */
const CLEAR = 4;

export interface IPools {
  readonly object: Mesh;
  readonly covers: (x: number, z: number) => boolean;
}

/** Up to three round each clearing past the first, off the middle where the way runs. */
export function createPools(map: IForestMap, color: number): IPools {
  const random = createRandom(map.shrines.length * 31 + Math.round(map.door.x * 10));
  const dry = [...map.shrines, ...Object.values(map.exits), map.door];
  const pools = map.clearings.slice(1).flatMap((clearing) =>
    [0, 1, 2].flatMap((turn) => {
      const angle = ((turn + random() * 0.7) / 3) * Math.PI * 2;
      const away = clearing.radius * (0.55 + random() * 0.35);
      const radius = 0.9 + random() * 0.8;
      const [x, z] = [clearing.x + Math.cos(angle) * away, clearing.z + Math.sin(angle) * away];
      const lies =
        map.walkable(x, z) &&
        dry.every((spot) => Math.hypot(spot.x - x, spot.z - z) > CLEAR + radius);
      return lies ? [{ radius, x, z }] : [];
    }),
  );
  const discs = pools.map(({ radius, x, z }, index) => {
    const disc = new RingGeometry(0, radius * 1.12, 30, 9).rotateX(-Math.PI / 2);
    const at = disc.getAttribute("position");
    const shades = new Float32Array(at.count * 3);
    const shade = new Color();
    for (let corner = 0; corner < at.count; corner += 1) {
      // The first and the last corner of a ring are one place, so the wobble goes by the angle.
      const angle = Math.atan2(at.getZ(corner), at.getX(corner));
      const wobble = 1 + Math.sin(angle * 3 + index) * 0.1 + Math.sin(angle * 5 - index) * 0.06;
      // A dark crust at the rim, and slow darker swirls in what glows.
      const out = Math.hypot(at.getX(corner), at.getZ(corner)) / (radius * 1.12);
      const swirl =
        Math.sin(at.getX(corner) * 4.3 + index) * Math.sin(at.getZ(corner) * 5.1 + out * 4);
      const crust = 1 - Math.min(1, Math.max(0, (out - 0.68) / 0.27));
      shade.set(color).multiplyScalar((0.62 + swirl * 0.42) * crust + 0.03);
      shade.toArray(shades, corner * 3);
      at.setXYZ(corner, at.getX(corner) * wobble, 0, at.getZ(corner) * wobble);
    }
    disc.setAttribute("color", new BufferAttribute(shades, 3));
    return disc.translate(x, 0.035 + index * 0.0004, z);
  });
  const material = new MeshBasicMaterial({ vertexColors: true });
  const object = new Mesh(discs.length > 0 ? mergeGeometries(discs) : undefined, material);
  object.name = "pools";
  return {
    covers: (x, z) => pools.some((pool) => Math.hypot(pool.x - x, pool.z - z) < pool.radius),
    object,
  };
}
