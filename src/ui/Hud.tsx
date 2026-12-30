import { useUiIntent, useUiState } from "@threenative/ui";
import { GROUNDS, groundsOf } from "../level/areas.js";
import type { GameState, LogLine, Mark } from "../state.js";
import { CAMP_NAME, OUTLINE } from "../town/layout.js";
import { QUESTS, questsDone } from "../town/quests.js";
import { u } from "./kit.js";

const DOT: Readonly<Record<Mark["kind"], string>> = {
  boss: "#ff4b33",
  foe: "#ff6a55",
  gate: "#8fc4ff",
  npc: "#ffe08a",
  place: "#6fd8ff",
  loot: "#ffd77a",
};
const TONE: Readonly<Record<LogLine["kind"], string>> = {
  fight: "text-text/85",
  info: "text-[#9ccaff]",
  loot: "text-amber",
};
const useMarks = (): GameState["marks"] =>
  useUiState<GameState, GameState["marks"]>((state) => state.marks) ?? [];

const CAMP = `M${OUTLINE.map(([x, z]) => `${x} ${z}`).join("L")}Z`;

/** Metres of dark lifted round every place the hero has stood; three rings of it soften the edge. */
const SEEN = [
  ["#3d3d3d", 27],
  ["#8a8a8a", 24.5],
  ["#fff", 22],
] as const;

/** The middle and half height of a view that holds every place walked, on a map turned about the hero. */
function framed(trodden: GameState["trodden"], x: number, z: number): [number, number, number] {
  const [across, down] = [[0], [0]];
  for (let at = 0; at < trodden.length; at += 2) {
    const [dx, dz] = [(trodden[at] ?? x) - x, (trodden[at + 1] ?? z) - z];
    across.push((dx + dz) * Math.SQRT1_2);
    down.push((dz - dx) * Math.SQRT1_2);
  }
  const [left, right] = [Math.min(...across), Math.max(...across)];
  const [top, bottom] = [Math.min(...down), Math.max(...down)];
  // The screen is wider than it is tall; the orbs keep its bottom corners.
  const reach = Math.max(18, (bottom - top) / 2, (right - left) / 3) + 17;
  return [x + (left + right) / 2, z + (top + bottom) / 2, reach];
}

/**
 * The land from above, in metres, turned the way the camera is. The camp is known; the forest is
 * black until it is walked. `whole` is the big one that lies over the screen.
 */
function MiniMap({ whole = false }: { whole?: boolean }) {
  const marks = useMarks();
  const camp = useUiState<GameState, string>((state) => state.area) === "camp";
  const x = useUiState<GameState, number>((state) => state.playerX) ?? 0;
  const z = useUiState<GameState, number>((state) => state.playerZ) ?? 0;
  const outline = useUiState<GameState, string>((state) => state.mapOutline) ?? "";
  const trodden = useUiState<GameState, GameState["trodden"]>((state) => state.trodden) ?? [];
  const [midX, midZ, fit] = whole ? framed(trodden, x, z) : [x, z, 22];
  const reach = camp ? 13 : fit;
  const size = whole ? reach * 0.7 : reach;
  const id = whole ? "whole" : "corner";
  // A dot drawn with a round cap is a disc, so one path is every place at once.
  const steps = trodden.flatMap((at, index) =>
    index % 2 === 0 ? [`M${at} ${trodden[index + 1] ?? 0}h.01`] : [],
  );
  const land = { height: 400, width: 400, x: x - 200, y: z - 200 };
  return (
    <svg
      aria-label={whole ? "แผนที่ใหญ่" : "แผนที่"}
      className={`h-full w-full ${whole ? "" : "map-fade"}`}
      role="img"
      viewBox={`${midX - reach} ${midZ - reach} ${reach * 2} ${reach * 2}`}
    >
      <defs>
        {/* The thicket on the banks: leaves and stones, seen from far above. */}
        <pattern
          height="7"
          id={`thicket-${id}`}
          patternTransform="rotate(24) scale(0.55)"
          patternUnits="userSpaceOnUse"
          width="7"
        >
          <rect fill="#171b18" height="7" width="7" />
          <path
            d="M.4 1.2l1.5-.9 1 1.1-1.3 1.2zM4.1.6l1.6.3.2 1.5-1.7.4-.8-1zM2.2 3.4l1.7-.5.7 1.5-1.4 1-1.2-.7zM5.4 4.3l1.2.3-.1 1.4-1.5.3-.4-1.1zM.5 5.2l1.3-.3.6 1.2-1 .8-1.1-.6z"
            fill="#454b40"
          />
          <path
            d="M1.9 1.6l1.2-.2.4 1-1 .7zM5.7 2.4l1 .5-.3 1.1-1.1-.3zM3.4 5.4l1.1.2-.1 1.1-1.2-.1zM.2 3.3l1.1-.1.3.9-1 .5z"
            fill="#6d7163"
          />
        </pattern>
        <mask id={`seen-${id}`} maskUnits="userSpaceOnUse" {...land}>
          {SEEN.map(([shade, width]) => (
            <path
              d={steps.join("")}
              key={shade}
              stroke={shade}
              strokeLinecap="round"
              strokeWidth={width}
            />
          ))}
        </mask>
      </defs>
      <g transform={`rotate(-45 ${x} ${z})`}>
        {camp ? (
          <path
            d={CAMP}
            fill="#0a0f16"
            fillOpacity="0.72"
            stroke="#c9d6ee"
            strokeOpacity="0.8"
            strokeWidth="0.14"
          />
        ) : (
          <>
            {!whole && <rect fill="#000" fillOpacity={0.88} {...land} />}
            <g mask={`url(#seen-${id})`}>
              <path
                d={outline}
                fill="none"
                stroke={`url(#thicket-${id})`}
                strokeLinejoin="round"
                strokeWidth="11"
              />
              <path d={outline} fill="#10131f" fillRule="evenodd" />
              <path
                d={outline}
                fill="none"
                stroke="#b9b6d8"
                strokeLinejoin="round"
                strokeOpacity="0.85"
                strokeWidth={size / 95}
              />
              {marks.map((mark) =>
                mark.kind === "foe" || mark.kind === "boss" ? (
                  <circle
                    cx={mark.x}
                    cy={mark.z}
                    fill={DOT[mark.kind]}
                    key={mark.id}
                    r={(mark.kind === "boss" ? 0.046 : 0.026) * size}
                  />
                ) : null,
              )}
            </g>
          </>
        )}
        {marks.map((mark) => {
          if (mark.kind === "foe" || mark.kind === "boss") return null;
          const named = whole ? mark.kind !== "loot" : camp;
          const half = size / 24;
          return (
            // Upright again: the land is turned, its signs are not.
            <g key={mark.id} transform={`translate(${mark.x} ${mark.z}) rotate(45)`}>
              {mark.kind === "gate" || mark.kind === "place" ? (
                <path d={`M0 ${-half}L${half} 0 0 ${half} ${-half} 0z`} fill={DOT[mark.kind]} />
              ) : (
                <circle fill={DOT[mark.kind]} r={size * 0.026} />
              )}
              {named && (
                <text
                  className="map-name"
                  fill="#f1eee8"
                  fontSize={whole ? size * 0.06 : 1.15}
                  textAnchor="middle"
                  y={-half - 0.35}
                >
                  {mark.label}
                </text>
              )}
            </g>
          );
        })}
      </g>
      <circle cx={x} cy={z} fill="#fff" r={size * 0.032} />
      <circle
        cx={x}
        cy={z}
        fill="none"
        r={size * 0.065}
        stroke="#fff"
        strokeOpacity="0.45"
        strokeWidth={size / 130}
      />
    </svg>
  );
}

