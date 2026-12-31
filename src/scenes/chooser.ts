import type { SceneFrame } from "@threenative/core";
import type { IPhysicsContext } from "@threenative/physics";
import { type PerspectiveCamera, PointLight, Vector3 } from "three";
import { Fighter, type GameCtx, type IMannequin } from "../entities/Fighter.js";
import { HEROES, HERO_IDS, type HeroId } from "../heroes.js";
import { dress } from "../render/costumes.js";
import type { GameState } from "../state.js";

const STILL = new Vector3();

/** A class standing on show: the same rig and costume the player gets, with no body and no input. */
class HeroFigure extends Fighter {
  constructor(ctx: GameCtx, model: IMannequin, id: HeroId, at: Vector3) {
    const { attack, idle } = HEROES[id].clips;
    super(
      ctx,
      model,
      { attack: attack[0]?.clip ?? idle, idle, walk: idle },
      { facing: 0, halfExtent: 0 },
    );
    this.mesh.position.copy(at);
    dress(this, id);
  }

  /** The shape `Player.debug` reports from, so the observed "player" exists before a class is picked. */
  debug(): Record<string, unknown> {
    return { action: this.action, position: this.mesh.position.toArray() };
  }

  dispose(): void {
    this.mesh.removeFromParent();
  }

  update(dt: number): void {
    this.animateRig(dt, undefined, STILL);
  }
}

/** The heroes in a row in the first ruin, until a card or a number key picks one. */
export function openChooser(
  ctx: GameCtx,
  models: Readonly<Record<HeroId, IMannequin>>,
  camera: PerspectiveCamera,
  choose: (id: HeroId, afresh: boolean) => void,
): SceneFrame<GameState, IPhysicsContext> {
  const figures = HERO_IDS.map(
    (id, index) =>
      new HeroFigure(
        ctx,
        models[id],
        id,
        new Vector3(-6 + (index - (HERO_IDS.length - 1) / 2) * 1.6, 0.01, -0.2),
      ),
  );
  if (figures[0] !== undefined) ctx.entities.add("player", figures[0]);
  camera.fov = 60;
  camera.updateProjectionMatrix();
  camera.position.set(-6, 1.7, 5);
  camera.lookAt(-6, 0.75, -0.2);
  const lamp = new PointLight(0xffd9a8, 26, 12, 2);
  lamp.position.set(-6, 3, 3.6);
  ctx.add(lamp);
  let chosen = false;
  return (frame, dt) => {
    for (const figure of figures) figure.update(dt);
    if (chosen) return;
    const request = frame.state.getState().heroRequest;
    const afresh = request.startsWith("new:");
    const asked = afresh ? request.slice(4) : request;
    const id = HERO_IDS.find(
      (candidate, index) => candidate === asked || frame.input.justPressed(`hero${index + 1}`),
    );
    if (id === undefined) return;
    chosen = true;
    choose(id, afresh);
  };
}
