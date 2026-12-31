import { useUiState } from "@threenative/ui";
import { HEROES, isHeroId } from "../heroes.js";
import type { GameState } from "../state.js";
import dodge from "./art/dodge.webp";
import talisman from "./art/talisman.webp";
import archerAttack from "./art/archer-attack.webp";
import archerRide from "./art/archer-ride.webp";
import archerSkill from "./art/archer-skill.webp";
import immortalAttack from "./art/immortal-attack.webp";
import immortalFly from "./art/immortal-fly.webp";
import immortalSkill from "./art/immortal-skill.webp";
import musketeerAttack from "./art/musketeer-attack.webp";
import musketeerRide from "./art/musketeer-ride.webp";
import musketeerSkill from "./art/musketeer-skill.webp";
import shamanAttack from "./art/shaman-attack.webp";
import shamanRide from "./art/shaman-ride.webp";
import shamanSkill from "./art/shaman-skill.webp";
import swordsmanAttack from "./art/swordsman-attack.webp";
import swordsmanRide from "./art/swordsman-ride.webp";
import swordsmanSkill from "./art/swordsman-skill.webp";
import { Key, u } from "./kit.js";
import { Orb } from "./Orb.js";

const RIDES = {
  buffalo: swordsmanRide,
  deer: archerRide,
  elephant: musketeerRide,
  sming: shamanRide,
} as const;
const ICONS = {
  archer: { attack: archerAttack, skill: archerSkill },
  immortal: { attack: immortalAttack, skill: immortalSkill },
  musketeer: { attack: musketeerAttack, skill: musketeerSkill },
  shaman: { attack: shamanAttack, skill: shamanSkill },
  swordsman: { attack: swordsmanAttack, skill: swordsmanSkill },
} as const;

type NumberKey = {
  [K in keyof GameState]: GameState[K] extends number ? K : never;
}[keyof GameState];
const useNumber = (key: NumberKey): number =>
  useUiState<GameState, number>((state) => state[key]) ?? 0;

// Held outside the component: `Orb` rebuilds its shader when a colour is a new array.
const BLOOD = { deep: [0.62, 0.02, 0.05], lit: [1, 0.32, 0.2] } as const;
const SPIRIT = { deep: [0.05, 0.16, 0.72], lit: [0.35, 0.78, 1] } as const;

function Skill({
  act,
  art,
  cooldown = 0,
  glow = false,
  hint,
  label,
  poor = false,
  size = 72,
  span = 1,
}: {
  act: string;
  art: string;
  cooldown?: number;
  glow?: boolean;
  hint: string;
  label: string;
  poor?: boolean;
  size?: number;
  span?: number;
}) {
  const waiting = Math.min(1, cooldown / span) * 360;
  return (
    <div className={glow ? "skill-lit" : ""}>
      <Key act={act} h={size} hint={hint} label={label} w={size}>
        <img alt="" className={`h-full w-full ${poor ? "opacity-35 grayscale" : ""}`} src={art} />
        {cooldown > 0 && (
          <span
            className="absolute inset-0 grid place-items-center font-semibold tabular-nums text-shadow-hud"
            style={{
              background: `conic-gradient(transparent ${360 - waiting}deg, rgb(4 6 8 / 82%) 0)`,
              fontSize: u(26),
            }}
          >
            {cooldown.toFixed(1)}
          </span>
        )}
      </Key>
    </div>
  );
}

/** A vial: how full it is, is how many draughts are left. */
function Vial({
  act,
  colour,
  hint,
  label,
  left,
  most,
}: { act: string; colour: string; hint: string; label: string; left: number; most: number }) {
  return (
    <Key act={act} h={72} hint={hint} label={label} w={46}>
      <i
        className="absolute inset-x-0 bottom-0 transition-[height] duration-300"
        style={{
          background: `linear-gradient(90deg, rgb(0 0 0 / 45%), transparent 30% 60%, rgb(0 0 0 / 50%)), linear-gradient(0deg, #000, ${colour})`,
          borderTop: left > 0 ? "2px solid rgb(255 255 255 / 55%)" : "none",
          height: `${Math.min(1, left / most) * 86}%`,
        }}
      />
      <b
        className="absolute inset-0 grid place-items-center font-semibold text-shadow-hud"
        style={{ fontSize: u(26) }}
      >
        {left}
      </b>
    </Key>
  );
}

/** A drawn sign for the keys that are commands and not spells. */
function Sign({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      className="h-full w-full p-[24%] text-[#d8bd8a]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      viewBox="0 0 24 24"
    >
      <path d={d} />
    </svg>
  );
}
const BAG = "M8 7V5a4 4 0 0 1 8 0v2M5 8h14l1.500 12h-17zM9 12a3 3 0 0 0 6 0";
const HAND = "M4 14v5h16v-5M12 3v11M7.500 10 12 14.500 16.500 10";

