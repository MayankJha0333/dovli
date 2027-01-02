import { useState, type CSSProperties } from "react";
import { newOption, OPTION_COLORS, optionOf, removeOption, updateColumn, type CellValue, type SelectOption, type TableColumn, type TableData } from "@dovli/core";
import { cn, Icon, MenuCheckboxItem, MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger, PopoverContent, PopoverRoot, PopoverTrigger } from "@dovli/ui";
import { stopEditorKeys } from "../shared";

// One cell of a table, whatever view shows it: the field for each column type, and a choice's chip.

export type Update = (fn: (t: TableData) => TableData) => void;

const COLOR_INFO: Record<(typeof OPTION_COLORS)[number], { label: string; hex: string }> = {
  gray: { label: "Grey", hex: "#8f8e89" },
  blue: { label: "Blue", hex: "#2f6fdc" },
  green: { label: "Green", hex: "#4d8c5b" },
  yellow: { label: "Yellow", hex: "#c99a00" },
  orange: { label: "Orange", hex: "#d9730d" },
  red: { label: "Red", hex: "#e03e3e" },
  pink: { label: "Pink", hex: "#d1458f" },
  purple: { label: "Purple", hex: "#8b4fd1" },
  brown: { label: "Brown", hex: "#8a5a44" },
};

const hexOf = (color: string) => (COLOR_INFO[color as keyof typeof COLOR_INFO] ?? COLOR_INFO.gray).hex;

/** The name stays in the page's ink, on a light wash of the colour, so it reads in every theme. */
export function Chip({ option, className }: { option: SelectOption; className?: string }) {
  const hex = hexOf(option.color);
  return (
    <span
      className={cn("inline-flex h-[22px] max-w-full items-center gap-1.5 rounded-full px-2 text-xs font-medium text-ink", className)}
      style={{ background: `color-mix(in srgb, ${hex} 17%, transparent)` }}
    >
      <span aria-hidden="true" className="size-1.5 flex-none rounded-full" style={{ background: hex }} />
      <span className="truncate">{option.name || "Untitled"}</span>
    </span>
  );
}

/** A chip whose name can be typed over, at the head of a board's column. */
export function ChipInput({ option, onChange }: { option: SelectOption; onChange: (name: string) => void }) {
  const hex = hexOf(option.color);
  return (
    <span
      className="inline-flex h-[22px] min-w-0 items-center gap-1.5 rounded-full px-2 text-xs font-medium focus-within:shadow-[0_0_0_2px_var(--d-accent)]"
      style={{ background: `color-mix(in srgb, ${hex} 17%, transparent)` }}
    >
      <span aria-hidden="true" className="size-1.5 flex-none rounded-full" style={{ background: hex }} />
      <input
        aria-label="Choice name"
        value={option.name}
        size={1}
        placeholder="Untitled"
        onKeyDown={stopEditorKeys}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 border-0 bg-transparent p-0 text-xs font-medium text-ink outline-none [field-sizing:content] placeholder:text-ink-4"
        style={{ width: `${Math.max(3, option.name.length)}ch` }}
      />
    </span>
  );
}

/** Rename, recolour or delete one choice. */
export function OptionMenu({ col, option, update }: { col: TableColumn; option: SelectOption; update: Update }) {
  const recolour = (color: string) => update((t) => updateColumn(t, col.id, { options: t.columns.find((c) => c.id === col.id)?.options?.map((o) => (o.id === option.id ? { ...o, color } : o)) }));
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button type="button" className="grid size-6 flex-none place-items-center rounded-xs text-ink-3 hover:bg-hover hover:text-ink" aria-label={`Colour or delete ${option.name || "choice"}`}>
          <Icon name="more" size={14} />
        </button>
      </MenuTrigger>
      <MenuContent align="end">
        {OPTION_COLORS.map((color) => (
          <MenuCheckboxItem key={color} checked={option.color === color} onCheckedChange={() => recolour(color)}>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: COLOR_INFO[color].hex }} />
              {COLOR_INFO[color].label}
            </span>
          </MenuCheckboxItem>
        ))}
        <MenuSeparator />
        <MenuItem icon="trash" danger onSelect={() => update((t) => removeOption(t, col.id, option.id))}>
          Delete choice
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}

export const renameOption = (update: Update, colId: string, optionId: string, name: string) =>
  update((t) => updateColumn(t, colId, { options: t.columns.find((c) => c.id === colId)?.options?.map((o) => (o.id === optionId ? { ...o, name } : o)) }));

