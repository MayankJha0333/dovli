import { useRef, useState } from "react";
import { addRow, sortedRows } from "@dovli/core";
import { Icon } from "@dovli/ui";
import { useHoldFromEditor } from "../shared";
import { RowCard } from "./card";
import type { ViewProps } from "./views";

export function GalleryView({ table, editable, update }: ViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  useHoldFromEditor(ref);
  const [open, setOpen] = useState<string | null>(null);
  const add = () => {
    const id = Math.random().toString(36).slice(2, 8);
    update((t) => addRow(t, id));
    setOpen(id);
  };
  return (
    <div ref={ref} className="grid select-none grid-cols-[repeat(auto-fill,minmax(min(100%,176px),1fr))] gap-2.5 py-0.5">
      {sortedRows(table).map((row) => (
        <RowCard key={row.id} table={table} row={row} update={update} editable={editable} open={open === row.id} onOpenChange={(o) => setOpen(o ? row.id : null)} className="min-h-24" />
      ))}
      {editable && (
        <button
          type="button"
          data-print="hide"
          onClick={add}
          className="flex min-h-24 items-center justify-center gap-2 rounded-md text-sm text-ink-3 shadow-[inset_0_0_0_1px_var(--d-line)] hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--d-accent)]"
        >
          <Icon name="plus" size={14} />
          New card
        </button>
      )}
    </div>
  );
}
