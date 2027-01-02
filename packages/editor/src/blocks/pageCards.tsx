import type { ReactNode } from "react";
import { childrenOf, displayTitle, previewLines, SUBPAGE_LAYOUTS, timeAgo, type Page, type SubpageLayout } from "@dovli/core";
import { cn, Icon } from "@dovli/ui";
import { useBridge } from "../bridge";
import { CardBackdrop, useCover } from "./cardFills";

// The sizes a sub-page card comes in. A new one is added to CARD_LAYOUTS and to SUBPAGE_LAYOUTS.

interface CardProps {
  page: Page;
  open: () => void;
  /** The card is filled, so the large card leaves out its own cover strip. */
  filled?: boolean;
}

const base = "dovli-card-face w-full text-left font-sans leading-tight text-ink transition-[box-shadow,transform] duration-150";
const lifted = "bg-panel shadow-sm hover:-translate-y-px hover:shadow-card";

function useMeta(page: Page) {
  const bridge = useBridge();
  const inside = bridge.usePages((pages) => childrenOf(pages, page.id).length);
  return inside ? `${inside} page${inside > 1 ? "s" : ""} inside` : page.kind === "board" ? "Whiteboard" : "Page";
}

const firstLines = (page: Page, most: number) =>
  previewLines(page.blocks ?? [], 12)
    .filter((l) => l.text.trim())
    .slice(0, most);

const Mark = ({ page, className }: { page: Page; className: string }) => <span className={cn("grid flex-none place-items-center rounded-sm bg-accent-soft font-serif text-accent", className)}>{page.mark}</span>;

/** The everyday card: icon, title, and what's inside. */
function PlainCard({ page, open }: CardProps) {
  const meta = useMeta(page);
  return (
    <button type="button" className={cn(base, lifted, "my-0.5 flex items-center gap-3 rounded-md py-2.5 pl-2.5 pr-3 [@media(hover:none)]:pr-12")} onClick={open}>
      <CardBackdrop />
      <Mark page={page} className="size-9 text-lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-md font-semibold">{displayTitle(page)}</span>
        <span className="text-xs text-ink-3">{meta}</span>
      </span>
      <Icon name="chevron" size={14} className="text-ink-3" />
    </button>
  );
}

/** One line. Rows that follow each other join into a list (see editor.css). */
function RowCard({ page, open }: CardProps) {
  const meta = useMeta(page);
  return (
    <button type="button" className={cn(base, "dovli-card-row flex h-10 items-center gap-2.5 pl-2 pr-3 hover:bg-hover [@media(hover:none)]:pr-12")} onClick={open}>
      <CardBackdrop />
      <Mark page={page} className="size-6 text-sm" />
      <span className="min-w-0 flex-1 truncate text-base font-medium">{displayTitle(page)}</span>
      <span className="flex-none text-xs text-ink-3 max-sm:hidden [@media(hover:hover)]:group-focus-within/sub:opacity-0 [@media(hover:hover)]:group-hover/sub:opacity-0">{meta === "Page" ? timeAgo(page.updatedAt) : meta}</span>
      <Icon name="chevron" size={13} className="flex-none text-ink-3" />
    </button>
  );
}

const tile = cn(base, lifted, "flex flex-col items-start justify-between gap-2 overflow-hidden rounded-lg");
const tileTitle = "line-clamp-2 break-words font-semibold leading-snug tracking-[-0.01em]";

/** Several to a row: the icon above the title. */
function SmallCard({ page, open }: CardProps) {
  return (
    <button type="button" className={cn(tile, "h-28 p-3")} onClick={open}>
      <CardBackdrop />
      <Mark page={page} className="size-8 text-md" />
      <span className={cn(tileTitle, "text-sm")}>{displayTitle(page)}</span>
    </button>
  );
}

