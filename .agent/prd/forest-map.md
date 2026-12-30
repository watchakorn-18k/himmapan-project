# Forest map: one winding valley (run-seeded)

Asked for: the hunting ground should be shaped like the area map the user supplied (one organic valley, jagged rim,
rock islands, thicket outside, black where unexplored), seen from a 45-degree ARPG camera. Direction only: no layout is copied.

- Plan: `src/level/forest-map.ts`. A spine of 7 nodes running east, 2-4 blind side valleys, noise on the rim, islands off a
  2 m way that is always open, a neck and gate, then the temple. The rim is traced into closed lines (marching squares).
- Raised by `src/render/dungeon.ts`: rock and moss sheets climbing from the rim; a plain upright sheet along it for collision.
- Plants: `src/render/forest.ts`. Nothing tall stands between the lens and the floor (`hides`).
- Camera: `src/render/camera.ts`. Turned 45 degrees, pitch 50, 30-degree lens; keys and stick are turned to match (`toGround`).
- Map: `src/ui/Hud.tsx`. Turned like the camera; M opens the whole one; places walked (`trodden`) lift the dark.
- Searches: no engine generator fits (`bakeRock`, terrain bakes are build-time); references: none for organic valleys;
  Azure Dreams `camera-relative-input` for up-is-away-from-the-lens. Texture: none in `threenative`; Poly Haven "Mossy Rock".
- Proof: `win`, `waypoint`, `inventory`, `checkpoint-smoke` playtests.

## Grounds and travel

- `src/level/areas.ts` lists the grounds. Camp gate -> ground 1 -> 2 -> 3, by gates walked to (`exits` in the plan), both ways.
- Waypoint (one a ground, shrine 0): to any ground whose waypoint was woken (`ways`), or the camp. Rebuilds the ground.
- Checkpoint: to any checkpoint touched in the same ground (`lit`), in place, nothing rebuilt.
- What was found in each ground is kept in `atlas` until "new hunt" is chosen at the camp's waypoint (`runs` + 1, new plans).
- None of them answers with a living beast within 7 m. The giant is optional: the way on is a nook beside the temple.
- Searches: no engine fit; Silent Hill `door-transition` for handing the arrival spot to the next area.
- Proof: `areas` and `waypoint` playtests.