function SelectCell({ col, value, onChange, update, label, className }: { col: TableColumn; value: unknown; onChange: (v: CellValue) => void; update: Update; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const chosen = optionOf(col, value);
  const options = col.options ?? [];

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };
  const add = () => {
    const typed = name.trim();
    if (!typed) return;
    const option = options.find((o) => o.name.toLowerCase() === typed.toLowerCase()) ?? newOption(options, typed);
    update((t) => updateColumn(t, col.id, { options: options.includes(option) ? options : [...options, option] }));
    setName("");
    pick(option.id);
  };

  return (
    <PopoverRoot
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setEditing(false);
        setName("");
      }}
    >
      <PopoverTrigger asChild>
        <button type="button" className={cn("flex h-9 w-full min-w-0 items-center px-2.5 text-left hover:bg-hover", className)} aria-label={`${label}: ${chosen?.name || "no value"}`}>
          {chosen ? <Chip option={chosen} /> : <span className="text-sm text-ink-4">—</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-1.5" onKeyDown={stopEditorKeys} aria-label={label}>
        <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
          {options.map((o) =>
            editing ? (
              <div key={o.id} className="flex h-8 items-center gap-1 pl-1">
                <span aria-hidden="true" className="size-2 flex-none rounded-full" style={{ background: hexOf(o.color) }} />
                <input
                  aria-label="Choice name"
                  value={o.name}
                  onChange={(e) => renameOption(update, col.id, o.id, e.target.value)}
                  className="h-7 min-w-0 flex-1 rounded-xs border-0 bg-well px-2 text-sm text-ink outline-none focus:shadow-[0_0_0_2px_var(--d-accent)]"
                />
                <OptionMenu col={col} option={o} update={update} />
              </div>
            ) : (
              <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => pick(o.id)} className="flex h-8 items-center justify-between gap-2 rounded-sm px-2 text-left hover:bg-hover focus-visible:bg-hover">
                <Chip option={o} />
                {o.id === value && <Icon name="check" size={14} className="text-accent" />}
              </button>
            ),
          )}
          {!editing && chosen && (
            <button type="button" onClick={() => pick("")} className="flex h-8 items-center rounded-sm px-2 text-left text-sm text-ink-3 hover:bg-hover focus-visible:bg-hover">
              No value
            </button>
          )}
        </div>
        <div className="mt-1 flex items-center gap-1 border-t border-line pt-1.5">
          <input
            aria-label="New choice"
            placeholder="New choice…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
            className="h-8 min-w-0 flex-1 rounded-sm border-0 bg-well px-2.5 text-sm text-ink outline-none placeholder:text-ink-4 focus:shadow-[0_0_0_2px_var(--d-accent)]"
          />
          {options.length > 0 && (
            <button type="button" aria-pressed={editing} onClick={() => setEditing((v) => !v)} className="h-8 flex-none rounded-sm px-2 text-sm font-medium text-ink-3 hover:bg-hover hover:text-ink">
              {editing ? "Done" : "Edit"}
            </button>
          )}
        </div>
      </PopoverContent>
    </PopoverRoot>
  );
}

const cellInput =
  "h-9 w-full min-w-0 border-0 bg-transparent px-2.5 text-base text-ink outline-none focus:bg-accent-soft disabled:cursor-default";

export function Cell({
  col,
  value,
  onChange,
  update,
  editable,
  label,
  className,
  style,
}: {
  col: TableColumn;
  value: unknown;
  onChange: (v: CellValue) => void;
  update: Update;
  editable: boolean;
  label: string;
  className?: string;
  style?: CSSProperties;
}) {
  const { type } = col;
  if (type === "select") {
    if (editable) return <SelectCell col={col} value={value} onChange={onChange} update={update} label={label} className={className} />;
    const chosen = optionOf(col, value);
    return <span className={cn("flex h-9 items-center px-2.5", className)}>{chosen && <Chip option={chosen} />}</span>;
  }
  if (type === "checkbox")
    return (
      <span className={cn("flex h-9 items-center px-2.5", className)}>
        <input
          type="checkbox"
          aria-label={label}
          checked={!!value}
          disabled={!editable}
          onChange={(e) => onChange(e.target.checked)}
          className="size-4 accent-[var(--d-accent)]"
        />
      </span>
    );
  return (
    <input
      aria-label={label}
      type={type === "number" ? "text" : type === "date" ? "date" : "text"}
      inputMode={type === "number" ? "decimal" : undefined}
      value={value === null || value === undefined ? "" : String(value)}
      disabled={!editable}
      style={style}
      onKeyDown={stopEditorKeys}
      onChange={(e) => {
        const v = e.target.value;
        if (type === "number") {
          const cleaned = v.replace(/[^\d.,-]/g, "").replace(",", ".");
          onChange(cleaned === "" ? "" : cleaned);
        } else onChange(v);
      }}
      className={cn(cellInput, type === "number" && "text-right tabular-nums", className)}
    />
  );
}
