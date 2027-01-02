// Swatches for the Format panel: the named colours, then any colour the person picks themselves,
// with the ones they picked lately.

import { useEffect, useRef, useState } from "react";
import { toHex } from "@dovli/core";
import { recentColors, rememberColor, TEXT_COLORS } from "@dovli/editor";
import { Icon, cn } from "@dovli/ui";
import { keepSelection } from "./kit";

type Option = { id: string; label: string; swatch: string };

export const HIGHLIGHT_COLORS: Option[] = TEXT_COLORS.map((c) =>
  c.id === "default" ? { id: c.id, label: "No highlight", swatch: "transparent" } : { ...c, swatch: `color-mix(in srgb, ${c.swatch} 38%, var(--d-panel))` },
);

function Swatch({ label, swatch, on, disabled, onClick }: { label: string; swatch: string; on: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      {...keepSelection}
      onClick={onClick}
      className={cn(
        "mx-auto grid size-9 place-items-center rounded-full transition-transform hover:scale-105 disabled:opacity-40",
        on ? "shadow-[0_0_0_2px_var(--d-panel),0_0_0_4px_var(--d-ink)]" : swatch === "transparent" && "shadow-[inset_0_0_0_1.5px_var(--d-line-strong)]",
      )}
      style={{ background: swatch }}
    >
      {on && <Icon name="check" size={14} className="text-[var(--d-panel)] mix-blend-difference" />}
    </button>
  );
}

/** The system's own colour picker, dressed as one more swatch. */
function Picker({ label, value, disabled, onPick }: { label: string; value: string; disabled: boolean; onPick: (hex: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  // The native "change" comes once, when a colour is settled on; React's onChange fires all the way there.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const done = () => pick.current(el.value);
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);
  useEffect(() => {
    if (ref.current && value) ref.current.value = value;
  }, [value]);
  return (
    <span className={cn("relative mx-auto grid size-9 place-items-center rounded-full transition-transform focus-within:ring-2 focus-within:ring-accent hover:scale-105", disabled && "opacity-40")} title={label}>
      <span aria-hidden="true" className="absolute inset-0 rounded-full bg-[conic-gradient(#e5484d,#f5a524,#e9d23b,#46a758,#3b82f6,#8b5cf6,#d6409f,#e5484d)]" />
      <span aria-hidden="true" className="relative grid size-6 place-items-center rounded-full bg-panel text-ink-2">
        <Icon name="plus" size={13} />
      </span>
      <input ref={ref} type="color" aria-label={label} disabled={disabled} defaultValue="#5b5bd6" className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default" />
    </span>
  );
}

/** How a picked colour comes out on light and on dark paper (as editor.css draws it). */
function Preview({ hex, kind }: { hex: string; kind: "text" | "highlight" }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-1.5 text-sm" aria-hidden="true">
      {(
        [
          ["Light page", "#fbfaf7", "#17171a", `oklch(from ${hex} min(l, 0.56) c h)`],
          ["Dark page", "#17181d", "#e9e9ee", `oklch(from ${hex} max(l, 0.74) c h)`],
        ] as const
      ).map(([name, paper, ink, colour]) => (
        <span key={name} className="flex h-9 items-center justify-center rounded-md shadow-[inset_0_0_0_1px_var(--d-line)]" style={{ background: paper, color: ink }}>
          <span className="rounded-xs px-1 font-medium" style={kind === "text" ? { color: colour } : { background: `color-mix(in srgb, ${hex} 30%, transparent)` }}>
            {name}
          </span>
        </span>
      ))}
    </div>
  );
}

export function ColorChoices({ label, options, value, disabled, onPick, preview }: { label: string; options: Option[]; value: string; disabled: boolean; onPick: (color: string) => void; preview: "text" | "highlight" }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(recentColors()), [value]);
  const custom = toHex(value);
  const pick = (hex: string) => {
    rememberColor(hex);
    setRecent(recentColors());
    onPick(hex);
  };
  // The colour on the text is listed even if it was picked on another device.
  const own = custom && !recent.includes(custom) ? [custom, ...recent].slice(0, 6) : recent;
  return (
    <>
      <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={label}>
        {options.map((c) => (
          <Swatch key={c.id} label={c.label} swatch={c.swatch} on={value === c.id} disabled={disabled} onClick={() => onPick(c.id)} />
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-7 gap-1 border-t border-line pt-2.5" role="group" aria-label={`Your own ${label.toLowerCase()}`}>
        <Picker label={`Pick a ${label.toLowerCase()}`} value={custom ?? ""} disabled={disabled} onPick={pick} />
        {own.map((hex) => (
          <Swatch key={hex} label={`Your colour ${hex}`} swatch={hex} on={custom === hex} disabled={disabled} onClick={() => pick(hex)} />
        ))}
      </div>
      {custom && <Preview hex={custom} kind={preview} />}
    </>
  );
}
