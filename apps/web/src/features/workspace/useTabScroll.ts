import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { store, useStore } from "@/lib/store";

/** Remember how far down each tab was, and return there when it comes forward again. */
export function useTabScroll(main: RefObject<HTMLElement | null>, ready: boolean) {
  const active = useStore((s) => s.tabs.active);
  const places = useRef(new Map<string, { route: string; top: number }>());
  const shown = useRef(active);
  // The view's own scroller: the first one inside.
  const scroller = () => main.current?.querySelector<HTMLElement>(".overflow-y-auto");

  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const note = (e: Event) => {
      if (e.target !== scroller()) return;
      const s = store.get();
      places.current.set(s.tabs.active, { route: JSON.stringify(s.route), top: (e.target as HTMLElement).scrollTop });
    };
    el.addEventListener("scroll", note, true);
    return () => el.removeEventListener("scroll", note, true);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (shown.current === active) return;
    shown.current = active;
    const place = places.current.get(active);
    const top = place?.route === JSON.stringify(store.get().route) ? place.top : 0;
    // A page's blocks arrive a moment after the view, so keep trying until it is tall enough.
    let frame = 0;
    let tries = 60;
    const go = () => {
      const el = scroller();
      if (el) el.scrollTop = top;
      if (--tries > 0 && (!el || Math.abs(el.scrollTop - top) > 1)) frame = requestAnimationFrame(go);
    };
    const stop = () => cancelAnimationFrame(frame);
    go();
    window.addEventListener("wheel", stop, { once: true, passive: true });
    window.addEventListener("pointerdown", stop, { once: true });
    return () => {
      stop();
      window.removeEventListener("wheel", stop);
      window.removeEventListener("pointerdown", stop);
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
}
