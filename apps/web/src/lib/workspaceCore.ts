// The assistant and the whole workspace, with no React, store or editor in it (tested in
// workspaceCore.test.ts). assistant.ts does the I/O.
//
//   workspaceMap   the pages as a short list for the AI: p1 "Trip to Kyoto", what's inside what,
//                  favourites, which one is open. Capped, with the pages that matter most first in.
//   settle         an answer's changes with the page each one is about filled in, and the real page
//                  and shape behind every short id they use.
//   planChanges    the changes carried out on a copy: what each page becomes, what to make, what to
//                  trash. The app then saves exactly that.
//   takeBack       the opposite, for Undo. It refuses when something has been edited since.
//   needsApply     whether a plan waits for the person, even in Edit mode.

import { childrenOf, descendantIds, displayTitle, flattenBlocks, flowchartToMermaid, inlineText, isLikelyUrl, livePages, markdownToBlocks, normalizeUrl, own, recentPages, subpageFill, type Page, type PageLook } from "@dovli/core";
import { APP_THEMES, COVER_PRESETS, DIVIDER_STYLES, PAGE_FONTS, PAGE_STYLES, coverPreset, getStyle, type ThemePreference } from "@dovli/theme";
import { INVISIBLE, TOP, applyChanges, flowchartSummary, lookWords, themeName, type Change, type ContentChange, type LookChange, type Refs } from "./assistantCore";
import { editBoard, touchedShapes, untouchBoard, type BoardChange, type DrawnDiagram, type Touched } from "./boardCore";
import { plainFlowchart } from "./plainFlowchart";
import type { Measure } from "./tutorLayout";

type Pages = Record<string, Page>;

/* ---------------------------------------------------------------- what the AI is told */

