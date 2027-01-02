import { useEffect } from "react";
import { store } from "@/lib/store";
import { settings } from "@/lib/settings";
import { ui } from "@/lib/ui";
import { newPage } from "@/features/pages/actions";
import { desktop } from "@/lib/desktop";
import { modKey } from "@dovli/ui";
import { assistant } from "@/lib/assistant";

// A browser keeps ⌘T, ⌘W and ⌃Tab for its own tabs, so in one Dovli's tabs use Option or Alt. The
// desktop app has the usual keys (apps/desktop/renderer/keys.ts).
const alt = modKey() === "⌘" ? "⌥" : "Alt+";
const TAB_SHORTCUTS = desktop
  ? [
      { keys: "⌘T", label: "New tab" },
      { keys: "⌘W", label: "Close the tab" },
      { keys: "⌃ + Tab", label: "Next tab" },
      { keys: "⌃ + ⇧ + Tab", label: "Previous tab" },
    ]
  : [
      { keys: `${alt}T`, label: "New tab" },
      { keys: `${alt}W`, label: "Close the tab" },
      { keys: `${alt}]`, label: "Next tab" },
      { keys: `${alt}[`, label: "Previous tab" },
    ];

/** App-wide keyboard shortcuts. Page-level ones (find, style) live in the page view. */
export const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: "⌘K", label: "Search and run commands" },
  { keys: "⌘⌥N", label: "New page" },
  { keys: "⌘F", label: "Find and replace in the page" },
  { keys: "⌘J", label: "Open or close the assistant" },
  { keys: "⌘,", label: "Settings" },
  { keys: "⌘\\", label: "Show or hide the sidebar" },
  { keys: "⌘⇧I", label: "Open a page's Info panel" },
  { keys: "⌘⇧Y", label: "Open a page's Style panel" },
  { keys: "/", label: "Add a block (in a page)" },
  { keys: "[[", label: "Link to another page (in a page)" },
  { keys: "⌘ + click", label: "Open a #tag" },
  ...TAB_SHORTCUTS,
  { keys: "⌘ + click", label: "Open from the sidebar or a list in a new tab (or middle click)" },
  { keys: "← + →", label: "Move between tabs, with one focused" },
  { keys: "⇧← + ⇧→", label: "Reorder the focused tab" },
  { keys: "Delete", label: "Close the focused tab" },
];

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      // Tabs. By `code`, as Option changes the letter a key types. AltGr counts as Ctrl and Alt, so
      // it is never taken for these.
      if (e.altKey && !mod && !e.shiftKey && !e.defaultPrevented && !ui.get().presenting) {
        const run = { KeyT: () => store.openTab({ name: "home" }), KeyW: () => store.closeTab(), BracketRight: () => store.stepTab(1), BracketLeft: () => store.stepTab(-1) }[e.code];
        if (run) {
          e.preventDefault();
          run();
        }
        return;
      }
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "k" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        ui.set({ palette: !ui.get().palette });
      } else if (k === "j" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        assistant.toggle();
      } else if (k === "," && !e.shiftKey) {
        e.preventDefault();
        ui.set({ settings: "appearance" });
      } else if (e.key === "\\" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (window.matchMedia("(max-width: 860px)").matches) ui.set({ nav: !ui.get().nav });
        else settings.set({ sidebarHidden: !settings.get().sidebarHidden });
      } else if ((k === "n" || e.code === "KeyN") && e.altKey) {
        e.preventDefault();
        newPage("doc", store.get().route.name === "page" && e.shiftKey ? (store.get().route as any).id : null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
