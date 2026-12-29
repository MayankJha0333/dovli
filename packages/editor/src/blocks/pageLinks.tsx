import { useEffect, useRef, useState } from "react";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { childrenOf, displayTitle, timeAgo, type Page } from "@dovli/core";
import { Button, Icon } from "@dovli/ui";
import { useBridge } from "../bridge";
import { usePageDark } from "../useIsDark";

/* ------------------------------------------------------------------ */
/* Sub-page card: a page inside this page, shown as a row you can open  */
/* ------------------------------------------------------------------ */

/** A whiteboard's own "what changed" mark, so its picture is only redrawn when the drawing changes. */
const boardPrint = (page: Page) => {
  const items: any[] = page.board?.elements?.length ? page.board.elements : (page.board?.skeleton ?? []);
  let v = items.length;
  for (const e of items) v += (e.version ?? 1) + (e.isDeleted ? 7 : 0);
  return v;
};

/** The drawing's own size, from its viewBox. */
const sizeOf = (svg: string) => {
  const box = /viewBox="[\d.-]+ [\d.-]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  return box ? { w: Number(box[1]), h: Number(box[2]) } : null;
};

const MAX_ZOOM = 8;
const viewButton = "grid h-7 min-w-7 place-items-center rounded-[7px] px-1.5 text-ink-2 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40";

/**
 * A whiteboard inside a page, the way an embedded board looks in other note apps: a picture of
 * the board that can be looked around. Drag to move, zoom with the buttons, pinch, or ⌘/Ctrl +
 * scroll (plain scrolling still scrolls the page). Nothing is edited here: "Open" goes into the
 * board for that.
 */