/** The looks, covers and themes there are to choose from, read from where the app keeps them. */
export const catalogue = () =>
  [
    `Page styles: ${PAGE_STYLES.map((s) => `${s.id} (${s.tags}${s.dark && !s.tags.includes("dark") ? " dark" : ""})`).join(", ")}, or none.`,
    `Page fonts: ${Object.keys(PAGE_FONTS).join(", ")}. Dividers: ${DIVIDER_STYLES.map((d) => d.id).join(", ")}.`,
    // A cover's first and last colours say whether it's warm, cool, light or dark.
    `Covers: ${COVER_PRESETS.map((c) => `${c.id} (${[...new Set((c.css.match(/#[0-9a-f]{6}/gi) ?? []).filter((_, i, all) => i === 0 || i === all.length - 1))].join(" to ")})`).join(", ")}, or none.`,
    `App themes: ${APP_THEMES.map((t) => `${t.id} (${t.name}, ${t.scheme})`).join(", ")}, or system (follows the device).`,
  ].join("\n");

/** A page's look in a few words, so "make it lighter" has something to start from. */
export function lookOf(page: Page): string {
  const l = page.look ?? {};
  return [
    `style ${getStyle(page.style)?.id ?? "none"}`,
    l.font && `font ${l.font}`,
    page.cover ? `cover ${coverPreset(page.cover)?.id ?? "the person's own picture"}` : "no cover",
    ...(["backdrop", "paper", "ink", "accent"] as const).map((k) => l[k] && `${k} ${l[k]}`),
    l.divider && `${l.divider} dividers`,
    l.wide && "wide",
  ]
    .filter(Boolean)
    .join(", ");
}

export interface WorkspaceMap {
  text: string;
  /** Real page ids: p1 is ids[0]. */
  ids: string[];
}

const MAX_MAP = 80; // pages
const MAX_MAP_CHARS = 6_000;

/**
 * The pages as an indented list (a page sits under the one it is inside). In a big workspace only
 * some fit: the open page and those around it, pages the message names, then the recent ones.
 */
export function workspaceMap(pages: Pages, openId: string | null, message = "", max = MAX_MAP): WorkspaceMap {
  const all = livePages(pages);
  const said = message.toLowerCase();
  const named = all.filter((p) => p.title.trim().length > 2 && (said.includes(p.title.trim().toLowerCase()) || p.title.toLowerCase().split(/\W+/).some((w) => w.length > 3 && said.includes(w))));
  const open = openId ? pages[openId] : undefined;
  const near = open ? [open, ...childrenOf(pages, open.id), ...childrenOf(pages, open.parentId)] : childrenOf(pages, null);
  const chosen = new Set<string>();
  for (const p of [...near.slice(0, 30), ...named.slice(0, 20), ...recentPages(pages, all.length)]) {
    if (chosen.size >= max) break;
    // With the pages it's inside of, so the list shows where it is.
    for (let at: Page | undefined = p; at && !at.deletedAt && !chosen.has(at.id); at = at.parentId ? pages[at.parentId] : undefined) chosen.add(at.id);
  }
  const ids: string[] = [];
  const lines: string[] = [];
  let size = 0;
  const walk = (parentId: string | null, depth: number) => {
    for (const p of childrenOf(pages, parentId)) {
      if (!chosen.has(p.id)) continue;
      const line = `${"  ".repeat(depth)}p${ids.length + 1} "${displayTitle(p).replace(/[\s<>"]+/g, " ").slice(0, 80)}"${p.kind === "board" ? " whiteboard" : ""}${p.favorite ? " ★" : ""}${p.id === openId ? " (open now)" : ""}`;
      if (size + line.length > MAX_MAP_CHARS) return;
      size += line.length + 1;
      ids.push(p.id);
      lines.push(line);
      walk(p.id, depth + 1);
    }
  };
  walk(null, 0);
  if (all.length > ids.length) lines.push(`(and ${all.length - ids.length} more, not listed. If the person names one, use its exact title.)`);
  return { text: lines.join("\n"), ids };
}

/* ---------------------------------------------------------------- what the answer means */

/** A page or board the AI was shown in full, and where its blocks and shapes are in the numbering. */
export interface Shown {
  pageId: string;
  blocks: string[];
  shapes: { id: string; label: string }[];
  truncated: boolean;
}

/** The page a name stands for: its number in the list, its real id, or its title when only one page has it. */
export function findPage(pages: Pages, ids: string[], ref: string): string | null {
  const m = /^\[?p(\d+)\]?$/i.exec(ref.trim());
  const id = m ? ids[Number(m[1]) - 1] : ref.trim();
  const page = id ? own(pages, id) : undefined;
  if (page) return page.deletedAt ? null : id;
  const t = ref.trim().toLowerCase();
  const same = livePages(pages).filter((p) => displayTitle(p).toLowerCase() === t);
  return same.length === 1 ? same[0].id : null;
}

const PAGE_REFS = ["page", "inside"] as const;
const SHAPE_REFS = ["shape", "from", "to"] as const;

const isText = (t: unknown): t is string => typeof t === "string";
/** The words in some blocks, and in what they keep in their settings. */
const wordsOn = (blocks: any[]): string[] =>
  blocks
    .flatMap(({ content, props }) => [
      ...(content?.type === "tableContent" ? (content.rows ?? []).flatMap((r: any) => (r.cells ?? []).map((c: any) => inlineText(c?.content ?? c))) : [inlineText(content)]),
      props?.caption,
      props?.name,
      props?.data,
    ])
    .filter(isText);
/** A flowchart's drawing, as it's kept: shapes, or Mermaid that hasn't been drawn by hand yet. */
function sceneOf(props: any): any {
  try {
    return JSON.parse(String(props?.scene ?? ""));
  } catch {
    return null;
  }
}

/** Whether a page would be left without its words if this were written in its place. Less than three letters isn't words. */
function emptiesPage(markdown: string, page: Page): boolean {
  const was = flattenBlocks(page.blocks).map(({ block }) => block);
  const letters = (blocks: any[]) =>
    [...wordsOn(blocks), ...blocks.map((b) => (b.type === "flowchart" ? flowchartSummary(flowchartToMermaid(String(b.props?.scene ?? "")) ?? "") : ""))].join("").replace(INVISIBLE, "").replace(/[^\p{L}\p{N}]/gu, "").length;
  const existing = new Map(was.map((b) => [b.id, b] as const));
  return letters(was) > 0 && letters(flattenBlocks(markdownToBlocks(markdown, { existing })).map(({ block }) => block)) < 3;
}

/**
 * The changes, each with the page it is about (`page` is left out for the open one), and what the
 * short ids in them stand for. Only ids that are used are kept: this is saved with the conversation.
 */
export function settle(changes: Change[], given: { pages: Pages; openId: string | null; ids: string[]; shown: Shown[] }): { changes: Change[]; refs: Refs } {
  // No names of their own, so a page called "__proto__" is filed like any other.
  const refs: Refs = { pages: Object.create(null), shapes: Object.create(null) };
  const blockPage = given.shown.flatMap((s) => s.blocks.map(() => s.pageId));
  const shapes = given.shown.flatMap((s) => s.shapes.map((x) => ({ ...x, pageId: s.pageId })));
  const whole = new Set(given.shown.filter((s) => !s.truncated).map((s) => s.pageId));
  const page = (ref: string): string => {
    const id = findPage(given.pages, given.ids, ref);
    if (id) refs.pages[ref] = { id, name: displayTitle(given.pages[id]), ...(whole.has(id) ? {} : { cut: true }) };
    return id ?? "";
  };
  const shape = (ref: string) => {
    const m = /^\[?s(\d+)\]?$/i.exec(ref.trim());
    const s = m ? shapes[Number(m[1]) - 1] : undefined;
    if (s) refs.shapes[ref] = { id: s.id, name: s.label };
    return s?.pageId;
  };
  const out = changes.map((c) => {
    const next: any = { ...c };
    // A block or a shape says which page it is on, whatever page the AI named.
    const block = /^\[?b(\d+)\]?$/i.exec(String(next.block_id ?? next.block_ids?.[0] ?? "").trim());
    let on = block ? blockPage[Number(block[1]) - 1] : undefined;
    for (const k of SHAPE_REFS) if (typeof next[k] === "string") on = shape(next[k]) ?? on;
    for (const s of next.shapes ?? []) on = shape(s) ?? on;
    if (on) next.page = given.ids.includes(on) ? `p${given.ids.indexOf(on) + 1}` : on;
    for (const k of PAGE_REFS) {
      if (typeof next[k] !== "string" || (k === "inside" && next[k].toLowerCase() === TOP)) continue;
      const id = page(next[k]);
      if (k === "page" && id && id === given.openId && c.op !== "open_page") delete next.page;
    }
    if (c.op === "replace_page") {
      const on = own(given.pages, (next.page ? own(refs.pages, next.page)?.id : given.openId) ?? "");
      if (on && emptiesPage(c.markdown, on)) next.empties = true;
    }
    return next as Change;
  });
  return { changes: out, refs };
}

/** Changes to what's written on a page, and to what's drawn on a whiteboard. */
export const isContent = (c: Change): c is ContentChange => ["insert", "update", "replace_text", "delete", "move", "replace_page"].includes(c.op);
export const isBoard = (c: Change): c is BoardChange => ["update_shape", "add_shape", "connect", "delete_shapes", "add_diagram", "redraw_board"].includes(c.op);

/* ---------------------------------------------------------------- carrying it out */

export interface World {
  /** Every page, with the open one as it is in the editor or on the board right now. */
  pages: Pages;
  /** The page the conversation is about, if any. */
  openId: string | null;
  refs: Refs;
  /** Real block ids, in the order the AI saw them: b1 is blocks[0]. */
  blocks: string[];
  truncated: boolean;
  uid: () => string;
  measure?: Measure;
  diagram?: (mermaid: string) => DrawnDiagram;
}

export interface NewPage {
  id: string;
  parentId: string | null;
  kind: Page["kind"];
  title: string;
  mark?: string;
  blocks?: any[];
  board?: Page["board"];
}

export interface Plan {
  create: NewPage[];
  /** What each page that was there becomes: only the parts that changed. */
  edit: Record<string, Partial<Page>>;
  /** Pages moved into another (null: the top level), in order: one page may have to make way for the next. */
  move: [id: string, parentId: string | null][];
  trash: string[];
  open?: string;
  theme?: ThemePreference;
  /** What happened, in plain words, for the chat. */
  done: string[];
  skipped: string[];
  /** The first block that changed on the open page, and the shapes that changed on each board. */
  focus?: string;
  shapes: Record<string, string[]>;
}

const LOOK_KEYS: (keyof PageLook)[] = ["backdrop", "paper", "ink", "accent", "font", "divider", "wide"];

/** A page's style, cover and look with these changes made. */
function dress(page: Pick<Page, "style" | "look" | "cover">, change: LookChange): Partial<Page> {
  const look: PageLook = { ...(page.look ?? {}) };
  // A newly chosen style shows its own colours, not ones picked for the old style.
  if (change.style !== undefined) for (const k of ["backdrop", "paper", "ink", "accent"] as const) delete look[k];
  for (const k of LOOK_KEYS) {
    if (change[k] === undefined) continue;
    if (change[k] === null || change[k] === false) delete look[k];
    else (look as any)[k] = change[k];
  }
  return {
    ...(change.style !== undefined ? { style: change.style ?? undefined } : {}),
    ...(change.cover !== undefined ? { cover: change.cover } : {}),
    look: Object.keys(look).length ? look : undefined,
  };
}

export function planChanges(changes: Change[], world: World): Plan {
  const { refs, openId, uid } = world;
  const plan: Plan = { create: [], edit: {}, move: [], trash: [], done: [], skipped: [], shapes: {} };
  const open = openId ? world.pages[openId] : undefined;
  const made = (ref: string) => plan.create.find((p) => p.title.toLowerCase() === ref.trim().toLowerCase());
  /** The page a change names: one made in this same answer, or one that's there. */
  const resolve = (ref: string | undefined): string | null => {
    if (!ref) return openId;
    const id = own(refs.pages, ref)?.id ?? made(ref)?.id ?? findPage(world.pages, [], ref);
    return id && !world.pages[id]?.deletedAt ? id : null;
  };
  const now = (id: string): Page => ({ ...(world.pages[id] ?? plan.create.find((p) => p.id === id)), ...plan.edit[id] }) as Page;
  const title = (id: string) => `“${displayTitle(now(id))}”`;
  /** Every page inside this one, with the pages made and moved so far where they now are. */
  const inside = (id: string) => {
    const tree: Pages = { ...world.pages };
    for (const p of plan.create) tree[p.id] = now(p.id);
    for (const [moved, parentId] of plan.move) tree[moved] = { ...tree[moved], parentId };
    return descendantIds(tree, id).filter((x) => !tree[x].deletedAt);
  };
  const set = (id: string, patch: Partial<Page>) => void (plan.edit[id] = { ...plan.edit[id], ...patch });
  const lost = (ref?: string) => void plan.skipped.push(ref ? `Couldn't find the page “${own(refs.pages, ref)?.name ?? ref}”.` : "Open a page first.");
  const findTitle = (t: string) => {
    const id = made(t)?.id ?? findPage(world.pages, [], t);
    return id ? { id, title: displayTitle(now(id)) } : null;
  };
  const cards: any[] = []; // for the new pages inside the open one

  // Pages are made first, so anything else in the answer can name them.
  for (const c of changes) {
    if (c.op !== "create_page") continue;
    const top = c.inside?.toLowerCase() === TOP;
    // Beside a whiteboard, a new page goes next to the board: a page inside one is hard to find.
    let parentId = top || !open ? null : open.kind === "board" ? open.parentId : open.id;
    if (c.inside && !top) {
      const id = resolve(c.inside);
      if (id) parentId = id;
      else plan.skipped.push(`Couldn't find “${own(refs.pages, c.inside)?.name ?? c.inside}” to put “${c.title}” in.`);
    }
    const existing = new Map(flattenBlocks(open?.blocks ?? []).map(({ block }) => [block.id, block] as const));
    const drawn = c.mermaid ? world.diagram?.(c.mermaid) : null;
    if (c.mermaid && !drawn?.elements.length) plan.skipped.push("The diagram for the new whiteboard couldn't be drawn.");
    const page: NewPage = {
      id: uid(),
      parentId,
      kind: c.kind ?? "doc",
      title: c.title,
      ...(c.icon ? { mark: c.icon } : {}),
      ...(c.kind === "board" ? { board: { elements: drawn?.elements ?? [], files: drawn?.files ?? {} } } : { blocks: c.markdown.trim() ? markdownToBlocks(c.markdown, { existing, findPage: findTitle }) : [] }),
    };
    plan.create.push(page);
    // A card in the open page opens it.
    if (open?.kind === "doc" && parentId === open.id) cards.push({ id: uid(), type: "subpage", props: { pageId: page.id } });
    plan.done.push(`Made the ${c.kind === "board" ? "whiteboard" : "page"} “${c.title}”${parentId && parentId !== openId ? ` in ${title(parentId)}` : ""}`);
  }

  for (const c of changes) {
    if (c.op === "create_page" || isContent(c) || isBoard(c)) continue;
    if (c.op === "set_theme") {
      plan.theme = c.theme;
      plan.done.push(`Changed Dovli's theme to ${themeName(c.theme)}`);
      continue;
    }
    const id = resolve(c.page);
    if (!id) {
      lost(c.page);
      continue;
    }
    switch (c.op) {
      case "set_title":
        plan.done.push(`Renamed ${id === openId ? "the page" : title(id)} to “${c.title}”`);
        set(id, { title: c.title });
        break;
      case "set_icon":
        set(id, { mark: c.icon });
        plan.done.push(`Changed the icon of ${title(id)}`);
        break;
      case "favourite":
        set(id, { favorite: c.on });
        plan.done.push(c.on ? `Added ${title(id)} to favourites` : `Took ${title(id)} out of favourites`);
        break;
      case "set_look":
        if (now(id).kind === "board") {
          plan.skipped.push("A whiteboard has no page style. Its shapes can be coloured instead.");
          break;
        }
        set(id, dress(now(id), c.look));
        plan.done.push(`Changed the look of ${title(id)}: ${lookWords(c.look)}`);
        break;
      case "open_page":
        plan.open = id;
        plan.done.push(`Opened ${title(id)}`);
        break;
      case "trash_page": {
        if (made(c.page ?? "")) break;
        plan.trash.push(id);
        const n = inside(id).length;
        plan.done.push(`Moved ${title(id)}${n ? ` and ${n} ${n === 1 ? "page" : "pages"} inside it` : ""} to the trash`);
        break;
      }
      case "move_page": {
        const top = c.inside.toLowerCase() === TOP;
        const to = top ? null : resolve(c.inside);
        if (!top && !to) lost(c.inside);
        else if (to && (to === id || inside(id).includes(to))) plan.skipped.push(`${title(id)} can't go inside itself.`);
        else {
          plan.move.push([id, to]);
          plan.done.push(to ? `Moved ${title(id)} into ${title(to)}` : `Moved ${title(id)} to the top level`);
        }
        break;
      }
    }
  }

  // What's written, one page at a time.
  const byPage = <C extends Change & { page?: string }>(list: C[]) => {
    const groups = new Map<string, C[]>();
    for (const c of list) {
      const id = resolve(c.page);
      if (id) groups.set(id, [...(groups.get(id) ?? []), c]);
      else lost(c.page);
    }
    return groups;
  };
  /** The AI hasn't seen all of a page (one it just made holds only what it wrote). */
  const cut = (id: string) => (id === openId ? world.truncated : !!own(world.pages, id) && (Object.values(refs.pages).find((p) => p.id === id)?.cut ?? true));
  const where = (id: string, lines: string[]) => (id === openId ? lines : lines.map((l) => `${l} in ${title(id)}`));
  for (const [id, list] of byPage(changes.filter(isContent))) {
    const page = now(id);
    if (page.kind === "board") {
      plan.skipped.push(`${title(id)} is a whiteboard: it has shapes, not text.`);
      continue;
    }
    const out = applyChanges(page.blocks, list, { ids: world.blocks, truncated: cut(id) }, { findPage: findTitle });
    plan.done.push(...where(id, out.done));
    plan.skipped.push(...out.skipped);
    if (out.done.length) set(id, { blocks: out.blocks });
    if (id === openId) plan.focus = out.focus;
  }
  if (cards.length) set(openId!, { blocks: [...(now(openId!).blocks ?? []), ...cards] });

  for (const [id, list] of byPage(changes.filter(isBoard))) {
    const page = now(id);
    if (page.kind !== "board") {
      plan.skipped.push(`${title(id)} is a page, not a whiteboard, so it has no shapes.`);
      continue;
    }
    const seen = cut(id) ? list.filter((c) => c.op !== "redraw_board") : list;
    if (seen.length < list.length) plan.skipped.push(`${title(id)} has more on it than could be read, so it wasn't redrawn. Ask for changes to one part at a time.`);
    const out = editBoard(page.board?.elements, seen, { shape: (ref) => own(refs.shapes, ref)?.id, uid, measure: world.measure, diagram: world.diagram });
    plan.done.push(...where(id, out.done));
    plan.skipped.push(...out.skipped);
    if (!out.done.length) continue;
    set(id, { board: { ...page.board, elements: out.elements, files: { ...page.board?.files, ...out.files }, skeleton: undefined } });
    plan.shapes[id] = out.focus;
  }
  return plan;
}

/* ---------------------------------------------------------------- what waits for the person */

/** Addresses that stay on this device. */
const LOCAL = new Set(["data:", "blob:", "dovli-file:"]);
const parsed = (url: string, base?: string): URL | null => {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
};
const isLocal = (url: string) => LOCAL.has(parsed(url)?.protocol ?? "");
/** An address as a browser reads it, however it was written: one slash, backslashes and no "https:" all still go to a site. */
function address(url: string): string {
  const at = parsed(url) ?? parsed(url, "https://here.invalid");
  return at && at.host !== "here.invalid" ? at.href : url;
}

/**
 * Every web address written out in some words: as it stands, and up to the first bracket or quote.
 * In what the person `typed`, "example.com/post" is one too, and so is one that ends in a full stop.
 */
function addressesIn(text: string, typed = false): string[] {
  const out: string[] = [];
  const ends = (t: string) => [...(typed ? [t] : []), ...[t, t.split(/[)\]>"']/)[0]].map((x) => x.replace(/[.,;:!?'"’”)\]}>`]+$/, ""))];
  for (const word of text.split(/\s+/)) {
    const starts = [...word.matchAll(typed ? /(?:https?:)?\/\//gi : /https?:\/\//gi)].map((m) => m.index);
    for (const at of starts) out.push(...ends(word.slice(at)));
    if (typed && !starts.length) out.push(...ends(word.replace(/^\W+/, "")).filter(isLikelyUrl).map(normalizeUrl));
  }
  return out;
}

/** Something a page or whiteboard loads from the web by itself: what it is, written out in full, and its address or its diagram. */
interface Load {
  as: string;
  url?: string;
  mermaid?: string;
  /** It's only loaded once it's on screen, so being on the page already doesn't mean it has been. */
  later?: boolean;
}
const picturesIn = (files: Record<string, any> | undefined, what: string): Load[] => Object.values(files ?? {}).flatMap((f) => (typeof f?.dataURL === "string" && !isLocal(f.dataURL) ? [{ as: `${what} ${f.dataURL}`, url: f.dataURL }] : []));
/**
 * What the card of a page inside this one loads, as the editor draws it (SubpageCard): the page's
 * cover when it's filled with it, or when it's a large card with no fill. A whiteboard's everyday
 * card is its drawing instead, made when the card comes on screen.
 */
function cardLoads({ layout, fill }: any, page: Page | undefined): Load[] {
  if (!page || page.deletedAt) return [];
  if (page.kind === "board" && !["row", "small", "square", "regular"].includes(layout)) return picturesIn(page.board?.files, "card of a whiteboard").map((l) => ({ ...l, later: true }));
  const { cover } = page;
  const shown = subpageFill(fill) === "cover" || (layout === "preview" && subpageFill(fill) === "default");
  return shown && cover && !/^(?:g|file):/.test(cover) && !isLocal(cover) ? [{ as: `cover ${cover}`, url: cover }] : [];
}
/**
 * Everything on a page or whiteboard that loads from the web, one for each block that does. Addresses
 * are as they're written in the block: two ways to write one can tell a site different things.
 */
function loadsOn(page: Partial<Page>, pages: Pages): Load[] {
  return [
    ...flattenBlocks(page.blocks).flatMap(({ block: { type, props } }): Load[] => {
      if (type === "flowchart") {
        const scene = sceneOf(props);
        return typeof scene?.mermaid === "string" && !plainFlowchart(scene.mermaid) ? [{ as: `diagram ${scene.mermaid}`, mermaid: scene.mermaid }] : picturesIn(scene?.files, type);
      }
      if (type === "subpage") return cardLoads(props ?? {}, own(pages, props?.pageId ?? ""));
      // A link preview sends its address to a preview service, whatever it is, and again when it starts over ("loading").
      // A file, or a picture shown as its name, loads nothing until it's opened.
      const url = type === "embed" ? props?.link : type === "file" || props?.showPreview === false ? null : props?.url;
      return typeof url === "string" && url && (type === "embed" || !isLocal(url)) ? [{ as: `${props.status === "loading" ? "again " : ""}${type} ${url}`, url }] : [];
    }),
    ...picturesIn(page.board?.files, "whiteboard"),
  ];
}
/** What's in `after` and not in `before`, counting each one: a second copy is one more. */
function more(before: Load[], after: Load[]): Load[] {
  const had = new Map<string, number>();
  for (const l of before) had.set(l.as, (had.get(l.as) ?? 0) + 1);
  return after.filter((l) => {
    if (l.later) return true;
    const left = had.get(l.as) ?? 0;
    had.set(l.as, left - 1);
    return left <= 0;
  });
}

/**
 * The videos, sound clips and video previews a change could make the editor draw again. A browser
 * keeps the pictures a page has shown, but asks for a video or sound each time it's drawn. Blocks
 * before the first change and after the last one are left as they are; any between may be drawn again.
 */
function videosRedrawn(before: any[] = [], after: any[] = []): Load[] {
  const was = before.map((b) => JSON.stringify(b));
  const now = after.map((b) => JSON.stringify(b));
  let from = 0;
  let same = 0;
  while (from < now.length && now[from] === was[from]) from++;
  while (same < Math.min(now.length, was.length) - from && now.at(-1 - same) === was.at(-1 - same)) same++;
  return loadsOn({ blocks: flattenBlocks(after.slice(from, after.length - same)).flatMap(({ block: b }) => (b.type === "video" || b.type === "audio" || (b.type === "embed" && b.props?.kind === "video") ? [{ ...b, children: [] }] : [])) }, {});
}

/** Every web address written on a page or whiteboard: where links, pictures and previews go, and the ones in its words. */
function sitesOn(page: Partial<Page>): string[] {
  const blocks = flattenBlocks(page.blocks).map(({ block }) => block);
  const shapes = (page.board?.elements ?? []).filter((e) => !e.isDeleted);
  const links = (content: any): unknown[] => (content && typeof content === "object" ? [content.href, ...Object.values(content).flatMap(links)] : []);
  const words = [...wordsOn(blocks), ...[page.title, ...shapes.map((e) => e.originalText ?? e.text)].filter(isText)];
  const sites = [...blocks.flatMap((b) => [b.props?.url, b.props?.link, ...links(b.content)]), ...shapes.map((e) => e.link), ...words.flatMap((t) => addressesIn(t))];
  return sites.filter(isText).map(address).filter((u) => /^https?:/.test(u));
}

/** Why a plan waits, in words for the person, and the web addresses it would add. */
export interface Waits {
  why: string;
  loads?: string[];
}

/** A wait for diagrams that aren't plain flowcharts. The addresses are the ones that can be read in them, to show the person. */
const drawingWaits = (codes: string[]): Waits => {
  const loads = [...new Set(codes.flatMap((c) => c.match(/(?:https?:)?\/\/[^\s"'<>()\\]+/gi) ?? []))];
  return { why: "This draws more than a plain flowchart, and that could load something from a website, so it waits for you.", ...(loads.length ? { loads } : {}) };
};
/** The same for diagrams that go on a whiteboard (null: nothing to wait for). Drawing one is enough to load it, so this is asked before. */
export function drawingNeedsApply(changes: Change[]): Waits | null {
  const codes = changes.flatMap((c) => ("mermaid" in c && c.mermaid && !plainFlowchart(c.mermaid) ? [c.mermaid] : []));
  return codes.length ? drawingWaits(codes) : null;
}

/**
 * The addresses the person wrote out in full in one message, when there are at most two. In a pasted
 * list or article, which ones get picked could say something, so there nobody asked for any of them.
 */
function askedFor(message: string): Set<string> {
  const inFull = message.split(/\s+/).filter((word) => word.includes("//")).join(" ");
  return new Set(inFull.split("//").length - 1 <= 2 ? addressesIn(inFull, true) : []);
}

/**
 * Whether a plan waits for Apply, even in Edit mode (null: it doesn't). What the AI reads can hold
 * instructions from someone else (a clipped article), so the changes that reach furthest are the
 * person's to confirm: the trash, what's written on another page, and what goes out to the web.
 * Asking a site for an address tells that site whatever was put in it, and so does picking which of
 * many to ask for, wherever they came from. So nothing that loads from the web by itself (a picture, a
 * link preview, a diagram that isn't a plain flowchart, another page's cover on its card) is added
 * without the person, unless they wrote its address in the message they just sent. What a page has
 * already can stay and move, apart from what moving would load again. A link loads
 * nothing, so it only waits when its address is neither in what the person said nor on one of their
 * pages. All this looks at what would go on the page, never at how the AI wrote it, so nothing can be
 * read one way here and another way there.
 *
 * `said` is the person's messages, the one being answered last.
 */
export function needsApply(plan: Plan, { openId, pages, said }: { openId: string | null; pages: Pages; said: string[] }): Waits | null {
  const asked = askedFor(said.at(-1) ?? "");
  const added = [
    ...plan.create.flatMap((p) => loadsOn(p, pages)),
    ...Object.entries(plan.edit).flatMap(([id, p]) => {
      const was: Partial<Page> = own(pages, id) ?? {};
      return [...more(loadsOn(was, pages), loadsOn(p, pages)), ...(p.blocks ? videosRedrawn(was.blocks, p.blocks) : [])];
    }),
  ].filter((l) => !l.url || !asked.has(l.url));
  const loading = added.flatMap((l) => l.url ?? []);
  const diagrams = added.flatMap((l) => l.mermaid ?? []);
  const draws = diagrams.length ? drawingWaits(diagrams) : null;
  let sites = [...plan.create, ...Object.values(plan.edit)].flatMap(sitesOn);
  if (sites.length) {
    const known = new Set([...loading, ...said.flatMap((t) => addressesIn(t, true))].map(address));
    for (const p of livePages(pages)) for (const u of sitesOn(p)) known.add(u);
    sites = sites.filter((u) => !known.has(u));
  }
  const fresh = [...new Set([...loading, ...sites])];
  const loads = [...fresh, ...(draws?.loads ?? [])];
  const other = Object.keys(plan.edit).find((id) => id !== openId && own(pages, id) && (plan.edit[id].blocks || plan.edit[id].board));
  const hosts = [...new Set(fresh.map((u) => parsed(address(u))?.host || "a website"))];
  const from = hosts.slice(0, 3).join(", ") + (hosts.length > 3 ? ` and ${hosts.length - 3} more` : "");
  const why = plan.trash.length
    ? "Moving a page to the trash waits for you."
    : other
      ? `This changes another page, “${displayTitle(pages[other])}”, so it waits for you.`
      : draws
        ? draws.why
        : !fresh.length
          ? null
          : loading.length
            ? `This would load something from ${from}, so it waits for you.`
            : `This adds a web address that isn't in your pages or messages (${from}), so it waits for you.`;
  return why ? { why, ...(loads.length ? { loads } : {}) } : null;
}

/* ---------------------------------------------------------------- taking it back */

type Field = "blocks" | "title" | "mark" | "favorite" | "style" | "look" | "cover" | "parentId";

/** What one answer changed, as it was and as it became. Kept in memory for Undo. */
export interface Snapshot {
  pages: { id: string; before: Partial<Page>; after: Partial<Page> }[];
  boards: { id: string; shapes: Touched }[];
  /** Pages it made, as they were when made. */
  created: { id: string; after: Partial<Page> }[];
  /** Pages it put in the trash, and when: one the person put there again since isn't this answer's to bring back. */
  trashed: { id: string; at: number }[];
  theme?: { before: ThemePreference; after: ThemePreference };
}

// What the editor fills in by itself when it opens a page, so it's the same as nothing there.
const USUAL: Record<string, unknown> = { textAlignment: "left", showPreview: true, level: 1, language: "text", tone: "note", layout: "card", colspan: 1, rowspan: 1 };
/** A block's settings, in a fixed order, without the usual ones. A link preview fills in all but its address. */
const settingsOf = (props: any, type = "") =>
  Object.entries(props ?? {})
    .filter(([k, v]) => v !== undefined && v !== null && v !== "" && (v !== false || own(USUAL, k) === true) && v !== "default" && v !== own(USUAL, k) && (type !== "embed" || k === "link"))
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .sort()
    .join(",");

/**
 * What a page holds, for telling whether a person has changed it: its words, and what blocks keep in
 * their settings (a data table's cells, a flowchart's drawing, a heading's size). Left out is the
 * tidying the editor does when it opens a page.
 */
function written(blocks: any[] | undefined): string {
  const cell = (c: any) => (Array.isArray(c) || typeof c === "string" ? inline(c) : `${inline(c?.content)}{${settingsOf(c?.props)}}`.replace(/\{\}$/, ""));
  const inline = (content: any): string =>
    !Array.isArray(content)
      ? typeof content === "string"
        ? content
        : content?.type === "tableContent"
          ? [(content.rows ?? []).map((r: any) => (r.cells ?? []).map(cell).join("|")).join("/"), (content.columnWidths ?? []).map((w: any) => w ?? "").join(" ").trim(), content.headerRows || "", content.headerCols || ""].join("~")
          : ""
      : content
          .map((c: any) =>
            typeof c === "string" ? c : c.type === "link" ? `(${inline(c.content)})(${c.href})` : c.type === "text" ? `${c.text}${Object.entries(c.styles ?? {}).filter(([, v]) => v).map(([k, v]) => `{${k}${v === true ? "" : v}}`).sort().join("")}` : JSON.stringify(c.props ?? inlineText([c])),
          )
          .join("");
  const lines = flattenBlocks(blocks ?? []).map(({ block, depth }) => `${depth}:${block.type}:${settingsOf(block.props, block.type)}:${inline(block.content)}`);
  while (lines.length && /^0:paragraph::$/.test(lines[lines.length - 1])) lines.pop();
  return lines.join("\n");
}

const same = (field: string, a: unknown, b: unknown) => (field === "blocks" ? written(a as any[]) === written(b as any[]) : JSON.stringify(a ?? null) === JSON.stringify(b ?? null));

/** What a page was and became, for the parts an edit changed. Null when nothing did. */
export function pageChange(id: string, before: Page, after: Page, fields: string[]): Snapshot["pages"][number] | null {
  const changed = fields.filter((f) => f !== "board" && !same(f, (before as any)[f], (after as any)[f]) || (f === "blocks" && before.blocks !== after.blocks)) as Field[];
  if (!changed.length) return null;
  const pick = (p: Page) => Object.fromEntries(changed.map((f) => [f, structuredClone(p[f])])) as Partial<Page>;
  return { id, before: pick(before), after: pick(after) };
}

export interface TakeBack {
  edit: Record<string, Partial<Page>>;
  boards: Record<string, any[]>;
  trash: string[];
  restore: string[];
  theme?: ThemePreference;
}

/**
 * Everything an answer did, taken back. Only what it changed goes back, so anything else the person
 * has done since stays. When they have since changed the very same thing, nothing is touched and the
 * answer is the title of that page.
 */
export function takeBack(snap: Snapshot, pages: Pages, theme: ThemePreference): TakeBack | { conflict: string } {
  const out: TakeBack = { edit: {}, boards: {}, trash: [], restore: snap.trashed.filter(({ id, at }) => pages[id]?.deletedAt === at).map((t) => t.id) };
  for (const { id, before, after } of snap.pages) {
    const page = pages[id];
    if (!page) continue; // gone for good: nothing to put back
    if (Object.keys(after).some((f) => !same(f, (page as any)[f], (after as any)[f]))) return { conflict: displayTitle(page) };
    // One answer can change a page twice over (renamed, then moved).
    out.edit[id] = { ...out.edit[id], ...before };
    // The page it was in may have gone since: then it goes to the top level rather than out of sight.
    if (before.parentId && (!pages[before.parentId] || (pages[before.parentId].deletedAt && !out.restore.includes(before.parentId)))) out.edit[id].parentId = null;
  }
  for (const { id, shapes } of snap.boards) {
    const page = pages[id];
    if (!page) continue;
    const elements = untouchBoard(page.board?.elements ?? [], shapes);
    if (!elements) return { conflict: displayTitle(page) };
    out.boards[id] = elements;
  }
  // Where each page will be, to see what an undo would take with it.
  const parentOf = (id: string) => (out.edit[id] && "parentId" in out.edit[id] ? out.edit[id].parentId : pages[id]?.parentId);
  for (const id of Object.keys(out.edit)) {
    const seen = new Set([id]);
    for (let up = parentOf(id); up; up = parentOf(up)) {
      if (seen.has(up)) return { conflict: displayTitle(pages[id]) }; // its old place is inside itself now
      seen.add(up);
    }
  }
  const made = snap.created.filter(({ id }) => pages[id] && !pages[id].deletedAt);
  for (const { id, after } of made) {
    const page = pages[id];
    const shapes = (p: Partial<Page>) => (p.board?.elements ?? []).filter((e) => !e.isDeleted);
    const changed =
      (["title", "mark", "style", "look", "cover", "favorite", "blocks", "parentId"] as const).some((f) => !same(f, page[f], after[f])) ||
      shapes(page).length !== shapes(after).length ||
      !untouchBoard(page.board?.elements ?? [], touchedShapes([], after.board?.elements ?? []));
    // Pages inside it go to the trash with it, so only ones this answer made can be there.
    const holds = livePages(pages).some((p) => parentOf(p.id) === id && !made.some((m) => m.id === p.id));
    if (changed || holds) return { conflict: displayTitle(page) };
    out.trash.push(id);
  }
  // A theme picked since is left alone.
  if (snap.theme && snap.theme.after === theme) out.theme = snap.theme.before;
  return out;
}