/** Names over heads, with a hairline of life under a foe. */
function Labels() {
  const near = useUiState<GameState, string>((state) => state.near) ?? "";
  const send = useUiIntent();
  return useMarks().map((mark) =>
    mark.kind === "npc" || mark.kind === "place"
      ? mark.shown && (
          <button
            className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-full cursor-pointer whitespace-nowrap text-center font-medium text-shadow-hud outline-none hover:brightness-125 focus-visible:underline ${mark.kind === "npc" ? "text-[#ffe08a]" : "text-[#a5e4ff]"}`}
            data-tn-interactive
            key={mark.id}
            onClick={(event) => {
              event.currentTarget.blur();
              send("act", `go:${mark.id}`);
            }}
            style={{ fontSize: u(20), left: `${mark.left * 100}%`, top: `${mark.top * 100}%` }}
            type="button"
          >
            {near === mark.id && (
              <kbd
                className="mr-2 bg-[#f0c57e] px-2 font-semibold text-[#17120a]"
                style={{ textShadow: "none" }}
              >
                F
              </kbd>
            )}
            {mark.label}
          </button>
        )
      : mark.shown &&
        mark.kind !== "boss" && (
          <div
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap text-center font-medium text-shadow-hud ${mark.kind === "loot" ? "text-amber" : mark.kind === "gate" ? "text-[#b9d8ff]" : "text-text"}`}
            key={mark.id}
            style={{ fontSize: u(19), left: `${mark.left * 100}%`, top: `${mark.top * 100}%` }}
          >
            {mark.label}
            {mark.kind === "foe" && (
              <div className="mx-auto bg-black/70" style={{ height: u(5), width: u(84) }}>
                <i
                  className="block h-full bg-[#e5323a] transition-[width] duration-200"
                  style={{ width: `${mark.life * 100}%` }}
                />
              </div>
            )}
          </div>
        ),
  );
}

/** The hunt at hand, and how far along it is. */
function Quest() {
  const bagOpen = useUiState<GameState, boolean>((state) => state.bagOpen);
  const vanara = useUiState<GameState, number>((state) => state.killsVanara) ?? 0;
  const kinnari = useUiState<GameState, number>((state) => state.killsKinnari) ?? 0;
  const yaksha = useUiState<GameState, number>((state) => state.killsYaksha) ?? 0;
  const kills = { kinnari, vanara, yaksha };
  const quest = QUESTS[questsDone(kills)];
  // The open bag lies over this corner.
  if (quest === undefined || bagOpen === true) return null;
  return (
    <section
      className="pointer-events-none absolute text-right text-shadow-hud"
      id="quest"
      style={{ fontSize: u(18), right: u(34), top: u(372) }}
    >
      <div className="font-medium text-amber">{quest.task}</div>
      <div className="text-text/70">
        {Math.min(kills[quest.beast], quest.need)} / {quest.need} · รางวัล {quest.reward} เบี้ย
      </div>
    </section>
  );
}

