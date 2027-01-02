import { useEffect, useState } from "react";
import { cardGroup, displayTitle, SUBPAGE_FILLS, type Page, type SubpageFill, type SubpageLayout } from "@dovli/core";
import { cn, Icon, MenuChoice, MenuChoices, MenuContent, MenuLabel, MenuRoot, MenuTrigger } from "@dovli/ui";
import { CARD_FILLS, Backdrop, shownFill } from "./cardFills";
import { CARD_LAYOUTS, layoutsFor } from "./pageCards";

// The "…" menu on a sub-page card: its size and what it's filled with, for one card or several.

/** Asks the card of a block to open its menu (the block handle's menu and Alt+Enter do). */
export const OPEN_CARD_MENU = "dovli:card-menu";
export const openCardMenu = (blockId: string) => window.dispatchEvent(new CustomEvent(OPEN_CARD_MENU, { detail: blockId }));

export type CardChange = { layout?: SubpageLayout; fill?: SubpageFill };

/** The cards a change can reach: those picked in the editor, and those next to this one. */
export function cardTargets(editor: any, blockId: string): { picked: string[]; group: string[] } {
  const selected: any[] = editor.getSelection()?.blocks ?? [];
  const picked = selected.some((b) => b.id === blockId) ? selected.filter((b) => b.type === "subpage").map((b) => b.id) : [];
  return { picked: picked.length > 1 ? picked : [], group: cardGroup(editor.document, blockId) };
}

export function applyToCards(editor: any, ids: string[], change: CardChange) {
  editor.transact(() => {
    for (const id of ids) {
      const block = editor.getBlock(id);
      if (block?.type === "subpage") editor.updateBlock(id, { props: change });
    }
  });
}

/** How cards of one size sit on the page, drawn small: x, y, width, height on a 40 × 28 sheet. */
const SHAPES: Record<SubpageLayout, [number, number, number, number][]> = {
  row: [[0, 6, 40, 4], [0, 12, 40, 4], [0, 18, 40, 4]],
  card: [[0, 9, 40, 10]],
  small: [[0, 8, 8.5, 12], [10.5, 8, 8.5, 12], [21, 8, 8.5, 12], [31.5, 8, 8.5, 12]],
  square: [[0, 8, 12, 12], [14, 8, 12, 12], [28, 8, 12, 12]],
  regular: [[0, 6, 19, 16], [21, 6, 19, 16]],
  preview: [[0, 1, 40, 26]],
};

const Sheet = ({ layout }: { layout: SubpageLayout }) => (
  <svg viewBox="0 0 40 28" width="40" height="28" aria-hidden="true">
    {SHAPES[layout].map(([x, y, width, height], i) => (
      <rect key={i} x={x} y={y} width={width} height={height} rx={2} fill="currentColor" />
    ))}
  </svg>
);

const choice = "data-[state=checked]:text-accent";

export function CardMenu({ editor, blockId, page, layout, fill, filled, className }: { editor: any; blockId: string; page: Page; layout: SubpageLayout; fill: SubpageFill; filled: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [targets, setTargets] = useState<{ picked: string[]; group: string[] }>({ picked: [], group: [] });
  const [whole, setWhole] = useState(false);
  const show = (next: boolean) => {
    if (next) {
      setTargets(cardTargets(editor, blockId));
      setWhole(false);
    }
    setOpen(next);
  };

  useEffect(() => {
    const asked = (e: Event) => (e as CustomEvent).detail === blockId && show(true);
    window.addEventListener(OPEN_CARD_MENU, asked);
    return () => window.removeEventListener(OPEN_CARD_MENU, asked);
  });

  const ids = targets.picked.length ? targets.picked : whole ? targets.group : [blockId];
  const apply = (change: CardChange) => applyToCards(editor, ids, change);
  const shown = shownFill(fill, page);
  const fills = SUBPAGE_FILLS.filter((f) => f !== "cover" || page.cover || ids.length > 1);

  return (
    <MenuRoot open={open} onOpenChange={show}>
      <MenuTrigger asChild>
        <button
          type="button"
          data-print="hide"
          aria-label={`Card style for ${displayTitle(page)}`}
          className={cn(
            "absolute z-10 grid size-7 place-items-center rounded-sm bg-raised text-ink-2 opacity-0 shadow-sm hover:text-ink focus-visible:opacity-100 group-hover/sub:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100",
            className,
          )}
        >
          <Icon name="more" size={14} />
        </button>
      </MenuTrigger>
      <MenuContent className="w-[272px] max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto">
        {targets.picked.length > 0 && <MenuLabel>{targets.picked.length} cards selected</MenuLabel>}
        {!targets.picked.length && targets.group.length > 1 && (
          <>
            <MenuChoices aria-label="Change" className="grid grid-cols-2 gap-1 rounded-md bg-well p-1" value={whole ? "group" : "one"} onValueChange={(v) => setWhole(v === "group")}>
              {[
                ["one", "This card"],
                ["group", `All ${targets.group.length} together`],
              ].map(([value, label]) => (
                <MenuChoice key={value} value={value} className="grid h-7 place-items-center text-sm text-ink-2 data-[state=checked]:bg-raised data-[state=checked]:font-semibold data-[state=checked]:text-ink data-[state=checked]:shadow-sm">
                  {label}
                </MenuChoice>
              ))}
            </MenuChoices>
          </>
        )}
        <MenuLabel>Size</MenuLabel>
        <MenuChoices aria-label="Size" className="grid grid-cols-3 gap-1" value={layout} onValueChange={(v) => apply({ layout: v as SubpageLayout })}>
          {layoutsFor(page).map((id) => (
            <MenuChoice key={id} value={id} className={cn("flex flex-col items-center gap-1 pb-1 pt-1.5 text-ink-4", choice)}>
              <span className={cn("grid place-items-center rounded-xs p-1.5", id === layout && "shadow-[0_0_0_1.5px_var(--d-accent)]")}>
                <Sheet layout={id} />
              </span>
              <span className={cn("text-xs", id === layout ? "font-semibold text-ink" : "text-ink-2")}>{CARD_LAYOUTS[id].label}</span>
            </MenuChoice>
          ))}
        </MenuChoices>
        {filled && (
          <>
            <MenuLabel>Style</MenuLabel>
            <MenuChoices aria-label="Style" className="grid grid-cols-6 gap-1 px-1 pb-1" value={shown} onValueChange={(v) => apply({ fill: v as SubpageFill })}>
              {fills.map((id) => (
                <MenuChoice key={id} value={id} aria-label={CARD_FILLS[id].label} title={CARD_FILLS[id].label} className="group/fill grid place-items-center p-1">
                  <span
                    data-tone={id === "cover" && !page.cover ? undefined : CARD_FILLS[id].tone}
                    className={cn(
                      "dovli-swatch grid size-7 place-items-center overflow-hidden rounded-[7px] text-xs font-semibold",
                      id === shown ? "shadow-[0_0_0_2px_var(--d-raised),0_0_0_3.5px_var(--d-accent)]" : "shadow-[inset_0_0_0_1px_var(--d-line-strong)]",
                    )}
                  >
                    {id !== "default" && (id !== "cover" || page.cover) && <Backdrop fill={id} page={page} />}
                    {id === "cover" && <Icon name="image" size={13} />}
                    {id !== "cover" && <span aria-hidden="true">{id === "default" ? "" : "Aa"}</span>}
                  </span>
                </MenuChoice>
              ))}
            </MenuChoices>
          </>
        )}
      </MenuContent>
    </MenuRoot>
  );
}
