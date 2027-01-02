// The workspace's tabs: what each one shows and which is in front. Plain data in, plain data out;
// the store (lib/store.ts) is the only thing that holds and changes the live one, and the screen on
// show (`route`) is always the active tab's.

import { displayTitle, type Page, type Route } from "@dovli/core";
import type { IconName } from "@dovli/ui";
import { moveItem } from "./order";

export interface Tab {
  id: string;
  route: Route;
}

export interface Tabs {
  /** In the order shown. Never empty. */
  list: Tab[];
  active: string;
}

export const oneTab = (id: string, route: Route): Tabs => ({ list: [{ id, route }], active: id });

export const activeRoute = (t: Tabs): Route => (t.list.find((x) => x.id === t.active) ?? t.list[0]).route;

export const sameRoute = (a: Route, b: Route) =>
  a.name === b.name && (a.name !== "page" || a.id === (b as typeof a).id) && (a.name !== "tag" || a.tag === (b as typeof a).tag);

/** What to call a screen, and the sign beside it: a page's own mark, or an icon. */
export function routeLabel(route: Route, pages: Record<string, Page>): { title: string; mark?: string; icon?: IconName } {
  switch (route.name) {
    case "page": {
      const p = pages[route.id];
      return p ? { title: displayTitle(p), mark: p.mark } : { title: "Page", icon: "page" };
    }
    case "templates":
      return { title: "Templates", icon: "templates" };
    case "trash":
      return { title: "Trash", icon: "trash" };
    case "tag":
      return { title: `#${route.tag}`, icon: "hash" };
    default:
      return { title: "All pages", icon: "home" };
  }
}

/** The tab in front now shows `route`. */
export const navigateTab = (t: Tabs, route: Route): Tabs => ({ ...t, list: t.list.map((x) => (x.id === t.active ? { ...x, route } : x)) });

/** A new tab at the end, in front unless it is opened behind. */
export const addTab = (t: Tabs, id: string, route: Route, { background = false } = {}): Tabs => ({
  list: [...t.list, { id, route }],
  active: background ? t.active : id,
});

export const selectTab = (t: Tabs, id: string): Tabs => (t.list.some((x) => x.id === id) ? { ...t, active: id } : t);

/** The tab `by` places along from the active one, going round at the ends. */
export function stepTab(t: Tabs, by: 1 | -1): Tabs {
  const at = t.list.findIndex((x) => x.id === t.active);
  return { ...t, active: t.list[(at + by + t.list.length) % t.list.length].id };
}

/** Close a tab. The last one stays. Closing the one in front brings forward its right neighbour, else the left. */
export function closeTab(t: Tabs, id: string): Tabs {
  const at = t.list.findIndex((x) => x.id === id);
  if (at < 0 || t.list.length < 2) return t;
  const list = t.list.filter((x) => x.id !== id);
  return { list, active: t.active === id ? list[Math.min(at, list.length - 1)].id : t.active };
}

export function moveTab(t: Tabs, from: number, to: number): Tabs {
  return { ...t, list: moveItem(t.list, from, to) };
}

/**
 * Show what a browser history entry recorded (Back and Forward): in the tab it was seen in, or, if
 * that tab has been closed or the entry names none, in the one in front.
 */
export const showEntry = (t: Tabs, route: Route, tab?: string): Tabs => navigateTab(tab ? selectTab(t, tab) : t, route);

/**
 * Some screens no longer exist (a page went to the trash or was deleted). Tabs behind that showed
 * them close; the one in front moves to `fallback` instead. Returns `t` itself if nothing changed.
 */
export function dropTabs(t: Tabs, gone: (route: Route) => boolean, fallback: Route): Tabs {
  if (!t.list.some((x) => gone(x.route))) return t;
  const list = t.list.filter((x) => x.id === t.active || !gone(x.route));
  return { ...t, list: list.map((x) => (gone(x.route) ? { ...x, route: fallback } : x)) };
}

function isRoute(r: any): r is Route {
  if (r?.name === "page") return typeof r.id === "string";
  if (r?.name === "tag") return typeof r.tag === "string";
  return r?.name === "home" || r?.name === "templates" || r?.name === "trash";
}

/**
 * The tabs to start with. `saved` is what this device kept, `address` the screen the address bar
 * asks for (null when it names none) and `tab` the tab the browser's history entry belongs to.
 * With fewer than two usable saved tabs there is one tab, showing what the address says.
 */
export function restoreTabs(
  saved: unknown,
  { exists, address, tab, newId }: { exists: (pageId: string) => boolean; address: Route | null; tab?: string; newId: () => string },
): Tabs {
  const raw = saved as Partial<Tabs> | null;
  const list: Tab[] = [];
  for (const x of Array.isArray(raw?.list) ? raw.list : []) {
    if (typeof x?.id !== "string" || list.some((y) => y.id === x.id) || !isRoute(x.route)) continue;
    if (x.route.name !== "page" || exists(x.route.id)) list.push({ id: x.id, route: x.route });
  }
  if (list.length < 2) return oneTab(newId(), address ?? { name: "home" });
  const t: Tabs = { list, active: list.some((x) => x.id === raw!.active) ? raw!.active! : list[0].id };
  if (!address) return t;
  if (tab && list.some((x) => x.id === tab)) return showEntry(t, address, tab);
  if (sameRoute(activeRoute(t), address)) return t;
  const match = list.find((x) => sameRoute(x.route, address));
  return match ? selectTab(t, match.id) : navigateTab(t, address);
}