/** The giant's life runs across the top once it has seen the hero. */
function BossBar() {
  const boss = useMarks().find((mark) => mark.kind === "boss" && mark.shown);
  if (boss === undefined) return null;
  return (
    <div
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-center text-shadow-hud"
      style={{ top: u(34), width: u(720) }}
    >
      <div className="font-semibold" style={{ fontSize: u(32) }}>
        {boss.label}
      </div>
      <div className="boss-bar mt-1 bg-black/70" style={{ height: u(12) }}>
        <i
          className="block h-full bg-linear-to-r from-[#7d0f1a] to-[#ff3d38] transition-[width] duration-300"
          style={{ width: `${boss.life * 100}%` }}
        />
      </div>
    </div>
  );
}

/** What just happened: a few lines that thin out as they age, and no box around them. */
function Log() {
  const lines = useUiState<GameState, GameState["log"]>((state) => state.log) ?? [];
  return (
    <ol
      className="pointer-events-none absolute font-medium text-shadow-hud"
      style={{ bottom: u(330), fontSize: u(18), left: u(34) }}
    >
      {lines.slice(-5).map((line, index, shown) => (
        <li
          className={`log-line ${TONE[line.kind]}`}
          key={line.id}
          style={{ opacity: 1 - (shown.length - 1 - index) * 0.18 }}
        >
          {line.text}
        </li>
      ))}
    </ol>
  );
}

export function Hud() {
  const room = useUiState<GameState, number>((state) => state.room);
  const phase = useUiState<GameState, string>((state) => state.phase);
  const explored = useUiState<GameState, number>((state) => state.explored) ?? 0;
  const stage = useUiState<GameState, number>((state) => state.stage) ?? 1;
  const runs = useUiState<GameState, number>((state) => state.runs) ?? 0;
  const mapOpen = useUiState<GameState, boolean>((state) => state.mapOpen) ?? false;
  const enemies = useUiState<GameState, number>((state) => state.enemiesDefeated);
  const fps = useUiState<GameState, number>((state) => state.fps) ?? 0;
  // Nothing to draw until the game publishes its first snapshot, a few milliseconds in.
  if (room === undefined) return null;
  return (
    <>
      <Labels />
      <Log />
      {fps > 0 && (
        <div
          className="pointer-events-none absolute font-medium tabular-nums text-shadow-hud"
          id="fps"
          style={{ fontSize: u(20), left: u(34), top: u(24) }}
        >
          {fps} FPS
        </div>
      )}
      {phase === "playing" && <BossBar />}
      <div
        className="pointer-events-none absolute"
        style={{ height: u(290), right: u(14), top: u(6), width: u(290) }}
      >
        <MiniMap />
      </div>
      {mapOpen && room > 0 && (
        <div
          className="pointer-events-none absolute inset-0"
          id="whole-map"
          style={{ background: "rgb(0 0 0 / 94%)" }}
        >
          <MiniMap whole />
        </div>
      )}
      <section
        className="pointer-events-none absolute text-right text-shadow-hud"
        id="run-hud"
        style={{ fontSize: u(18), right: u(34), top: u(296) }}
      >
        <div className="font-semibold leading-tight" style={{ fontSize: u(30) }}>
          {room === 0 ? CAMP_NAME : groundsOf(runs)[stage - 1]?.places[room - 1]}
        </div>
        <div className="text-text/70">
          {room === 0
            ? "เขตปลอดภัย กด B ออกไปล่า"
            : `แดนที่ ${stage}/${GROUNDS} · สำรวจ ${explored}% · ปราบแล้ว ${enemies} · M แผนที่`}
        </div>
      </section>
      <Quest />
      {phase !== "playing" && (
        <div
          className={`banner pointer-events-none absolute inset-x-0 text-center font-semibold ${phase === "won" ? "banner-won text-amber" : "text-[#ff4b46]"}`}
          style={{ fontSize: u(76), padding: `${u(26)} 0`, top: u(330) }}
        >
          {phase === "won"
            ? stage < GROUNDS
              ? "ปราบเจ้าถิ่นสำเร็จ"
              : "พิชิตหิมพานต์ครบทุกแดน"
            : "เจ้าสิ้นชีพแล้ว"}
          <div className="font-normal text-text/80" style={{ fontSize: u(24) }}>
            {phase === "won"
              ? stage < GROUNDS
                ? "กด B กลับค่าย หรือเดินทางไปแผนที่ต่อไป"
                : "กด B กลับค่าย แล้วออกล่ารอบใหม่ได้"
              : `รอบนี้ไปถึงแดนที่ ${stage} · กด R กลับค่าย แล้วเริ่มในป่าผืนใหม่`}
          </div>
        </div>
      )}
    </>
  );
}
