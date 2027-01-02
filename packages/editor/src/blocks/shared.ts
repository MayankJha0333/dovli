import { useEffect, type KeyboardEvent, type RefObject } from "react";

/** App-wide shortcuts that must still work while typing inside a block's own fields. */
const APP_SHORTCUTS = new Set(["k", "f", ",", "\\"]);

/**
 * Inputs inside a block (table cells, link fields) must keep their keys: without this, the editor
 * would treat Enter, Backspace, arrows or ⌘Z as editing the document around them.
 * App shortcuts (⌘K, ⌘F, ⌘, and ⌘\) are let through.
 */
export function stopEditorKeys(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && APP_SHORTCUTS.has(e.key.toLowerCase())) return;
  e.stopPropagation();
}

/** Run a function at most once per `ms`, using the latest arguments. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const run = (...a: A) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
  return run;
}

/**
 * For a block with its own pointer handling (dragging inside it): the editor around it must not
 * read a press there as "select this block" or a drag as "pick this block up and move it".
 * Marking the press as handled, before it reaches the editor, is how it's told to leave it.
 * Buttons inside still get their clicks, and text fields their cursor.
 */
export function useHoldFromEditor(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const press = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input")) return;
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
  }, [ref]);
}
