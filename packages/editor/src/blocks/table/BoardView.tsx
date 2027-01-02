import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { addRow, addStatusColumn, boardGroups, groupColumn, newOption, setCell, titleColumn, updateColumn, type BoardGroup, type SelectOption } from "@dovli/core";
import { Button, cn, Icon, MenuItem, MenuSeparator } from "@dovli/ui";
import { useHoldFromEditor } from "../shared";
import { RowCard } from "./card";
import { Chip, ChipInput, OptionMenu, renameOption } from "./fields";
import type { ViewProps } from "./views";

const NONE = "";
const nameOf = (o: SelectOption | null) => (o ? o.name || "Untitled" : "No value");

/** A card being dragged: how far it has moved, and the column it is over. */
interface Drag {
  row: string;
  dx: number;
  dy: number;
  over: string | null;
}

export function BoardView(props: ViewProps) {
  const { table, editable, update } = props;
  const ref = useRef<HTMLDivElement>(null);
  useHoldFromEditor(ref);
  const col = groupColumn(table);
  const hint = useId();
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState("");
  const press = useRef<{ row: string; from: string; id: number; x: number; y: number; moved: boolean } | null>(null);
  // The click that ends a drag must not open the card.
  const dragged = useRef(false);

  if (!col)
    return (
      <div ref={ref} className="flex flex-col items-center gap-3 rounded-md px-4 py-7 text-center shadow-[inset_0_0_0_1px_var(--d-line)]">
        <span className="max-w-sm text-sm text-ink-3">A board sorts cards into columns by a choice. This table has no choice column yet.</span>
        {editable && (
          <Button size="sm" icon="plus" onClick={() => update(addStatusColumn)}>
            Add a Status column
          </Button>
        )}
      </div>
    );

  const groups = boardGroups(table, col);
  const title = titleColumn(table);

  const move = (rowId: string, to: string) => {
    update((t) => setCell(t, rowId, col.id, to));
    const row = table.rows.find((r) => r.id === rowId);
    const target = groups.find((g) => (g.option?.id ?? NONE) === to);
    setSaid(`${(title && String(row?.cells[title.id] ?? "")) || "Card"} moved to ${nameOf(target?.option ?? null)}`);
    // The card is drawn again in its new column: keep the keyboard on it.
    requestAnimationFrame(() => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(rowId)}"] button[aria-haspopup]`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  };

  const columnAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-board-column]");
    return el && ref.current?.contains(el) ? el.dataset.boardColumn! : null;
  };

  const stop = () => {
    press.current = null;
    setDrag(null);
  };

  const dragProps = (row: string, from: string) =>
    !editable
      ? {}
      : {
          onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
            dragged.current = false;
            const target = e.target as HTMLElement;
            // Touch scrolls the board unless it starts on the grip.
            if (e.button !== 0 || (e.pointerType === "touch" && !target.closest("[data-grip]")) || target.closest("[aria-haspopup='menu']")) return;
            // A press in the card's open panel reaches here through React, though it's drawn elsewhere.
            if (!e.currentTarget.contains(target)) return;
            press.current = { row, from, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          },
          onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
            const p = press.current;
            if (!p || p.id !== e.pointerId || p.row !== row) return;
            const dx = e.clientX - p.x;
            const dy = e.clientY - p.y;
            if (!p.moved) {
              if (Math.abs(dx) + Math.abs(dy) < 6) return;
              p.moved = true;
              dragged.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
            }
            const scroller = ref.current!;
            const box = scroller.getBoundingClientRect();
            if (e.clientX > box.right - 40) scroller.scrollLeft += 12;
            else if (e.clientX < box.left + 40) scroller.scrollLeft -= 12;
            setDrag({ row, dx, dy, over: columnAt(e.clientX, e.clientY) });
          },
          onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
            const p = press.current;
            if (!p || p.id !== e.pointerId) return;
            const to = p.moved ? columnAt(e.clientX, e.clientY) : null;
            stop();
            if (to !== null && to !== p.from) move(p.row, to);
          },
          onPointerCancel: stop,
          onClickCapture: (e: React.MouseEvent) => {
            if (!dragged.current) return;
            dragged.current = false;
            e.stopPropagation();
            e.preventDefault();
          },
        };

  const add = (group: BoardGroup) => {
    const id = Math.random().toString(36).slice(2, 8);
    update((t) => addRow(t, id, { [col.id]: group.option?.id ?? NONE }));
    setOpen(id);
  };

  const addChoice = () => update((t) => updateColumn(t, col.id, { options: [...(col.options ?? []), newOption(col.options ?? [], "New choice")] }));

  return (
    <div ref={ref} className="flex select-none items-stretch gap-2 overflow-x-auto pb-1.5 [scrollbar-width:thin]">
      {groups.map((group, g) => {
        const key = group.option?.id ?? NONE;
        return (
          <section
            key={key}
            data-board-column={key}
            aria-label={`${nameOf(group.option)}, ${group.rows.length} ${group.rows.length === 1 ? "card" : "cards"}`}
            className={cn(
              "flex min-w-[156px] max-w-[280px] flex-1 basis-0 flex-col gap-2 rounded-lg bg-well p-1.5 transition-shadow duration-150 max-sm:min-w-[68vw]",
              drag && drag.over === key && "shadow-[inset_0_0_0_2px_var(--d-accent)]",
            )}
          >
            <header className="flex h-7 items-center gap-1.5 px-1">
              {group.option && editable ? (
                <ChipInput option={group.option} onChange={(name) => renameOption(update, col.id, group.option!.id, name)} />
              ) : group.option ? (
                <Chip option={group.option} />
              ) : (
                <span className="text-xs font-semibold text-ink-3">No value</span>
              )}
              <span className="text-xs tabular-nums text-ink-4">{group.rows.length}</span>
              {group.option && editable && (
                <span className="ml-auto flex" data-print="hide">
                  <OptionMenu col={col} option={group.option} update={update} />
                </span>
              )}
            </header>
            {group.rows.map((row) => {
              const moving = drag?.row === row.id;
              return (
                <RowCard
                  key={row.id}
                  table={table}
                  row={row}
                  update={update}
                  editable={editable}
                  skip={col.id}
                  grip={editable}
                  open={open === row.id}
                  onOpenChange={(o) => setOpen(o ? row.id : null)}
                  hint={editable ? hint : undefined}
                  className={cn(editable && "cursor-grab", moving && "pointer-events-none z-20 rotate-1 cursor-grabbing !shadow-pop")}
                  style={moving ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(1deg)` } : undefined}
                  {...dragProps(row.id, key)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && press.current) return stop();
                    if (!editable || !e.shiftKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
                    // Only from the card itself, not from a field in its open panel.
                    if (!(e.target as HTMLElement).matches("button[aria-haspopup='dialog']")) return;
                    const next = groups[g + (e.key === "ArrowRight" ? 1 : -1)];
                    e.preventDefault();
                    e.stopPropagation();
                    if (next) move(row.id, next.option?.id ?? NONE);
                  }}
                  menu={
                    <>
                      <MenuSeparator />
                      {groups
                        .filter((to) => to !== group)
                        .map((to) => (
                          <MenuItem key={to.option?.id ?? NONE} icon="arrowRight" onSelect={() => move(row.id, to.option?.id ?? NONE)}>
                            Move to {nameOf(to.option)}
                          </MenuItem>
                        ))}
                      <MenuSeparator />
                    </>
                  }
                />
              );
            })}
            {editable && (
              <button
                type="button"
                data-print="hide"
                onClick={() => add(group)}
                aria-label={`Add a card to ${nameOf(group.option)}`}
                className="flex h-8 items-center gap-2 rounded-md px-2 text-sm text-ink-3 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Icon name="plus" size={13} />
                Add card
              </button>
            )}
          </section>
        );
      })}
      {editable && (
        <button
          type="button"
          data-print="hide"
          onClick={addChoice}
          aria-label="Add a column to the board"
          title="Add a column"
          className="grid h-10 w-7 flex-none place-items-center rounded-md text-ink-3 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Icon name="plus" size={15} />
        </button>
      )}
      <span id={hint} className="sr-only">
        Shift and the left or right arrow moves this card to the next column.
      </span>
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}
