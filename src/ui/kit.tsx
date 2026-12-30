import type { ReactNode } from "react";
import { useUiIntent } from "@threenative/ui";

/** HUD pixels at 1080p. Everything scales together from `--u` in `style.css`. */
export const u = (pixels: number): string => `calc(${pixels} * var(--u))`;

/** A cut-cornered key. `act` is the input action it stands for; what is on it is the caller's. */
export function Key({
  act,
  children,
  h,
  hint,
  label,
  w,
}: {
  act: string;
  children?: ReactNode;
  h: number;
  hint: string;
  label: string;
  w: number;
}) {
  const send = useUiIntent();
  return (
    <button
      aria-label={label}
      className="group pointer-events-auto relative cursor-pointer text-text outline-none"
      data-tn-interactive
      onClick={(event) => {
        event.currentTarget.blur();
        send("act", act);
      }}
      style={{ height: u(h), width: u(w) }}
      type="button"
    >
      <span className="cut absolute inset-0 bg-linear-to-br from-[#d9b97e] via-[#5a4628] to-[#8a6b3b] group-hover:from-[#fff0c9] group-hover:to-[#e8c27c] group-focus-visible:from-white group-focus-visible:to-white" />
      <span className="cut absolute inset-[1.500px] overflow-hidden bg-[#0a0c0f]">{children}</span>
      <kbd
        className="absolute inset-x-0 top-full text-center font-medium text-text/75 text-shadow-hud"
        style={{ fontSize: u(17), marginTop: u(3) }}
      >
        {hint}
      </kbd>
      <span
        className="pointer-events-none absolute bottom-full left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap bg-[#07090b]/95 group-hover:block group-focus-visible:block"
        style={{ fontSize: u(19), marginBottom: u(12), padding: `${u(8)} ${u(14)}` }}
      >
        {label}
      </span>
    </button>
  );
}