function SquareCard({ page, open }: CardProps) {
  const meta = useMeta(page);
  return (
    <button type="button" className={cn(tile, "aspect-square p-3.5")} onClick={open}>
      <CardBackdrop />
      <Mark page={page} className="size-10 text-xl" />
      <span className="flex w-full min-w-0 flex-col gap-1">
        <span className={cn(tileTitle, "text-md")}>{displayTitle(page)}</span>
        <span className="truncate text-xs text-ink-3">{meta}</span>
      </span>
    </button>
  );
}

/** Two to a row, with the first lines of the page. */
function RegularCard({ page, open }: CardProps) {
  const meta = useMeta(page);
  const lines = firstLines(page, 2);
  return (
    <button type="button" className={cn(tile, "h-48 p-4")} onClick={open}>
      <CardBackdrop />
      <Mark page={page} className="size-10 text-xl" />
      <span className="flex w-full min-w-0 flex-col gap-1.5">
        <span className={cn(tileTitle, "text-lg")}>{displayTitle(page)}</span>
        {lines.length > 0 && (
          <span className="flex flex-col text-sm leading-snug text-ink-2">
            {lines.map((l, i) => (
              <span key={i} className="truncate">
                {l.text}
              </span>
            ))}
          </span>
        )}
        <span className="truncate text-xs text-ink-3">{meta}</span>
      </span>
    </button>
  );
}

/** A large card: the cover and the first lines of the page. */
function PreviewCard({ page, open, filled }: CardProps) {
  const meta = useMeta(page);
  const cover = useCover(page.cover);
  const lines = firstLines(page, 4);
  return (
    <button type="button" className={cn(base, lifted, "my-1 block overflow-hidden rounded-lg", filled && "dovli-card-large")} onClick={open}>
      <CardBackdrop />
      {!filled && (cover.css || cover.src) && (
        <span aria-hidden="true" className="block h-28 w-full max-sm:h-24" style={{ background: cover.css }}>
          {cover.src && <img src={cover.src} alt="" className="size-full object-cover" />}
        </span>
      )}
      <span className="flex flex-col gap-3 p-4">
        <span className="flex items-center gap-3">
          <Mark page={page} className="size-9 text-lg" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-lg font-semibold tracking-[-0.01em]">{displayTitle(page)}</span>
            <span className="truncate text-xs text-ink-3">
              {meta} · Edited {timeAgo(page.updatedAt)}
            </span>
          </span>
          <Icon name="arrowRight" size={15} className="flex-none text-ink-3" />
        </span>
        <span className="flex flex-col gap-1.5 border-t border-line pt-3 text-sm leading-snug text-ink-2">
          {lines.length ? (
            lines.map((l, i) => (
              <span key={i} className={cn("flex min-w-0 items-center gap-2", l.kind.startsWith("h") && "font-semibold text-ink")}>
                {l.kind === "todo" && <span aria-hidden="true" className="size-3 flex-none rounded-xs shadow-[inset_0_0_0_1.5px_var(--d-line-strong)]" />}
                {l.kind === "li" && <span aria-hidden="true" className="size-1 flex-none rounded-full bg-[var(--d-ink-3)]" />}
                <span className="truncate">{l.text}</span>
              </span>
            ))
          ) : (
            <span className="text-ink-4">Nothing written yet</span>
          )}
        </span>
      </span>
    </button>
  );
}

/** `tile` cards sit side by side when they follow each other (see editor.css). */
export const CARD_LAYOUTS: Record<SubpageLayout, { label: string; Card: (p: CardProps) => ReactNode; tile?: boolean; docsOnly?: boolean }> = {
  row: { label: "Row", Card: RowCard },
  card: { label: "Card", Card: PlainCard },
  small: { label: "Small", Card: SmallCard, tile: true },
  square: { label: "Square", Card: SquareCard, tile: true },
  regular: { label: "Regular", Card: RegularCard, tile: true },
  preview: { label: "Large", Card: PreviewCard, docsOnly: true },
};

/** The layouts a page's card can take. A whiteboard's own card already is its preview. */
export const layoutsFor = (page: Page | undefined) => SUBPAGE_LAYOUTS.filter((id) => !(CARD_LAYOUTS[id].docsOnly && page?.kind === "board"));