function BoardCard({ page }: { page: Page }) {
  const bridge = useBridge();
  // Drawn for the paper it sits on: a light page style stays light in a dark app.
  const dark = usePageDark();
  const ref = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  const [picture, setPicture] = useState<{ svg: string; state: "ok" | "empty" | "failed"; w: number; h: number } | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  // How the picture sits in the frame: `zoom` 1 is the whole board fitted in; x and y move it.
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [moving, setMoving] = useState(false);
  const print = boardPrint(page);
  const count = (page.board?.elements?.length ? page.board.elements : (page.board?.skeleton ?? [])).filter((e: any) => !e.isDeleted).length;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== "function") return setSeen(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && (setSeen(true), io.disconnect()), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!seen) return;
    if (!bridge.boardPicture) return setPicture({ svg: "", state: "failed", w: 0, h: 0 });
    if (!count) return setPicture({ svg: "", state: "empty", w: 0, h: 0 });
    let on = true;
    bridge
      .boardPicture(page, dark)
      .then((svg) => {
        const size = sizeOf(svg);
        if (on) setPicture(svg && size ? { svg, state: "ok", ...size } : { svg: "", state: svg ? "failed" : "empty", w: 0, h: 0 });
      })
      .catch(() => on && setPicture({ svg: "", state: "failed", w: 0, h: 0 }));
    return () => {
      on = false;
    };
    // The page object changes on every save; `print` says whether the drawing did.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, print, dark, page.id]);

  useEffect(() => {
    const el = pad.current;
    if (!el || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ok = picture?.state === "ok" && room.w > 0;
  const EDGE = 16;
  // The scale at which the whole board fits the frame. A very tall board would be a sliver that
  // way, so it starts at a readable size, from its top (the rest is a drag or a zoom-out away).
  const fit = ok ? Math.min((room.w - EDGE * 2) / picture.w, (room.h - EDGE * 2) / picture.h, 1.5) : 1;
  const start = ok ? Math.max(fit, Math.min((room.w - EDGE * 2) / picture.w, 0.5)) : 1;
  const home = () => {
    if (!ok) return { zoom: 1, x: 0, y: 0 };
    const zoom = start / fit;
    const tall = picture.h * start > room.h - EDGE * 2;
    return { zoom, x: (room.w - picture.w * start) / 2, y: tall ? EDGE : (room.h - picture.h * start) / 2 };
  };
  const whole = () => (ok ? { zoom: 1, x: (room.w - picture.w * fit) / 2, y: (room.h - picture.h * fit) / 2 } : { zoom: 1, x: 0, y: 0 });
  // Keep some of the board in the frame, however far it's dragged.
  const held = (v: { zoom: number; x: number; y: number }) => {
    if (!ok) return v;
    const w = picture.w * fit * v.zoom;
    const h = picture.h * fit * v.zoom;
    const keep = 48;
    return { zoom: v.zoom, x: Math.min(room.w - keep, Math.max(keep - w, v.x)), y: Math.min(room.h - keep, Math.max(keep - h, v.y)) };
  };

  // A new picture, or a new frame size, starts from the resting view.
  useEffect(() => {
    setView(home());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, picture?.w, picture?.h, room.w, room.h]);

  /** Zoom by `by`, keeping the point under (px, py) where it is. */
  const zoomAt = (by: number, px = room.w / 2, py = room.h / 2) =>
    setView((v) => {
      const zoom = Math.min(MAX_ZOOM / Math.max(fit, 0.01), Math.max(0.5, v.zoom * by));
      const k = zoom / v.zoom;
      return held({ zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k });
    });
  const zoomRef = useRef(zoomAt);
  zoomRef.current = zoomAt;

  // Pinch, or ⌘/Ctrl + scroll, zooms. Plain scrolling is left alone so the page still scrolls.
  useEffect(() => {
    const el = pad.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  // The editor around the card must not read a press here as "select this block" or a drag as
  // "pick this block up and move it": marking the press as handled, before it reaches the editor,
  // is how it's told to leave it. Buttons inside still get their clicks.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const press = (e: MouseEvent) => {
      e.preventDefault();
      (e.target as HTMLElement | null)?.closest("button")?.focus({ preventScroll: true });
    };
    const noDrag = (e: DragEvent) => e.preventDefault();
    el.addEventListener("mousedown", press);
    el.addEventListener("dragstart", noDrag);
    return () => {
      el.removeEventListener("mousedown", press);
      el.removeEventListener("dragstart", noDrag);
    };
  }, []);

  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const open = () => bridge.openPage(page.id);
  const title = displayTitle(page);
  const percent = Math.round(view.zoom * fit * 100);

  return (
    <div
      ref={ref}
      contentEditable={false}
      className="dovli-board-card group my-1 w-full overflow-hidden rounded-lg bg-panel text-left font-sans text-ink shadow-sm transition-shadow duration-200 hover:shadow-card"
    >
      <div className="dovli-board-card-view relative h-[clamp(220px,36vw,380px)] overflow-hidden">
        {ok && (
          <span
            className="dovli-board-card-picture pointer-events-none absolute left-0 top-0 block origin-top-left"
            aria-hidden="true"
            style={{ width: picture.w * fit, height: picture.h * fit, transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, transition: moving ? "none" : undefined }}
            // Our own drawing of the person's own board: Excalidraw writes text as SVG text, never as markup.
            dangerouslySetInnerHTML={{ __html: picture.svg }}
          />
        )}
        {/* One plain button over the picture takes the mouse: drag to move, double-click to open. */}
        <button
          ref={pad}
          type="button"
          aria-label={`Whiteboard “${title}”. Drag to move around, double-click to open`}
          className={`absolute inset-0 block h-full w-full touch-none focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--d-accent)] ${ok ? (moving ? "cursor-grabbing" : "cursor-grab") : "cursor-pointer"}`}
          onClick={() => !ok && open()}
          onDoubleClick={open}
          onPointerDown={(e) => {
            if (!ok || e.button !== 0) return;
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
            d.moved = true;
            d.x = e.clientX;
            d.y = e.clientY;
            setMoving(true);
            setView((v) => held({ zoom: v.zoom, x: v.x + dx, y: v.y + dy }));
          }}
          onPointerUp={() => {
            drag.current = null;
            setMoving(false);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setMoving(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") return open();
            const step = 40;
            const move: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
            if (e.key === "+" || e.key === "=") zoomAt(1.25);
            else if (e.key === "-") zoomAt(0.8);
            else if (e.key === "0") setView(whole());
            else if (move[e.key]) setView((v) => held({ zoom: v.zoom, x: v.x + move[e.key][0], y: v.y + move[e.key][1] }));
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {!ok && (
            <span className="grid h-full place-items-center text-sm text-ink-3">
              {!picture ? (
                <span className="dovli-board-card-wait h-2 w-24 rounded-full" aria-label="Drawing the preview" />
              ) : (
                <span className="flex flex-col items-center gap-1.5">
                  <Icon name="board" size={20} className="text-ink-4" />
                  {picture.state === "empty" ? "Empty whiteboard. Open it to start drawing." : "Open to see this whiteboard"}
                </span>
              )}
            </span>
          )}
        </button>
        {ok && (
          <span
            className="absolute bottom-2.5 right-2.5 flex h-8 items-center rounded-[10px] bg-panel px-0.5 text-sm opacity-0 shadow-sm transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
            role="group"
            aria-label="Zoom"
            data-print="hide"
          >
            <button type="button" aria-label="Zoom out" className={viewButton} onClick={() => zoomAt(0.8)}>
              <Icon name="minus" size={14} />
            </button>
            <button type="button" aria-label="Fit the whole board" title="Fit the whole board" className={`${viewButton} min-w-[46px] text-xs font-semibold tabular-nums`} onClick={() => setView(whole())}>
              {percent}%
            </button>
            <button type="button" aria-label="Zoom in" className={viewButton} onClick={() => zoomAt(1.25)}>
              <Icon name="plus" size={14} />
            </button>
          </span>
        )}
      </div>
      <div className="flex items-center gap-3 border-t border-line py-2 pl-2.5 pr-2">
        <span className="grid size-9 flex-none place-items-center rounded-sm bg-accent-soft font-serif text-lg text-accent">{page.mark}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
          <span className="truncate text-md font-semibold">{title}</span>
          <span className="text-xs text-ink-3">
            Whiteboard{count ? ` · ${count} shape${count > 1 ? "s" : ""}` : ""} · Edited {timeAgo(page.updatedAt)}
          </span>
        </span>
        <Button size="sm" onClick={open} iconEnd="arrowRight" data-print="hide">
          Open
        </Button>
      </div>
    </div>
  );
}

function SubpageCard({ pageId }: { pageId: string }) {
  const bridge = useBridge();
  const page = bridge.usePages((pages) => pages[pageId]);
  const childCount = bridge.usePages((pages) => (page ? childrenOf(pages, page.id).length : 0));
  const base =
    "my-0.5 flex w-full items-center gap-3 rounded-md py-2.5 pl-2.5 pr-3 text-left font-sans leading-tight text-ink transition-[box-shadow,transform] duration-150";
  if (!page || page.deletedAt) {
    return (
      <div className={`${base} cursor-default text-ink-3 shadow-[inset_0_0_0_1px_var(--d-line)]`} contentEditable={false}>
        <span className="grid size-9 flex-none place-items-center rounded-sm bg-well text-ink-3">×</span>
        <span className="text-md font-semibold">{page ? "This page is in the trash" : "This page was deleted"}</span>
      </div>
    );
  }
  if (page.kind === "board") return <BoardCard page={page} />;
  return (
    <button
      type="button"
      className={`${base} bg-panel shadow-sm hover:-translate-y-px hover:shadow-card`}
      contentEditable={false}
      onClick={() => bridge.openPage(page.id)}
    >
      <span className="grid size-9 flex-none place-items-center rounded-sm bg-accent-soft font-serif text-lg text-accent">{page.mark}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-md font-semibold">{displayTitle(page)}</span>
        <span className="text-xs text-ink-3">
          {childCount ? `${childCount} page${childCount > 1 ? "s" : ""} inside` : "Page"}
        </span>
      </span>
      <Icon name="chevron" size={14} className="text-ink-3" />
    </button>
  );
}

export const subpageBlock = createReactBlockSpec(
  { type: "subpage", propSchema: { pageId: { default: "" } }, content: "none" },
  {
    render: ({ block }) => <SubpageCard pageId={block.props.pageId} />,
    toExternalHTML: ({ block }) => <SubpageExport pageId={block.props.pageId} />,
  },
);

function SubpageExport({ pageId }: { pageId: string }) {
  const bridge = useBridge();
  const page = bridge.usePages((pages) => pages[pageId]);
  return (
    <p>
      <a href={`#p-${pageId}`}>{page ? displayTitle(page) : "Page"}</a>
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* [[Page link]]: a link to any page, written inside a sentence          */
/* ------------------------------------------------------------------ */

function PageLinkChip({ pageId, fallback }: { pageId: string; fallback: string }) {
  const bridge = useBridge();
  const page = bridge.usePages((pages) => pages[pageId]);
  const gone = !page || !!page.deletedAt;
  return (
    <button
      type="button"
      contentEditable={false}
      data-page-link={pageId}
      onClick={() => !gone && bridge.openPage(pageId)}
      className={
        gone
          ? "mx-px inline cursor-default rounded-xs px-1 text-ink-4 line-through decoration-1"
          : "mx-px inline cursor-pointer rounded-xs bg-accent-soft px-1 font-medium text-accent underline decoration-accent/30 underline-offset-[3px] hover:decoration-accent"
      }
    >
      <span aria-hidden="true" className="mr-0.5 font-serif text-[0.9em] opacity-80">
        {page?.mark ?? "¶"}
      </span>
      {page ? displayTitle(page) : fallback || "Missing page"}
    </button>
  );
}

export const pageLinkInline = createReactInlineContentSpec(
  {
    type: "pageLink",
    propSchema: { pageId: { default: "" }, title: { default: "" } },
    content: "none",
  },
  {
    render: ({ inlineContent }) => <PageLinkChip pageId={inlineContent.props.pageId} fallback={inlineContent.props.title} />,
    toExternalHTML: ({ inlineContent }) => <a href={`#p-${inlineContent.props.pageId}`}>{inlineContent.props.title || "Page"}</a>,
  },
);