/** Life and vials on the left, spirit and skills on the right, the climb along the bottom edge. */
export function AbilityBar() {
  const heroClass = useUiState<GameState, string>((state) => state.heroClass) ?? "";
  const slots = useUiState<GameState, GameState["inventorySlots"]>((state) => state.inventorySlots);
  const pending = useUiState<GameState, string>((state) => state.pendingLoot) ?? "";
  const health = useNumber("health");
  const maxHealth = useNumber("maxHealth");
  const mana = useNumber("mana");
  const maxMana = useNumber("maxMana");
  const manaFlask = useNumber("manaFlask");
  const cooldown = useNumber("abilityCooldown");
  const spell = useNumber("spellCooldown");
  const boosted = useNumber("modifierActive") === 1;
  const flying = useNumber("flying") === 1;
  const riding = useNumber("riding") === 1;
  const gathered = useNumber("blades");
  const level = useNumber("level");
  const xp = useNumber("xp");
  if (!isHeroId(heroClass)) return null;
  const hero = HEROES[heroClass];
  const potions = (slots ?? []).reduce(
    (sum, item) => sum + (item.itemId === "potion" ? item.quantity : 0),
    0,
  );
  const need = level * 60;
  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-0">
      {health > 0 && health < maxHealth * 0.3 && <i className="danger fixed inset-0" />}
      <i
        className="fixed inset-x-0 bottom-0 bg-linear-to-t from-[#04060a]/85 to-transparent"
        style={{ height: u(230) }}
      />
      <Orb {...BLOOD} full={maxHealth} id="life" label="ชีวิต" left={health} />
      <Orb {...SPIRIT} full={maxMana} id="spirit" label="มนตรา" left={mana} right />
      <div className="absolute flex items-end" style={{ bottom: u(54), gap: u(12), left: u(296) }}>
        <Vial
          act="flask1"
          colour="#d3202c"
          hint="1"
          label="น้ำมนต์ ฟื้นชีวิต 40"
          left={potions}
          most={6}
        />
        <Vial
          act="flask2"
          colour="#2b74ff"
          hint="2"
          label="น้ำทิพย์ ฟื้นมนตรา 50 เติมเมื่อปราบศัตรู"
          left={manaFlask}
          most={3}
        />
        <Key act="bag" h={46} hint="I" label="ย่ามและตัวละคร" w={46}>
          <Sign d={BAG} />
        </Key>
        {pending !== "" && (
          <Key act="loot" h={46} hint="L" label={`เก็บ ${pending}`} w={46}>
            <Sign d={HAND} />
          </Key>
        )}
      </div>
      <div className="absolute flex items-end" style={{ bottom: u(54), gap: u(12), right: u(296) }}>
        {hero.flies === true && (
          <Skill
            act="fly"
            art={immortalFly}
            glow={flying}
            hint="V"
            label={flying ? "ลงสู่พื้น" : "ขี่กระบี่เหินฟ้า ใช้มนตราต่อเนื่อง"}
            poor={!flying && mana < 10}
            size={56}
          />
        )}
        {hero.rides !== undefined && (
          <Skill
            act="fly"
            art={RIDES[hero.rides.steed]}
            glow={riding}
            hint="V"
            label={riding ? `ลงจากหลัง${hero.rides.label}` : `เรียก${hero.rides.label}มาขี่ วิ่งเร็วขึ้น`}
            size={56}
          />
        )}
        <Skill act="dodge" art={dodge} hint="Space" label="กลิ้งหลบ" size={56} />
        <Skill
          act="spell"
          art={talisman}
          cooldown={spell}
          hint="G"
          label="ยันต์ไฟ ใช้มนตรา 20"
          poor={mana < 20}
          span={4}
        />
        <Skill
          act="ability"
          art={ICONS[heroClass].skill}
          cooldown={cooldown}
          glow={boosted}
          hint={hero.gathers === undefined ? "ขวา / E" : "E"}
          label={`${hero.skill} ใช้มนตรา 20`}
          poor={mana < 20}
          span={3}
        />
        {hero.gathers !== undefined && (
          <Skill
            act="gather"
            art={ICONS[heroClass].attack}
            glow={gathered > 0}
            hint="ขวา"
            label={`สะสม${hero.weapon}ทีละเล่ม ครบ ${hero.gathers} แล้วพุ่งพร้อมกัน`}
          />
        )}
        <Skill
          act="attack"
          art={ICONS[heroClass].attack}
          hint="ซ้าย"
          label={`โจมตีด้วย${hero.weapon}`}
          size={84}
        />
      </div>
      <div
        className="absolute inset-x-0 text-center text-shadow-hud"
        style={{ bottom: u(14), fontSize: u(18) }}
      >
        <span className="text-text/70">เลเวล</span>{" "}
        <b className="font-semibold text-amber" style={{ fontSize: u(24) }}>
          {level}
        </b>
      </div>
      <div
        aria-label={`ค่าประสบการณ์ ${xp} จาก ${need}`}
        className="absolute inset-x-0 bottom-0 bg-white/10"
        role="img"
        style={{ height: u(5) }}
      >
        <i className="xp-fill block h-full" style={{ width: `${(xp / need) * 100}%` }} />
      </div>
    </footer>
  );
}
