// What comes down, or drifts, all over a ground: rain, snow, petals, embers.
import { createRandom, GPUParticles3D } from "@threenative/core";
import { createFireflies, createSnow } from "@threenative/core/vfx";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
} from "three";
import type { IArea } from "../level/areas.js";

/** How far apart the four clouds stand; wider than the camera sees. */
const TILE = 20;
const KINDS = {
  // Each: the effect, how high it hangs, and its scale across and down.
  embers: [createFireflies, 1.6, 9, 3],
  snow: [createSnow, 7, 7, 2.4],
} as const;
/** Rain falls this far and starts over; so do bubbles, the other way. Metres a second, downward. */
const FALL = 12;
const RUSH = { bubbles: -1.6, rain: 26 } as const;

export interface IWeather {
  /** Hand each to `ctx.add` itself: a cloud inside a group is never stepped. */
  readonly clouds: readonly Object3D[];
  readonly follow: (at: { readonly x: number; readonly z: number }, elapsed: number) => void;
}

/**
 * One tile of rain or of bubbles: slivers or lozenges turned to the camera. The engine's rain is made to be seen from the
 * side and smears from above. The lower half repeats the upper, so the whole sheet slides down
 * one half and starts over unseen: nothing is written per drop.
 */
function sheet({ amount, color, kind, size }: NonNullable<IArea["air"]>, seed: number): Mesh {
  const random = createRandom(seed);
  const corners: number[] = [];
  for (let drop = 0; drop < amount; drop += 1) {
    const [x, y, z] = [(random() - 0.5) * TILE, random() * FALL, (random() - 0.5) * TILE];
    const round = kind === "bubbles";
    const wide = round ? size * (0.5 + random()) : size;
    const long = round ? wide * 1.4 : 0.5 + random() * 0.5;
    for (const lift of [0, FALL])
      for (const way of round ? [1, -1] : [1])
        corners.push(
          ...[x - wide, y + lift, z + wide],
          ...[x + wide, y + lift, z - wide],
          ...[x, y + lift + long * way, z],
        );
  }
  const geometry = new BufferGeometry().setAttribute(
    "position",
    new BufferAttribute(new Float32Array(corners), 3),
  );
  const material = new MeshBasicMaterial({
    color,
    depthWrite: false,
    opacity: kind === "bubbles" ? 0.6 : 0.32,
    side: DoubleSide,
    transparent: true,
  });
  return new Mesh(geometry, material);
}

const RIPPLE = 5;
const SPREAD = 50;
/** Sunlight through waves: a net of bright lines that lies on the sea floor and drifts. */
function caustics(): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const side = 128;
  const random = createRandom(17);
  const cells = Array.from({ length: 22 }, () => [random(), random()] as const);
  const pixels = new Uint8Array(side * side * 4).fill(255);
  const apart = (a: number, b: number): number => {
    const gap = Math.abs(a - b);
    return Math.min(gap, 1 - gap);
  };
  for (let at = 0; at < side * side; at += 1) {
    const [across, down] = [(at % side) / side, Math.floor(at / side) / side];
    // Bent, so that the net is water and not tiles.
    const wave = (turn: number, shift: number): number => Math.sin(turn * Math.PI * 2 + shift);
    const u = across + wave(down * 2, 0) * 0.035 + wave(down * 5 + across, 1) * 0.012;
    const v = down + wave(across * 2, 2) * 0.035 + wave(across * 4 - down, 4) * 0.012;
    let [first, second] = [9, 9];
    for (const [x, y] of cells) {
      const away = Math.hypot(apart(u, x), apart(v, y));
      if (away < first) [first, second] = [away, first];
      else if (away < second) second = away;
    }
    const patch = 0.55 + 0.45 * wave(across + down, 0) * wave(across - down, 1.5);
    pixels.fill(255 * patch * Math.exp((first - second) * 26), at * 4, at * 4 + 3);
  }
  const map = new DataTexture(pixels, side, side);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.minFilter = map.magFilter = LinearFilter;
  map.repeat.setScalar(SPREAD / RIPPLE);
  map.needsUpdate = true;
  return new Mesh(
    new PlaneGeometry(SPREAD, SPREAD).rotateX(-Math.PI / 2).translate(0, 0.05, 0),
    new MeshBasicMaterial({
      blending: AdditiveBlending,
      color: 0x7fe8ff,
      depthWrite: false,
      map,
      opacity: 0.13,
      transparent: true,
    }),
  );
}

/**
 * Four clouds tile the ground round the hero. Each stands still and steps two tiles over once the
 * hero has left it behind, out of the picture: weather that rode along would slide with the walk.
 */
export function createWeather(air: NonNullable<IArea["air"]>): IWeather {
  const drift = (seed: number): readonly Object3D[] => {
    if (air.kind === "rain" || air.kind === "bubbles") return [sheet(air, seed)];
    const [create, height, across, down] = KINDS[air.kind];
    return create({ amount: air.amount, color: air.color, seed, size: air.size }).map((layer) => {
      const cloud = new GPUParticles3D(layer);
      cloud.scale.set(across, down, across);
      cloud.position.y = height;
      return cloud;
    });
  };
  const tiles = [0, 1, 2, 3].flatMap((index) =>
    drift(61 + index).map((cloud) => ({
      cloud,
      x: (index % 2) * TILE,
      z: Math.floor(index / 2) * TILE,
    })),
  );
  const net = air.kind === "bubbles" ? caustics() : undefined;
  const near = (offset: number, at: number): number =>
    offset + Math.round((at - offset) / (TILE * 2)) * TILE * 2;
  return {
    clouds: [...tiles.map(({ cloud }) => cloud), ...(net === undefined ? [] : [net])],
    follow: (at, elapsed) => {
      for (const { cloud, x, z } of tiles) {
        cloud.position.x = near(x, at.x);
        cloud.position.z = near(z, at.z);
        // From one half down to none, or back up again.
        if (air.kind === "rain" || air.kind === "bubbles") {
          const gone = (elapsed * RUSH[air.kind]) % FALL;
          cloud.position.y = gone < 0 ? -FALL - gone : -gone;
        }
      }
      if (net === undefined) return;
      net.position.set(at.x, 0, at.z);
      // The net stays on the world while its sheet rides along with the hero.
      net.material.map?.offset.set(
        at.x / RIPPLE + Math.sin(elapsed * 0.35) * 0.12,
        -at.z / RIPPLE + elapsed * 0.05,
      );
    },
  };
}
