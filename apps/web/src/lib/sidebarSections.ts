// What the sidebar's workspace side shows, and in what order. One ordered list of known ids,
// each shown or hidden; the sidebar, and the editor in Settings, both draw from it.

import type { IconName } from "@dovli/ui";

interface SectionInfo {
  label: string;
  icon: IconName;
  /** A single row, or a heading with its own list. */
  kind: "row" | "list";
  /** Cannot be hidden. */
  required?: boolean;
  /** Said under the name in the editor. */
  hint?: string;
}

/** Every section there is, in the order the sidebar has them out of the box. */
export const SIDEBAR_SECTIONS = {
  "new-page": { label: "New page", icon: "pagePlus", kind: "row", required: true, hint: "Always shown" },
  // The way to hidden sections where there is no ⌘K, on a phone say.
  search: { label: "Search", icon: "search", kind: "row", required: true, hint: "Always shown, it finds anything you hide" },
  home: { label: "All pages", icon: "home", kind: "row" },
  templates: { label: "Templates", icon: "templates", kind: "row" },
  favourites: { label: "Favourites", icon: "star", kind: "list" },
  shared: { label: "Shared with me", icon: "user", kind: "list", hint: "Appears once someone shares a page with you" },
  pages: { label: "Pages", icon: "page", kind: "list" },
  tags: { label: "Tags", icon: "hash", kind: "list" },
  trash: { label: "Trash", icon: "trash", kind: "row" },
} satisfies Record<string, SectionInfo>;

export type SidebarSectionId = keyof typeof SIDEBAR_SECTIONS;

export interface SidebarSection {
  id: SidebarSectionId;
  shown: boolean;
}

const DEFAULT_ORDER = Object.keys(SIDEBAR_SECTIONS) as SidebarSectionId[];

export const sectionInfo = (id: SidebarSectionId): SectionInfo => SIDEBAR_SECTIONS[id];

export const DEFAULT_SIDEBAR: readonly SidebarSection[] = DEFAULT_ORDER.map((id) => ({ id, shown: true }));

const isId = (id: unknown): id is SidebarSectionId => typeof id === "string" && Object.hasOwn(SIDEBAR_SECTIONS, id);

/**
 * The sidebar to draw, from what was saved on this device. Ids this version does not know are
 * dropped, and a section that was added since the list was saved appears after its usual neighbour.
 */
export function resolveSidebar(saved: unknown): SidebarSection[] {
  const list: SidebarSection[] = [];
  const has = (id: SidebarSectionId) => list.some((s) => s.id === id);
  for (const item of Array.isArray(saved) ? saved : []) {
    const id = item?.id;
    if (isId(id) && !has(id)) list.push({ id, shown: !!sectionInfo(id).required || item.shown !== false });
  }
  DEFAULT_ORDER.forEach((id, i) => {
    if (has(id)) return;
    const after = list.findIndex((s) => s.id === DEFAULT_ORDER[i - 1]);
    list.splice(after + 1, 0, { id, shown: true });
  });
  return list;
}

export function setSectionShown(list: readonly SidebarSection[], id: SidebarSectionId, shown: boolean): SidebarSection[] {
  return list.map((s) => (s.id === id ? { id, shown: shown || !!sectionInfo(id).required } : s));
}

/** Only sections the person can see matter, so this says whether anything differs from new. */
export const isDefaultSidebar = (list: readonly SidebarSection[]) => list.every((s, i) => s.shown && s.id === DEFAULT_ORDER[i]);

/**
 * The shown sections as the sidebar lays them out: the single rows before the first list stay put
 * at the top, everything after them scrolls, with neighbouring rows drawn as one group.
 */
export function layoutSidebar(list: readonly SidebarSection[]): { top: SidebarSectionId[]; rest: SidebarSectionId[][] } {
  const ids = list.filter((s) => s.shown).map((s) => s.id);
  const first = ids.findIndex((id) => sectionInfo(id).kind === "list");
  const split = first < 0 ? ids.length : first;
  const rest: SidebarSectionId[][] = [];
  for (const id of ids.slice(split)) {
    const last = rest.at(-1);
    if (last && sectionInfo(id).kind === "row" && sectionInfo(last[0]).kind === "row") last.push(id);
    else rest.push([id]);
  }
  return { top: ids.slice(0, split), rest };
}
