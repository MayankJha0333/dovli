import type { MouseEvent } from "react";
import type { Route } from "@dovli/core";
import { store } from "@/lib/store";

/**
 * The clicks of anything that opens a screen. A plain click opens it here (`open`), ⌘ or Ctrl
 * click and middle click open it in a new tab behind, and with Shift the new tab comes forward.
 */
export function linkProps(route: Route, open: () => void = () => store.navigate(route)) {
  const inNewTab = (e: MouseEvent) => store.openTab(route, { background: !e.shiftKey });
  return {
    onClick: (e: MouseEvent) => (e.metaKey || e.ctrlKey ? inNewTab(e) : open()),
    onAuxClick: (e: MouseEvent) => {
      if (e.button === 1) inNewTab(e);
    },
    // Stops the browser's own middle-button scrolling.
    onMouseDown: (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    },
  };
}
