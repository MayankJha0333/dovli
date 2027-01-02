import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";
import { optionOf, removeRow, setCell, titleColumn, type TableColumn, type TableData, type TableRow } from "@dovli/core";
import { Button, cn, Icon, MenuContent, MenuItem, MenuRoot, MenuTrigger, PopoverAnchor, PopoverContent, PopoverRoot } from "@dovli/ui";
import { stopEditorKeys } from "../shared";
import { Cell, Chip, type Update } from "./fields";

// A row as a card (board and gallery): its title, its other fields, and the panel that edits them.

const dateText = (v: string) => {
  const d = new Date(`${v}T00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/** One field on the face of a card. Nothing when it's empty. */
function Field({ col, value }: { col: TableColumn; value: unknown }) {
  if (col.type === "select") {
    const option = optionOf(col, value);
    return option ? <Chip option={option} /> : null;
  }
  if (col.type === "checkbox")
    return (
      <span className="flex items-center gap-1.5 text-ink-3">
        <span aria-hidden="true" className={cn("grid size-3.5 flex-none place-items-center rounded-xs", value ? "bg-accent text-accent-ink" : "shadow-[inset_0_0_0_1.5px_var(--d-line-strong)]")}>
          {!!value && <Icon name="check" size={10} />}
        </span>
        <span className="truncate">{col.name}</span>
        <span className="sr-only">{value ? ": ticked" : ": not ticked"}</span>
      </span>
    );
  if (value === "" || value === null || value === undefined) return null;
  if (col.type === "date")
    return (
      <span className="flex items-center gap-1.5 text-ink-2">
        <Icon name="clock" size={12} className="text-ink-4" />
        <span className="sr-only">{col.name}: </span>
        {dateText(String(value))}
      </span>
    );
  return (
    <span className="flex min-w-0 max-w-full gap-1.5">
      <span className="flex-none text-ink-4">{col.name}</span>
      <span className="truncate text-ink-2">{String(value)}</span>
    </span>
  );
}

/** Every field of one row, to read and change. */
function RowEditor({ table, row, update, onDelete }: { table: TableData; row: TableRow; update: Update; onDelete: () => void }) {
  const title = titleColumn(table);
  const columns = [...(title ? [title] : []), ...table.columns.filter((c) => c !== title)];
  return (
    <>
      <div className="flex flex-col gap-1">
        {columns.map((c) => (
          <div key={c.id} className="grid grid-cols-[5.5rem_1fr] items-center gap-2">
            <span className="truncate text-sm text-ink-3">{c.name}</span>
            <span className="min-w-0 overflow-hidden rounded-sm bg-well">
              <Cell col={c} value={row.cells[c.id]} editable update={update} label={c.name} onChange={(v) => update((t) => setCell(t, row.id, c.id, v))} className={c.type === "number" ? "text-left" : undefined} />
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="ghost" onClick={onDelete}>
          Delete card
        </Button>
      </div>
    </>
  );
}

export function RowCard({
  table,
  row,
  update,
  editable,
  open,
  onOpenChange,
  skip,
  menu,
  hint,
  grip,
  className,
  ...rest
}: {
  table: TableData;
  row: TableRow;
  update: Update;
  editable: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A column the card needn't repeat (a board's own). */
  skip?: string;
  /** More items for the card's menu. */
  menu?: ReactNode;
  /** Id of text saying which keys do more than open the card. */
  hint?: string;
  /** Show a handle that drags the card by touch (the rest of the card scrolls). */
  grip?: boolean;
} & HTMLAttributes<HTMLElement>) {
  const title = titleColumn(table);
  const name = (title ? (title.type === "select" ? optionOf(title, row.cells[title.id])?.name : String(row.cells[title.id] ?? "")) : "") || "Untitled";
  const fields = table.columns.filter((c) => c !== title && c.id !== skip);
  const opener = useRef<HTMLButtonElement>(null);
  const remove = () => {
    onOpenChange(false);
    update((t) => removeRow(t, row.id));
  };
  const panel = useRef<HTMLDivElement>(null);
  // A new card opens ready to be named.
  useEffect(() => {
    if (open) requestAnimationFrame(() => panel.current?.querySelector("input")?.focus());
  }, [open]);

  return (
    <article {...rest} data-row={row.id} className={cn("group/card relative flex min-w-0 flex-col gap-2 rounded-md bg-panel p-3 text-sm shadow-sm transition-shadow duration-150 hover:shadow-card", className)}>
      <PopoverRoot open={open} onOpenChange={onOpenChange}>
        <PopoverAnchor asChild>
          {editable ? (
            // Stretched over the card, so a press anywhere on it opens it.
            <button
              ref={opener}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-describedby={hint}
              onClick={() => onOpenChange(true)}
              className="min-w-0 pr-6 text-left text-base font-semibold leading-snug text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:shadow-[0_0_0_2px_var(--d-accent)]"
            >
              {name}
            </button>
          ) : (
            <span className="text-base font-semibold leading-snug [overflow-wrap:anywhere]">{name}</span>
          )}
        </PopoverAnchor>
        {editable && (
          <PopoverContent
            ref={panel}
            className="w-72 max-w-[calc(100vw-24px)]"
            onKeyDown={stopEditorKeys}
            aria-label={`Edit ${name}`}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              opener.current?.focus({ preventScroll: true });
            }}
          >
            <RowEditor table={table} row={row} update={update} onDelete={remove} />
          </PopoverContent>
        )}
      </PopoverRoot>
      {fields.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs empty:hidden">
          {fields.map((c) => (
            <Field key={c.id} col={c} value={row.cells[c.id]} />
          ))}
        </div>
      )}
      {editable && grip && (
        <span data-grip data-print="hide" aria-hidden="true" className="absolute bottom-1 right-1 z-10 hidden size-7 touch-none place-items-center text-ink-4 [@media(hover:none)]:grid">
          <Icon name="move" size={14} />
        </span>
      )}
      {editable && (
        <MenuRoot>
          <MenuTrigger asChild>
            <button
              type="button"
              data-print="hide"
              aria-label={`Actions for ${name}`}
              className="absolute right-1.5 top-1.5 z-10 grid size-6 place-items-center rounded-xs text-ink-3 opacity-0 hover:bg-hover hover:text-ink focus-visible:opacity-100 group-hover/card:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Icon name="more" size={14} />
            </button>
          </MenuTrigger>
          <MenuContent>
            <MenuItem icon="pencil" onSelect={() => setTimeout(() => onOpenChange(true), 0)}>
              Edit
            </MenuItem>
            {menu}
            <MenuItem icon="trash" danger onSelect={remove}>
              Delete card
            </MenuItem>
          </MenuContent>
        </MenuRoot>
      )}
    </article>
  );
}
