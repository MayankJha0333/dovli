// Where a dragged block lands. ProseMirror picks "before" or "after" a block from the letter under
// the pointer, so on a short line ("Alpha") pointing to the right of the word means "after" even
// on the top half. People expect top half = above, bottom half = below. While a block is being
// dragged, this points the editor's position lookup at the start of the block (top half) or its
// end (bottom half). The drop line and the drop itself both use that lookup, so they agree.
// Cards that sit side by side split left and right instead: left half = before, right = after.

import type { DovliEditor } from "./schema";

type Coords = { left: number; top: number };

/** The block under a point, looked up across the page's width and at the point's own height. */
function blockAt(view: any, x: number, y: number): HTMLElement | undefined {
  const root: HTMLElement = view.dom;
  const box = root.getBoundingClientRect();
  const hits = document.elementsFromPoint(Math.min(box.right - 1, Math.max(box.left + 1, x)), y);
  return hits.map((el) => el.closest(".bn-block-outer")).find((el): el is HTMLElement => !!el && root.contains(el));
}

/** A drop onto a card that shares its line with others: which side of it, and where that is. */
function besideCard(view: any, coords: Coords) {
  const block = blockAt(view, coords.left, coords.top);
  if (!block?.querySelector(':scope > .bn-block > * > .bn-block-content[data-content-type="subpage"]') || block.offsetWidth > block.parentElement!.offsetWidth - 2) return null;
  let pos = -1;
  let size = 0;
  view.state.doc.descendants((node: any, at: number) => {
    if (pos >= 0 || node.attrs.id !== block.dataset.id) return pos < 0;
    pos = at;
    size = node.nodeSize;
    return false;
  });
  if (pos < 0) return null;
  const r = block.getBoundingClientRect();
  const next = block.nextElementSibling as HTMLElement | null;
  return { before: coords.left < r.left + r.width / 2, pos, after: pos + size, nextBeside: !!next && next.offsetTop === block.offsetTop };
}

/** The drop line for a side-by-side card stands upright, on the side the block will land. */
export function cardDropCursor(view: any, event: { clientX: number; clientY: number }) {
  const at = besideCard(view, { left: event.clientX, top: event.clientY });
  if (!at) return null;
  if (at.before) return { pos: at.pos, orientation: "block-vertical-left" as const };
  // The line belongs to the next card where there is one, so it sits in the gap either way.
  return at.nextBeside ? { pos: at.after, orientation: "block-vertical-left" as const } : { pos: at.pos, orientation: "block-vertical-right" as const };
}

export function fixBlockDropPosition(editor: DovliEditor): () => void {
  let view: any;
  try {
    view = editor.prosemirrorView;
  } catch {
    return () => {};
  }
  if (!view || view.__dovliDropFix) return () => {};
  const original = view.posAtCoords.bind(view);
  view.__dovliDropFix = true;
  view.posAtCoords = (coords: Coords) => {
    if (!view.dragging) return original(coords);
    const card = besideCard(view, coords);
    if (card) return { pos: card.before ? card.pos : card.after, inside: -1 };
    // The innermost block under the pointer's height, searched across the middle of the page.
    const box = (view.dom as HTMLElement).getBoundingClientRect();
    const block = blockAt(view, box.left + box.width / 2, coords.top);
    const text = block?.querySelector<HTMLElement>(":scope > .bn-block > .bn-block-content .bn-inline-content");
    if (!block || !text) return original(coords);
    const r = block.getBoundingClientRect();
    const t = text.getBoundingClientRect();
    const upper = coords.top < r.top + r.height / 2;
    return original(upper ? { left: t.left + 1, top: t.top + 2 } : { left: t.right - 1, top: t.bottom - 2 });
  };
  return () => {
    view.posAtCoords = original;
    delete view.__dovliDropFix;
  };
}
