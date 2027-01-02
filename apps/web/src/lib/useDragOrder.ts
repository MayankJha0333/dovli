import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

/**
 * Drag to reorder, for mouse, pen and (with `touch-action: none` on what is held) touch. Items are
 * the container's elements marked `data-order-item`; the dragged one moves as the pointer crosses
 * a neighbour's middle. A press that does not move stays an ordinary click.
 */
export function useDragOrder(container: RefObject<HTMLElement | null>, axis: "x" | "y", move: (from: number, to: number) => void) {
  const [dragging, setDragging] = useState<number | null>(null);
  const stop = useRef<() => void>(() => {});
  const latest = useRef(move);
  latest.current = move;
  useEffect(() => () => stop.current(), []);

  const start = (index: number) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    stop.current();
    const origin = axis === "x" ? e.clientX : e.clientY;
    let at = index;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const p = axis === "x" ? ev.clientX : ev.clientY;
      if (!moved && Math.abs(p - origin) < 5) return;
      moved = true;
      setDragging(at);
      const items = [...(container.current?.querySelectorAll<HTMLElement>("[data-order-item]") ?? [])];
      const middles = items.map((el) => {
        const r = el.getBoundingClientRect();
        return axis === "x" ? r.left + r.width / 2 : r.top + r.height / 2;
      });
      let to = at;
      while (to > 0 && p < middles[to - 1]) to--;
      while (to < middles.length - 1 && p > middles[to + 1]) to++;
      if (to !== at) {
        latest.current(at, to);
        at = to;
        setDragging(at);
      }
    };
    const end = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDragging(null);
      if (!moved) return;
      // The release that ends a drag is not a click on whatever is under it.
      const swallow = (ev: MouseEvent) => ev.stopPropagation();
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    stop.current = end;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return { dragging, start };
}
